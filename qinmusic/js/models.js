// Core enums, models, presets and formatters mirrored 1:1 from QingYin Android

export const MusicSourceType = {
  LOCAL: {
    id: "local",
    displayName: "本地曲库",
    shortName: "本地",
    description: "导入的本地多格式音频文件与关联 LRC 歌词",
    supportsOfflineCache: false,
    isChineseSource: true,
    supportsQualitySwitching: false,
    qualityCapabilitySummary: "本地文件直接按原始无损或编码格式播放，无需码率转换。"
  },
  NETEASE_PROXY: {
    id: "netease_proxy",
    displayName: "网易云开源代理",
    shortName: "网易云",
    description: "开源聚合接口与 NeteaseCloudMusicApi 节点，覆盖华语热歌与榜单",
    supportsOfflineCache: true,
    isChineseSource: true,
    supportsQualitySwitching: true,
    qualityCapabilitySummary: "支持标准 (128K)、高音质 (320K) 与无损 (FLAC) 码率按需协商与自动回退。"
  },
  QQ_PROXY: {
    id: "qq_proxy",
    displayName: "QQ 音乐开源代理",
    shortName: "QQ音乐",
    description: "支持 GD 聚合、Meting 与 QQMusicApi 协议的华语流媒体节点",
    supportsOfflineCache: true,
    isChineseSource: true,
    supportsQualitySwitching: true,
    qualityCapabilitySummary: "支持 128K / 320K / FLAC 音质请求，登录凭证后可解锁更高码率。"
  },
  KUWO_PROXY: {
    id: "kuwo_proxy",
    displayName: "酷我开源代理",
    shortName: "酷我",
    description: "华语流行、民谣与国风公开代理节点，适合高可用回退播放",
    supportsOfflineCache: true,
    isChineseSource: true,
    supportsQualitySwitching: true,
    qualityCapabilitySummary: "支持标准 / 高音质 / 无损多档位请求，失败时自动降级可播码率。"
  },
  MIGU_PROXY: {
    id: "migu_proxy",
    displayName: "咪咕开源代理",
    shortName: "咪咕",
    description: "华语精选、影视原声与粤语金曲公开代理曲库",
    supportsOfflineCache: true,
    isChineseSource: true,
    supportsQualitySwitching: true,
    qualityCapabilitySummary: "支持 128K / 320K / FLAC 码率请求与自动回退。"
  },
  KUGOU_PROXY: {
    id: "kugou_proxy",
    displayName: "酷狗开源代理",
    shortName: "酷狗",
    description: "支持 GD 聚合、Meting 与 KuGouMusicApi 的热歌与粤语节点",
    supportsOfflineCache: true,
    isChineseSource: true,
    supportsQualitySwitching: true,
    qualityCapabilitySummary: "支持标准 / 高音质 / 无损请求，并支持独立歌词匹配。"
  },
  CHINESE_RADIO: {
    id: "cn_radio",
    displayName: "华语开源电台",
    shortName: "华语电台",
    description: "来自 Radio Browser 全球目录的华语、粤语与两岸三地实时电台",
    supportsOfflineCache: false,
    isChineseSource: true,
    supportsQualitySwitching: false,
    qualityCapabilitySummary: "电台为实时直播音频流，按电台原生推流码率直接播放。"
  },
  CHINESE_ARCHIVE: {
    id: "cn_archive",
    displayName: "民乐与华语档案",
    shortName: "民乐档案",
    description: "Internet Archive 收录的古筝、古琴、二胡、中国民乐与华语经典录音",
    supportsOfflineCache: true,
    isChineseSource: true,
    supportsQualitySwitching: true,
    qualityCapabilitySummary: "按所选音质自动优选 FLAC 原档、标准 MP3 或 64K 省流量音频。"
  },
  CHINESE_CATALOG: {
    id: "cn_catalog",
    displayName: "华语精选曲库",
    shortName: "华语精选",
    description: "Apple iTunes 华语与粤语正版目录，支持 30 秒高音质 AAC 极速试听",
    supportsOfflineCache: true,
    isChineseSource: true,
    supportsQualitySwitching: false,
    qualityCapabilitySummary: "提供稳定的 30 秒 AAC 高质量试听流与高清 600px 专辑封面。"
  },
  AUDIUS: {
    id: "audius",
    displayName: "Audius 独立音乐",
    shortName: "Audius",
    description: "全球开源独立音乐人社区，完整免费全曲流媒体与多节点自动容灾",
    supportsOfflineCache: true,
    isChineseSource: false,
    supportsQualitySwitching: false,
    qualityCapabilitySummary: "提供完整长度 MP3 流媒体与高清封面，天然支持浏览器直连与离线缓存。"
  },
  INTERNET_ARCHIVE: {
    id: "archive",
    displayName: "Internet Archive",
    shortName: "Archive",
    description: "全球公共领域与开源音频档案馆，覆盖古典、爵士、环境与木吉他现场",
    supportsOfflineCache: true,
    isChineseSource: false,
    supportsQualitySwitching: true,
    qualityCapabilitySummary: "支持在无损 FLAC、常规 MP3 与 64K 省流档位间按需优选。"
  },
  RADIO_BROWSER: {
    id: "radio",
    displayName: "全球开源电台",
    shortName: "全球电台",
    description: "社区维护的全球数万座开放网络广播，覆盖 Lo-Fi、爵士与古典频道",
    supportsOfflineCache: false,
    isChineseSource: false,
    supportsQualitySwitching: false,
    qualityCapabilitySummary: "实时音频广播流，不支持离线下载，支持浏览器直连收听。"
  },
  OPENSUBSONIC: {
    id: "subsonic",
    displayName: "Navidrome / 自建",
    shortName: "自建源",
    description: "连接你自己的 Navidrome、Gonic 或 Airsonic OpenSubsonic 音乐服务器",
    supportsOfflineCache: true,
    isChineseSource: true,
    supportsQualitySwitching: true,
    qualityCapabilitySummary: "无损模式请求 format=raw 原文件，高音质/标准模式按 320K/128K 转码。"
  }
};

