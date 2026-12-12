// PlaybackManager + 5-band Web Audio EqualizerController + SleepTimer (3s fade) + Ambient Palette Extractor
import { EQ_FREQS, EQ_LABELS, EQ_PRESETS, DEFAULT_ARTWORK_URL } from "./models.js";
import { getAudioBlob, getTrackById, loadPreferences, recordTrackPlay, savePreferences } from "./db.js";
import { resolveFallbackPlayableUrl, resolvePlayableUrl } from "./sources.js";

export class QingYinPlayerEngine {
  constructor() {
    this.audioMain = document.getElementById("audioEngine");
    this.audioDirect = document.getElementById("directAudioEngine");
    this.listeners = new Set();

    const prefs = loadPreferences();
    this.state = {
      queue: [],
      currentIndex: -1,
      isPlaying: false,
      isBuffering: false,
      positionMs: 0,
      durationMs: 0,
      bufferedPositionMs: 0,
      bufferedFraction: 0,
      bufferedSegments: [],
      repeatMode: prefs.repeatMode || 0,
      shuffleEnabled: Boolean(prefs.shuffleEnabled),
      sleepTimerRemainingSec: null,
      sleepAfterCurrentTrack: false,
      playbackError: null,
      useDirectEngine: false,
      volume: 0.9
    };

    this.eqState = {
      enabled: Boolean(prefs.eqEnabled),
      selectedPresetIndex: prefs.eqPresetIndex || 0,
      bandsMb:
        prefs.eqPresetIndex === EQ_PRESETS.length - 1 && Array.isArray(prefs.eqCustomBands) && prefs.eqCustomBands.length === 5
          ? [...prefs.eqCustomBands]
          : [...(EQ_PRESETS[prefs.eqPresetIndex]?.bandsMb || [0, 0, 0, 0, 0])],
      bandLabels: [...EQ_LABELS],
      hardwareAttached: false
    };

    this.audioCtx = null;
    this.sourceNode = null;
    this.eqFilters = [];
    this.analyserNode = null;
    this.blobUrlCache = new Map();
    this.recoveryAttempted = new Set();
    this.sleepInterval = null;
    this.tickerTimer = null;

    this._bindAudioEvents();
    this._startTicker();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    fn(this.getSnapshot());
    return () => this.listeners.delete(fn);
  }

  getSnapshot() {
    return {
      player: { ...this.state, currentTrack: this.currentTrack() },
      eq: { ...this.eqState, bandsMb: [...this.eqState.bandsMb] }
    };
  }

