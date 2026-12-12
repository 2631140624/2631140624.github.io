// QingYin Web — Main App Controller (1:1 parity with QingYinApp.kt + all Screens + ViewModels)
import {
  DEFAULT_ARTWORK_URL,
  DISCOVER_HERO_URL,
  QUICK_SEARCH_TAGS,
  RepeatModeOption,
  SEGMENT_PALETTE,
  SearchScopes,
  escapeHtml,
  formatDuration,
  formatStorageSize,
  getSourceById,
  isProxySource
} from "./models.js";
import {
  addTrackToPlaylist,
  deletePlaylist,
  deleteTrackFromLibrary,
  getAllTracks,
  getPlaylistTracks,
  getPlaylistsWithCounts,
  loadPreferences,
  loadSourceConfig,
  loadTheme,
  removeTrackFromPlaylist,
  savePreferences,
  saveSourceConfig,
  saveTheme,
  toggleTrackFavorite,
  updateTrackFields
} from "./db.js";
import { activeLineIndex, parseLrc } from "./lrc.js";
import { importLocalAudioFiles, seedBuiltInDemoTracks } from "./metadata.js";
import {
  fetchFeaturedTracks,
  fetchLyricsForTrack,
  getGenresForSource,
  runHealthCheck,
  searchAllSources
} from "./sources.js";
import {
  cacheTrackOffline,
  cleanOrphanCacheFiles,
  clearAllOfflineCaches,
  computeCacheStorageStats,
  getDownloadProgress,
  removeOfflineCache,
  removeOfflineCaches,
  subscribeDownloadProgress
} from "./cache.js";
import { QingYinPlayerEngine, extractAmbientPalette } from "./player.js";
import {
  closeModal,
  openConfirmDialog,
  openEqualizerSheet,
  openImportManageSheet,
  openPlaylistEditorDialog,
  openPlaylistPickerSheet,
  openProxyLoginSheet,
  openServerConfigSheet,
  openSleepTimerSheet,
  openSourceSettingsSheet,
  openTrackOptionsSheet
} from "./sheets.js";

const engine = new QingYinPlayerEngine();

// === App State ===
const appState = {
  activeTab: "LIBRARY", // LIBRARY | DISCOVER | SEARCH
  libraryRoute: { type: "ROOT" }, // ROOT | LOCAL | FAVORITES | RECENT | OFFLINE_CACHE | PLAYLIST
  isPlayerExpanded: false,
  nowPlayingMode: "COVER", // COVER | LYRICS | QUEUE
  isImporting: false,
  importText: "",

  // Library Data
  allTracks: [],
  playlists: [],
  favoriteIds: new Set(),
  cachedIds: new Set(),
  cacheStats: null,
  cacheSortMode: "SIZE_DESC", // SIZE_DESC | RECENT
  cacheBatchMode: false,
  cacheSelectedIds: new Set(),
  downloadProgress: new Map(),

  // Discover State
  discoverSourceId: loadSourceConfig().activeSourceId,
  discoverGenre: "",
  discoverLoading: false,
  discoverError: null,
  discoverTracks: [],
  userManuallySelectedSource: false,
  healthState: {
    isChecking: false,
    checked: 0,
    total: 0,
    results: {},
    sortedSources: [],
    fastestId: null,
    summaryText: ""
  },

  // Search State
  searchQuery: "",
  searchScope: "ALL",
  searchLoading: false,
  searchHasSearched: false,
  searchError: null,
  searchResults: [],

  // Lyrics State
  lyricsTrackId: null,
  lyricsLoading: false,
  lyricsParsed: null,
  showLyricsTranslation: loadPreferences().showLyricsTranslation !== false,
  lyricsActiveIdx: -1,
  lyricsUserScrolling: false,
  lyricsResumeTimer: null,

  // Queue Batch Cache Mode
  queueBatchMode: false,
  queueSelectedIds: new Set(),

  // Seeking flag
  npSeeking: false,
  lastArtworkForAmbient: null
};

// === DOM References ===
const screenHost = document.getElementById("screenHost");
const miniPlayerAnchor = document.getElementById("miniPlayerAnchor");
const miniPlayerCard = document.getElementById("miniPlayerCard");
const miniCover = document.getElementById("miniCover");
const miniTitle = document.getElementById("miniTitle");
const miniArtist = document.getElementById("miniArtist");
const miniPlayBtn = document.getElementById("miniPlayBtn");
const miniNextBtn = document.getElementById("miniNextBtn");
const miniProgressFill = document.getElementById("miniProgressFill");

const nowPlayingOverlay = document.getElementById("nowPlayingOverlay");
const npBlurBg = document.getElementById("npBlurBg");
const npAmbientGradient = document.getElementById("npAmbientGradient");
const npTopCenter = document.getElementById("npTopCenter");
const npArtworkWrap = document.getElementById("npArtworkWrap");
const npArtwork = document.getElementById("npArtwork");
const npTitle = document.getElementById("npTitle");
const npArtist = document.getElementById("npArtist");
const npFavBtn = document.getElementById("npFavBtn");
const npSeekSlider = document.getElementById("npSeekSlider");
const bufferCanvas = document.getElementById("bufferCanvas");
const bufferLabel = document.getElementById("bufferLabel");
const bufferPct = document.getElementById("bufferPct");
const npPosTime = document.getElementById("npPosTime");
const npDurTime = document.getElementById("npDurTime");
const npShuffleBtn = document.getElementById("npShuffleBtn");
const npPrevBtn = document.getElementById("npPrevBtn");
const npPlayBtn = document.getElementById("npPlayBtn");
const npNextBtn = document.getElementById("npNextBtn");
const npRepeatBtn = document.getElementById("npRepeatBtn");
const npRepeatOneBadge = document.getElementById("npRepeatOneBadge");
const npCompactTransport = document.getElementById("npCompactTransport");
const npCompactPrevBtn = document.getElementById("npCompactPrevBtn");
const npCompactPlayBtn = document.getElementById("npCompactPlayBtn");
const npCompactNextBtn = document.getElementById("npCompactNextBtn");

const dockLyricsBtn = document.getElementById("dockLyricsBtn");
const dockCacheBtn = document.getElementById("dockCacheBtn");
const dockCacheLabel = document.getElementById("dockCacheLabel");
const dockEqBtn = document.getElementById("dockEqBtn");
const dockSleepBtn = document.getElementById("dockSleepBtn");
const dockSleepLabel = document.getElementById("dockSleepLabel");
const dockQueueBtn = document.getElementById("dockQueueBtn");

const lyricsStage = document.getElementById("lyricsStage");
const lyricsFloatStrip = document.getElementById("lyricsFloatStrip");
const lyricsTransToggleBtn = document.getElementById("lyricsTransToggleBtn");
const lyricsResyncBtn = document.getElementById("lyricsResyncBtn");
const lyricsSourceLabel = document.getElementById("lyricsSourceLabel");

const queueOverlaySub = document.getElementById("queueOverlaySub");
const queueTopActionBtn = document.getElementById("queueTopActionBtn");
const queueCacheStrip = document.getElementById("queueCacheStrip");
const queueOverlayList = document.getElementById("queueOverlayList");
const queueBatchBar = document.getElementById("queueBatchBar");

const snackbarHost = document.getElementById("snackbarHost");
const audioFilesInput = document.getElementById("audioFilesInput");
const audioFolderInput = document.getElementById("audioFolderInput");
const singleLrcInput = document.getElementById("singleLrcInput");
const themeToggle = document.getElementById("themeToggle");
const themeToggleLabel = document.getElementById("themeToggleLabel");
const globalDropOverlay = document.getElementById("globalDropOverlay");

// === Toast / Snackbar ===
function showToast(message) {
  if (!message) return;
  const el = document.createElement("div");
  el.className = "snackbar-item";
  el.textContent = message;
  snackbarHost.innerHTML = "";
  snackbarHost.appendChild(el);
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    if (snackbarHost.contains(el)) el.remove();
  }, 3200);
}

// === Theme ===
function applyTheme(mode) {
  const isDark = mode === "dark";
  document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  if (themeToggle) themeToggle.checked = isDark;
  if (themeToggleLabel) themeToggleLabel.textContent = isDark ? "OLED 深色" : "极简浅色";
}
applyTheme(loadTheme());
themeToggle?.addEventListener("change", () => {
  const next = themeToggle.checked ? "dark" : "light";
  saveTheme(next);
  applyTheme(next);
});

// === Library Refresh ===
async function refreshLibraryData() {
  const [tracks, playlists, cacheStats] = await Promise.all([
    getAllTracks(),
    getPlaylistsWithCounts(),
    computeCacheStorageStats()
  ]);
  appState.allTracks = tracks;
  appState.playlists = playlists;
  appState.cacheStats = cacheStats;
  appState.favoriteIds = new Set(tracks.filter((t) => t.isFavorite).map((t) => t.id));
  appState.cachedIds = new Set(tracks.filter((t) => Boolean(t.cachedKey)).map((t) => t.id));
  renderActiveScreen();
  renderNowPlaying(engine.getSnapshot());
}

// === Track Row Renderer ===
function renderTrackRowHtml(track, { showSourceBadge = false, currentTrackId = null, isPlaying = false } = {}) {
  const src = getSourceById(track.sourceType);
  const isCurrent = track.id === currentTrackId;
  const isCached = appState.cachedIds.has(track.id) || Boolean(track.cachedKey);
  const dlProg = appState.downloadProgress.get(track.id);
  const canCache = src.supportsOfflineCache && !track.isLiveStream;

  let priorityTag = "";
  if (isCached) priorityTag = `<span class="status-tag status-tag-emerald">离线</span>`;
  else if (track.isLiveStream) priorityTag = `<span class="status-tag status-tag-primary">LIVE</span>`;
  else if (["FLAC", "WAV", "试听"].includes(track.audioFormat)) {
    priorityTag = `<span class="status-tag">${escapeHtml(track.audioFormat)}</span>`;
  }

  const srcTag = showSourceBadge ? `<span class="status-tag">${escapeHtml(src.shortName)}</span>` : "";
  const durStr = track.isLiveStream ? "直播" : track.durationMs > 0 ? formatDuration(track.durationMs) : "";
  const metaText = durStr ? `${track.artist} · ${durStr}` : track.artist;

  let cacheBtnHtml = "";
  if (dlProg != null) {
    cacheBtnHtml = `<span style="font-size:0.75rem;color:var(--primary);font-weight:700;padding:0 6px;">${Math.round(dlProg * 100)}%</span>`;
  } else if (canCache) {
    cacheBtnHtml = `<button type="button" class="row-icon-btn ${isCached ? "is-emerald" : ""}" data-row-cache="${escapeHtml(track.id)}" title="${isCached ? "已离线缓存（点击移除）" : "一键离线缓存"}" aria-label="离线缓存">${isCached ? "✓" : "↓"}</button>`;
  }

  return `
    <div class="track-row ${isCurrent ? "is-current" : ""}" data-track-id="${escapeHtml(track.id)}">
      <div class="track-thumb-wrap">
        <img class="track-thumb" src="${escapeHtml(track.artworkUrl || DEFAULT_ARTWORK_URL)}" alt="" loading="lazy" onerror="this.src='${DEFAULT_ARTWORK_URL}'">
        ${isCurrent ? `<div class="eq-bars-overlay ${isPlaying ? "" : "is-paused"}"><span></span><span></span><span></span></div>` : ""}
      </div>
      <div class="track-row-info">
        <div class="track-row-title">${escapeHtml(track.title)}</div>
        <div class="track-row-meta">
          ${priorityTag}${srcTag}
          <span class="track-row-meta-text">${escapeHtml(metaText)}</span>
        </div>
      </div>
      <div class="track-row-actions">
        ${cacheBtnHtml}
        <button type="button" class="row-icon-btn" data-row-more="${escapeHtml(track.id)}" title="更多操作" aria-label="更多操作">⋯</button>
      </div>
    </div>
  `;
}

