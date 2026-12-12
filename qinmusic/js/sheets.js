// All Modal Sheets & Dialogs (1:1 parity with QingYin Android components/*Sheet.kt)
import {
  AudioQuality,
  EQ_PRESETS,
  LOGIN_SUPPORTED_PLATFORMS,
  ONLINE_SOURCE_IDS,
  OpenProxyProtocol,
  ProxyPlatform,
  DEFAULT_ARTWORK_URL,
  escapeHtml,
  formatDuration,
  formatStorageSize,
  getProtocolById,
  getSourceById,
  qualityFromBitrate
} from "./models.js";
import {
  activateSubsonicServer,
  applyAllSources,
  applyChineseSourcesOnly,
  createPlaylist,
  deleteSubsonicServer,
  getPlaylistsWithCounts,
  getSubsonicServers,
  loadSourceConfig,
  resetSourceConfigDefaults,
  saveSourceConfig,
  saveSubsonicServer,
  updatePlaylist
} from "./db.js";
import { compressImageBlobToDataUrl } from "./metadata.js";
import {
  pingProxyEndpoint,
  pollProxyQrStatus,
  startProxyQrLogin,
  syncManualProxyCookie,
  testSubsonicConnection
} from "./sources.js";

const modalRoot = () => document.getElementById("modalRoot");
let activeCleanup = null;

export function closeModal() {
  if (activeCleanup) {
    try {
      activeCleanup();
    } catch (_) {}
    activeCleanup = null;
  }
  const root = modalRoot();
  if (!root) return;
  root.classList.remove("is-open");
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = "";
}

function openSheet({ title, bodyHtml, onMount, onCleanup }) {
  closeModal();
  const root = modalRoot();
  activeCleanup = onCleanup || null;

  root.innerHTML = `
    <div class="sheet-panel" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
      <div class="sheet-header">
        <h2>${escapeHtml(title)}</h2>
        <button type="button" class="icon-circle-btn" data-close-modal aria-label="关闭">✕</button>
      </div>
      <div class="sheet-body">${bodyHtml}</div>
    </div>
  `;
  root.classList.add("is-open");
  root.setAttribute("aria-hidden", "false");

  const panel = root.querySelector(".sheet-panel");
  root.onclick = (e) => {
    if (e.target === root) closeModal();
  };
  panel.querySelector("[data-close-modal]").addEventListener("click", closeModal);
  if (onMount) onMount(panel);
}

// === Confirm AlertDialog ===
export function openConfirmDialog({ title, message, confirmLabel = "确定", danger = true, onConfirm }) {
  openSheet({
    title,
    bodyHtml: `
      <p style="color: var(--text-muted);">${escapeHtml(message)}</p>
      <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:8px;">
        <button type="button" class="btn-tonal" data-cancel>取消</button>
        <button type="button" class="${danger ? "btn-solid" : "btn-solid"}" data-ok style="${danger ? "background-color: var(--danger);" : ""}">${escapeHtml(confirmLabel)}</button>
      </div>
    `,
    onMount: (panel) => {
      panel.querySelector("[data-cancel]").addEventListener("click", closeModal);
      panel.querySelector("[data-ok]").addEventListener("click", async () => {
        closeModal();
        if (onConfirm) await onConfirm();
      });
    }
  });
}

// === 1. Import & Manage Bottom Sheet (LibraryScreen) ===
export function openImportManageSheet({ cacheStats, onImportFiles, onImportFolder, onSeedDemos, onNewPlaylist, onOpenCacheManager }) {
  const cacheSub =
    cacheStats && cacheStats.cachedTrackCount > 0
      ? `已缓存 ${cacheStats.cachedTrackCount} 首 · ${formatStorageSize(cacheStats.totalCacheBytes)}`
      : "查看空间占用与清理缓存";
  openSheet({
    title: "导入与管理",
    bodyHtml: `
      <div class="sheet-card" style="padding:6px;">
        <button type="button" class="sheet-row-btn" data-act="files">
          <span><strong>导入本地音频文件</strong><br><small style="color:var(--text-muted)">支持 MP3 / FLAC / WAV / AAC / M4A / OGG / OPUS 与 .lrc</small></span>
          <span>›</span>
        </button>
        <button type="button" class="sheet-row-btn" data-act="folder">
          <span><strong>扫描导入音频文件夹</strong><br><small style="color:var(--text-muted)">递归扫描文件夹并自动关联同名 .lrc 歌词</small></span>
          <span>›</span>
        </button>
        <button type="button" class="sheet-row-btn" data-act="demo">
          <span><strong>载入内置无损演示曲目</strong><br><small style="color:var(--text-muted)">立即生成含双语同步歌词的本地 WAV 演示曲</small></span>
          <span>›</span>
        </button>
        <button type="button" class="sheet-row-btn" data-act="playlist">
          <span><strong>新建歌单</strong><br><small style="color:var(--text-muted)">自定义歌单封面、简介与收藏曲目</small></span>
          <span>›</span>
        </button>
        <button type="button" class="sheet-row-btn" data-act="cache">
          <span><strong>离线缓存管理</strong><br><small style="color:var(--text-muted)">${escapeHtml(cacheSub)}</small></span>
          <span>›</span>
        </button>
      </div>
    `,
    onMount: (panel) => {
      panel.querySelector('[data-act="files"]').addEventListener("click", () => { closeModal(); onImportFiles(); });
      panel.querySelector('[data-act="folder"]').addEventListener("click", () => { closeModal(); onImportFolder(); });
      panel.querySelector('[data-act="demo"]').addEventListener("click", () => { closeModal(); onSeedDemos(); });
      panel.querySelector('[data-act="playlist"]').addEventListener("click", () => { closeModal(); onNewPlaylist(); });
      panel.querySelector('[data-act="cache"]').addEventListener("click", () => { closeModal(); onOpenCacheManager(); });
    }
  });
}

