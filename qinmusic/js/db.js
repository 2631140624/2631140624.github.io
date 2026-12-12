// IndexedDB Persistence Layer (mirroring AppDatabase + PreferencesRepository + MusicSourceConfigManager)
import {
  ONLINE_SOURCE_IDS,
  CHINESE_ONLINE_SOURCE_IDS,
  OpenProxyProtocol,
  normalizeTrack
} from "./models.js";

const DB_NAME = "qingyin_music_db";
const DB_VERSION = 1;
const PREFS_KEY = "qingyin_prefs_v1";
const SOURCE_CFG_KEY = "qingyin_source_config_v1";
const THEME_KEY = "xiaolong-theme";

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("tracks")) {
        const s = db.createObjectStore("tracks", { keyPath: "id" });
        s.createIndex("addedAt", "addedAt");
        s.createIndex("lastPlayedAt", "lastPlayedAt");
        s.createIndex("sourceType", "sourceType");
      }
      if (!db.objectStoreNames.contains("playlists")) {
        db.createObjectStore("playlists", { keyPath: "id", autoIncrement: true });
      }
      if (!db.objectStoreNames.contains("playlist_tracks")) {
        const pt = db.createObjectStore("playlist_tracks", { keyPath: ["playlistId", "trackId"] });
        pt.createIndex("playlistId", "playlistId");
        pt.createIndex("trackId", "trackId");
      }
      if (!db.objectStoreNames.contains("subsonic_servers")) {
        db.createObjectStore("subsonic_servers", { keyPath: "id", autoIncrement: true });
      }
      if (!db.objectStoreNames.contains("audio_blobs")) {
        // Stores both offline-cached blobs (key: "cache:<trackId>") and imported local blobs (key: "local:<trackId>")
        db.createObjectStore("audio_blobs", { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function tx(storeNames, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeNames, mode);
    let result;
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error || new Error("Transaction aborted"));
    Promise.resolve(fn(transaction))
      .then((val) => {
        result = val;
      })
      .catch((err) => {
        try {
          transaction.abort();
        } catch (_) {}
        reject(err);
      });
  });
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// === Tracks CRUD ===
export async function getAllTracks() {
  return tx("tracks", "readonly", (t) => reqToPromise(t.objectStore("tracks").getAll()));
}

export async function getTrackById(id) {
  if (!id) return null;
  return tx("tracks", "readonly", (t) => reqToPromise(t.objectStore("tracks").get(id)));
}

export async function upsertTrack(raw) {
  const existing = await getTrackById(raw.id);
  const merged = normalizeTrack({
    ...(existing || {}),
    ...raw,
    isFavorite: raw.isFavorite !== undefined ? raw.isFavorite : existing?.isFavorite ?? false,
    inLibrary: raw.inLibrary !== undefined ? raw.inLibrary : existing?.inLibrary ?? false,
    cachedKey: raw.cachedKey !== undefined ? raw.cachedKey : existing?.cachedKey ?? null,
    cachedBytes: raw.cachedBytes !== undefined ? raw.cachedBytes : existing?.cachedBytes ?? 0,
    lyricsText: raw.lyricsText !== undefined ? raw.lyricsText : existing?.lyricsText ?? null,
    lastPlayedAt: raw.lastPlayedAt !== undefined ? raw.lastPlayedAt : existing?.lastPlayedAt ?? 0,
    playCount: raw.playCount !== undefined ? raw.playCount : existing?.playCount ?? 0,
    localBlobKey: raw.localBlobKey !== undefined ? raw.localBlobKey : existing?.localBlobKey ?? null
  });
  await tx("tracks", "readwrite", (t) => reqToPromise(t.objectStore("tracks").put(merged)));
  return merged;
}

export async function updateTrackFields(id, patch) {
  const existing = await getTrackById(id);
  if (!existing) return null;
  const updated = { ...existing, ...patch };
  await tx("tracks", "readwrite", (t) => reqToPromise(t.objectStore("tracks").put(updated)));
  return updated;
}