function bindTrackListInteractions(container, tracks, { playlistContextId = null } = {}) {
  if (!container) return;
  const byId = new Map(tracks.map((t) => [t.id, t]));
  container.querySelectorAll(".track-row").forEach((row) => {
    const id = row.dataset.trackId;
    const track = byId.get(id);
    if (!track) return;

    row.addEventListener("click", (e) => {
      if (e.target.closest("[data-row-cache]") || e.target.closest("[data-row-more]")) return;
      const idx = tracks.findIndex((t) => t.id === id);
      engine.playQueue(tracks, Math.max(0, idx));
    });

    row.querySelector("[data-row-cache]")?.addEventListener("click", async (e) => {
      e.stopPropagation();
      await handleToggleCache(track);
    });

    row.querySelector("[data-row-more]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      openTrackActions(track, playlistContextId);
    });
  });
}

// === Shared Track Actions ===
async function handleToggleCache(track) {
  const isCached = appState.cachedIds.has(track.id) || Boolean(track.cachedKey);
  if (isCached) {
    const res = await removeOfflineCache(track.id);
    engine.clearCachedFlagInQueue([track.id]);
    showToast(`已清除「${track.title}」离线缓存（释放 ${formatStorageSize(res.freedBytes)}）`);
    await refreshLibraryData();
  } else {
    showToast(`开始缓存「${track.title}」到本地 IndexedDB…`);
    try {
      const updated = await cacheTrackOffline(track);
      if (updated) {
        engine.syncTrackUpdate(updated);
        showToast(`离线缓存完成：${updated.title}（${formatStorageSize(updated.cachedBytes)}）`);
        await refreshLibraryData();
      }
    } catch (err) {
      showToast(`离线缓存失败：${err.message}`);
    }
  }
}

async function handleToggleFavorite(track) {
  const updated = await toggleTrackFavorite(track);
  engine.syncTrackUpdate(updated);
  showToast(updated.isFavorite ? `已加入喜爱歌曲：${updated.title}` : `已取消喜爱：${updated.title}`);
  await refreshLibraryData();
}

function openTrackActions(track, playlistContextId = null) {
  openTrackOptionsSheet({
    track,
    isFavorite: appState.favoriteIds.has(track.id) || track.isFavorite,
    isCached: appState.cachedIds.has(track.id) || Boolean(track.cachedKey),
    playlistContextId,
    onPlayNext: (t) => {
      engine.playNext(t);
      showToast(`将在下一首播放：${t.title}`);
    },
    onAddToQueue: (t) => {
      engine.addToQueue(t);
      showToast(`已加入待播列表：${t.title}`);
    },
    onAddToPlaylist: (t) => openAddTrackToPlaylist(t),
    onToggleFavorite: (t) => handleToggleFavorite(t),
    onToggleCache: (t) => handleToggleCache(t),
    onRemoveFromPlaylist: async (plId, trackId) => {
      await removeTrackFromPlaylist(plId, trackId);
      showToast("已从当前歌单移除");
      await refreshLibraryData();
    },
    onDeleteFromLibrary: (t) => {
      openConfirmDialog({
        title: "从资料库删除",
        message: `确定要将「${t.title}」从资料库及本地缓存中移除吗？`,
        confirmLabel: "删除",
        onConfirm: async () => {
          await deleteTrackFromLibrary(t.id);
          showToast(`已删除：${t.title}`);
          await refreshLibraryData();
        }
      });
    }
  });
}

function openAddTrackToPlaylist(track) {
  openPlaylistPickerSheet({
    track,
    onSelectPlaylist: async (plId, t) => {
      const res = await addTrackToPlaylist(plId, t);
      showToast(res.added ? `已添加到歌单` : "该曲目已在歌单中");
      await refreshLibraryData();
    },
    onCreateNewForTrack: (t) => {
      openPlaylistEditorDialog({
        onSaved: async (pl) => {
          await addTrackToPlaylist(pl.id, t);
          showToast(`已创建歌单「${pl.name}」并添加曲目`);
          await refreshLibraryData();
        }
      });
    }
  });
}

function openSettingsEntry() {
  openSourceSettingsSheet({
    healthState: appState.healthState,
    onRunHealthCheck: (manual) => triggerHealthCheck(manual),
    onSelectSourceAndSwitch: (sourceId) => {
      switchTab("DISCOVER");
      selectDiscoverSource(sourceId, true);
    },
    onConfigChanged: () => {
      renderActiveScreen();
    },
    onOpenServerConfig: () => {
      openServerConfigSheet({
        onChanged: () => {
          if (appState.discoverSourceId === "subsonic") loadDiscoverFeed();
          triggerHealthCheck(false);
        },
        onToast: showToast
      });
    },
    onOpenProxyLogin: (platId, draftUrl = "") => {
      openProxyLoginSheet({
        initialPlatformId: platId,
        draftUrl,
        onChanged: () => renderActiveScreen(),
        onToast: showToast
      });
    },
    onToast: showToast
  });
}

// === Screen 1: LibraryScreen ===
function renderLibraryRoot() {
  const { player } = engine.getSnapshot();
  const curId = player.currentTrack?.id || null;
  const localTracks = appState.allTracks.filter((t) => t.sourceType === "local");
  const favTracks = appState.allTracks.filter((t) => t.isFavorite);
  const recentTracks = appState.allTracks
    .filter((t) => t.lastPlayedAt > 0)
    .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
    .slice(0, 60);
  const libraryTracks = appState.allTracks
    .filter((t) => t.inLibrary || t.sourceType === "local")
    .sort((a, b) => b.addedAt - a.addedAt);
  const stats = appState.cacheStats;
  const cacheRight =
    stats && stats.cachedTrackCount > 0
      ? `${stats.cachedTrackCount} 首 · ${formatStorageSize(stats.totalCacheBytes)}`
      : "空间管理";

  screenHost.innerHTML = `
    <div class="screen-header">
      <h1 class="screen-title">资料库</h1>
      <div class="header-actions">
        <button type="button" class="icon-circle-btn" id="libSettingsBtn" title="音源与播放设置" aria-label="音源与播放设置">⚙</button>
        <button type="button" class="pill-btn pill-btn-primary" id="libImportBtn">+ 导入</button>
      </div>
    </div>

    ${
      appState.isImporting
        ? `<div class="sheet-card">
            <div style="font-size:var(--text-sm);font-weight:600;">${escapeHtml(appState.importText || "正在解析音频标签与专辑封面…")}</div>
            <div class="linear-progress"><div class="linear-progress-bar" style="width:65%;"></div></div>
          </div>`
        : ""
    }

    <div class="category-group">
      <button type="button" class="category-row" data-lib-route="LOCAL">
        <span class="category-left"><span class="category-icon">♫</span>本地音乐</span>
        <span class="category-right"><span>${localTracks.length}</span><span>›</span></span>
      </button>
      <button type="button" class="category-row" data-lib-route="OFFLINE_CACHE">
        <span class="category-left"><span class="category-icon" style="color:var(--emerald)">↓</span>离线缓存</span>
        <span class="category-right"><span>${escapeHtml(cacheRight)}</span><span>›</span></span>
      </button>
      <button type="button" class="category-row" data-lib-route="FAVORITES">
        <span class="category-left"><span class="category-icon">♥</span>喜爱歌曲</span>
        <span class="category-right"><span>${favTracks.length}</span><span>›</span></span>
      </button>
      <button type="button" class="category-row" data-lib-route="RECENT">
        <span class="category-left"><span class="category-icon">◷</span>最近播放</span>
        <span class="category-right"><span>${recentTracks.length}</span><span>›</span></span>
      </button>
    </div>

    <section>
      <div class="sub-section-head">
        <h2>我的歌单</h2>
        <button type="button" class="pill-btn" id="libNewPlaylistChip">+ 新建</button>
      </div>
      <div class="card-carousel">
        ${appState.playlists
          .map(
            (pl) => `
          <button type="button" class="square-card" data-open-pl="${pl.id}">
            <img class="square-card-img" src="${escapeHtml(pl.coverUri || pl.fallbackArtwork || DEFAULT_ARTWORK_URL)}" alt="" onerror="this.src='${DEFAULT_ARTWORK_URL}'">
            <span class="square-card-title">${escapeHtml(pl.name)}</span>
            <span class="square-card-sub">${pl.trackCount} 首曲目</span>
          </button>`
          )
          .join("")}
        <button type="button" class="square-card" id="libAddPlaylistCard">
          <span class="square-card-add">+</span>
          <span class="square-card-title">新建歌单</span>
          <span class="square-card-sub">自定义封面与顺序</span>
        </button>
      </div>
    </section>

    <section>
      <div class="sub-section-head">
        <h2>最近添加</h2>
      </div>
      ${
        libraryTracks.length
          ? `<div class="track-list" id="libRecentList">
              ${libraryTracks
                .slice(0, 25)
                .map((t) => renderTrackRowHtml(t, { showSourceBadge: t.sourceType !== "local", currentTrackId: curId, isPlaying: player.isPlaying }))
                .join("")}
            </div>`
          : `<div class="empty-card">
              <h3>开始构建你的极简曲库</h3>
              <p>拖入本地 MP3 / FLAC / WAV 与同名 .lrc 歌词，或前往发现音源即刻在线收听与离线缓存。</p>
              <div class="empty-card-actions">
                <button type="button" class="btn-solid" id="emptyImportBtn">导入本地音频</button>
                <button type="button" class="btn-tonal" id="emptyDiscoverBtn">发现音源</button>
                <button type="button" class="btn-tonal" id="emptyDemoBtn">载入无损演示曲</button>
              </div>
            </div>`
      }
    </section>
  `;

  screenHost.querySelector("#libSettingsBtn").addEventListener("click", openSettingsEntry);
  screenHost.querySelector("#libImportBtn").addEventListener("click", () => {
    openImportManageSheet({
      cacheStats: appState.cacheStats,
      onImportFiles: () => audioFilesInput.click(),
      onImportFolder: () => audioFolderInput.click(),
      onSeedDemos: handleSeedDemos,
      onNewPlaylist: () => openPlaylistEditorDialog({ onSaved: () => refreshLibraryData() }),
      onOpenCacheManager: () => {
        appState.libraryRoute = { type: "OFFLINE_CACHE" };
        renderActiveScreen();
      }
    });
  });

  screenHost.querySelectorAll("[data-lib-route]").forEach((btn) => {
    btn.addEventListener("click", () => {
      appState.libraryRoute = { type: btn.dataset.libRoute };
      appState.cacheBatchMode = false;
      appState.cacheSelectedIds.clear();
      renderActiveScreen();
    });
  });

  const createPl = () =>
    openPlaylistEditorDialog({
      onSaved: async (pl) => {
        showToast(`已创建歌单「${pl.name}」`);
        await refreshLibraryData();
      }
    });
  screenHost.querySelector("#libNewPlaylistChip").addEventListener("click", createPl);
  screenHost.querySelector("#libAddPlaylistCard").addEventListener("click", createPl);

  screenHost.querySelectorAll("[data-open-pl]").forEach((btn) => {
    btn.addEventListener("click", () => {
      appState.libraryRoute = { type: "PLAYLIST", playlistId: Number(btn.dataset.openPl) };
      renderActiveScreen();
    });
  });

  if (libraryTracks.length) {
    bindTrackListInteractions(screenHost.querySelector("#libRecentList"), libraryTracks.slice(0, 25));
  } else {
    screenHost.querySelector("#emptyImportBtn").addEventListener("click", () => audioFilesInput.click());
    screenHost.querySelector("#emptyDiscoverBtn").addEventListener("click", () => switchTab("DISCOVER"));
    screenHost.querySelector("#emptyDemoBtn").addEventListener("click", handleSeedDemos);
  }
}

