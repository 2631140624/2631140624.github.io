// All 12 Online MusicSourceProviders + ProxyAutoProber + ProxyAuthClient + SourceHealthChecker
import {
  MusicSourceType,
  OpenProxyProtocol,
  ProxyPlatform,
  ONLINE_SOURCE_IDS,
  getSourceById,
  getProtocolById,
  qualityFromBitrate,
  normalizeTrack
} from "./models.js";
import {
  getAllTracks,
  getActiveSubsonicServer,
  loadSourceConfig,
  saveSourceConfig
} from "./db.js";
import { encodeBilingualRaw, fetchFromLrcLib, parseBilingualDual, parseLrc } from "./lrc.js";

// === Standard RFC 1321 MD5 (for OpenSubsonic salted token auth) ===
function md5(str) {
  const bytes = new TextEncoder().encode(str);
  const len = bytes.length;
  const wordCount = (((len + 8) >> 6) + 1) * 16;
  const words = new Uint32Array(wordCount);
  for (let i = 0; i < len; i++) {
    words[i >> 2] |= bytes[i] << ((i % 4) * 8);
  }
  words[len >> 2] |= 0x80 << ((len % 4) * 8);
  words[wordCount - 2] = len * 8;

  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let offset = 0; offset < wordCount; offset += 16) {
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      const sum = (A + F + K[i] + words[offset + g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + ((sum << s[i]) | (sum >>> (32 - s[i])))) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  return [a0, b0, c0, d0]
    .map((n) => {
      let hex = "";
      for (let i = 0; i < 4; i++) hex += ((n >>> (i * 8)) & 0xff).toString(16).padStart(2, "0");
      return hex;
    })
    .join("");
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 6500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson(url, options = {}, timeoutMs = 6500) {
  const res = await fetchWithTimeout(url, options, timeoutMs);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

// JSONP helper for Apple iTunes Search API (safe stub on timeout so late responses never throw)
function fetchJsonp(url, timeoutMs = 8500) {
  return new Promise((resolve, reject) => {
    const cbName = `__qy_jsonp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const script = document.createElement("script");
    let finished = false;
    const cleanup = (isTimeout = false) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (isTimeout) {
        window[cbName] = () => {
          delete window[cbName];
        };
        setTimeout(() => {
          delete window[cbName];
        }, 30000);
      } else {
        delete window[cbName];
      }
      script.remove();
    };
    const timer = setTimeout(() => {
      cleanup(true);
      reject(new Error("JSONP timeout"));
    }, timeoutMs);
    window[cbName] = (data) => {
      cleanup(false);
      resolve(data);
    };
    script.onerror = () => {
      cleanup(false);
      reject(new Error("JSONP network error"));
    };
    const sep = url.includes("?") ? "&" : "?";
    script.src = `${url}${sep}callback=${cbName}`;
    document.head.appendChild(script);
  });
}

function upgradeHttps(url) {
  if (!url) return null;
  const s = String(url).trim();
  if (!s) return null;
  if (s.startsWith("//")) return `https:${s}`;
  if (s.startsWith("http://")) return `https://${s.slice(7)}`;
  return s;
}

// === Genre Catalogs (1:1 from Android Providers) ===
const SOURCE_GENRES = {
  netease_proxy: ["热歌榜", "新歌榜", "华语精选", "粤语经典", "民谣独立", "国风古韵", "轻音乐"],
  qq_proxy: ["QQ热歌", "华语流行", "粤语经典", "说唱R&B", "国风古韵", "影视金曲", "轻音乐"],
  kuwo_proxy: ["酷我热歌", "华语流行", "粤语经典", "民谣独立", "国风古韵", "经典老歌", "轻音乐"],
  migu_proxy: ["咪咕热歌", "华语精选", "粤语金曲", "影视金曲", "国风古韵", "经典老歌"],
  kugou_proxy: ["酷狗热歌", "华语流行", "粤语金曲", "古风国潮", "经典老歌", "纯音乐"],
  cn_radio: ["华语精选", "华语流行", "粤语经典", "台湾音乐台", "内地音乐台", "新马华语"],
  cn_archive: ["古筝名曲", "古琴雅韵", "二胡笛子", "中国民乐", "华语老歌"],
  cn_catalog: ["华语热门", "华语流行", "粤语经典", "民谣独立", "国风古韵", "华语R&B", "影视原声", "轻音乐"],
  audius: ["全部", "Electronic", "Lo-Fi", "Ambient", "Jazz", "Acoustic", "Classical", "Pop", "Hip-Hop/Rap"],
  archive: ["精选音乐", "古典钢琴", "爵士现场", "环境纯音", "民谣木吉他", "电子实验"],
  radio: ["热门电台", "jazz", "classical", "lofi", "ambient", "chillout", "pop", "rock", "chinese"],
  subsonic: ["随机推荐", "最新入库", "热门歌曲"]
};

export function getGenresForSource(sourceId) {
  return SOURCE_GENRES[sourceId] || ["推荐"];
}

// === Proxy Candidates & Helpers ===
const PROXY_CANDIDATES = {
  netease: [
    { protocol: "gdstudio", baseUrl: "https://music-api.gdstudio.xyz/api.php", name: "GDStudio" },
    { protocol: "meting", baseUrl: "https://api.injahow.cn/meting/", name: "Injahow Meting" },
    { protocol: "meting", baseUrl: "https://meting.qjqq.cn/", name: "QJQQ Meting" },
    { protocol: "meting", baseUrl: "https://api.qijieya.cn/meting/", name: "Qijieya Meting" },
    { protocol: "meting", baseUrl: "https://musicapi.qijieya.cn/meting/", name: "Qijieya 新节点" },
    { protocol: "meting", baseUrl: "https://api.i-meto.com/meting/api", name: "i-Meto Meting" }
  ],
  tencent: [
    { protocol: "gdstudio", baseUrl: "https://music-api.gdstudio.xyz/api.php", name: "GDStudio" },
    { protocol: "meting", baseUrl: "https://api.injahow.cn/meting/", name: "Injahow Meting" },
    { protocol: "meting", baseUrl: "https://meting.qjqq.cn/", name: "QJQQ Meting" },
    { protocol: "meting", baseUrl: "https://api.qijieya.cn/meting/", name: "Qijieya Meting" },
    { protocol: "meting", baseUrl: "https://musicapi.qijieya.cn/meting/", name: "Qijieya 新节点" }
  ],
  kugou: [{ protocol: "gdstudio", baseUrl: "https://music-api.gdstudio.xyz/api.php", name: "GDStudio" }],
  kuwo: [{ protocol: "gdstudio", baseUrl: "https://music-api.gdstudio.xyz/api.php", name: "GDStudio" }],
  migu: [{ protocol: "gdstudio", baseUrl: "https://music-api.gdstudio.xyz/api.php", name: "GDStudio" }]
};

const SOURCE_TO_PLATFORM = {
  netease_proxy: "netease",
  qq_proxy: "tencent",
  kugou_proxy: "kugou",
  kuwo_proxy: "kuwo",
  migu_proxy: "migu"
};

function genreToProxyQuery(genre) {
  const map = {
    新歌榜: "2025 华语新歌",
    华语精选: "周杰伦 林俊杰 邓紫棋",
    华语流行: "周杰伦 林俊杰 邓紫棋",
    粤语经典: "陈奕迅 张国荣 粤语",
    粤语金曲: "陈奕迅 张国荣 粤语",
    "说唱R&B": "陶喆 方大同 华语R&B",
    民谣独立: "毛不易 房东的猫 赵雷",
    国风古韵: "国风 许嵩 银临",
    古风国潮: "国风 许嵩 银临",
    影视金曲: "华语 电影 主题曲",
    轻音乐: "钢琴 轻音乐 纯音乐",
    纯音乐: "钢琴 轻音乐 纯音乐",
    经典老歌: "华语 经典老歌"
  };
  return map[genre] || "热门 华语流行";
}

function genreToPlaylistId(platformKey, genre) {
  if (platformKey === "tencent") return "71385702";
  const map = {
    新歌榜: "3779629",
    粤语经典: "2884035",
    民谣独立: "19723756",
    国风古韵: "5059642708",
    轻音乐: "71385702"
  };
  return map[genre] || "3778678";
}

function makeProxyUri(protocol, platformKey, songId, lyricId, baseUrl) {
  return `qingyin-proxy://${protocol}/${platformKey}/${encodeURIComponent(songId)}?lyric=${encodeURIComponent(
    lyricId || songId
  )}&base=${encodeURIComponent(baseUrl)}`;
}

export function parseProxyUri(uri) {
  if (!String(uri || "").startsWith("qingyin-proxy://")) return null;
  try {
    const body = uri.slice("qingyin-proxy://".length);
    const [pathPart, queryPart = ""] = body.split("?");
    const [protocol, platformKey, rawSongId] = pathPart.split("/");
    const params = new URLSearchParams(queryPart);
    return {
      protocol,
      platformKey,
      songId: decodeURIComponent(rawSongId || ""),
      lyricId: params.get("lyric") || decodeURIComponent(rawSongId || ""),
      baseUrl: params.get("base") || OpenProxyProtocol.GDSTUDIO.defaultEndpoint
    };
  } catch (_) {
    return null;
  }
}

async function fetchProxyTracksWithNode({ sourceId, platformKey, protocol, baseUrl, cookie, genre, query }) {
  const cleanBase = String(baseUrl || "").replace(/\/+$/, "");
  const effectiveQuery = query || genreToProxyQuery(genre);

  if (protocol === "gdstudio") {
    const url = `${cleanBase}?types=search&source=${encodeURIComponent(platformKey)}&name=${encodeURIComponent(
      effectiveQuery
    )}&count=25&pages=1`;
    const list = await fetchJson(url, {}, 6500);
    if (!Array.isArray(list)) return [];
    return list.slice(0, 25).map((item) => {
      const songId = String(item.id || item.url_id || "");
      const lyricId = String(item.lyric_id || songId);
      const artists = Array.isArray(item.artist) ? item.artist.join(" / ") : String(item.artist || "未知艺人");
      const pic = typeof item.pic_id === "string" && item.pic_id.startsWith("http") ? upgradeHttps(item.pic_id) : null;
      return normalizeTrack({
        id: `${sourceId}_gd_${songId}`,
        title: item.name || "未命名曲目",
        artist: artists,
        album: item.album || "",
        durationMs: 0,
        artworkUrl: pic,
        streamUrl: makeProxyUri("gdstudio", platformKey, songId, lyricId, cleanBase),
        sourceType: sourceId,
        audioFormat: "HQ"
      });
    });
  }

  if (protocol === "meting") {
    let url;
    if (!query && (platformKey === "netease" || platformKey === "tencent")) {
      const pid = genreToPlaylistId(platformKey, genre);
      url = `${cleanBase}/?server=${platformKey}&type=playlist&id=${pid}`;
    } else {
      url = `${cleanBase}/?server=${platformKey}&type=search&id=${encodeURIComponent(effectiveQuery)}`;
    }
    const list = await fetchJson(url, {}, 6500);
    if (!Array.isArray(list) || !list.length) return [];
    return list
      .filter((x) => x && (x.url || x.id))
      .slice(0, 30)
      .map((item, idx) =>
        normalizeTrack({
          id: `${sourceId}_mt_${item.id || idx}_${String(item.name || item.title || "").slice(0, 10)}`,
          title: item.name || item.title || "未命名曲目",
          artist: item.artist || item.author || "未知艺人",
          album: item.album || "",
          durationMs: 0,
          artworkUrl: upgradeHttps(item.pic || item.cover),
          streamUrl: upgradeHttps(item.url) || "",
          sourceType: sourceId,
          audioFormat: "MP3"
        })
      );
  }

  if (protocol === "netease_enhanced") {
    const cookieParam = cookie ? `&cookie=${encodeURIComponent(cookie)}` : "";
    const url = query
      ? `${cleanBase}/cloudsearch?keywords=${encodeURIComponent(query)}&type=1&limit=25${cookieParam}`
      : `${cleanBase}/playlist/track/all?id=${genreToPlaylistId("netease", genre)}&limit=30${cookieParam}`;
    const data = await fetchJson(url, {}, 6500);
    const songs = data?.result?.songs || data?.songs || [];
    return songs.slice(0, 30).map((s) =>
      normalizeTrack({
        id: `netease_proxy_ne_${s.id}`,
        title: s.name || "未命名曲目",
        artist: (s.ar || s.artists || []).map((a) => a.name).join(" / ") || "未知艺人",
        album: s.al?.name || s.album?.name || "",
        durationMs: Number(s.dt || s.duration || 0),
        artworkUrl: upgradeHttps(s.al?.picUrl || s.album?.picUrl),
        streamUrl: makeProxyUri("netease_enhanced", "netease", String(s.id), String(s.id), cleanBase),
        sourceType: "netease_proxy",
        audioFormat: "HQ"
      })
    );
  }

  if (protocol === "qq_music_api") {
    const url = `${cleanBase}/search?key=${encodeURIComponent(effectiveQuery)}&t=0&pageSize=25`;
    const data = await fetchJson(url, {}, 6500);
    const songs = data?.data?.list || data?.data?.song?.list || [];
    return songs.slice(0, 25).map((s) => {
      const mid = s.songmid || s.mid || String(s.songid || "");
      const albumMid = s.albummid || s.album?.mid || "";
      const artists = (s.singer || []).map((x) => x.name).join(" / ") || "未知艺人";
      return normalizeTrack({
        id: `qq_proxy_qq_${mid}`,
        title: s.songname || s.name || "未命名曲目",
        artist: artists,
        album: s.albumname || s.album?.name || "",
        durationMs: Number(s.interval || 0) * 1000,
        artworkUrl: albumMid ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${albumMid}.jpg` : null,
        streamUrl: makeProxyUri("qq_music_api", "tencent", mid, mid, cleanBase),
        sourceType: "qq_proxy",
        audioFormat: "HQ"
      });
    });
  }

  if (protocol === "kugou_api") {
    const url =
      !query && (!genre || genre === "酷狗热歌")
        ? `${cleanBase}/top/song`
        : `${cleanBase}/search?keywords=${encodeURIComponent(effectiveQuery)}&pagesize=25`;
    const data = await fetchJson(url, {}, 6500);
    const rawList = data?.data?.lists || data?.data?.info || data?.data || [];
    const list = Array.isArray(rawList) ? rawList : [];
    const stripEm = (t) => String(t || "").replace(/<\/?em>/gi, "");
    return list.slice(0, 25).map((s) => {
      const hash = s.FileHash || s.hash || s.HQFileHash || "";
      const rawImg = s.Image || s.sizable_cover || s.trans_param?.union_cover || "";
      const cover = rawImg ? upgradeHttps(rawImg.replace("{size}", "400")) : null;
      return normalizeTrack({
        id: `kugou_proxy_kg_${hash || Math.random().toString(36).slice(2, 8)}`,
        title: stripEm(s.SongName || s.songname || s.OriSongName || "未命名曲目"),
        artist: stripEm(s.SingerName || s.author_name || "未知艺人"),
        album: stripEm(s.AlbumName || s.album_name || ""),
        durationMs: Number(s.Duration || s.duration || 0) * 1000,
        artworkUrl: cover,
        streamUrl: makeProxyUri("kugou_api", "kugou", hash, hash, cleanBase),
        sourceType: "kugou_proxy",
        audioFormat: "HQ"
      });
    });
  }

  return [];
}

async function fetchOpenProxyFeedOrSearch(sourceId, { genre, query }) {
  const cfg = loadSourceConfig();
  const platformKey = SOURCE_TO_PLATFORM[sourceId];
  const pCfg = cfg.proxies[platformKey];
  const nodes = [];

  if (pCfg?.baseUrl) {
    nodes.push({ protocol: pCfg.protocol || "gdstudio", baseUrl: pCfg.baseUrl, cookie: pCfg.cookie || "" });
  }
  for (const cand of PROXY_CANDIDATES[platformKey] || []) {
    if (!nodes.some((n) => n.protocol === cand.protocol && n.baseUrl === cand.baseUrl)) {
      nodes.push({ ...cand, cookie: pCfg?.cookie || "" });
    }
  }

  let lastErr = null;
  for (const node of nodes) {
    try {
      const tracks = await fetchProxyTracksWithNode({
        sourceId,
        platformKey,
        protocol: node.protocol,
        baseUrl: node.baseUrl,
        cookie: node.cookie,
        genre,
        query
      });
      if (tracks.length) return tracks;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("公开代理接口暂时无法直连（可能受浏览器 CORS 限制或节点繁忙），可在音源设置配置自建反代，或切换 Audius / Archive / 华语精选 / 电台。");
}

// === Resolve Lazy Proxy Stream URL & Multi-Tier Failover ===
export async function resolvePlayableUrl(track) {
  if (!track) return "";
  if (!String(track.streamUrl || "").startsWith("qingyin-proxy://")) {
    return track.streamUrl;
  }
  const info = parseProxyUri(track.streamUrl);
  if (!info) return "";
  const cfg = loadSourceConfig();
  const quality = qualityFromBitrate(cfg.preferredBitrate || 320);
  const pCfg = cfg.proxies[info.platformKey] || {};
  const cleanBase = info.baseUrl.replace(/\/+$/, "");

  try {
    if (info.protocol === "gdstudio") {
      const brOrder =
        quality.bitrateKbps >= 740
          ? [999, 740, 320, 192, 128]
          : quality.bitrateKbps >= 256
          ? [320, 192, 128]
          : [128, 192, 320];
      for (const br of brOrder) {
        const data = await fetchJson(
          `${cleanBase}?types=url&source=${encodeURIComponent(info.platformKey)}&id=${encodeURIComponent(info.songId)}&br=${br}`,
          {},
          5500
        );
        if (data?.url && String(data.url).startsWith("http")) return upgradeHttps(data.url);
      }
    } else if (info.protocol === "netease_enhanced") {
      const levels =
        quality.bitrateKbps >= 740
          ? ["lossless", "exhigh", "higher", "standard"]
          : quality.bitrateKbps >= 256
          ? ["exhigh", "higher", "standard"]
          : ["standard"];
      const ck = pCfg.cookie ? `&cookie=${encodeURIComponent(pCfg.cookie)}` : "";
      for (const lv of levels) {
        const data = await fetchJson(`${cleanBase}/song/url/v1?id=${encodeURIComponent(info.songId)}&level=${lv}${ck}`, {}, 5500);
        const u = data?.data?.[0]?.url;
        if (u) return upgradeHttps(u);
      }
      const br = quality.bitrateKbps >= 740 ? 999000 : quality.bitrateKbps >= 256 ? 320000 : 128000;
      const fb = await fetchJson(`${cleanBase}/song/url?id=${encodeURIComponent(info.songId)}&br=${br}${ck}`, {}, 5500);
      if (fb?.data?.[0]?.url) return upgradeHttps(fb.data[0].url);
    } else if (info.protocol === "qq_music_api") {
      const types = quality.bitrateKbps >= 740 ? ["flac", "320", "128"] : quality.bitrateKbps >= 256 ? ["320", "128"] : ["128"];
      for (const tp of types) {
        const data = await fetchJson(`${cleanBase}/song/url?id=${encodeURIComponent(info.songId)}&type=${tp}`, {}, 5500);
        const u =
          (typeof data?.data === "string" && data.data) ||
          data?.data?.[info.songId] ||
          data?.data?.url ||
          data?.url;
        if (u && String(u).startsWith("http")) return upgradeHttps(u);
      }
    } else if (info.protocol === "kugou_api") {
      const q = quality.bitrateKbps >= 740 ? "flac" : quality.bitrateKbps >= 256 ? "320" : "128";
      const ck = pCfg.cookie ? `&cookie=${encodeURIComponent(pCfg.cookie)}` : "";
      const data = await fetchJson(`${cleanBase}/song/url?hash=${encodeURIComponent(info.songId)}&quality=${q}${ck}`, {}, 5500);
      const u = data?.url?.[0] || data?.url || data?.backupUrl?.[0];
      if (u && String(u).startsWith("http")) return upgradeHttps(u);
    }
  } catch (_) {}

  return await resolveFallbackPlayableUrl(track);
}

export async function resolveFallbackPlayableUrl(track) {
  if (!track) return "";

  // Audius host rotation fallback
  if (track.sourceType === "audius" && track.id.startsWith("audius_")) {
    const rawId = track.id.slice("audius_".length);
    const hosts = await getAudiusHosts();
    const alt = hosts.find((h) => !track.streamUrl.startsWith(h));
    if (alt) return `${alt}/v1/tracks/${rawId}/stream?app_name=QingYinMusicPlayer`;
  }

  // Radio .m3u / .pls unwrap fallback
  if (track.isLiveStream && track.streamUrl) {
    try {
      const res = await fetchWithTimeout(track.streamUrl, { headers: { Range: "bytes=0-4095" } }, 4500);
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (ct.includes("mpegurl") || ct.includes("pls") || ct.includes("text/plain")) {
        const txt = await res.text();
        if (!txt.includes("#EXT-X-")) {
          const m = txt.match(/https?:\/\/[^\s"'<>]+/);
          if (m) return upgradeHttps(m[0]);
        }
      }
    } catch (_) {}
  }

  // Proxy Tier A: Meting mirrors for NetEase/QQ
  const info = parseProxyUri(track.streamUrl);
  if (info && (info.platformKey === "netease" || info.platformKey === "tencent") && info.songId) {
    const mirrors = [
      "https://api.qijieya.cn/meting/",
      "https://musicapi.qijieya.cn/meting/",
      "https://api.injahow.cn/meting/",
      "https://meting.qjqq.cn/"
    ];
    for (const m of mirrors) {
      const candidate = `${m}?server=${info.platformKey}&type=url&id=${encodeURIComponent(info.songId)}`;
      try {
        const res = await fetchWithTimeout(candidate, { method: "HEAD" }, 3500);
        if (res.ok) return candidate;
      } catch (_) {}
    }
  }

  // Proxy Tier B: Cross-platform GDStudio search fallback
  if (track.title && track.sourceType !== "local" && !track.isLiveStream) {
    const platforms = ["kuwo", "joox", "netease", "tencent", "migu", "kugou"];
    const base = OpenProxyProtocol.GDSTUDIO.defaultEndpoint;
    for (const p of platforms) {
      try {
        const list = await fetchJson(
          `${base}?types=search&source=${p}&name=${encodeURIComponent(`${track.title} ${track.artist}`)}&count=5&pages=1`,
          {},
          4500
        );
        if (!Array.isArray(list) || !list.length) continue;
        const best = list[0];
        const uData = await fetchJson(
          `${base}?types=url&source=${p}&id=${encodeURIComponent(best.id)}&br=320`,
          {},
          4500
        );
        if (uData?.url && String(uData.url).startsWith("http")) return upgradeHttps(uData.url);
      } catch (_) {}
    }
  }

  return "";
}

// === Proxy Native Bilingual Lyrics ===
export async function fetchLyricsForTrack(track, forceRefresh = false) {
  if (!track) return { raw: "", parsed: parseLrc("", "暂无歌词") };
  if (!forceRefresh && track.lyricsText) {
    return { raw: track.lyricsText, parsed: parseLrc(track.lyricsText, "已缓存歌词") };
  }
  if (track.isLiveStream) {
    return { raw: "", parsed: { lines: [], isSynced: false, isInstrumental: false, sourceLabel: "电台直播", hasTranslation: false } };
  }

  // Try proxy native lyrics first
  const info = parseProxyUri(track.streamUrl);
  if (info) {
    const cleanBase = info.baseUrl.replace(/\/+$/, "");
    try {
      if (info.protocol === "gdstudio") {
        const d = await fetchJson(
          `${cleanBase}?types=lyric&source=${encodeURIComponent(info.platformKey)}&id=${encodeURIComponent(info.lyricId)}`,
          {},
          5000
        );
        if (d?.lyric) {
          const raw = encodeBilingualRaw(d.lyric, d.tlyric || "");
          return {
            raw,
            parsed: d.tlyric ? parseBilingualDual(d.lyric, d.tlyric, "代理双语歌词") : parseLrc(d.lyric, "代理同步歌词")
          };
        }
      } else if (info.protocol === "netease_enhanced") {
        const d = await fetchJson(`${cleanBase}/lyric?id=${encodeURIComponent(info.songId)}`, {}, 5000);
        const lrc = d?.lrc?.lyric || "";
        const tlrc = d?.tlyric?.lyric || "";
        if (lrc) {
          const raw = encodeBilingualRaw(lrc, tlrc);
          return { raw, parsed: tlrc ? parseBilingualDual(lrc, tlrc, "网易云双语歌词") : parseLrc(lrc, "网易云同步歌词") };
        }
      } else if (info.protocol === "qq_music_api") {
        const d = await fetchJson(`${cleanBase}/lyric?songmid=${encodeURIComponent(info.songId)}`, {}, 5000);
        const maybeB64 = (s) => {
          if (!s || s.includes("[")) return s || "";
          try {
            return decodeURIComponent(escape(atob(s)));
          } catch (_) {
            return s;
          }
        };
        const lrc = maybeB64(d?.data?.lyric || "");
        const tlrc = maybeB64(d?.data?.trans || d?.data?.tlyric || "");
        if (lrc) {
          const raw = encodeBilingualRaw(lrc, tlrc);
          return { raw, parsed: tlrc ? parseBilingualDual(lrc, tlrc, "QQ 音乐双语歌词") : parseLrc(lrc, "QQ 音乐同步歌词") };
        }
      } else if (info.protocol === "kugou_api") {
        const s = await fetchJson(`${cleanBase}/search/lyric?hash=${encodeURIComponent(info.songId)}`, {}, 5000);
        const c0 = s?.candidates?.[0];
        if (c0?.id && c0?.accesskey) {
          const d = await fetchJson(
            `${cleanBase}/lyric?id=${encodeURIComponent(c0.id)}&accesskey=${encodeURIComponent(c0.accesskey)}&fmt=lrc&decode=true`,
            {},
            5000
          );
          if (d?.decodeContent) {
            return { raw: d.decodeContent, parsed: parseLrc(d.decodeContent, "酷狗同步歌词") };
          }
        }
      }
    } catch (_) {}
  }

  return await fetchFromLrcLib(track);
}

// === 2.2 ChineseCatalog (Apple iTunes Search API) ===
const CN_CATALOG_MAP = {
  华语热门: { term: "周杰伦", country: "CN" },
  华语流行: { term: "林俊杰", country: "CN" },
  粤语经典: { term: "陈奕迅", country: "HK" },
  民谣独立: { term: "赵雷", country: "CN" },
  国风古韵: { term: "许嵩", country: "CN" },
  "华语R&B": { term: "陶喆", country: "TW" },
  影视原声: { term: "电影原声", country: "CN" },
  轻音乐: { term: "钢琴", country: "CN" }
};

async function fetchChineseCatalog({ genre, query }) {
  const spec = query ? { term: query, country: "CN" } : CN_CATALOG_MAP[genre] || CN_CATALOG_MAP["华语热门"];
  const buildUrl = (term, country, limit) =>
    `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&country=${country}&lang=zh_cn&media=music&entity=song&limit=${limit}`;

  const queryItunes = async (term, country, limit) => {
    const u = buildUrl(term, country, limit);
    try {
      return await fetchJson(u, {}, 6500);
    } catch (_) {
      return await fetchJsonp(u, 8500);
    }
  };

  let data = await queryItunes(spec.term, spec.country, query ? 25 : 30);
  let results = data?.results || [];
  if (!results.length) {
    try {
      const fbCountry = spec.country === "CN" ? "TW" : "CN";
      const tw = await queryItunes(spec.term, fbCountry, 25);
      results = tw?.results || [];
    } catch (_) {}
  }

  const seen = new Set();
  const tracks = [];
  for (const r of results) {
    if (!r.previewUrl) continue;
    const dedupKey = `${r.trackName}|${r.artistName}`.toLowerCase();
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    const art = r.artworkUrl100
      ? upgradeHttps(r.artworkUrl100.replace("100x100bb", "600x600bb").replace("100x100-", "600x600-"))
      : null;
    tracks.push(
      normalizeTrack({
        id: `cn_cat_${r.trackId}`,
        title: r.trackName,
        artist: r.artistName,
        album: r.collectionName || "",
        durationMs: 30000,
        artworkUrl: art,
        streamUrl: upgradeHttps(r.previewUrl),
        sourceType: "cn_catalog",
        audioFormat: "试听"
      })
    );
  }
  return tracks;
}

// === 2.3 Radio Browser & Chinese Radio ===
const RADIO_MIRRORS = [
  "https://de1.api.radio-browser.info",
  "https://de2.api.radio-browser.info",
  "https://fi1.api.radio-browser.info",
  "https://at1.api.radio-browser.info",
  "https://all.api.radio-browser.info"
];

function isFriendlyRadioUrl(url) {
  const lower = String(url || "").toLowerCase();
  if (!lower.startsWith("https://")) return false;
  if (/\.(pls|asx|ram|wvx|xspf)(\?|$)/.test(lower)) return false;
  if (/\.m3u(\?|$)/.test(lower) && !lower.includes(".m3u8")) return false;
  return true;
}

async function queryRadioBrowser(paramsStr, sourceId, prefix) {
  let raw = null;
  let lastErr = null;
  for (const mirror of RADIO_MIRRORS) {
    try {
      const data = await fetchJson(
        `${mirror}/json/stations/search?order=votes&reverse=true&hidebroken=true&limit=50&${paramsStr}`,
        {},
        5500
      );
      if (Array.isArray(data)) {
        raw = data;
        break;
      }
    } catch (e) {
      lastErr = e;
    }
  }
  if (!raw) throw lastErr || new Error("Radio Browser 节点暂时不可达");

  const seenUrl = new Set();
  return raw
    .filter((s) => s.lastcheckok === 1)
    .map((s) => ({ s, stream: s.url_resolved || s.url || "" }))
    .filter(({ stream }) => {
      if (!isFriendlyRadioUrl(stream) || seenUrl.has(stream)) return false;
      seenUrl.add(stream);
      return true;
    })
    .sort((a, b) => {
      const score = (x) => {
        let sc = 0;
        if (!x.stream.toLowerCase().includes(".m3u8")) sc += 2;
        if (/mp3|aac/i.test(x.s.codec || "")) sc += 1;
        return sc;
      };
      return score(b) - score(a);
    })
    .slice(0, 30)
    .map(({ s, stream }) =>
      normalizeTrack({
        id: `${prefix}_${s.stationuuid}`,
        title: (s.name || "未命名电台").trim(),
        artist: [s.country || s.language || "开源电台", (s.tags || "").split(",").filter(Boolean).slice(0, 2).join(" / ")]
          .filter(Boolean)
          .join(" · "),
        album: s.codec ? `${s.codec} ${s.bitrate || ""}kbps`.trim() : "实时电台",
        durationMs: 0,
        artworkUrl: s.favicon && s.favicon.startsWith("https://") ? s.favicon : null,
        streamUrl: stream,
        sourceType: sourceId,
        audioFormat: (s.codec || "LIVE").toUpperCase(),
        isLiveStream: true
      })
    );
}

async function fetchChineseRadio({ genre, query }) {
  if (query) {
    const res = await queryRadioBrowser(`name=${encodeURIComponent(query)}&language=chinese`, "cn_radio", "cn_radio");
    if (res.length) return res;
    return await queryRadioBrowser(`name=${encodeURIComponent(query)}`, "cn_radio", "cn_radio");
  }
  const paramMap = {
    华语精选: "language=chinese",
    华语流行: "tag=mandopop",
    粤语经典: "tag=cantopop",
    台湾音乐台: "countrycode=TW&tag=music",
    内地音乐台: "countrycode=CN&tag=music",
    新马华语: "countrycode=SG"
  };
  const params = paramMap[genre] || "language=chinese";
  const list = await queryRadioBrowser(params, "cn_radio", "cn_radio");
  if (list.length) return list;
  return await queryRadioBrowser("tag=chinese", "cn_radio", "cn_radio");
}

async function fetchGlobalRadio({ genre, query }) {
  if (query) return await queryRadioBrowser(`name=${encodeURIComponent(query)}`, "radio", "radio");
  const params = !genre || genre === "热门电台" ? "tag=music" : `tag=${encodeURIComponent(genre)}`;
  return await queryRadioBrowser(params, "radio", "radio");
}

// === 2.4 Internet Archive & Chinese Archive ===
const CN_ARCHIVE_QUERIES = {
  古筝名曲: 'mediatype:audio AND (guzheng OR "古筝")',
  古琴雅韵: 'mediatype:audio AND (guqin OR "古琴")',
  二胡笛子: 'mediatype:audio AND (erhu OR dizi OR "二胡" OR "笛子")',
  中国民乐: 'mediatype:audio AND ("chinese music" OR "chinese traditional" OR "民乐")',
  华语老歌: 'mediatype:audio AND (mandarin OR cantonese OR "华语" OR "中文歌曲")'
};

const GLOBAL_ARCHIVE_QUERIES = {
  精选音乐: "mediatype:audio AND collection:opensource_audio",
  古典钢琴: "mediatype:audio AND (classical OR piano)",
  爵士现场: "mediatype:audio AND jazz",
  环境纯音: "mediatype:audio AND (ambient OR instrumental)",
  民谣木吉他: "mediatype:audio AND (acoustic OR folk)",
  电子实验: "mediatype:audio AND electronic"
};

async function fetchArchiveTracks({ lucene, sourceId, prefix }) {
  const cfg = loadSourceConfig();
  const quality = qualityFromBitrate(cfg.preferredBitrate || 320);
  const searchUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
    lucene
  )}&fl[]=identifier&fl[]=title&fl[]=creator&sort[]=downloads+desc&rows=12&page=1&output=json`;
  const data = await fetchJson(searchUrl, {}, 7500);
  const docs = (data?.response?.docs || []).slice(0, 6);
  if (!docs.length) return [];

  const metaResults = await Promise.all(
    docs.map(async (doc) => {
      try {
        const meta = await fetchJson(`https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`, {}, 6500);
        if (!meta || meta.is_dark || meta.metadata?.["access-restricted-item"] === "true" || meta.metadata?.private === "true") {
          return [];
        }
        const files = (meta.files || []).filter(
          (f) => f.source !== "metadata" && Number(f.size || 0) >= 10000 && /\.(mp3|flac)$/i.test(f.name || "")
        );
        const flacs = files.filter((f) => /\.flac$/i.test(f.name)).slice(0, 2);
        const regularMp3 = files.filter((f) => /\.mp3$/i.test(f.name) && !/_64kb\.mp3$/i.test(f.name)).slice(0, 3);
        const lowMp3 = files.filter((f) => /_64kb\.mp3$/i.test(f.name)).slice(0, 3);

        let chosen = [];
        if (quality.bitrateKbps >= 740) chosen = flacs.length ? flacs : regularMp3.length ? regularMp3 : lowMp3;
        else if (quality.bitrateKbps >= 256) chosen = regularMp3.length ? regularMp3 : flacs.length ? flacs : lowMp3;
        else chosen = lowMp3.length ? lowMp3 : regularMp3.length ? regularMp3 : flacs;

        const creator = Array.isArray(doc.creator) ? doc.creator.join(", ") : doc.creator || meta.metadata?.creator || "Internet Archive";
        const album = Array.isArray(doc.title) ? doc.title[0] : doc.title || doc.identifier;
        const artwork = `https://archive.org/services/img/${encodeURIComponent(doc.identifier)}`;

        return chosen.map((f, idx) => {
          const encodedPath = f.name
            .split("/")
            .map((seg) => encodeURIComponent(seg))
            .join("/");
          const durSec = parseFloat(f.length || "0");
          const cleanTitle = (f.title || f.name.replace(/\.[^/.]+$/, "").replace(/^.*\//, "").replace(/[_-]+/g, " ")).trim();
          return normalizeTrack({
            id: `${prefix}_${doc.identifier}_${idx}_${f.name.length}`,
            title: cleanTitle || album,
            artist: String(creator),
            album: String(album),
            durationMs: Number.isFinite(durSec) && durSec > 0 ? Math.round(durSec * 1000) : 0,
            artworkUrl: artwork,
            streamUrl: `https://archive.org/download/${encodeURIComponent(doc.identifier)}/${encodedPath}`,
            sourceType: sourceId,
            audioFormat: /\.flac$/i.test(f.name) ? "FLAC" : "MP3"
          });
        });
      } catch (_) {
        return [];
      }
    })
  );

  return metaResults.flat().slice(0, 24);
}

// === 2.5 Audius Source Provider ===
let cachedAudiusHosts = [];

async function getAudiusHosts() {
  if (cachedAudiusHosts.length) return cachedAudiusHosts;
  try {
    const res = await fetchJson("https://api.audius.co", {}, 5000);
    if (Array.isArray(res?.data) && res.data.length) {
      cachedAudiusHosts = res.data.filter((h) => typeof h === "string" && h.startsWith("https://")).sort(() => Math.random() - 0.5);
      return cachedAudiusHosts;
    }
  } catch (_) {}
  cachedAudiusHosts = ["https://discoveryprovider.audius.co", "https://discoveryprovider2.audius.co"];
  return cachedAudiusHosts;
}

async function fetchAudius({ genre, query }) {
  const hosts = (await getAudiusHosts()).slice(0, 4);
  const tryHost = async (host) => {
    const url = query
      ? `${host}/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=QingYinMusicPlayer&limit=30`
      : `${host}/v1/tracks/trending?app_name=QingYinMusicPlayer&limit=30${
          genre && genre !== "全部" ? `&genre=${encodeURIComponent(genre)}` : ""
        }`;
    const json = await fetchJson(url, {}, 6500);
    const list = (json?.data || []).filter((t) => t && t.is_streamable !== false && t.id);
    if (!list.length) throw new Error("Empty Audius list");
    return { host, list };
  };

  try {
    const { host, list } = await Promise.any(hosts.map(tryHost));
    cachedAudiusHosts = [host, ...cachedAudiusHosts.filter((h) => h !== host)];
    return list.map((t) =>
      normalizeTrack({
        id: `audius_${t.id}`,
        title: t.title || "Untitled",
        artist: t.user?.name || t.user?.handle || "Audius Artist",
        album: t.genre || "Audius",
        durationMs: Number(t.duration || 0) * 1000,
        artworkUrl: upgradeHttps(t.artwork?.["480x480"] || t.artwork?.["1000x1000"] || t.artwork?.["150x150"]),
        streamUrl: `${host}/v1/tracks/${encodeURIComponent(t.id)}/stream?app_name=QingYinMusicPlayer`,
        sourceType: "audius",
        audioFormat: "MP3"
      })
    );
  } catch (err) {
    throw new Error("Audius 节点暂时不可达，请稍后重试或切换其他开源音源");
  }
}

// === 2.6 OpenSubsonic / Navidrome Provider ===
function buildSubsonicAuthParams(server) {
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(6)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const token = md5(`${server.password}${salt}`);
  const p = new URLSearchParams({
    u: server.username,
    t: token,
    s: salt,
    v: "1.16.1",
    c: "QingYinPlayer",
    f: "json"
  });
  return p.toString();
}

function normalizeServerBase(baseUrl) {
  let u = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (u && !/^https?:\/\//i.test(u)) u = `https://${u}`;
  return u;
}

export async function testSubsonicConnection(server) {
  const base = normalizeServerBase(server.baseUrl);
  if (!base) throw new Error("请填写服务器地址");
  const auth = buildSubsonicAuthParams(server);
  const data = await fetchJson(`${base}/rest/ping?${auth}`, {}, 6500);
  const sub = data?.["subsonic-response"];
  if (!sub || sub.status !== "ok") {
    throw new Error(sub?.error?.message || "认证失败，请检查用户名与密码");
  }
  return { type: sub.type || "OpenSubsonic", version: sub.version || "1.16.1" };
}

function mapSubsonicSong(server, song, quality) {
  const base = normalizeServerBase(server.baseUrl);
  const auth = buildSubsonicAuthParams(server);
  let streamUrl;
  let audioFormat;
  if (quality.bitrateKbps >= 740) {
    streamUrl = `${base}/rest/stream?id=${encodeURIComponent(song.id)}&format=raw&${auth}`;
    audioFormat = (song.suffix || "FLAC").toUpperCase();
  } else if (quality.bitrateKbps >= 256) {
    streamUrl = `${base}/rest/stream?id=${encodeURIComponent(song.id)}&maxBitRate=320&format=mp3&${auth}`;
    audioFormat = "HQ";
  } else {
    streamUrl = `${base}/rest/stream?id=${encodeURIComponent(song.id)}&maxBitRate=128&format=mp3&${auth}`;
    audioFormat = "128K";
  }
  const artworkUrl = song.coverArt ? `${base}/rest/getCoverArt?id=${encodeURIComponent(song.coverArt)}&size=512&${auth}` : null;
  return normalizeTrack({
    id: `subsonic_${server.id}_${song.id}`,
    title: song.title || "未命名曲目",
    artist: song.artist || "未知艺人",
    album: song.album || "",
    durationMs: Number(song.duration || 0) * 1000,
    artworkUrl,
    streamUrl,
    sourceType: "subsonic",
    audioFormat
  });
}

async function fetchOpenSubsonic({ query }) {
  const server = await getActiveSubsonicServer();
  if (!server) {
    throw new Error("尚未配置 Navidrome / OpenSubsonic 服务器");
  }
  const cfg = loadSourceConfig();
  const quality = qualityFromBitrate(cfg.preferredBitrate || 320);
  const base = normalizeServerBase(server.baseUrl);
  const auth = buildSubsonicAuthParams(server);

  if (query) {
    const data = await fetchJson(
      `${base}/rest/search3?query=${encodeURIComponent(query)}&songCount=30&albumCount=0&artistCount=0&${auth}`,
      {},
      7000
    );
    const songs = data?.["subsonic-response"]?.searchResult3?.song || [];
    return songs.map((s) => mapSubsonicSong(server, s, quality));
  }
  const data = await fetchJson(`${base}/rest/getRandomSongs?size=30&${auth}`, {}, 7000);
  const songs = data?.["subsonic-response"]?.randomSongs?.song || [];
  return songs.map((s) => mapSubsonicSong(server, s, quality));
}

// === Unified Source Dispatcher ===
export async function fetchFeaturedTracks(sourceId, genre) {
  switch (sourceId) {
    case "netease_proxy":
    case "qq_proxy":
    case "kuwo_proxy":
    case "migu_proxy":
    case "kugou_proxy":
      return await fetchOpenProxyFeedOrSearch(sourceId, { genre });
    case "cn_catalog":
      return await fetchChineseCatalog({ genre });
    case "cn_radio":
      return await fetchChineseRadio({ genre });
    case "radio":
      return await fetchGlobalRadio({ genre });
    case "cn_archive":
      return await fetchArchiveTracks({
        lucene: CN_ARCHIVE_QUERIES[genre] || CN_ARCHIVE_QUERIES["古筝名曲"],
        sourceId: "cn_archive",
        prefix: "cn_arc"
      });
    case "archive":
      return await fetchArchiveTracks({
        lucene: GLOBAL_ARCHIVE_QUERIES[genre] || GLOBAL_ARCHIVE_QUERIES["精选音乐"],
        sourceId: "archive",
        prefix: "archive"
      });
    case "audius":
      return await fetchAudius({ genre });
    case "subsonic":
      return await fetchOpenSubsonic({});
    default:
      return [];
  }
}

export async function searchInSource(sourceId, query) {
  const q = String(query || "").trim();
  if (!q) return [];
  if (sourceId === "local") {
    const all = await getAllTracks();
    const low = q.toLowerCase();
    return all.filter(
      (t) =>
        t.sourceType === "local" &&
        (t.title.toLowerCase().includes(low) || t.artist.toLowerCase().includes(low) || t.album.toLowerCase().includes(low))
    );
  }
  switch (sourceId) {
    case "netease_proxy":
    case "qq_proxy":
    case "kuwo_proxy":
    case "migu_proxy":
    case "kugou_proxy":
      return await fetchOpenProxyFeedOrSearch(sourceId, { query: q });
    case "cn_catalog":
      return await fetchChineseCatalog({ query: q });
    case "cn_radio":
      return await fetchChineseRadio({ query: q });
    case "radio":
      return await fetchGlobalRadio({ query: q });
    case "cn_archive":
      return await fetchArchiveTracks({
        lucene: `mediatype:audio AND (${q})`,
        sourceId: "cn_archive",
        prefix: "cn_arc"
      });
    case "archive":
      return await fetchArchiveTracks({
        lucene: `mediatype:audio AND (${q})`,
        sourceId: "archive",
        prefix: "archive"
      });
    case "audius":
      return await fetchAudius({ query: q });
    case "subsonic":
      return await fetchOpenSubsonic({ query: q });
    default:
      return [];
  }
}

export async function searchAllSources(query, scopeSourceId = null) {
  const q = String(query || "").trim();
  if (!q) return [];
  if (scopeSourceId) {
    return await searchInSource(scopeSourceId, q);
  }

  const cfg = loadSourceConfig();
  const sources = ["local", ...cfg.enabledSources];
  const capFor = (sid) => {
    if (sid === "local") return 20;
    if (sid.endsWith("_proxy") || sid === "cn_catalog") return 10;
    if (sid === "subsonic") return 8;
    if (sid === "audius") return 6;
    return 5;
  };

  const settled = await Promise.allSettled(
    sources.map(async (sid) => {
      const items = await searchInSource(sid, q);
      return items.slice(0, capFor(sid));
    })
  );

  const seen = new Set();
  const merged = [];
  for (const r of settled) {
    if (r.status !== "fulfilled") continue;
    for (const tr of r.value) {
      if (seen.has(tr.id)) continue;
      seen.add(tr.id);
      merged.push(tr);
    }
  }
  return merged;
}

// === Proxy Endpoint Ping & Auth Client ===
export async function pingProxyEndpoint(platformKey, protocol, baseUrl) {
  const start = performance.now();
  const cleanBase = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (!cleanBase) return { ok: false, message: "请输入有效的反代接口地址" };
  try {
    const tracks = await fetchProxyTracksWithNode({
      sourceId: `${platformKey === "tencent" ? "qq" : platformKey}_proxy`,
      platformKey,
      protocol,
      baseUrl: cleanBase,
      cookie: "",
      query: "海阔天空"
    });
    const ms = Math.round(performance.now() - start);
    if (tracks.length) {
      return { ok: true, latencyMs: ms, message: `连接正常 · 延迟 ${ms}ms（返回 ${tracks.length} 首）` };
    }
    return { ok: false, message: "接口可访问但未返回曲目数据" };
  } catch (err) {
    return { ok: false, message: `连通测试失败：${err.message || "网络或 CORS 限制"}` };
  }
}

export async function startProxyQrLogin(platformKey, baseUrl) {
  const cleanBase = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (!cleanBase) throw new Error("请先填写反向代理接口地址");

  if (platformKey === "netease") {
    const keyRes = await fetchJson(`${cleanBase}/login/qr/key?timestamp=${Date.now()}`, {}, 6500);
    const unikey = keyRes?.data?.unikey || keyRes?.unikey;
    if (!unikey) throw new Error("获取网易云二维码 Key 失败");
    const qrRes = await fetchJson(
      `${cleanBase}/login/qr/create?key=${encodeURIComponent(unikey)}&qrimg=true&timestamp=${Date.now()}`,
      {},
      6500
    );
    return {
      key: unikey,
      qrImg: qrRes?.data?.qrimg || "",
      qrUrl: qrRes?.data?.qrurl || ""
    };
  }

  if (platformKey === "kugou") {
    const keyRes = await fetchJson(`${cleanBase}/login/qr/key?timestamp=${Date.now()}`, {}, 6500);
    const key = keyRes?.data?.qrcode || keyRes?.data?.key || keyRes?.key;
    if (!key) throw new Error("获取酷狗二维码 Key 失败");
    const qrRes = await fetchJson(
      `${cleanBase}/login/qr/create?key=${encodeURIComponent(key)}&qrimg=true&timestamp=${Date.now()}`,
      {},
      6500
    );
    return {
      key,
      qrImg: qrRes?.data?.base64 || qrRes?.data?.qrimg || "",
      qrUrl: qrRes?.data?.url || ""
    };
  }

  if (platformKey === "tencent") {
    const endpoints = ["/login/qrCode", "/qq-login-qr", "/user/getLoginQr"];
    for (const ep of endpoints) {
      try {
        const res = await fetchJson(`${cleanBase}${ep}?timestamp=${Date.now()}`, {}, 5500);
        const img = res?.data?.qrCode || res?.data?.qrimg || res?.qrimg || res?.img;
        const key = res?.data?.key || res?.data?.qrsig || res?.key || "qq";
        if (img) return { key, qrImg: img, qrUrl: res?.data?.url || "https://y.qq.com/" };
      } catch (_) {}
    }
    throw new Error("浏览器受 QQ ptlogin 跨域策略限制，建议部署开启 CORS 的 QQMusicApi 或在下方手动粘贴 Cookie");
  }

  throw new Error("该平台暂不支持二维码登录");
}

export async function pollProxyQrStatus(platformKey, baseUrl, key) {
  const cleanBase = String(baseUrl || "").trim().replace(/\/+$/, "");

  if (platformKey === "netease") {
    const res = await fetchJson(`${cleanBase}/login/qr/check?key=${encodeURIComponent(key)}&noCookie=true&timestamp=${Date.now()}`, {}, 5500);
    const code = res?.code;
    if (code === 800) return { state: "expired", message: "二维码已过期，请刷新" };
    if (code === 801) return { state: "waiting", message: "请使用网易云音乐 App 扫码登录" };
    if (code === 802) return { state: "confirm", message: `扫码成功（${res?.nickname || "用户"}），请在手机确认` };
    if (code === 803) {
      let nickname = res?.nickname || "网易云用户";
      try {
        const st = await fetchJson(`${cleanBase}/login/status?cookie=${encodeURIComponent(res.cookie || "")}`, {}, 4500);
        nickname = st?.data?.profile?.nickname || nickname;
      } catch (_) {}
      return { state: "authorized", cookie: res.cookie || "", nickname, message: `登录成功：${nickname}` };
    }
    return { state: "error", message: res?.message || "状态检测异常" };
  }

  if (platformKey === "kugou") {
    const res = await fetchJson(`${cleanBase}/login/qr/check?key=${encodeURIComponent(key)}&timestamp=${Date.now()}`, {}, 5500);
    const st = res?.data?.status;
    if (st === 0) return { state: "expired", message: "二维码已过期，请刷新" };
    if (st === 1) return { state: "waiting", message: "请使用酷狗音乐 App 扫码登录" };
    if (st === 2) return { state: "confirm", message: "扫码成功，请在手机端确认登录" };
    if (st === 4) {
      const cookie = res?.data?.cookie || `token=${res?.data?.token || ""}; userid=${res?.data?.userid || ""}`;
      return { state: "authorized", cookie, nickname: res?.data?.nickname || "酷狗用户", message: "酷狗登录成功" };
    }
    return { state: "waiting", message: "等待扫码…" };
  }

  if (platformKey === "tencent") {
    const res = await fetchJson(`${cleanBase}/login/check?key=${encodeURIComponent(key)}&timestamp=${Date.now()}`, {}, 5500);
    if (res?.data?.cookie || res?.cookie) {
      return {
        state: "authorized",
        cookie: res.data?.cookie || res.cookie,
        nickname: res.data?.nickname || "QQ 音乐用户",
        message: "QQ 音乐登录成功"
      };
    }
    return { state: "waiting", message: res?.message || "等待扫码确认…" };
  }

  return { state: "error", message: "不支持的平台" };
}

export async function syncManualProxyCookie(platformKey, baseUrl, cookie) {
  const cleanCookie = String(cookie || "").trim();
  if (!cleanCookie) throw new Error("Cookie 不能为空");
  const cleanBase = String(baseUrl || "").trim().replace(/\/+$/, "");

  let nickname = platformKey === "netease" ? "网易云用户" : platformKey === "tencent" ? "QQ 音乐用户" : "酷狗用户";
  if (platformKey === "tencent" && cleanBase) {
    try {
      await fetchWithTimeout(
        `${cleanBase}/user/setCookie`,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data: cleanCookie }) },
        4500
      );
    } catch (_) {
      try {
        await fetchWithTimeout(`${cleanBase}/user/setCookie?data=${encodeURIComponent(cleanCookie)}`, {}, 4500);
      } catch (_) {}
    }
  } else if (platformKey === "netease" && cleanBase) {
    try {
      const st = await fetchJson(`${cleanBase}/login/status?cookie=${encodeURIComponent(cleanCookie)}`, {}, 4500);
      if (st?.data?.profile?.nickname) nickname = st.data.profile.nickname;
    } catch (_) {}
  }

  const cfg = loadSourceConfig();
  cfg.proxies[platformKey] = {
    ...cfg.proxies[platformKey],
    cookie: cleanCookie,
    nickname
  };
  saveSourceConfig(cfg);
  return { nickname, cookie: cleanCookie };
}

// === Source Health Checker (Streaming incremental results, latency ranked) ===
async function probeSingleSource(sourceId, cfg) {
  const start = performance.now();
  try {
    if (sourceId === "subsonic") {
      const server = await getActiveSubsonicServer();
      if (!server) {
        return { sourceId, status: "UNCONFIGURED", latencyMs: null, detail: "未配置自建服务器" };
      }
      const info = await testSubsonicConnection(server);
      const ms = Math.round(performance.now() - start);
      return {
        sourceId,
        status: ms <= 1500 ? "HEALTHY" : "DEGRADED",
        latencyMs: ms,
        detail: `${server.name} (${info.type})`
      };
    }

    if (sourceId === "audius") {
      await fetchJson("https://api.audius.co/v1/tracks/trending?app_name=QingYinMusicPlayer&limit=1", {}, 4500);
      const ms = Math.round(performance.now() - start);
      return { sourceId, status: ms <= 1500 ? "HEALTHY" : "DEGRADED", latencyMs: ms, detail: "Audius 全球开源节点" };
    }

    if (sourceId === "cn_catalog") {
      try {
        await fetchJson("https://itunes.apple.com/search?term=%E5%91%A8%E6%9D%B0%E4%BC%A6&country=CN&media=music&entity=song&limit=1", {}, 4500);
      } catch (_) {
        await fetchJsonp("https://itunes.apple.com/search?term=%E5%91%A8%E6%9D%B0%E4%BC%A6&country=CN&media=music&entity=song&limit=1", 4500);
      }
      const ms = Math.round(performance.now() - start);
      return { sourceId, status: ms <= 1500 ? "HEALTHY" : "DEGRADED", latencyMs: ms, detail: "iTunes CN 目录" };
    }

    if (sourceId === "cn_radio" || sourceId === "radio") {
      const extra = sourceId === "cn_radio" ? "&language=chinese" : "";
      await Promise.any(
        RADIO_MIRRORS.slice(0, 4).map((m) => fetchJson(`${m}/json/stations/search?limit=1&hidebroken=true${extra}`, {}, 4500))
      );
      const ms = Math.round(performance.now() - start);
      return { sourceId, status: ms <= 1500 ? "HEALTHY" : "DEGRADED", latencyMs: ms, detail: "Radio Browser 集群" };
    }

    if (sourceId === "cn_archive" || sourceId === "archive") {
      await fetchJson("https://archive.org/advancedsearch.php?q=mediatype:audio&rows=1&output=json", {}, 4500);
      const ms = Math.round(performance.now() - start);
      return { sourceId, status: ms <= 1500 ? "HEALTHY" : "DEGRADED", latencyMs: ms, detail: "archive.org" };
    }

    // Proxy sources
    const platformKey = SOURCE_TO_PLATFORM[sourceId];
    if (platformKey) {
      const pCfg = cfg.proxies[platformKey];
      const candidates = pCfg?.userConfigured
        ? [{ protocol: pCfg.protocol, baseUrl: pCfg.baseUrl, name: "自定义节点" }]
        : PROXY_CANDIDATES[platformKey] || [];
      for (const node of candidates.slice(0, 3)) {
        const s0 = performance.now();
        try {
          const res = await fetchProxyTracksWithNode({
            sourceId,
            platformKey,
            protocol: node.protocol,
            baseUrl: node.baseUrl,
            cookie: pCfg?.cookie || "",
            query: "晴天"
          });
          if (res.length) {
            const ms = Math.round(performance.now() - s0);
            if (!pCfg?.userConfigured) {
              cfg.proxies[platformKey] = {
                ...cfg.proxies[platformKey],
                protocol: node.protocol,
                baseUrl: node.baseUrl,
                autoLatencyMs: ms
              };
            }
            return {
              sourceId,
              status: ms <= 1500 ? "HEALTHY" : "DEGRADED",
              latencyMs: ms,
              detail: `${node.name || getProtocolById(node.protocol).displayName}`
            };
          }
        } catch (_) {}
      }
      return { sourceId, status: "UNREACHABLE", latencyMs: null, detail: "需自建支持 CORS 的反代" };
    }
  } catch (_) {}
  return { sourceId, status: "UNREACHABLE", latencyMs: null, detail: "连接超时或跨域受限" };
}

function sortHealthOrder(sourceIds, resultMap) {
  const rank = { HEALTHY: 0, DEGRADED: 1, CHECKING: 2, UNCONFIGURED: 3, UNREACHABLE: 4 };
  return [...sourceIds].sort((a, b) => {
    const ra = resultMap[a] || { status: "CHECKING", latencyMs: null };
    const rb = resultMap[b] || { status: "CHECKING", latencyMs: null };
    if (rank[ra.status] !== rank[rb.status]) return rank[ra.status] - rank[rb.status];
    const la = ra.latencyMs ?? 999999;
    const lb = rb.latencyMs ?? 999999;
    if (la !== lb) return la - lb;
    return ONLINE_SOURCE_IDS.indexOf(a) - ONLINE_SOURCE_IDS.indexOf(b);
  });
}

export async function runHealthCheck({ onSnapshot, onFirstHealthy }) {
  const cfg = loadSourceConfig();
  const targets = [...cfg.enabledSources];
  const results = {};
  targets.forEach((id) => {
    results[id] = { sourceId: id, status: "CHECKING", latencyMs: null, detail: "测速中…" };
  });

  let checked = 0;
  let firstFired = false;

  const emit = (isChecking) => {
    const sortedSources = sortHealthOrder(targets, results);
    const healthyCount = targets.filter((id) => results[id]?.status === "HEALTHY" || results[id]?.status === "DEGRADED").length;
    const fastestId = sortedSources.find((id) => results[id]?.status === "HEALTHY" || results[id]?.status === "DEGRADED") || null;
    const summaryText = isChecking
      ? `正在轮询检测音源延迟 (${checked}/${targets.length})…`
      : fastestId
      ? `检测完成：${healthyCount}/${targets.length} 个音源可用，最快为「${getSourceById(fastestId).shortName}」(${results[fastestId].latencyMs}ms)`
      : `检测完成：${healthyCount}/${targets.length} 个音源可用`;
    const snapshot = {
      isChecking,
      checked,
      total: targets.length,
      results: { ...results },
      sortedSources,
      fastestId,
      summaryText
    };
    if (onSnapshot) onSnapshot(snapshot);
    return snapshot;
  };

  emit(true);

  await Promise.all(
    targets.map(async (id) => {
      const res = await probeSingleSource(id, cfg);
      results[id] = res;
      checked += 1;
      if (!firstFired && (res.status === "HEALTHY" || res.status === "DEGRADED")) {
        firstFired = true;
        if (onFirstHealthy) onFirstHealthy(id, res);
      }
      emit(checked < targets.length);
    })
  );

  const finalSnap = emit(false);
  cfg.rankedOrder = finalSnap.sortedSources;
  saveSourceConfig(cfg);
  return finalSnap;
}