export async function recordTrackPlay(raw) {
  const existing = await getTrackById(raw.id);
  const now = Date.now();
  const track = normalizeTrack({
    ...(existing || {}),
    ...raw,
    lastPlayedAt: now,
    playCount: (existing?.playCount || 0) + 1
  });
  await tx("tracks", "readwrite", (t) => reqToPromise(t.objectStore("tracks").put(track)));
  return track;
}

export async function toggleTrackFavorite(raw) {
  const existing = await getTrackById(raw.id);
  const nextFav = !(existing ? existing.isFavorite : Boolean(raw.isFavorite));
  const track = normalizeTrack({
    ...(existing || {}),
    ...raw,
    isFavorite: nextFav,
    inLibrary: nextFav ? true : existing?.inLibrary ?? raw.inLibrary ?? false
  });
  await tx("tracks", "readwrite", (t) => reqToPromise(t.objectStore("tracks").put(track)));
  return track;
}

export async function deleteTrackFromLibrary(trackId) {
  const existing = await getTrackById(trackId);
  if (!existing) return;
  await tx(["tracks", "playlist_tracks", "audio_blobs"], "readwrite", async (t) => {
    const ptStore = t.objectStore("playlist_tracks");
    const links = await reqToPromise(ptStore.index("trackId").getAll(trackId));
    for (const link of links) {
      await reqToPromise(ptStore.delete([link.playlistId, link.trackId]));
    }
    const blobStore = t.objectStore("audio_blobs");
    if (existing.localBlobKey) await reqToPromise(blobStore.delete(existing.localBlobKey));
    if (existing.cachedKey) await reqToPromise(blobStore.delete(existing.cachedKey));
    await reqToPromise(t.objectStore("tracks").delete(trackId));
  });
}

// === Audio Blobs (Local + Offline Cache) ===
export async function putAudioBlob(key, blob, meta = {}) {
  const record = {
    key,
    blob,
    size: blob.size,
    type: blob.type || "audio/mpeg",
    updatedAt: Date.now(),
    ...meta
  };
  await tx("audio_blobs", "readwrite", (t) => reqToPromise(t.objectStore("audio_blobs").put(record)));
  return record;
}

export async function getAudioBlob(key) {
  if (!key) return null;
  return tx("audio_blobs", "readonly", (t) => reqToPromise(t.objectStore("audio_blobs").get(key)));
}

export async function deleteAudioBlob(key) {
  if (!key) return;
  await tx("audio_blobs", "readwrite", (t) => reqToPromise(t.objectStore("audio_blobs").delete(key)));
}

export async function listAllAudioBlobMeta() {
  const all = await tx("audio_blobs", "readonly", (t) => reqToPromise(t.objectStore("audio_blobs").getAll()));
  return all.map((r) => ({
    key: r.key,
    size: r.size || r.blob?.size || 0,
    type: r.type,
    updatedAt: r.updatedAt || 0,
    kind: r.kind || (r.key.startsWith("cache:") ? "cache" : "local")
  }));
}

// === Playlists CRUD ===
export async function getPlaylistsWithCounts() {
  const [playlists, links, tracks] = await Promise.all([
    tx("playlists", "readonly", (t) => reqToPromise(t.objectStore("playlists").getAll())),
    tx("playlist_tracks", "readonly", (t) => reqToPromise(t.objectStore("playlist_tracks").getAll())),
    getAllTracks()
  ]);
  const trackMap = new Map(tracks.map((tr) => [tr.id, tr]));
  return playlists
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((pl) => {
      const plLinks = links
        .filter((l) => l.playlistId === pl.id)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      let fallbackArtwork = null;
      for (const l of plLinks) {
        const tr = trackMap.get(l.trackId);
        if (tr?.artworkUrl) {
          fallbackArtwork = tr.artworkUrl;
          break;
        }
      }
      return {
        ...pl,
        trackCount: plLinks.length,
        fallbackArtwork
      };
    });
}