  _emit() {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  currentTrack() {
    return this.state.currentIndex >= 0 && this.state.currentIndex < this.state.queue.length
      ? this.state.queue[this.state.currentIndex]
      : null;
  }

  activeAudio() {
    return this.state.useDirectEngine ? this.audioDirect : this.audioMain;
  }

  ensureAudioGraph() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!this.audioCtx) {
      this.audioCtx = new Ctx();
      this.sourceNode = this.audioCtx.createMediaElementSource(this.audioMain);
      this.eqFilters = EQ_FREQS.map((freq, idx) => {
        const f = this.audioCtx.createBiquadFilter();
        if (idx === 0) f.type = "lowshelf";
        else if (idx === EQ_FREQS.length - 1) f.type = "highshelf";
        else {
          f.type = "peaking";
          f.Q.value = 1.1;
        }
        f.frequency.value = freq;
        f.gain.value = 0;
        return f;
      });
      this.analyserNode = this.audioCtx.createAnalyser();
      this.analyserNode.fftSize = 128;

      let prev = this.sourceNode;
      this.eqFilters.forEach((f) => {
        prev.connect(f);
        prev = f;
      });
      prev.connect(this.analyserNode);
      this.analyserNode.connect(this.audioCtx.destination);
      this.eqState.hardwareAttached = true;
      this._applyEqFilters();
    }
    if (this.audioCtx.state === "suspended") {
      this.audioCtx.resume().catch(() => {});
    }
  }

  _applyEqFilters() {
    if (!this.eqFilters.length) return;
    this.eqFilters.forEach((f, idx) => {
      f.gain.value = this.eqState.enabled ? (this.eqState.bandsMb[idx] || 0) / 100 : 0;
    });
  }

  setEqEnabled(enabled) {
    this.eqState.enabled = Boolean(enabled);
    this._applyEqFilters();
    savePreferences({ eqEnabled: this.eqState.enabled });
    this._emit();
  }

  selectEqPreset(index) {
    const safe = Math.max(0, Math.min(EQ_PRESETS.length - 1, index));
    this.eqState.selectedPresetIndex = safe;
    if (safe < EQ_PRESETS.length - 1) {
      this.eqState.bandsMb = [...EQ_PRESETS[safe].bandsMb];
    }
    if (safe !== 0) this.eqState.enabled = true;
    this._applyEqFilters();
    savePreferences({
      eqEnabled: this.eqState.enabled,
      eqPresetIndex: safe,
      eqCustomBands: this.eqState.bandsMb
    });
    this._emit();
  }

  setEqBand(bandIdx, millibels) {
    const clamped = Math.max(-1200, Math.min(1200, Math.round(millibels)));
    this.eqState.bandsMb[bandIdx] = clamped;
    this.eqState.selectedPresetIndex = EQ_PRESETS.length - 1;
    this.eqState.enabled = true;
    this._applyEqFilters();
    savePreferences({
      eqEnabled: true,
      eqPresetIndex: this.eqState.selectedPresetIndex,
      eqCustomBands: this.eqState.bandsMb
    });
    this._emit();
  }

  async _resolveBlobOrRemoteUrl(track) {
    if (!track) return { url: "", isLocalOrCached: false };

    // 1. Offline cached blob in IndexedDB
    if (track.cachedKey) {
      if (this.blobUrlCache.has(track.cachedKey)) {
        return { url: this.blobUrlCache.get(track.cachedKey), isLocalOrCached: true };
      }
      const rec = await getAudioBlob(track.cachedKey);
      if (rec?.blob) {
        const u = URL.createObjectURL(rec.blob);
        this.blobUrlCache.set(track.cachedKey, u);
        return { url: u, isLocalOrCached: true };
      }
    }

    // 2. Imported local blob in IndexedDB
    if (track.localBlobKey) {
      if (this.blobUrlCache.has(track.localBlobKey)) {
        return { url: this.blobUrlCache.get(track.localBlobKey), isLocalOrCached: true };
      }
      const rec = await getAudioBlob(track.localBlobKey);
      if (rec?.blob) {
        const u = URL.createObjectURL(rec.blob);
        this.blobUrlCache.set(track.localBlobKey, u);
        return { url: u, isLocalOrCached: true };
      }
    }

    // 3. Lazy proxy resolution
    if (String(track.streamUrl).startsWith("qingyin-proxy://")) {
      const resolved = await resolvePlayableUrl(track);
      if (resolved) {
        track._resolvedUrl = resolved;
        return { url: resolved, isLocalOrCached: false };
      }
      return { url: "", isLocalOrCached: false };
    }

    return { url: track._resolvedUrl || track.streamUrl || "", isLocalOrCached: false };
  }

  async _preResolveNext() {
    const nextIdx = this.state.currentIndex + 1;
    if (nextIdx >= 0 && nextIdx < this.state.queue.length) {
      const next = this.state.queue[nextIdx];
      if (next && !next._resolvedUrl && String(next.streamUrl).startsWith("qingyin-proxy://")) {
        resolvePlayableUrl(next)
          .then((u) => {
            if (u) next._resolvedUrl = u;
          })
          .catch(() => {});
      }
    }
  }

  async playQueue(tracks, startIndex = 0) {
    if (!tracks || !tracks.length) return;
    // Merge persisted flags (favorite/cached/lyrics)
    const enriched = await Promise.all(
      tracks.map(async (t) => {
        const dbTrack = await getTrackById(t.id);
        return dbTrack ? { ...t, ...dbTrack, streamUrl: t.streamUrl || dbTrack.streamUrl } : { ...t };
      })
    );
    this.state.queue = enriched;
    this.state.playbackError = null;
    const safeIdx = Math.max(0, Math.min(enriched.length - 1, startIndex));
    await this.playAtQueueIndex(safeIdx);
  }

  async playAtQueueIndex(index) {
    if (!this.state.queue.length) return;
    const safeIdx = (index + this.state.queue.length) % this.state.queue.length;
    this.state.currentIndex = safeIdx;
    const track = this.currentTrack();
    if (!track) return;

    this.audioMain.pause();
    this.audioDirect.pause();
    this.state.isBuffering = true;
    this.state.isPlaying = false;
    this.state.positionMs = 0;
    this.state.durationMs = track.durationMs || 0;
    this.state.bufferedPositionMs = 0;
    this.state.bufferedFraction = track.sourceType === "local" || track.cachedKey ? 1 : 0;
    this.state.bufferedSegments = track.sourceType === "local" || track.cachedKey ? [[0, 1]] : [];
    this.state.playbackError = null;
    this.recoveryAttempted.delete(track.id);
    this._emit();

    const { url, isLocalOrCached } = await this._resolveBlobOrRemoteUrl(track);
    if (!url) {
      this.state.isBuffering = false;
      this.state.playbackError = `无法解析「${track.title}」的播放地址，请尝试切换音源或重试。`;
      this._emit();
      return;
    }

    // Prefer WebAudio engine for local/cached/Audius/Archive; radio streams use direct engine to avoid CORS silence
    const preferDirect = !isLocalOrCached && (track.isLiveStream || track.sourceType === "cn_catalog");
    this.state.useDirectEngine = preferDirect;
    const el = this.activeAudio();
    el.volume = this.state.volume;
    el.src = url;

    try {
      if (!preferDirect) this.ensureAudioGraph();
      await el.play();
      this.state.isPlaying = true;
      this.state.isBuffering = false;
      this._updateMediaSession(track);
      recordTrackPlay(track).catch(() => {});
      this._preResolveNext();
      this._emit();
    } catch (err) {
      // If CORS blocked on audioMain, seamlessly fail over to direct engine
      if (!preferDirect && !isLocalOrCached) {
        this.state.useDirectEngine = true;
        this.audioDirect.volume = this.state.volume;
        this.audioDirect.src = url;
        try {
          await this.audioDirect.play();
          this.state.isPlaying = true;
          this.state.isBuffering = false;
          this._updateMediaSession(track);
          recordTrackPlay(track).catch(() => {});
          this._preResolveNext();
          this._emit();
          return;
        } catch (_) {}
      }
      await this._attemptErrorRecovery(track, err);
    }
  }

  async _attemptErrorRecovery(track, err) {
    if (track && !track.cachedKey && track.sourceType !== "local" && !this.recoveryAttempted.has(track.id)) {
      this.recoveryAttempted.add(track.id);
      const fallbackUrl = await resolveFallbackPlayableUrl(track);
      if (fallbackUrl && fallbackUrl !== track._resolvedUrl) {
        track._resolvedUrl = fallbackUrl;
        this.state.useDirectEngine = true;
        this.audioDirect.volume = this.state.volume;
        this.audioDirect.src = fallbackUrl;
        try {
          await this.audioDirect.play();
          this.state.isPlaying = true;
          this.state.isBuffering = false;
          this.state.playbackError = null;
          this._emit();
          return;
        } catch (_) {}
      }
    }
    this.state.isBuffering = false;
    this.state.isPlaying = false;
    this.state.playbackError =
      err?.name === "NotAllowedError"
        ? "浏览器拦截了自动播放，请再次点击播放按钮。"
        : `「${track?.title || "曲目"}」音频流加载失败，可尝试切换音源或下一首。`;
    this._emit();
  }

  togglePlayPause() {
    const track = this.currentTrack();
    if (!track) return;
    const el = this.activeAudio();
    if (this.state.isPlaying) {
      el.pause();
      this.state.isPlaying = false;
      this._emit();
    } else {
      if (!el.src) {
        this.playAtQueueIndex(this.state.currentIndex);
        return;
      }
      if (!this.state.useDirectEngine) this.ensureAudioGraph();
      el.play()
        .then(() => {
          this.state.isPlaying = true;
          this.state.playbackError = null;
          this._emit();
        })
        .catch((err) => this._attemptErrorRecovery(track, err));
    }
  }

  skipNext(autoEnded = false) {
    if (!this.state.queue.length) return;
    if (autoEnded && this.state.sleepAfterCurrentTrack) {
      this.cancelSleepTimer();
      this.activeAudio().pause();
      this.state.isPlaying = false;
      this._emit();
      return;
    }
    if (autoEnded && this.state.repeatMode === 2) {
      this.seekTo(0);
      this.activeAudio().play().catch(() => {});
      return;
    }
    if (this.state.shuffleEnabled && this.state.queue.length > 1) {
      let idx = this.state.currentIndex;
      while (idx === this.state.currentIndex) {
        idx = Math.floor(Math.random() * this.state.queue.length);
      }
      this.playAtQueueIndex(idx);
      return;
    }
    if (autoEnded && this.state.repeatMode === 0 && this.state.currentIndex >= this.state.queue.length - 1) {
      this.state.isPlaying = false;
      this._emit();
      return;
    }
    this.playAtQueueIndex((this.state.currentIndex + 1) % this.state.queue.length);
  }

  skipPrevious() {
    if (!this.state.queue.length) return;
    if (this.state.positionMs > 3500) {
      this.seekTo(0);
      return;
    }
    this.playAtQueueIndex((this.state.currentIndex - 1 + this.state.queue.length) % this.state.queue.length);
  }

  seekTo(ms) {
    const el = this.activeAudio();
    const track = this.currentTrack();
    if (!track || track.isLiveStream) return;
    if (Number.isFinite(el.duration) && el.duration > 0) {
      el.currentTime = Math.max(0, Math.min(el.duration, ms / 1000));
      this.state.positionMs = Math.round(el.currentTime * 1000);
      this._emit();
    }
  }

  cycleRepeatMode() {
    this.state.repeatMode = (this.state.repeatMode + 1) % 3;
    savePreferences({ repeatMode: this.state.repeatMode });
    this._emit();
  }

  toggleShuffle() {
    this.state.shuffleEnabled = !this.state.shuffleEnabled;
    savePreferences({ shuffleEnabled: this.state.shuffleEnabled });
    this._emit();
  }

  playNext(track) {
    if (!this.state.queue.length) {
      this.playQueue([track], 0);
      return;
    }
    const existingIdx = this.state.queue.findIndex((t) => t.id === track.id);
    if (existingIdx === this.state.currentIndex) return;
    if (existingIdx >= 0) {
      this.state.queue.splice(existingIdx, 1);
      if (existingIdx < this.state.currentIndex) this.state.currentIndex -= 1;
    }
    this.state.queue.splice(this.state.currentIndex + 1, 0, { ...track });
    this._preResolveNext();
    this._emit();
  }

  addToQueue(track) {
    if (!this.state.queue.length) {
      this.playQueue([track], 0);
      return;
    }
    if (!this.state.queue.some((t) => t.id === track.id)) {
      this.state.queue.push({ ...track });
      this._emit();
    }
  }

  moveQueueItem(fromIdx, toIdx) {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= this.state.queue.length || toIdx >= this.state.queue.length) {
      return;
    }
    const curId = this.currentTrack()?.id;
    const [moved] = this.state.queue.splice(fromIdx, 1);
    this.state.queue.splice(toIdx, 0, moved);
    this.state.currentIndex = this.state.queue.findIndex((t) => t.id === curId);
    this._emit();
  }

  removeQueueItem(idx) {
    if (idx < 0 || idx >= this.state.queue.length) return;
    const removingCurrent = idx === this.state.currentIndex;
    this.state.queue.splice(idx, 1);
    if (!this.state.queue.length) {
      this.clearQueue();
      return;
    }
    if (idx < this.state.currentIndex) this.state.currentIndex -= 1;
    else if (this.state.currentIndex >= this.state.queue.length) this.state.currentIndex = 0;

    if (removingCurrent) this.playAtQueueIndex(this.state.currentIndex);
    else this._emit();
  }

  clearQueue() {
    this.audioMain.pause();
    this.audioDirect.pause();
    this.audioMain.removeAttribute("src");
    this.audioDirect.removeAttribute("src");
    this.state.queue = [];
    this.state.currentIndex = -1;
    this.state.isPlaying = false;
    this.state.isBuffering = false;
    this.state.positionMs = 0;
    this.state.durationMs = 0;
    this.state.bufferedFraction = 0;
    this.state.bufferedSegments = [];
    this._emit();
  }

  syncTrackUpdate(updatedTrack) {
    if (!updatedTrack) return;
    let changed = false;
    this.state.queue = this.state.queue.map((t) => {
      if (t.id === updatedTrack.id) {
        changed = true;
        return { ...t, ...updatedTrack };
      }
      return t;
    });
    if (changed) this._emit();
  }

  clearCachedFlagInQueue(trackIds) {
    const idSet = new Set(trackIds);
    this.state.queue = this.state.queue.map((t) =>
      idSet.has(t.id) ? { ...t, cachedKey: null, cachedBytes: 0 } : t
    );
    this._emit();
  }

  clearPlaybackError() {
    this.state.playbackError = null;
    this._emit();
  }

  // === Sleep Timer with 3-second linear fade-out ===
  setSleepTimerMinutes(minutes) {
    this.cancelSleepTimer();
    let remaining = Math.max(1, Math.round(minutes)) * 60;
    this.state.sleepTimerRemainingSec = remaining;
    this.state.sleepAfterCurrentTrack = false;
    this._emit();

    this.sleepInterval = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        this.activeAudio().pause();
        this.state.isPlaying = false;
        this.cancelSleepTimer();
        return;
      }
      if (remaining <= 3) {
        const factor = remaining / 3;
        this.audioMain.volume = this.state.volume * factor;
        this.audioDirect.volume = this.state.volume * factor;
      }
      this.state.sleepTimerRemainingSec = remaining;
      this._emit();
    }, 1000);
  }

  setSleepAfterCurrentTrack() {
    this.cancelSleepTimer();
    this.state.sleepAfterCurrentTrack = true;
    this._emit();
  }

  cancelSleepTimer() {
    if (this.sleepInterval) clearInterval(this.sleepInterval);
    this.sleepInterval = null;
    this.state.sleepTimerRemainingSec = null;
    this.state.sleepAfterCurrentTrack = false;
    this.audioMain.volume = this.state.volume;
    this.audioDirect.volume = this.state.volume;
    this._emit();
  }

  // === Internal Audio Event & Buffer Tracker ===
  _bindAudioEvents() {
    [this.audioMain, this.audioDirect].forEach((el) => {
      el.addEventListener("waiting", () => {
        if (el !== this.activeAudio()) return;
        this.state.isBuffering = true;
        this._emit();
      });
      el.addEventListener("playing", () => {
        if (el !== this.activeAudio()) return;
        this.state.isBuffering = false;
        this.state.isPlaying = true;
        this._emit();
      });
      el.addEventListener("pause", () => {
        if (el !== this.activeAudio()) return;
        this.state.isPlaying = false;
        this._emit();
      });
      el.addEventListener("ended", () => {
        if (el !== this.activeAudio()) return;
        this.skipNext(true);
      });
      el.addEventListener("error", () => {
        if (el !== this.activeAudio()) return;
        const track = this.currentTrack();
        if (track) this._attemptErrorRecovery(track, new Error("MediaError"));
      });
    });
  }

  _startTicker() {
    this.tickerTimer = setInterval(() => {
      const track = this.currentTrack();
      if (!track) return;
      const el = this.activeAudio();
      if (!this.state.isPlaying && !this.state.isBuffering) return;

      const durMs = Number.isFinite(el.duration) && el.duration > 0 ? Math.round(el.duration * 1000) : track.durationMs || 0;
      const posMs = Math.round((el.currentTime || 0) * 1000);

      let bufferedFraction = this.state.bufferedFraction;
      let bufferedSegments = this.state.bufferedSegments;
      let bufferedPositionMs = this.state.bufferedPositionMs;

      if (track.sourceType === "local" || track.cachedKey) {
        bufferedFraction = 1;
        bufferedSegments = [[0, 1]];
        bufferedPositionMs = durMs;
      } else if (durMs > 0 && el.buffered && el.buffered.length > 0) {
        const raw = [];
        let maxEnd = 0;
        for (let i = 0; i < el.buffered.length; i++) {
          const s = Math.max(0, Math.min(1, (el.buffered.start(i) * 1000) / durMs));
          const e = Math.max(0, Math.min(1, (el.buffered.end(i) * 1000) / durMs));
          if (e > maxEnd) maxEnd = e;
          raw.push([s, e]);
        }
        raw.sort((a, b) => a[0] - b[0]);
        const merged = [];
        for (const seg of raw) {
          const last = merged[merged.length - 1];
          if (last && seg[0] - last[1] <= 0.015) last[1] = Math.max(last[1], seg[1]);
          else merged.push([...seg]);
        }
        bufferedSegments = merged;
        bufferedFraction = maxEnd;
        bufferedPositionMs = Math.round(maxEnd * durMs);
      }

      this.state.positionMs = posMs;
      this.state.durationMs = durMs;
      this.state.bufferedPositionMs = bufferedPositionMs;
      this.state.bufferedFraction = bufferedFraction;
      this.state.bufferedSegments = bufferedSegments;
      this._emit();
    }, 200);
  }

  _updateMediaSession(track) {
    if (!("mediaSession" in navigator) || !track) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album || "清音 Web",
        artwork: [{ src: track.artworkUrl || DEFAULT_ARTWORK_URL, sizes: "512x512", type: "image/jpeg" }]
      });
      navigator.mediaSession.setActionHandler("play", () => this.togglePlayPause());
      navigator.mediaSession.setActionHandler("pause", () => this.togglePlayPause());
      navigator.mediaSession.setActionHandler("previoustrack", () => this.skipPrevious());
      navigator.mediaSession.setActionHandler("nexttrack", () => this.skipNext(false));
    } catch (_) {}
  }
}