// === Screen 2: CollectionDetailScreen ===
async function renderCollectionDetail() {
  const { player } = engine.getSnapshot();
  const curId = player.currentTrack?.id || null;
  const route = appState.libraryRoute;

  let title = "";
  let subtitle = "";
  let cover = DEFAULT_ARTWORK_URL;
  let tracks = [];
  let playlistObj = null;

  if (route.type === "LOCAL") {
    title = "本地音乐";
    subtitle = "已导入浏览器 IndexedDB 曲库";
    tracks = appState.allTracks.filter((t) => t.sourceType === "local").sort((a, b) => b.addedAt - a.addedAt);
    cover = tracks[0]?.artworkUrl || DEFAULT_ARTWORK_URL;
  } else if (route.type === "FAVORITES") {
    title = "喜爱歌曲";
    subtitle = "你收藏的心动曲目";
    tracks = appState.allTracks.filter((t) => t.isFavorite).sort((a, b) => b.addedAt - a.addedAt);
    cover = tracks[0]?.artworkUrl || DEFAULT_ARTWORK_URL;
  } else if (route.type === "RECENT") {
    title = "最近播放";
    subtitle = "最近 60 首收听足迹";
    tracks = appState.allTracks
      .filter((t) => t.lastPlayedAt > 0)
      .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
      .slice(0, 60);
    cover = tracks[0]?.artworkUrl || DEFAULT_ARTWORK_URL;
  } else if (route.type === "PLAYLIST") {
    playlistObj = appState.playlists.find((p) => p.id === route.playlistId);
    if (!playlistObj) {
      appState.libraryRoute = { type: "ROOT" };
      renderLibraryRoot();
      return;
    }
    title = playlistObj.name;
    subtitle = playlistObj.description || "自建歌单";
    tracks = await getPlaylistTracks(playlistObj.id);
    cover = playlistObj.coverUri || tracks[0]?.artworkUrl || DEFAULT_ARTWORK_URL;
  }

  screenHost.innerHTML = `
    <div class="screen-header">
      <div class="screen-header-left">
        <button type="button" class="icon-circle-btn" id="colBackBtn" aria-label="返回资料库">←</button>
        <span style="font-weight:700;">${escapeHtml(title)}</span>
      </div>
      <div class="header-actions">
        ${route.type === "LOCAL" ? `<button type="button" class="pill-btn pill-btn-primary" id="colImportBtn">+ 导入音频</button>` : ""}
        ${
          playlistObj
            ? `<button type="button" class="pill-btn" id="colEditPlBtn">编辑</button>
               <button type="button" class="pill-btn pill-btn-danger" id="colDelPlBtn">删除</button>`
            : ""
        }
      </div>
    </div>

    <div class="collection-hero">
      <img class="collection-cover" src="${escapeHtml(cover)}" alt="" onerror="this.src='${DEFAULT_ARTWORK_URL}'">
      <h1>${escapeHtml(title)}</h1>
      <p class="collection-sub">${escapeHtml(subtitle)} · ${tracks.length} 首曲目</p>
      <div class="collection-cta-row">
        <button type="button" class="btn-solid" id="colPlayAllBtn" ${tracks.length ? "" : "disabled"}>▶ 播放</button>
        <button type="button" class="btn-tonal" id="colShuffleBtn" ${tracks.length ? "" : "disabled"}>⇄ 随机播放</button>
      </div>
    </div>

    ${
      tracks.length
        ? `<div class="track-list" id="colTrackList">
            ${tracks
              .map((t) => renderTrackRowHtml(t, { showSourceBadge: t.sourceType !== "local", currentTrackId: curId, isPlaying: player.isPlaying }))
              .join("")}
          </div>`
        : `<div class="empty-card"><p>这里还没有曲目，可以从本地导入或从发现页添加喜欢的歌曲。</p></div>`
    }
  `;

  screenHost.querySelector("#colBackBtn").addEventListener("click", () => {
    appState.libraryRoute = { type: "ROOT" };
    renderActiveScreen();
  });
  screenHost.querySelector("#colImportBtn")?.addEventListener("click", () => audioFilesInput.click());
  screenHost.querySelector("#colEditPlBtn")?.addEventListener("click", () => {
    openPlaylistEditorDialog({
      playlist: playlistObj,
      onSaved: async () => {
        showToast("歌单已更新");
        await refreshLibraryData();
      }
    });
  });
  screenHost.querySelector("#colDelPlBtn")?.addEventListener("click", () => {
    openConfirmDialog({
      title: "删除歌单",
      message: `确定要删除歌单「${playlistObj.name}」吗？歌单内的本地音频文件不会被删除。`,
      confirmLabel: "删除歌单",
      onConfirm: async () => {
        await deletePlaylist(playlistObj.id);
        appState.libraryRoute = { type: "ROOT" };
        showToast(`已删除歌单「${playlistObj.name}」`);
        await refreshLibraryData();
      }
    });
  });

  screenHost.querySelector("#colPlayAllBtn").addEventListener("click", () => {
    if (tracks.length) engine.playQueue(tracks, 0);
  });
  screenHost.querySelector("#colShuffleBtn").addEventListener("click", () => {
    if (tracks.length) {
      const shuffled = [...tracks].sort(() => Math.random() - 0.5);
      engine.playQueue(shuffled, 0);
    }
  });
  if (tracks.length) {
    bindTrackListInteractions(screenHost.querySelector("#colTrackList"), tracks, {
      playlistContextId: playlistObj ? playlistObj.id : null
    });
  }
}

