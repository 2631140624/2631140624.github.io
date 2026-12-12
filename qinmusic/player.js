(() => {
  // === Equalizer configuration mirrored directly from qinmusic EqualizerController.kt ===
  const EQ_FREQS = [60, 230, 910, 3600, 14000];
  const EQ_LABELS = ["60Hz", "230Hz", "910Hz", "3.6k", "14k"];
  const EQ_PRESETS = [
    { name: "原声", bandsMb: [0, 0, 0, 0, 0] },
    { name: "流行", bandsMb: [-100, 250, 420, 280, -80] },
    { name: "低音增强", bandsMb: [650, 420, 80, 0, 120] },
    { name: "人声清澈", bandsMb: [-180, 120, 460, 380, 120] },
    { name: "摇滚", bandsMb: [480, 220, -120, 280, 520] },
    { name: "古典", bandsMb: [380, 200, -60, 260, 420] },
    { name: "深夜轻柔", bandsMb: [220, 100, -100, -180, -240] },
    { name: "自定义", bandsMb: [0, 0, 0, 0, 0] }
  ];

  // === Built-in Curated Tracks (synthesized offline into real WAV Blobs for 100% reliability + EQ) ===
  const CURATED_SPECS = [
    {
      id: "curated-rain-pine",
      title: "雨后松烟",
      artist: "清音实验室",
      album: "氛围演示专辑",
      sourceType: "curated",
      palette: ["#4E1625", "#1B1928", "#FF375F"],
      durationSec: 44,
      bpm: 76,
      chords: [
        [174.61, 220.0, 261.63, 329.63],
        [164.81, 196.0, 246.94, 293.66],
        [146.83, 174.61, 220.0, 261.63],
        [130.81, 196.0, 246.94, 329.63]
      ],
      melody: [523.25, 493.88, 440.0, 392.0, 440.0, 523.25, 587.33, 523.25, 659.25, 587.33, 523.25, 440.0],
      texture: "rain",
      lyrics: [
        { time: 0.0, text: "细雨停在窗沿，松针挂着微光" },
        { time: 5.5, text: "把繁杂的界面关掉，只留声音在场" },
        { time: 11.5, text: "和弦在低频里缓缓铺开" },
        { time: 17.5, text: "拖动五段均衡器，听见空气变得清透" },
        { time: 23.5, text: "不需要多余的按钮与打扰" },
        { time: 29.5, text: "本地歌单、开源电台与滚动歌词都在这里" },
        { time: 35.5, text: "让音乐回到最干净的状态" },
        { time: 40.5, text: "清音 Web，随时打开即刻聆听" }
      ]
    },
    {
      id: "curated-midnight-coast",
      title: "午夜海岸",
      artist: "清音实验室",
      album: "夜航合成器手记",
      sourceType: "curated",
      palette: ["#102A49", "#0B1324", "#4DA3FF"],
      durationSec: 46,
      bpm: 88,
      chords: [
        [130.81, 164.81, 196.0, 246.94],
        [110.0, 164.81, 196.0, 261.63],
        [146.83, 174.61, 220.0, 261.63],
        [98.0, 146.83, 196.0, 246.94]
      ],
      melody: [392.0, 440.0, 493.88, 523.25, 493.88, 392.0, 329.63, 392.0, 440.0, 523.25, 587.33, 523.25],
      texture: "pulse",
      lyrics: [
        { time: 0.0, text: "零点后的海面吹来温热的风" },
        { time: 6.0, text: "合成器琶音像远处灯塔的节拍" },
        { time: 12.5, text: "点击任意一行歌词即可直达这一秒" },
        { time: 19.0, text: "切到低音增强，感受鼓点下潜的厚度" },
        { time: 25.5, text: "或者打开睡眠定时，放心闭上双眼" },
        { time: 32.0, text: "时间走到尽头时，旋律会轻声停下" },
        { time: 39.0, text: "祝你在午夜海岸拥有好梦" }
      ]
    },
    {
      id: "curated-bamboo-breeze",
      title: "清风竹影",
      artist: "清音实验室",
      album: "东方五声小品",
      sourceType: "curated",
      palette: ["#123B31", "#0C1D1A", "#30D158"],
      durationSec: 42,
      bpm: 72,
      chords: [
        [146.83, 220.0, 293.66, 329.63],
        [164.81, 220.0, 293.66, 392.0],
        [130.81, 196.0, 261.63, 329.63],
        [146.83, 220.0, 261.63, 329.63]
      ],
      melody: [587.33, 523.25, 440.0, 392.0, 440.0, 587.33, 659.25, 587.33, 523.25, 440.0],
      texture: "pluck",
      lyrics: [
        { time: 0.0, text: "风过竹林，拨动清脆的五声音阶" },
        { time: 6.5, text: "留白之处，同样是旋律的一部分" },
        { time: 13.0, text: "试着把你的 MP3 或 FLAC 拖进这个窗口" },
        { time: 19.5, text: "连同同名 LRC 歌词一起，立刻离线播放" },
        { time: 26.5, text: "也可以切换到全球电台，听见远方的爵士与古典" },
        { time: 34.0, text: "一曲清风，陪你写完下一行代码" }
      ]
    }
  ];

  // === DOM References ===
  const audioMain = document.getElementById("audioEngine");
  const audioDirect = document.getElementById("directAudioEngine");
  const ambientLayer = document.getElementById("ambientLayer");
  const artworkFrame = document.getElementById("artworkFrame");
  const artworkCanvas = document.getElementById("artworkCanvas");
  const spectrumCanvas = document.getElementById("spectrumCanvas");
  const trackTitleEl = document.getElementById("trackTitle");
  const trackArtistEl = document.getElementById("trackArtist");
  const statusNoteEl = document.getElementById("statusNote");
  const seekBar = document.getElementById("seekBar");
  const currentTimeEl = document.getElementById("currentTime");
  const totalTimeEl = document.getElementById("totalTime");
  const playBtn = document.getElementById("playBtn");
  const prevBtn = document.getElementById("prevBtn");
  const nextBtn = document.getElementById("nextBtn");
  const modeBtn = document.getElementById("modeBtn");
  const muteBtn = document.getElementById("muteBtn");
  const volumeBar = document.getElementById("volumeBar");
  const volumeValue = document.getElementById("volumeValue");
  const themeToggle = document.getElementById("themeToggle");
  const lyricsContainer = document.getElementById("lyricsContainer");
  const queueList = document.getElementById("queueList");
  const sleepSelect = document.getElementById("sleepSelect");
  const sleepCountdown = document.getElementById("sleepCountdown");
  const eqEnabledToggle = document.getElementById("eqEnabledToggle");
  const eqPresetSelect = document.getElementById("eqPresetSelect");
  const eqSliders = document.getElementById("eqSliders");
  const curatedList = document.getElementById("curatedList");
  const localList = document.getElementById("localList");
  const localDropzone = document.getElementById("localDropzone");
  const localFileInput = document.getElementById("localFileInput");
  const radioSearchForm = document.getElementById("radioSearchForm");
  const radioSearchInput = document.getElementById("radioSearchInput");
  const radioGenreSelect = document.getElementById("radioGenreSelect");
  const radioStatus = document.getElementById("radioStatus");
  const radioList = document.getElementById("radioList");
  const globalDropHint = document.getElementById("globalDropHint");

  // === State ===
  const state = {
    queue: [],
    localTracks: [],
    radioTracks: [],
    currentIndex: 0,
    isPlaying: false,
    useDirectEngine: false,
    repeatMode: "list", // "list" | "one" | "shuffle"
    volume: 0.85,
    muted: false,
    eqEnabled: true,
    eqPresetIndex: 0,
    eqBandsMb: [0, 0, 0, 0, 0],
    sleepMode: "off",
    sleepEndTime: 0,
    activeLyricIndex: -1,
    seeking: false,
    radioLoaded: false
  };

  // === Web Audio Graph ===
  let audioCtx = null;
  let sourceNode = null;
  let eqFilters = [];
  let analyserNode = null;
  let freqData = null;

  function ensureAudioGraph() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) {
      audioCtx = new AudioCtx();
      sourceNode = audioCtx.createMediaElementSource(audioMain);
      eqFilters = EQ_FREQS.map((freq, idx) => {
        const filter = audioCtx.createBiquadFilter();
        if (idx === 0) filter.type = "lowshelf";
        else if (idx === EQ_FREQS.length - 1) filter.type = "highshelf";
        else {
          filter.type = "peaking";
          filter.Q.value = 1.1;
        }
        filter.frequency.value = freq;
        filter.gain.value = 0;
        return filter;
      });
      analyserNode = audioCtx.createAnalyser();
      analyserNode.fftSize = 128;
      freqData = new Uint8Array(analyserNode.frequencyBinCount);

      let prev = sourceNode;
      eqFilters.forEach((f) => {
        prev.connect(f);
        prev = f;
      });
      prev.connect(analyserNode);
      analyserNode.connect(audioCtx.destination);
      applyEqToAudio();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  }

  function applyEqToAudio() {
    if (!eqFilters.length) return;
    eqFilters.forEach((filter, idx) => {
      const db = state.eqEnabled ? state.eqBandsMb[idx] / 100 : 0;
      filter.gain.value = db;
    });
  }

  // === Synthesize Curated Tracks into real WAV Blobs ===
  function synthesizeTrackWav(spec) {
    const sampleRate = 22050;
    const totalSamples = Math.floor(sampleRate * spec.durationSec);
    const left = new Float32Array(totalSamples);
    const right = new Float32Array(totalSamples);

    const beatSec = 60 / spec.bpm;
    const barSec = beatSec * 4;
    let noiseSeed = 1337;
    function nextNoise() {
      noiseSeed = (noiseSeed * 16807) % 2147483647;
      return (noiseSeed / 2147483647) * 2 - 1;
    }

    let rainLowL = 0;
    let rainLowR = 0;

    for (let i = 0; i < totalSamples; i++) {
      const t = i / sampleRate;
      const barIdx = Math.floor(t / barSec);
      const barPos = (t % barSec) / barSec;
      const chord = spec.chords[barIdx % spec.chords.length];

      // Global fade in/out
      let globalEnv = 1;
      if (t < 1.2) globalEnv = t / 1.2;
      else if (t > spec.durationSec - 2.0) globalEnv = Math.max(0, (spec.durationSec - t) / 2.0);

      // Warm pad chord envelope per bar
      const padEnv = Math.sin(Math.min(1, barPos / 0.14) * Math.PI * 0.5) * Math.pow(1 - barPos, 0.45);
      let padL = 0;
      let padR = 0;
      for (let c = 0; c < chord.length; c++) {
        const f = chord[c];
        const s1 = Math.sin(2 * Math.PI * f * t);
        const s2 = Math.sin(2 * Math.PI * (f * 1.003) * t + c);
        const harm = 0.25 * Math.sin(2 * Math.PI * (f * 2) * t);
        const weight = c === 0 ? 0.24 : 0.11;
        padL += (s1 + harm) * weight * padEnv;
        padR += (s2 + harm) * weight * padEnv;
      }

      // Melody note every 2 beats (or 1.5 beats for pulse)
      const noteInterval = spec.texture === "pulse" ? beatSec : beatSec * 2;
      const noteIdx = Math.floor(t / noteInterval);
      const noteT = t - noteIdx * noteInterval;
      const mFreq = spec.melody[noteIdx % spec.melody.length];
      const attack = Math.min(1, noteT / 0.025);
      const decayRate = spec.texture === "pluck" ? 4.8 : 2.6;
      const noteEnv = attack * Math.exp(-noteT * decayRate);
      const melWave =
        Math.sin(2 * Math.PI * mFreq * noteT) +
        (spec.texture === "pluck" ? 0.35 * Math.sin(2 * Math.PI * mFreq * 2 * noteT) * Math.exp(-noteT * 7) : 0.18 * Math.sin(2 * Math.PI * mFreq * 2 * noteT));
      const pan = 0.5 + 0.28 * Math.sin(noteIdx * 1.3);
      const melL = melWave * noteEnv * 0.18 * (1 - pan * 0.4);
      const melR = melWave * noteEnv * 0.18 * (0.6 + pan * 0.4);

      // Subtle rhythm or rain texture
      let texL = 0;
      let texR = 0;
      if (spec.texture === "rain") {
        rainLowL = rainLowL * 0.94 + nextNoise() * 0.06;
        rainLowR = rainLowR * 0.94 + nextNoise() * 0.06;
        texL = rainLowL * 0.11;
        texR = rainLowR * 0.11;
      } else if (spec.texture === "pulse") {
        const beatPos = t % beatSec;
        const kickEnv = Math.exp(-beatPos * 16);
        const kickFreq = 52 + 88 * Math.exp(-beatPos * 26);
        const kick = Math.sin(2 * Math.PI * kickFreq * beatPos) * kickEnv * 0.24;
        texL = kick;
        texR = kick;
      } else {
        // Gentle bamboo wind chime shimmer
        const subBeat = t % (beatSec * 0.5);
        const shEnv = Math.exp(-subBeat * 9);
        const hi = Math.sin(2 * Math.PI * (mFreq * 2) * subBeat) * shEnv * 0.03;
        texL = hi;
        texR = hi * 0.8;
      }

      left[i] = Math.max(-0.95, Math.min(0.95, (padL + melL + texL) * globalEnv));
      right[i] = Math.max(-0.95, Math.min(0.95, (padR + melR + texR) * globalEnv));
    }

    return encodeWavBlob(left, right, sampleRate);
  }

  function encodeWavBlob(left, right, sampleRate) {
    const numChannels = 2;
    const numSamples = left.length;
    const dataBytes = numSamples * numChannels * 2;
    const buffer = new ArrayBuffer(44 + dataBytes);
    const view = new DataView(buffer);

    function writeStr(offset, str) {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    }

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

    let offset = 44;
    for (let i = 0; i < numSamples; i++) {
      const l = Math.max(-1, Math.min(1, left[i]));
      const r = Math.max(-1, Math.min(1, right[i]));
      view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
      view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
      offset += 4;
    }

    return new Blob([buffer], { type: "audio/wav" });
  }

  // === Artwork Canvas Renderer ===
  function drawArtwork(track) {
    const ctx = artworkCanvas.getContext("2d");
    const w = artworkCanvas.width;
    const h = artworkCanvas.height;
    const [c1, c2, c3] = track.palette || ["#4E1625", "#1B1928", "#FF375F"];

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, c1);
    grad.addColorStop(1, c2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle luminous orb
    const orb = ctx.createRadialGradient(w * 0.72, h * 0.28, 12, w * 0.72, h * 0.28, w * 0.62);
    orb.addColorStop(0, c3 + "88");
    orb.addColorStop(1, "transparent");
    ctx.fillStyle = orb;
    ctx.fillRect(0, 0, w, h);

    // Minimalist geometric acoustic rings
    ctx.save();
    ctx.translate(w / 2, h / 2);
    [156, 118, 80, 42].forEach((r, idx) => {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = idx === 2 ? c3 + "cc" : "rgba(255,255,255,0.16)";
      ctx.lineWidth = idx === 2 ? 3 : 1.5;
      ctx.stroke();
    });
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.restore();

    // Update ambient backdrop CSS variables
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    if (isDark) {
      ambientLayer.style.setProperty("--ambient-primary", c1 + "99");
      ambientLayer.style.setProperty("--ambient-secondary", c2 + "bb");
    } else {
      ambientLayer.style.setProperty("--ambient-primary", c3 + "24");
      ambientLayer.style.setProperty("--ambient-secondary", c1 + "1a");
    }
  }

  // === Spectrum Visualizer ===
  function renderSpectrum() {
    const ctx = spectrumCanvas.getContext("2d");
    const { width, height } = spectrumCanvas;
    ctx.clearRect(0, 0, width, height);

    const bars = 36;
    const gap = 5;
    const barW = (width - gap * (bars - 1)) / bars;
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const accent = isDark ? "#ff375f" : "#fa243c";
    const muted = isDark ? "rgba(255,255,255,0.18)" : "rgba(28,28,30,0.14)";

    if (state.isPlaying && analyserNode && !state.useDirectEngine) {
      analyserNode.getByteFrequencyData(freqData);
      for (let i = 0; i < bars; i++) {
        const bin = Math.min(freqData.length - 1, Math.floor(i * 1.45) + 1);
        const val = freqData[bin] / 255;
        const barH = Math.max(4, val * (height - 4));
        const x = i * (barW + gap);
        const y = (height - barH) / 2;
        ctx.fillStyle = val > 0.48 ? accent : muted;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, 3);
        ctx.fill();
      }
    } else if (state.isPlaying && state.useDirectEngine) {
      // Gentle simulated wave for direct non-CORS radio streams
      const now = performance.now() / 240;
      for (let i = 0; i < bars; i++) {
        const wave = 0.25 + 0.55 * Math.abs(Math.sin(now + i * 0.42) * Math.cos(now * 0.6 - i * 0.18));
        const barH = Math.max(4, wave * (height - 6));
        const x = i * (barW + gap);
        const y = (height - barH) / 2;
        ctx.fillStyle = wave > 0.55 ? accent : muted;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, 3);
        ctx.fill();
      }
    } else {
      for (let i = 0; i < bars; i++) {
        const barH = 4 + 4 * Math.sin((i / bars) * Math.PI);
        const x = i * (barW + gap);
        const y = (height - barH) / 2;
        ctx.fillStyle = muted;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, 3);
        ctx.fill();
      }
    }
    requestAnimationFrame(renderSpectrum);
  }

  // === Helpers ===
  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "00:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function activeAudio() {
    return state.useDirectEngine ? audioDirect : audioMain;
  }

  function currentTrack() {
    return state.queue[state.currentIndex] || null;
  }

  function parseLrc(text) {
    const lines = text.split(/\r?\n/);
    const parsed = [];
    const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
    for (const raw of lines) {
      const content = raw.replace(regex, "").trim();
      if (!content) continue;
      let m;
      regex.lastIndex = 0;
      while ((m = regex.exec(raw)) !== null) {
        const min = parseInt(m[1], 10);
        const sec = parseInt(m[2], 10);
        const msStr = m[3] || "0";
        const ms = parseInt(msStr.padEnd(3, "0"), 10);
        parsed.push({ time: min * 60 + sec + ms / 1000, text: content });
      }
    }
    return parsed.sort((a, b) => a.time - b.time);
  }

  function baseFileName(name) {
    return name.replace(/\.[^/.]+$/, "").toLowerCase();
  }

  // === Render UI ===
  function renderTrackHeader() {
    const track = currentTrack();
    if (!track) return;
    trackTitleEl.textContent = track.title;
    trackArtistEl.textContent = track.album ? `${track.artist} · ${track.album}` : track.artist;
    drawArtwork(track);
    renderLyrics(track);
    renderQueue();
    renderCuratedList();
    renderLocalList();
    renderRadioList();
  }

  function renderLyrics(track) {
    lyricsContainer.innerHTML = "";
    state.activeLyricIndex = -1;
    if (!track || !track.lyrics || !track.lyrics.length) {
      const p = document.createElement("p");
      p.className = "lyric-empty";
      p.textContent =
        track && track.sourceType === "radio"
          ? "正在收听在线网络电台直播，暂无时间轴歌词。"
          : "当前曲目未附带歌词。拖入同名 .lrc 文件即可自动匹配大字滚动歌词。";
      lyricsContainer.appendChild(p);
      return;
    }

    track.lyrics.forEach((line, idx) => {
      const p = document.createElement("p");
      p.className = "lyric-line";
      p.textContent = line.text;
      p.dataset.index = String(idx);
      p.addEventListener("click", () => {
        const audio = activeAudio();
        if (Number.isFinite(audio.duration)) {
          audio.currentTime = line.time;
          if (!state.isPlaying) playCurrent();
        }
      });
      lyricsContainer.appendChild(p);
    });
  }

  function syncLyrics(nowSec) {
    const track = currentTrack();
    if (!track || !track.lyrics || !track.lyrics.length) return;
    let idx = -1;
    for (let i = 0; i < track.lyrics.length; i++) {
      if (nowSec >= track.lyrics[i].time) idx = i;
      else break;
    }
    if (idx !== state.activeLyricIndex) {
      state.activeLyricIndex = idx;
      const nodes = lyricsContainer.querySelectorAll(".lyric-line");
      nodes.forEach((node, i) => {
        node.classList.toggle("is-active", i === idx);
      });
      if (idx >= 0 && nodes[idx]) {
        nodes[idx].scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }

  function renderQueue() {
    queueList.innerHTML = "";
    let dragFromIndex = -1;

    state.queue.forEach((track, idx) => {
      const li = document.createElement("li");
      li.className = `queue-item${idx === state.currentIndex ? " is-current" : ""}`;
      li.draggable = true;

      li.innerHTML = `
        <span class="queue-handle" title="拖动调整顺序" aria-hidden="true">⋮⋮</span>
        <div class="item-info">
          <span class="item-title"></span>
          <span class="item-sub"></span>
        </div>
        <div class="item-actions">
          <span>${track.sourceType === "radio" ? "电台" : track.durationSec ? formatTime(track.durationSec) : "音频"}</span>
          <button type="button" class="remove-btn" aria-label="从队列移除">移除</button>
        </div>
      `;
      li.querySelector(".item-title").textContent = track.title;
      li.querySelector(".item-sub").textContent = track.artist;

      li.addEventListener("click", (e) => {
        if (e.target.closest(".remove-btn")) return;
        loadAndPlayIndex(idx);
      });

      li.querySelector(".remove-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        if (state.queue.length <= 1) {
          statusNoteEl.textContent = "队列至少保留一首曲目";
          return;
        }
        const removingCurrent = idx === state.currentIndex;
        state.queue.splice(idx, 1);
        if (idx < state.currentIndex) state.currentIndex -= 1;
        else if (state.currentIndex >= state.queue.length) state.currentIndex = 0;
        if (removingCurrent) loadAndPlayIndex(state.currentIndex);
        else renderQueue();
      });

      li.addEventListener("dragstart", () => {
        dragFromIndex = idx;
        li.classList.add("is-dragging");
      });

      li.addEventListener("dragend", () => {
        li.classList.remove("is-dragging");
      });

      li.addEventListener("dragover", (e) => {
        e.preventDefault();
      });

      li.addEventListener("drop", (e) => {
        e.preventDefault();
        if (dragFromIndex < 0 || dragFromIndex === idx) return;
        const currentId = currentTrack()?.id;
        const [moved] = state.queue.splice(dragFromIndex, 1);
        state.queue.splice(idx, 0, moved);
        state.currentIndex = Math.max(0, state.queue.findIndex((t) => t.id === currentId));
        renderQueue();
      });

      queueList.appendChild(li);
    });
  }

  function renderCuratedList() {
    curatedList.innerHTML = "";
    const curId = currentTrack()?.id;
    state.queue
      .filter((t) => t.sourceType === "curated")
      .forEach((track) => {
        const li = document.createElement("li");
        li.className = `track-item${track.id === curId ? " is-current" : ""}`;
        const [c1, c2] = track.palette;
        li.innerHTML = `
          <span class="track-swatch" style="background: linear-gradient(135deg, ${c1}, ${c2})"></span>
          <div class="item-info">
            <span class="item-title"></span>
            <span class="item-sub"></span>
          </div>
          <span class="item-actions">${formatTime(track.durationSec)}</span>
        `;
        li.querySelector(".item-title").textContent = track.title;
        li.querySelector(".item-sub").textContent = `${track.artist} · ${track.album}`;
        li.addEventListener("click", () => {
          const idx = state.queue.findIndex((t) => t.id === track.id);
          if (idx >= 0) loadAndPlayIndex(idx);
        });
        curatedList.appendChild(li);
      });
  }

  function renderLocalList() {
    localList.innerHTML = "";
    if (!state.localTracks.length) {
      const li = document.createElement("li");
      li.className = "radio-status";
      li.textContent = "暂未导入本地音频，可随时拖拽文件到页面任意位置。";
      localList.appendChild(li);
      return;
    }
    const curId = currentTrack()?.id;
    state.localTracks.forEach((track) => {
      const li = document.createElement("li");
      li.className = `track-item${track.id === curId ? " is-current" : ""}`;
      li.innerHTML = `
        <span class="track-swatch" style="background: linear-gradient(135deg, ${track.palette[0]}, ${track.palette[1]})"></span>
        <div class="item-info">
          <span class="item-title"></span>
          <span class="item-sub"></span>
        </div>
        <span class="item-actions">${track.lyrics?.length ? "已配歌词" : "本地文件"}</span>
      `;
      li.querySelector(".item-title").textContent = track.title;
      li.querySelector(".item-sub").textContent = track.artist;
      li.addEventListener("click", () => {
        let idx = state.queue.findIndex((t) => t.id === track.id);
        if (idx < 0) {
          state.queue.push(track);
          idx = state.queue.length - 1;
        }
        loadAndPlayIndex(idx);
      });
      localList.appendChild(li);
    });
  }

  function renderRadioList() {
    radioList.innerHTML = "";
    const curId = currentTrack()?.id;
    state.radioTracks.forEach((station) => {
      const li = document.createElement("li");
      li.className = `track-item${station.id === curId ? " is-current" : ""}`;
      li.innerHTML = `
        <span class="track-swatch" style="background: linear-gradient(135deg, ${station.palette[0]}, ${station.palette[1]})"></span>
        <div class="item-info">
          <span class="item-title"></span>
          <span class="item-sub"></span>
        </div>
        <span class="item-actions">${station.bitrate ? station.bitrate + " kbps" : "在线流"}</span>
      `;
      li.querySelector(".item-title").textContent = station.title;
      li.querySelector(".item-sub").textContent = station.artist;
      li.addEventListener("click", () => {
        let idx = state.queue.findIndex((t) => t.id === station.id);
        if (idx < 0) {
          state.queue.push(station);
          idx = state.queue.length - 1;
        }
        loadAndPlayIndex(idx);
      });
      radioList.appendChild(li);
    });
  }

  // === Playback Engine ===
  function stopBothEngines() {
    audioMain.pause();
    audioDirect.pause();
  }

  function syncPlayStateUI(playing) {
    state.isPlaying = playing;
    playBtn.classList.toggle("is-playing", playing);
    artworkFrame.classList.toggle("is-playing", playing);
  }

  async function ensureTrackUrl(track) {
    if (track.url) return track.url;
    if (track.sourceType === "curated") {
      statusNoteEl.textContent = "正在合成无损演示音轨...";
      const blob = synthesizeTrackWav(track);
      track.url = URL.createObjectURL(blob);
      statusNoteEl.textContent = "";
      return track.url;
    }
    return "";
  }

  async function loadTrack(index, autoplay = false) {
    if (!state.queue.length) return;
    state.currentIndex = (index + state.queue.length) % state.queue.length;
    const track = currentTrack();
    stopBothEngines();
    statusNoteEl.textContent = "";
    seekBar.value = 0;
    currentTimeEl.textContent = "00:00";
    totalTimeEl.textContent = track.sourceType === "radio" ? "直播流" : formatTime(track.durationSec || 0);
    renderTrackHeader();

    const url = await ensureTrackUrl(track);
    if (!url) return;

    if (track.sourceType === "radio") {
      // Radio streams often omit CORS headers; use direct audio channel for reliability
      state.useDirectEngine = true;
      audioDirect.src = url;
      audioDirect.volume = state.muted ? 0 : state.volume;
      statusNoteEl.textContent = "电台直连模式（均衡器对精选与本地音频生效）";
    } else {
      state.useDirectEngine = false;
      audioMain.src = url;
      audioMain.volume = state.muted ? 0 : state.volume;
    }

    if (autoplay) {
      await playCurrent();
    } else {
      syncPlayStateUI(false);
    }
  }

  async function playCurrent() {
    const track = currentTrack();
    if (!track) return;
    if (!track.url) {
      await loadTrack(state.currentIndex, true);
      return;
    }
    try {
      if (!state.useDirectEngine) {
        ensureAudioGraph();
        if (!audioMain.src) audioMain.src = track.url;
        await audioMain.play();
      } else {
        if (!audioDirect.src) audioDirect.src = track.url;
        await audioDirect.play();
      }
      syncPlayStateUI(true);
    } catch (err) {
      syncPlayStateUI(false);
      statusNoteEl.textContent =
        track.sourceType === "radio"
          ? "该电台流暂时无法连接，请切换其他电台或本地曲目。"
          : "浏览器阻止了自动播放，请再次点击播放按钮。";
    }
  }

  function pauseCurrent() {
    activeAudio().pause();
    syncPlayStateUI(false);
  }

  function loadAndPlayIndex(idx) {
    loadTrack(idx, true);
  }

  function playNext(autoEnded = false) {
    if (autoEnded && state.sleepMode === "track") {
      setSleepMode("off");
      pauseCurrent();
      statusNoteEl.textContent = "已播完当前曲目，睡眠定时停止播放。";
      return;
    }
    if (state.repeatMode === "one" && autoEnded) {
      const audio = activeAudio();
      audio.currentTime = 0;
      playCurrent();
      return;
    }
    if (state.repeatMode === "shuffle" && state.queue.length > 1) {
      let nextIdx = state.currentIndex;
      while (nextIdx === state.currentIndex) {
        nextIdx = Math.floor(Math.random() * state.queue.length);
      }
      loadAndPlayIndex(nextIdx);
      return;
    }
    loadAndPlayIndex(state.currentIndex + 1);
  }

  function playPrev() {
    const audio = activeAudio();
    if (audio.currentTime > 4) {
      audio.currentTime = 0;
      return;
    }
    loadAndPlayIndex(state.currentIndex - 1);
  }

  // Audio events
  [audioMain, audioDirect].forEach((el) => {
    el.addEventListener("timeupdate", () => {
      if (el !== activeAudio() || state.seeking) return;
      const track = currentTrack();
      if (track && track.sourceType === "radio") {
        currentTimeEl.textContent = formatTime(el.currentTime);
        totalTimeEl.textContent = "直播流";
        return;
      }
      const dur = el.duration;
      if (Number.isFinite(dur) && dur > 0) {
        seekBar.max = dur;
        seekBar.value = el.currentTime;
        currentTimeEl.textContent = formatTime(el.currentTime);
        totalTimeEl.textContent = formatTime(dur);
        syncLyrics(el.currentTime);
      }
    });

    el.addEventListener("ended", () => {
      if (el !== activeAudio()) return;
      playNext(true);
    });

    el.addEventListener("error", () => {
      if (el !== activeAudio()) return;
      syncPlayStateUI(false);
      statusNoteEl.textContent = "音频流加载失败，建议切换其他曲目或电台。";
    });
  });

  // === Controls Binding ===
  playBtn.addEventListener("click", () => {
    if (state.isPlaying) pauseCurrent();
    else playCurrent();
  });

  prevBtn.addEventListener("click", playPrev);
  nextBtn.addEventListener("click", () => playNext(false));

  modeBtn.addEventListener("click", () => {
    const order = ["list", "one", "shuffle"];
    const next = order[(order.indexOf(state.repeatMode) + 1) % order.length];
    state.repeatMode = next;
    const labels = { list: "顺序循环", one: "单曲循环", shuffle: "随机播放" };
    modeBtn.title = labels[next];
    modeBtn.classList.toggle("is-active", next !== "list");
    statusNoteEl.textContent = `播放模式：${labels[next]}`;
  });

  muteBtn.addEventListener("click", () => {
    state.muted = !state.muted;
    muteBtn.classList.toggle("is-muted", state.muted);
    audioMain.volume = state.muted ? 0 : state.volume;
    audioDirect.volume = state.muted ? 0 : state.volume;
  });

  volumeBar.addEventListener("input", () => {
    state.volume = parseFloat(volumeBar.value);
    state.muted = state.volume === 0;
    muteBtn.classList.toggle("is-muted", state.muted);
    audioMain.volume = state.volume;
    audioDirect.volume = state.volume;
    volumeValue.textContent = `${Math.round(state.volume * 100)}%`;
  });

  seekBar.addEventListener("input", () => {
    state.seeking = true;
    currentTimeEl.textContent = formatTime(parseFloat(seekBar.value));
  });

  seekBar.addEventListener("change", () => {
    const audio = activeAudio();
    if (Number.isFinite(audio.duration)) {
      audio.currentTime = parseFloat(seekBar.value);
    }
    state.seeking = false;
  });

  // === Theme Switch ===
  const THEME_KEY = "xiaolong-theme";
  function applyTheme(mode) {
    const isDark = mode === "dark";
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    themeToggle.checked = isDark;
    if (currentTrack()) drawArtwork(currentTrack());
  }
  const savedTheme = localStorage.getItem(THEME_KEY) || "dark";
  applyTheme(savedTheme);
  themeToggle.addEventListener("change", () => {
    const next = themeToggle.checked ? "dark" : "light";
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
  });

  // === Tabs & Source Switch ===
  const panelTabs = document.querySelectorAll(".panel-tab");
  const tabPanes = document.querySelectorAll(".tab-pane");
  const sourceTabs = document.querySelectorAll("[data-source-tab]");
  const sourceViews = document.querySelectorAll(".source-view");

  function openPanel(name) {
    panelTabs.forEach((btn) => {
      const active = btn.dataset.panel === name;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    tabPanes.forEach((pane) => {
      pane.classList.toggle("is-active", pane.id === `pane-${name}`);
    });
  }

  function openSource(source) {
    sourceTabs.forEach((btn) => {
      const active = btn.dataset.sourceTab === source;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    sourceViews.forEach((view) => {
      view.classList.toggle("is-active", view.id === `source-${source}`);
    });
    openPanel("library");
    if (source === "radio" && !state.radioLoaded) {
      fetchRadioStations("lofi");
    }
  }

  panelTabs.forEach((btn) => {
    btn.addEventListener("click", () => openPanel(btn.dataset.panel));
  });

  sourceTabs.forEach((btn) => {
    btn.addEventListener("click", () => openSource(btn.dataset.sourceTab));
  });

  // === Equalizer UI ===
  function buildEqualizerUI() {
    eqPresetSelect.innerHTML = "";
    EQ_PRESETS.forEach((preset, idx) => {
      const opt = document.createElement("option");
      opt.value = String(idx);
      opt.textContent = preset.name;
      eqPresetSelect.appendChild(opt);
    });

    eqSliders.innerHTML = "";
    EQ_LABELS.forEach((label, idx) => {
      const band = document.createElement("div");
      band.className = "eq-band";
      band.innerHTML = `
        <span class="eq-db" id="eqDb-${idx}">0.0 dB</span>
        <div class="eq-range-wrap">
          <input type="range" class="eq-range" id="eqRange-${idx}" min="-1200" max="1200" step="50" value="0" aria-label="${label} 增益">
        </div>
        <span class="eq-freq">${label}</span>
      `;
      const input = band.querySelector("input");
      input.addEventListener("input", () => {
        state.eqBandsMb[idx] = parseInt(input.value, 10);
        state.eqPresetIndex = EQ_PRESETS.length - 1;
        eqPresetSelect.value = String(state.eqPresetIndex);
        updateEqDisplay();
        applyEqToAudio();
      });
      eqSliders.appendChild(band);
    });

    eqEnabledToggle.addEventListener("change", () => {
      state.eqEnabled = eqEnabledToggle.checked;
      eqSliders.classList.toggle("is-disabled", !state.eqEnabled);
      applyEqToAudio();
    });

    eqPresetSelect.addEventListener("change", () => {
      const idx = parseInt(eqPresetSelect.value, 10);
      state.eqPresetIndex = idx;
      if (idx < EQ_PRESETS.length - 1) {
        state.eqBandsMb = [...EQ_PRESETS[idx].bandsMb];
      }
      updateEqDisplay();
      applyEqToAudio();
    });
  }

  function updateEqDisplay() {
    state.eqBandsMb.forEach((mb, idx) => {
      const range = document.getElementById(`eqRange-${idx}`);
      const dbEl = document.getElementById(`eqDb-${idx}`);
      if (range) range.value = String(mb);
      if (dbEl) {
        const db = (mb / 100).toFixed(1);
        dbEl.textContent = `${mb > 0 ? "+" : ""}${db} dB`;
      }
    });
  }

  // === Sleep Timer ===
  let sleepInterval = null;

  function setSleepMode(mode) {
    state.sleepMode = mode;
    sleepSelect.value = mode;
    if (sleepInterval) clearInterval(sleepInterval);
    sleepInterval = null;

    if (mode === "off") {
      state.sleepEndTime = 0;
      sleepCountdown.textContent = "";
      return;
    }
    if (mode === "track") {
      state.sleepEndTime = 0;
      sleepCountdown.textContent = "本曲结束即停";
      return;
    }
    const mins = parseInt(mode, 10);
    state.sleepEndTime = Date.now() + mins * 60 * 1000;
    const tick = () => {
      const leftMs = state.sleepEndTime - Date.now();
      if (leftMs <= 0) {
        setSleepMode("off");
        pauseCurrent();
        statusNoteEl.textContent = "睡眠定时结束，已暂停播放。";
        return;
      }
      sleepCountdown.textContent = `剩余 ${formatTime(leftMs / 1000)}`;
    };
    tick();
    sleepInterval = setInterval(tick, 1000);
  }

  sleepSelect.addEventListener("change", () => setSleepMode(sleepSelect.value));

  // === Local Audio + LRC Import ===
  const pendingLrcMap = new Map();
  const localPalettes = [
    ["#5E2341", "#1B1526", "#FF5C8A"],
    ["#1F3C5A", "#101A28", "#58B4FF"],
    ["#3D2F1C", "#181410", "#FF9F0A"],
    ["#1C453B", "#0F1D1A", "#30D158"]
  ];

  async function handleImportedFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    // First pass: collect .lrc files
    for (const file of files) {
      if (file.name.toLowerCase().endsWith(".lrc")) {
        const text = await file.text();
        const key = baseFileName(file.name);
        const parsed = parseLrc(text);
        pendingLrcMap.set(key, parsed);
        // Attach to already imported local tracks if matched
        state.localTracks.forEach((t) => {
          if (t.matchKey === key) t.lyrics = parsed;
        });
      }
    }

    // Second pass: collect audio files
    let firstAddedIndex = -1;
    for (const file of files) {
      const lower = file.name.toLowerCase();
      const isAudio = file.type.startsWith("audio/") || /\.(mp3|flac|wav|m4a|ogg|aac|opus)$/.test(lower);
      if (!isAudio) continue;

      const key = baseFileName(file.name);
      const cleanName = file.name.replace(/\.[^/.]+$/, "");
      const parts = cleanName.split(/\s-\s/);
      const artist = parts.length > 1 ? parts[0].trim() : "本地导入";
      const title = parts.length > 1 ? parts.slice(1).join(" - ").trim() : cleanName;
      const palette = localPalettes[state.localTracks.length % localPalettes.length];

      const track = {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        matchKey: key,
        title,
        artist,
        album: "本地音乐库",
        sourceType: "local",
        url: URL.createObjectURL(file),
        palette,
        lyrics: pendingLrcMap.get(key) || []
      };
      state.localTracks.push(track);
      state.queue.push(track);
      if (firstAddedIndex < 0) firstAddedIndex = state.queue.length - 1;
    }

    renderLocalList();
    renderQueue();
    if (currentTrack() && pendingLrcMap.has(currentTrack().matchKey)) {
      renderLyrics(currentTrack());
    }
    if (firstAddedIndex >= 0) {
      loadAndPlayIndex(firstAddedIndex);
      statusNoteEl.textContent = "已导入本地音频并加入播放队列";
    }
  }

  localFileInput.addEventListener("change", () => {
    handleImportedFiles(localFileInput.files);
    localFileInput.value = "";
  });

  let dragDepth = 0;
  window.addEventListener("dragenter", (e) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    dragDepth += 1;
    globalDropHint.classList.add("is-visible");
  });
  window.addEventListener("dragover", (e) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
  });
  window.addEventListener("dragleave", () => {
    if (dragDepth > 0) dragDepth -= 1;
    if (dragDepth === 0) globalDropHint.classList.remove("is-visible");
  });
  window.addEventListener("drop", (e) => {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    dragDepth = 0;
    globalDropHint.classList.remove("is-visible");
    openSource("local");
    handleImportedFiles(e.dataTransfer.files);
  });

  // === Radio Browser Public Directory ===
  const RADIO_ENDPOINTS = [
    "https://de1.api.radio-browser.info/json/stations/search",
    "https://at1.api.radio-browser.info/json/stations/search"
  ];
  const radioPalettes = [
    ["#1B2E4B", "#0F1624", "#5AC8FA"],
    ["#3B1F47", "#181020", "#BF5AF2"],
    ["#4A251B", "#1E1310", "#FF9F0A"]
  ];

  async function fetchRadioStations(query) {
    const q = (query || "lofi").trim();
    radioStatus.textContent = `正在从 Radio Browser 获取「${q}」电台...`;
    state.radioLoaded = true;

    let stations = null;
    for (const base of RADIO_ENDPOINTS) {
      try {
        const url = `${base}?name=${encodeURIComponent(q)}&limit=18&hidebroken=true&order=votes&reverse=true&is_https=true`;
        const res = await fetch(url);
        if (res.ok) {
          stations = await res.json();
          if (Array.isArray(stations) && stations.length) break;
        }
        // Try by tag if name returned empty
        const tagUrl = `${base}?tag=${encodeURIComponent(q)}&limit=18&hidebroken=true&order=votes&reverse=true&is_https=true`;
        const resTag = await fetch(tagUrl);
        if (resTag.ok) {
          stations = await resTag.json();
          if (Array.isArray(stations) && stations.length) break;
        }
      } catch (_) {
        // try next mirror
      }
    }

    if (!stations || !stations.length) {
      radioStatus.textContent = "暂时未搜索到可用 HTTPS 电台，请尝试更换英文关键词（如 jazz、classical、lofi）。";
      state.radioTracks = [];
      renderRadioList();
      return;
    }

    state.radioTracks = stations
      .filter((s) => s.url_resolved && s.url_resolved.startsWith("https://"))
      .slice(0, 14)
      .map((s, idx) => ({
        id: `radio-${s.stationuuid || idx}`,
        title: (s.name || "未命名电台").trim(),
        artist: [s.country || "全球电台", (s.tags || "").split(",").slice(0, 2).join(" / ")].filter(Boolean).join(" · "),
        album: "Radio Browser",
        sourceType: "radio",
        url: s.url_resolved,
        bitrate: s.bitrate || 0,
        palette: radioPalettes[idx % radioPalettes.length],
        lyrics: []
      }));

    radioStatus.textContent = `已加载 ${state.radioTracks.length} 个公开 HTTPS 音乐电台，点击即可收听。`;
    renderRadioList();
  }

  radioSearchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    fetchRadioStations(radioSearchInput.value || radioGenreSelect.value);
  });

  radioGenreSelect.addEventListener("change", () => {
    radioSearchInput.value = radioGenreSelect.value;
    fetchRadioStations(radioGenreSelect.value);
  });

  // === Keyboard Shortcuts ===
  window.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
    if (e.code === "Space") {
      e.preventDefault();
      if (state.isPlaying) pauseCurrent();
      else playCurrent();
    } else if (e.code === "ArrowRight") {
      const audio = activeAudio();
      if (Number.isFinite(audio.duration)) audio.currentTime = Math.min(audio.duration, audio.currentTime + 5);
    } else if (e.code === "ArrowLeft") {
      const audio = activeAudio();
      if (Number.isFinite(audio.duration)) audio.currentTime = Math.max(0, audio.currentTime - 5);
    }
  });

  // === Initialize ===
  state.queue = CURATED_SPECS.map((spec) => ({ ...spec }));
  buildEqualizerUI();
  updateEqDisplay();
  renderCuratedList();
  renderLocalList();
  loadTrack(0, false);
  renderSpectrum();
})();
