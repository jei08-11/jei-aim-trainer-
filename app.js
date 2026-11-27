(() => {
  "use strict";

  // ========== STATE ==========
  const state = {
    screen: "loading",
    mode: null,
    running: false,
    paused: false,
    score: 0,
    hits: 0,
    shots: 0,
    timeLeft: 60,
    targets: [],
    particles: [],
    lastSpawn: 0,
    reactionStart: 0,
    reactionTimes: [],
    settings: {
      sensitivity: 1.0,
      targetSize: 1.0,
      speed: 1.0,
      duration: 60,
      crosshair: true,
      haptic: true
    },
    stats: {
      totalHits: 0,
      bestAccuracy: 0,
      bestScore: 0,
      reactionSum: 0,
      reactionCount: 0,
      history: []
    }
  };

  // ========== DOM ==========
  const $ = (id) => document.getElementById(id);
  const canvas = $("game-canvas");
  const ctx = canvas.getContext("2d", { alpha: false });

  // ========== LOAD SETTINGS & STATS ==========
  function loadData() {
    try {
      const s = localStorage.getItem("jei_settings");
      if (s) Object.assign(state.settings, JSON.parse(s));
      const st = localStorage.getItem("jei_stats");
      if (st) Object.assign(state.stats, JSON.parse(st));
    } catch (e) {}
  }

  function saveSettings() {
    localStorage.setItem("jei_settings", JSON.stringify(state.settings));
  }

  function saveStats() {
    localStorage.setItem("jei_stats", JSON.stringify(state.stats));
  }

  // ========== UI HELPERS ==========
  function showScreen(id) {
    document.querySelectorAll(".screen").forEach(s => s.classList.add("hidden"));
    $(id).classList.remove("hidden");
    state.screen = id;
  }

  function updateSettingsUI() {
    $("sens-slider").value = state.settings.sensitivity;
    $("sens-value").textContent = state.settings.sensitivity.toFixed(2);
    $("size-slider").value = state.settings.targetSize;
    $("size-value").textContent = state.settings.targetSize.toFixed(1) + "x";
    $("speed-slider").value = state.settings.speed;
    $("speed-value").textContent = state.settings.speed.toFixed(1) + "x";
    $("duration-slider").value = state.settings.duration;
    $("duration-value").textContent = state.settings.duration + "s";
    $("crosshair-toggle").checked = state.settings.crosshair;
    $("haptic-toggle").checked = state.settings.haptic;
  }

  function updateStatsUI() {
    $("total-hits").textContent = state.stats.totalHits;
    $("best-accuracy").textContent = state.stats.bestAccuracy + "%";
    $("best-score").textContent = state.stats.bestScore;
    if (state.stats.reactionCount > 0) {
      const avg = Math.round(state.stats.reactionSum / state.stats.reactionCount);
      $("avg-reaction").textContent = avg + "ms";
    } else {
      $("avg-reaction").textContent = "—";
    }

    const list = $("history-list");
    list.innerHTML = "";
    if (state.stats.history.length === 0) {
      list.innerHTML = '<div style="color:#555;text-align:center;padding:20px;">Sin partidas aún</div>';
      return;
    }
    state.stats.history.slice(0, 15).forEach(h => {
      const div = document.createElement("div");
      div.className = "history-item";
      div.innerHTML = `
        <span class="mode-tag">${h.mode.toUpperCase()}</span>
        <span>Score: <strong>${h.score}</strong></span>
        <span>${h.accuracy}%</span>
        <span style="color:#666;font-size:11px">${h.date}</span>
      `;
      list.appendChild(div);
    });
  }

  // ========== CANVAS RESIZE ==========
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    canvas.style.width = window.innerWidth + "px";
    canvas.style.height = window.innerHeight + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // ========== TARGET CLASS ==========
  class Target {
    constructor(x, y, r, mode) {
      this.x = x;
      this.y = y;
      this.r = r;
      this.mode = mode;
      this.alive = true;
      this.spawnTime = performance.now();
      this.hit = false;

      // Movement
      this.vx = 0;
      this.vy = 0;
      if (mode === "tracking") {
        const angle = Math.random() * Math.PI * 2;
        const spd = (80 + Math.random() * 120) * state.settings.speed;
        this.vx = Math.cos(angle) * spd;
        this.vy = Math.sin(angle) * spd;
      }

      // Flick / Gridshot: slight pulse
      this.pulse = 0;
    }

    update(dt) {
      if (this.mode === "tracking") {
        this.x += this.vx * dt;
        this.y += this.vy * dt;

        const margin = this.r + 10;
        if (this.x < margin || this.x > window.innerWidth - margin) this.vx *= -1;
        if (this.y < margin + 40 || this.y > window.innerHeight - margin) this.vy *= -1;
        this.x = Math.max(margin, Math.min(window.innerWidth - margin, this.x));
        this.y = Math.max(margin + 40, Math.min(window.innerHeight - margin, this.y));
      }

      this.pulse += dt * 4;
    }

    draw(ctx) {
      const pulseScale = 1 + Math.sin(this.pulse) * 0.04;
      const r = this.r * pulseScale;

      // Outer glow
      ctx.beginPath();
      ctx.arc(this.x, this.y, r + 6, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 42, 42, 0.15)";
      ctx.fill();

      // Main circle
      const grad = ctx.createRadialGradient(this.x - r * 0.3, this.y - r * 0.3, 0, this.x, this.y, r);
      grad.addColorStop(0, "#ff5555");
      grad.addColorStop(0.7, "#ff2a2a");
      grad.addColorStop(1, "#aa1111");
      ctx.beginPath();
      ctx.arc(this.x, this.y, r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      // Inner ring
      ctx.beginPath();
      ctx.arc(this.x, this.y, r * 0.45, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.7)";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Center dot
      ctx.beginPath();
      ctx.arc(this.x, this.y, 3, 0, Math.PI * 2);
      ctx.fillStyle = "#fff";
      ctx.fill();
    }

    contains(px, py) {
      const dx = px - this.x;
      const dy = py - this.y;
      return dx * dx + dy * dy <= this.r * this.r;
    }
  }

  // ========== PARTICLES ==========
  function spawnHitParticles(x, y) {
    for (let i = 0; i < 8; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 60 + Math.random() * 140;
      state.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.4 + Math.random() * 0.3,
        maxLife: 0.7,
        size: 2 + Math.random() * 3
      });
    }
  }

  // ========== GAME LOGIC ==========
  function getBaseRadius() {
    const base = Math.min(window.innerWidth, window.innerHeight) * 0.04;
    return Math.max(18, base * state.settings.targetSize);
  }

  function spawnTarget() {
    const r = getBaseRadius();
    const margin = r + 20;
    let x, y;

    if (state.mode === "precision") {
      // Smaller targets
      const pr = r * 0.55;
      x = margin + Math.random() * (window.innerWidth - margin * 2);
      y = margin + 50 + Math.random() * (window.innerHeight - margin * 2 - 50);
      state.targets.push(new Target(x, y, pr, "precision"));
    } else if (state.mode === "gridshot") {
      // 3 targets at once if less than 3
      while (state.targets.length < 3) {
        x = margin + Math.random() * (window.innerWidth - margin * 2);
        y = margin + 50 + Math.random() * (window.innerHeight - margin * 2 - 50);
        // Avoid overlapping too much
        let ok = true;
        for (const t of state.targets) {
          if (Math.hypot(t.x - x, t.y - y) < r * 2.5) { ok = false; break; }
        }
        if (ok) state.targets.push(new Target(x, y, r * 0.9, "gridshot"));
        else break;
      }
    } else if (state.mode === "reaction") {
      if (state.targets.length === 0) {
        x = margin + Math.random() * (window.innerWidth - margin * 2);
        y = margin + 50 + Math.random() * (window.innerHeight - margin * 2 - 50);
        state.targets.push(new Target(x, y, r, "reaction"));
        state.reactionStart = performance.now();
      }
    } else {
      // Flick / Tracking
      x = margin + Math.random() * (window.innerWidth - margin * 2);
      y = margin + 50 + Math.random() * (window.innerHeight - margin * 2 - 50);
      state.targets.push(new Target(x, y, r, state.mode));
    }
  }

  function startGame(mode) {
    state.mode = mode;
    state.running = true;
    state.paused = false;
    state.score = 0;
    state.hits = 0;
    state.shots = 0;
    state.timeLeft = state.settings.duration;
    state.targets = [];
    state.particles = [];
    state.reactionTimes = [];
    state.lastSpawn = 0;

    showScreen("game-screen");
    $("overlay").classList.add("hidden");
    $("hud-mode").textContent = mode.toUpperCase();
    updateHUD();
    resize();
    spawnTarget();
    if (state.mode === "gridshot") {
      spawnTarget();
      spawnTarget();
    }
    requestAnimationFrame(loop);
  }

  function endGame() {
    state.running = false;
    const accuracy = state.shots > 0 ? Math.round((state.hits / state.shots) * 100) : 0;

    // Update global stats
    state.stats.totalHits += state.hits;
    if (accuracy > state.stats.bestAccuracy) state.stats.bestAccuracy = accuracy;
    if (state.score > state.stats.bestScore) state.stats.bestScore = state.score;

    if (state.mode === "reaction" && state.reactionTimes.length > 0) {
      const sum = state.reactionTimes.reduce((a, b) => a + b, 0);
      state.stats.reactionSum += sum;
      state.stats.reactionCount += state.reactionTimes.length;
    }

    const now = new Date();
    state.stats.history.unshift({
      mode: state.mode,
      score: state.score,
      accuracy,
      hits: state.hits,
      shots: state.shots,
      date: now.toLocaleDateString("es-ES", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
    });
    if (state.stats.history.length > 30) state.stats.history.pop();
    saveStats();

    // Show results
    $("overlay-title").textContent = "RESULTADOS";
    let extra = "";
    if (state.mode === "reaction" && state.reactionTimes.length > 0) {
      const avg = Math.round(state.reactionTimes.reduce((a, b) => a + b, 0) / state.reactionTimes.length);
      extra = `<br>Reacción media: <strong>${avg} ms</strong>`;
    }
    $("overlay-stats").innerHTML = `
      Puntuación: <strong>${state.score}</strong><br>
      Aciertos: <strong>${state.hits}</strong> / ${state.shots}<br>
      Precisión: <strong>${accuracy}%</strong>${extra}
    `;
    $("btn-resume").classList.add("hidden");
    $("overlay").classList.remove("hidden");
  }

  function updateHUD() {
    $("hud-score").textContent = state.score;
    $("hud-hits").textContent = state.hits;
    $("hud-shots").textContent = state.shots;
    $("hud-time").textContent = Math.ceil(state.timeLeft);
    const acc = state.shots > 0 ? Math.round((state.hits / state.shots) * 100) : 100;
    $("hud-accuracy").textContent = acc + "%";
  }

  // ========== INPUT ==========
  function handleTap(x, y) {
    if (!state.running || state.paused) return;

    state.shots++;
    let hit = false;

    for (let i = state.targets.length - 1; i >= 0; i--) {
      const t = state.targets[i];
      if (t.contains(x, y)) {
        hit = true;
        state.hits++;
        state.score += 100 + Math.floor((1 - t.r / 60) * 50); // bonus for smaller

        if (state.mode === "reaction") {
          const rt = performance.now() - state.reactionStart;
          state.reactionTimes.push(rt);
          state.score += Math.max(0, 300 - Math.floor(rt / 2));
        }

        spawnHitParticles(t.x, t.y);
        state.targets.splice(i, 1);

        if (state.settings.haptic && navigator.vibrate) {
          navigator.vibrate(15);
        }
        break;
      }
    }

    if (!hit) {
      state.score = Math.max(0, state.score - 20);
    }

    updateHUD();

    // Respawn logic
    if (state.mode === "flick" || state.mode === "precision") {
      if (state.targets.length === 0) spawnTarget();
    } else if (state.mode === "tracking") {
      if (state.targets.length === 0) spawnTarget();
    } else if (state.mode === "gridshot") {
      if (state.targets.length < 3) spawnTarget();
    } else if (state.mode === "reaction") {
      // Delay before next
      setTimeout(() => {
        if (state.running && !state.paused && state.targets.length === 0) {
          spawnTarget();
        }
      }, 400 + Math.random() * 800);
    }
  }

  // ========== RENDER LOOP ==========
  let lastTime = 0;
  function loop(timestamp) {
    if (!state.running) return;
    if (state.paused) {
      requestAnimationFrame(loop);
      return;
    }

    const dt = Math.min((timestamp - lastTime) / 1000, 0.05);
    lastTime = timestamp;

    // Timer
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      endGame();
      return;
    }

    // Update targets
    state.targets.forEach(t => t.update(dt));

    // Update particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }

    // Tracking: keep one target
    if (state.mode === "tracking" && state.targets.length === 0) {
      spawnTarget();
    }

    // Draw
    draw();

    updateHUD();
    requestAnimationFrame(loop);
  }

  function draw() {
    const w = window.innerWidth;
    const h = window.innerHeight;

    // Background
    ctx.fillStyle = "#0d0d0d";
    ctx.fillRect(0, 0, w, h);

    // Subtle grid
    ctx.strokeStyle = "rgba(255,255,255,0.03)";
    ctx.lineWidth = 1;
    const grid = 60;
    for (let x = 0; x < w; x += grid) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += grid) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Targets
    state.targets.forEach(t => t.draw(ctx));

    // Particles
    state.particles.forEach(p => {
      const alpha = p.life / p.maxLife;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 80, 80, ${alpha})`;
      ctx.fill();
    });

    // Crosshair
    if (state.settings.crosshair) {
      const cx = w / 2;
      const cy = h / 2;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy);
      ctx.lineTo(cx + 12, cy);
      ctx.moveTo(cx, cy - 12);
      ctx.lineTo(cx, cy + 12);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 3, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 42, 42, 0.6)";
      ctx.fill();
    }
  }

  // ========== EVENT LISTENERS ==========
  function initEvents() {
    // Mode buttons
    document.querySelectorAll(".mode-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        startGame(btn.dataset.mode);
      });
    });

    // Navigation
    $("btn-settings").addEventListener("click", () => {
      updateSettingsUI();
      showScreen("settings-screen");
    });

    $("btn-stats").addEventListener("click", () => {
      updateStatsUI();
      showScreen("stats-screen");
    });

    document.querySelectorAll("[data-back]").forEach(btn => {
      btn.addEventListener("click", () => showScreen("main-menu"));
    });

    // Settings sliders
    $("sens-slider").addEventListener("input", e => {
      state.settings.sensitivity = parseFloat(e.target.value);
      $("sens-value").textContent = state.settings.sensitivity.toFixed(2);
      saveSettings();
    });
    $("size-slider").addEventListener("input", e => {
      state.settings.targetSize = parseFloat(e.target.value);
      $("size-value").textContent = state.settings.targetSize.toFixed(1) + "x";
      saveSettings();
    });
    $("speed-slider").addEventListener("input", e => {
      state.settings.speed = parseFloat(e.target.value);
      $("speed-value").textContent = state.settings.speed.toFixed(1) + "x";
      saveSettings();
    });
    $("duration-slider").addEventListener("input", e => {
      state.settings.duration = parseInt(e.target.value);
      $("duration-value").textContent = state.settings.duration + "s";
      saveSettings();
    });
    $("crosshair-toggle").addEventListener("change", e => {
      state.settings.crosshair = e.target.checked;
      saveSettings();
    });
    $("haptic-toggle").addEventListener("change", e => {
      state.settings.haptic = e.target.checked;
      saveSettings();
    });

    $("btn-reset-settings").addEventListener("click", () => {
      state.settings = {
        sensitivity: 1.0,
        targetSize: 1.0,
        speed: 1.0,
        duration: 60,
        crosshair: true,
        haptic: true
      };
      saveSettings();
      updateSettingsUI();
    });

    $("btn-clear-stats").addEventListener("click", () => {
      if (confirm("¿Borrar todas las estadísticas?")) {
        state.stats = {
          totalHits: 0,
          bestAccuracy: 0,
          bestScore: 0,
          reactionSum: 0,
          reactionCount: 0,
          history: []
        };
        saveStats();
        updateStatsUI();
      }
    });

    // Pause / Overlay
    $("btn-pause").addEventListener("click", () => {
      if (!state.running) return;
      state.paused = true;
      $("overlay-title").textContent = "PAUSA";
      $("overlay-stats").innerHTML = `
        Puntuación actual: <strong>${state.score}</strong><br>
        Aciertos: <strong>${state.hits}</strong> / ${state.shots}
      `;
      $("btn-resume").classList.remove("hidden");
      $("overlay").classList.remove("hidden");
    });

    $("btn-resume").addEventListener("click", () => {
      state.paused = false;
      $("overlay").classList.add("hidden");
      lastTime = performance.now();
    });

    $("btn-restart").addEventListener("click", () => {
      $("overlay").classList.add("hidden");
      startGame(state.mode);
    });

    $("btn-quit").addEventListener("click", () => {
      state.running = false;
      $("overlay").classList.add("hidden");
      showScreen("main-menu");
    });

    // Touch / Click on canvas
    function getPos(e) {
      const rect = canvas.getBoundingClientRect();
      if (e.touches && e.touches.length) {
        return {
          x: e.touches[0].clientX - rect.left,
          y: e.touches[0].clientY - rect.top
        };
      }
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top
      };
    }

    canvas.addEventListener("touchstart", e => {
      e.preventDefault();
      const pos = getPos(e);
      handleTap(pos.x, pos.y);
    }, { passive: false });

    canvas.addEventListener("mousedown", e => {
      const pos = getPos(e);
      handleTap(pos.x, pos.y);
    });

    // Resize
    window.addEventListener("resize", () => {
      if (state.screen === "game-screen") resize();
    });

    // Prevent context menu
    window.addEventListener("contextmenu", e => e.preventDefault());
  }

  // ========== START ==========
  function init() {
    loadData();
    initEvents();

    // Fake loading
    setTimeout(() => {
      $("loading-screen").classList.add("hidden");
      showScreen("main-menu");
    }, 1300);
  }

  // Lock orientation if possible
  if (screen.orientation && screen.orientation.lock) {
    screen.orientation.lock("landscape").catch(() => {});
  }

  // Service Worker for offline
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  init();
})();