// === Screen 3: OfflineCacheManagerScreen ===
async function renderOfflineCacheManager() {
  const stats = await computeCacheStorageStats();
  appState.cacheStats = stats;
  const { player } = engine.getSnapshot();
  const curId = player.currentTrack?.id || null;

  const sortedTracks = [...stats.cachedTracks].sort((a, b) => {
    if (appState.cacheSortMode === "RECENT") return (b.addedAt || 0) - (a.addedAt || 0);
    return (stats.trackSizeMap[b.id] || 0) - (stats.trackSizeMap[a.id] || 0);
  });

  const totalBarDenom = Math.max(1, stats.totalCacheBytes);
  const segHtml = [
    ...stats.sourceBreakdown.map((item, idx) => {
      const pct = Math.max(2, (item.bytes / totalBarDenom) * 100);
      return `<div class="alloc-seg" style="width:${pct}%;background:${SEGMENT_PALETTE[idx % SEGMENT_PALETTE.length]};"></div>`;
    }),
    ...(stats.orphanBytes > 0
      ? [`<div class="alloc-seg" style="width:${Math.max(2, (stats.orphanBytes / totalBarDenom) * 100)}%;background:#8e8e93;"></div>`]
      : [])
  ].join("");

  const formatChips = Object.entries(stats.formatBreakdown)
    .sort((a, b) => b[1] - a[1])
    .map(([fmt, bytes]) => `<span class="status-tag">${escapeHtml(fmt)} · ${formatStorageSize(bytes)}</span>`)
    .join("");

  const selectedBytes = Array.from(appState.cacheSelectedIds).reduce((sum, id) => sum + (stats.trackSizeMap[id] || 0), 0);

  screenHost.innerHTML = `
    <div class="screen-header">
      <div class="screen-header-left">
        <button type="button" class="icon-circle-btn" id="cacheBackBtn" aria-label="返回">←</button>
        <h1 class="screen-title" style="font-size:1.35rem;">离线缓存管理</h1>
      </div>
      <div class="header-actions">
        ${
          sortedTracks.length
            ? appState.cacheBatchMode
              ? `<button type="button" class="pill-btn" id="cacheToggleAllBtn">${
                  appState.cacheSelectedIds.size === sortedTracks.length ? "取消全选" : "全选"
                }</button>
                 <button type="button" class="pill-btn pill-btn-primary" id="cacheBatchDoneBtn">完成</button>`
              : `<button type="button" class="pill-btn" id="cacheBatchStartBtn">批量清理</button>`
            : ""
        }
      </div>
    </div>

    <div class="dashboard-card">
      <div class="dashboard-top">
        <div>
          <div class="dashboard-total">${formatStorageSize(stats.totalCacheBytes)}</div>
          <div style="font-size:var(--text-sm);color:var(--text-muted);">浏览器可用配额 ${formatStorageSize(stats.deviceFreeBytes)}</div>
        </div>
        <span class="status-tag status-tag-emerald">${stats.cachedTrackCount} 首已就绪</span>
      </div>

      ${stats.totalCacheBytes > 0 ? `<div class="alloc-bar">${segHtml}</div>` : ""}

      ${
        stats.sourceBreakdown.length
          ? `<div class="legend-row">
              ${stats.sourceBreakdown
                .map(
                  (item, idx) => `<span class="legend-item">
                    <span class="legend-dot" style="background:${SEGMENT_PALETTE[idx % SEGMENT_PALETTE.length]};"></span>
                    ${escapeHtml(getSourceById(item.sourceId).shortName)} · ${item.count}首 (${formatStorageSize(item.bytes)})
                  </span>`
                )
                .join("")}
            </div>`
          : ""
      }

      ${formatChips ? `<div style="display:flex;flex-wrap:wrap;gap:6px;">${formatChips}</div>` : ""}

      ${
        stats.orphanFileCount > 0
          ? `<div class="orphan-banner">
              <span>发现 ${stats.orphanFileCount} 个未关联碎片 (${formatStorageSize(stats.orphanBytes)})</span>
              <button type="button" class="pill-btn" id="cleanOrphansBtn">清理碎片</button>
            </div>`
          : ""
      }

      ${
        sortedTracks.length || stats.orphanFileCount > 0
          ? `<div class="dashboard-actions">
              <button type="button" class="btn-solid" id="cachePlayAllBtn" ${sortedTracks.length ? "" : "disabled"}>▶ 播放</button>
              <button type="button" class="btn-tonal" id="cacheShuffleBtn" ${sortedTracks.length ? "" : "disabled"}>⇄ 随机</button>
              <button type="button" class="btn-danger-outline" id="cacheClearAllBtn">清空全部</button>
            </div>`
          : ""
      }
    </div>

    ${
      sortedTracks.length
        ? `<section>
            <div class="sub-section-head">
              <h2>已缓存曲目 (${sortedTracks.length})</h2>
              <div style="display:flex;gap:6px;">
                <button type="button" class="filter-chip ${appState.cacheSortMode === "SIZE_DESC" ? "is-active" : ""}" data-cache-sort="SIZE_DESC">按占用大小</button>
                <button type="button" class="filter-chip ${appState.cacheSortMode === "RECENT" ? "is-active" : ""}" data-cache-sort="RECENT">按缓存时间</button>
              </div>
            </div>
            <div class="track-list" id="cachedTrackList">
              ${sortedTracks
                .map((t) => {
                  const sel = appState.cacheSelectedIds.has(t.id);
                  const sz = formatStorageSize(stats.trackSizeMap[t.id] || 0);
                  const src = getSourceById(t.sourceType);
                  const isCur = t.id === curId;
                  return `
                    <div class="track-row ${isCur ? "is-current" : ""}" data-cached-id="${escapeHtml(t.id)}">
                      <div class="track-thumb-wrap">
                        <img class="track-thumb" src="${escapeHtml(t.artworkUrl || DEFAULT_ARTWORK_URL)}" alt="" onerror="this.src='${DEFAULT_ARTWORK_URL}'">
                      </div>
                      <div class="track-row-info">
                        <div class="track-row-title">${appState.cacheBatchMode ? (sel ? "☑ " : "☐ ") : ""}${escapeHtml(t.title)}</div>
                        <div class="track-row-meta">
                          <span class="status-tag">${escapeHtml(src.shortName)} · ${escapeHtml(t.audioFormat)}</span>
                          <span class="track-row-meta-text">${escapeHtml(t.artist)}</span>
                        </div>
                      </div>
                      <div class="track-row-actions">
                        <span class="status-tag">${sz}</span>
                        ${
                          appState.cacheBatchMode
                            ? ""
                            : `<button type="button" class="row-icon-btn is-danger" data-del-one-cache="${escapeHtml(t.id)}" title="删除缓存">✕</button>`
                        }
                      </div>
                    </div>`;
                })
                .join("")}
            </div>
          </section>`
        : `<div class="empty-card">
            <h3>暂无离线缓存文件</h3>
            <p>在发现音源或播放器点击缓存图标，即可把在线音频保存到本地 IndexedDB 实现断网离线播放。</p>
            <button type="button" class="btn-solid" id="cacheGoDiscoverBtn">前往发现音源</button>
          </div>`
    }

    ${
      appState.cacheBatchMode && appState.cacheSelectedIds.size > 0
        ? `<div class="floating-batch-bar">
            <div>
              <strong>已选 ${appState.cacheSelectedIds.size} 首曲目</strong>
              <div style="font-size:var(--text-sm);color:var(--text-muted);">可释放 ${formatStorageSize(selectedBytes)} 空间</div>
            </div>
            <button type="button" class="btn-solid" id="cacheBatchConfirmBtn" style="background:var(--danger);">清除 (${appState.cacheSelectedIds.size})</button>
          </div>`
        : ""
    }
  `;

  screenHost.querySelector("#cacheBackBtn").addEventListener("click", () => {
    if (appState.cacheBatchMode) {
      appState.cacheBatchMode = false;
      appState.cacheSelectedIds.clear();
      renderActiveScreen();
      return;
    }
    appState.libraryRoute = { type: "ROOT" };
    renderActiveScreen();
  });

  screenHost.querySelector("#cacheBatchStartBtn")?.addEventListener("click", () => {
    appState.cacheBatchMode = true;
    appState.cacheSelectedIds.clear();
    renderActiveScreen();
  });
  screenHost.querySelector("#cacheBatchDoneBtn")?.addEventListener("click", () => {
    appState.cacheBatchMode = false;
    appState.cacheSelectedIds.clear();
    renderActiveScreen();
  });
  screenHost.querySelector("#cacheToggleAllBtn")?.addEventListener("click", () => {
    if (appState.cacheSelectedIds.size === sortedTracks.length) appState.cacheSelectedIds.clear();
    else sortedTracks.forEach((t) => appState.cacheSelectedIds.add(t.id));
    renderActiveScreen();
  });

  screenHost.querySelector("#cleanOrphansBtn")?.addEventListener("click", async () => {
    const r = await cleanOrphanCacheFiles();
    showToast(`已清理 ${r.clearedCount} 个碎片文件，释放 ${formatStorageSize(r.freedBytes)}`);
    await refreshLibraryData();
  });

  screenHost.querySelector("#cachePlayAllBtn")?.addEventListener("click", () => engine.playQueue(sortedTracks, 0));
  screenHost.querySelector("#cacheShuffleBtn")?.addEventListener("click", () => {
    engine.playQueue([...sortedTracks].sort(() => Math.random() - 0.5), 0);
  });
  screenHost.querySelector("#cacheClearAllBtn")?.addEventListener("click", () => {
    openConfirmDialog({
      title: "清空全部离线缓存",
      message: `将删除全部 ${stats.cachedTrackCount} 首已缓存音频文件（释放 ${formatStorageSize(stats.totalCacheBytes)}），本地导入曲目不受影响。`,
      confirmLabel: "清空全部",
      onConfirm: async () => {
        const ids = sortedTracks.map((t) => t.id);
        const r = await clearAllOfflineCaches();
        engine.clearCachedFlagInQueue(ids);
        appState.cacheBatchMode = false;
        appState.cacheSelectedIds.clear();
        showToast(`已清空 ${r.clearedCount} 首缓存，释放 ${formatStorageSize(r.freedBytes)}`);
        await refreshLibraryData();
      }
    });
  });

  screenHost.querySelectorAll("[data-cache-sort]").forEach((btn) => {
    btn.addEventListener("click", () => {
      appState.cacheSortMode = btn.dataset.cacheSort;
      renderActiveScreen();
    });
  });

  screenHost.querySelectorAll("[data-cached-id]").forEach((row) => {
    const id = row.dataset.cachedId;
    row.addEventListener("click", (e) => {
      if (e.target.closest("[data-del-one-cache]")) return;
      if (appState.cacheBatchMode) {
        if (appState.cacheSelectedIds.has(id)) appState.cacheSelectedIds.delete(id);
        else appState.cacheSelectedIds.add(id);
        renderActiveScreen();
      } else {
        const idx = sortedTracks.findIndex((t) => t.id === id);
        engine.playQueue(sortedTracks, Math.max(0, idx));
      }
    });
    row.querySelector("[data-del-one-cache]")?.addEventListener("click", async (e) => {
      e.stopPropagation();
      const r = await removeOfflineCache(id);
      engine.clearCachedFlagInQueue([id]);
      showToast(`已清除缓存，释放 ${formatStorageSize(r.freedBytes)}`);
      await refreshLibraryData();
    });
  });

  screenHost.querySelector("#cacheBatchConfirmBtn")?.addEventListener("click", () => {
    const ids = Array.from(appState.cacheSelectedIds);
    openConfirmDialog({
      title: "批量清除缓存",
      message: `确定清除已选中的 ${ids.length} 首离线缓存文件（释放 ${formatStorageSize(selectedBytes)}）吗？`,
      confirmLabel: "确认清除",
      onConfirm: async () => {
        const r = await removeOfflineCaches(ids);
        engine.clearCachedFlagInQueue(ids);
        appState.cacheBatchMode = false;
        appState.cacheSelectedIds.clear();
        showToast(`已清除 ${r.clearedCount} 首缓存，释放 ${formatStorageSize(r.freedBytes)}`);
        await refreshLibraryData();
      }
    });
  });

  screenHost.querySelector("#cacheGoDiscoverBtn")?.addEventListener("click", () => switchTab("DISCOVER"));
}

// === Screen 4: DiscoverScreen ===
async function loadDiscoverFeed() {
  const sourceId = appState.discoverSourceId;
  const genres = getGenresForSource(sourceId);
  if (!appState.discoverGenre || !genres.includes(appState.discoverGenre)) {
    appState.discoverGenre = genres[0];
  }
  appState.discoverLoading = true;
  appState.discoverError = null;
  appState.discoverTracks = [];
  if (appState.activeTab === "DISCOVER") renderDiscoverScreen();

  try {
    const tracks = await fetchFeaturedTracks(sourceId, appState.discoverGenre);
    if (appState.discoverSourceId === sourceId) {
      appState.discoverTracks = tracks;
      appState.discoverError = null;
    }
  } catch (err) {
    if (appState.discoverSourceId === sourceId) {
      appState.discoverTracks = [];
      appState.discoverError = err.message || "加载音源失败";
    }
  } finally {
    if (appState.discoverSourceId === sourceId) {
      appState.discoverLoading = false;
      if (appState.activeTab === "DISCOVER") renderDiscoverScreen();
    }
  }
}

function selectDiscoverSource(sourceId, isManual = false) {
  if (isManual) appState.userManuallySelectedSource = true;
  appState.discoverSourceId = sourceId;
  const genres = getGenresForSource(sourceId);
  appState.discoverGenre = genres[0];
  const cfg = loadSourceConfig();
  cfg.activeSourceId = sourceId;
  saveSourceConfig(cfg);
  loadDiscoverFeed();
}

