(() => {
  const STORAGE_KEY = "xiaolong-theme";
  const header = document.getElementById("siteHeader");
  const themeToggle = document.getElementById("themeToggle");
  const themeLabel = document.getElementById("themeLabel");

  function applyTheme(mode) {
    const isDark = mode === "dark";
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    if (themeToggle) themeToggle.checked = isDark;
    if (themeLabel) themeLabel.textContent = isDark ? "深色" : "浅色";
  }

  const savedTheme = localStorage.getItem(STORAGE_KEY);
  const initialTheme = savedTheme || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  applyTheme(initialTheme);

  if (themeToggle) {
    themeToggle.addEventListener("change", () => {
      const next = themeToggle.checked ? "dark" : "light";
      localStorage.setItem(STORAGE_KEY, next);
      applyTheme(next);
    });
  }

  function updateHeaderScroll() {
    if (!header) return;
    header.classList.toggle("is-scrolled", window.scrollY > 18);
  }
  updateHeaderScroll();
  window.addEventListener("scroll", updateHeaderScroll, { passive: true });

  // Interactive Hero QingYin Audio Preview (Web Audio gentle chord loop)
  const playBtn = document.getElementById("heroPlayBtn");
  const playText = document.getElementById("heroPlayText");
  const discWrap = document.getElementById("heroDiscWrap");
  const canvas = document.getElementById("heroWave");
  const ctx2d = canvas ? canvas.getContext("2d") : null;

  let audioCtx = null;
  let analyser = null;
  let masterGain = null;
  let loopTimer = null;
  let rafId = null;
  let isPlaying = false;
  let stepIndex = 0;

  // Warm Lo-Fi chord progression (Fmaj7 -> Em7 -> Dm7 -> Cmaj7)
  const chords = [
    [174.61, 220.0, 261.63, 329.63],
    [164.81, 196.0, 246.94, 293.66],
    [146.83, 174.61, 220.0, 261.63],
    [130.81, 196.0, 246.94, 329.63]
  ];
  const melody = [523.25, 493.88, 440.0, 392.0, 440.0, 523.25, 587.33, 523.25];

  function playStep() {
    if (!audioCtx || !masterGain || !isPlaying) return;
    const now = audioCtx.currentTime;
    const chord = chords[stepIndex % chords.length];

    chord.forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const filter = audioCtx.createBiquadFilter();
      osc.type = idx === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(freq, now);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(920, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(idx === 0 ? 0.14 : 0.065, now + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.9);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);
      osc.start(now);
      osc.stop(now + 1.95);
    });

    // Bell melody notes
    [0, 0.9].forEach((offset, i) => {
      const mFreq = melody[(stepIndex * 2 + i) % melody.length];
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(mFreq, now + offset);

      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.07, now + offset + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.85);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.9);
    });

    stepIndex += 1;
  }

  function drawIdleWave() {
    if (!ctx2d || !canvas) return;
    const { width, height } = canvas;
    ctx2d.clearRect(0, 0, width, height);
    const bars = 42;
    const gap = 5;
    const barW = (width - gap * (bars - 1)) / bars;
    for (let i = 0; i < bars; i++) {
      const norm = Math.sin((i / bars) * Math.PI) * 0.55 + 0.18;
      const h = Math.max(6, height * norm * (0.4 + 0.3 * Math.cos(i * 0.8)));
      const x = i * (barW + gap);
      const y = (height - h) / 2;
      ctx2d.fillStyle = "rgba(255, 255, 255, 0.22)";
      ctx2d.beginPath();
      ctx2d.roundRect(x, y, barW, h, 4);
      ctx2d.fill();
    }
  }

  function drawLiveWave() {
    if (!ctx2d || !canvas || !analyser || !isPlaying) return;
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);

    const { width, height } = canvas;
    ctx2d.clearRect(0, 0, width, height);
    const bars = 42;
    const gap = 5;
    const barW = (width - gap * (bars - 1)) / bars;

    for (let i = 0; i < bars; i++) {
      const bin = Math.min(data.length - 1, Math.floor(i * 1.4) + 1);
      const val = data[bin] / 255;
      const h = Math.max(6, val * (height - 4));
      const x = i * (barW + gap);
      const y = (height - h) / 2;
      ctx2d.fillStyle = i % 3 === 0 ? "rgba(255, 55, 95, 0.95)" : "rgba(255, 255, 255, 0.72)";
      ctx2d.beginPath();
      ctx2d.roundRect(x, y, barW, h, 4);
      ctx2d.fill();
    }
    rafId = requestAnimationFrame(drawLiveWave);
  }

  function stopPreview() {
    isPlaying = false;
    if (loopTimer) clearInterval(loopTimer);
    loopTimer = null;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    if (masterGain && audioCtx) {
      masterGain.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.08);
    }
    if (playBtn) playBtn.classList.remove("is-playing");
    if (playText) playText.textContent = "点击试听";
    if (discWrap) discWrap.classList.remove("is-playing");
    drawIdleWave();
  }

  async function startPreview() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) {
      audioCtx = new AudioCtx();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      masterGain = audioCtx.createGain();
      masterGain.gain.value = 0.85;
      masterGain.connect(analyser);
      analyser.connect(audioCtx.destination);
    }
    if (audioCtx.state === "suspended") {
      await audioCtx.resume();
    }
    masterGain.gain.setTargetAtTime(0.85, audioCtx.currentTime, 0.05);
    isPlaying = true;
    if (playBtn) playBtn.classList.add("is-playing");
    if (playText) playText.textContent = "暂停试听";
    if (discWrap) discWrap.classList.add("is-playing");

    playStep();
    loopTimer = setInterval(playStep, 1800);
    drawLiveWave();
  }

  drawIdleWave();

  if (playBtn) {
    playBtn.addEventListener("click", () => {
      if (isPlaying) {
        stopPreview();
      } else {
        startPreview();
      }
    });
  }
})();