export const ONLINE_SOURCE_IDS = [
  "netease_proxy",
  "qq_proxy",
  "kuwo_proxy",
  "migu_proxy",
  "kugou_proxy",
  "cn_radio",
  "cn_archive",
  "cn_catalog",
  "audius",
  "archive",
  "radio",
  "subsonic"
];

export const CHINESE_ONLINE_SOURCE_IDS = ONLINE_SOURCE_IDS.filter((id) => {
  const src = getSourceById(id);
  return src.isChineseSource && id !== "subsonic";
});

export function getSourceById(id) {
  return Object.values(MusicSourceType).find((s) => s.id === id) || MusicSourceType.NETEASE_PROXY;
}

export const AudioQuality = {
  STANDARD: {
    id: "STANDARD",
    bitrateKbps: 128,
    displayName: "标准音质",
    shortLabel: "标准",
    badgeLabel: "128K",
    subtitle: "128 kbps · 省流量低延迟"
  },
  HIGH: {
    id: "HIGH",
    bitrateKbps: 320,
    displayName: "高音质",
    shortLabel: "高音质",
    badgeLabel: "HQ",
    subtitle: "320 kbps · 极高码率"
  },
  LOSSLESS: {
    id: "LOSSLESS",
    bitrateKbps: 999,
    displayName: "无损音质",
    shortLabel: "无损",
    badgeLabel: "FLAC",
    subtitle: "FLAC / Hi-Res · 原生无损"
  }
};

export function qualityFromBitrate(kbps) {
  if (kbps >= 740) return AudioQuality.LOSSLESS;
  if (kbps >= 256) return AudioQuality.HIGH;
  return AudioQuality.STANDARD;
}