function renderDiscoverScreen() {
  const cfg = loadSourceConfig();
  const { player } = engine.getSnapshot();
  const curId = player.currentTrack?.id || null;
  const hs = appState.healthState;
  const orderedSources = (hs.sortedSources?.length ? hs.sortedSources : cfg.enabledSources).filter((id) =>
    cfg.enabledSources.includes(id)
  );
  if (!orderedSources.includes(appState.discoverSourceId) && orderedSources.length) {
    appState.discoverSourceId = orderedSources[0];
  }
  const activeSrc = getSourceById(appState.discoverSourceId);
  const genres = getGenresForSource(appState.discoverSourceId);
  const curHealth = hs.results?.[appState.discoverSourceId];
  const isFastest = hs.fastestId === appState.discoverSourceId;

  screenHost.innerHTML = `
    <div class="screen-header">
      <h1 class="screen-title">发现音源</h1>
      <div class="header-actions">
        <button type="button" class="icon-circle-btn is-emerald" id="discHealthBtn" title="检测全部音源延迟" aria-label="检测全部音源延迟">
          ${hs.isChecking ? `<span class="spinner"></span>` : "⚡"}
        </button>
        <button type="button" class="pill-btn" id="discSettingsBtn">⚙ 音源设置</button>
      </div>
    </div>

    ${
      hs.isChecking
        ? `<div class="health-banner"><span class="spinner"></span><span>${escapeHtml(hs.summaryText)}</span></div>`
        : ""
    }

    <div class="source-strip" id="discSourceStrip">
      ${orderedSources
        .map((id) => {
          const s = getSourceById(id);
          const r = hs.results?.[id];
          const dotClass = r?.status || "";
          const msText = r?.latencyMs != null ? `${r.latencyMs}ms` : "";
          return `<button type="button" class="source-pill ${id === appState.discoverSourceId ? "is-active" : ""}" data-disc-src="${id}">
            <span class="health-dot ${dotClass}"></span>
            <span>${escapeHtml(s.shortName)}</span>
            ${msText ? `<span class="source-pill-ms">${msText}</span>` : ""}
          </button>`;
        })
        .join("")}
    </div>

    <div class="discover-hero" id="discHero" style="background-image:url('${DISCOVER_HERO_URL}')">
      <div class="hero-top-row">
        <span class="hero-meta-text">当前音源 · ${escapeHtml(activeSrc.displayName)}</span>
        ${
          curHealth?.latencyMs != null
            ? `<span class="status-tag status-tag-emerald">${isFastest ? "最快默认 · " : ""}${curHealth.latencyMs}ms</span>`
            : ""
        }
      </div>
      <div class="hero-bottom-row">
        <div>
          <h2>${escapeHtml(activeSrc.displayName)}</h2>
          <p>${escapeHtml(activeSrc.description)}</p>
        </div>
        ${appState.discoverTracks.length ? `<button type="button" class="hero-play-circle" id="discHeroPlayBtn" aria-label="播放推荐">▶</button>` : ""}
      </div>
    </div>

    <div class="chip-strip">
      ${genres
        .map((g) => `<button type="button" class="filter-chip ${g === appState.discoverGenre ? "is-active" : ""}" data-disc-genre="${escapeHtml(g)}">${escapeHtml(g)}</button>`)
        .join("")}
    </div>

    ${
      appState.discoverLoading
        ? `<div class="empty-card"><span class="spinner"></span><p>正在从 ${escapeHtml(activeSrc.shortName)} 加载开源曲库…</p></div>`
        : appState.discoverError
        ? `<div class="empty-card">
            <p>${escapeHtml(appState.discoverError)}</p>
            <div class="empty-card-actions">
              ${
                appState.discoverSourceId === "subsonic"
                  ? `<button type="button" class="btn-solid" id="discConfigSubsonicBtn">配置 Navidrome / OpenSubsonic 服务器</button>`
                  : `<button type="button" class="btn-solid" id="discRetryBtn">重新加载</button>
                     ${isProxySource(appState.discoverSourceId) ? `<button type="button" class="btn-tonal" id="discSwitchProxyBtn">切换代理接口</button>` : ""}`
              }
            </div>
          </div>`
        : !appState.discoverTracks.length
        ? `<div class="empty-card"><p>该分类下暂无可播放曲目，试试切换其他流派或音源。</p></div>`
        : `<section>
            <div class="sub-section-head"><h2>精选推荐</h2></div>
            <div class="card-carousel" id="discFeaturedRow">
              ${appState.discoverTracks
                .slice(0, 6)
                .map(
                  (t, i) => `
                <button type="button" class="square-card" data-feat-idx="${i}">
                  <img class="square-card-img" src="${escapeHtml(t.artworkUrl || DEFAULT_ARTWORK_URL)}" alt="" loading="lazy" onerror="this.src='${DEFAULT_ARTWORK_URL}'">
                  <span class="square-card-title">${escapeHtml(t.title)}</span>
                  <span class="square-card-sub">${escapeHtml(t.artist)}</span>
                </button>`
                )
                .join("")}
            </div>
          </section>
          <section>
            <div class="sub-section-head"><h2>热门曲目</h2></div>
            <div class="track-list" id="discTrackList">
              ${appState.discoverTracks
                .map((t) => renderTrackRowHtml(t, { showSourceBadge: false, currentTrackId: curId, isPlaying: player.isPlaying }))
                .join("")}
            </div>
          </section>`
    }
  `;

  screenHost.querySelector("#discHealthBtn").addEventListener("click", () => triggerHealthCheck(true));
  screenHost.querySelector("#discSettingsBtn").addEventListener("click", openSettingsEntry);
  screenHost.querySelectorAll("[data-disc-src]").forEach((btn) => {
    btn.addEventListener("click", () => selectDiscoverSource(btn.dataset.discSrc, true));
  });
  screenHost.querySelectorAll("[data-disc-genre]").forEach((btn) => {
    btn.addEventListener("click", () => {
      appState.discoverGenre = btn.dataset.discGenre;
      loadDiscoverFeed();
    });
  });

  if (!appState.discoverLoading && !appState.discoverError && appState.discoverTracks.length) {
    const playAll = () => engine.playQueue(appState.discoverTracks, 0);
    screenHost.querySelector("#discHero")?.addEventListener("click", playAll);
    screenHost.querySelector("#discHeroPlayBtn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      playAll();
    });
    screenHost.querySelectorAll("[data-feat-idx]").forEach((card) => {
      card.addEventListener("click", () => engine.playQueue(appState.discoverTracks, Number(card.dataset.featIdx)));
    });
    bindTrackListInteractions(screenHost.querySelector("#discTrackList"), appState.discoverTracks);
  }

  screenHost.querySelector("#discRetryBtn")?.addEventListener("click", loadDiscoverFeed);
  screenHost.querySelector("#discSwitchProxyBtn")?.addEventListener("click", openSettingsEntry);
  screenHost.querySelector("#discConfigSubsonicBtn")?.addEventListener("click", () => {
    openServerConfigSheet({
      onChanged: () => loadDiscoverFeed(),
      onToast: showToast
    });
  });
}

// === Screen 5: SearchScreen ===
async function executeSearch() {
  const q = appState.searchQuery.trim();
  if (!q) {
    appState.searchHasSearched = false;
    appState.searchResults = [];
    appState.searchError = null;
    if (appState.activeTab === "SEARCH") renderSearchScreen();
    return;
  }
  const scopeObj = SearchScopes.find((s) => s.id === appState.searchScope) || SearchScopes[0];
  appState.searchLoading = true;
  appState.searchHasSearched = true;
  appState.searchError = null;
  if (appState.activeTab === "SEARCH") renderSearchScreen();

  try {
    const results = await searchAllSources(q, scopeObj.sourceId);
    if (appState.searchQuery.trim() === q) {
      appState.searchResults = results;
    }
  } catch (err) {
    appState.searchError = err.message || "检索失败";
    appState.searchResults = [];
  } finally {
    appState.searchLoading = false;
    if (appState.activeTab === "SEARCH") renderSearchScreen();
  }
}

function renderSearchScreen() {
  const { player } = engine.getSnapshot();
  const curId = player.currentTrack?.id || null;

  screenHost.innerHTML = `
    <div class="screen-header">
      <h1 class="screen-title">搜索</h1>
    </div>

    <form class="search-bar-form" id="searchForm">
      <span aria-hidden="true" style="color:var(--text-muted);">⌕</span>
      <input type="search" class="search-bar-input" id="searchInput" value="${escapeHtml(appState.searchQuery)}" placeholder="曲目、艺人、电台或本地文件">
      ${appState.searchQuery ? `<button type="button" class="row-icon-btn" id="searchClearBtn" aria-label="清空搜索">✕</button>` : ""}
    </form>

    <div class="chip-strip">
      ${SearchScopes.map(
        (sc) => `<button type="button" class="filter-chip ${sc.id === appState.searchScope ? "is-active" : ""}" data-search-scope="${sc.id}">${escapeHtml(sc.label)}</button>`
      ).join("")}
    </div>

    ${
      appState.searchLoading
        ? `<div class="empty-card"><span class="spinner"></span><p>正在跨源检索「${escapeHtml(appState.searchQuery)}」…</p></div>`
        : !appState.searchHasSearched
        ? `<section>
            <div class="sub-section-head"><h2>快速探索</h2></div>
            <div class="quick-tags-grid">
              ${QUICK_SEARCH_TAGS.map((tag) => `<button type="button" class="pill-btn" data-quick-tag="${escapeHtml(tag)}">${escapeHtml(tag)}</button>`).join("")}
            </div>
            <p style="margin-top:16px;font-size:var(--text-sm);color:var(--text-muted);">输入关键词跨音源搜索，或在上方切换数据源范围。</p>
          </section>`
        : appState.searchError
        ? `<div class="empty-card"><p>${escapeHtml(appState.searchError)}</p></div>`
        : !appState.searchResults.length
        ? `<div class="empty-card"><p>未找到相关曲目，试试切换其他开源音源。</p></div>`
        : `<section>
            <div class="sub-section-head"><h2>找到 ${appState.searchResults.length} 条结果</h2></div>
            <div class="track-list" id="searchResultList">
              ${appState.searchResults
                .map((t) => renderTrackRowHtml(t, { showSourceBadge: true, currentTrackId: curId, isPlaying: player.isPlaying }))
                .join("")}
            </div>
          </section>`
    }
  `;

  const input = screenHost.querySelector("#searchInput");
  screenHost.querySelector("#searchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    appState.searchQuery = input.value;
    executeSearch();
  });
  input.addEventListener("input", () => {
    appState.searchQuery = input.value;
    if (!input.value.trim()) {
      appState.searchHasSearched = false;
      appState.searchResults = [];
      appState.searchError = null;
      renderSearchScreen();
    }
  });
  screenHost.querySelector("#searchClearBtn")?.addEventListener("click", () => {
    appState.searchQuery = "";
    appState.searchHasSearched = false;
    appState.searchResults = [];
    renderSearchScreen();
  });
  screenHost.querySelectorAll("[data-search-scope]").forEach((btn) => {
    btn.addEventListener("click", () => {
      appState.searchScope = btn.dataset.searchScope;
      if (appState.searchQuery.trim()) executeSearch();
      else renderSearchScreen();
    });
  });
  screenHost.querySelectorAll("[data-quick-tag]").forEach((btn) => {
    btn.addEventListener("click", () => {
      appState.searchQuery = btn.dataset.quickTag;
      executeSearch();
    });
  });
  if (appState.searchResults.length) {
    bindTrackListInteractions(screenHost.querySelector("#searchResultList"), appState.searchResults);
  }
}

// === Router ===
function renderActiveScreen() {
  if (appState.activeTab === "LIBRARY") {
    if (appState.libraryRoute.type === "ROOT") renderLibraryRoot();
    else if (appState.libraryRoute.type === "OFFLINE_CACHE") renderOfflineCacheManager();
    else renderCollectionDetail();
  } else if (appState.activeTab === "DISCOVER") {
    renderDiscoverScreen();
  } else {
    renderSearchScreen();
  }
}

