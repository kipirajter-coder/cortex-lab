(function () {
  "use strict";

  const DATA = window.CORTEX_DATA;
  const GEN = window.CORTEX_GEN;
  const STORAGE_KEY = "cortex_v3_state";
  const SEEN_KEY = "cortex_v3_seen";
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;

  function hasCloudStorage() {
    return !!(tg && tg.CloudStorage && tg.isVersionAtLeast && tg.isVersionAtLeast("6.9"));
  }

  const DEFAULT_STATE = {
    onboarded: false,
    soundEnabled: true,
    nbackLevel: 2,
    streak: 0,
    lastDailyDate: "",
    sparks: 10,
    freezes: 0,
    unlockedArt: [],
    dailyNodes: {
      date: "",
      completed: []
    },
    dailyResult: null, // { date, pattern: [bool..], score, total }
    checkin: {
      sleepBucket: "6-7", // "<6" | "6-7" | "7-8" | "8+"
      screenBucket: "1-2", // "<1" | "1-2" | "3+"
      workout: false,
      creatine: false
    },
    xp: {
      calc: 0,
      fact: 0,
      speech: 0,
      focus: 0,
      speed: 0
    },
    pvtHistory: [], // { ts, medianMs, lapses, sleepBucket, screenBucket }
    matrixAttempts: 0
  };

  let state = loadLocalState();
  let seenIds = loadSeenIds();
  let currentTab = "today";
  let scienceFilter = "all";
  let pvtChartMode = "all"; // "all" | "scroll"
  let activeTimers = [];
  let audioCtx = null;

  // --- Date Helpers ---
  function todayKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function dayNumber() {
    return Math.floor(Date.now() / 86400000) - 20400;
  }

  function daysBetween(dateStrA, dateStrB) {
    if (!dateStrA || !dateStrB) return 999;
    const [ay, am, ad] = dateStrA.split("-").map(Number);
    const [by, bm, bd] = dateStrB.split("-").map(Number);
    const utcA = Date.UTC(ay, am - 1, ad);
    const utcB = Date.UTC(by, bm - 1, bd);
    return Math.round((utcB - utcA) / 86400000);
  }

  function ensureTodayNodes() {
    const today = todayKey();
    if (!state.dailyNodes || state.dailyNodes.date !== today) {
      state.dailyNodes = { date: today, completed: [] };
    }
    if (!Array.isArray(state.dailyNodes.completed)) {
      state.dailyNodes.completed = [];
    }
  }

  // --- Audio & Haptics ---
  function getAudioCtx() {
    if (!state.soundEnabled) return null;
    try {
      if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) audioCtx = new Ctx();
      }
      if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
      return audioCtx;
    } catch (_) {
      return null;
    }
  }

  function playTone(freq, ms, type, gainPeak, delaySec) {
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || "sine";
      osc.frequency.value = freq;
      const start = ctx.currentTime + (delaySec || 0);
      const peak = gainPeak || 0.1;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + ms / 1000);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + ms / 1000 + 0.025);
    } catch (_) {}
  }

  function sfx(kind, combo) {
    if (!state.soundEnabled) return;
    if (kind === "tap") {
      playTone(420, 32, "sine", 0.055, 0);
    } else if (kind === "ok") {
      const step = Math.min(Math.max(0, (combo || 1) - 1), 8);
      const root = 440 * Math.pow(1.05946, step);
      playTone(root, 75, "triangle", 0.09, 0);
      playTone(root * 1.26, 125, "sine", 0.11, 0.055);
    } else if (kind === "err") {
      playTone(195, 95, "triangle", 0.09, 0);
      playTone(145, 130, "triangle", 0.08, 0.07);
    } else if (kind === "win") {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        playTone(f, 110, "sine", 0.1, i * 0.07);
      });
    } else if (kind === "chest") {
      [440, 554.37, 659.25, 880, 1108.73].forEach((f, i) => {
        playTone(f, 130, "triangle", 0.11, i * 0.075);
      });
    }
  }

  function speakLetter(letter, freq) {
    if (!state.soundEnabled) return;
    playTone(freq, 200, "triangle", 0.1, 0);
    try {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(letter);
        u.lang = "en-US";
        u.rate = 1.15;
        u.volume = 0.75;
        window.speechSynthesis.speak(u);
      }
    } catch (_) {}
  }

  function haptic(type) {
    try {
      if (tg && tg.HapticFeedback) {
        if (type === "success" || type === "error" || type === "warning") {
          tg.HapticFeedback.notificationOccurred(type);
        } else {
          tg.HapticFeedback.impactOccurred(type || "light");
        }
      }
    } catch (_) {}
  }

  // --- Persistence ---
  function totalXp(st) {
    const xp = (st && st.xp) || {};
    return (xp.calc || 0) + (xp.fact || 0) + (xp.speech || 0) + (xp.focus || 0) + (xp.speed || 0);
  }

  function migrateOldSkillsToXp(skills) {
    const out = Object.assign({}, DEFAULT_STATE.xp);
    if (!skills) return out;
    Object.keys(out).forEach((k) => {
      const old = Number(skills[k]) || 25;
      out[k] = old > 25 ? (old - 25) * 4 : 0;
    });
    return out;
  }

  function mergeState(parsed) {
    const p = parsed || {};
    const xp = p.xp
      ? Object.assign({}, DEFAULT_STATE.xp, p.xp)
      : migrateOldSkillsToXp(p.skills);
    const dn = p.dailyNodes && typeof p.dailyNodes === "object"
      ? { date: String(p.dailyNodes.date || ""), completed: Array.isArray(p.dailyNodes.completed) ? p.dailyNodes.completed.slice() : [] }
      : { date: "", completed: [] };

    return {
      onboarded: !!p.onboarded,
      soundEnabled: p.soundEnabled !== undefined ? !!p.soundEnabled : true,
      nbackLevel: Math.max(1, Math.min(4, Number(p.nbackLevel) || 2)),
      streak: Math.max(0, Number(p.streak) || 0),
      lastDailyDate: String(p.lastDailyDate || ""),
      sparks: p.sparks !== undefined ? Math.max(0, Number(p.sparks) || 0) : DEFAULT_STATE.sparks,
      freezes: Math.max(0, Math.min(2, Number(p.freezes) || 0)),
      unlockedArt: Array.isArray(p.unlockedArt) ? Array.from(new Set(p.unlockedArt)).slice(0, 8) : [],
      dailyNodes: dn,
      dailyResult: p.dailyResult || null,
      checkin: Object.assign({}, DEFAULT_STATE.checkin, p.checkin || {}),
      xp,
      pvtHistory: Array.isArray(p.pvtHistory) ? p.pvtHistory : [],
      matrixAttempts: Number(p.matrixAttempts) || 0
    };
  }

  function loadLocalState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return mergeState(JSON.parse(raw));
    } catch (_) {}
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }

  function loadSeenIds() {
    try {
      const raw = localStorage.getItem(SEEN_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr;
      }
    } catch (_) {}
    return [];
  }

  function saveSeenIds() {
    try {
      const trimmed = seenIds.slice(-45);
      localStorage.setItem(SEEN_KEY, JSON.stringify(trimmed));
      if (hasCloudStorage()) {
        tg.CloudStorage.setItem(SEEN_KEY, JSON.stringify(trimmed));
      }
    } catch (_) {}
  }

  function markSeen(id) {
    if (!id) return;
    if (!seenIds.includes(id)) {
      seenIds.push(id);
      if (seenIds.length > 45) seenIds = seenIds.slice(-45);
      saveSeenIds();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      if (hasCloudStorage()) {
        const cloudCopy = JSON.parse(JSON.stringify(state));
        let payload = JSON.stringify(cloudCopy);
        if (payload.length >= 3800 && cloudCopy.pvtHistory.length > 45) {
          cloudCopy.pvtHistory = cloudCopy.pvtHistory.slice(-45);
          payload = JSON.stringify(cloudCopy);
        }
        while (payload.length >= 3800 && cloudCopy.pvtHistory.length > 15) {
          cloudCopy.pvtHistory = cloudCopy.pvtHistory.slice(10);
          payload = JSON.stringify(cloudCopy);
        }
        tg.CloudStorage.setItem(STORAGE_KEY, payload);
      }
    } catch (_) {}
  }

  function syncCloud() {
    if (!hasCloudStorage()) return;
    try {
      tg.CloudStorage.getItem(STORAGE_KEY, (err, val) => {
        if (err || !val) return;
        try {
          const cloud = mergeState(JSON.parse(val));
          const cloudBetter =
            cloud.pvtHistory.length > state.pvtHistory.length ||
            totalXp(cloud) > totalXp(state) ||
            cloud.streak > state.streak ||
            cloud.unlockedArt.length > state.unlockedArt.length ||
            (!state.onboarded && cloud.onboarded);
          if (cloudBetter) {
            state = cloud;
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
            render();
          }
        } catch (_) {}
      });
      tg.CloudStorage.getItem(SEEN_KEY, (err, val) => {
        if (err || !val) return;
        try {
          const arr = JSON.parse(val);
          if (Array.isArray(arr) && arr.length > seenIds.length) {
            seenIds = arr;
            localStorage.setItem(SEEN_KEY, JSON.stringify(seenIds));
          }
        } catch (_) {}
      });
    } catch (_) {}
  }

  function pickUnseen(pool, count) {
    const fresh = pool.filter((item) => !seenIds.includes(item.id));
    if (fresh.length >= count) {
      return fresh.slice().sort(() => Math.random() - 0.5).slice(0, count);
    }
    const poolIds = new Set(pool.map((x) => x.id));
    seenIds = seenIds.filter((id) => !poolIds.has(id));
    saveSeenIds();
    return pool.slice().sort(() => Math.random() - 0.5).slice(0, count);
  }

  // --- Economy: XP, Levels, Streaks, Chest & Nodes ---
  function getLevelInfo(xpVal) {
    let rem = Math.max(0, Math.floor(Number(xpVal) || 0));
    let level = 1;
    let need = 50;
    while (rem >= need && level < 50) {
      rem -= need;
      level += 1;
      need = 50 * level;
    }
    return {
      level,
      cur: rem,
      need,
      pct: Math.min(100, Math.round((rem / need) * 100))
    };
  }

  function awardStepXp(trackKey, ok, comboCount) {
    const key = state.xp[trackKey] !== undefined ? trackKey : "calc";
    const prevLvl = getLevelInfo(state.xp[key]).level;
    const bonus = ok ? Math.min(Math.max(0, (comboCount || 1) - 1), 4) * 2 : 0;
    const gain = ok ? 10 + bonus : 3;
    state.xp[key] = (state.xp[key] || 0) + gain;
    saveState();
    const newLvl = getLevelInfo(state.xp[key]).level;
    return { gain, levelUp: newLvl > prevLvl ? newLvl : 0 };
  }

  function awardBonusXp(trackKey, amount) {
    const key = state.xp[trackKey] !== undefined ? trackKey : "focus";
    state.xp[key] = (state.xp[key] || 0) + Math.max(0, Math.floor(amount || 0));
    saveState();
  }

  function markDailyActivity() {
    const today = todayKey();
    if (!state.lastDailyDate) {
      state.streak = 1;
    } else if (state.lastDailyDate === today) {
      state.streak = Math.max(1, state.streak);
    } else {
      const diff = daysBetween(state.lastDailyDate, today);
      if (diff === 1) {
        state.streak += 1;
      } else if (diff === 2 && state.freezes > 0) {
        state.freezes -= 1;
        state.streak += 1;
        showToast("Заморозка спасла серию дней!");
      } else {
        state.streak = 1;
      }
    }
    state.lastDailyDate = today;
    saveState();
  }

  function completeDailyNode(nodeIdx) {
    ensureTodayNodes();
    if (!state.dailyNodes.completed.includes(nodeIdx)) {
      state.dailyNodes.completed.push(nodeIdx);
    }
    markDailyActivity();
    saveState();
  }

  function regTimeout(fn, ms) {
    const id = setTimeout(fn, ms);
    activeTimers.push(id);
    return id;
  }

  function clearActiveTimers() {
    activeTimers.forEach((id) => clearTimeout(id));
    activeTimers = [];
  }

  function showToast(text) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = text;
    el.classList.remove("hidden");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.add("hidden"), 2500);
  }

  // --- Shared SVG Fact Chart Renderer ---
  function renderFactChart(chart) {
    if (!chart) return "";
    const w = 264, h = 112;
    const padL = 34, padR = 14, padT = 16, padB = 22;
    const min = chart.yMin;
    const max = Math.max(...chart.values) + Math.max(2, Math.round((Math.max(...chart.values) - min) * 0.14));
    const vals = chart.values;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;
    const bw = Math.min(34, innerW / vals.length - 10);

    const bars = vals.map((v, i) => {
      const frac = Math.max(0.02, Math.min(1, (v - min) / Math.max(1, max - min)));
      const bh = frac * innerH;
      const x = padL + (i + 0.5) * (innerW / vals.length) - bw / 2;
      const y = padT + (innerH - bh);
      const fill = i === vals.length - 1 ? "#EB6A42" : "#3E434F";
      return `
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${fill}" />
        <text x="${(x + bw / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" fill="#F2F0EC" font-size="9.5" font-family="monospace">${v}</text>
        <text x="${(x + bw / 2).toFixed(1)}" y="${h - 6}" text-anchor="middle" fill="#9E9D99" font-size="9">${chart.labels[i]}</text>
      `;
    }).join("");

    return `
      <div style="margin-top:10px;background:#0D0E10;border:1.5px solid #262A32;border-radius:11px;padding:8px 8px 4px;">
        <div style="font-family:var(--mono);font-size:10px;color:var(--text-2);margin-bottom:4px;">${chart.title} (старт оси: ${min})</div>
        <svg viewBox="0 0 ${w} ${h}" width="100%" height="110" style="display:block;">
          <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${h - padB}" stroke="#2B2E36" stroke-width="1"/>
          <line x1="${padL}" y1="${h - padB}" x2="${w - padR}" y2="${h - padB}" stroke="#2B2E36" stroke-width="1"/>
          <text x="${padL - 4}" y="${h - padB}" text-anchor="end" fill="#9E9D99" font-size="9" font-family="monospace">${min}</text>
          ${bars}
        </svg>
      </div>
    `;
  }

  // --- Topbar & View Router ---
  function renderTopbar() {
    const sparksEl = document.getElementById("pillSparks");
    if (sparksEl) sparksEl.textContent = `✦ ${state.sparks || 0}`;

    const streakEl = document.getElementById("pillStreak");
    if (streakEl) {
      streakEl.textContent = state.freezes > 0
        ? `🔥 ${state.streak} ❄${state.freezes}`
        : `🔥 ${state.streak}`;
    }

    const c = state.checkin;
    const dot = document.getElementById("checkinDot");
    const sum = document.getElementById("checkinSummary");
    if (dot) {
      dot.className = "dot-status " + ((c.sleepBucket === "7-8" || c.sleepBucket === "8+") ? "fresh" : c.sleepBucket === "<6" ? "tired" : "");
    }
    if (sum) sum.textContent = `Сон ${c.sleepBucket}`;

    const sIcon = document.getElementById("soundIcon");
    if (sIcon) sIcon.textContent = state.soundEnabled ? "🔊" : "🔇";
  }

  function render() {
    ensureTodayNodes();
    renderTopbar();
    document.querySelectorAll(".nav-btn").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-tab") === currentTab);
    });
    const main = document.getElementById("mainContent");
    if (currentTab === "today") main.innerHTML = renderTodayTab();
    else if (currentTab === "tracks") main.innerHTML = renderTracksTab();
    else main.innerHTML = renderProgressTab();
    bindEvents();
  }

  function getDailyInteractiveKind() {
    const modes = ["odd", "anti-bait", "nback", "matrix"];
    return modes[Math.abs(dayNumber()) % modes.length];
  }

  function getDailyInteractiveLabel(kind) {
    if (kind === "odd") return { title: "Поиск сбоя 4×4", sub: "5 визуальных сеток", icon: "🔍" };
    if (kind === "anti-bait") return { title: "Анти-приманка", sub: "Фильтр импульса · 12 сигналов", icon: "🎯" };
    if (kind === "nback") return { title: `Dual ${state.nbackLevel}-Back`, sub: "Память позиции и звука", icon: "🧠" };
    return { title: "Матрицы 3×3", sub: "5 геометрических правил", icon: "◈" };
  }

  function renderTodayTab() {
    if (!state.onboarded) {
      return `
        <section class="hero-card">
          <div class="hero-tag">БЫСТРАЯ ПРОВЕРКА · 45 СЕК</div>
          <h1 class="hero-title">Замерь скорость и внимание прямо сейчас</h1>
          <p class="hero-lead">3 коротких шага без скучных анкет: скорость реакции, визуальная логика и один бытовой расчёт с подвохом.</p>
          <button class="btn-primary" id="btnStartFtue" type="button">Пройти проверку (45 сек)</button>
        </section>
        <button class="btn-secondary" id="btnSkipFtue" type="button">Пропустить → сразу к маршруту</button>
      `;
    }

    ensureTodayNodes();
    const today = todayKey();
    const completed = state.dailyNodes.completed;
    const setNum = Math.max(1, dayNumber());
    const artList = DATA.artGallery || [];
    const dayArt = artList.length > 0 ? artList[Math.abs(dayNumber()) % artList.length] : null;
    const bannerImg = dayArt ? dayArt.img : "assets/art/art_1.jpg";
    const doneCount = Math.min(4, completed.length);

    const interactiveKind = getDailyInteractiveKind();
    const interactiveMeta = getDailyInteractiveLabel(interactiveKind);

    const nodes = [
      { idx: 0, off: "off-l", icon: "⚡", label: "1. Разминка", sub: "PVT · 5 замеров" },
      { idx: 1, off: "off-r", icon: "⚖️", label: "2. Сет дня", sub: "4 кейса + интерактив" },
      { idx: 2, off: "off-c", icon: interactiveMeta.icon, label: `3. ${interactiveMeta.title}`, sub: interactiveMeta.sub },
      { idx: 3, off: "off-l", icon: "🎁", label: "4. Сундук дня", sub: "+15–25 ✦ и картина" }
    ];

    let activeIdx = 0;
    for (let i = 0; i < 4; i++) {
      if (!completed.includes(i)) {
        activeIdx = i;
        break;
      }
      if (i === 3) activeIdx = 4;
    }

    const lastPvt = state.pvtHistory[state.pvtHistory.length - 1];
    const hasDailyResult = state.dailyResult && state.dailyResult.date === today;

    return `
      <section class="route-banner" style="background-image:url('${bannerImg}');">
        <div class="route-banner-inner">
          <div>
            <div class="route-kicker">МАРШРУТ ДНЯ #${setNum}${dayArt ? ` · ${dayArt.title}` : ""}</div>
            <h1 class="route-title">Ясность и решения</h1>
          </div>
          <span class="route-progress-pill">${doneCount} / 4</span>
        </div>
      </section>

      <section class="route-path" aria-label="Ежедневный маршрут">
        ${nodes.map((n) => {
          const isDone = completed.includes(n.idx);
          const isNext = n.idx === activeIdx;
          const isChestReady = n.idx === 3 && activeIdx === 3;
          const isLocked = n.idx > activeIdx && !isDone;
          const cls = isDone ? "done" : isChestReady ? "chest-ready" : isNext ? "active" : "locked";
          const icon = isDone ? "✓" : isLocked ? "🔒" : n.icon;
          const tagText = isChestReady ? "ОТКРЫТЬ" : isNext ? "СТАРТ" : "";
          return `
            <div class="route-node-wrap ${n.off}">
              <button
                type="button"
                class="route-node-btn ${cls}"
                data-node="${n.idx}"
                ${isLocked ? "disabled" : ""}
                aria-label="${n.label}">
                ${tagText ? `<span class="route-start-tag">${tagText}</span>` : ""}
                <span>${icon}</span>
              </button>
              <div class="route-node-label">${n.label}</div>
              <div class="route-node-sub">${isDone ? "Пройдено" : n.sub}</div>
            </div>
          `;
        }).join("")}
      </section>

      ${hasDailyResult ? `
        <button class="btn-secondary" id="btnShareDaily" type="button">
          Поделиться Сетом #${setNum} (${state.dailyResult.score}/${state.dailyResult.total}) в чат
        </button>
      ` : ""}

      <div class="split-row">
        <button class="mini-tile" data-action="duel" type="button">
          <span class="mini-tile-kicker">Соревнование</span>
          <span class="mini-tile-title">Дуэль по сиду</span>
          <span class="mini-tile-sub">5 раундов · один набор</span>
        </button>
        <button class="mini-tile" data-action="pvt" type="button">
          <span class="mini-tile-kicker">Замер</span>
          <span class="mini-tile-title">Скорость PVT</span>
          <span class="mini-tile-sub">${lastPvt ? `Сейчас: ${lastPvt.medianMs} мс` : "Быстрый тест реакции"}</span>
        </button>
      </div>
    `;
  }

  function renderTracksTab() {
    const tracks = [
      {
        key: "calc",
        attr: "calc",
        name: "Холодный расчёт",
        payoff: "Скидки, сложные проценты, реальные шансы и бытовые решения без самообмана.",
        foot: "ПОЛЗУНОК ОЦЕНКИ · 4 КЕЙСА",
        cta: "НАЧАТЬ →"
      },
      {
        key: "fact",
        attr: "fact",
        name: "Чистый факт",
        payoff: "За секунды замечать подмену в новостях, урезанных графиках и громкой рекламе.",
        foot: "ПОЛЗУНОК ШКАЛЫ · 4 КЕЙСА",
        cta: "НАЧАТЬ →"
      },
      {
        key: "speech",
        attr: "speech",
        name: "Точная мысль",
        payoff: "Писать и спорить ясно, без воды, канцелярита и размытых формулировок.",
        foot: "СЖАТИЕ ФРАЗ · 4 КЕЙСА",
        cta: "НАЧАТЬ →"
      },
      {
        key: "focus",
        attr: "focus-menu",
        name: "Выдержка",
        payoff: "Возвращать собранность после длинной ленты и отсеивать яркие ложные стимулы.",
        foot: "ПОИСК СБОЯ · АНТИ-ПРИМАНКА · N-BACK",
        cta: "ОТКРЫТЬ →"
      },
      {
        key: "speed",
        attr: "pvt-track",
        name: "Скорость (PVT)",
        payoff: "Чистый психомоторный тест реакции — отслеживай, как сон и усталость меняют твой темп.",
        foot: `ИСТОРИЯ: ${state.pvtHistory.length} ЗАМЕРОВ`,
        cta: "ЗАМЕРИТЬ →"
      }
    ];

    return `
      <div class="section-head">
        <h2 class="section-title">Тренажёры по сферам</h2>
        <span class="section-meta">5 направлений</span>
      </div>
      ${tracks.map((tr) => {
        const lvl = getLevelInfo(state.xp[tr.key] || 0);
        return `
          <article class="track-card" data-track="${tr.attr}">
            <div class="track-top">
              <h3 class="track-name">${tr.name}</h3>
              <span class="lvl-badge">Ур. ${lvl.level}</span>
            </div>
            <p class="track-payoff">${tr.payoff}</p>
            <div class="xp-bar-row">
              <div class="xp-track"><div class="xp-fill" style="width:${lvl.pct}%;"></div></div>
              <span class="xp-text">${lvl.cur}/${lvl.need} XP</span>
            </div>
            <div class="track-foot"><span>${tr.foot}</span><strong>${tr.cta}</strong></div>
          </article>
        `;
      }).join("")}
    `;
  }

  function renderRadarSvg() {
    const axes = [
      { key: "calc", label: "Расчёт" },
      { key: "fact", label: "Факты" },
      { key: "speech", label: "Речь" },
      { key: "focus", label: "Выдержка" },
      { key: "speed", label: "Скорость" }
    ];
    const cx = 130, cy = 115, rMax = 74;
    const angleAt = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;

    const rings = [0.33, 0.66, 1].map((scale) => {
      const pts = axes.map((_, i) => {
        const a = angleAt(i);
        return `${(cx + rMax * scale * Math.cos(a)).toFixed(1)},${(cy + rMax * scale * Math.sin(a)).toFixed(1)}`;
      }).join(" ");
      return `<polygon points="${pts}" fill="none" stroke="#2B2E36" stroke-width="1"/>`;
    }).join("");

    const spokes = axes.map((_, i) => {
      const a = angleAt(i);
      return `<line x1="${cx}" y1="${cy}" x2="${(cx + rMax * Math.cos(a)).toFixed(1)}" y2="${(cy + rMax * Math.sin(a)).toFixed(1)}" stroke="#2B2E36" stroke-width="1"/>`;
    }).join("");

    const dataPts = axes.map((ax, i) => {
      const xpVal = state.xp[ax.key] || 0;
      const val = Math.min(1, 0.24 + (xpVal / 300) * 0.76);
      const a = angleAt(i);
      return `${(cx + rMax * val * Math.cos(a)).toFixed(1)},${(cy + rMax * val * Math.sin(a)).toFixed(1)}`;
    }).join(" ");

    const labels = axes.map((ax, i) => {
      const a = angleAt(i);
      const lx = cx + (rMax + 20) * Math.cos(a);
      const ly = cy + (rMax + 16) * Math.sin(a) + 3;
      const lvl = getLevelInfo(state.xp[ax.key] || 0).level;
      return `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" fill="#9E9D99" font-size="10" font-weight="600">${ax.label} ·${lvl}</text>`;
    }).join("");

    return `
      <svg viewBox="0 0 260 228" width="100%" height="214" style="display:block;margin:0 auto;">
        ${rings}
        ${spokes}
        <polygon points="${dataPts}" fill="rgba(235, 106, 66, 0.22)" stroke="#EB6A42" stroke-width="2.2"/>
        ${labels}
      </svg>
    `;
  }

  function renderPvtChart() {
    const hist = state.pvtHistory;
    if (hist.length < 2) {
      return `<div style="font-size:13px;color:var(--text-2);padding:8px 0;">Сделай хотя бы 2 замера скорости, чтобы увидеть динамику.</div>`;
    }
    const vals = hist.map((h) => h.medianMs);
    const firstVal = vals[0];
    const lastVal = vals[vals.length - 1];
    let bestIdx = 0;
    vals.forEach((v, i) => { if (v < vals[bestIdx]) bestIdx = i; });
    const bestVal = vals[bestIdx];

    const min = Math.min(...vals) - 22;
    const max = Math.max(...vals) + 22;
    const isScroll = pvtChartMode === "scroll" && hist.length > 8;
    const w = isScroll ? Math.max(280, hist.length * 40) : 280;
    const h = 84;
    const pts = vals.map((v, i) => {
      const x = (i / (vals.length - 1)) * (w - 32) + 16;
      const y = h - 16 - ((v - min) / Math.max(1, max - min)) * (h - 34);
      return { x: +x.toFixed(1), y: +y.toFixed(1), v, i };
    });
    const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
    const areaD = `${d} L${pts[pts.length - 1].x},${h - 14} L${pts[0].x},${h - 14} Z`;

    const showLabel = (i) => {
      if (isScroll || hist.length <= 9) return true;
      return i === 0 || i === bestIdx || i === pts.length - 1;
    };

    return `
      <div class="pvt-summary-row">
        <span>Старт: <strong>${firstVal}</strong></span>
        <span>Лучший: <strong class="best">${bestVal}</strong></span>
        <span>Сейчас: <strong>${lastVal} мс</strong></span>
      </div>
      <div class="${isScroll ? "pvt-scroll-wrap" : ""}" id="pvtScrollWrap">
        <svg viewBox="0 0 ${w} ${h}" width="${isScroll ? w : "100%"}" height="86" style="display:block;">
          <line x1="16" y1="${pts[0].y}" x2="${w - 16}" y2="${pts[0].y}" stroke="#2B2E36" stroke-dasharray="3 3" stroke-width="1"/>
          <path d="${areaD}" fill="rgba(235, 106, 66, 0.10)"/>
          <path d="${d}" fill="none" stroke="#EB6A42" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
          ${pts.map((p) => {
            const isBest = p.i === bestIdx;
            const color = isBest ? "#36B37E" : "#EB6A42";
            const r = isBest || p.i === 0 || p.i === pts.length - 1 ? 3.8 : 2.3;
            return `
              <circle cx="${p.x}" cy="${p.y}" r="${r}" fill="${color}"/>
              ${showLabel(p.i) ? `<text x="${p.x}" y="${p.y - 7}" text-anchor="middle" fill="${isBest ? "#36B37E" : "#F2F0EC"}" font-size="9" font-weight="${isBest ? "700" : "400"}" font-family="monospace">${p.v}</text>` : ""}
            `;
          }).join("")}
        </svg>
      </div>
    `;
  }

  function computeSleepInsight() {
    if (state.pvtHistory.length < 3) {
      return `Замеров скорости: ${state.pvtHistory.length}/3. После 3 замеров покажем, как недосып и экран влияют именно на твой темп.`;
    }
    const low = state.pvtHistory.filter((x) => x.sleepBucket === "<6" || x.sleepBucket === "6-7");
    const good = state.pvtHistory.filter((x) => x.sleepBucket === "7-8" || x.sleepBucket === "8+");
    if (low.length > 0 && good.length > 0) {
      const aLow = Math.round(low.reduce((s, x) => s + x.medianMs, 0) / low.length);
      const aGood = Math.round(good.reduce((s, x) => s + x.medianMs, 0) / good.length);
      if (aLow > aGood + 5) {
        return `По твоим замерам: при сне ≤7 ч скорость реакции медленнее на +${aLow - aGood} мс (${aLow} vs ${aGood} мс).`;
      }
    }
    const avg = Math.round(state.pvtHistory.reduce((s, x) => s + x.medianMs, 0) / state.pvtHistory.length);
    return `Твоя средняя скорость по ${state.pvtHistory.length} замерам: ${avg} мс.`;
  }

  function renderProgressTab() {
    const notes = DATA.scienceNotes.filter((n) => scienceFilter === "all" || n.category === scienceFilter);
    const gallery = DATA.artGallery || [];
    const unlockedCount = state.unlockedArt.length;
    const freezeCost = 30;
    const canBuyFreeze = state.sparks >= freezeCost && state.freezes < 2;

    return `
      <section class="card">
        <div class="section-head" style="margin-top:0;">
          <h3 class="section-title">Профиль навыков</h3>
          <span class="section-meta">${totalXp(state)} XP всего</span>
        </div>
        ${renderRadarSvg()}
      </section>

      <section class="card">
        <div class="section-head" style="margin-top:0;margin-bottom:8px;">
          <h3 class="section-title">Скорость реакции (${state.pvtHistory.length})</h3>
          ${state.pvtHistory.length > 8 ? `
            <button type="button" id="btnPvtMode" class="pvt-mode-btn ${pvtChartMode === "scroll" ? "active" : ""}">
              ${pvtChartMode === "scroll" ? "Весь обзор" : "Все цифры →"}
            </button>
          ` : `<span class="section-meta">меньше = лучше</span>`}
        </div>
        ${renderPvtChart()}
        <div style="font-size:12.5px;color:var(--text-2);margin-top:8px;line-height:1.45;">
          ${computeSleepInsight()}
        </div>
      </section>

      <section class="card">
        <div class="section-head" style="margin-top:0;margin-bottom:10px;">
          <h3 class="section-title">Защита серии и Искры</h3>
          <span class="section-meta">✦ ${state.sparks} · ❄ ${state.freezes}/2</span>
        </div>
        <p style="font-size:12.5px;color:var(--text-2);margin:0 0 10px;line-height:1.4;">
          Заморозка автоматически сохранит твой стрик, если ты пропустишь один день.
        </p>
        <button class="btn-secondary" id="btnBuyFreeze" type="button" ${canBuyFreeze ? "" : "disabled"}>
          ${state.freezes >= 2 ? "Запасено максимум (2 / 2 ❄)" : `Купить заморозку · ${freezeCost} ✦`}
        </button>
      </section>

      <section class="card">
        <div class="section-head" style="margin-top:0;margin-bottom:10px;">
          <h3 class="section-title">Галерея коллекции</h3>
          <span class="section-meta">${unlockedCount} / ${gallery.length}</span>
        </div>
        <div class="gallery-grid">
          ${gallery.map((art) => {
            const has = state.unlockedArt.includes(art.id);
            if (!has) {
              return `<div class="art-tile locked"><span>🔒</span><span>Сундук дня</span></div>`;
            }
            return `
              <button type="button" class="art-tile" data-art="${art.id}">
                <img src="${art.img}" alt="${art.title}" loading="lazy" />
                <span class="art-tile-cap">${art.title}</span>
              </button>
            `;
          }).join("")}
        </div>
      </section>

      <div class="section-head">
        <h3 class="section-title">Заметки о мозге (исследования)</h3>
      </div>

      <div class="filter-row">
        <button class="filter-pill ${scienceFilter === "all" ? "active" : ""}" data-filter="all">Все</button>
        <button class="filter-pill ${scienceFilter === "drop" ? "active" : ""}" data-filter="drop">Почему падает</button>
        <button class="filter-pill ${scienceFilter === "boost" ? "active" : ""}" data-filter="boost">Что работает</button>
        <button class="filter-pill ${scienceFilter === "myth" ? "active" : ""}" data-filter="myth">Мифы</button>
      </div>

      ${notes.map((n) => `
        <article class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
            <span style="font-family:var(--mono);font-size:10px;color:var(--slate);">${n.badge}</span>
            <span style="font-family:var(--mono);font-size:11px;font-weight:700;color:var(--accent);">${n.impact}</span>
          </div>
          <h4 style="font-size:14.5px;margin:0 0 5px;">${n.title}</h4>
          <p style="font-size:13px;color:var(--text-2);line-height:1.45;margin:0;">${n.summary}</p>
        </article>
      `).join("")}

      <button class="btn-secondary" id="btnAboutApp" type="button">О приложении и сброс данных</button>
    `;
  }

  // --- Bind Events ---
  function bindEvents() {
    const startFtue = document.getElementById("btnStartFtue");
    if (startFtue) startFtue.onclick = () => { sfx("tap"); haptic("medium"); launchFTUE(); };

    const skipFtue = document.getElementById("btnSkipFtue");
    if (skipFtue) skipFtue.onclick = () => {
      state.onboarded = true;
      saveState();
      sfx("tap");
      haptic("light");
      render();
    };

    document.querySelectorAll("[data-node]").forEach((btn) => {
      btn.onclick = () => {
        if (btn.disabled) return;
        const idx = parseInt(btn.getAttribute("data-node"), 10);
        sfx("tap");
        haptic("medium");
        if (idx === 0) launchPVT(5, 0);
        else if (idx === 1) launchDailySet(1);
        else if (idx === 2) launchDailyInteractive(2);
        else if (idx === 3) launchChestModal();
      };
    });

    const shareBtn = document.getElementById("btnShareDaily");
    if (shareBtn) shareBtn.onclick = shareDailyResult;

    document.querySelectorAll("[data-action]").forEach((el) => {
      el.onclick = () => {
        sfx("tap");
        haptic("medium");
        const act = el.getAttribute("data-action");
        if (act === "pvt") launchPVT(5, null);
        else if (act === "duel") launchDuel();
      };
    });

    document.querySelectorAll("[data-track]").forEach((el) => {
      el.onclick = () => {
        sfx("tap");
        haptic("medium");
        const t = el.getAttribute("data-track");
        if (t === "calc") {
          const sg = Math.random() < 0.65
            ? GEN.generateSliderGuess("sg-" + Date.now() + "-" + Math.random())
            : pickUnseen(DATA.sliderGuessTasks, 1)[0];
          const genCalc = GEN.generateCalcScenario("gc-" + Date.now() + "-" + Math.random());
          const qs = pickUnseen(DATA.calcScenarios, 2);
          const rounds = [
            { kind: "slider-guess", track: "calc", label: `ИНТЕРАКТИВ 1/4 · ${sg.tag}`, item: sg },
            { kind: "quiz", track: "calc", label: `КЕЙС 2/4 · ${genCalc.tag}`, item: genCalc },
            ...qs.map((item, i) => ({ kind: "quiz", track: "calc", label: `КЕЙС ${i + 3}/4 · ${item.tag}`, item }))
          ];
          runMixedSession("ХОЛОДНЫЙ РАСЧЁТ", "Деньги и шансы", rounds, null);
        } else if (t === "fact") {
          const cf = Math.random() < 0.7
            ? GEN.generateChartFix("cf-" + Date.now() + "-" + Math.random())
            : pickUnseen(DATA.chartFixTasks, 1)[0];
          const qs = pickUnseen(DATA.factScenarios, 3);
          const rounds = [
            { kind: "chart-fix", track: "fact", label: `ИНТЕРАКТИВ 1/4 · ${cf.tag}`, item: cf },
            ...qs.map((item, i) => ({ kind: "quiz", track: "fact", label: `КЕЙС ${i + 2}/4 · ${item.tag}`, item }))
          ];
          runMixedSession("ЧИСТЫЙ ФАКТ", "Фильтр манипуляций", rounds, null);
        } else if (t === "speech") {
          const tt = pickUnseen(DATA.trimTextTasks, 1)[0];
          const qs = pickUnseen(DATA.speechScenarios, 3);
          const rounds = [
            { kind: "trim-text", track: "speech", label: `ИНТЕРАКТИВ 1/4 · ${tt.tag}`, item: tt },
            ...qs.map((item, i) => ({ kind: "quiz", track: "speech", label: `КЕЙС ${i + 2}/4 · ${item.tag}`, item }))
          ];
          runMixedSession("ТОЧНАЯ МЫСЛЬ", "Речь и смысл", rounds, null);
        } else if (t === "focus-menu") {
          openFocusMenu();
        } else if (t === "pvt-track") {
          launchPVT(5, null);
        }
      };
    });

    const buyFreezeBtn = document.getElementById("btnBuyFreeze");
    if (buyFreezeBtn) {
      buyFreezeBtn.onclick = () => {
        if (state.sparks < 30 || state.freezes >= 2) return;
        state.sparks -= 30;
        state.freezes += 1;
        saveState();
        sfx("win");
        haptic("success");
        showToast("Куплена заморозка серии (❄)!");
        render();
      };
    }

    document.querySelectorAll("[data-art]").forEach((tile) => {
      tile.onclick = () => {
        const id = tile.getAttribute("data-art");
        const art = (DATA.artGallery || []).find((a) => a.id === id);
        if (art) {
          sfx("tap");
          haptic("light");
          openArtModal(art);
        }
      };
    });

    document.querySelectorAll("[data-filter]").forEach((p) => {
      p.onclick = () => {
        sfx("tap");
        haptic("light");
        scienceFilter = p.getAttribute("data-filter");
        render();
      };
    });

    const aboutBtn = document.getElementById("btnAboutApp");
    if (aboutBtn) aboutBtn.onclick = () => { sfx("tap"); haptic("light"); openAboutModal(); };

    const pvtModeBtn = document.getElementById("btnPvtMode");
    if (pvtModeBtn) {
      pvtModeBtn.onclick = () => {
        sfx("tap");
        haptic("light");
        pvtChartMode = pvtChartMode === "all" ? "scroll" : "all";
        render();
        const sw = document.getElementById("pvtScrollWrap");
        if (sw) sw.scrollLeft = sw.scrollWidth;
      };
    }
  }

  function pickRandom(arr, count) {
    return arr.slice().sort(() => Math.random() - 0.5).slice(0, count);
  }

  // --- Modal Management & Feedback Sheet ---
  function clearFeedbackSheet() {
    const sheet = document.getElementById("feedbackSheet");
    if (!sheet) return;
    sheet.className = "feedback-sheet hidden";
    sheet.innerHTML = "";
  }

  function setComboBadge(combo) {
    const badge = document.getElementById("comboBadge");
    if (!badge) return;
    if (combo >= 2) {
      badge.textContent = `x${combo}`;
      badge.classList.remove("hidden");
      badge.style.animation = "none";
      void badge.offsetWidth;
      badge.style.animation = "";
    } else {
      badge.classList.add("hidden");
    }
  }

  function showFeedbackSheet({ ok, xpGain, levelUp, lead, explain, btnLabel, onNext }) {
    const sheet = document.getElementById("feedbackSheet");
    if (!sheet) return;
    const tone = ok ? "ok" : "err";
    const xpText = xpGain > 0 ? `+${xpGain} XP${levelUp ? ` · УР. ${levelUp}!` : ""}` : "";
    sheet.className = `feedback-sheet ${tone}`;
    sheet.innerHTML = `
      <div class="feedback-head ${tone}">
        <span>${ok ? "✓" : "✕"} ${lead}</span>
        ${xpText ? `<span class="xp-gain-pill">${xpText}</span>` : ""}
      </div>
      <p class="feedback-explain">${explain}</p>
      <button type="button" id="fbNextBtn" class="btn-primary ${ok ? "ok-btn" : "err-btn"}">${btnLabel || "Дальше"}</button>
    `;
    document.getElementById("fbNextBtn").onclick = () => {
      clearFeedbackSheet();
      sfx("tap");
      onNext();
    };
  }

  function openModal(kicker, title, showProgress) {
    clearActiveTimers();
    clearFeedbackSheet();
    setComboBadge(0);
    document.getElementById("modalKicker").textContent = kicker;
    document.getElementById("modalTitle").textContent = title;
    const pWrap = document.getElementById("modalProgressWrap");
    const pBar = document.getElementById("modalProgressBar");
    pWrap.classList.toggle("hidden", !showProgress);
    pBar.style.width = "0%";
    const body = document.getElementById("modalBody");
    body.innerHTML = "";
    document.getElementById("modalOverlay").classList.remove("hidden");
    if (tg && tg.BackButton) { try { tg.BackButton.show(); } catch (_) {} }
    return body;
  }

  function setModalProgress(frac) {
    const bar = document.getElementById("modalProgressBar");
    if (bar) bar.style.width = `${Math.max(0, Math.min(100, Math.round(frac * 100)))}%`;
  }

  function closeModal() {
    clearActiveTimers();
    clearFeedbackSheet();
    setComboBadge(0);
    try { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); } catch (_) {}
    document.getElementById("modalOverlay").classList.add("hidden");
    document.getElementById("modalBody").innerHTML = "";
    if (tg && tg.BackButton) { try { tg.BackButton.hide(); } catch (_) {} }
    render();
  }

  function renderFinaleCards(xpNum, comboText, secText) {
    return `
      <div class="finale-grid">
        <div class="finale-card xp">
          <div class="finale-cap">ОПЫТ</div>
          <div class="finale-val">+${xpNum}</div>
        </div>
        <div class="finale-card combo">
          <div class="finale-cap">КОМБО</div>
          <div class="finale-val">${comboText}</div>
        </div>
        <div class="finale-card time">
          <div class="finale-cap">ВРЕМЯ</div>
          <div class="finale-val">${secText}</div>
        </div>
      </div>
    `;
  }

  // --- 1. FTUE 45-Second Check ---
  function launchFTUE() {
    const body = openModal("ПРОВЕРКА · 3 ШАГА", "Состояние головы сейчас", true);
    const startedAt = Date.now();
    let pvtTimes = [];
    let matrixOk = false;
    let calcOk = false;

    let tapIdx = 0, phase = "wait", goAt = 0, waitTimer = null;
    function runTapStep() {
      setModalProgress(tapIdx / 5);
      if (tapIdx >= 3) { runMatrixStep(); return; }
      phase = "wait";
      body.innerHTML = `
        <div class="prompt-context">ШАГ 1/3 · СКОРОСТЬ (${tapIdx + 1} из 3)</div>
        <div id="ftuePad" class="pvt-pad waiting">
          <div style="font-size:19px;font-weight:700;">Жди зелёного сигнала...</div>
          <div style="font-size:12.5px;color:var(--text-2);margin-top:6px;">Коснись экрана сразу, как загорится</div>
        </div>
      `;
      const pad = document.getElementById("ftuePad");
      pad.addEventListener("pointerdown", () => {
        if (phase === "wait") {
          clearTimeout(waitTimer);
          sfx("err");
          haptic("error");
          pad.className = "pvt-pad early";
          pad.innerHTML = `<div style="font-size:18px;font-weight:700;">Слишком рано</div>`;
          regTimeout(runTapStep, 700);
        } else if (phase === "go") {
          const rt = Math.round(performance.now() - goAt);
          pvtTimes.push(rt);
          tapIdx++;
          phase = "pause";
          sfx("ok", tapIdx);
          haptic("medium");
          pad.className = "pvt-pad waiting";
          pad.innerHTML = `<div class="big-num">${rt} мс</div>`;
          regTimeout(runTapStep, 550);
        }
      });
      waitTimer = regTimeout(() => {
        phase = "go";
        goAt = performance.now();
        pad.className = "pvt-pad go";
        pad.innerHTML = `<div style="font-size:26px;font-weight:800;color:var(--ok);">ЖМИ!</div>`;
        playTone(620, 60, "sine", 0.08, 0);
      }, 900 + Math.random() * 1700);
    }

    function runMatrixStep() {
      setModalProgress(0.6);
      const p = GEN.generateMatrixSet(1, "ftue-" + Date.now())[0];
      body.innerHTML = `
        <div class="prompt-context">ШАГ 2/3 · ПОИСК ЗАКОНОМЕРНОСТИ</div>
        <div class="matrix-grid">
          ${p.cells.map((c) => `<div class="matrix-cell ${c === null ? "missing" : ""}">${GEN.renderCellSvg(c)}</div>`).join("")}
        </div>
        <div class="options-grid-4">
          ${p.options.map((opt, oi) => `<button class="option-svg-btn" data-opt="${oi}">${GEN.renderCellSvg(opt)}</button>`).join("")}
        </div>
      `;
      body.querySelectorAll("[data-opt]").forEach((btn) => {
        btn.onclick = () => {
          matrixOk = parseInt(btn.getAttribute("data-opt"), 10) === p.correct;
          sfx(matrixOk ? "ok" : "err", 1);
          haptic(matrixOk ? "light" : "medium");
          runTrapStep();
        };
      });
    }

    function runTrapStep() {
      setModalProgress(0.85);
      const roll = Math.random();
      let q, ctxLabel, trackKey;
      if (roll < 0.36) {
        q = Math.random() < 0.65
          ? GEN.generateCalcScenario("ftue-calc-" + Date.now() + "-" + Math.random())
          : pickRandom(DATA.calcScenarios, 1)[0];
        ctxLabel = "ШАГ 3/3 · БЫТОВОЙ РАСЧЁТ";
        trackKey = "calc";
      } else if (roll < 0.68) {
        q = pickRandom(DATA.factScenarios.filter((x) => !x.chart), 1)[0];
        ctxLabel = "ШАГ 3/3 · ЧИСТЫЙ ФАКТ";
        trackKey = "fact";
      } else {
        q = pickRandom(DATA.speechScenarios, 1)[0];
        ctxLabel = "ШАГ 3/3 · ТОЧНАЯ МЫСЛЬ";
        trackKey = "speech";
      }
      body.innerHTML = `
        <div class="prompt-context">${ctxLabel}</div>
        <div class="prompt-card">
          <p class="prompt-main">${q.prompt}</p>
          ${q.question ? `<p style="font-size:13.5px;color:var(--accent);font-weight:700;margin:10px 0 0;">${q.question}</p>` : ""}
        </div>
        <div class="choices-col">
          ${q.options.map((opt, oi) => `<button class="choice-btn" data-oi="${oi}">${opt}</button>`).join("")}
        </div>
      `;
      body.querySelectorAll("[data-oi]").forEach((btn) => {
        btn.onclick = () => {
          calcOk = parseInt(btn.getAttribute("data-oi"), 10) === q.correct;
          markSeen(q.id);
          sfx(calcOk ? "ok" : "err", calcOk && matrixOk ? 2 : 1);
          haptic(calcOk ? "light" : "medium");
          finishFTUE(q, trackKey);
        };
      });
    }

    function finishFTUE(q, trackKey) {
      setModalProgress(1);
      const sorted = pvtTimes.slice().sort((a, b) => a - b);
      const median = sorted[1] || sorted[0] || 280;
      state.pvtHistory.push({
        ts: Date.now(),
        medianMs: median,
        lapses: pvtTimes.filter((x) => x > 400).length,
        sleepBucket: state.checkin.sleepBucket,
        screenBucket: state.checkin.screenBucket
      });
      state.onboarded = true;
      let earned = 0;
      earned += awardStepXp("speed", median <= 325, 1).gain;
      if (matrixOk) earned += awardStepXp("focus", true, 1).gain;
      earned += awardStepXp(trackKey, calcOk, 1).gain;
      state.sparks = (state.sparks || 0) + 5;
      saveState();
      sfx("win");
      haptic("success");

      const sec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      const speedText = median <= 265
        ? `Скорость ${median} мс — реакция острая.`
        : median <= 325
        ? `Скорость ${median} мс — нормальный темп.`
        : `Скорость ${median} мс — заметна лёгкая усталость.`;
      const trapText = calcOk
        ? (q.passLine || "На уловке в третьем шаге не попался.")
        : `На третьем шаге поймался: ${q.explain}`;

      body.innerHTML = `
        <div class="hero-card">
          <div class="hero-tag">ПРОФИЛЬ ОТКРЫТ · +5 ✦</div>
          <div class="big-num">${median} <span style="font-size:16px;color:var(--text-2);">мс</span></div>
          <p class="hero-lead">${speedText} ${trapText}</p>
        </div>
        ${renderFinaleCards(earned, `${(matrixOk ? 1 : 0) + (calcOk ? 1 : 0)}/2`, `${sec} с`)}
        <button class="btn-primary" id="ftueDone" type="button">Открыть маршрут дня</button>
      `;
      document.getElementById("ftueDone").onclick = () => { sfx("tap"); closeModal(); };
    }

    runTapStep();
  }

  // --- 2. Daily Set (Node 2) ---
  function launchDailySet(completeNodeIdx) {
    const today = todayKey();
    const rng = GEN.createRng("daily-" + today);
    const pick = (arr) => arr[Math.floor(rng() * arr.length)];

    const useSlider = rng() > 0.35;
    const useChart = rng() > 0.35;
    const useTrim = rng() > 0.35;

    const r1 = useSlider
      ? { kind: "slider-guess", track: "calc", label: "РАУНД 1/4 · ХОЛОДНЫЙ РАСЧЁТ", item: GEN.generateSliderGuess("daily-sg-" + today) }
      : { kind: "quiz", track: "calc", label: "РАУНД 1/4 · ХОЛОДНЫЙ РАСЧЁТ", item: rng() > 0.5 ? GEN.generateCalcScenario("daily-gc-" + today) : pick(DATA.calcScenarios) };
    const r2 = useChart
      ? { kind: "chart-fix", track: "fact", label: "РАУНД 2/4 · ЧИСТЫЙ ФАКТ", item: GEN.generateChartFix("daily-cf-" + today) }
      : { kind: "quiz", track: "fact", label: "РАУНД 2/4 · ЧИСТЫЙ ФАКТ", item: pick(DATA.factScenarios) };
    const r3 = useTrim
      ? { kind: "trim-text", track: "speech", label: "РАУНД 3/4 · ТОЧНАЯ МЫСЛЬ", item: pick(DATA.trimTextTasks) }
      : { kind: "quiz", track: "speech", label: "РАУНД 3/4 · ТОЧНАЯ МЫСЛЬ", item: pick(DATA.speechScenarios) };
    const matItem = GEN.generateMatrixSet(1, "daily-mat-" + today)[0];

    const rounds = [
      r1,
      r2,
      r3,
      { kind: "matrix", track: "focus", label: "РАУНД 4/4 · ЛОГИКА", item: matItem }
    ];

    runMixedSession("СЕТ ДНЯ", `Маршрут #${Math.max(1, dayNumber())}`, rounds, (pattern) => {
      const score = pattern.filter(Boolean).length;
      state.dailyResult = { date: today, pattern, score, total: rounds.length };
      if (typeof completeNodeIdx === "number") {
        completeDailyNode(completeNodeIdx);
      } else {
        markDailyActivity();
      }
      saveState();
    });
  }

  function launchDailyInteractive(nodeIdx) {
    const kind = getDailyInteractiveKind();
    if (kind === "odd") launchOddOneOut(nodeIdx);
    else if (kind === "anti-bait") launchAntiBait(nodeIdx);
    else if (kind === "nback") launchNBack(nodeIdx);
    else {
      state.matrixAttempts += 1;
      saveState();
      const mats = GEN.generateMatrixSet(5, "daily-matset-" + todayKey()).map((m, i) => ({
        kind: "matrix", track: "focus", label: `МАТРИЦА ${i + 1} ИЗ 5`, item: m
      }));
      runMixedSession("УЗЕЛ 3 · ЛОГИКА", "Матрицы 3×3", mats, () => completeDailyNode(nodeIdx));
    }
  }

  // --- 3. Mixed Session Runner (Combo + Sticky FeedbackSheet + 3-Card Finale) ---
  function runMixedSession(kicker, title, rounds, onComplete) {
    let idx = 0;
    let combo = 0;
    let maxCombo = 0;
    let sessionXp = 0;
    const startedAt = Date.now();
    const pattern = [];
    const body = openModal(kicker, title, true);

    function finishRound(ok, track, lead, explain) {
      pattern.push(ok);
      if (ok) {
        combo += 1;
        if (combo > maxCombo) maxCombo = combo;
      } else {
        combo = 0;
      }
      setComboBadge(combo);
      const res = awardStepXp(track, ok, combo);
      sessionXp += res.gain;
      sfx(ok ? "ok" : "err", combo);
      haptic(ok ? "light" : "error");
      showFeedbackSheet({
        ok,
        xpGain: res.gain,
        levelUp: res.levelUp,
        lead,
        explain,
        btnLabel: idx + 1 < rounds.length ? "Дальше" : "К итогу",
        onNext: () => { idx++; renderRound(); }
      });
    }

    function renderRound() {
      clearFeedbackSheet();
      setModalProgress(idx / rounds.length);
      if (idx >= rounds.length) {
        setComboBadge(0);
        if (onComplete) onComplete(pattern);
        const bonusSparks = 5;
        state.sparks = (state.sparks || 0) + bonusSparks;
        saveState();
        sfx("win");
        haptic("success");

        const score = pattern.filter(Boolean).length;
        const sec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        const grid = pattern.map((ok) => (ok ? "🟩" : "🟥")).join(" ");
        body.innerHTML = `
          <div class="hero-card">
            <div class="hero-tag">СЕССИЯ ЗАВЕРШЕНА · +${bonusSparks} ✦</div>
            <div class="big-num">${score} <span style="font-size:18px;color:var(--text-2);">/ ${rounds.length}</span></div>
            <div class="wordle-box" style="margin-top:4px;">${grid}</div>
          </div>
          ${renderFinaleCards(sessionXp, `x${maxCombo}`, `${sec} с`)}
          <button class="btn-primary" id="sessDone" type="button">Забрать опыт</button>
        `;
        document.getElementById("sessDone").onclick = () => { sfx("tap"); closeModal(); };
        return;
      }

      const r = rounds[idx];
      if (r.item && r.item.id) markSeen(r.item.id);

      // Interactive A: Chart Fix
      if (r.kind === "chart-fix") {
        const cf = r.item;
        let curMin = cf.startMin;
        let done = false;
        body.innerHTML = `
          <div class="prompt-context">${r.label}</div>
          <div class="prompt-card">
            <p class="prompt-main">${cf.prompt}</p>
            <div id="cfChartWrap">${renderFactChart({ title: cf.chartTitle, labels: cf.labels, values: cf.values, yMin: curMin })}</div>
          </div>
          <div class="slider-box">
            <div class="slider-head">
              <span class="slider-label">Начало шкалы слева</span>
              <span class="slider-val" id="cfVal">${curMin}</span>
            </div>
            <input type="range" id="cfRange" min="0" max="${cf.startMin}" step="1" value="${curMin}" />
          </div>
          <button class="btn-primary" id="cfCheckBtn">Зафиксировать масштаб</button>
        `;
        const rngEl = document.getElementById("cfRange");
        rngEl.addEventListener("input", () => {
          if (done) return;
          curMin = parseInt(rngEl.value, 10);
          document.getElementById("cfVal").textContent = curMin;
          document.getElementById("cfChartWrap").innerHTML = renderFactChart({
            title: cf.chartTitle, labels: cf.labels, values: cf.values, yMin: curMin
          });
        });
        document.getElementById("cfCheckBtn").onclick = () => {
          if (done) return;
          done = true;
          rngEl.disabled = true;
          document.getElementById("cfCheckBtn").classList.add("hidden");
          const ok = curMin <= cf.targetMax;
          finishRound(ok, r.track, ok ? "Масштаб выправлен!" : "Шкала ещё завышена", cf.explain);
        };
        return;
      }

      // Interactive B: Trim Text
      if (r.kind === "trim-text") {
        const tt = r.item;
        const cutSet = new Set();
        let done = false;
        body.innerHTML = `
          <div class="prompt-context">${r.label}</div>
          <div class="prompt-card">
            <p class="prompt-main" style="color:var(--accent);font-weight:700;">${tt.prompt}</p>
            <div class="trim-preview" id="trimPreview"></div>
          </div>
          <div class="trim-cloud" id="trimCloud">
            ${tt.chunks.map((c, ci) => `<button type="button" class="trim-chip" data-ci="${ci}">${c.text}</button>`).join("")}
          </div>
          <button class="btn-primary" id="ttCheckBtn">Проверить фразу</button>
        `;
        function updatePreview() {
          const kept = tt.chunks.filter((_, i) => !cutSet.has(i)).map((c) => c.text).join(" ");
          document.getElementById("trimPreview").innerHTML = kept
            ? `<span style="color:var(--text-2);font-size:11.5px;font-family:var(--mono);display:block;margin-bottom:2px;">ИТОГОВАЯ ФРАЗА</span>«${kept}»`
            : `<span style="color:var(--err);">Осталось пусто — оставь суть фразы.</span>`;
        }
        updatePreview();
        body.querySelectorAll("[data-ci]").forEach((chip) => {
          chip.onclick = () => {
            if (done) return;
            const ci = parseInt(chip.getAttribute("data-ci"), 10);
            if (cutSet.has(ci)) cutSet.delete(ci);
            else cutSet.add(ci);
            chip.classList.toggle("cut", cutSet.has(ci));
            sfx("tap");
            haptic("light");
            updatePreview();
          };
        });
        document.getElementById("ttCheckBtn").onclick = () => {
          if (done) return;
          done = true;
          document.getElementById("ttCheckBtn").classList.add("hidden");
          let mistakes = 0;
          body.querySelectorAll("[data-ci]").forEach((chip) => {
            const ci = parseInt(chip.getAttribute("data-ci"), 10);
            const isJunk = tt.chunks[ci].junk;
            const wasCut = cutSet.has(ci);
            chip.classList.remove("cut");
            if (isJunk && wasCut) chip.classList.add("res-cut-ok");
            else if (!isJunk && !wasCut) chip.classList.add("res-kept-ok");
            else {
              mistakes++;
              chip.classList.add("res-miss");
            }
          });
          const ok = mistakes <= 1;
          const lead = mistakes === 0 ? "Чисто!" : ok ? "Почти чисто!" : "Многовато лишнего";
          finishRound(ok, r.track, lead, tt.explain);
        };
        return;
      }

      // Interactive C: Slider Guess
      if (r.kind === "slider-guess") {
        const sg = r.item;
        let guess = sg.initial;
        let done = false;
        body.innerHTML = `
          <div class="prompt-context">${r.label}</div>
          <div class="prompt-card"><p class="prompt-main">${sg.prompt}</p></div>
          <div class="slider-box">
            <div class="slider-head">
              <span class="slider-label">Твоя оценка</span>
              <span class="slider-val" id="sgVal">${guess}${sg.unit}</span>
            </div>
            <input type="range" id="sgRange" min="${sg.min}" max="${sg.max}" step="${sg.step}" value="${guess}" />
          </div>
          <div id="sgCompareSlot"></div>
          <button class="btn-primary" id="sgCheckBtn">Проверить ответ</button>
        `;
        const rngEl = document.getElementById("sgRange");
        rngEl.addEventListener("input", () => {
          if (done) return;
          guess = parseFloat(rngEl.value);
          document.getElementById("sgVal").textContent = `${guess}${sg.unit}`;
        });
        document.getElementById("sgCheckBtn").onclick = () => {
          if (done) return;
          done = true;
          rngEl.disabled = true;
          document.getElementById("sgCheckBtn").classList.add("hidden");
          const diff = Math.abs(guess - sg.answer);
          const ok = diff <= sg.tolerance;
          document.getElementById("sgCompareSlot").innerHTML = `
            <div class="guess-compare">
              <div class="guess-row"><span>Твоя оценка:</span><strong>${guess}${sg.unit}</strong></div>
              <div class="guess-row"><span>Точный ответ:</span><strong style="color:var(--ok);">${sg.answer}${sg.unit}</strong></div>
            </div>
          `;
          finishRound(ok, r.track, ok ? "В цель!" : "Мимо", sg.explain);
        };
        return;
      }

      // Matrix 3x3
      if (r.kind === "matrix") {
        const p = r.item;
        body.innerHTML = `
          <div class="prompt-context">${r.label}</div>
          <div class="matrix-grid">
            ${p.cells.map((c) => `<div class="matrix-cell ${c === null ? "missing" : ""}">${GEN.renderCellSvg(c)}</div>`).join("")}
          </div>
          <div class="options-grid-4">
            ${p.options.map((opt, oi) => `<button class="option-svg-btn" data-opt="${oi}">${GEN.renderCellSvg(opt)}</button>`).join("")}
          </div>
        `;
        let locked = false;
        body.querySelectorAll("[data-opt]").forEach((btn) => {
          btn.onclick = () => {
            if (locked) return;
            locked = true;
            const pick = parseInt(btn.getAttribute("data-opt"), 10);
            const ok = pick === p.correct;
            body.querySelectorAll("[data-opt]").forEach((b, bi) => {
              if (bi === p.correct) b.classList.add("correct");
              else if (bi === pick && !ok) b.classList.add("wrong");
            });
            finishRound(ok, r.track, ok ? "Верно!" : "Мимо", p.rule);
          };
        });
        return;
      }

      // Standard Quiz (calc / fact / speech)
      const item = r.item;
      body.innerHTML = `
        <div class="prompt-context">${r.label}</div>
        <div class="prompt-card">
          <p class="prompt-main">${item.prompt}</p>
          ${item.question ? `<p style="font-size:13.5px;color:var(--accent);font-weight:700;margin:10px 0 0;">${item.question}</p>` : ""}
          ${renderFactChart(item.chart)}
        </div>
        <div class="choices-col">
          ${item.options.map((opt, oi) => `<button class="choice-btn" data-oi="${oi}">${opt}</button>`).join("")}
        </div>
      `;

      let answered = false;
      body.querySelectorAll("[data-oi]").forEach((btn) => {
        btn.onclick = () => {
          if (answered) return;
          answered = true;
          const pick = parseInt(btn.getAttribute("data-oi"), 10);
          const ok = pick === item.correct;
          body.querySelectorAll("[data-oi]").forEach((b, bi) => {
            if (bi === item.correct) b.classList.add("correct");
            else if (bi === pick && !ok) b.classList.add("wrong");
          });
          finishRound(ok, r.track, ok ? "Верно!" : "Разбор", item.explain);
        };
      });
    }

    renderRound();
  }

  // --- 4. Focus Menu & Formats ---
  function openFocusMenu() {
    const body = openModal("ТРЕК · ВЫДЕРЖКА", "Выбери формат", false);
    body.innerHTML = `
      <article class="track-card" id="goOddOne">
        <div class="track-top">
          <h3 class="track-name">Поиск сбоя (4×4)</h3>
          <span class="lvl-badge">5 сеток</span>
        </div>
        <p class="track-payoff">Найди 1 элемент среди 16, который нарушает правило. Быстрая тренировка внимательности.</p>
      </article>
      <article class="track-card" id="goAntiBait">
        <div class="track-top">
          <h3 class="track-name">Анти-приманка (30 сек)</h3>
          <span class="lvl-badge">Go / No-Go</span>
        </div>
        <p class="track-payoff">Жми только на зелёную цель. Яркие приманки («СРОЧНО», «БОНУС») нужно игнорировать.</p>
      </article>
      <article class="track-card" id="goMatrixSet">
        <div class="track-top">
          <h3 class="track-name">Матрицы 3×3 (генератор)</h3>
          <span class="lvl-badge">5 задач</span>
        </div>
        <p class="track-payoff">Свежий процедурный набор геометрических закономерностей каждый раз.</p>
      </article>
      <article class="track-card" id="goNBack">
        <div class="track-top">
          <h3 class="track-name">Dual ${state.nbackLevel}-Back со звуком</h3>
          <span class="lvl-badge">Адаптивно</span>
        </div>
        <p class="track-payoff">Удержание позиции и звука на ${state.nbackLevel} шага назад. Тренирует концентрацию внимания.</p>
      </article>
    `;
    document.getElementById("goOddOne").onclick = () => { sfx("tap"); haptic("medium"); launchOddOneOut(null); };
    document.getElementById("goAntiBait").onclick = () => { sfx("tap"); haptic("medium"); launchAntiBait(null); };
    document.getElementById("goMatrixSet").onclick = () => {
      sfx("tap");
      haptic("medium");
      state.matrixAttempts += 1;
      saveState();
      const mats = GEN.generateMatrixSet(5, "m-" + Date.now()).map((m, i) => ({
        kind: "matrix", track: "focus", label: `МАТРИЦА ${i + 1} ИЗ 5`, item: m
      }));
      runMixedSession("ВЫДЕРЖКА", "Прогрессивные матрицы", mats, null);
    };
    document.getElementById("goNBack").onclick = () => { sfx("tap"); haptic("medium"); launchNBack(null); };
  }

  function launchOddOneOut(completeNodeIdx) {
    const rounds = GEN.generateOddOneOut(5, "odd-" + Date.now());
    let idx = 0, hits = 0, combo = 0, maxCombo = 0, earned = 0;
    const startedAt = Date.now();
    const body = openModal("ВЫДЕРЖКА · ВНИМАНИЕ", "Поиск сбоя 4×4", true);

    function renderGrid() {
      setModalProgress(idx / rounds.length);
      if (idx >= rounds.length) {
        setComboBadge(0);
        const sec = ((Date.now() - startedAt) / 1000).toFixed(1);
        const bonusSparks = 5;
        state.sparks = (state.sparks || 0) + bonusSparks;
        if (typeof completeNodeIdx === "number") completeDailyNode(completeNodeIdx);
        else saveState();
        sfx("win");
        haptic("success");
        body.innerHTML = `
          <div class="hero-card">
            <div class="hero-tag">ИТОГ СКАНИРОВАНИЯ · +${bonusSparks} ✦</div>
            <div class="big-num">${hits} <span style="font-size:16px;color:var(--text-2);">/ ${rounds.length}</span></div>
            <p class="hero-lead">Найдено сбоев без потери темпа.</p>
          </div>
          ${renderFinaleCards(earned, `x${maxCombo}`, `${sec} с`)}
          <button class="btn-primary" id="oddDone">Забрать опыт</button>
        `;
        document.getElementById("oddDone").onclick = () => { sfx("tap"); closeModal(); };
        return;
      }

      const r = rounds[idx];
      let locked = false;
      body.innerHTML = `
        <div class="prompt-context">СЕТКА ${idx + 1} ИЗ ${rounds.length} · НАЙДИ 1 ЛИШНИЙ ЭЛЕМЕНТ</div>
        <div class="odd-grid">
          ${r.cells.map((c, ci) => `<button type="button" class="odd-cell" data-ci="${ci}">${GEN.renderCellSvg(c)}</button>`).join("")}
        </div>
      `;
      body.querySelectorAll("[data-ci]").forEach((btn) => {
        btn.onclick = () => {
          if (locked) return;
          locked = true;
          const pick = parseInt(btn.getAttribute("data-ci"), 10);
          const ok = pick === r.oddIdx;
          if (ok) {
            hits++;
            combo++;
            if (combo > maxCombo) maxCombo = combo;
          } else {
            combo = 0;
          }
          setComboBadge(combo);
          earned += awardStepXp("focus", ok, combo).gain;
          btn.classList.add(ok ? "flash-ok" : "flash-err");
          if (!ok) {
            const real = body.querySelector(`[data-ci="${r.oddIdx}"]`);
            if (real) real.classList.add("flash-ok");
          }
          sfx(ok ? "ok" : "err", combo);
          haptic(ok ? "light" : "error");
          regTimeout(() => { idx++; renderGrid(); }, 480);
        };
      });
    }

    renderGrid();
  }

  function launchAntiBait(completeNodeIdx) {
    const baits = ["СРОЧНО ЖМИ!", "БОНУС ×10", "СЕКРЕТ +40 IQ", "ПОСЛЕДНИЙ ШАНС"];
    const total = 12;
    let step = 0, hits = 0, baitClicks = 0, misses = 0, curKind = "wait", responded = false;
    const startedAt = Date.now();
    const body = openModal("ВЫДЕРЖКА · 30 СЕК", "Анти-приманка", true);

    body.innerHTML = `
      <div class="prompt-card">
        <p class="prompt-main">Правило одно: нажимай только на <strong>ЗЕЛЁНЫЙ «ЦЕЛЬ»</strong>. Оранжевые кликбейт-приманки пропускай.</p>
      </div>
      <button class="btn-primary" id="abStart">Начать (12 сигналов)</button>
    `;

    document.getElementById("abStart").onclick = () => {
      getAudioCtx();
      sfx("tap");
      nextStimulus();
    };

    function nextStimulus() {
      setModalProgress(step / total);
      if (step >= total) {
        const okScore = Math.max(0, hits - baitClicks);
        const xpGain = Math.max(12, okScore * 5);
        awardBonusXp("focus", xpGain);
        const bonusSparks = 5;
        state.sparks = (state.sparks || 0) + bonusSparks;
        if (typeof completeNodeIdx === "number") completeDailyNode(completeNodeIdx);
        else saveState();
        sfx("win");
        haptic("success");
        const sec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        body.innerHTML = `
          <div class="hero-card">
            <div class="hero-tag">РЕЗУЛЬТАТ ВЫДЕРЖКИ · +${bonusSparks} ✦</div>
            <div class="big-num">${hits} <span style="font-size:16px;color:var(--text-2);">попаданий</span></div>
            <p class="hero-lead">Срывов на приманку: <strong>${baitClicks}</strong> · Пропусков цели: <strong>${misses}</strong>.</p>
          </div>
          ${renderFinaleCards(xpGain, `${hits}/${total}`, `${sec} с`)}
          <button class="btn-primary" id="abDone">Забрать опыт</button>
        `;
        document.getElementById("abDone").onclick = () => { sfx("tap"); closeModal(); };
        return;
      }

      responded = false;
      const isBait = Math.random() < 0.45;
      curKind = isBait ? "bait" : "go";
      const label = isBait ? baits[Math.floor(Math.random() * baits.length)] : "ЦЕЛЬ · ЖМИ";

      body.innerHTML = `
        <div class="prompt-context">СИГНАЛ ${step + 1} / ${total} · ПОПАДАНИЙ: ${hits} · СРЫВОВ: ${baitClicks}</div>
        <div id="abPad" class="pvt-pad ${curKind}">
          <div style="font-size:24px;font-weight:800;color:${isBait ? "var(--accent)" : "var(--ok)"};">${label}</div>
          <div style="font-size:12px;color:var(--text-2);margin-top:6px;">${isBait ? "Не нажимай — это приманка" : "Быстрое касание!"}</div>
        </div>
      `;

      const pad = document.getElementById("abPad");
      pad.addEventListener("pointerdown", () => {
        if (responded) return;
        responded = true;
        if (curKind === "go") {
          hits++;
          sfx("ok", hits);
          haptic("light");
          pad.innerHTML = `<div style="font-size:22px;font-weight:800;color:var(--ok);">ЕСТЬ</div>`;
        } else {
          baitClicks++;
          sfx("err");
          haptic("error");
          pad.className = "pvt-pad early";
          pad.innerHTML = `<div style="font-size:20px;font-weight:800;color:var(--err);">СРЫВ!</div>`;
        }
      });

      regTimeout(() => {
        if (!responded && curKind === "go") misses++;
        step++;
        nextStimulus();
      }, 1450);
    }
  }

  // --- 5. Pure PVT Reaction Test ---
  function launchPVT(trialsTotal, completeNodeIdx) {
    let trial = 0, phase = "wait", goAt = 0, waitTimer = null;
    const times = [];
    const startedAt = Date.now();
    const body = openModal("ЗАМЕР СОСТОЯНИЯ", "Скорость реакции (PVT)", true);

    function drawIntro() {
      body.innerHTML = `
        <div class="prompt-card">
          <p class="prompt-main">Нажимай на экран сразу, как появится зелёный сигнал. ${trialsTotal} замеров, около 20 секунд.</p>
        </div>
        <button class="btn-primary" id="pvtStart">Начать замер</button>
      `;
      document.getElementById("pvtStart").onclick = () => {
        getAudioCtx();
        sfx("tap");
        nextTrial();
      };
    }

    function nextTrial() {
      setModalProgress(trial / trialsTotal);
      if (trial >= trialsTotal) { finish(); return; }
      phase = "wait";
      body.innerHTML = `
        <div class="prompt-context">ЗАМЕР ${trial + 1} ИЗ ${trialsTotal}</div>
        <div id="pvtPad" class="pvt-pad waiting">
          <div style="font-size:19px;font-weight:700;">Жди зелёного сигнала...</div>
        </div>
      `;
      const pad = document.getElementById("pvtPad");
      pad.addEventListener("pointerdown", () => {
        if (phase === "wait") {
          clearTimeout(waitTimer);
          sfx("err");
          haptic("error");
          pad.className = "pvt-pad early";
          pad.innerHTML = `<div style="font-size:19px;font-weight:700;">Рано!</div>`;
          regTimeout(nextTrial, 750);
        } else if (phase === "go") {
          const rt = Math.round(performance.now() - goAt);
          times.push(rt);
          trial++;
          phase = "pause";
          sfx("ok", trial);
          haptic("medium");
          pad.className = "pvt-pad waiting";
          pad.innerHTML = `<div class="big-num">${rt} мс</div>`;
          regTimeout(nextTrial, 550);
        }
      });

      waitTimer = regTimeout(() => {
        phase = "go";
        goAt = performance.now();
        pad.className = "pvt-pad go";
        pad.innerHTML = `<div style="font-size:26px;font-weight:800;color:var(--ok);">ЖМИ!</div>`;
        playTone(640, 65, "sine", 0.08, 0);
      }, 1100 + Math.random() * 2100);
    }

    function finish() {
      setModalProgress(1);
      const sorted = times.slice().sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)] || 280;
      const lapses = times.filter((t) => t > 400).length;
      state.pvtHistory.push({
        ts: Date.now(),
        medianMs: median,
        lapses,
        sleepBucket: state.checkin.sleepBucket,
        screenBucket: state.checkin.screenBucket
      });
      if (state.pvtHistory.length > 150) state.pvtHistory.shift();

      const xpGain = median <= 265 ? 35 : median <= 325 ? 25 : 15;
      awardBonusXp("speed", xpGain);
      const bonusSparks = 5;
      state.sparks = (state.sparks || 0) + bonusSparks;
      if (typeof completeNodeIdx === "number") completeDailyNode(completeNodeIdx);
      else saveState();
      sfx("win");
      haptic("success");

      const sec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      const note = median <= 265 ? "Ясная голова, высокий темп." : median <= 325 ? "Нормальный рабочий темп." : "Есть утомление или влияние недосыпа.";
      body.innerHTML = `
        <div class="hero-card">
          <div class="hero-tag">ИТОГ PVT · +${bonusSparks} ✦</div>
          <div class="big-num">${median} <span style="font-size:16px;color:var(--text-2);">мс</span></div>
          <p class="hero-lead">${note} Сбоев >400 мс: ${lapses}.</p>
        </div>
        ${renderFinaleCards(xpGain, `${times.length}/${trialsTotal}`, `${sec} с`)}
        <button class="btn-primary" id="pvtDone">Сохранить результат</button>
      `;
      document.getElementById("pvtDone").onclick = () => { sfx("tap"); closeModal(); };
    }

    drawIntro();
  }

  // --- 6. Seeded Duel ---
  function launchDuel(incomingSeed) {
    const seed = incomingSeed || Math.random().toString(36).slice(2, 9);
    const rng = GEN.createRng("duel-" + seed);
    const mats = GEN.generateMatrixSet(2, "dmat-" + seed);
    const calcs = DATA.calcScenarios.slice().sort(() => rng() - 0.5).slice(0, 2);
    const facts = DATA.factScenarios.slice().sort(() => rng() - 0.5).slice(0, 1);
    const rounds = [
      { kind: "quiz", track: "calc", label: `ДУЭЛЬ ${seed} · 1/5`, item: calcs[0] },
      { kind: "quiz", track: "fact", label: `ДУЭЛЬ ${seed} · 2/5`, item: facts[0] },
      { kind: "matrix", track: "focus", label: `ДУЭЛЬ ${seed} · 3/5`, item: mats[0] },
      { kind: "quiz", track: "calc", label: `ДУЭЛЬ ${seed} · 4/5`, item: calcs[1] },
      { kind: "matrix", track: "focus", label: `ДУЭЛЬ ${seed} · 5/5`, item: mats[1] }
    ];

    const startedAt = Date.now();
    runMixedSession("ДУЭЛЬ", `Код: ${seed}`, rounds, (pattern) => {
      const sec = Math.round((Date.now() - startedAt) / 1000);
      const score = pattern.filter(Boolean).length;
      const boxes = pattern.map((x) => (x ? "🟩" : "🟥")).join(" ");
      const msg = `Cortex · Дуэль ${seed}\n${boxes} · ${score}/5 за ${sec} сек`;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(msg).catch(() => {});
      }
      showToast(`Дуэль ${seed}: результат скопирован`);
    });
  }

  // --- 7. Adaptive Dual N-Back ---
  function launchNBack(completeNodeIdx) {
    const N = state.nbackLevel || 2;
    const tokens = [
      { letter: "K", freq: 261.6 },
      { letter: "M", freq: 329.6 },
      { letter: "R", freq: 392.0 },
      { letter: "T", freq: 440.0 },
      { letter: "S", freq: 523.3 }
    ];
    const totalSteps = 12 + N;
    const seq = [];
    for (let i = 0; i < totalSteps; i++) {
      let pos = Math.floor(Math.random() * 9);
      let tokIdx = Math.floor(Math.random() * tokens.length);
      if (i >= N && Math.random() < 0.34) pos = seq[i - N].pos;
      if (i >= N && Math.random() < 0.34) tokIdx = seq[i - N].tokIdx;
      seq.push({ pos, tokIdx });
    }

    let step = 0, posHits = 0, posErr = 0, audHits = 0, audErr = 0, pickedPos = false, pickedAud = false;
    const startedAt = Date.now();
    const body = openModal("ВЫДЕРЖКА · SALA & GOBET 2019", `Dual ${N}-Back со звуком`, true);

    body.innerHTML = `
      <div class="prompt-card">
        <p class="prompt-main">Отмечай совпадение позиции или звука ровно <strong>${N} шаг(а) назад</strong>. Тренирует концентрацию внимания.</p>
      </div>
      <button class="btn-primary" id="nbStart">Начать (${totalSteps} шагов)</button>
    `;

    document.getElementById("nbStart").onclick = () => {
      getAudioCtx();
      sfx("tap");
      body.innerHTML = `
        <div class="prompt-context" id="nbProg">Шаг 1 / ${totalSteps}</div>
        <div class="nback-grid">
          ${Array.from({ length: 9 }).map((_, i) => `<div class="nback-cell" id="nbCell${i}"></div>`).join("")}
        </div>
        <div class="stroop-btns" style="margin-top:8px;">
          <button class="stroop-btn" id="btnPosMatch">Позиция (${N})</button>
          <button class="stroop-btn" id="btnAudMatch">Звук (${N})</button>
        </div>
      `;

      const bPos = document.getElementById("btnPosMatch");
      const bAud = document.getElementById("btnAudMatch");

      bPos.onclick = () => {
        if (step < N || pickedPos) return;
        pickedPos = true;
        const ok = seq[step].pos === seq[step - N].pos;
        if (ok) posHits++; else posErr++;
        bPos.classList.add(ok ? "flash-ok" : "flash-err");
        sfx(ok ? "ok" : "err", posHits + audHits);
        haptic(ok ? "light" : "error");
      };
      bAud.onclick = () => {
        if (step < N || pickedAud) return;
        pickedAud = true;
        const ok = seq[step].tokIdx === seq[step - N].tokIdx;
        if (ok) audHits++; else audErr++;
        bAud.classList.add(ok ? "flash-ok" : "flash-err");
        sfx(ok ? "ok" : "err", posHits + audHits);
        haptic(ok ? "light" : "error");
      };

      function showStep() {
        setModalProgress(step / totalSteps);
        if (step >= totalSteps) {
          const targets = seq.slice(N).reduce((acc, s, i) => acc + (s.pos === seq[i].pos ? 1 : 0) + (s.tokIdx === seq[i].tokIdx ? 1 : 0), 0);
          const hits = posHits + audHits;
          const errs = posErr + audErr;
          const acc = targets > 0 ? Math.max(0, Math.round(((hits - errs * 0.5) / targets) * 100)) : 100;
          let msg = `Уровень остаётся ${N}-Back.`;
          if (acc >= 80 && N < 4) { state.nbackLevel = N + 1; msg = `Точность ${acc}% — следующий запуск будет ${N + 1}-Back.`; }
          else if (acc < 45 && N > 1) { state.nbackLevel = N - 1; msg = `Точность ${acc}% — снизили до ${N - 1}-Back для комфорта.`; }

          const xpGain = Math.max(15, hits * 6);
          awardBonusXp("focus", xpGain);
          const bonusSparks = 5;
          state.sparks = (state.sparks || 0) + bonusSparks;
          if (typeof completeNodeIdx === "number") completeDailyNode(completeNodeIdx);
          else saveState();
          sfx("win");
          haptic("success");

          const sec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
          body.innerHTML = `
            <div class="hero-card">
              <div class="hero-tag">DUAL ${N}-BACK ЗАВЕРШЁН · +${bonusSparks} ✦</div>
              <div class="big-num">${hits} <span style="font-size:16px;color:var(--text-2);">попаданий</span></div>
              <p class="hero-lead">Ошибок: ${errs}. ${msg}</p>
            </div>
            ${renderFinaleCards(xpGain, `${acc}%`, `${sec} с`)}
            <button class="btn-primary" id="nbDone">Забрать опыт</button>
          `;
          document.getElementById("nbDone").onclick = () => { sfx("tap"); closeModal(); };
          return;
        }

        pickedPos = false; pickedAud = false;
        bPos.classList.remove("flash-ok", "flash-err");
        bAud.classList.remove("flash-ok", "flash-err");
        document.getElementById("nbProg").textContent = step < N
          ? `Шаг ${step + 1}/${totalSteps} · запоминай`
          : `Шаг ${step + 1}/${totalSteps} · сравни с ${N} назад`;

        for (let i = 0; i < 9; i++) {
          const c = document.getElementById(`nbCell${i}`);
          c.classList.remove("lit");
          c.textContent = "";
        }
        const cur = seq[step];
        const tok = tokens[cur.tokIdx];
        const cell = document.getElementById(`nbCell${cur.pos}`);
        cell.classList.add("lit");
        cell.textContent = state.soundEnabled ? "●" : tok.letter;
        speakLetter(tok.letter, tok.freq);

        regTimeout(() => { cell.classList.remove("lit"); cell.textContent = ""; }, 1150);
        regTimeout(() => {
          if (step >= N) {
            if (seq[step].pos === seq[step - N].pos && !pickedPos) posErr++;
            if (seq[step].tokIdx === seq[step - N].tokIdx && !pickedAud) audErr++;
          }
          step++;
          showStep();
        }, 2150);
      }

      showStep();
    };
  }

  // --- 8. Daily Chest & Art Gallery Inspection ---
  function chestSvgHtml() {
    return `
      <svg viewBox="0 0 120 110" width="126" height="116" aria-hidden="true">
        <ellipse cx="60" cy="96" rx="44" ry="8" fill="rgba(0,0,0,0.45)"/>
        <rect x="20" y="42" width="80" height="50" rx="10" fill="#262A32" stroke="#F5B041" stroke-width="4"/>
        <path d="M18 44 C18 22, 102 22, 102 44 Z" fill="#323844" stroke="#F5B041" stroke-width="4"/>
        <rect x="20" y="46" width="80" height="8" fill="#F5B041"/>
        <rect x="46" y="40" width="28" height="22" rx="6" fill="#F5B041" stroke="#C5831C" stroke-width="2"/>
        <circle cx="60" cy="50" r="3.5" fill="#191B1F"/>
        <path d="M58 51 L62 51 L61 57 L59 57 Z" fill="#191B1F"/>
      </svg>
    `;
  }

  function launchChestModal() {
    ensureTodayNodes();
    const alreadyDone = state.dailyNodes.completed.includes(3);
    const body = openModal("УЗЕЛ 4 · НАГРАДА", "Сундук дня", false);

    if (alreadyDone) {
      body.innerHTML = `
        <div class="hero-card">
          <div class="hero-tag">СУНДУК УЖЕ ОТКРЫТ СЕГОДНЯ</div>
          <h3 class="hero-title">Возвращайся завтра</h3>
          <p class="hero-lead">Все узлы маршрута на сегодня закрыты. Картины ждут в разделе «Прогресс → Галерея».</p>
        </div>
        <button class="btn-primary" id="chestBack" type="button">Понятно</button>
      `;
      document.getElementById("chestBack").onclick = () => { sfx("tap"); closeModal(); };
      return;
    }

    body.innerHTML = `
      <div class="chest-stage">
        <div class="hero-tag">МАРШРУТ ПРОЙДЕН</div>
        <button type="button" class="chest-btn" id="btnOpenChest" aria-label="Открыть сундук дня">
          ${chestSvgHtml()}
        </button>
        <p style="font-size:15px;font-weight:700;color:var(--text);margin:0;">Нажми на сундук, чтобы открыть</p>
        <p style="font-size:12.5px;color:var(--text-2);margin:0;">Внутри: Искры ✦ и новая картина в коллекцию</p>
      </div>
    `;

    document.getElementById("btnOpenChest").onclick = () => {
      const sparksWon = 15 + Math.floor(Math.random() * 11);
      state.sparks = (state.sparks || 0) + sparksWon;

      const gallery = DATA.artGallery || [];
      const lockedArts = gallery.filter((a) => !state.unlockedArt.includes(a.id));
      let unlockedNow = null;
      let extraText = "";

      if (lockedArts.length > 0) {
        unlockedNow = lockedArts[Math.floor(Math.random() * lockedArts.length)];
        state.unlockedArt.push(unlockedNow.id);
      } else if (state.freezes < 2) {
        state.freezes += 1;
        extraText = "+1 Заморозка серии ❄ (вся галерея собрана!)";
      } else {
        state.sparks += 20;
        extraText = "+20 ✦ сверху (вся галерея собрана и заморозки полны)";
      }

      completeDailyNode(3);
      saveState();
      sfx("chest");
      haptic("success");

      const pluralSparks = (n) => {
        const mod10 = n % 10, mod100 = n % 100;
        if (mod10 === 1 && mod100 !== 11) return "Искра";
        if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "Искры";
        return "Искр";
      };

      body.innerHTML = `
        <div class="reward-reveal">
          <div class="hero-card" style="border-color:var(--gold);">
            <div class="hero-tag" style="color:var(--gold);">НАГРАДА ПОЛУЧЕНА</div>
            <div class="big-num" style="color:var(--gold);">+${sparksWon} ✦ ${pluralSparks(sparksWon)}</div>
            ${extraText ? `<p class="hero-lead">${extraText}</p>` : ""}
          </div>
          ${unlockedNow ? `
            <div class="card" style="padding:0;overflow:hidden;border-color:var(--border);">
              <img src="${unlockedNow.img}" alt="${unlockedNow.title}" style="width:100%;aspect-ratio:16/10;object-fit:cover;display:block;" />
              <div style="padding:13px 14px;">
                <div style="font-family:var(--mono);font-size:10px;color:var(--accent);text-transform:uppercase;">НОВАЯ КАРТИНА (${state.unlockedArt.length} / ${gallery.length})</div>
                <h3 style="font-size:16px;font-weight:800;margin:4px 0 2px;">${unlockedNow.title}</h3>
                <div style="font-size:12px;color:var(--text-2);margin-bottom:8px;">${unlockedNow.author}</div>
                <p style="font-size:13px;color:var(--text);line-height:1.45;margin:0;">${unlockedNow.insight}</p>
              </div>
            </div>
          ` : ""}
          <button class="btn-primary ok-btn" id="btnChestCollect" type="button">Забрать в коллекцию</button>
        </div>
      `;
      document.getElementById("btnChestCollect").onclick = () => { sfx("tap"); closeModal(); };
    };
  }

  function openArtModal(art) {
    const body = openModal("ГАЛЕРЕЯ · КЛАССИКА", art.title, false);
    body.innerHTML = `
      <div class="card" style="padding:0;overflow:hidden;">
        <img src="${art.img}" alt="${art.title}" style="width:100%;display:block;" />
        <div style="padding:14px;">
          <div style="font-family:var(--mono);font-size:11px;color:var(--accent);margin-bottom:4px;">${art.author}</div>
          <p style="font-size:13.5px;color:var(--text);line-height:1.5;margin:0;">${art.insight}</p>
        </div>
      </div>
      <button class="btn-secondary" id="btnCloseArt" type="button">Закрыть</button>
    `;
    document.getElementById("btnCloseArt").onclick = () => { sfx("tap"); closeModal(); };
  }

  // --- Check-in Sheet & Share & About ---
  function openCheckinModal() {
    const body = openModal("СОСТОЯНИЕ СЕГОДНЯ", "Быстрая отметка (2 тапа)", false);
    function draw() {
      const c = state.checkin;
      body.innerHTML = `
        <div class="card">
          <div class="section-title" style="margin-bottom:4px;">Сколько спал прошлой ночью</div>
          <div class="chip-row">
            ${[["<6", "<6 ч"], ["6-7", "6–7 ч"], ["7-8", "7–8 ч"], ["8+", "8+ ч"]].map(([k, lbl]) => `
              <button class="chip-opt ${c.sleepBucket === k ? "active" : ""}" data-sleep="${k}">${lbl}</button>
            `).join("")}
          </div>
        </div>
        <div class="card">
          <div class="section-title" style="margin-bottom:4px;">Короткие видео (Reels / TikTok)</div>
          <div class="chip-row">
            ${[["<1", "<1 ч"], ["1-2", "1–2 ч"], ["3+", "3+ ч"]].map(([k, lbl]) => `
              <button class="chip-opt ${c.screenBucket === k ? "active" : ""}" data-screen="${k}">${lbl}</button>
            `).join("")}
          </div>
        </div>
        <div class="card">
          <div class="section-title" style="margin-bottom:4px;">Дополнительно</div>
          <div class="chip-row">
            <button class="chip-opt ${c.workout ? "active" : ""}" id="togWork">Тренировка / бег</button>
            <button class="chip-opt ${c.creatine ? "active" : ""}" id="togCrea">Креатин 5г</button>
          </div>
        </div>
        <button class="btn-primary" id="saveCheckinBtn">Сохранить</button>
      `;
      body.querySelectorAll("[data-sleep]").forEach((b) => {
        b.onclick = () => { state.checkin.sleepBucket = b.getAttribute("data-sleep"); sfx("tap"); haptic("light"); draw(); };
      });
      body.querySelectorAll("[data-screen]").forEach((b) => {
        b.onclick = () => { state.checkin.screenBucket = b.getAttribute("data-screen"); sfx("tap"); haptic("light"); draw(); };
      });
      document.getElementById("togWork").onclick = () => { state.checkin.workout = !state.checkin.workout; sfx("tap"); haptic("light"); draw(); };
      document.getElementById("togCrea").onclick = () => { state.checkin.creatine = !state.checkin.creatine; sfx("tap"); haptic("light"); draw(); };
      document.getElementById("saveCheckinBtn").onclick = () => {
        saveState();
        sfx("win");
        haptic("success");
        showToast("Состояние обновлено");
        closeModal();
      };
    }
    draw();
  }

  function shareDailyResult() {
    if (!state.dailyResult) return;
    const setNum = Math.max(1, dayNumber());
    const lastPvt = state.pvtHistory[state.pvtHistory.length - 1];
    const boxes = state.dailyResult.pattern.map((ok) => (ok ? "🟩" : "🟥")).join(" ");
    const text = `Cortex · Сет #${setNum}\n${boxes} (${state.dailyResult.score}/${state.dailyResult.total})${lastPvt ? `\nТемп: ${lastPvt.medianMs} мс` : ""}`;
    sfx("tap");
    haptic("medium");
    if (tg && tg.switchInlineQuery) {
      try { tg.switchInlineQuery(text, ["users", "groups", "channels"]); return; } catch (_) {}
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast("Результат скопирован для чата!"));
    }
  }

  function openAboutModal() {
    const body = openModal("ИНФО", "О приложении Cortex", false);
    body.innerHTML = `
      <div class="card">
        <div class="section-title" style="margin-bottom:6px;">Честный дисклеймер</div>
        <p style="font-size:13.5px;color:var(--text-2);line-height:1.5;margin:0;">
          Cortex — образовательный тренажёр внимания, бытового расчёта и ясности речи. Приложение не является медицинским прибором или клиническим тестом IQ.
        </p>
      </div>
      <button class="btn-secondary" id="btnResetAll" style="color:var(--err);border-color:rgba(229,83,83,0.4);">
        Сбросить весь прогресс
      </button>
    `;
    document.getElementById("btnResetAll").onclick = () => {
      state = JSON.parse(JSON.stringify(DEFAULT_STATE));
      seenIds = [];
      saveState();
      saveSeenIds();
      sfx("err");
      haptic("heavy");
      showToast("Прогресс сброшен");
      closeModal();
    };
  }

  // --- Bootstrap ---
  document.addEventListener("DOMContentLoaded", () => {
    if (tg) {
      try {
        tg.ready();
        tg.expand();
        tg.enableClosingConfirmation();
        if (tg.BackButton) {
          tg.BackButton.onClick(() => {
            const ov = document.getElementById("modalOverlay");
            if (ov && !ov.classList.contains("hidden")) closeModal();
          });
        }
      } catch (_) {}
      syncCloud();
    }

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfx("tap");
        haptic("light");
        currentTab = btn.getAttribute("data-tab");
        render();
      });
    });

    document.getElementById("modalClose").addEventListener("click", () => { sfx("tap"); haptic("light"); closeModal(); });
    document.getElementById("btnCheckin").addEventListener("click", () => { sfx("tap"); haptic("light"); openCheckinModal(); });
    document.getElementById("btnSound").addEventListener("click", () => {
      state.soundEnabled = !state.soundEnabled;
      saveState();
      haptic("light");
      if (state.soundEnabled) sfx("ok", 1);
      render();
      showToast(state.soundEnabled ? "Звук включён" : "Звук выключен");
    });

    const pillSparks = document.getElementById("pillSparks");
    if (pillSparks) {
      pillSparks.style.cursor = "pointer";
      pillSparks.addEventListener("click", () => {
        sfx("tap");
        currentTab = "progress";
        render();
        showToast("Искры ✦ трать на заморозку серии и собирай картины!");
      });
    }

    render();

    const duelSeed = new URLSearchParams(window.location.search).get("duel");
    if (duelSeed) {
      state.onboarded = true;
      saveState();
      render();
      regTimeout(() => launchDuel(duelSeed), 250);
    }
  });
})();