// === Canvas Ambient Color Extractor (mirroring rememberAnimatedAmbientPalette) ===
export function extractAmbientPalette(artworkUrl) {
  const fallback = {
    primary: "#4E1625",
    secondary: "#1B1928",
    lyricGlowA: "#FF85A1",
    lyricGlowB: "#B5A8FF"
  };
  if (!artworkUrl) return Promise.resolve(fallback);

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = 24;
        c.height = 24;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        let r1 = 0, g1 = 0, b1 = 0, n1 = 0;
        let r2 = 0, g2 = 0, b2 = 0, n2 = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i], g = data[i + 1], b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          if (max - min > 28 && max > 40) {
            r1 += r; g1 += g; b1 += b; n1 += 1;
          } else {
            r2 += r; g2 += g; b2 += b; n2 += 1;
          }
        }
        const avg1 = n1 > 0 ? [r1 / n1, g1 / n1, b1 / n1] : [110, 32, 54];
        const avg2 = n2 > 0 ? [r2 / n2, g2 / n2, b2 / n2] : [27, 25, 40];
        const dark = (rgb, k) => `rgb(${Math.round(rgb[0] * k)}, ${Math.round(rgb[1] * k)}, ${Math.round(rgb[2] * k)})`;
        const pastel = (rgb) =>
          `rgb(${Math.round(rgb[0] * 0.55 + 115)}, ${Math.round(rgb[1] * 0.55 + 115)}, ${Math.round(rgb[2] * 0.55 + 115)})`;
        resolve({
          primary: dark(avg1, 0.52),
          secondary: dark(avg2, 0.42),
          lyricGlowA: pastel(avg1),
          lyricGlowB: pastel(avg2)
        });
      } catch (_) {
        resolve(fallback);
      }
    };
    img.onerror = () => resolve(fallback);
    img.src = artworkUrl;
  });
}