// === 2. TrackOptionsBottomSheet ===
export function openTrackOptionsSheet({
  track,
  isFavorite,
  isCached,
  playlistContextId,
  onPlayNext,
  onAddToQueue,
  onAddToPlaylist,
  onToggleFavorite,
  onToggleCache,
  onRemoveFromPlaylist,
  onDeleteFromLibrary
}) {
  const src = getSourceById(track.sourceType);
  const canCache = src.supportsOfflineCache && !track.isLiveStream;
  const canDeleteLib = track.sourceType === "local" || track.inLibrary;

  openSheet({
    title: "曲目操作",
    bodyHtml: `
      <div style="display:flex; align-items:center; gap:12px;">
        <img src="${escapeHtml(track.artworkUrl || DEFAULT_ARTWORK_URL)}" alt="" style="width:54px;height:54px;border-radius:10px;object-fit:cover;">
        <div style="min-width:0;">
          <div style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(track.title)}</div>
          <div style="font-size:var(--text-sm);color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(track.artist)} · ${escapeHtml(src.shortName)} · ${escapeHtml(track.audioFormat)}</div>
        </div>
      </div>
      <div class="sheet-card" style="padding:6px;">
        <button type="button" class="sheet-row-btn" data-act="next"><span>下一首播放</span><span>›</span></button>
        <button type="button" class="sheet-row-btn" data-act="queue"><span>加入待播列表</span><span>›</span></button>
        <button type="button" class="sheet-row-btn" data-act="playlist"><span>添加到歌单</span><span>›</span></button>
        <button type="button" class="sheet-row-btn" data-act="fav"><span>${isFavorite ? "取消喜爱" : "加入喜爱歌曲"}</span><span>${isFavorite ? "♥" : "♡"}</span></button>
        ${canCache ? `<button type="button" class="sheet-row-btn" data-act="cache"><span>${isCached ? "删除本地离线缓存" : "一键离线缓存"}</span><span>${isCached ? "✓" : "↓"}</span></button>` : ""}
        ${playlistContextId != null ? `<button type="button" class="sheet-row-btn is-danger" data-act="rm-pl"><span>从当前歌单移除</span><span>✕</span></button>` : ""}
        ${canDeleteLib ? `<button type="button" class="sheet-row-btn is-danger" data-act="del-lib"><span>从资料库删除</span><span>✕</span></button>` : ""}
      </div>
    `,
    onMount: (panel) => {
      panel.querySelector('[data-act="next"]').addEventListener("click", () => { closeModal(); onPlayNext(track); });
      panel.querySelector('[data-act="queue"]').addEventListener("click", () => { closeModal(); onAddToQueue(track); });
      panel.querySelector('[data-act="playlist"]').addEventListener("click", () => { closeModal(); onAddToPlaylist(track); });
      panel.querySelector('[data-act="fav"]').addEventListener("click", () => { closeModal(); onToggleFavorite(track); });
      panel.querySelector('[data-act="cache"]')?.addEventListener("click", () => { closeModal(); onToggleCache(track); });
      panel.querySelector('[data-act="rm-pl"]')?.addEventListener("click", () => { closeModal(); onRemoveFromPlaylist(playlistContextId, track.id); });
      panel.querySelector('[data-act="del-lib"]')?.addEventListener("click", () => { closeModal(); onDeleteFromLibrary(track); });
    }
  });
}

// === 3. PlaylistPickerSheet ===
export async function openPlaylistPickerSheet({ track, onSelectPlaylist, onCreateNewForTrack }) {
  const playlists = await getPlaylistsWithCounts();
  openSheet({
    title: "添加到歌单",
    bodyHtml: `
      <div class="sheet-card" style="padding:6px;">
        <button type="button" class="sheet-row-btn" data-new-pl style="color:var(--primary);font-weight:700;">
          <span>+ 新建歌单…</span><span>›</span>
        </button>
        ${
          playlists.length
            ? playlists
                .map(
                  (pl) => `
            <button type="button" class="sheet-row-btn" data-pl-id="${pl.id}">
              <span style="display:flex;align-items:center;gap:10px;min-width:0;">
                <img src="${escapeHtml(pl.coverUri || pl.fallbackArtwork || DEFAULT_ARTWORK_URL)}" alt="" style="width:40px;height:40px;border-radius:8px;object-fit:cover;">
                <span style="min-width:0;">
                  <strong style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(pl.name)}</strong>
                  <small style="color:var(--text-muted)">${pl.trackCount} 首曲目</small>
                </span>
              </span>
              <span>+</span>
            </button>`
                )
                .join("")
            : `<p style="padding:14px;color:var(--text-muted);font-size:var(--text-sm);">还没有自建歌单，点击上方立即新建。</p>`
        }
      </div>
    `,
    onMount: (panel) => {
      panel.querySelector("[data-new-pl]").addEventListener("click", () => {
        closeModal();
        onCreateNewForTrack(track);
      });
      panel.querySelectorAll("[data-pl-id]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = Number(btn.dataset.plId);
          closeModal();
          await onSelectPlaylist(id, track);
        });
      });
    }
  });
}