export const OpenProxyProtocol = {
  GDSTUDIO: {
    id: "gdstudio",
    displayName: "GD 聚合代理接口",
    defaultEndpoint: "https://music-api.gdstudio.xyz/api.php",
    licenseBadge: "MIT / 聚合免密",
    hint: "聚合多平台公开检索与播流接口，支持 128K/320K/FLAC 码率协商。"
  },
  METING: {
    id: "meting",
    displayName: "Meting API",
    defaultEndpoint: "https://api.injahow.cn/meting/",
    licenseBadge: "MIT 开源协议",
    hint: "经典轻量 Meting 歌单与直链协议，支持多个公开社区镜像节点。"
  },
  NETEASE_ENHANCED: {
    id: "netease_enhanced",
    displayName: "NeteaseCloudMusicApi",
    defaultEndpoint: "https://netease-cloud-music-api.vercel.app",
    licenseBadge: "MIT · 支持扫码登录",
    hint: "完整网易云增强接口，支持榜单、双语歌词及二维码/Cookie 账号登录。"
  },
  QQ_MUSIC_API: {
    id: "qq_music_api",
    displayName: "QQMusicApi",
    defaultEndpoint: "https://qq-music-api.vercel.app",
    licenseBadge: "MIT · 支持凭证同步",
    hint: "QQ 音乐自托管接口，支持 /search、/song/url、/lyric 及 Cookie 同步。"
  },
  KUGOU_API: {
    id: "kugou_api",
    displayName: "KuGouMusicApi",
    defaultEndpoint: "https://kugou-music-api.vercel.app",
    licenseBadge: "MIT · 支持扫码登录",
    hint: "酷狗音乐自托管接口，支持热歌榜、音质切换与二维码登录。"
  }
};

export function getProtocolById(id) {
  return Object.values(OpenProxyProtocol).find((p) => p.id === id) || OpenProxyProtocol.GDSTUDIO;
}

export const ProxyPlatform = {
  NETEASE: {
    id: "netease",
    shortName: "网易云",
    displayName: "网易云音乐",
    sourceId: "netease_proxy",
    loginProtocolId: "netease_enhanced",
    supportedProtocols: ["gdstudio", "meting", "netease_enhanced"],
    appLaunchUri: "orpheus://",
    webLoginUrl: "https://music.163.com/#/login",
    cookieExample: "MUSIC_U=xxxx; __csrf=xxxx",
    supportsAccountLogin: true
  },
  QQ: {
    id: "tencent",
    shortName: "QQ音乐",
    displayName: "QQ 音乐",
    sourceId: "qq_proxy",
    loginProtocolId: "qq_music_api",
    supportedProtocols: ["gdstudio", "meting", "qq_music_api"],
    appLaunchUri: "qqmusic://",
    webLoginUrl: "https://y.qq.com/",
    cookieExample: "uin=xxxx; qm_keyst=xxxx",
    supportsAccountLogin: true
  },
  KUGOU: {
    id: "kugou",
    shortName: "酷狗",
    displayName: "酷狗音乐",
    sourceId: "kugou_proxy",
    loginProtocolId: "kugou_api",
    supportedProtocols: ["gdstudio", "meting", "kugou_api"],
    appLaunchUri: "kugou://",
    webLoginUrl: "https://www.kugou.com/",
    cookieExample: "token=xxxx; userid=xxxx",
    supportsAccountLogin: true
  },
  KUWO: {
    id: "kuwo",
    shortName: "酷我",
    displayName: "酷我音乐",
    sourceId: "kuwo_proxy",
    loginProtocolId: "gdstudio",
    supportedProtocols: ["gdstudio", "meting"],
    appLaunchUri: "kwplayer://",
    webLoginUrl: "https://www.kuwo.cn/",
    cookieExample: "",
    supportsAccountLogin: false
  },
  MIGU: {
    id: "migu",
    shortName: "咪咕",
    displayName: "咪咕音乐",
    sourceId: "migu_proxy",
    loginProtocolId: "gdstudio",
    supportedProtocols: ["gdstudio", "meting"],
    appLaunchUri: "migumusic://",
    webLoginUrl: "https://music.migu.cn/",
    cookieExample: "",
    supportsAccountLogin: false
  }
};

export const LOGIN_SUPPORTED_PLATFORMS = [
  ProxyPlatform.NETEASE,
  ProxyPlatform.QQ,
  ProxyPlatform.KUGOU
];

export const RepeatModeOption = [
  { id: 0, key: "OFF", label: "列表顺序" },
  { id: 1, key: "ALL", label: "列表循环" },
  { id: 2, key: "ONE", label: "单曲循环" }
];