function switchTab(tab) {
  if (tab === "LIBRARY" && appState.activeTab === "LIBRARY") {
    appState.libraryRoute = { type: "ROOT" };
  }
  appState.activeTab = tab;
  document.querySelectorAll(".nav-item").forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  renderActiveScreen();
  if (tab === "DISCOVER" && !appState.discoverTracks.length && !appState.discoverLoading) {
    loadDiscoverFeed();
  }
}

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

// === NowPlaying & MiniPlayer Renderer ===
function setPlayerExpanded(expanded) {
  const { player } = engine.getSnapshot();
  if (expanded && !player.currentTrack) return;
  appState.isPlayerExpanded = expanded;
  nowPlayingOverlay.classList.toggle("is-open", expanded);
  nowPlayingOverlay.setAttribute("aria-hidden", String(!expanded));
  if (!expanded) {
    appState.queueBatchMode = false;
    appState.queueSelectedIds.clear();
  } else {
    renderNowPlaying(engine.getSnapshot());
  }
}

function setNowPlayingMode(mode) {
  appState.nowPlayingMode = mode;
  document.getElementById("npViewCover").classList.toggle("is-active", mode === "COVER");
  document.getElementById("npViewLyrics").classList.toggle("is-active", mode === "LYRICS");
  document.getElementById("npViewQueue").classList.toggle("is-active", mode === "QUEUE");
  npCompactTransport.hidden = mode === "COVER";
  dockLyricsBtn.classList.toggle("is-active", mode === "LYRICS");
  dockQueueBtn.classList.toggle("is-active", mode === "QUEUE");
  renderNowPlaying(engine.getSnapshot());
}

function drawBufferIndicator(player, track) {
  const ctx = bufferCanvas.getContext("2d");
  const { width, height } = bufferCanvas;
  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.fillRect(0, 0, width, height);

  const isLocal = track.sourceType === "local";
  const isCached = appState.cachedIds.has(track.id) || Boolean(track.cachedKey);
  const dlProg = appState.downloadProgress.get(track.id);

  ctx.fillStyle = "rgba(229, 231, 235, 0.78)";
  if (isLocal || isCached) {
    ctx.fillRect(0, 0, width, height);
  } else if (track.isLiveStream) {
    ctx.fillRect(0, 0, width * 0.65, height);
  } else if (player.bufferedSegments?.length) {
    player.bufferedSegments.forEach(([s, e]) => {
      ctx.fillRect(s * width, 0, Math.max(2, (e - s) * width), height);
    });
  } else if (player.bufferedFraction > 0) {
    ctx.fillRect(0, 0, player.bufferedFraction * width, height);
  }

  // White playhead reference tick
  if (!track.isLiveStream && player.durationMs > 0) {
    const px = Math.min(width - 3, Math.max(0, (player.positionMs / player.durationMs) * width));
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(px, 0, 3, height);
  }

  if (isLocal) {
    bufferLabel.textContent = "本地音频就绪";
    bufferPct.textContent = "100% 就绪";
  } else if (isCached) {
    bufferLabel.textContent = "离线缓存已就绪";
    bufferPct.textContent = "100% 就绪";
  } else if (dlProg != null) {
    bufferLabel.textContent = "正在离线下载";
    bufferPct.textContent = `${Math.round(dlProg * 100)}%`;
  } else if (track.isLiveStream) {
    bufferLabel.textContent = "实时音频直播流";
    bufferPct.textContent = "LIVE";
  } else {
    const pct = Math.round((player.bufferedFraction || 0) * 100);
    bufferLabel.textContent = player.isBuffering ? `正在缓冲音频流` : pct >= 99 ? "音频流缓冲完毕" : "音频流边播边缓";
    bufferPct.textContent = pct >= 99 ? "100% 就绪" : `${pct}%`;
  }
}

async function ensureLyricsLoaded(track, forceRefresh = false) {
  if (!track) return;
  if (!forceRefresh && appState.lyricsTrackId === track.id && appState.lyricsParsed) return;
  appState.lyricsTrackId = track.id;
  appState.lyricsLoading = true;
  appState.lyricsActiveIdx = -1;
  renderLyricsDom();

  const res = await fetchLyricsForTrack(track, forceRefresh);
  if (appState.lyricsTrackId !== track.id) return;
  appState.lyricsLoading = false;
  appState.lyricsParsed = res.parsed;
  if (res.raw && !track.isLiveStream) {
    track.lyricsText = res.raw;
    updateTrackFields(track.id, { lyricsText: res.raw }).catch(() => {});
  }
  renderLyricsDom();
}

function renderLyricsDom() {
  const parsed = appState.lyricsParsed;
  lyricsTransToggleBtn.classList.toggle("is-active", appState.showLyricsTranslation);

  if (appState.lyricsLoading) {
    lyricsFloatStrip.hidden = true;
    lyricsSourceLabel.textContent = "正在匹配同步歌词…";
    lyricsStage.innerHTML = `<div class="lyrics-empty-state"><span class="spinner"></span><p>正在从 LRCLIB 与代理节点匹配同步歌词…</p></div>`;
    return;
  }

  if (!parsed || parsed.isInstrumental) {
    lyricsFloatStrip.hidden = true;
    lyricsSourceLabel.textContent = parsed?.sourceLabel || "LRCLIB 开源歌词";
    lyricsStage.innerHTML = `<div class="lyrics-empty-state"><p style="font-size:1.35rem;font-weight:700;">♪ 纯音乐，请静心欣赏</p></div>`;
    return;
  }

  if (!parsed.lines.length) {
    lyricsFloatStrip.hidden = true;
    lyricsSourceLabel.textContent = parsed.sourceLabel || "LRCLIB 开源歌词";
    lyricsStage.innerHTML = `<div class="lyrics-empty-state"><p>暂无同步歌词，支持点击右下角「重新匹配」或「导入 LRC」歌词文件。</p></div>`;
    return;
  }

  lyricsFloatStrip.hidden = false;
  const suffix = parsed.hasTranslation ? " · 双语" : appState.showLyricsTranslation ? " · 暂无译文" : "";
  lyricsSourceLabel.textContent = `${parsed.sourceLabel || "LRCLIB 开源歌词"}${suffix}`;

  const firstTime = parsed.isSynced ? parsed.lines[0]?.timeMs || 0 : 0;
  const introHtml = firstTime > 1000 ? `<div class="intro-dots" id="lyricsIntroDots"><span></span><span></span><span></span></div>` : "";

  lyricsStage.innerHTML =
    introHtml +
    parsed.lines
      .map(
        (line, idx) => `
      <div class="lyric-row" data-lyric-idx="${idx}">
        <div class="lyric-main-text">${escapeHtml(line.text)}</div>
        ${appState.showLyricsTranslation && line.translation ? `<div class="lyric-trans-text">${escapeHtml(line.translation)}</div>` : ""}
        <div class="lyric-line-bar"><div class="lyric-line-bar-fill"></div></div>
      </div>`
      )
      .join("");

  lyricsStage.querySelectorAll(".lyric-row").forEach((row) => {
    const idx = Number(row.dataset.lyricIdx);
    const line = parsed.lines[idx];
    if (line && line.timeMs >= 0) {
      row.addEventListener("click", () => {
        appState.lyricsUserScrolling = false;
        lyricsStage.classList.remove("is-user-scrolling");
        lyricsResyncBtn.hidden = true;
        engine.seekTo(line.timeMs);
        if (!engine.state.isPlaying) engine.togglePlayPause();
      });
    }
  });
}

function updateLyricsProgress(positionMs) {
  const parsed = appState.lyricsParsed;
  if (!parsed || !parsed.isSynced || !parsed.lines.length) return;
  const idx = activeLineIndex(parsed, positionMs);

  const introEl = document.getElementById("lyricsIntroDots");
  if (introEl) introEl.style.display = idx < 0 && positionMs < parsed.lines[0].timeMs ? "flex" : "none";

  const rows = lyricsStage.querySelectorAll(".lyric-row");
  if (idx !== appState.lyricsActiveIdx) {
    appState.lyricsActiveIdx = idx;
    rows.forEach((row, i) => {
      row.classList.remove("is-active", "is-past", "is-near", "is-far");
      if (i === idx) row.classList.add("is-active");
      else if (i < idx) row.classList.add("is-past");
      else if (i - idx === 1) row.classList.add("is-near");
      else row.classList.add("is-far");
    });
    if (idx >= 0 && rows[idx] && !appState.lyricsUserScrolling && appState.nowPlayingMode === "LYRICS") {
      const targetTop = Math.max(0, rows[idx].offsetTop - lyricsStage.clientHeight * 0.28);
      lyricsStage.scrollTo({ top: targetTop, behavior: "smooth" });
    }
  }

  // Update active-line progress bar
  if (idx >= 0 && rows[idx]) {
    const start = parsed.lines[idx].timeMs;
    const end = idx + 1 < parsed.lines.length ? parsed.lines[idx + 1].timeMs : Math.max(start + 4000, engine.state.durationMs);
    const frac = Math.max(0, Math.min(1, (positionMs - start) / Math.max(600, end - start)));
    const fill = rows[idx].querySelector(".lyric-line-bar-fill");
    if (fill) fill.style.width = `${(frac * 100).toFixed(1)}%`;
  }
}