export async function createPlaylist({ name, description = "", coverUri = null }) {
  const record = {
    name: name.trim(),
    description: description.trim(),
    coverUri: coverUri || null,
    createdAt: Date.now()
  };
  const id = await tx("playlists", "readwrite", (t) => reqToPromise(t.objectStore("playlists").add(record)));
  return { ...record, id };
}

export async function updatePlaylist(id, { name, description = "", coverUri }) {
  const existing = await tx("playlists", "readonly", (t) => reqToPromise(t.objectStore("playlists").get(id)));
  if (!existing) return null;
  const updated = {
    ...existing,
    name: name.trim(),
    description: description.trim(),
    coverUri: coverUri !== undefined ? coverUri : existing.coverUri
  };
  await tx("playlists", "readwrite", (t) => reqToPromise(t.objectStore("playlists").put(updated)));
  return updated;
}

export async function deletePlaylist(id) {
  await tx(["playlists", "playlist_tracks"], "readwrite", async (t) => {
    const ptStore = t.objectStore("playlist_tracks");
    const links = await reqToPromise(ptStore.index("playlistId").getAll(id));
    for (const l of links) {
      await reqToPromise(ptStore.delete([l.playlistId, l.trackId]));
    }
    await reqToPromise(t.objectStore("playlists").delete(id));
  });
}

export async function addTrackToPlaylist(playlistId, rawTrack) {
  const saved = await upsertTrack({ ...rawTrack, inLibrary: true });
  const existingLinks = await tx("playlist_tracks", "readonly", (t) =>
    reqToPromise(t.objectStore("playlist_tracks").index("playlistId").getAll(playlistId))
  );
  if (existingLinks.some((l) => l.trackId === saved.id)) {
    return { added: false, track: saved };
  }
  const maxOrder = existingLinks.reduce((m, l) => Math.max(m, l.sortOrder || 0), -1);
  await tx("playlist_tracks", "readwrite", (t) =>
    reqToPromise(
      t.objectStore("playlist_tracks").put({
        playlistId,
        trackId: saved.id,
        sortOrder: maxOrder + 1,
        addedAt: Date.now()
      })
    )
  );
  return { added: true, track: saved };
}

export async function removeTrackFromPlaylist(playlistId, trackId) {
  await tx("playlist_tracks", "readwrite", (t) =>
    reqToPromise(t.objectStore("playlist_tracks").delete([playlistId, trackId]))
  );
}

export async function getPlaylistTracks(playlistId) {
  const [links, tracks] = await Promise.all([
    tx("playlist_tracks", "readonly", (t) =>
      reqToPromise(t.objectStore("playlist_tracks").index("playlistId").getAll(playlistId))
    ),
    getAllTracks()
  ]);
  const map = new Map(tracks.map((tr) => [tr.id, tr]));
  return links
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((l) => map.get(l.trackId))
    .filter(Boolean);
}

// === Subsonic / Navidrome Servers CRUD ===
export async function getSubsonicServers() {
  const list = await tx("subsonic_servers", "readonly", (t) =>
    reqToPromise(t.objectStore("subsonic_servers").getAll())
  );
  return list.sort((a, b) => b.createdAt - a.createdAt);
}

export async function getActiveSubsonicServer() {
  const list = await getSubsonicServers();
  return list.find((s) => s.isActive) || list[0] || null;
}

export async function saveSubsonicServer({ name, baseUrl, username, password }) {
  const all = await getSubsonicServers();
  await tx("subsonic_servers", "readwrite", async (t) => {
    const store = t.objectStore("subsonic_servers");
    for (const s of all) {
      if (s.isActive) await reqToPromise(store.put({ ...s, isActive: false }));
    }
    await reqToPromise(
      store.add({
        name: name.trim() || "我的 Navidrome",
        baseUrl: baseUrl.trim().replace(/\/+$/, ""),
        username: username.trim(),
        password,
        isActive: true,
        createdAt: Date.now()
      })
    );
  });
}

export async function activateSubsonicServer(id) {
  const all = await getSubsonicServers();
  await tx("subsonic_servers", "readwrite", async (t) => {
    const store = t.objectStore("subsonic_servers");
    for (const s of all) {
      await reqToPromise(store.put({ ...s, isActive: s.id === id }));
    }
  });
}

