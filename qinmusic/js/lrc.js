// Faithful LrcParser + LrcLibClient (bilingual dual-track & 5 single-file heuristics + parallel fan-out)

export const BILINGUAL_DELIMITER = "\n<<<QINGYIN_TRANSLATION_LRC>>>\n";
const PARALLEL_SYNC_TOLERANCE_MS = 450;
const LEAD_TIME_MS = 180;

const TIMESTAMP_REGEX = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const OFFSET_REGEX = /^\[offset:\s*([+-]?\d+)\s*\]$/i;
const INLINE_WORD_TAG_REGEX = /<\d{1,2}:\d{2}(?:[.:]\d{1,3})?>/g;
const NOISE_TRANS_REGEX = /^(\/\/|\/|-|—|~|\s)*$/;
const HAN_REGEX = /[\u4e00-\u9fff]/g;
const LATIN_REGEX = /[A-Za-z]/g;
const KANA_HANGUL_REGEX = /[\u3040-\u30ff\uac00-\ud7af]/g;

function scriptProfile(text) {
  const han = (text.match(HAN_REGEX) || []).length;
  const latin = (text.match(LATIN_REGEX) || []).length;
  const foreign = latin + (text.match(KANA_HANGUL_REGEX) || []).length;
  return {
    han,
    foreign,
    isChineseDominant: han >= 2 && han >= foreign,
    isForeignDominant: foreign >= 3 && foreign > han * 1.3
  };
}

function isCrossScriptPair(a, b) {
  const pa = scriptProfile(a);
  const pb = scriptProfile(b);
  return (pa.isForeignDominant && pb.isChineseDominant) || (pb.isForeignDominant && pa.isChineseDominant);
}

function cleanText(raw) {
  return raw.replace(INLINE_WORD_TAG_REGEX, "").trim();
}