// === 4. PlaylistEditorDialog ===
export function openPlaylistEditorDialog({ playlist = null, onSaved }) {
  let coverUri = playlist?.coverUri || null;
  openSheet({
    title: playlist ? "编辑歌单" : "新建歌单",
    bodyHtml: `
      <div style="display:flex;flex-direction:column;align-items:center;gap:10px;">
        <label style="cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:6px;">
          <img id="plCoverPreview" src="${escapeHtml(coverUri || DEFAULT_ARTWORK_URL)}" alt="" style="width:116px;height:116px;border-radius:16px;object-fit:cover;border:1px solid var(--outline-variant);">
          <span style="font-size:var(--text-sm);color:var(--primary);font-weight:600;">选择歌单封面</span>
          <input type="file" id="plCoverInput" accept="image/*" hidden>
        </label>
      </div>
      <label class="field-label">
        歌单名称（必填）
        <input type="text" class="text-input" id="plNameInput" value="${escapeHtml(playlist?.name || "")}" placeholder="如：深夜循环、通勤轻音乐">
      </label>
      <label class="field-label">
        简介（选填）
        <textarea class="text-area" id="plDescInput" rows="2" placeholder="记录这份歌单的心情与主题">${escapeHtml(playlist?.description || "")}</textarea>
      </label>
      <div style="display:flex;justify-content:flex-end;gap:10px;">
        <button type="button" class="btn-tonal" data-cancel>取消</button>
        <button type="button" class="btn-solid" id="plSaveBtn" ${playlist?.name ? "" : "disabled"}>${playlist ? "保存" : "创建"}</button>
      </div>
    `,
    onMount: (panel) => {
      const nameInput = panel.querySelector("#plNameInput");
      const descInput = panel.querySelector("#plDescInput");
      const saveBtn = panel.querySelector("#plSaveBtn");
      const coverInput = panel.querySelector("#plCoverInput");
      const preview = panel.querySelector("#plCoverPreview");

      nameInput.addEventListener("input", () => {
        saveBtn.disabled = !nameInput.value.trim();
      });
      coverInput.addEventListener("change", async () => {
        const file = coverInput.files?.[0];
        if (!file) return;
        const dataUrl = await compressImageBlobToDataUrl(file, 420);
        if (dataUrl) {
          coverUri = dataUrl;
          preview.src = dataUrl;
        }
      });
      panel.querySelector("[data-cancel]").addEventListener("click", closeModal);
      saveBtn.addEventListener("click", async () => {
        const name = nameInput.value.trim();
        if (!name) return;
        const saved = playlist
          ? await updatePlaylist(playlist.id, { name, description: descInput.value, coverUri })
          : await createPlaylist({ name, description: descInput.value, coverUri });
        closeModal();
        if (onSaved) await onSaved(saved);
      });
      nameInput.focus();
    }
  });
}

// === 5. EqualizerBottomSheet ===
export function openEqualizerSheet({ engine }) {
  const renderEqBody = (panel, snap) => {
    const { eq } = snap;
    const sub = panel.querySelector("#eqSub");
    const toggle = panel.querySelector("#eqMasterToggle");
    if (sub) sub.textContent = eq.hardwareAttached ? "已绑定 Web Audio 5 段滤波通道" : "播放音频后实时生效";
    if (toggle) toggle.checked = eq.enabled;

    panel.querySelectorAll("[data-eq-preset]").forEach((chip) => {
      chip.classList.toggle("is-active", Number(chip.dataset.eqPreset) === eq.selectedPresetIndex);
    });
    const bandWrap = panel.querySelector("#eqBandsWrap");
    if (bandWrap) bandWrap.style.opacity = eq.enabled ? "1" : "0.45";

    eq.bandsMb.forEach((mb, idx) => {
      const slider = panel.querySelector(`#eqBandSlider-${idx}`);
      const valEl = panel.querySelector(`#eqBandVal-${idx}`);
      if (slider) {
        slider.value = String(mb);
        slider.disabled = !eq.enabled;
      }
      if (valEl) {
        const db = (mb / 100).toFixed(1);
        valEl.textContent = `${mb > 0 ? "+" : ""}${db}dB`;
      }
    });
  };

  let unsub = null;
  openSheet({
    title: "音频均衡器",
    bodyHtml: `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
        <div style="min-width:0;">
          <div style="font-weight:700;">5 段硬件同款均衡器</div>
          <div id="eqSub" style="font-size:var(--text-sm);color:var(--text-muted);">播放音频后实时生效</div>
        </div>
        <label style="display:inline-flex;align-items:center;cursor:pointer;flex-shrink:0;">
          <input type="checkbox" id="eqMasterToggle" hidden>
          <span class="switch-track"><span class="switch-thumb"></span></span>
        </label>
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:8px;">
        ${EQ_PRESETS.map((p, i) => `<button type="button" class="filter-chip" data-eq-preset="${i}">${escapeHtml(p.name)}</button>`).join("")}
      </div>

      <div class="sheet-card" id="eqBandsWrap">
        ${engine.eqState.bandLabels
          .map(
            (lbl, idx) => `
          <div class="eq-band-row">
            <strong>${escapeHtml(lbl)}</strong>
            <input type="range" id="eqBandSlider-${idx}" min="-1200" max="1200" step="50" value="0" aria-label="${escapeHtml(lbl)}">
            <span id="eqBandVal-${idx}" style="text-align:right;font-weight:600;">0.0dB</span>
          </div>`
          )
          .join("")}
      </div>
    `,
    onMount: (panel) => {
      panel.querySelector("#eqMasterToggle").addEventListener("change", (e) => {
        engine.setEqEnabled(e.target.checked);
      });
      panel.querySelectorAll("[data-eq-preset]").forEach((btn) => {
        btn.addEventListener("click", () => engine.selectEqPreset(Number(btn.dataset.eqPreset)));
      });
      engine.eqState.bandLabels.forEach((_, idx) => {
        panel.querySelector(`#eqBandSlider-${idx}`).addEventListener("input", (e) => {
          engine.setEqBand(idx, Number(e.target.value));
        });
      });
      unsub = engine.subscribe((snap) => renderEqBody(panel, snap));
    },
    onCleanup: () => {
      if (unsub) unsub();
    }
  });
}