export async function deleteSubsonicServer(id) {
  await tx("subsonic_servers", "readwrite", (t) =>
    reqToPromise(t.objectStore("subsonic_servers").delete(id))
  );
  const rest = await getSubsonicServers();
  if (rest.length && !rest.some((s) => s.isActive)) {
    await activateSubsonicServer(rest[0].id);
  }
}

// === Player Preferences (DataStore equivalent) ===
export function getDefaultPreferences() {
  return {
    activeSourceId: "audius",
    eqEnabled: false,
    eqPresetIndex: 0,
    eqCustomBands: [0, 0, 0, 0, 0],
    repeatMode: 0,
    shuffleEnabled: false,
    showLyricsTranslation: true
  };
}

export function loadPreferences() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return getDefaultPreferences();
    return { ...getDefaultPreferences(), ...JSON.parse(raw) };
  } catch (_) {
    return getDefaultPreferences();
  }
}

export function savePreferences(patch) {
  const next = { ...loadPreferences(), ...patch };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch (_) {}
  return next;
}

// === SourceManagerConfig (MusicSourceConfigManager equivalent) ===
export function getDefaultSourceConfig() {
  const mkPlatform = (protocol = "gdstudio", baseUrl = OpenProxyProtocol.GDSTUDIO.defaultEndpoint) => ({
    protocol,
    baseUrl,
    userConfigured: false,
    autoLatencyMs: null,
    cookie: "",
    nickname: ""
  });
  return {
    activeSourceId: "netease_proxy",
    preferredBitrate: 320,
    enabledSources: [...ONLINE_SOURCE_IDS],
    rankedOrder: [],
    proxies: {
      netease: mkPlatform(),
      tencent: mkPlatform(),
      kugou: mkPlatform(),
      kuwo: mkPlatform(),
      migu: mkPlatform()
    }
  };
}

export function loadSourceConfig() {
  try {
    const raw = localStorage.getItem(SOURCE_CFG_KEY);
    if (!raw) return getDefaultSourceConfig();
    const parsed = JSON.parse(raw);
    const def = getDefaultSourceConfig();
    return {
      ...def,
      ...parsed,
      enabledSources:
        Array.isArray(parsed.enabledSources) && parsed.enabledSources.length
          ? parsed.enabledSources
          : def.enabledSources,
      proxies: {
        netease: { ...def.proxies.netease, ...(parsed.proxies?.netease || {}) },
        tencent: { ...def.proxies.tencent, ...(parsed.proxies?.tencent || {}) },
        kugou: { ...def.proxies.kugou, ...(parsed.proxies?.kugou || {}) },
        kuwo: { ...def.proxies.kuwo, ...(parsed.proxies?.kuwo || {}) },
        migu: { ...def.proxies.migu, ...(parsed.proxies?.migu || {}) }
      }
    };
  } catch (_) {
    return getDefaultSourceConfig();
  }
}

export function saveSourceConfig(next) {
  try {
    localStorage.setItem(SOURCE_CFG_KEY, JSON.stringify(next));
  } catch (_) {}
  return next;
}

export function resetSourceConfigDefaults() {
  const def = getDefaultSourceConfig();
  saveSourceConfig(def);
  return def;
}

export function applyChineseSourcesOnly(cfg) {
  const enabled = [...CHINESE_ONLINE_SOURCE_IDS, "subsonic"];
  const active = enabled.includes(cfg.activeSourceId) ? cfg.activeSourceId : enabled[0];
  return saveSourceConfig({ ...cfg, enabledSources: enabled, activeSourceId: active });
}

export function applyAllSources(cfg) {
  return saveSourceConfig({ ...cfg, enabledSources: [...ONLINE_SOURCE_IDS] });
}

export function loadTheme() {
  return localStorage.getItem(THEME_KEY) || "dark";
}

export function saveTheme(mode) {
  localStorage.setItem(THEME_KEY, mode);
}
