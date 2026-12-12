// Local Audio Importer (ID3v2 metadata/cover parser + sidecar .lrc auto-pairing + built-in demo WAV synth)
import { upsertTrack, putAudioBlob } from "./db.js";
import { normalizeTrack } from "./models.js";

const AUDIO_EXT_REGEX = /\.(mp3|flac|wav|aac|m4a|ogg|opus|wma|aiff|alac|webm)$/i;

function baseKey(fileName) {
  return String(fileName || "").replace(/\.[^/.]+$/, "").toLowerCase();
}

function formatFromName(fileName) {
  const m = String(fileName || "").match(/\.([^.]+)$/);
  return m ? m[1].toUpperCase() : "AUDIO";
}

async function sha256Short(str) {
  try {
    const data = new TextEncoder().encode(str);
    const buf = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(buf))
      .slice(0, 10)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch (_) {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  }
}

// Lightweight ID3v2.3 / ID3v2.4 parser for Title (TIT2), Artist (TPE1), Album (TALB) and Cover (APIC)
function decodeId3Text(bytes) {
  if (!bytes.length) return "";
  const encoding = bytes[0];
  const payload = bytes.slice(1);
  try {
    if (encoding === 0) return new TextDecoder("iso-8859-1").decode(payload).replace(/\0/g, "").trim();
    if (encoding === 1) return new TextDecoder("utf-16").decode(payload).replace(/\0/g, "").trim();
    if (encoding === 2) return new TextDecoder("utf-16be").decode(payload).replace(/\0/g, "").trim();
    return new TextDecoder("utf-8").decode(payload).replace(/\0/g, "").trim();
  } catch (_) {
    return new TextDecoder("utf-8", { fatal: false }).decode(payload).replace(/\0/g, "").trim();
  }
}

async function parseId3Tags(file) {
  const result = { title: "", artist: "", album: "", artworkUrl: null };
  try {
    const headBuf = await file.slice(0, Math.min(file.size, 512 * 1024)).arrayBuffer();
    const view = new DataView(headBuf);
    const bytes = new Uint8Array(headBuf);
    if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) {
      return result;
    }
    const version = bytes[3];
    const tagSize =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);
    const limit = Math.min(bytes.length, 10 + tagSize);
    let offset = 10;

    while (offset + 10 < limit) {
      const frameId = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
      if (!/^[A-Z0-9]{4}$/.test(frameId)) break;
      const frameSize =
        version === 4
          ? ((bytes[offset + 4] & 0x7f) << 21) |
            ((bytes[offset + 5] & 0x7f) << 14) |
            ((bytes[offset + 6] & 0x7f) << 7) |
            (bytes[offset + 7] & 0x7f)
          : view.getUint32(offset + 4, false);
      if (frameSize <= 0 || offset + 10 + frameSize > limit) break;
      const frameBytes = bytes.slice(offset + 10, offset + 10 + frameSize);

      if (frameId === "TIT2" && !result.title) result.title = decodeId3Text(frameBytes);
      else if (frameId === "TPE1" && !result.artist) result.artist = decodeId3Text(frameBytes);
      else if (frameId === "TALB" && !result.album) result.album = decodeId3Text(frameBytes);
      else if (frameId === "APIC" && !result.artworkUrl) {
        const enc = frameBytes[0];
        let p = 1;
        let mime = "";
        while (p < frameBytes.length && frameBytes[p] !== 0) {
          mime += String.fromCharCode(frameBytes[p]);
          p += 1;
        }
        p += 2; // null + picType
        // Skip description
        if (enc === 1 || enc === 2) {
          while (p + 1 < frameBytes.length && !(frameBytes[p] === 0 && frameBytes[p + 1] === 0)) p += 2;
          p += 2;
        } else {
          while (p < frameBytes.length && frameBytes[p] !== 0) p += 1;
          p += 1;
        }
        if (p < frameBytes.length) {
          const imgBytes = frameBytes.slice(p);
          if (imgBytes.length > 64) {
            result.artworkUrl = await compressImageBlobToDataUrl(
              new Blob([imgBytes], { type: mime && mime.includes("/") ? mime : "image/jpeg" }),
              360
            );
          }
        }
      }
      offset += 10 + frameSize;
    }
  } catch (_) {}
  return result;
}

export async function compressImageBlobToDataUrl(blob, maxSize = 420) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL("image/jpeg", 0.82));
      } catch (_) {
        resolve(null);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

function readAudioDurationMs(blob) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    audio.preload = "metadata";
    const done = (val) => {
      URL.revokeObjectURL(url);
      resolve(val);
    };
    audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? Math.round(audio.duration * 1000) : 0);
    audio.onerror = () => done(0);
    audio.src = url;
  });
}