export const SearchScopes = [
  { id: "ALL", label: "全部音源", sourceId: null },
  { id: "NETEASE", label: "网易云", sourceId: "netease_proxy" },
  { id: "QQ", label: "QQ音乐", sourceId: "qq_proxy" },
  { id: "KUWO", label: "酷我", sourceId: "kuwo_proxy" },
  { id: "MIGU", label: "咪咕", sourceId: "migu_proxy" },
  { id: "KUGOU", label: "酷狗", sourceId: "kugou_proxy" },
  { id: "CHINESE_RADIO", label: "华语电台", sourceId: "cn_radio" },
  { id: "CHINESE_ARCHIVE", label: "民乐档案", sourceId: "cn_archive" },
  { id: "CHINESE_CATALOG", label: "华语精选", sourceId: "cn_catalog" },
  { id: "LOCAL", label: "本地", sourceId: "local" },
  { id: "AUDIUS", label: "Audius", sourceId: "audius" },
  { id: "ARCHIVE", label: "Archive", sourceId: "archive" },
  { id: "RADIO", label: "全球电台", sourceId: "radio" },
  { id: "SUBSONIC", label: "自建源", sourceId: "subsonic" }
];

export const QUICK_SEARCH_TAGS = [
  "周杰伦",
  "陈奕迅",
  "林俊杰",
  "邓紫棋",
  "毛不易",
  "古筝",
  "粤语经典",
  "Lo-Fi",
  "Jazz"
];

export const EQ_FREQS = [60, 230, 910, 3600, 14000];
export const EQ_LABELS = ["60Hz", "230Hz", "910Hz", "3.6k", "14k"];
export const EQ_PRESETS = [
  { name: "原声", bandsMb: [0, 0, 0, 0, 0] },
  { name: "流行", bandsMb: [-100, 250, 420, 280, -80] },
  { name: "低音增强", bandsMb: [650, 420, 80, 0, 120] },
  { name: "人声清澈", bandsMb: [-180, 120, 460, 380, 120] },
  { name: "摇滚", bandsMb: [480, 220, -120, 280, 520] },
  { name: "古典", bandsMb: [380, 200, -60, 260, 420] },
  { name: "深夜轻柔", bandsMb: [220, 100, -100, -180, -240] },
  { name: "自定义", bandsMb: [0, 0, 0, 0, 0] }
];

export const SEGMENT_PALETTE = [
  "#FA243C",
  "#30D158",
  "#0A84FF",
  "#FF9F0A",
  "#BF5AF2",
  "#64D2FF"
];

export const DEFAULT_ARTWORK_URL = "./assets/default_artwork.jpg";
export const DISCOVER_HERO_URL = "./assets/discover_hero.jpg";

export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return "00:00";
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatStorageSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return idx === 0 ? `${Math.round(value)} B` : `${value.toFixed(value >= 100 ? 0 : 1)} ${units[idx]}`;
}

export function normalizeTrack(raw) {
  const now = Date.now();
  return {
    id: String(raw.id || `track_${now}_${Math.random().toString(36).slice(2, 7)}`),
    title: String(raw.title || "未命名曲目").trim(),
    artist: String(raw.artist || "未知艺人").trim(),
    album: String(raw.album || "").trim(),
    durationMs: Number(raw.durationMs) || 0,
    artworkUrl: raw.artworkUrl || null,
    streamUrl: String(raw.streamUrl || ""),
    sourceType: raw.sourceType || "local",
    audioFormat: String(raw.audioFormat || "MP3").toUpperCase(),
    cachedKey: raw.cachedKey || null,
    cachedBytes: Number(raw.cachedBytes) || 0,
    isFavorite: Boolean(raw.isFavorite),
    inLibrary: Boolean(raw.inLibrary),
    lyricsText: raw.lyricsText || null,
    addedAt: Number(raw.addedAt) || now,
    lastPlayedAt: Number(raw.lastPlayedAt) || 0,
    playCount: Number(raw.playCount) || 0,
    isLiveStream: Boolean(raw.isLiveStream),
    localBlobKey: raw.localBlobKey || null
  };
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function isProxySource(sourceId) {
  return ["netease_proxy", "qq_proxy", "kugou_proxy", "kuwo_proxy", "migu_proxy"].includes(sourceId);
}
