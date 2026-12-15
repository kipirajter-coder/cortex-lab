(function () {
  "use strict";

  const DATA = window.CORTEX_DATA;
  const GEN = window.CORTEX_GEN;
  const STORAGE_KEY = "cortex_v3_state";
  const SEEN_KEY = "cortex_v3_seen";
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;

  const DEFAULT_STATE = {
    onboarded: false,
    soundEnabled: true,
    nbackLevel: 2,
    streak: 0,
    lastDailyDate: "",
    dailyResult: null, // { date, pattern: [bool..], score, total, avgMs }
    checkin: {
      sleepBucket: "6-7", // "<6" | "6-7" | "7-8" | "8+"
      screenBucket: "1-2", // "<1" | "1-2" | "3+"
      workout: false,
      creatine: false
    },
    skills: {
      calc: 25,
      fact: 25,
      speech: 25,
      focus: 25,
      speed: 25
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
    } catch (_) { return null; }
  }

  function playTone(freq, ms, type) {
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || "sine";
      osc.frequency.value = freq;
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + ms / 1000);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + ms / 1000 + 0.02);
    } catch (_) {}
  }

  function speakLetter(letter, freq) {
    if (!state.soundEnabled) return;
    playTone(freq, 200, "triangle");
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
  function mergeState(parsed) {
    return {
      onboarded: !!parsed.onboarded,
      soundEnabled: parsed.soundEnabled !== undefined ? parsed.soundEnabled : true,
      nbackLevel: parsed.nbackLevel || 2,
      streak: parsed.streak || 0,
      lastDailyDate: parsed.lastDailyDate || "",
      dailyResult: parsed.dailyResult || null,
      checkin: Object.assign({}, DEFAULT_STATE.checkin, parsed.checkin || {}),
      skills: Object.assign({}, DEFAULT_STATE.skills, parsed.skills || {}),
      pvtHistory: Array.isArray(parsed.pvtHistory) ? parsed.pvtHistory : [],
      matrixAttempts: parsed.matrixAttempts || 0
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
        if (Array.isArray(arr)) return arr.slice(-45);
      }
    } catch (_) {}
    return [];
  }

  function saveSeenIds() {
    try {
      const json = JSON.stringify(seenIds.slice(-45));
      localStorage.setItem(SEEN_KEY, json);
      if (tg && tg.CloudStorage && json.length < 3800) {
        tg.CloudStorage.setItem(SEEN_KEY, json, () => {});
      }
    } catch (_) {}
  }

  function markSeen(id) {
    if (!id) return;
    seenIds = seenIds.filter((x) => x !== id);
    seenIds.push(id);
    if (seenIds.length > 45) seenIds = seenIds.slice(-45);
    saveSeenIds();
  }

  function pickUnseen(pool, count) {
    const unseen = pool.filter((item) => !seenIds.includes(item.id));
    const shuffledUnseen = unseen.slice().sort(() => Math.random() - 0.5);
    if (shuffledUnseen.length >= count) {
      return shuffledUnseen.slice(0, count);
    }
    const rest = pool.filter((item) => seenIds.includes(item.id)).sort(() => Math.random() - 0.5);
    return [...shuffledUnseen, ...rest].slice(0, count);
  }

  function saveState() {
    try {
      const json = JSON.stringify(state);
      localStorage.setItem(STORAGE_KEY, json);
      if (tg && tg.CloudStorage) {
        let cloudJson = json;
        if (cloudJson.length >= 3800) {
          const trimmed = Object.assign({}, state, { pvtHistory: state.pvtHistory.slice(-45) });
          cloudJson = JSON.stringify(trimmed);
        }
        if (cloudJson.length < 3800) {
          tg.CloudStorage.setItem(STORAGE_KEY, cloudJson, () => {});
        }
      }
    } catch (_) {}
  }

  function syncCloud() {
    if (!tg || !tg.CloudStorage) return;
    try {
      tg.CloudStorage.getItem(STORAGE_KEY, (err, val) => {
        if (!err && val) {
          try {
            const cloud = JSON.parse(val);
            if ((cloud.pvtHistory || []).length > state.pvtHistory.length || (!state.onboarded && cloud.onboarded)) {
              state = mergeState(cloud);
              localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
              render();
            }
          } catch (_) {}
        }
      });
      tg.CloudStorage.getItem(SEEN_KEY, (err, val) => {
        if (!err && val) {
          try {
            const arr = JSON.parse(val);
            if (Array.isArray(arr) && arr.length > seenIds.length) {
              seenIds = arr.slice(-45);
              localStorage.setItem(SEEN_KEY, JSON.stringify(seenIds));
            }
          } catch (_) {}
        }
      });
    } catch (_) {}
  }

  function bumpSkill(key, delta) {
    const cur = state.skills[key] || 25;
    state.skills[key] = Math.max(15, Math.min(100, Math.round(cur + delta)));
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.add("hidden"), 2300);
  }

  function regTimeout(fn, ms) {
    const id = setTimeout(fn, ms);
    activeTimers.push({ type: "t", id });
    return id;
  }

  function regInterval(fn, ms) {
    const id = setInterval(fn, ms);
    activeTimers.push({ type: "i", id });
    return id;
  }

  function clearActiveTimers() {
    activeTimers.forEach((t) => (t.type === "t" ? clearTimeout(t.id) : clearInterval(t.id)));
    activeTimers = [];
  }

  // --- SVG Deceptive Chart for Fact Track ---
  function renderFactChart(chart) {
    if (!chart) return "";
    const w = 280, h = 112, padL = 32, padB = 22, padT = 18;
    const min = chart.yMin;
    const max = Math.max(...chart.values) + 1;
    const barW = 34;
    const step = (w - padL - 16) / chart.values.length;

    return `
      <div style="background:#111214;border:1px solid var(--border);border-radius:10px;padding:10px;margin-top:10px;">
        <div style="font-size:11px;color:var(--text-2);font-family:var(--mono);margin-bottom:4px;">${chart.title}</div>
        <svg viewBox="0 0 ${w} ${h}" width="100%" height="106">
          <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${h - padB}" stroke="#3A3E48" stroke-width="1"/>
          <line x1="${padL}" y1="${h - padB}" x2="${w - 8}" y2="${h - padB}" stroke="#3A3E48" stroke-width="1"/>
          <text x="${padL - 4}" y="${h - padB}" text-anchor="end" fill="#9E9D99" font-size="9" font-family="monospace">${min}</text>
          <text x="${padL - 4}" y="${padT + 6}" text-anchor="end" fill="#9E9D99" font-size="9" font-family="monospace">${max}</text>
          ${chart.values.map((v, i) => {
            const x = padL + 12 + i * step;
            const barH = Math.max(6, ((v - min) / (max - min)) * (h - padB - padT));
            const y = h - padB - barH;
            const isLast = i === chart.values.length - 1;
            return `
              <rect x="${x}" y="${y}" width="${barW}" height="${barH}" rx="4" fill="${isLast ? "#EB6A42" : "#383C46"}"/>
              <text x="${x + barW / 2}" y="${y - 4}" text-anchor="middle" fill="#F2F0EC" font-size="9" font-family="monospace">${v}</text>
              <text x="${x + barW / 2}" y="${h - 7}" text-anchor="middle" fill="#9E9D99" font-size="9" font-family="monospace">${chart.labels[i]}</text>
            `;
          }).join("")}
        </svg>
      </div>
    `;
  }

  // --- Main Render ---
  function render() {
    const container = document.getElementById("mainContent");
    const nav = document.getElementById("bottomNav");

    // Top check-in pill summary
    const sleepMap = { "<6": "<6ч", "6-7": "6-7ч", "7-8": "7-8ч", "8+": "8+ч" };
    const dot = document.getElementById("checkinDot");
    const sum = document.getElementById("checkinSummary");
    const tired = state.checkin.sleepBucket === "<6" || state.checkin.screenBucket === "3+";
    dot.className = "dot-status " + (tired ? "tired" : "fresh");
    sum.textContent = `Сон ${sleepMap[state.checkin.sleepBucket] || "6-7ч"}`;

    const sIcon = document.getElementById("soundIcon");
    if (sIcon) sIcon.textContent = state.soundEnabled ? "🔊" : "🔇";

    if (!state.onboarded) {
      nav.style.display = "none";
      container.innerHTML = renderOnboarding();
      bindEvents();
      return;
    }

    nav.style.display = "grid";
    document.querySelectorAll(".nav-btn").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-tab") === currentTab);
    });

    if (currentTab === "today") container.innerHTML = renderTodayTab();
    else if (currentTab === "tracks") container.innerHTML = renderTracksTab();
    else if (currentTab === "progress") container.innerHTML = renderProgressTab();

    bindEvents();
  }

  function renderOnboarding() {
    return `
      <div class="hero-card" style="margin-top:8px;">
        <div class="hero-tag">БЫСТРАЯ ПРОВЕРКА · 45 СЕК</div>
        <h1 class="hero-title">Насколько свежая сейчас голова?</h1>
        <p class="hero-lead">
          Никаких анкет и графиков на входе. Пройди короткий тест из 3 шагов: скорость реакции, одна визуальная матрица и одна бытовая уловка на числа.
        </p>
        <div class="round-dots">
          <div class="round-dot"></div>
          <div class="round-dot"></div>
          <div class="round-dot"></div>
        </div>
        <button class="btn-primary" id="btnStartFtue" type="button">Начать проверку</button>
      </div>
      <button class="btn-secondary" id="btnSkipFtue" type="button" style="background:transparent;color:var(--text-2);">
        Пропустить и открыть приложение
      </button>
    `;
  }

  function renderTodayTab() {
    const today = todayKey();
    const doneToday = state.dailyResult && state.dailyResult.date === today;
    const lastPvt = state.pvtHistory[state.pvtHistory.length - 1];
    const setNum = Math.max(1, dayNumber());

    let heroHtml = "";
    if (!doneToday) {
      heroHtml = `
        <section class="hero-card">
          <div class="hero-tag">СЕТ ДНЯ #${setNum} · ~3 МИНУТЫ</div>
          <h1 class="hero-title">4 задачи из жизни — на одном экране</h1>
          <p class="hero-lead">
            Расчёт с деньгами, поиск подвоха в фактах, точная формулировка и визуальная логика. Новый набор каждый день.
          </p>
          <div class="round-dots">
            <div class="round-dot"></div><div class="round-dot"></div><div class="round-dot"></div><div class="round-dot"></div>
          </div>
          <button class="btn-primary" id="btnDailySet" type="button">Пройти сет дня</button>
        </section>
      `;
    } else {
      const r = state.dailyResult;
      const boxes = r.pattern.map((ok) => (ok ? "🟩" : "🟥")).join(" ");
      heroHtml = `
        <section class="hero-card">
          <div class="hero-tag">СЕТ ДНЯ #${setNum} ПРОЙДЕН</div>
          <h1 class="hero-title">${r.score} из ${r.total} верно</h1>
          <div class="wordle-box">
            Cortex · Сет #${setNum}<br/>
            ${boxes}<br/>
            ${lastPvt ? `Темп: ${lastPvt.medianMs} мс · ` : ""}Серия: ${state.streak} дн.
          </div>
          <button class="btn-primary" id="btnShareDaily" type="button">Отправить результат в чат</button>
        </section>
      `;
    }

    return `
      <div class="today-meta">
        <span>Ежедневный ритуал</span>
        <span class="streak-chip">Серия: ${state.streak} дн.</span>
      </div>

      ${heroHtml}

      <div class="section-head">
        <h3 class="section-title">Быстрые режимы</h3>
      </div>

      <div class="split-row">
        <button class="mini-tile" data-action="pvt" type="button">
          <span class="mini-tile-kicker">30 сек · бдительность</span>
          <span class="mini-tile-title">Скорость сейчас</span>
          <span class="mini-tile-sub">${lastPvt ? lastPvt.medianMs + " мс" : "проверить усталость"}</span>
        </button>
        <button class="mini-tile" data-action="duel" type="button">
          <span class="mini-tile-kicker">60 сек · общий сид</span>
          <span class="mini-tile-title">Дуэль с другом</span>
          <span class="mini-tile-sub">одинаковые задачи</span>
        </button>
      </div>
    `;
  }

  function renderTracksTab() {
    return `
      <div class="section-head" style="margin-top:0;">
        <h3 class="section-title">Прикладные навыки</h3>
        <span class="section-meta">4 трека</span>
      </div>

      <article class="track-card" data-track="calc">
        <div class="track-top">
          <h3 class="track-name">Холодный расчёт</h3>
          <span class="track-tag">${state.skills.calc}%</span>
        </div>
        <p class="track-payoff">Не переплачивать на скидках, процентах и не ошибаться в оценке шансов.</p>
        <div class="track-foot"><span>ОЦЕНКА НА ГЛАЗ · 4 КЕЙСА</span><strong>НАЧАТЬ →</strong></div>
      </article>

      <article class="track-card" data-track="fact">
        <div class="track-top">
          <h3 class="track-name">Чистый факт</h3>
          <span class="track-tag">${state.skills.fact}%</span>
        </div>
        <p class="track-payoff">За секунды замечать подмену в новостях, графиках и рекламе.</p>
        <div class="track-foot"><span>ПОЛЗУНОК ШКАЛЫ · 4 КЕЙСА</span><strong>НАЧАТЬ →</strong></div>
      </article>

      <article class="track-card" data-track="speech">
        <div class="track-top">
          <h3 class="track-name">Точная мысль</h3>
          <span class="track-tag">${state.skills.speech}%</span>
        </div>
        <p class="track-payoff">Писать и спорить ясно, без воды, канцелярита и путаницы в словах.</p>
        <div class="track-foot"><span>СЖАТИЕ ФРАЗ · СМЫСЛ · 4 КЕЙСА</span><strong>НАЧАТЬ →</strong></div>
      </article>

      <article class="track-card" data-track="focus-menu">
        <div class="track-top">
          <h3 class="track-name">Выдержка</h3>
          <span class="track-tag">${state.skills.focus}%</span>
        </div>
        <p class="track-payoff">Возвращать собранность после долгой ленты коротких видео и отсеивать ложные стимулы.</p>
        <div class="track-foot"><span>ПОИСК СБОЯ · АНТИ-ПРИМАНКА · МАТРИЦЫ</span><strong>ОТКРЫТЬ →</strong></div>
      </article>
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
      const val = (state.skills[ax.key] || 25) / 100;
      const a = angleAt(i);
      return `${(cx + rMax * val * Math.cos(a)).toFixed(1)},${(cy + rMax * val * Math.sin(a)).toFixed(1)}`;
    }).join(" ");

    const labels = axes.map((ax, i) => {
      const a = angleAt(i);
      const lx = cx + (rMax + 20) * Math.cos(a);
      const ly = cy + (rMax + 16) * Math.sin(a) + 3;
      return `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" fill="#9E9D99" font-size="10.5" font-weight="600">${ax.label}</text>`;
    }).join("");

    return `
      <svg viewBox="0 0 260 228" width="100%" height="218" style="display:block;margin:0 auto;">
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
    return `
      <section class="card">
        <div class="section-head" style="margin-top:0;">
          <h3 class="section-title">Профиль навыков</h3>
          <span class="section-meta">по твоим ответам</span>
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
    if (startFtue) startFtue.onclick = () => { haptic("medium"); launchFTUE(); };

    const skipFtue = document.getElementById("btnSkipFtue");
    if (skipFtue) skipFtue.onclick = () => {
      state.onboarded = true;
      saveState();
      haptic("light");
      render();
    };

    const dailyBtn = document.getElementById("btnDailySet");
    if (dailyBtn) dailyBtn.onclick = () => { haptic("medium"); launchDailySet(); };

    const shareBtn = document.getElementById("btnShareDaily");
    if (shareBtn) shareBtn.onclick = shareDailyResult;

    document.querySelectorAll("[data-action]").forEach((el) => {
      el.onclick = () => {
        haptic("medium");
        const act = el.getAttribute("data-action");
        if (act === "pvt") launchPVT(5);
        else if (act === "duel") launchDuel();
      };
    });

    document.querySelectorAll("[data-track]").forEach((el) => {
      el.onclick = () => {
        haptic("medium");
        const t = el.getAttribute("data-track");
        if (t === "calc") {
          const useGenSlider = Math.random() < 0.65;
          const sg = useGenSlider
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
        } else if (t === "focus-menu") openFocusMenu();
      };
    });

    document.querySelectorAll("[data-filter]").forEach((p) => {
      p.onclick = () => {
        haptic("light");
        scienceFilter = p.getAttribute("data-filter");
        render();
      };
    });

    const aboutBtn = document.getElementById("btnAboutApp");
    if (aboutBtn) aboutBtn.onclick = () => { haptic("light"); openAboutModal(); };

    const pvtModeBtn = document.getElementById("btnPvtMode");
    if (pvtModeBtn) {
      pvtModeBtn.onclick = () => {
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

  // --- Modal Management ---
  function openModal(kicker, title, showProgress) {
    clearActiveTimers();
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
    try { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); } catch (_) {}
    document.getElementById("modalOverlay").classList.add("hidden");
    document.getElementById("modalBody").innerHTML = "";
    if (tg && tg.BackButton) { try { tg.BackButton.hide(); } catch (_) {} }
    render();
  }

  // --- 1. FTUE 45-Second Check ---
  function launchFTUE() {
    const body = openModal("ПРОВЕРКА · 3 ШАГА", "Состояние головы сейчас", true);
    let pvtTimes = [];
    let matrixOk = false;
    let calcOk = false;

    // Step 1: 3 quick PVT taps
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
          haptic("error");
          pad.className = "pvt-pad early";
          pad.innerHTML = `<div style="font-size:18px;font-weight:700;">Слишком рано</div>`;
          regTimeout(runTapStep, 700);
        } else if (phase === "go") {
          const rt = Math.round(performance.now() - goAt);
          pvtTimes.push(rt);
          tapIdx++;
          phase = "pause";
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
        playTone(620, 60, "sine");
      }, 900 + Math.random() * 1700);
    }

    // Step 2: 1 Matrix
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
          haptic(matrixOk ? "light" : "medium");
          runTrapStep();
        };
      });
    }

    // Step 3: Random Domain Hook (calc generator / fact / speech)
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
      if (calcOk) bumpSkill(trackKey, 10);
      if (matrixOk) bumpSkill("focus", 10);
      bumpSkill("speed", median < 280 ? 15 : 6);
      saveState();
      haptic("success");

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
          <div class="hero-tag">ГОТОВО</div>
          <div class="big-num">${median} <span style="font-size:16px;color:var(--text-2);">мс</span></div>
          <p class="hero-lead">${speedText} ${trapText}</p>
        </div>
        <button class="btn-primary" id="ftueDone" type="button">Перейти к Сету дня</button>
      `;
      document.getElementById("ftueDone").onclick = closeModal;
    }

    runTapStep();
  }

  // --- 2. Daily Set (4 mixed rounds with interactive mechanics) ---
  function launchDailySet() {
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

    runMixedSession("СЕТ ДНЯ", "Ежедневный микс", rounds, (pattern) => {
      const score = pattern.filter(Boolean).length;
      const yesterday = new Date(Date.now() - 86400000);
      const yKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;
      if (state.lastDailyDate === yKey) state.streak += 1;
      else if (state.lastDailyDate !== today) state.streak = 1;
      state.lastDailyDate = today;
      state.dailyResult = { date: today, pattern, score, total: rounds.length };
      saveState();
    });
  }

  // --- 3. Track Scenario Runner ---
  function launchScenarioDeck(items, kicker, title, trackKey) {
    const rounds = items.map((item, idx) => ({
      kind: "quiz",
      track: trackKey,
      label: `КЕЙС ${idx + 1} ИЗ ${items.length} · ${item.tag}`,
      item
    }));
    runMixedSession(kicker, title, rounds, null);
  }

  function runMixedSession(kicker, title, rounds, onComplete) {
    let idx = 0;
    const pattern = [];
    const body = openModal(kicker, title, true);

    function renderRound() {
      setModalProgress(idx / rounds.length);
      if (idx >= rounds.length) {
        if (onComplete) onComplete(pattern);
        saveState();
        haptic("success");
        playTone(523, 140, "sine");
        const score = pattern.filter(Boolean).length;
        const grid = pattern.map((ok) => (ok ? "🟩" : "🟥")).join(" ");
        body.innerHTML = `
          <div class="hero-card">
            <div class="hero-tag">ИТОГ СЕССИИ</div>
            <div class="big-num">${score} <span style="font-size:18px;color:var(--text-2);">/ ${rounds.length}</span></div>
            <div class="wordle-box" style="margin-top:4px;">${grid}</div>
            <p class="hero-lead">Навыки обновлены в твоём профиле.</p>
          </div>
          <button class="btn-primary" id="sessDone" type="button">Готово</button>
        `;
        document.getElementById("sessDone").onclick = closeModal;
        return;
      }

      const r = rounds[idx];

      // Interactive A: Chart Fix
      if (r.item && r.item.id) markSeen(r.item.id);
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
          <div id="roundExp" class="hidden"></div>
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
          pattern.push(ok);
          bumpSkill(r.track, ok ? 7 : 1);
          haptic(ok ? "light" : "medium");
          playTone(ok ? 540 : 240, 90, "sine");
          const exp = document.getElementById("roundExp");
          exp.classList.remove("hidden");
          exp.innerHTML = `
            <div class="feedback-box ${ok ? "ok" : "err"}">
              <strong>${ok ? "Верно." : "Шкала ещё завышена."}</strong> ${cf.explain}
            </div>
            <button class="btn-primary" id="nextRoundBtn" style="margin-top:10px;">${idx + 1 < rounds.length ? "Дальше" : "Итог"}</button>
          `;
          exp.scrollIntoView({ behavior: "smooth", block: "nearest" });
          document.getElementById("nextRoundBtn").onclick = () => { idx++; renderRound(); };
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
          <div id="roundExp" class="hidden"></div>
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
            if (isJunk && wasCut) {
              chip.classList.add("res-cut-ok");
            } else if (!isJunk && !wasCut) {
              chip.classList.add("res-kept-ok");
            } else {
              mistakes++;
              chip.classList.add("res-miss");
            }
          });
          const ok = mistakes <= 1;
          pattern.push(ok);
          bumpSkill(r.track, ok ? 7 : 0);
          haptic(ok ? "light" : "error");
          playTone(ok ? 540 : 210, 90, "sine");
          const exp = document.getElementById("roundExp");
          exp.classList.remove("hidden");
          exp.innerHTML = `
            <div class="feedback-box ${ok ? "ok" : "err"}">
              <strong>${mistakes === 0 ? "Чисто!" : ok ? "Почти чисто." : "Многовато лишнего."}</strong> ${tt.explain}
            </div>
            <button class="btn-primary" id="nextRoundBtn" style="margin-top:10px;">${idx + 1 < rounds.length ? "Дальше" : "Итог"}</button>
          `;
          exp.scrollIntoView({ behavior: "smooth", block: "nearest" });
          document.getElementById("nextRoundBtn").onclick = () => { idx++; renderRound(); };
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
          <button class="btn-primary" id="sgCheckBtn">Проверить ответ</button>
          <div id="roundExp" class="hidden"></div>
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
          pattern.push(ok);
          bumpSkill(r.track, ok ? 7 : 0);
          haptic(ok ? "light" : "error");
          playTone(ok ? 540 : 210, 90, "sine");
          const exp = document.getElementById("roundExp");
          exp.classList.remove("hidden");
          exp.innerHTML = `
            <div class="guess-compare">
              <div class="guess-row"><span>Твоя оценка:</span><strong>${guess}${sg.unit}</strong></div>
              <div class="guess-row"><span>Точный ответ:</span><strong style="color:var(--ok);">${sg.answer}${sg.unit}</strong></div>
            </div>
            <div class="feedback-box ${ok ? "ok" : "err"}" style="margin-top:8px;">
              <strong>${ok ? "В цель!" : "Мимо."}</strong> ${sg.explain}
            </div>
            <button class="btn-primary" id="nextRoundBtn" style="margin-top:10px;">${idx + 1 < rounds.length ? "Дальше" : "Итог"}</button>
          `;
          exp.scrollIntoView({ behavior: "smooth", block: "nearest" });
          document.getElementById("nextRoundBtn").onclick = () => { idx++; renderRound(); };
        };
        return;
      }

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
          <div id="roundExp" class="hidden"></div>
        `;
        let locked = false;
        body.querySelectorAll("[data-opt]").forEach((btn) => {
          btn.onclick = () => {
            if (locked) return;
            locked = true;
            const ok = parseInt(btn.getAttribute("data-opt"), 10) === p.correct;
            pattern.push(ok);
            bumpSkill(r.track, ok ? 6 : -1);
            haptic(ok ? "light" : "error");
            playTone(ok ? 540 : 210, 90, "sine");
            const exp = document.getElementById("roundExp");
            exp.classList.remove("hidden");
            exp.innerHTML = `
              <div class="feedback-box ${ok ? "ok" : "err"}">
                <strong>${ok ? "Верно." : "Мимо."}</strong> ${p.rule}
              </div>
              <button class="btn-primary" id="nextRoundBtn" style="margin-top:10px;">${idx + 1 < rounds.length ? "Дальше" : "Итог"}</button>
            `;
            exp.scrollIntoView({ behavior: "smooth", block: "nearest" });
            document.getElementById("nextRoundBtn").onclick = () => { idx++; renderRound(); };
          };
        });
        return;
      }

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
        <div id="roundExp" class="hidden"></div>
      `;

      let answered = false;
      body.querySelectorAll("[data-oi]").forEach((btn) => {
        btn.onclick = () => {
          if (answered) return;
          answered = true;
          const pick = parseInt(btn.getAttribute("data-oi"), 10);
          const ok = pick === item.correct;
          pattern.push(ok);
          bumpSkill(r.track, ok ? 6 : -1);
          haptic(ok ? "light" : "error");
          playTone(ok ? 540 : 210, 90, "sine");

          body.querySelectorAll("[data-oi]").forEach((b, bi) => {
            if (bi === item.correct) b.classList.add("correct");
            else if (bi === pick && !ok) b.classList.add("wrong");
          });

          const exp = document.getElementById("roundExp");
          exp.classList.remove("hidden");
          exp.innerHTML = `
            <div class="feedback-box ${ok ? "ok" : "err"}">
              <strong>${ok ? "Верно." : "Разбор:"}</strong> ${item.explain}
            </div>
            <button class="btn-primary" id="nextRoundBtn" style="margin-top:10px;">${idx + 1 < rounds.length ? "Дальше" : "Итог"}</button>
          `;
          exp.scrollIntoView({ behavior: "smooth", block: "nearest" });
          document.getElementById("nextRoundBtn").onclick = () => { idx++; renderRound(); };
        };
      });
    }

    renderRound();
  }

  // --- 4. Focus Menu & Odd-One-Out / Anti-Bait / Matrices / N-Back ---
  function openFocusMenu() {
    const body = openModal("ТРЕК · ВЫДЕРЖКА", "Выбери формат", false);
    body.innerHTML = `
      <article class="track-card" id="goOddOne">
        <div class="track-top">
          <h3 class="track-name">Поиск сбоя (4×4)</h3>
          <span class="track-tag">5 сеток</span>
        </div>
        <p class="track-payoff">Найди 1 элемент среди 16, который нарушает правило. Быстрая тренировка внимательности.</p>
      </article>
      <article class="track-card" id="goAntiBait">
        <div class="track-top">
          <h3 class="track-name">Анти-приманка (30 сек)</h3>
          <span class="track-tag">Go / No-Go</span>
        </div>
        <p class="track-payoff">Жми только на зелёную цель. Яркие приманки («СРОЧНО», «+99%») нужно игнорировать.</p>
      </article>
      <article class="track-card" id="goMatrixSet">
        <div class="track-top">
          <h3 class="track-name">Матрицы 3×3 (генератор)</h3>
          <span class="track-tag">5 задач</span>
        </div>
        <p class="track-payoff">Свежий процедурный набор геометрических закономерностей каждый раз.</p>
      </article>
      <article class="track-card" id="goNBack">
        <div class="track-top">
          <h3 class="track-name">Dual ${state.nbackLevel}-Back со звуком</h3>
          <span class="track-tag">Адаптивно</span>
        </div>
        <p class="track-payoff">Удержание позиции и звука на ${state.nbackLevel} шага назад. Тренирует внимание (без мифов про рост Gf).</p>
      </article>
    `;
    document.getElementById("goOddOne").onclick = () => { haptic("medium"); launchOddOneOut(); };
    document.getElementById("goAntiBait").onclick = () => { haptic("medium"); launchAntiBait(); };
    document.getElementById("goMatrixSet").onclick = () => {
      haptic("medium");
      state.matrixAttempts += 1;
      saveState();
      const mats = GEN.generateMatrixSet(5, "m-" + Date.now()).map((m, i) => ({
        kind: "matrix", track: "focus", label: `МАТРИЦА ${i + 1} ИЗ 5`, item: m
      }));
      runMixedSession("ВЫДЕРЖКА", "Прогрессивные матрицы", mats, null);
    };
    document.getElementById("goNBack").onclick = () => { haptic("medium"); launchNBack(); };
  }

  // Visual Pattern Scan: 4x4 Odd-One-Out
  function launchOddOneOut() {
    const rounds = GEN.generateOddOneOut(5, "odd-" + Date.now());
    let idx = 0, hits = 0;
    const startedAt = Date.now();
    const body = openModal("ВЫДЕРЖКА · ВНИМАНИЕ", "Поиск сбоя 4×4", true);

    function renderGrid() {
      setModalProgress(idx / rounds.length);
      if (idx >= rounds.length) {
        const sec = ((Date.now() - startedAt) / 1000).toFixed(1);
        bumpSkill("focus", hits >= 4 ? 7 : 3);
        saveState();
        haptic("success");
        playTone(540, 140, "sine");
        body.innerHTML = `
          <div class="hero-card">
            <div class="hero-tag">ИТОГ СКАНИРОВАНИЯ</div>
            <div class="big-num">${hits} <span style="font-size:16px;color:var(--text-2);">/ ${rounds.length}</span></div>
            <p class="hero-lead">Время на 5 сеток: <strong>${sec} сек</strong>.</p>
          </div>
          <button class="btn-primary" id="oddDone">Готово</button>
        `;
        document.getElementById("oddDone").onclick = closeModal;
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
          if (ok) hits++;
          btn.classList.add(ok ? "flash-ok" : "flash-err");
          if (!ok) {
            const real = body.querySelector(`[data-ci="${r.oddIdx}"]`);
            if (real) real.classList.add("flash-ok");
          }
          haptic(ok ? "light" : "error");
          playTone(ok ? 560 : 200, 80, "sine");
          regTimeout(() => { idx++; renderGrid(); }, 480);
        };
      });
    }

    renderGrid();
  }

  // Anti-Bait Sniper (Go/No-Go replacement for boring Stroop)
  function launchAntiBait() {
    const baits = ["СРОЧНО ЖМИ!", "БОНУС ×10", "СЕКРЕТ +40 IQ", "ПОСЛЕДНИЙ ШАНС"];
    const total = 12;
    let step = 0, hits = 0, baitClicks = 0, misses = 0, curKind = "wait", responded = false;
    const body = openModal("ВЫДЕРЖКА · 30 СЕК", "Анти-приманка", true);

    body.innerHTML = `
      <div class="prompt-card">
        <p class="prompt-main">Правило одно: нажимай только на <strong>ЗЕЛЁНЫЙ «ЦЕЛЬ»</strong>. Оранжевые кликбейт-приманки пропускай.</p>
      </div>
      <button class="btn-primary" id="abStart">Начать (12 сигналов)</button>
    `;

    document.getElementById("abStart").onclick = () => {
      getAudioCtx();
      nextStimulus();
    };

    function nextStimulus() {
      setModalProgress(step / total);
      if (step >= total) {
        const okScore = Math.max(0, hits - baitClicks);
        bumpSkill("focus", okScore >= 5 ? 8 : 2);
        saveState();
        haptic("success");
        body.innerHTML = `
          <div class="hero-card">
            <div class="hero-tag">РЕЗУЛЬТАТ ВЫДЕРЖКИ</div>
            <div class="big-num">${hits} <span style="font-size:16px;color:var(--text-2);">попаданий</span></div>
            <p class="hero-lead">Срывов на приманку: <strong>${baitClicks}</strong> · Пропусков цели: <strong>${misses}</strong>.</p>
          </div>
          <button class="btn-primary" id="abDone">Готово</button>
        `;
        document.getElementById("abDone").onclick = closeModal;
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
          haptic("light");
          playTone(580, 70, "sine");
          pad.innerHTML = `<div style="font-size:22px;font-weight:800;color:var(--ok);">ЕСТЬ</div>`;
        } else {
          baitClicks++;
          haptic("error");
          playTone(170, 140, "sawtooth");
          pad.className = "pvt-pad early";
          pad.innerHTML = `<div style="font-size:20px;font-weight:800;color:var(--err);">ПОВЁЛСЯ НА ПРИМАНКУ</div>`;
        }
      });

      regTimeout(() => {
        if (!responded && curKind === "go") misses++;
        step++;
        nextStimulus();
      }, 1350);
    }
  }

  // --- 5. PVT ---
  function launchPVT(totalTrials) {
    let trial = 0, times = [], falseStarts = 0, phase = "intro", goAt = 0, waitTimer = null;
    const body = openModal("СКОРОСТЬ СЕЙЧАС", "PVT — Бдительность", true);

    function drawIntro() {
      body.innerHTML = `
        <div class="prompt-card">
          <p class="prompt-main">Нажимай на экран сразу, как появится зелёный сигнал (${totalTrials} касаний). Проверим реальную скорость реакции сейчас.</p>
        </div>
        <button class="btn-primary" id="pvtStart">Старт</button>
      `;
      document.getElementById("pvtStart").onclick = () => { getAudioCtx(); haptic("light"); nextTrial(); };
    }

    function nextTrial() {
      setModalProgress(trial / totalTrials);
      if (trial >= totalTrials) { finish(); return; }
      phase = "wait";
      body.innerHTML = `
        <div class="prompt-context">РАУНД ${trial + 1} / ${totalTrials} · ФАЛЬСТАРТЫ: ${falseStarts}</div>
        <div id="pvtPad" class="pvt-pad waiting">
          <div style="font-size:19px;font-weight:700;">Жди зелёного сигнала...</div>
        </div>
      `;
      const pad = document.getElementById("pvtPad");
      pad.addEventListener("pointerdown", () => {
        if (phase === "wait") {
          clearTimeout(waitTimer);
          falseStarts++;
          haptic("error");
          phase = "early";
          pad.className = "pvt-pad early";
          pad.innerHTML = `<div style="font-size:19px;font-weight:700;">Рано!</div>`;
          regTimeout(nextTrial, 750);
        } else if (phase === "go") {
          const rt = Math.round(performance.now() - goAt);
          times.push(rt);
          trial++;
          phase = "pause";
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
        playTone(640, 65, "sine");
      }, 1100 + Math.random() * 2100);
    }

    function finish() {
      setModalProgress(1);
      const sorted = times.slice().sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      const lapses = times.filter((t) => t > 400).length;
      state.pvtHistory.push({
        ts: Date.now(),
        medianMs: median,
        lapses,
        sleepBucket: state.checkin.sleepBucket,
        screenBucket: state.checkin.screenBucket
      });
      if (state.pvtHistory.length > 150) state.pvtHistory.shift();
      bumpSkill("speed", median <= 265 ? 10 : median <= 325 ? 5 : 1);
      saveState();
      haptic("success");

      const note = median <= 265 ? "Ясная голова, высокий темп." : median <= 325 ? "Нормальный рабочий темп." : "Есть утомление или влияние недосыпа.";
      body.innerHTML = `
        <div class="hero-card">
          <div class="hero-tag">ИТОГ PVT</div>
          <div class="big-num">${median} <span style="font-size:16px;color:var(--text-2);">мс</span></div>
          <p class="hero-lead">${note} Сбоев >400 мс: ${lapses}.</p>
        </div>
        <button class="btn-primary" id="pvtDone">Сохранить</button>
      `;
      document.getElementById("pvtDone").onclick = closeModal;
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
      if (tg && tg.switchInlineQuery) {
        // user can share from daily/header too
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(msg).catch(() => {});
      }
      showToast(`Дуэль ${seed}: результат скопирован`);
    });
  }

  // --- 7. Adaptive Dual N-Back ---
  function launchNBack() {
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
    const body = openModal("ВЫДЕРЖКА · SALA & GOBET 2019", `Dual ${N}-Back со звуком`, true);

    body.innerHTML = `
      <div class="prompt-card">
        <p class="prompt-main">Отмечай совпадение позиции или звука ровно <strong>${N} шаг(а) назад</strong>. Тренирует концентрацию внимания.</p>
      </div>
      <button class="btn-primary" id="nbStart">Начать (${totalSteps} шагов)</button>
    `;

    document.getElementById("nbStart").onclick = () => {
      getAudioCtx();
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
        haptic(ok ? "light" : "error");
      };
      bAud.onclick = () => {
        if (step < N || pickedAud) return;
        pickedAud = true;
        const ok = seq[step].tokIdx === seq[step - N].tokIdx;
        if (ok) audHits++; else audErr++;
        bAud.classList.add(ok ? "flash-ok" : "flash-err");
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
          bumpSkill("focus", hits >= 3 ? 6 : 2);
          saveState();
          haptic("success");
          body.innerHTML = `
            <div class="hero-card">
              <div class="hero-tag">DUAL ${N}-BACK ЗАВЕРШЁН</div>
              <div class="big-num">${hits} <span style="font-size:16px;color:var(--text-2);">попаданий</span></div>
              <p class="hero-lead">Ошибок: ${errs}. ${msg}</p>
            </div>
            <button class="btn-primary" id="nbDone">Готово</button>
          `;
          document.getElementById("nbDone").onclick = closeModal;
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
        b.onclick = () => { state.checkin.sleepBucket = b.getAttribute("data-sleep"); haptic("light"); draw(); };
      });
      body.querySelectorAll("[data-screen]").forEach((b) => {
        b.onclick = () => { state.checkin.screenBucket = b.getAttribute("data-screen"); haptic("light"); draw(); };
      });
      document.getElementById("togWork").onclick = () => { state.checkin.workout = !state.checkin.workout; haptic("light"); draw(); };
      document.getElementById("togCrea").onclick = () => { state.checkin.creatine = !state.checkin.creatine; haptic("light"); draw(); };
      document.getElementById("saveCheckinBtn").onclick = () => {
        saveState();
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
        haptic("light");
        currentTab = btn.getAttribute("data-tab");
        render();
      });
    });

    document.getElementById("modalClose").addEventListener("click", () => { haptic("light"); closeModal(); });
    document.getElementById("btnCheckin").addEventListener("click", () => { haptic("light"); openCheckinModal(); });
    document.getElementById("btnSound").addEventListener("click", () => {
      state.soundEnabled = !state.soundEnabled;
      saveState();
      haptic("light");
      if (state.soundEnabled) playTone(523, 80, "sine");
      render();
      showToast(state.soundEnabled ? "Звук включён" : "Звук выключен");
    });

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