export async function importLocalAudioFiles(fileList, onProgress) {
  const files = Array.from(fileList || []).slice(0, 500);
  if (!files.length) return { imported: [], lrcOnly: [] };

  const lrcMap = new Map();
  const lrcOnly = [];
  for (const file of files) {
    if (file.name.toLowerCase().endsWith(".lrc")) {
      const text = await file.text();
      lrcMap.set(baseKey(file.name), text);
      lrcOnly.push({ key: baseKey(file.name), name: file.name, text });
    }
  }

  const audioFiles = files.filter((f) => f.type.startsWith("audio/") || AUDIO_EXT_REGEX.test(f.name));
  const imported = [];

  for (let i = 0; i < audioFiles.length; i++) {
    const file = audioFiles[i];
    if (onProgress) onProgress(i + 1, audioFiles.length, file.name);
    const key = baseKey(file.name);
    const cleanName = file.name.replace(/\.[^/.]+$/, "");
    const splitParts = cleanName.split(/\s-\s/);
    const fallbackArtist = splitParts.length > 1 ? splitParts[0].trim() : "本地音乐";
    const fallbackTitle = splitParts.length > 1 ? splitParts.slice(1).join(" - ").trim() : cleanName;

    const [tags, durationMs, hash] = await Promise.all([
      parseId3Tags(file),
      readAudioDurationMs(file),
      sha256Short(`${file.name}:${file.size}:${file.lastModified}`)
    ]);

    const id = `local_${hash}`;
    const blobKey = `local:${id}`;
    await putAudioBlob(blobKey, file, { kind: "local", trackId: id, fileName: file.name });

    const track = await upsertTrack(
      normalizeTrack({
        id,
        title: tags.title || fallbackTitle,
        artist: tags.artist || fallbackArtist,
        album: tags.album || "本地曲库",
        durationMs,
        artworkUrl: tags.artworkUrl,
        streamUrl: `qingyin-local://${id}`,
        sourceType: "local",
        audioFormat: formatFromName(file.name),
        inLibrary: true,
        localBlobKey: blobKey,
        lyricsText: lrcMap.get(key) || undefined
      })
    );
    imported.push(track);
  }

  return { imported, lrcOnly };
}

// === Built-in Offline Demo Synthesizer (for zero-friction instant demo in Library) ===
function encodeWavBlob(left, right, sampleRate) {
  const numChannels = 2;
  const numSamples = left.length;
  const dataBytes = numSamples * numChannels * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeStr = (o, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);
  let off = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(off, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    view.setInt16(off + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    off += 4;
  }
  return new Blob([buffer], { type: "audio/wav" });
}

function makeDemoCoverDataUrl(c1, c2, c3, label) {
  const c = document.createElement("canvas");
  c.width = 400;
  c.height = 400;
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 400, 400);
  g.addColorStop(0, c1);
  g.addColorStop(1, c2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 400, 400);
  const orb = ctx.createRadialGradient(290, 110, 10, 290, 110, 240);
  orb.addColorStop(0, c3 + "99");
  orb.addColorStop(1, "transparent");
  ctx.fillStyle = orb;
  ctx.fillRect(0, 0, 400, 400);
  ctx.save();
  ctx.translate(200, 200);
  [130, 94, 58].forEach((r, idx) => {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = idx === 1 ? c3 : "rgba(255,255,255,0.22)";
    ctx.lineWidth = idx === 1 ? 3 : 1.5;
    ctx.stroke();
  });
  ctx.restore();
  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.font = "700 26px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(label, 200, 358);
  return c.toDataURL("image/jpeg", 0.86);
}