// === 6. SleepTimerBottomSheet ===
export function openSleepTimerSheet({ engine, onToast }) {
  let customMin = 25;
  let unsub = null;

  openSheet({
    title: "睡眠定时关闭",
    bodyHtml: `
      <div class="sheet-card" id="sleepActiveBanner" hidden style="border-color:var(--primary);background:var(--primary-container);"></div>
      <div class="sleep-grid">
        ${[15, 30, 45, 60].map((m) => `<button type="button" class="btn-tonal" data-sleep-min="${m}">${m} 分钟</button>`).join("")}
      </div>
      <button type="button" class="btn-tonal" data-sleep-track style="width:100%;">播完当前曲目后停止</button>
      <div class="sheet-card">
        <div style="display:flex;justify-content:space-between;font-size:var(--text-sm);">
          <span>自定义定时时长</span>
          <strong id="sleepCustomVal">25 分钟</strong>
        </div>
        <input type="range" id="sleepCustomRange" min="5" max="120" step="5" value="25" style="width:100%;accent-color:var(--primary);">
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button type="button" class="btn-danger-outline" id="sleepCancelBtn" hidden>关闭定时</button>
        <button type="button" class="btn-solid" id="sleepStartCustomBtn" style="flex:1;">启动 25 分钟</button>
      </div>
    `,
    onMount: (panel) => {
      const banner = panel.querySelector("#sleepActiveBanner");
      const cancelBtn = panel.querySelector("#sleepCancelBtn");
      const range = panel.querySelector("#sleepCustomRange");
      const valEl = panel.querySelector("#sleepCustomVal");
      const startBtn = panel.querySelector("#sleepStartCustomBtn");

      range.addEventListener("input", () => {
        customMin = Number(range.value);
        valEl.textContent = `${customMin} 分钟`;
        startBtn.textContent = `启动 ${customMin} 分钟`;
      });

      panel.querySelectorAll("[data-sleep-min]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const m = Number(btn.dataset.sleepMin);
          engine.setSleepTimerMinutes(m);
          onToast(`睡眠定时已启动：${m} 分钟后平滑淡出停止`);
          closeModal();
        });
      });

      panel.querySelector("[data-sleep-track]").addEventListener("click", () => {
        engine.setSleepAfterCurrentTrack();
        onToast("将在当前曲目播放完毕后自动停止");
        closeModal();
      });

      startBtn.addEventListener("click", () => {
        engine.setSleepTimerMinutes(customMin);
        onToast(`睡眠定时已启动：${customMin} 分钟后平滑淡出停止`);
        closeModal();
      });

      cancelBtn.addEventListener("click", () => {
        engine.cancelSleepTimer();
        onToast("已关闭睡眠定时");
        closeModal();
      });

      unsub = engine.subscribe(({ player }) => {
        const active = player.sleepAfterCurrentTrack || player.sleepTimerRemainingSec != null;
        banner.hidden = !active;
        cancelBtn.hidden = !active;
        if (player.sleepAfterCurrentTrack) {
          banner.textContent = "将在当前曲目播放完毕后自动停止";
        } else if (player.sleepTimerRemainingSec != null) {
          banner.textContent = `剩余 ${formatDuration(player.sleepTimerRemainingSec * 1000)} 后平滑淡出停止`;
        }
      });
    },
    onCleanup: () => {
      if (unsub) unsub();
    }
  });
}