function renderQueueOverlay(player) {
  const queue = player.queue || [];
  const stats = appState.cacheStats;
  const cachedInQueue = queue.filter((t) => appState.cachedIds.has(t.id) || Boolean(t.cachedKey));
  const queueCachedBytes = cachedInQueue.reduce((sum, t) => sum + (stats?.trackSizeMap?.[t.id] || t.cachedBytes || 0), 0);

  queueOverlaySub.textContent = appState.queueBatchMode
    ? "点选下方已缓存曲目批量清理（不移出播放队列）"
    : `共 ${queue.length} 首 · 按住右侧手柄可拖拽排序`;
  queueTopActionBtn.textContent = appState.queueBatchMode ? "完成" : "清空";

  const totalCount = stats?.cachedTrackCount || 0;
  const totalSize = formatStorageSize(stats?.totalCacheBytes || 0);
  queueCacheStrip.innerHTML = `
    <div class="queue-cache-left" id="qOpenCacheDash">
      <div class="queue-cache-title">${
        cachedInQueue.length ? `队列已缓存 ${cachedInQueue.length} 首 · ${formatStorageSize(queueCachedBytes)}` : "本队列暂无离线缓存"
      }</div>
      <div class="queue-cache-sub">全部缓存 ${totalCount} 首 (${totalSize}) · 点击查看仪表板</div>
    </div>
    <button type="button" class="frost-pill" id="qCacheStripAction">${
      cachedInQueue.length
        ? appState.queueBatchMode
          ? appState.queueSelectedIds.size === cachedInQueue.length
            ? "全不选"
            : "全选"
          : "批量清缓存"
        : "空间管理"
    }</button>
  `;

  queueCacheStrip.querySelector("#qOpenCacheDash").addEventListener("click", () => {
    setPlayerExpanded(false);
    appState.activeTab = "LIBRARY";
    appState.libraryRoute = { type: "OFFLINE_CACHE" };
    switchTab("LIBRARY");
  });

  queueCacheStrip.querySelector("#qCacheStripAction").addEventListener("click", () => {
    if (!cachedInQueue.length) {
      setPlayerExpanded(false);
      appState.libraryRoute = { type: "OFFLINE_CACHE" };
      switchTab("LIBRARY");
      return;
    }
    if (!appState.queueBatchMode) {
      appState.queueBatchMode = true;
      appState.queueSelectedIds = new Set(cachedInQueue.map((t) => t.id));
    } else if (appState.queueSelectedIds.size === cachedInQueue.length) {
      appState.queueSelectedIds.clear();
    } else {
      appState.queueSelectedIds = new Set(cachedInQueue.map((t) => t.id));
    }
    renderQueueOverlay(engine.getSnapshot().player);
  });

  if (!queue.length) {
    queueOverlayList.innerHTML = `<li style="padding:36px;text-align:center;color:rgba(255,255,255,0.6);">待播列表为空</li>`;
    queueBatchBar.hidden = true;
    return;
  }

  let dragFrom = -1;
  queueOverlayList.innerHTML = queue
    .map((t, idx) => {
      const isCur = idx === player.currentIndex;
      const isCached = appState.cachedIds.has(t.id) || Boolean(t.cachedKey);
      const sz = formatStorageSize(stats?.trackSizeMap?.[t.id] || t.cachedBytes || 0);
      const sel = appState.queueSelectedIds.has(t.id);
      const dim = appState.queueBatchMode && !isCached;
      return `
        <li class="q-item ${isCur ? "is-current" : ""} ${dim ? "is-dim" : ""}" data-q-idx="${idx}" draggable="${!appState.queueBatchMode}">
          <span>${appState.queueBatchMode ? (isCached ? (sel ? "☑" : "☐") : "·") : isCur ? "▶" : idx + 1}</span>
          <img class="q-cover" src="${escapeHtml(t.artworkUrl || DEFAULT_ARTWORK_URL)}" alt="" onerror="this.src='${DEFAULT_ARTWORK_URL}'">
          <div class="q-info">
            <div class="q-title">${escapeHtml(t.title)}</div>
            <div class="q-sub">${escapeHtml(t.artist)}${isCached ? ` · 已缓存 ${sz}` : ""}</div>
          </div>
          <div class="q-actions">
            ${
              !appState.queueBatchMode
                ? `${isCached && t.sourceType !== "local" ? `<button type="button" class="np-icon-btn" data-q-uncache="${escapeHtml(t.id)}" title="清除此曲缓存" style="width:32px;height:32px;font-size:0.8rem;">☁✕</button>` : ""}
                   <button type="button" class="np-icon-btn" data-q-remove="${idx}" title="移除" style="width:32px;height:32px;">✕</button>
                   <span class="q-drag-handle" title="拖拽排序">⋮⋮</span>`
                : ""
            }
          </div>
        </li>`;
    })
    .join("");

  queueOverlayList.querySelectorAll(".q-item").forEach((li) => {
    const idx = Number(li.dataset.qIdx);
    const t = queue[idx];
    const isCached = appState.cachedIds.has(t.id) || Boolean(t.cachedKey);

    li.addEventListener("click", (e) => {
      if (e.target.closest("[data-q-remove]") || e.target.closest("[data-q-uncache]")) return;
      if (appState.queueBatchMode) {
        if (!isCached) return;
        if (appState.queueSelectedIds.has(t.id)) appState.queueSelectedIds.delete(t.id);
        else appState.queueSelectedIds.add(t.id);
        renderQueueOverlay(engine.getSnapshot().player);
      } else {
        engine.playAtQueueIndex(idx);
      }
    });

    li.querySelector("[data-q-remove]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      engine.removeQueueItem(idx);
    });

    li.querySelector("[data-q-uncache]")?.addEventListener("click", async (e) => {
      e.stopPropagation();
      const r = await removeOfflineCache(t.id);
      engine.clearCachedFlagInQueue([t.id]);
      showToast(`已清除缓存（释放 ${formatStorageSize(r.freedBytes)}）`);
      await refreshLibraryData();
    });

    li.addEventListener("dragstart", () => {
      dragFrom = idx;
      li.classList.add("is-dragging");
    });
    li.addEventListener("dragend", () => li.classList.remove("is-dragging"));
    li.addEventListener("dragover", (e) => e.preventDefault());
    li.addEventListener("drop", (e) => {
      e.preventDefault();
      if (dragFrom >= 0 && dragFrom !== idx) engine.moveQueueItem(dragFrom, idx);
    });
  });

  if (appState.queueBatchMode && appState.queueSelectedIds.size > 0) {
    const bytes = Array.from(appState.queueSelectedIds).reduce((s, id) => s + (stats?.trackSizeMap?.[id] || 0), 0);
    queueBatchBar.hidden = false;
    queueBatchBar.innerHTML = `
      <div>
        <strong style="font-size:var(--text-sm);">已选 ${appState.queueSelectedIds.size} 首缓存文件</strong>
        <div style="font-size:0.75rem;color:rgba(255,255,255,0.68);">预计释放 ${formatStorageSize(bytes)}（不移出队列）</div>
      </div>
      <button type="button" class="pill-btn pill-btn-danger" id="qConfirmBatchClear">清除缓存 (${appState.queueSelectedIds.size})</button>
    `;
    queueBatchBar.querySelector("#qConfirmBatchClear").addEventListener("click", async () => {
      const ids = Array.from(appState.queueSelectedIds);
      const r = await removeOfflineCaches(ids);
      engine.clearCachedFlagInQueue(ids);
      appState.queueBatchMode = false;
      appState.queueSelectedIds.clear();
      showToast(`已清除 ${r.clearedCount} 首缓存，释放 ${formatStorageSize(r.freedBytes)}`);
      await refreshLibraryData();
    });
  } else {
    queueBatchBar.hidden = true;
  }
}

function renderNowPlaying({ player, eq }) {
  const track = player.currentTrack;

  if (player.playbackError) {
    showToast(player.playbackError);
    engine.clearPlaybackError();
  }

  // MiniPlayerBar visibility & content
  miniPlayerAnchor.hidden = !track;
  if (!track) {
    if (appState.isPlayerExpanded) setPlayerExpanded(false);
    return;
  }

  const coverUrl = track.artworkUrl || DEFAULT_ARTWORK_URL;
  miniCover.src = coverUrl;
  miniTitle.textContent = track.title;
  miniArtist.textContent = track.isLiveStream ? `${track.artist} · 直播中` : track.artist;
  miniPlayBtn.classList.toggle("is-playing", player.isPlaying);
  miniPlayBtn.classList.toggle("is-buffering", player.isBuffering);
  miniProgressFill.style.width = track.isLiveStream
    ? "100%"
    : player.durationMs > 0
    ? `${Math.min(100, (player.positionMs / player.durationMs) * 100)}%`
    : "0%";

  // Ambient Palette Extraction on artwork change
  if (appState.lastArtworkForAmbient !== coverUrl) {
    appState.lastArtworkForAmbient = coverUrl;
    npBlurBg.style.backgroundImage = `url('${coverUrl}')`;
    extractAmbientPalette(coverUrl).then((pal) => {
      npAmbientGradient.style.setProperty("--np-primary", pal.primary);
      npAmbientGradient.style.setProperty("--np-secondary", pal.secondary);
      nowPlayingOverlay.style.setProperty("--np-glow-a", pal.lyricGlowA);
      nowPlayingOverlay.style.setProperty("--np-glow-b", pal.lyricGlowB);
    });
  }

  // Auto-load lyrics when track changes
  if (appState.lyricsTrackId !== track.id) {
    ensureLyricsLoaded(track, false);
  }

  if (!appState.isPlayerExpanded) return;

  // Top Center
  const src = getSourceById(track.sourceType);
  const isCached = appState.cachedIds.has(track.id) || Boolean(track.cachedKey);
  if (appState.nowPlayingMode === "COVER") {
    npTopCenter.innerHTML = `<span class="np-source-pill">${escapeHtml(src.shortName)} · ${isCached ? "离线已缓存" : escapeHtml(track.audioFormat)}</span>`;
  } else {
    npTopCenter.innerHTML = `
      <button type="button" class="np-mini-header" id="npMiniHeaderBack">
        <img src="${escapeHtml(coverUrl)}" alt="" onerror="this.src='${DEFAULT_ARTWORK_URL}'">
        <div class="np-mini-header-text">
          <div class="np-mini-header-title">${escapeHtml(track.title)}</div>
          <div class="np-mini-header-artist">${escapeHtml(track.artist)}</div>
        </div>
      </button>
    `;
    npTopCenter.querySelector("#npMiniHeaderBack").addEventListener("click", () => setNowPlayingMode("COVER"));
  }

  // Cover & Track Info
  npArtwork.src = coverUrl;
  npArtworkWrap.classList.toggle("is-playing", player.isPlaying);
  npTitle.textContent = track.title;
  npArtist.textContent = track.artist;
  const isFav = appState.favoriteIds.has(track.id) || track.isFavorite;
  npFavBtn.classList.toggle("is-fav", isFav);

  // Seek Slider & Times
  if (track.isLiveStream) {
    npSeekSlider.disabled = true;
    npSeekSlider.value = "1000";
    npPosTime.textContent = "LIVE";
    npDurTime.textContent = "实时音频流";
  } else {
    npSeekSlider.disabled = false;
    if (!appState.npSeeking) {
      npSeekSlider.max = String(Math.max(1000, player.durationMs || 1000));
      npSeekSlider.value = String(Math.min(player.durationMs || 1000, player.positionMs || 0));
    }
    npPosTime.textContent = formatDuration(player.positionMs);
    npDurTime.textContent = formatDuration(player.durationMs);
  }
  drawBufferIndicator(player, track);

  // Transport buttons
  [npPlayBtn, npCompactPlayBtn].forEach((b) => {
    b.classList.toggle("is-playing", player.isPlaying);
    b.classList.toggle("is-buffering", player.isBuffering);
  });
  npShuffleBtn.classList.toggle("is-active", player.shuffleEnabled);
  const repObj = RepeatModeOption[player.repeatMode] || RepeatModeOption[0];
  npRepeatBtn.title = repObj.label;
  npRepeatBtn.classList.toggle("is-active", player.repeatMode !== 0);
  npRepeatOneBadge.hidden = player.repeatMode !== 2;

  // Dock buttons
  const canCache = src.supportsOfflineCache && !track.isLiveStream;
  dockCacheBtn.hidden = !canCache;
  const dlProg = appState.downloadProgress.get(track.id);
  dockCacheBtn.classList.toggle("is-emerald", isCached);
  dockCacheLabel.textContent = dlProg != null ? `${Math.round(dlProg * 100)}%` : isCached ? "已缓存" : "缓存";

  dockEqBtn.classList.toggle("is-active", eq.enabled);
  const sleepActive = player.sleepAfterCurrentTrack || player.sleepTimerRemainingSec != null;
  dockSleepBtn.classList.toggle("is-active", sleepActive);
  dockSleepLabel.textContent = player.sleepAfterCurrentTrack
    ? "本曲末"
    : player.sleepTimerRemainingSec != null
    ? formatDuration(player.sleepTimerRemainingSec * 1000)
    : "定时";

  // Sync lyrics & queue views
  if (appState.nowPlayingMode === "LYRICS") updateLyricsProgress(player.positionMs);
  if (appState.nowPlayingMode === "QUEUE") renderQueueOverlay(player);
}