function synthesizeDemoWav({ durationSec, bpm, chords, melody, texture }) {
  const sr = 22050;
  const n = Math.floor(sr * durationSec);
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const beat = 60 / bpm;
  const bar = beat * 4;
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };
  let lpL = 0;
  let lpR = 0;

  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const barIdx = Math.floor(t / bar);
    const barPos = (t % bar) / bar;
    const chord = chords[barIdx % chords.length];
    let env = 1;
    if (t < 1.0) env = t;
    else if (t > durationSec - 1.8) env = Math.max(0, (durationSec - t) / 1.8);

    const padEnv = Math.sin(Math.min(1, barPos / 0.14) * Math.PI * 0.5) * Math.pow(1 - barPos, 0.45);
    let pL = 0;
    let pR = 0;
    for (let c = 0; c < chord.length; c++) {
      const f = chord[c];
      const w = c === 0 ? 0.24 : 0.11;
      pL += (Math.sin(2 * Math.PI * f * t) + 0.22 * Math.sin(4 * Math.PI * f * t)) * w * padEnv;
      pR += (Math.sin(2 * Math.PI * f * 1.003 * t + c) + 0.22 * Math.sin(4 * Math.PI * f * t)) * w * padEnv;
    }

    const step = texture === "pulse" ? beat : beat * 2;
    const mIdx = Math.floor(t / step);
    const mT = t - mIdx * step;
    const mFreq = melody[mIdx % melody.length];
    const mEnv = Math.min(1, mT / 0.02) * Math.exp(-mT * (texture === "pluck" ? 4.8 : 2.5));
    const mWave = Math.sin(2 * Math.PI * mFreq * mT) + 0.2 * Math.sin(4 * Math.PI * mFreq * mT);
    const mL = mWave * mEnv * 0.17;
    const mR = mWave * mEnv * 0.17;

    let tL = 0;
    let tR = 0;
    if (texture === "rain") {
      lpL = lpL * 0.94 + rnd() * 0.06;
      lpR = lpR * 0.94 + rnd() * 0.06;
      tL = lpL * 0.1;
      tR = lpR * 0.1;
    } else if (texture === "pulse") {
      const bp = t % beat;
      const kick = Math.sin(2 * Math.PI * (52 + 86 * Math.exp(-bp * 26)) * bp) * Math.exp(-bp * 16) * 0.22;
      tL = kick;
      tR = kick;
    }

    left[i] = Math.max(-0.95, Math.min(0.95, (pL + mL + tL) * env));
    right[i] = Math.max(-0.95, Math.min(0.95, (pR + mR + tR) * env));
  }
  return encodeWavBlob(left, right, sr);
}

export async function seedBuiltInDemoTracks() {
  const specs = [
    {
      id: "local_demo_rain_pine",
      title: "雨后松烟",
      artist: "清音实验室",
      album: "无损演示专辑",
      durationSec: 42,
      bpm: 76,
      palette: ["#4E1625", "#1B1928", "#FF375F"],
      chords: [
        [174.61, 220.0, 261.63, 329.63],
        [164.81, 196.0, 246.94, 293.66],
        [146.83, 174.61, 220.0, 261.63],
        [130.81, 196.0, 246.94, 329.63]
      ],
      melody: [523.25, 493.88, 440.0, 392.0, 440.0, 523.25, 587.33, 523.25],
      texture: "rain",
      lrc: `[00:00.00]Rain stops along the pine needles / 细雨停在窗沿，松针挂着微光
[00:06.00]Keep the screen quiet, leave only music / 把繁杂收起来，只留声音在场
[00:12.50]Open five-band equalizer in real time / 打开五段硬件同款均衡器，听见空气变清透
[00:19.50]Tap any lyric line to jump straight there / 点击任意一行歌词即可直达这一秒
[00:26.50]Switch sources across Audius, Archive and Radio / 跨多音源检索、歌单管理与离线缓存全部就绪
[00:34.00]QingYin Web, pure listening anywhere / 清音 Web，随时打开即刻聆听`
    },
    {
      id: "local_demo_midnight_coast",
      title: "午夜海岸",
      artist: "清音实验室",
      album: "夜航合成器手记",
      durationSec: 40,
      bpm: 88,
      palette: ["#102A49", "#0B1324", "#4DA3FF"],
      chords: [
        [130.81, 164.81, 196.0, 246.94],
        [110.0, 164.81, 196.0, 261.63],
        [146.83, 174.61, 220.0, 261.63],
        [98.0, 146.83, 196.0, 246.94]
      ],
      melody: [392.0, 440.0, 493.88, 523.25, 493.88, 392.0, 329.63, 392.0],
      texture: "pulse",
      lrc: `[00:00.00]Warm tide under midnight lights / 零点后的海面吹来温热的风
[00:07.00]Arpeggios pulse like a distant lighthouse / 合成器琶音像远处灯塔的节拍
[00:14.00]Try Bass Boost preset to feel the kick / 切到低音增强，感受鼓点下潜的厚度
[00:22.00]Set a sleep timer with gentle fade out / 开启睡眠定时，到点前 3 秒平滑淡出
[00:31.00]Good night by the midnight coast / 祝你在午夜海岸拥有好梦`
    }
  ];

  const created = [];
  for (const s of specs) {
    const wav = synthesizeDemoWav(s);
    const blobKey = `local:${s.id}`;
    await putAudioBlob(blobKey, wav, { kind: "local", trackId: s.id, fileName: `${s.title}.wav` });
    const cover = makeDemoCoverDataUrl(s.palette[0], s.palette[1], s.palette[2], s.title);
    const tr = await upsertTrack(
      normalizeTrack({
        id: s.id,
        title: s.title,
        artist: s.artist,
        album: s.album,
        durationMs: s.durationSec * 1000,
        artworkUrl: cover,
        streamUrl: `qingyin-local://${s.id}`,
        sourceType: "local",
        audioFormat: "WAV",
        inLibrary: true,
        localBlobKey: blobKey,
        lyricsText: s.lrc
      })
    );
    created.push(tr);
  }
  return created;
}
