// Real IndexedDB OfflineCacheManager (mirroring OfflineCacheManager.kt)
import {
  getAllTracks,
  getTrackById,
  upsertTrack,
  updateTrackFields,
  putAudioBlob,
  deleteAudioBlob,
  listAllAudioBlobMeta
} from "./db.js";
import { getSourceById } from "./models.js";
import { resolvePlayableUrl } from "./sources.js";

const inFlightProgress = new Map();
const listeners = new Set();

function notify() {
  const progressSnapshot = new Map(inFlightProgress);
  listeners.forEach((fn) => fn(progressSnapshot));
}

export function subscribeDownloadProgress(fn) {
  listeners.add(fn);
  fn(new Map(inFlightProgress));
  return () => listeners.delete(fn);
}

export function getDownloadProgress(trackId) {
  return inFlightProgress.has(trackId) ? inFlightProgress.get(trackId) : null;
}

export async function cacheTrackOffline(track) {
  if (!track) throw new Error("曲目无效");
  const src = getSourceById(track.sourceType);
  if (track.sourceType === "local" || track.isLiveStream || !src.supportsOfflineCache) {
    throw new Error("该音源类型不支持离线缓存");
  }
  if (inFlightProgress.has(track.id)) {
    return null;
  }

  inFlightProgress.set(track.id, 0.02);
  notify();

  try {
    let url = track.streamUrl;
    if (String(url).startsWith("qingyin-proxy://")) {
      url = await resolvePlayableUrl(track);
    }
    if (!url || !/^https?:\/\//i.test(url)) {
      throw new Error("无法解析有效的音频下载地址");
    }

    const res = await fetch(url);
    if (!res.ok) throw new Error(`下载失败 (HTTP ${res.status})`);
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (ct.includes("text/html") || ct.includes("application/json")) {
      throw new Error("返回内容并非有效音频流");
    }

    const totalBytes = parseInt(res.headers.get("content-length") || "0", 10) || 0;
    let blob;

    if (res.body && res.body.getReader) {
      const reader = res.body.getReader();
      const chunks = [];
      let loaded = 0;
      let lastEmit = performance.now();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loaded += value.byteLength;
          const now = performance.now();
          if (now - lastEmit >= 120) {
            lastEmit = now;
            const prog =
              totalBytes > 0
                ? Math.min(0.98, Math.max(0.03, loaded / totalBytes))
                : 0.1 + ((loaded % (3 * 1024 * 1024)) / (3 * 1024 * 1024)) * 0.85;
            inFlightProgress.set(track.id, prog);
            notify();
          }
        }
      }
      blob = new Blob(chunks, { type: ct && ct.startsWith("audio/") ? ct : "audio/mpeg" });
    } else {
      blob = await res.blob();
    }

    if (!blob || blob.size < 4096) {
      throw new Error("下载文件过小，可能为无效音频");
    }

    const cacheKey = `cache:${track.id}`;
    await putAudioBlob(cacheKey, blob, { kind: "cache", trackId: track.id });
    const updated = await upsertTrack({
      ...track,
      cachedKey: cacheKey,
      cachedBytes: blob.size,
      inLibrary: true
    });
    inFlightProgress.set(track.id, 1);
    notify();
    return updated;
  } finally {
    inFlightProgress.delete(track.id);
    notify();
  }
}

export async function removeOfflineCache(trackId) {
  const track = await getTrackById(trackId);
  const key = track?.cachedKey || `cache:${trackId}`;
  const freedBytes = track?.cachedBytes || 0;
  await deleteAudioBlob(key);
  if (track) {
    await updateTrackFields(trackId, { cachedKey: null, cachedBytes: 0 });
  }
  return { clearedCount: 1, freedBytes };
}

export async function removeOfflineCaches(trackIds) {
  let clearedCount = 0;
  let freedBytes = 0;
  for (const id of trackIds) {
    const r = await removeOfflineCache(id);
    clearedCount += r.clearedCount;
    freedBytes += r.freedBytes;
  }
  return { clearedCount, freedBytes };
}

export async function cleanOrphanCacheFiles() {
  const [tracks, blobs] = await Promise.all([getAllTracks(), listAllAudioBlobMeta()]);
  const referenced = new Set(tracks.map((t) => t.cachedKey).filter(Boolean));
  let clearedCount = 0;
  let freedBytes = 0;
  for (const b of blobs) {
    if (b.kind === "cache" && !referenced.has(b.key)) {
      await deleteAudioBlob(b.key);
      clearedCount += 1;
      freedBytes += b.size;
    }
  }
  return { clearedCount, freedBytes };
}

export async function clearAllOfflineCaches() {
  const [tracks, blobs] = await Promise.all([getAllTracks(), listAllAudioBlobMeta()]);
  let clearedCount = 0;
  let freedBytes = 0;

  for (const b of blobs) {
    if (b.kind === "cache") {
      await deleteAudioBlob(b.key);
      freedBytes += b.size;
    }
  }
  for (const t of tracks) {
    if (t.cachedKey) {
      await updateTrackFields(t.id, { cachedKey: null, cachedBytes: 0 });
      clearedCount += 1;
    }
  }
  return { clearedCount, freedBytes };
}

export async function computeCacheStorageStats() {
  const [tracks, blobs] = await Promise.all([getAllTracks(), listAllAudioBlobMeta()]);
  const blobSizeMap = new Map(blobs.map((b) => [b.key, b.size]));
  const cachedTracks = tracks.filter((t) => Boolean(t.cachedKey));
  const referenced = new Set(cachedTracks.map((t) => t.cachedKey));

  let trackedBytes = 0;
  const trackSizeMap = {};
  const sourceMap = new Map();
  const formatBreakdown = {};

  for (const t of cachedTracks) {
    const size = blobSizeMap.get(t.cachedKey) ?? t.cachedBytes ?? 0;
    trackedBytes += size;
    trackSizeMap[t.id] = size;

    const srcEntry = sourceMap.get(t.sourceType) || { sourceId: t.sourceType, count: 0, bytes: 0 };
    srcEntry.count += 1;
    srcEntry.bytes += size;
    sourceMap.set(t.sourceType, srcEntry);

    const fmt = (t.audioFormat || "MP3").toUpperCase();
    formatBreakdown[fmt] = (formatBreakdown[fmt] || 0) + size;
  }

  let orphanFileCount = 0;
  let orphanBytes = 0;
  for (const b of blobs) {
    if (b.kind === "cache" && !referenced.has(b.key)) {
      orphanFileCount += 1;
      orphanBytes += b.size;
    }
  }

  let deviceFreeBytes = 0;
  let deviceTotalBytes = 0;
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      deviceTotalBytes = est.quota || 0;
      deviceFreeBytes = Math.max(0, (est.quota || 0) - (est.usage || 0));
    }
  } catch (_) {}

  const sourceBreakdown = Array.from(sourceMap.values()).sort((a, b) => b.bytes - a.bytes);

  return {
    totalCacheBytes: trackedBytes + orphanBytes,
    trackedBytes,
    cachedTrackCount: cachedTracks.length,
    orphanFileCount,
    orphanBytes,
    deviceFreeBytes,
    deviceTotalBytes,
    trackSizeMap,
    sourceBreakdown,
    formatBreakdown,
    cachedTracks
  };
}