// === 7. SourceSettingsSheet ===
export function openSourceSettingsSheet({
  healthState,
  onRunHealthCheck,
  onSelectSourceAndSwitch,
  onConfigChanged,
  onOpenServerConfig,
  onOpenProxyLogin,
  onToast
}) {
  const render = () => {
    const cfg = loadSourceConfig();
    const curQuality = qualityFromBitrate(cfg.preferredBitrate || 320);
    const activeSource = getSourceById(cfg.activeSourceId);
    const loggedCount = LOGIN_SUPPORTED_PLATFORMS.filter((p) => Boolean(cfg.proxies[p.id]?.cookie)).length;
    const sorted = (healthState.sortedSources?.length ? healthState.sortedSources : cfg.enabledSources).filter((id) =>
      cfg.enabledSources.includes(id)
    );

    const statusBadge = (id) => {
      const r = healthState.results?.[id];
      if (!r) return "待检测";
      if (r.status === "CHECKING") return "测速中";
      if (r.status === "HEALTHY") return `${r.latencyMs}ms`;
      if (r.status === "DEGRADED") return `${r.latencyMs}ms · 较慢`;
      if (r.status === "UNCONFIGURED") return "未配置";
      return "不可用";
    };

    const proxyCardsHtml = LOGIN_SUPPORTED_PLATFORMS.map((plat) => {
      const pCfg = cfg.proxies[plat.id];
      const proto = getProtocolById(pCfg.protocol);
      const logged = Boolean(pCfg.cookie);
      const modeText = pCfg.userConfigured
        ? "已保存自定义配置 · 优先使用"
        : pCfg.autoLatencyMs != null
        ? `自动择优生效 · ${pCfg.autoLatencyMs}ms`
        : "默认节点";
      return `
        <div class="sheet-card" data-proxy-card="${plat.id}">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <div>
              <strong>${escapeHtml(plat.displayName)}</strong>
              <div style="font-size:var(--text-sm);color:var(--text-muted);">${escapeHtml(modeText)}</div>
            </div>
            <button type="button" class="pill-btn ${logged ? "is-emerald" : ""}" data-open-login="${plat.id}">
              ${logged ? `已登录 · ${escapeHtml(pCfg.nickname || "账号")}` : "扫码/唤端登录"}
            </button>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${plat.supportedProtocols
              .map((pid) => {
                const pr = getProtocolById(pid);
                return `<button type="button" class="filter-chip ${pCfg.protocol === pid ? "is-active" : ""}" data-proto="${pid}">${escapeHtml(pr.displayName)}</button>`;
              })
              .join("")}
          </div>
          <div style="font-size:var(--text-sm);color:var(--text-muted);">${escapeHtml(proto.licenseBadge)} · ${escapeHtml(proto.hint)}</div>
          <label class="field-label">
            反向代理接口地址 (Base URL)
            <input type="url" class="text-input" data-base-url value="${escapeHtml(pCfg.baseUrl || proto.defaultEndpoint)}">
          </label>
          <div data-ping-status style="font-size:var(--text-sm);color:var(--text-muted);"></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button type="button" class="btn-tonal" data-ping-btn>测试连通</button>
            <button type="button" class="btn-solid" data-save-btn>保存配置</button>
          </div>
        </div>
      `;
    }).join("");

    openSheet({
      title: "音源与播放设置",
      bodyHtml: `
        <!-- Audio Quality -->
        <div class="sheet-card">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>流媒体音频质量</strong>
            <span class="status-tag status-tag-primary">${escapeHtml(curQuality.badgeLabel)}</span>
          </div>
          ${Object.values(AudioQuality)
            .map(
              (q) => `
            <label style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 0;cursor:pointer;">
              <span><strong>${escapeHtml(q.displayName)}</strong><br><small style="color:var(--text-muted)">${escapeHtml(q.subtitle)}</small></span>
              <input type="radio" name="audioQuality" value="${q.bitrateKbps}" ${curQuality.id === q.id ? "checked" : ""}>
            </label>`
            )
            .join("")}
          <div style="font-size:var(--text-sm);color:var(--text-muted);border-top:1px solid var(--outline-variant);padding-top:8px;">
            当前音源（${escapeHtml(activeSource.shortName)}）：${escapeHtml(activeSource.qualityCapabilitySummary)}
          </div>
        </div>

        <!-- Reverse-Proxy Login Entry -->
        <button type="button" class="sheet-card" id="openProxyLoginCard" style="cursor:pointer;text-align:left;border-color:var(--primary);">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>反代账号登录（扫码 / 直接唤端 / Cookie）</strong>
            <span class="status-tag ${loggedCount > 0 ? "status-tag-emerald" : "status-tag-primary"}">已登录 ${loggedCount}/3</span>
          </div>
          <span style="font-size:var(--text-sm);color:var(--text-muted);">绑定网易云 / QQ 音乐 / 酷狗自建反代凭证，解锁无损音质与会员曲库。</span>
        </button>

        <!-- Health Dashboard -->
        <div class="sheet-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
            <strong>音源连接健康度检查（启动自动择优）</strong>
            <button type="button" class="pill-btn pill-btn-primary" id="sheetRunHealthBtn">${healthState.isChecking ? "体检中…" : "立即体检"}</button>
          </div>
          <div style="font-size:var(--text-sm);color:var(--text-muted);">${escapeHtml(healthState.summaryText || "点击立即检测全部已启用音源的浏览器直连延迟")}</div>
          ${
            healthState.isChecking
              ? `<div class="linear-progress"><div class="linear-progress-bar" style="width:${Math.round(
                  (healthState.checked / Math.max(1, healthState.total)) * 100
                )}%"></div></div>`
              : ""
          }
        </div>

        <!-- Latency Ranked Leaderboard -->
        <div class="sheet-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <strong>音源延迟排行与切换</strong>
            <div style="display:flex;gap:6px;">
              <button type="button" class="pill-btn" id="presetCnOnlyBtn">仅中文源</button>
              <button type="button" class="pill-btn" id="presetAllSourcesBtn">全部音源</button>
            </div>
          </div>
          ${sorted
            .map((id, i) => {
              const s = getSourceById(id);
              const isAct = id === cfg.activeSourceId;
              const isFast = id === healthState.fastestId;
              return `
              <button type="button" class="sheet-row-btn" data-switch-src="${id}">
                <span style="min-width:0;">
                  <strong>#${i + 1} ${escapeHtml(s.displayName)}</strong> ${isFast ? `<span class="status-tag status-tag-emerald">最快默认</span>` : ""}
                  <br><small style="color:var(--text-muted)">${escapeHtml(healthState.results?.[id]?.detail || s.shortName)}</small>
                </span>
                <span style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
                  <span class="status-tag">${escapeHtml(statusBadge(id))}</span>
                  <span style="color:${isAct ? "var(--primary)" : "var(--text-muted)"};font-weight:700;">${isAct ? "✓" : "切换"}</span>
                </span>
              </button>`;
            })
            .join("")}
        </div>

        <!-- Proxy Endpoint Cards -->
        ${proxyCardsHtml}

        <!-- Online Source Switches -->
        <div class="sheet-card">
          <strong>音源栏与聚合搜索开关</strong>
          ${ONLINE_SOURCE_IDS.map((id) => {
            const s = getSourceById(id);
            const checked = cfg.enabledSources.includes(id);
            const lockLast = checked && cfg.enabledSources.length <= 1;
            return `
              <label style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:6px 0;cursor:${lockLast ? "not-allowed" : "pointer"};">
                <span><strong>${escapeHtml(s.displayName)}</strong><br><small style="color:var(--text-muted)">${s.isChineseSource ? "中文优先源" : "国际开源源"}</small></span>
                <input type="checkbox" data-toggle-source="${id}" ${checked ? "checked" : ""} ${lockLast ? "disabled" : ""} hidden>
                <span class="switch-track"><span class="switch-thumb"></span></span>
              </label>`;
          }).join("")}
        </div>

        <!-- OpenSubsonic / Navidrome -->
        <button type="button" class="sheet-card" id="openSubsonicCard" style="cursor:pointer;text-align:left;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>管理 Navidrome / OpenSubsonic 服务器</strong>
            <span>›</span>
          </div>
          <span style="font-size:var(--text-sm);color:var(--text-muted);">添加并连接你自己的自托管音乐服务器（Subsonic API v1.16.1）</span>
        </button>

        <div style="display:flex;justify-content:space-between;align-items:center;font-size:var(--text-sm);color:var(--text-muted);">
          <span>仅兼容 MIT 开源流媒体协议</span>
          <button type="button" class="pill-btn" id="resetSourceDefaultsBtn">恢复默认</button>
        </div>
      `,
      onMount: (panel) => {
        panel.querySelectorAll('input[name="audioQuality"]').forEach((r) => {
          r.addEventListener("change", () => {
            const next = loadSourceConfig();
            next.preferredBitrate = Number(r.value);
            saveSourceConfig(next);
            onConfigChanged();
            onToast(`流媒体音质已切换为 ${qualityFromBitrate(next.preferredBitrate).displayName}`);
            render();
          });
        });

        panel.querySelector("#openProxyLoginCard").addEventListener("click", () => {
          closeModal();
          onOpenProxyLogin("netease");
        });

        panel.querySelector("#sheetRunHealthBtn").addEventListener("click", async () => {
          await onRunHealthCheck(true);
          render();
        });

        panel.querySelector("#presetCnOnlyBtn").addEventListener("click", () => {
          applyChineseSourcesOnly(loadSourceConfig());
          onConfigChanged();
          onToast("已切换为仅中文优先源");
          render();
        });

        panel.querySelector("#presetAllSourcesBtn").addEventListener("click", () => {
          applyAllSources(loadSourceConfig());
          onConfigChanged();
          onToast("已启用全部 12 个在线音源");
          render();
        });

        panel.querySelectorAll("[data-switch-src]").forEach((btn) => {
          btn.addEventListener("click", () => {
            closeModal();
            onSelectSourceAndSwitch(btn.dataset.switchSrc);
          });
        });

        // Proxy Endpoint Cards
        panel.querySelectorAll("[data-proxy-card]").forEach((card) => {
          const platId = card.dataset.proxyCard;
          const urlInput = card.querySelector("[data-base-url]");
          const pingStatus = card.querySelector("[data-ping-status]");
          let draftProto = loadSourceConfig().proxies[platId].protocol;

          card.querySelectorAll("[data-proto]").forEach((chip) => {
            chip.addEventListener("click", () => {
              draftProto = chip.dataset.proto;
              card.querySelectorAll("[data-proto]").forEach((c) => c.classList.toggle("is-active", c === chip));
              const saved = loadSourceConfig().proxies[platId];
              urlInput.value = saved.protocol === draftProto && saved.baseUrl ? saved.baseUrl : getProtocolById(draftProto).defaultEndpoint;
            });
          });

          card.querySelector("[data-open-login]").addEventListener("click", () => {
            const draftUrl = urlInput.value.trim();
            closeModal();
            onOpenProxyLogin(platId, draftUrl);
          });

          card.querySelector("[data-ping-btn]").addEventListener("click", async () => {
            pingStatus.style.color = "var(--text-muted)";
            pingStatus.textContent = "正在测试连通性…";
            const res = await pingProxyEndpoint(platId, draftProto, urlInput.value);
            pingStatus.style.color = res.ok ? "var(--emerald)" : "var(--danger)";
            pingStatus.textContent = res.message;
          });

          card.querySelector("[data-save-btn]").addEventListener("click", () => {
            const next = loadSourceConfig();
            next.proxies[platId] = {
              ...next.proxies[platId],
              protocol: draftProto,
              baseUrl: urlInput.value.trim() || getProtocolById(draftProto).defaultEndpoint,
              userConfigured: true
            };
            saveSourceConfig(next);
            onConfigChanged();
            onToast("反代节点配置已保存");
            render();
          });
        });

        panel.querySelectorAll("[data-toggle-source]").forEach((input) => {
          input.addEventListener("change", () => {
            const id = input.dataset.toggleSource;
            const next = loadSourceConfig();
            if (input.checked) {
              if (!next.enabledSources.includes(id)) next.enabledSources.push(id);
            } else if (next.enabledSources.length > 1) {
              next.enabledSources = next.enabledSources.filter((x) => x !== id);
              if (next.activeSourceId === id) next.activeSourceId = next.enabledSources[0];
            }
            saveSourceConfig(next);
            onConfigChanged();
            render();
          });
        });

        panel.querySelector("#openSubsonicCard").addEventListener("click", () => {
          closeModal();
          onOpenServerConfig();
        });

        panel.querySelector("#resetSourceDefaultsBtn").addEventListener("click", async () => {
          resetSourceConfigDefaults();
          onConfigChanged();
          onToast("已恢复默认音源配置");
          await onRunHealthCheck(true);
          render();
        });
      }
    });
  };
  render();
}

// === 8. ServerConfigSheet (Navidrome / OpenSubsonic) ===
export async function openServerConfigSheet({ onChanged, onToast }) {
  const render = async () => {
    const servers = await getSubsonicServers();
    openSheet({
      title: "自建开源音源管理",
      bodyHtml: `
        <p style="font-size:var(--text-sm);color:var(--text-muted);">兼容 Navidrome、Gonic、Airsonic 等 OpenSubsonic 服务端（需开启浏览器 CORS 允许当前域名）。</p>
        ${
          servers.length
            ? `<div class="sheet-card">
                <strong>已保存的服务器</strong>
                ${servers
                  .map(
                    (s) => `
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px solid var(--outline-variant);">
                    <button type="button" class="sheet-row-btn" data-act-srv="${s.id}" style="padding:4px 0;">
                      <span>
                        <strong style="color:${s.isActive ? "var(--emerald)" : "var(--text)"}">${s.isActive ? "✓ " : ""}${escapeHtml(s.name)}</strong>
                        <br><small style="color:var(--text-muted)">${escapeHtml(s.baseUrl)} · ${escapeHtml(s.username)}</small>
                      </span>
                    </button>
                    <button type="button" class="row-icon-btn is-danger" data-del-srv="${s.id}" aria-label="删除服务器">✕</button>
                  </div>`
                  )
                  .join("")}
              </div>`
            : ""
        }

        <div class="sheet-card">
          <strong>添加新服务器</strong>
          <label class="field-label">音源名称（如：我的 Navidrome）<input type="text" class="text-input" id="srvName" placeholder="我的 Navidrome"></label>
          <label class="field-label">服务器地址<input type="url" class="text-input" id="srvUrl" placeholder="https://music.example.com"></label>
          <label class="field-label">用户名<input type="text" class="text-input" id="srvUser" placeholder="username"></label>
          <label class="field-label">密码<input type="password" class="text-input" id="srvPass" placeholder="password"></label>
          <div id="srvTestStatus" style="font-size:var(--text-sm);color:var(--text-muted);"></div>
          <button type="button" class="btn-solid" id="srvSaveBtn" style="width:100%;">测试连接并保存</button>
        </div>
      `,
      onMount: (panel) => {
        panel.querySelectorAll("[data-act-srv]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            await activateSubsonicServer(Number(btn.dataset.actSrv));
            onToast("已切换当前自建服务器");
            onChanged();
            render();
          });
        });
        panel.querySelectorAll("[data-del-srv]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            await deleteSubsonicServer(Number(btn.dataset.delSrv));
            onToast("已删除服务器配置");
            onChanged();
            render();
          });
        });
        panel.querySelector("#srvSaveBtn").addEventListener("click", async () => {
          const status = panel.querySelector("#srvTestStatus");
          const payload = {
            name: panel.querySelector("#srvName").value.trim() || "我的 Navidrome",
            baseUrl: panel.querySelector("#srvUrl").value.trim(),
            username: panel.querySelector("#srvUser").value.trim(),
            password: panel.querySelector("#srvPass").value
          };
          status.style.color = "var(--text-muted)";
          status.textContent = "正在通过 OpenSubsonic /rest/ping 测试连接…";
          try {
            const info = await testSubsonicConnection(payload);
            await saveSubsonicServer(payload);
            status.style.color = "var(--emerald)";
            status.textContent = `连接成功：${info.type} v${info.version}，已保存并设为当前自建源`;
            onToast("Navidrome / OpenSubsonic 连接成功");
            onChanged();
            setTimeout(render, 600);
          } catch (err) {
            status.style.color = "var(--danger)";
            status.textContent = `连接失败：${err.message}`;
          }
        });
      }
    });
  };
  await render();
}

// === 9. ProxyLoginSheet ===
export function openProxyLoginSheet({ initialPlatformId = "netease", draftUrl = "", onChanged, onToast }) {
  let activePlatId = LOGIN_SUPPORTED_PLATFORMS.some((p) => p.id === initialPlatformId) ? initialPlatformId : "netease";
  let pollTimer = null;
  let pollAttempts = 0;
  let lastQrUrl = "";

  const stopPolling = () => {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
    pollAttempts = 0;
  };

  const render = () => {
    stopPolling();
    const cfg = loadSourceConfig();
    const plat = LOGIN_SUPPORTED_PLATFORMS.find((p) => p.id === activePlatId) || ProxyPlatform.NETEASE;
    const pCfg = cfg.proxies[plat.id];
    const loginProto = getProtocolById(plat.loginProtocolId);
    const initialServerUrl =
      draftUrl && activePlatId === initialPlatformId
        ? draftUrl
        : pCfg.protocol === plat.loginProtocolId && pCfg.baseUrl
        ? pCfg.baseUrl
        : loginProto.defaultEndpoint;

    openSheet({
      title: "反代账号登录中心",
      bodyHtml: `
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
          ${LOGIN_SUPPORTED_PLATFORMS.map((p) => {
            const isLogged = Boolean(cfg.proxies[p.id]?.cookie);
            return `<button type="button" class="filter-chip ${p.id === activePlatId ? "is-active" : ""}" data-login-plat="${p.id}">
              ${isLogged ? "● " : ""}${escapeHtml(p.shortName)}
            </button>`;
          }).join("")}
        </div>

        ${
          pCfg.cookie
            ? `<div class="sheet-card" style="border-color:var(--emerald);">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <div>
                    <strong style="color:var(--emerald);">✓ 已登录 · ${escapeHtml(pCfg.nickname || plat.shortName + "用户")}</strong>
                    <div style="font-size:var(--text-sm);color:var(--text-muted);">本地凭证已自动注入 ${escapeHtml(loginProto.displayName)} 请求</div>
                  </div>
                  <button type="button" class="btn-danger-outline" id="proxyLogoutBtn">退出</button>
                </div>
              </div>`
            : ""
        }

        <label class="field-label">
          反代登录服务地址（${escapeHtml(loginProto.displayName)}）
          <input type="url" class="text-input" id="proxyAuthUrl" value="${escapeHtml(initialServerUrl)}">
        </label>

        <div class="sheet-card">
          <strong>扫码登录与直接唤端</strong>
          <div class="qr-frame" id="qrFrame">点击下方「获取二维码」生成登录码</div>
          <div id="qrStatusText" style="font-size:var(--text-sm);text-align:center;color:var(--text-muted);"></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button type="button" class="btn-solid" id="fetchQrBtn">获取二维码</button>
            <button type="button" class="btn-tonal" id="launchWebLoginBtn">直接唤端 / 网页登录</button>
          </div>
        </div>

        <div class="sheet-card">
          <strong>手动导入 / 同步 Cookie 凭证</strong>
          <textarea class="text-area" id="manualCookieInput" rows="3" placeholder="粘贴 ${escapeHtml(plat.shortName)} Cookie，如：${escapeHtml(plat.cookieExample)}">${escapeHtml(pCfg.cookie || "")}</textarea>
          <button type="button" class="btn-solid" id="saveCookieBtn">保存并同步 Cookie</button>
        </div>
      `,
      onMount: (panel) => {
        const urlInput = panel.querySelector("#proxyAuthUrl");
        const qrFrame = panel.querySelector("#qrFrame");
        const qrStatus = panel.querySelector("#qrStatusText");
        const fetchQrBtn = panel.querySelector("#fetchQrBtn");
        const cookieInput = panel.querySelector("#manualCookieInput");

        panel.querySelectorAll("[data-login-plat]").forEach((btn) => {
          btn.addEventListener("click", () => {
            activePlatId = btn.dataset.loginPlat;
            render();
          });
        });

        panel.querySelector("#proxyLogoutBtn")?.addEventListener("click", () => {
          const next = loadSourceConfig();
          next.proxies[plat.id].cookie = "";
          next.proxies[plat.id].nickname = "";
          saveSourceConfig(next);
          onChanged();
          onToast(`已退出 ${plat.shortName} 反代账号`);
          render();
        });

        fetchQrBtn.addEventListener("click", async () => {
          stopPolling();
          const base = urlInput.value.trim();
          qrFrame.innerHTML = `<span class="spinner"></span>`;
          qrStatus.style.color = "var(--text-muted)";
          qrStatus.textContent = "正在请求二维码…";
          try {
            const res = await startProxyQrLogin(plat.id, base);
            lastQrUrl = res.qrUrl || "";
            if (res.qrImg) {
              const src = res.qrImg.startsWith("data:") || res.qrImg.startsWith("http") ? res.qrImg : `data:image/png;base64,${res.qrImg}`;
              qrFrame.innerHTML = `<img src="${src}" alt="登录二维码">`;
            } else {
              qrFrame.textContent = "未返回二维码图片";
            }
            fetchQrBtn.textContent = "刷新二维码";
            qrStatus.textContent = `请使用 ${plat.shortName} App 扫码登录…`;

            pollTimer = setInterval(async () => {
              pollAttempts += 1;
              if (pollAttempts > 72) {
                stopPolling();
                qrStatus.style.color = "var(--danger)";
                qrStatus.textContent = "扫码超时，请刷新二维码重试";
                return;
              }
              try {
                const st = await pollProxyQrStatus(plat.id, base, res.key);
                qrStatus.textContent = st.message;
                if (st.state === "authorized") {
                  stopPolling();
                  const next = loadSourceConfig();
                  next.proxies[plat.id] = {
                    ...next.proxies[plat.id],
                    protocol: plat.loginProtocolId,
                    baseUrl: base,
                    userConfigured: true,
                    cookie: st.cookie,
                    nickname: st.nickname
                  };
                  saveSourceConfig(next);
                  qrStatus.style.color = "var(--emerald)";
                  onChanged();
                  onToast(`${plat.shortName} 登录成功：${st.nickname}`);
                  setTimeout(render, 800);
                } else if (st.state === "expired" || st.state === "error") {
                  stopPolling();
                  qrStatus.style.color = "var(--danger)";
                }
              } catch (_) {}
            }, 2500);
          } catch (err) {
            qrFrame.textContent = "二维码获取失败";
            qrStatus.style.color = "var(--danger)";
            qrStatus.textContent = err.message;
          }
        });

        panel.querySelector("#launchWebLoginBtn").addEventListener("click", () => {
          window.open(lastQrUrl || plat.webLoginUrl, "_blank", "noopener,noreferrer");
        });

        panel.querySelector("#saveCookieBtn").addEventListener("click", async () => {
          try {
            const res = await syncManualProxyCookie(plat.id, urlInput.value.trim(), cookieInput.value);
            onChanged();
            onToast(`${plat.shortName} 凭证已保存（${res.nickname}）`);
            render();
          } catch (err) {
            onToast(err.message);
          }
        });
      },
      onCleanup: stopPolling
    });
  };
  render();
}