// === Wire Static Controls ===
miniPlayerCard.addEventListener("click", (e) => {
  if (e.target.closest("button")) return;
  setPlayerExpanded(true);
});
miniPlayBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  engine.togglePlayPause();
});
miniNextBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  engine.skipNext(false);
});

document.getElementById("npCollapseBtn").addEventListener("click", () => {
  if (appState.nowPlayingMode !== "COVER") setNowPlayingMode("COVER");
  else setPlayerExpanded(false);
});
document.getElementById("npHandleWrap").addEventListener("click", () => setPlayerExpanded(false));
document.getElementById("npAddPlaylistBtn").addEventListener("click", () => {
  const tr = engine.currentTrack();
  if (tr) openAddTrackToPlaylist(tr);
});

npFavBtn.addEventListener("click", () => {
  const tr = engine.currentTrack();
  if (tr) handleToggleFavorite(tr);
});

npSeekSlider.addEventListener("input", () => {
  appState.npSeeking = true;
  npPosTime.textContent = formatDuration(Number(npSeekSlider.value));
});
npSeekSlider.addEventListener("change", () => {
  engine.seekTo(Number(npSeekSlider.value));
  appState.npSeeking = false;
});

npPlayBtn.addEventListener("click", () => engine.togglePlayPause());
npPrevBtn.addEventListener("click", () => engine.skipPrevious());
npNextBtn.addEventListener("click", () => engine.skipNext(false));
npShuffleBtn.addEventListener("click", () => {
  engine.toggleShuffle();
  showToast(engine.state.shuffleEnabled ? "已开启随机播放" : "已关闭随机播放");
});
npRepeatBtn.addEventListener("click", () => {
  engine.cycleRepeatMode();
  showToast(`循环模式：${RepeatModeOption[engine.state.repeatMode].label}`);
});

npCompactPlayBtn.addEventListener("click", () => engine.togglePlayPause());
npCompactPrevBtn.addEventListener("click", () => engine.skipPrevious());
npCompactNextBtn.addEventListener("click", () => engine.skipNext(false));

dockLyricsBtn.addEventListener("click", () => setNowPlayingMode(appState.nowPlayingMode === "LYRICS" ? "COVER" : "LYRICS"));
dockQueueBtn.addEventListener("click", () => setNowPlayingMode(appState.nowPlayingMode === "QUEUE" ? "COVER" : "QUEUE"));
dockCacheBtn.addEventListener("click", () => {
  const tr = engine.currentTrack();
  if (tr) handleToggleCache(tr);
});
dockEqBtn.addEventListener("click", () => openEqualizerSheet({ engine }));
dockSleepBtn.addEventListener("click", () => openSleepTimerSheet({ engine, onToast: showToast }));

// Lyrics interactive controls
lyricsStage.addEventListener("wheel", () => {
  if (!appState.lyricsParsed?.isSynced) return;
  appState.lyricsUserScrolling = true;
  lyricsStage.classList.add("is-user-scrolling");
  lyricsResyncBtn.hidden = false;
  clearTimeout(appState.lyricsResumeTimer);
  appState.lyricsResumeTimer = setTimeout(() => {
    appState.lyricsUserScrolling = false;
    lyricsStage.classList.remove("is-user-scrolling");
    lyricsResyncBtn.hidden = true;
  }, 2800);
}, { passive: true });

lyricsResyncBtn.addEventListener("click", () => {
  appState.lyricsUserScrolling = false;
  lyricsStage.classList.remove("is-user-scrolling");
  lyricsResyncBtn.hidden = true;
  appState.lyricsActiveIdx = -1;
  updateLyricsProgress(engine.state.positionMs);
});

lyricsTransToggleBtn.addEventListener("click", () => {
  appState.showLyricsTranslation = !appState.showLyricsTranslation;
  savePreferences({ showLyricsTranslation: appState.showLyricsTranslation });
  renderLyricsDom();
});

document.getElementById("lyricsImportBtn").addEventListener("click", () => singleLrcInput.click());
document.getElementById("lyricsRefreshBtn").addEventListener("click", () => {
  const tr = engine.currentTrack();
  if (tr) {
    showToast("正在重新从 LRCLIB 与代理接口匹配歌词…");
    ensureLyricsLoaded(tr, true);
  }
});

singleLrcInput.addEventListener("change", async () => {
  const file = singleLrcInput.files?.[0];
  singleLrcInput.value = "";
  const tr = engine.currentTrack();
  if (!file || !tr) return;
  const text = await file.text();
  tr.lyricsText = text;
  await updateTrackFields(tr.id, { lyricsText: text });
  appState.lyricsParsed = parseLrc(text, `本地 LRC · ${file.name}`);
  appState.lyricsActiveIdx = -1;
  renderLyricsDom();
  showToast(`已导入本地歌词：${file.name}`);
});

queueTopActionBtn.addEventListener("click", () => {
  if (appState.queueBatchMode) {
    appState.queueBatchMode = false;
    appState.queueSelectedIds.clear();
    renderQueueOverlay(engine.getSnapshot().player);
  } else {
    engine.clearQueue();
    setPlayerExpanded(false);
    showToast("已清空待播列表");
  }
});

// === File & Folder Import + Demo Seed ===
async function handleFilesImported(files) {
  if (!files || !files.length) return;
  appState.isImporting = true;
  appState.importText = "正在解析音频标签与专辑封面…";
  renderActiveScreen();
  try {
    const res = await importLocalAudioFiles(files, (i, total, name) => {
      appState.importText = `正在导入 (${i}/${total})：${name}`;
      if (appState.activeTab === "LIBRARY") renderActiveScreen();
    });
    if (res.imported.length) {
      showToast(`成功导入 ${res.imported.length} 首本地音频`);
      await refreshLibraryData();
      engine.playQueue(res.imported, 0);
    } else if (res.lrcOnly.length && engine.currentTrack()) {
      const tr = engine.currentTrack();
      tr.lyricsText = res.lrcOnly[0].text;
      await updateTrackFields(tr.id, { lyricsText: tr.lyricsText });
      appState.lyricsParsed = parseLrc(tr.lyricsText, `本地 LRC · ${res.lrcOnly[0].name}`);
      renderLyricsDom();
      showToast(`已关联歌词：${res.lrcOnly[0].name}`);
    } else {
      showToast("未检测到可导入的音频或 .lrc 文件");
    }
  } catch (err) {
    showToast(`导入失败：${err.message}`);
  } finally {
    appState.isImporting = false;
    await refreshLibraryData();
  }
}

async function handleSeedDemos() {
  showToast("正在合成内置无损 WAV 演示曲目…");
  const tracks = await seedBuiltInDemoTracks();
  await refreshLibraryData();
  showToast(`已载入 ${tracks.length} 首含双语歌词的无损演示曲`);
  engine.playQueue(tracks, 0);
}

audioFilesInput.addEventListener("change", () => {
  handleFilesImported(audioFilesInput.files);
  audioFilesInput.value = "";
});
audioFolderInput.addEventListener("change", () => {
  handleFilesImported(audioFolderInput.files);
  audioFolderInput.value = "";
});

let dropCounter = 0;
window.addEventListener("dragenter", (e) => {
  if (!e.dataTransfer?.types?.includes("Files")) return;
  dropCounter += 1;
  globalDropOverlay.classList.add("is-visible");
});
window.addEventListener("dragover", (e) => {
  if (!e.dataTransfer?.types?.includes("Files")) return;
  e.preventDefault();
});
window.addEventListener("dragleave", () => {
  if (dropCounter > 0) dropCounter -= 1;
  if (dropCounter === 0) globalDropOverlay.classList.remove("is-visible");
});
window.addEventListener("drop", (e) => {
  if (!e.dataTransfer?.files?.length) return;
  e.preventDefault();
  dropCounter = 0;
  globalDropOverlay.classList.remove("is-visible");
  handleFilesImported(e.dataTransfer.files);
});

// === Keyboard Shortcuts ===
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (document.getElementById("modalRoot").classList.contains("is-open")) closeModal();
    else if (appState.isPlayerExpanded) {
      if (appState.nowPlayingMode !== "COVER") setNowPlayingMode("COVER");
      else setPlayerExpanded(false);
    }
    return;
  }
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  if (e.code === "Space") {
    e.preventDefault();
    engine.togglePlayPause();
  } else if (e.code === "ArrowRight") {
    engine.seekTo(engine.state.positionMs + 5000);
  } else if (e.code === "ArrowLeft") {
    engine.seekTo(Math.max(0, engine.state.positionMs - 5000));
  }
});

// === Health Check Runner ===
async function triggerHealthCheck(showToastResult = false) {
  const snap = await runHealthCheck({
    onSnapshot: (s) => {
      appState.healthState = s;
      if (appState.activeTab === "DISCOVER") renderDiscoverScreen();
    },
    onFirstHealthy: (sourceId) => {
      if (!appState.userManuallySelectedSource) {
        selectDiscoverSource(sourceId, false);
      }
    }
  });
  if (showToastResult) {
    showToast(snap.summaryText);
  }
  return snap;
}

// === Subscriptions & Bootstrap ===
engine.subscribe((snap) => {
  renderNowPlaying(snap);
  // Keep current playing indicator in sync on TrackRowItem lists without jarring re-renders
  const curId = snap.player.currentTrack?.id || "";
  if (engine._lastRenderedCurId !== curId || engine._lastRenderedPlaying !== snap.player.isPlaying) {
    engine._lastRenderedCurId = curId;
    engine._lastRenderedPlaying = snap.player.isPlaying;
    renderActiveScreen();
  }
});

subscribeDownloadProgress((map) => {
  appState.downloadProgress = map;
  renderNowPlaying(engine.getSnapshot());
  if (appState.activeTab === "DISCOVER" || appState.activeTab === "SEARCH") renderActiveScreen();
});

async function bootstrap() {
  await refreshLibraryData();
  // Seed built-in lossless demo tracks on first visit if library is completely empty so users can play immediately
  if (!appState.allTracks.length) {
    await seedBuiltInDemoTracks();
    await refreshLibraryData();
  }
  renderActiveScreen();
  // Start background source health race (exact behavior of DiscoverSearchViewModel.init)
  triggerHealthCheck(false);
}

bootstrap();