function parseSingleTrackLines(raw) {
  let offsetMs = 0;
  const synced = [];
  const plain = [];

  for (const line of String(raw || "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const offMatch = trimmed.match(OFFSET_REGEX);
    if (offMatch) {
      offsetMs = parseInt(offMatch[1], 10) || 0;
      continue;
    }
    if (/^\[(ti|ar|al|by|re|ve|length):/i.test(trimmed)) continue;

    TIMESTAMP_REGEX.lastIndex = 0;
    const stamps = [];
    let m;
    while ((m = TIMESTAMP_REGEX.exec(trimmed)) !== null) {
      const min = parseInt(m[1], 10);
      const sec = parseInt(m[2], 10);
      const frac = m[3] || "0";
      const ms = parseInt(frac.padEnd(3, "0").slice(0, 3), 10);
      stamps.push(Math.max(0, min * 60000 + sec * 1000 + ms + offsetMs));
    }
    const text = cleanText(trimmed.replace(TIMESTAMP_REGEX, ""));
    if (stamps.length) {
      if (!text) continue;
      for (const timeMs of stamps) {
        synced.push({ timeMs, text, translation: null });
      }
    } else if (text) {
      plain.push({ timeMs: -1, text, translation: null });
    }
  }
  return { synced, plain };
}

export function encodeBilingualRaw(primaryLrc, translationLrc) {
  if (!translationLrc || !translationLrc.trim()) return primaryLrc || "";
  return `${primaryLrc || ""}${BILINGUAL_DELIMITER}${translationLrc}`;
}

export function parseBilingualDual(primaryRaw, transRaw, sourceLabel = "双语同步歌词") {
  const p = parseSingleTrackLines(primaryRaw);
  const tr = parseSingleTrackLines(transRaw);

  if (p.synced.length && tr.synced.length) {
    const orig = p.synced.sort((a, b) => a.timeMs - b.timeMs);
    const trans = tr.synced.sort((a, b) => a.timeMs - b.timeMs);
    let matched = 0;

    for (let i = 0; i < orig.length; i++) {
      const cur = orig[i];
      const nextTime = i + 1 < orig.length ? orig[i + 1].timeMs : Infinity;
      let bestIdx = -1;
      let bestDiff = Infinity;
      for (let j = 0; j < trans.length; j++) {
        const tLine = trans[j];
        if (!tLine || NOISE_TRANS_REGEX.test(tLine.text)) continue;
        const diff = Math.abs(tLine.timeMs - cur.timeMs);
        if (diff <= PARALLEL_SYNC_TOLERANCE_MS && diff < bestDiff) {
          // Do not steal a line closer to the next original line
          if (Math.abs(tLine.timeMs - nextTime) < diff) continue;
          bestDiff = diff;
          bestIdx = j;
        }
      }
      if (bestIdx >= 0) {
        cur.translation = trans[bestIdx].text;
        matched += 1;
      }
    }
    return {
      lines: orig,
      isSynced: true,
      isInstrumental: false,
      sourceLabel,
      hasTranslation: matched > 0
    };
  }

  return parseLrc(primaryRaw, sourceLabel);
}

export function parseLrc(rawText, sourceLabel = "LRCLIB 开源歌词") {
  const raw = String(rawText || "").trim();
  if (!raw) {
    return { lines: [], isSynced: false, isInstrumental: false, sourceLabel, hasTranslation: false };
  }

  if (raw.includes(BILINGUAL_DELIMITER)) {
    const [p, t] = raw.split(BILINGUAL_DELIMITER);
    return parseBilingualDual(p, t, sourceLabel);
  }

  if (/^(纯音乐|instrumental|\[instrumental\])$/i.test(raw)) {
    return { lines: [], isSynced: false, isInstrumental: true, sourceLabel, hasTranslation: false };
  }

  const { synced, plain } = parseSingleTrackLines(raw);

  if (synced.length) {
    // Heuristic 1: Sequential dual-block rollback (prevTime - curTime >= 5000ms)
    let splitIdx = -1;
    for (let i = 1; i < synced.length; i++) {
      if (synced[i - 1].timeMs - synced[i].timeMs >= 5000 && i >= 3 && synced.length - i >= 3) {
        splitIdx = i;
        break;
      }
    }
    if (splitIdx > 0) {
      const partA = synced.slice(0, splitIdx).sort((a, b) => a.timeMs - b.timeMs);
      const partB = synced.slice(splitIdx).sort((a, b) => a.timeMs - b.timeMs);
      let hits = 0;
      for (const a of partA) {
        const match = partB.find((b) => Math.abs(b.timeMs - a.timeMs) <= PARALLEL_SYNC_TOLERANCE_MS && !NOISE_TRANS_REGEX.test(b.text));
        if (match && match.text !== a.text) {
          a.translation = match.text;
          hits += 1;
        }
      }
      if (hits >= 2) {
        return { lines: partA, isSynced: true, isInstrumental: false, sourceLabel, hasTranslation: true };
      }
    }

    // Sort chronologically
    const sorted = [...synced].sort((a, b) => a.timeMs - b.timeMs);
    const merged = [];
    let hasTranslation = false;

    for (let i = 0; i < sorted.length; i++) {
      const cur = { ...sorted[i] };
      const prev = merged[merged.length - 1];

      // Heuristic 2: Exact same timestamp pair
      if (prev && prev.timeMs === cur.timeMs && !prev.translation && cur.text !== prev.text && !NOISE_TRANS_REGEX.test(cur.text)) {
        prev.translation = cur.text;
        hasTranslation = true;
        continue;
      }

      // Heuristic 3: Near-timestamp cross-script pair (1..250ms jitter)
      if (
        prev &&
        !prev.translation &&
        cur.timeMs - prev.timeMs > 0 &&
        cur.timeMs - prev.timeMs <= 250 &&
        isCrossScriptPair(prev.text, cur.text)
      ) {
        prev.translation = cur.text;
        hasTranslation = true;
        continue;
      }

      // Heuristic 4: Inline cross-script separators
      const sepMatch = cur.text.match(/^(.+?)(?:\s\/\/\s|\s\/\s|\s\|\s|｜|\u3000\/\u3000)(.+)$/);
      if (sepMatch && isCrossScriptPair(sepMatch[1], sepMatch[2])) {
        cur.text = sepMatch[1].trim();
        cur.translation = sepMatch[2].trim();
        hasTranslation = true;
      }

      merged.push(cur);
    }

    return { lines: merged, isSynced: true, isInstrumental: false, sourceLabel, hasTranslation };
  }

  // Heuristic 5: Plain text alternating foreign / Chinese lines
  if (plain.length >= 4) {
    let pairs = 0;
    const alt = [];
    for (let i = 0; i < plain.length; i++) {
      if (i + 1 < plain.length && isCrossScriptPair(plain[i].text, plain[i + 1].text)) {
        alt.push({ timeMs: -1, text: plain[i].text, translation: plain[i + 1].text });
        pairs += 1;
        i += 1;
      } else {
        alt.push(plain[i]);
      }
    }
    if (pairs >= 2 && (pairs * 2) / plain.length >= 0.45) {
      return { lines: alt, isSynced: false, isInstrumental: false, sourceLabel, hasTranslation: true };
    }
  }

  return { lines: plain, isSynced: false, isInstrumental: false, sourceLabel, hasTranslation: false };
}

export function activeLineIndex(parsed, positionMs) {
  if (!parsed || !parsed.isSynced || !parsed.lines.length) return -1;
  const target = positionMs + LEAD_TIME_MS;
  const lines = parsed.lines;
  if (target < lines[0].timeMs) return -1;
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].timeMs <= target) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

// === LRCLIB Client ===
function cleanTrackQuery(str) {
  return String(str || "")
    .replace(/[\(\[（【][^)\]）】]*(feat|ft\.|remix|live|ver|version|伴奏|纯音乐|single|ep|remaster)[^)\]）】]*[\)\]）】]/gi, "")
    .replace(/\b(feat|ft)\.?\s+.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchJsonSafe(url, timeoutMs = 5500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function isPredominantlyForeign(lines) {
  let foreign = 0;
  let chinese = 0;
  for (const l of lines.slice(0, 20)) {
    const p = scriptProfile(l.text);
    if (p.isForeignDominant) foreign += 1;
    if (p.isChineseDominant) chinese += 1;
  }
  return foreign >= 3 && foreign > chinese;
}

function isPredominantlyChinese(lines) {
  let chinese = 0;
  for (const l of lines.slice(0, 20)) {
    if (scriptProfile(l.text).isChineseDominant) chinese += 1;
  }
  return chinese >= 3;
}

export async function fetchFromLrcLib(track) {
  if (!track || track.isLiveStream) {
    return { raw: "", parsed: { lines: [], isSynced: false, isInstrumental: false, sourceLabel: "电台直播", hasTranslation: false } };
  }

  const cleanTitle = cleanTrackQuery(track.title);
  const cleanArtist = cleanTrackQuery(track.artist);
  const validArtist = cleanArtist && !/未知|本地|电台|清音/.test(cleanArtist);
  const durSec = track.durationMs > 45000 ? Math.round(track.durationMs / 1000) : 0;

  const tasks = [];
  if (durSec > 0 && validArtist) {
    const p = new URLSearchParams({ track_name: cleanTitle, artist_name: cleanArtist, duration: String(durSec) });
    if (track.album) p.set("album_name", cleanTrackQuery(track.album));
    tasks.push(fetchJsonSafe(`https://lrclib.net/api/get?${p}`));
  }
  if (validArtist) {
    tasks.push(fetchJsonSafe(`https://lrclib.net/api/search?${new URLSearchParams({ track_name: cleanTitle, artist_name: cleanArtist })}`));
    tasks.push(fetchJsonSafe(`https://lrclib.net/api/search?${new URLSearchParams({ q: `${cleanTitle} ${cleanArtist}` })}`));
  } else {
    tasks.push(fetchJsonSafe(`https://lrclib.net/api/search?${new URLSearchParams({ track_name: cleanTitle })}`));
  }

  const settled = await Promise.all(tasks);
  let candidates = [];
  for (const item of settled) {
    if (!item) continue;
    if (Array.isArray(item)) candidates.push(...item);
    else if (item.id || item.syncedLyrics || item.plainLyrics || item.instrumental) candidates.push(item);
  }

  if (!candidates.length && cleanTitle) {
    const fb = await fetchJsonSafe(`https://lrclib.net/api/search?${new URLSearchParams({ track_name: cleanTitle })}`);
    if (Array.isArray(fb)) candidates.push(...fb);
  }

  // Deduplicate by id
  const seen = new Set();
  candidates = candidates.filter((c) => {
    const key = c.id || `${c.trackName}-${c.artistName}-${c.duration}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  if (!candidates.length) {
    return { raw: "", parsed: { lines: [], isSynced: false, isInstrumental: false, sourceLabel: "LRCLIB 开源歌词", hasTranslation: false } };
  }

  const scoreCandidate = (c) => {
    const dDiff = durSec > 0 && c.duration ? Math.abs(c.duration - durSec) : 0;
    const tMatch = String(c.trackName || "").toLowerCase().includes(cleanTitle.toLowerCase()) ? 0 : 4;
    return dDiff + tMatch;
  };

  const syncedList = candidates
    .filter((c) => c.syncedLyrics && c.syncedLyrics.trim())
    .sort((a, b) => scoreCandidate(a) - scoreCandidate(b))
    .slice(0, 6);

  if (syncedList.length) {
    const parsedList = syncedList.map((c) => ({
      cand: c,
      score: scoreCandidate(c),
      parsed: parseLrc(c.syncedLyrics, "LRCLIB 开源歌词")
    }));

    // Priority 1: Embedded bilingual
    const bestScore = parsedList[0].score;
    const embeddedBilingual = parsedList.find(
      (x) => x.parsed.hasTranslation && (x.score <= bestScore + 6 || (durSec > 0 && Math.abs((x.cand.duration || 0) - durSec) <= 6))
    );
    if (embeddedBilingual) {
      return { raw: embeddedBilingual.cand.syncedLyrics, parsed: embeddedBilingual.parsed };
    }

    // Priority 2: Pair foreign primary with Chinese translation candidate
    const primary = parsedList[0];
    if (isPredominantlyForeign(primary.parsed.lines)) {
      let cnMatch = parsedList.find(
        (x) => x !== primary && isPredominantlyChinese(x.parsed.lines) && Math.abs((x.cand.duration || 0) - (primary.cand.duration || 0)) <= 8
      );
      if (!cnMatch) {
        const extra = await Promise.all([
          fetchJsonSafe(`https://lrclib.net/api/search?${new URLSearchParams({ q: `${cleanTitle} 翻译` })}`),
          fetchJsonSafe(`https://lrclib.net/api/search?${new URLSearchParams({ q: `${cleanTitle} 中文` })}`)
        ]);
        const extraCands = extra.flat().filter((c) => c && c.syncedLyrics);
        for (const ec of extraCands.slice(0, 4)) {
          const ep = parseLrc(ec.syncedLyrics, "LRCLIB 双语歌词");
          if (ep.hasTranslation) return { raw: ec.syncedLyrics, parsed: ep };
          if (isPredominantlyChinese(ep.lines) && Math.abs((ec.duration || 0) - (primary.cand.duration || 0)) <= 8) {
            cnMatch = { cand: ec, parsed: ep };
            break;
          }
        }
      }
      if (cnMatch) {
        const combined = parseBilingualDual(primary.cand.syncedLyrics, cnMatch.cand.syncedLyrics, "LRCLIB 双语歌词");
        if (combined.hasTranslation) {
          return { raw: encodeBilingualRaw(primary.cand.syncedLyrics, cnMatch.cand.syncedLyrics), parsed: combined };
        }
      }
    }

    return { raw: primary.cand.syncedLyrics, parsed: primary.parsed };
  }

  // Stage 3: Plain lyrics or instrumental
  const plainList = candidates.filter((c) => c.plainLyrics && c.plainLyrics.trim()).slice(0, 4);
  if (plainList.length) {
    const parsedPlains = plainList.map((c) => ({ cand: c, parsed: parseLrc(c.plainLyrics, "LRCLIB 纯文本歌词") }));
    const best = parsedPlains.find((x) => x.parsed.hasTranslation) || parsedPlains[0];
    return { raw: best.cand.plainLyrics, parsed: best.parsed };
  }

  if (candidates.some((c) => c.instrumental)) {
    return {
      raw: "[instrumental]",
      parsed: { lines: [], isSynced: false, isInstrumental: true, sourceLabel: "LRCLIB 开源歌词", hasTranslation: false }
    };
  }

  return { raw: "", parsed: { lines: [], isSynced: false, isInstrumental: false, sourceLabel: "LRCLIB 开源歌词", hasTranslation: false } };
}
