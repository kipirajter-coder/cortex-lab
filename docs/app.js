(function () {
  "use strict";

  const DATA = window.CORTEX_DATA;
  const GEN = window.CORTEX_GEN;
  const STORAGE_KEY = "cortex_lab_tma_v2";
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;

  const DEFAULT_STATE = {
    soundEnabled: true,
    nbackLevel: 2,
    checkin: {
      sleepHours: 6.5,
      reelsHours: 2.0,
      stressLevel: 4,
      workout: false,
      creatine: false,
      phoneAway: false
    },
    stats: {
      pvtHistory: [],
      sessionLogs: [],
      matrixAttempts: 0,
      lastMatrixScore: null,
      lastStroop: null,
      lastCrt: null,
      lastAntiAi: null,
      lastNBack: null,
      focusMinutes: 0
    }
  };

  let state = loadLocalState();
  let currentTab = "audit";
  let scienceFilter = "all";
  let activeTimers = [];
  let audioCtx = null;

  // --- Sound Engine (WebAudio + optional Speech) ---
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

  function playTone(freq, durationMs, type) {
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || "sine";
      osc.frequency.value = freq;
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationMs / 1000);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationMs / 1000 + 0.02);
    } catch (_) {}
  }

  function speakLetter(letter, pitchHz) {
    if (!state.soundEnabled) return;
    playTone(pitchHz, 220, "triangle");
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

  // --- Telegram SDK + Persistence ---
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

  function loadLocalState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        return {
          soundEnabled: p.soundEnabled !== undefined ? p.soundEnabled : true,
          nbackLevel: p.nbackLevel || 2,
          checkin: Object.assign({}, DEFAULT_STATE.checkin, p.checkin || {}),
          stats: Object.assign({}, DEFAULT_STATE.stats, p.stats || {})
        };
      }
    } catch (_) {}
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }

  function saveState() {
    try {
      const json = JSON.stringify(state);
      localStorage.setItem(STORAGE_KEY, json);
      if (tg && tg.CloudStorage && json.length < 3800) {
        tg.CloudStorage.setItem(STORAGE_KEY, json, () => {});
      }
    } catch (_) {}
  }

  function syncFromCloudStorage() {
    if (!tg || !tg.CloudStorage) return;
    try {
      tg.CloudStorage.getItem(STORAGE_KEY, (err, val) => {
        if (!err && val) {
          try {
            const cloud = JSON.parse(val);
            const localLogs = (state.stats.sessionLogs || []).length;
            const cloudLogs = (cloud.stats && cloud.stats.sessionLogs ? cloud.stats.sessionLogs.length : 0);
            if (cloudLogs > localLogs) {
              state = {
                soundEnabled: cloud.soundEnabled !== undefined ? cloud.soundEnabled : true,
                nbackLevel: cloud.nbackLevel || 2,
                checkin: Object.assign({}, DEFAULT_STATE.checkin, cloud.checkin || {}),
                stats: Object.assign({}, DEFAULT_STATE.stats, cloud.stats || {})
              };
              localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
              render();
            }
          } catch (_) {}
        }
      });
    } catch (_) {}
  }

  function logSessionMetric(type, value) {
    const c = state.checkin;
    state.stats.sessionLogs.push({
      ts: Date.now(),
      type,
      value,
      sleep: c.sleepHours,
      reels: c.reelsHours,
      stress: c.stressLevel,
      workout: c.workout,
      creatine: c.creatine
    });
    if (state.stats.sessionLogs.length > 60) state.stats.sessionLogs.shift();
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(el._hideTimer);
    el._hideTimer = setTimeout(() => el.classList.add("hidden"), 2300);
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

  // --- Cognitive Drag & Personal Correlations ---
  function computeAudit() {
    const c = state.checkin;
    const leaks = [];
    let dragPoints = 0;

    if (c.sleepHours < 7.0) {
      const deficit = 7.5 - c.sleepHours;
      const pts = Math.min(8.0, +(deficit * 2.1).toFixed(1));
      dragPoints += pts;
      leaks.push({
        title: `Недосып (${c.sleepHours} ч сна)`,
        cite: "Van Dongen 2003: 6 ч × 14 дн = сутки без сна; ПФК тормозит.",
        pts: -pts
      });
    } else {
      leaks.push({
        title: `Сон в норме (${c.sleepHours} ч)`,
        cite: "Глимфатическая очистка и консолидация памяти активны.",
        pts: 0,
        good: true
      });
    }

    if (c.reelsHours >= 1.0) {
      const pts = Math.min(4.5, +(c.reelsHours * 0.9).toFixed(1));
      dragPoints += pts;
      leaks.push({
        title: `Короткие видео (${c.reelsHours} ч/сут)`,
        cite: "Psych. Bulletin 2025: падение ингибиторного контроля (r = −0.41).",
        pts: -pts
      });
    }

    if (c.stressLevel >= 6) {
      const pts = +((c.stressLevel - 5) * 0.6).toFixed(1);
      dragPoints += pts;
      leaks.push({
        title: `Высокий стресс (${c.stressLevel}/10)`,
        cite: "Кортизол бьёт по рабочей памяти и гиппокампу.",
        pts: -pts
      });
    }

    if (!c.phoneAway) {
      dragPoints += 1.2;
      leaks.push({
        title: "Смартфон рядом при работе",
        cite: "Ward 2017 («Brain Drain»): часть ресурса уходит на подавление импульса.",
        pts: -1.2
      });
    }

    let buffer = 0;
    if (c.workout) {
      buffer += 1.5;
      leaks.push({ title: "Нагрузка сегодня (BDNF + кровоток)", cite: "Защита исполнительных функций.", pts: "+буфер", good: true });
    }
    if (c.creatine) {
      buffer += c.sleepHours < 6.5 ? 2.0 : 0.8;
      leaks.push({ title: "Креатин (буфер АТФ мозга)", cite: "Gordji-Nejad 2024: защита при усталости.", pts: "+буфер", good: true });
    }

    const netDrag = Math.max(0, +(dragPoints - buffer).toFixed(1));
    const readiness = Math.max(38, Math.min(100, Math.round(100 - netDrag * 4.2)));
    let statusClass = "ok";
    let statusLabel = "Оптимально";
    if (readiness < 65) { statusClass = "bad"; statusLabel = "Высокая утечка"; }
    else if (readiness < 85) { statusClass = "warn"; statusLabel = "Умеренный спад"; }

    return { readiness, netDrag, statusClass, statusLabel, leaks };
  }

  function computePersonalInsights() {
    const pvtLogs = (state.stats.sessionLogs || []).filter((l) => l.type === "pvt");
    if (pvtLogs.length < 3) {
      return `Пройди тест PVT хотя бы 3 раза при разном сне/Reels (сейчас ${pvtLogs.length}/3), чтобы расчёт перешёл от формулы к твоим реальным корреляциям.`;
    }
    const lowSleep = pvtLogs.filter((l) => l.sleep < 7);
    const goodSleep = pvtLogs.filter((l) => l.sleep >= 7);
    if (lowSleep.length > 0 && goodSleep.length > 0) {
      const avgLow = Math.round(lowSleep.reduce((a, b) => a + b.value, 0) / lowSleep.length);
      const avgGood = Math.round(goodSleep.reduce((a, b) => a + b.value, 0) / goodSleep.length);
      const diff = avgLow - avgGood;
      if (diff > 5) {
        return `Твои замеры (${pvtLogs.length} PVT): при сне <7 ч твоя реакция замедляется в среднем на +${diff} мс (${avgLow} vs ${avgGood} мс).`;
      }
    }
    const avgAll = Math.round(pvtLogs.reduce((a, b) => a + b.value, 0) / pvtLogs.length);
    return `Твоя средняя скорость по ${pvtLogs.length} замерам PVT: ${avgAll} мс. Продолжай фиксировать дни с разной нагрузкой.`;
  }

  // --- Render Tabs ---
  function render() {
    const container = document.getElementById("mainContent");
    if (currentTab === "audit") container.innerHTML = renderAuditTab();
    else if (currentTab === "tests") container.innerHTML = renderTestsTab();
    else if (currentTab === "train") container.innerHTML = renderTrainTab();
    else if (currentTab === "science") container.innerHTML = renderScienceTab();

    const sIcon = document.getElementById("soundIcon");
    if (sIcon) sIcon.textContent = state.soundEnabled ? "🔊" : "🔇";
    bindTabEvents();
  }

  function renderPvtSparkline() {
    const hist = state.stats.pvtHistory.slice(-8);
    if (hist.length < 2) {
      return `<div class="stat-note" style="padding:10px 0;">Пройди тест PVT минимум 2 раза во вкладке «Тесты», чтобы построить твой реальный график.</div>`;
    }
    const vals = hist.map((h) => h.medianMs);
    const min = Math.min(...vals) - 20;
    const max = Math.max(...vals) + 20;
    const w = 280;
    const h = 76;
    const pts = vals.map((v, i) => {
      const x = (i / (vals.length - 1)) * (w - 28) + 14;
      const y = h - 14 - ((v - min) / Math.max(1, max - min)) * (h - 30);
      return { x: +x.toFixed(1), y: +y.toFixed(1), v };
    });
    const pathD = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
    return `
      <svg viewBox="0 0 ${w} ${h}" width="100%" height="78" style="display:block;margin-top:6px;">
        <path d="${pathD}" fill="none" stroke="#38E8C6" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
        ${pts.map((p) => `
          <circle cx="${p.x}" cy="${p.y}" r="3.5" fill="#38E8C6" />
          <text x="${p.x}" y="${p.y - 7}" text-anchor="middle" fill="#94A0B4" font-size="9" font-family="monospace">${p.v}</text>
        `).join("")}
      </svg>
    `;
  }

  function renderAuditTab() {
    const a = computeAudit();
    const c = state.checkin;
    const lastPvt = state.stats.pvtHistory[state.stats.pvtHistory.length - 1];
    const barColor = a.statusClass === "ok" ? "var(--accent)" : a.statusClass === "warn" ? "var(--warn)" : "var(--danger)";

    return `
      <section class="card-hero">
        <div class="hero-top">
          <div>
            <div class="kicker">КОГНИТИВНЫЙ РЕСУРС СЕГОДНЯ</div>
            <div class="big-metric">${a.readiness}<span class="metric-unit">%</span></div>
          </div>
          <span class="delta-pill ${a.statusClass}">${a.netDrag > 0 ? `−${a.netDrag} б. утечка` : "Без утечек"}</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${a.readiness}%; background:${barColor};"></div>
        </div>
        <p class="hero-sub">
          ${a.netDrag > 0 ? `Оставляешь на столе <strong>~${a.netDrag} экв. баллов</strong> функциональной ясности ПФК.` : "Отличный режим: префронтальная кора без выраженной просадки."}
        </p>
      </section>

      <div class="notice-banner">
        <strong>Личная аналитика:</strong> ${computePersonalInsights()}
      </div>

      <div class="stat-grid">
        <div class="stat-box">
          <div class="stat-label">Скорость (PVT)</div>
          <div class="stat-val">${lastPvt ? lastPvt.medianMs + " мс" : "—"}</div>
          <div class="stat-note">${lastPvt ? `сбоев >400мс: ${lastPvt.lapses}` : "замеров пока нет"}</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Матрицы · CRT</div>
          <div class="stat-val">${state.stats.lastMatrixScore !== null ? state.stats.lastMatrixScore + "/6" : "—"} · ${state.stats.lastCrt !== null ? state.stats.lastCrt + "/5" : "—"}</div>
          <div class="stat-note">попыток: ${state.stats.matrixAttempts}</div>
        </div>
      </div>

      <div class="section-head">
        <h3 class="section-title">Чек-ин дня (15 сек)</h3>
        <span class="section-meta">пересчёт live</span>
      </div>

      <section class="card">
        <div class="checkin-row">
          <div class="checkin-label-row">
            <span>Сон прошлой ночью</span>
            <span class="checkin-val" id="valSleep">${c.sleepHours} ч</span>
          </div>
          <input type="range" id="rngSleep" min="4" max="10" step="0.5" value="${c.sleepHours}" />
        </div>
        <div class="checkin-row">
          <div class="checkin-label-row">
            <span>Reels / TikTok / Shorts</span>
            <span class="checkin-val" id="valReels">${c.reelsHours} ч</span>
          </div>
          <input type="range" id="rngReels" min="0" max="6" step="0.5" value="${c.reelsHours}" />
        </div>
        <div class="checkin-row">
          <div class="checkin-label-row">
            <span>Уровень стресса</span>
            <span class="checkin-val" id="valStress">${c.stressLevel}/10</span>
          </div>
          <input type="range" id="rngStress" min="1" max="10" step="1" value="${c.stressLevel}" />
        </div>
        <div class="chip-toggle-row">
          <button type="button" class="toggle-chip ${c.workout ? "active" : ""}" data-toggle="workout"><span>Спорт / BDNF</span><span class="toggle-dot"></span></button>
          <button type="button" class="toggle-chip ${c.creatine ? "active" : ""}" data-toggle="creatine"><span>Креатин 5г</span><span class="toggle-dot"></span></button>
          <button type="button" class="toggle-chip ${c.phoneAway ? "active" : ""}" data-toggle="phoneAway"><span>Телефон убран</span><span class="toggle-dot"></span></button>
        </div>
      </section>

      <section class="card">
        <div class="section-head" style="margin-top:0;">
          <h3 class="section-title">Динамика PVT (мс)</h3>
          <span class="section-meta">меньше = лучше</span>
        </div>
        ${renderPvtSparkline()}
      </section>

      <section class="card">
        <div class="section-head" style="margin-top:0;margin-bottom:6px;">
          <h3 class="section-title">Факторы сегодня</h3>
          <span class="section-meta">${a.statusLabel}</span>
        </div>
        ${a.leaks.map((l) => `
          <div class="leak-item">
            <div>
              <div class="leak-title">${l.title}</div>
              <div class="leak-cite">${l.cite}</div>
            </div>
            <div class="leak-pts ${l.good ? "good" : ""}">${typeof l.pts === "number" ? (l.pts === 0 ? "0 б." : l.pts + " б.") : l.pts}</div>
          </div>
        `).join("")}
      </section>
    `;
  }

  function renderTestsTab() {
    const attemptNote = state.stats.matrixAttempts >= 1
      ? `У тебя ${state.stats.matrixAttempts} проход(а) матриц. По Scharfen (2018), повторный тест даёт ~+4.9 балла за счёт привыкания.`
      : "Первый замер: эффект практики нулевой — самый чистый срез.";

    return `
      <div class="notice-banner">
        <strong>Бесконечная генерация:</strong> матрицы генерируются процедурно каждый раз заново, а не берутся из 6 заученных картинок. ${attemptNote}
      </div>

      <div class="module-card" data-launch="duel">
        <div class="module-head">
          <div>
            <h3 class="module-title">⚔️ Когнитивная дуэль (60 сек)</h3>
            <p class="module-desc">Спринт из 3 новых матриц + 2 CRT-ловушек с единым кодом: скинь ссылку другу и сравните баллы на одинаковых задачах.</p>
          </div>
          <span class="delta-pill info">PvP Seed</span>
        </div>
        <div class="module-foot"><span>СИНХРОННЫЕ ЗАДАЧИ ДЛЯ ДВОИХ</span><span>ДУЭЛЬ →</span></div>
      </div>

      <div class="module-card" data-launch="pvt">
        <div class="module-head">
          <div>
            <h3 class="module-title">1. Бдительность и реакция (PVT)</h3>
            <p class="module-desc">Золотой стандарт нейропсихологии для отлова недосыпа и «усталости от Reels» (Lim & Dinges, 2010).</p>
          </div>
          <span class="delta-pill ok">6 раундов</span>
        </div>
        <div class="module-foot"><span>МЕДИАНА МС + СБОИ ВНИМАНИЯ</span><span>СТАРТ →</span></div>
      </div>

      <div class="module-card" data-launch="matrix">
        <div class="module-head">
          <div>
            <h3 class="module-title">2. Прогрессивные матрицы 3×3</h3>
            <p class="module-desc">Процедурный генератор: вращение, подсчёт с инверсией, геометрический XOR, двойная ось, сдвиг маркеров.</p>
          </div>
          <span class="delta-pill info">6 новых</span>
        </div>
        <div class="module-foot"><span>УНИКАЛЬНЫЙ НАБОР КАЖДЫЙ РАЗ</span><span>СТАРТ →</span></div>
      </div>

      <div class="module-card" data-launch="stroop">
        <div class="module-head">
          <div>
            <h3 class="module-title">3. Ингибиторный контроль (Струп)</h3>
            <p class="module-desc">Нажимай на ЦВЕТ букв, игнорируя слово. Реабилитация контура торможения после коротких видео.</p>
          </div>
          <span class="delta-pill warn">12 раундов</span>
        </div>
        <div class="module-foot"><span>ТОЧНОСТЬ + МС ТОРМОЖЕНИЯ</span><span>СТАРТ →</span></div>
      </div>

      <div class="module-card" data-launch="crt">
        <div class="module-head">
          <div>
            <h3 class="module-title">4. Тест когнитивной рефлексии (CRT)</h3>
            <p class="module-desc">5 задач-ловушек (включая Байеса): проверяем, ведётся ли мозг на быстрый импульс Системы 1.</p>
          </div>
          <span class="delta-pill info">5 ловушек</span>
        </div>
        <div class="module-foot"><span>СИСТЕМА 2 VS ЛОВУШКА</span><span>СТАРТ →</span></div>
      </div>
    `;
  }

  function renderTrainTab() {
    return `
      <div class="notice-banner">
        <strong>Фокус на переносимость:</strong> протоколы зрительного внимания, анти-ИИ тренажёр критического анализа и настоящий Dual N-Back со звуком.
      </div>

      <div class="module-card" data-launch="focus">
        <div class="module-head">
          <div>
            <h3 class="module-title">Разогрев фокуса (60 сек)</h3>
            <p class="module-desc">Удерживай взгляд на точке 60 секунд для активации контура внимания перед сложной работой (Huberman Lab).</p>
          </div>
          <span class="delta-pill ok">60 сек + звук</span>
        </div>
        <div class="module-foot"><span>АКТИВАЦИЯ АЦЕТИЛХОЛИНА</span><span>ЗАПУСК →</span></div>
      </div>

      <div class="module-card" data-launch="anti-ai">
        <div class="module-head">
          <div>
            <h3 class="module-title">Анти-ИИ тренажёр мышления</h3>
            <p class="module-desc">Разбери 4 аргумента без подсказок нейросети: ошибка выжившего, подмена риска и отсутствие активного контроля (MIT, 2025).</p>
          </div>
          <span class="delta-pill info">4 кейса</span>
        </div>
        <div class="module-foot"><span>ПРОТИВ КОГНИТИВНОГО ДОЛГА</span><span>ОТКРЫТЬ →</span></div>
      </div>

      <div class="module-card" data-launch="nsdr">
        <div class="module-head">
          <div>
            <h3 class="module-title">Дыхательная перезагрузка / NSDR</h3>
            <p class="module-desc">Управляемый цикл 4-4-6 со звуковой сменой фаз для снижения кортизола и консолидации памяти после нагрузки.</p>
          </div>
          <span class="delta-pill ok">3 мин</span>
        </div>
        <div class="module-foot"><span>СНИЖЕНИЕ КОРТИЗОЛА</span><span>НАЧАТЬ →</span></div>
      </div>

      <div class="module-card" data-launch="nback">
        <div class="module-head">
          <div>
            <h3 class="module-title">Адаптивный Dual ${state.nbackLevel}-Back (со звуком)</h3>
            <p class="module-desc">Зрительная позиция + аудио-буква/тон. Уровень сам растёт/падает по точности. <em>Честно: качает внимание, но не Gf (Sala & Gobet, 2019).</em></p>
          </div>
          <span class="delta-pill warn">${state.nbackLevel}-Back</span>
        </div>
        <div class="module-foot"><span>ДВЕ МОДАЛЬНОСТИ · АДАПТАЦИЯ</span><span>ТРЕНИРОВАТЬ →</span></div>
      </div>
    `;
  }

  function renderScienceTab() {
    const cards = DATA.scienceCards.filter((c) => scienceFilter === "all" || c.category === scienceFilter);
    return `
      <div class="filter-row">
        <button class="filter-pill ${scienceFilter === "all" ? "active" : ""}" data-filter="all">Все (${DATA.scienceCards.length})</button>
        <button class="filter-pill ${scienceFilter === "drop" ? "active" : ""}" data-filter="drop">Почему падает</button>
        <button class="filter-pill ${scienceFilter === "boost" ? "active" : ""}" data-filter="boost">Что работает</button>
        <button class="filter-pill ${scienceFilter === "myth" ? "active" : ""}" data-filter="myth">Мифы и скам</button>
      </div>
      ${cards.map((c) => {
        const pillCls = c.category === "drop" ? "bad" : c.category === "boost" ? "ok" : "warn";
        return `
          <article class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
              <span class="kicker" style="color:var(--indigo);">${c.badge}</span>
              <span class="delta-pill ${pillCls}">${c.impact}</span>
            </div>
            <h3 style="font-size:15px;margin:0 0 6px;">${c.title}</h3>
            <p style="font-size:12.5px;color:var(--text-2);line-height:1.48;margin:0 0 8px;">${c.summary}</p>
            <div style="font-size:11.5px;color:var(--muted);padding-top:8px;border-top:1px solid var(--border);line-height:1.4;">
              <strong style="color:var(--text-2);">Механизм:</strong> ${c.mechanism}
            </div>
          </article>
        `;
      }).join("")}
    `;
  }

  function bindTabEvents() {
    const map = [
      ["rngSleep", "valSleep", "sleepHours", " ч"],
      ["rngReels", "valReels", "reelsHours", " ч"],
      ["rngStress", "valStress", "stressLevel", "/10"]
    ];
    map.forEach(([id, valId, key, suffix]) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("input", () => {
        state.checkin[key] = parseFloat(el.value);
        document.getElementById(valId).textContent = el.value + suffix;
      });
      el.addEventListener("change", () => {
        haptic("light");
        saveState();
        render();
      });
    });

    document.querySelectorAll("[data-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-toggle");
        state.checkin[key] = !state.checkin[key];
        haptic("light");
        saveState();
        render();
      });
    });

    document.querySelectorAll("[data-launch]").forEach((card) => {
      card.addEventListener("click", () => {
        haptic("medium");
        const mod = card.getAttribute("data-launch");
        if (mod === "pvt") launchPVT();
        else if (mod === "matrix") launchMatrix();
        else if (mod === "duel") launchDuel();
        else if (mod === "stroop") launchStroop();
        else if (mod === "crt") launchQuiz(DATA.crtQuestions, "CRT", "Критическое мышление", "lastCrt");
        else if (mod === "anti-ai") launchQuiz(DATA.antiAiCases, "АНТИ-ИИ", "Разбор логических дыр", "lastAntiAi");
        else if (mod === "focus") launchFocus();
        else if (mod === "nsdr") launchNSDR();
        else if (mod === "nback") launchNBack();
      });
    });

    document.querySelectorAll("[data-filter]").forEach((pill) => {
      pill.addEventListener("click", () => {
        haptic("light");
        scienceFilter = pill.getAttribute("data-filter");
        render();
      });
    });
  }

  // --- Modal Helpers + TG BackButton ---
  function openModal(kicker, title, html) {
    clearActiveTimers();
    document.getElementById("modalKicker").textContent = kicker;
    document.getElementById("modalTitle").textContent = title;
    const body = document.getElementById("modalBody");
    body.innerHTML = html;
    document.getElementById("modalOverlay").classList.remove("hidden");
    if (tg && tg.BackButton) {
      try { tg.BackButton.show(); } catch (_) {}
    }
    return body;
  }

  function closeModal() {
    clearActiveTimers();
    try { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); } catch (_) {}
    document.getElementById("modalOverlay").classList.add("hidden");
    document.getElementById("modalBody").innerHTML = "";
    if (tg && tg.BackButton) {
      try { tg.BackButton.hide(); } catch (_) {}
    }
    render();
  }

  // --- 1. PVT ---
  function launchPVT() {
    const totalTrials = 6;
    let trial = 0, times = [], falseStarts = 0, phase = "intro", goAt = 0, waitTimer = null;
    const body = openModal("ТЕСТ · БДИТЕЛЬНОСТЬ", "PVT — Скорость реакции", "");

    function drawIntro() {
      body.innerHTML = `
        <div class="card">
          <div class="kicker">КАК ПРОХОДИТЬ</div>
          <p style="font-size:13.5px;line-height:1.5;color:var(--text-2);margin:8px 0 0;">
            Жми на экран <strong>мгновенно</strong>, как только поле загорится зелёным. ${totalTrials} раундов со случайной паузой. Замер привязывается к твоему сну и Reels для личной аналитики.
          </p>
        </div>
        <button class="btn-primary" id="pvtStart">Начать замер</button>
      `;
      document.getElementById("pvtStart").onclick = () => {
        getAudioCtx();
        haptic("light");
        nextTrial();
      };
    }

    function nextTrial() {
      if (trial >= totalTrials) { finishPVT(); return; }
      phase = "wait";
      body.innerHTML = `
        <div class="section-head" style="margin:0;">
          <span class="section-title">Раунд ${trial + 1} / ${totalTrials}</span>
          <span class="section-meta">фальстарты: ${falseStarts}</span>
        </div>
        <div id="pvtPad" class="pvt-pad waiting">
          <div style="font-size:20px;font-weight:700;">Жди зелёного сигнала...</div>
          <div style="font-size:12px;color:var(--text-2);margin-top:6px;">Не нажимай раньше времени</div>
        </div>
      `;
      const pad = document.getElementById("pvtPad");
      pad.addEventListener("pointerdown", onTap);

      waitTimer = regTimeout(() => {
        phase = "go";
        goAt = performance.now();
        pad.className = "pvt-pad go";
        pad.innerHTML = `<div style="font-size:28px;font-weight:800;color:var(--accent);">ЖМИ!</div>`;
        playTone(660, 70, "sine");
      }, 1300 + Math.random() * 2400);
    }

    function onTap() {
      const pad = document.getElementById("pvtPad");
      if (!pad) return;
      if (phase === "wait") {
        clearTimeout(waitTimer);
        falseStarts++;
        haptic("error");
        playTone(180, 140, "sawtooth");
        phase = "early";
        pad.className = "pvt-pad early";
        pad.innerHTML = `<div style="font-size:20px;font-weight:700;color:var(--danger);">Фальстарт!</div>`;
        regTimeout(nextTrial, 850);
      } else if (phase === "go") {
        const rt = Math.round(performance.now() - goAt);
        times.push(rt);
        trial++;
        haptic("medium");
        phase = "pause";
        pad.className = "pvt-pad waiting";
        pad.innerHTML = `<div class="big-metric" style="font-size:34px;">${rt} мс</div><div style="font-size:12px;color:var(--text-2);">Следующий сигнал...</div>`;
        regTimeout(nextTrial, 650);
      }
    }

    function finishPVT() {
      const sorted = [...times].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      const lapses = times.filter((t) => t > 400).length;
      state.stats.pvtHistory.push({ ts: Date.now(), medianMs: median, lapses });
      if (state.stats.pvtHistory.length > 25) state.stats.pvtHistory.shift();
      logSessionMetric("pvt", median);
      saveState();
      haptic("success");
      playTone(523, 120, "sine");

      const verdict = median <= 265 ? "Высокая ясность ПФК" : median <= 325 ? "Лёгкое утомление" : "Выраженное торможение / недосып";
      body.innerHTML = `
        <div class="card-hero">
          <div class="kicker">РЕЗУЛЬТАТ PVT</div>
          <div class="big-metric">${median} <span class="metric-unit">мс</span></div>
          <p class="hero-sub"><strong>${verdict}.</strong> Сбоев внимания (&gt;400 мс): ${lapses} · Фальстартов: ${falseStarts}.</p>
        </div>
        <div class="card">
          <div class="kicker">ПОПЫТКИ</div>
          <div style="font-family:var(--mono);font-size:13px;margin-top:8px;color:var(--text-2);">
            ${times.map((t, i) => `#${i + 1}: ${t} мс`).join(" · ")}
          </div>
        </div>
        <button class="btn-primary" id="pvtDone">Сохранить и выйти</button>
      `;
      document.getElementById("pvtDone").onclick = closeModal;
    }

    drawIntro();
  }

  // --- 2. Procedural Matrices ---
  function launchMatrix(customSeed) {
    const puzzles = GEN.generateMatrixSet(6, customSeed || ("m-" + Date.now() + "-" + Math.random()));
    let idx = 0, score = 0;
    const log = [];
    const startedAt = Date.now();
    const body = openModal("ТЕСТ · ГЕНЕРАТОР", "Прогрессивные матрицы 3×3", "");

    function renderPuzzle() {
      if (idx >= puzzles.length) { finishMatrix(); return; }
      const p = puzzles[idx];
      body.innerHTML = `
        <div class="section-head" style="margin:0;">
          <span class="section-title">${p.title}</span>
          <span class="section-meta">${idx + 1} / ${p.length || puzzles.length}</span>
        </div>
        <div class="matrix-grid">
          ${p.cells.map((c) => `<div class="matrix-cell ${c === null ? "missing" : ""}">${GEN.renderCellSvg(c)}</div>`).join("")}
        </div>
        <div class="kicker" style="text-align:center;">ВЫБЕРИ НЕДОСТАЮЩИЙ ФРАГМЕНТ</div>
        <div class="options-grid-4">
          ${p.options.map((opt, oi) => `<button class="option-svg-btn" data-opt="${oi}">${GEN.renderCellSvg(opt)}</button>`).join("")}
        </div>
      `;
      body.querySelectorAll("[data-opt]").forEach((btn) => {
        btn.onclick = () => {
          const picked = parseInt(btn.getAttribute("data-opt"), 10);
          const ok = picked === p.correct;
          if (ok) score++;
          haptic(ok ? "light" : "medium");
          log.push({ title: p.title, ok, rule: p.rule });
          idx++;
          renderPuzzle();
        };
      });
    }

    function finishMatrix() {
      const sec = Math.round((Date.now() - startedAt) / 1000);
      state.stats.matrixAttempts += 1;
      state.stats.lastMatrixScore = score;
      logSessionMetric("matrix", score);
      saveState();
      haptic("success");

      const practiceWarn = state.stats.matrixAttempts > 1
        ? `Попытка №${state.stats.matrixAttempts}: помни об эффекте практики (+4.9 б. к формату по Scharfen, 2018).`
        : "Первый чистый срез без эффекта привыкания.";

      body.innerHTML = `
        <div class="card-hero">
          <div class="kicker">МАТРИЦЫ РАВЕНА</div>
          <div class="big-metric">${score} <span class="metric-unit">/ ${puzzles.length}</span></div>
          <p class="hero-sub">Время: ${sec} сек. ${practiceWarn}</p>
        </div>
        <div class="section-title">Разбор логики</div>
        <div class="card">
          ${log.map((item) => `
            <div class="leak-item">
              <div>
                <div class="leak-title">${item.title}</div>
                <div class="leak-cite">${item.rule}</div>
              </div>
              <div class="leak-pts ${item.ok ? "good" : ""}">${item.ok ? "ВЕРНО" : "ОШИБКА"}</div>
            </div>
          `).join("")}
        </div>
        <button class="btn-primary" id="matDone">Готово</button>
      `;
      document.getElementById("matDone").onclick = closeModal;
    }

    renderPuzzle();
  }

  // --- 3. Seeded PvP Duel Sprint (3 Matrices + 2 CRT) ---
  function launchDuel(incomingSeed) {
    const seed = incomingSeed || Math.random().toString(36).slice(2, 10);
    const rng = GEN.createRng("duel-" + seed);
    const matrices = GEN.generateMatrixSet(3, "duel-mat-" + seed);
    const crtPool = [...DATA.crtQuestions].sort(() => rng() - 0.5).slice(0, 2);
    const tasks = [
      ...matrices.map((m) => ({ kind: "matrix", data: m })),
      ...crtPool.map((q) => ({ kind: "crt", data: q }))
    ];

    let idx = 0, score = 0;
    const startedAt = Date.now();
    const body = openModal("⚔️ КОГНИТИВНАЯ ДУЭЛЬ", `Код дуэли: ${seed}`, "");

    function renderStep() {
      if (idx >= tasks.length) {
        const sec = Math.round((Date.now() - startedAt) / 1000);
        haptic("success");
        playTone(587, 140, "sine");
        const shareMsg = `⚔️ Дуэль Cortex Lab (${seed}): я выбил ${score}/${tasks.length} за ${sec} сек! Попробуй побить на тех же задачах.`;
        body.innerHTML = `
          <div class="card-hero">
            <div class="kicker">РЕЗУЛЬТАТ ДУЭЛИ · ${seed}</div>
            <div class="big-metric">${score}<span class="metric-unit">/${tasks.length}</span></div>
            <p class="hero-sub">Время: <strong>${sec} сек</strong>. Отправь код/результат другу через бота (команда /duel) или скопируй вызов ниже.</p>
          </div>
          <button class="btn-primary" id="duelShareBtn">Отправить вызов в Telegram</button>
          <button class="btn-secondary" id="duelCloseBtn">Закрыть</button>
        `;
        document.getElementById("duelShareBtn").onclick = () => {
          if (tg && tg.switchInlineQuery) {
            try { tg.switchInlineQuery(shareMsg, ["users", "groups", "channels"]); return; } catch (_) {}
          }
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(shareMsg).then(() => showToast("Текст вызова скопирован!"));
          }
        };
        document.getElementById("duelCloseBtn").onclick = closeModal;
        return;
      }

      const task = tasks[idx];
      if (task.kind === "matrix") {
        const p = task.data;
        body.innerHTML = `
          <div class="section-head" style="margin:0;">
            <span class="section-title">Матрица · ${idx + 1}/${tasks.length}</span>
            <span class="section-meta">счёт: ${score}</span>
          </div>
          <div class="matrix-grid">
            ${p.cells.map((c) => `<div class="matrix-cell ${c === null ? "missing" : ""}">${GEN.renderCellSvg(c)}</div>`).join("")}
          </div>
          <div class="options-grid-4">
            ${p.options.map((opt, oi) => `<button class="option-svg-btn" data-opt="${oi}">${GEN.renderCellSvg(opt)}</button>`).join("")}
          </div>
        `;
        body.querySelectorAll("[data-opt]").forEach((b) => {
          b.onclick = () => {
            const ok = parseInt(b.getAttribute("data-opt"), 10) === p.correct;
            if (ok) score++;
            haptic(ok ? "light" : "error");
            idx++;
            renderStep();
          };
        });
      } else {
        const q = task.data;
        body.innerHTML = `
          <div class="section-head" style="margin:0;">
            <span class="section-title">Ловушка CRT · ${idx + 1}/${tasks.length}</span>
            <span class="section-meta">счёт: ${score}</span>
          </div>
          <div class="card"><p style="font-size:14px;line-height:1.5;margin:0;">${q.q}</p></div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${q.options.map((opt, oi) => `<button class="choice-btn" data-oi="${oi}">${opt}</button>`).join("")}
          </div>
        `;
        body.querySelectorAll("[data-oi]").forEach((b) => {
          b.onclick = () => {
            const ok = parseInt(b.getAttribute("data-oi"), 10) === q.correct;
            if (ok) score++;
            haptic(ok ? "light" : "error");
            idx++;
            renderStep();
          };
        });
      }
    }

    renderStep();
  }

  // --- 4. Stroop ---
  function launchStroop() {
    const colors = [
      { name: "КРАСНЫЙ", hex: "#FF5C6C" },
      { name: "ЗЕЛЁНЫЙ", hex: "#38E8C6" },
      { name: "СИНИЙ", hex: "#6CA6FF" },
      { name: "ЖЁЛТЫЙ", hex: "#F5C438" }
    ];
    const total = 12;
    let round = 0, correct = 0, rts = [], shownAt = 0;
    const body = openModal("ТЕСТ · КОНТРОЛЬ ИМПУЛЬСОВ", "Тест Струпа (анти-Reels)", "");

    function nextRound() {
      if (round >= total) {
        const avg = Math.round(rts.reduce((a, b) => a + b, 0) / Math.max(1, rts.length));
        state.stats.lastStroop = { correct, total, avgMs: avg };
        logSessionMetric("stroop", Math.round((correct / total) * 100));
        saveState();
        haptic("success");
        body.innerHTML = `
          <div class="card-hero">
            <div class="kicker">ИНГИБИТОРНЫЙ КОНТРОЛЬ</div>
            <div class="big-metric">${correct}<span class="metric-unit">/${total}</span></div>
            <p class="hero-sub">Среднее время торможения: <strong>${avg} мс</strong>. Именно этот контур сильнее всего проседает от бесконечного скроллинга (r = −0.41).</p>
          </div>
          <button class="btn-primary" id="stDone">Закрыть</button>
        `;
        document.getElementById("stDone").onclick = closeModal;
        return;
      }

      const wordIdx = Math.floor(Math.random() * 4);
      let inkIdx = Math.floor(Math.random() * 4);
      if (inkIdx === wordIdx) inkIdx = (inkIdx + 1 + Math.floor(Math.random() * 2)) % 4;
      shownAt = performance.now();

      body.innerHTML = `
        <div class="section-head" style="margin:0;">
          <span class="section-title">Раунд ${round + 1} / ${total}</span>
          <span class="section-meta">верно: ${correct}</span>
        </div>
        <div class="kicker" style="text-align:center;">НАЖМИ НА ЦВЕТ БУКВ (НЕ НА СЛОВО!)</div>
        <div class="stroop-word" style="color:${colors[inkIdx].hex};">${colors[wordIdx].name}</div>
        <div class="stroop-btns">
          ${colors.map((c, ci) => `<button class="stroop-btn" data-c="${ci}" style="border-left:4px solid ${c.hex};">${c.name}</button>`).join("")}
        </div>
      `;

      body.querySelectorAll("[data-c]").forEach((btn) => {
        btn.onclick = () => {
          const pick = parseInt(btn.getAttribute("data-c"), 10);
          rts.push(performance.now() - shownAt);
          if (pick === inkIdx) {
            correct++;
            haptic("light");
            playTone(540, 60, "sine");
          } else {
            haptic("error");
            playTone(190, 100, "sawtooth");
          }
          round++;
          nextRound();
        };
      });
    }

    nextRound();
  }

  // --- 5. CRT / Anti-AI Quiz ---
  function launchQuiz(questions, kicker, title, statKey) {
    let idx = 0, score = 0, traps = 0;
    const body = openModal(kicker, title, "");

    function renderQ() {
      if (idx >= questions.length) {
        state.stats[statKey] = score;
        saveState();
        haptic("success");
        body.innerHTML = `
          <div class="card-hero">
            <div class="kicker">ИТОГ ПРОХОЖДЕНИЯ</div>
            <div class="big-metric">${score}<span class="metric-unit">/${questions.length}</span></div>
            <p class="hero-sub">${traps > 0 ? `Импульсивных попаданий в ловушку Системы 1: ${traps}.` : "Сильный аналитический контроль!"}</p>
          </div>
          <button class="btn-primary" id="qzDone">Готово</button>
        `;
        document.getElementById("qzDone").onclick = closeModal;
        return;
      }

      const item = questions[idx];
      body.innerHTML = `
        <div class="section-head" style="margin:0;">
          <span class="section-title">${item.tag || "Задача"} ${idx + 1} / ${questions.length}</span>
          <span class="section-meta">счёт: ${score}</span>
        </div>
        <div class="card">
          <p style="font-size:14px;line-height:1.5;margin:0;">${item.text || item.q}</p>
          ${item.question ? `<p style="font-size:13px;font-weight:700;color:var(--accent);margin:10px 0 0;">${item.question}</p>` : ""}
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${item.options.map((opt, oi) => `<button class="choice-btn" data-oi="${oi}">${opt}</button>`).join("")}
        </div>
        <div id="qExplain" class="hidden"></div>
      `;

      let answered = false;
      body.querySelectorAll("[data-oi]").forEach((btn) => {
        btn.onclick = () => {
          if (answered) return;
          answered = true;
          const pick = parseInt(btn.getAttribute("data-oi"), 10);
          const ok = pick === item.correct;
          if (ok) score++;
          else if (item.trapIndex !== undefined && pick === item.trapIndex) traps++;
          haptic(ok ? "light" : "medium");

          body.querySelectorAll("[data-oi]").forEach((b, bi) => {
            if (bi === item.correct) b.classList.add("correct");
            else if (bi === pick && !ok) b.classList.add("wrong");
          });

          const exp = document.getElementById("qExplain");
          exp.classList.remove("hidden");
          exp.innerHTML = `
            <div class="notice-banner" style="margin-top:4px;"><strong>${ok ? "Верно!" : "Разбор:"}</strong> ${item.explain}</div>
            <button class="btn-primary" id="qNext" style="margin-top:10px;">${idx + 1 < questions.length ? "Следующая →" : "Завершить"}</button>
          `;
          document.getElementById("qNext").onclick = () => { idx++; renderQ(); };
        };
      });
    }

    renderQ();
  }

  // --- 6. Focus 60s ---
  function launchFocus() {
    let left = 60, running = false;
    const body = openModal("ПРОТОКОЛ · HUBERMAN LAB", "Разогрев фокуса (60 сек)", "");
    body.innerHTML = `
      <div class="focus-stage">
        <div class="kicker">СМОТРИ НЕ ОТРЫВАЯСЬ В ЦЕНТР ТОЧКИ</div>
        <div class="focus-target"></div>
        <div class="big-metric" id="focusTimer" style="font-size:36px;">01:00</div>
        <p style="font-size:12.5px;color:var(--text-2);text-align:center;max-width:290px;margin:0;line-height:1.45;">
          Зрительный фокус физически запускает когнитивный фокус. После сигнала убери телефон в другую комнату.
        </p>
      </div>
      <button class="btn-primary" id="focusBtn">Запустить 60 сек</button>
    `;
    const btn = document.getElementById("focusBtn");
    btn.onclick = () => {
      if (running) return;
      running = true;
      btn.disabled = true;
      btn.textContent = "Удерживай взгляд...";
      getAudioCtx();
      playTone(440, 100, "sine");
      haptic("light");
      regInterval(() => {
        left--;
        const tEl = document.getElementById("focusTimer");
        if (tEl) tEl.textContent = `00:${String(Math.max(0, left)).padStart(2, "0")}`;
        if (left <= 0) {
          clearActiveTimers();
          state.stats.focusMinutes += 1;
          saveState();
          haptic("success");
          playTone(660, 260, "sine");
          btn.disabled = false;
          btn.textContent = "Готово! Начать работу";
          btn.onclick = closeModal;
        }
      }, 1000);
    };
  }

  // --- 7. NSDR Breath Reset ---
  function launchNSDR() {
    let seconds = 180;
    const cycle = [
      { label: "ВДОХ (4с)", sec: 4, scale: 1.28, freq: 392 },
      { label: "ЗАДЕРЖКА (4с)", sec: 4, scale: 1.28, freq: 440 },
      { label: "ВЫДОХ (6с)", sec: 6, scale: 0.85, freq: 294 }
    ];
    let stepIdx = 0, stepLeft = cycle[0].sec;

    const body = openModal("ВОССТАНОВЛЕНИЕ · NSDR", "Дыхательная перезагрузка", "");
    body.innerHTML = `
      <div class="focus-stage">
        <div class="kicker">КОНСОЛИДАЦИЯ И СНЯТИЕ КОРТИЗОЛА</div>
        <div class="breath-orb" id="breathOrb">СТАРТ</div>
        <div class="big-metric" id="nsdrTime" style="font-size:32px;">03:00</div>
        <p style="font-size:12.5px;color:var(--text-2);text-align:center;margin:0;line-height:1.45;">
          Делай сразу после интенсивной учёбы или при высоком стрессе.
        </p>
      </div>
      <button class="btn-primary" id="nsdrStart">Начать 3-минутный цикл</button>
    `;

    document.getElementById("nsdrStart").onclick = function () {
      this.disabled = true;
      this.textContent = "Сессия активна";
      getAudioCtx();
      haptic("light");
      const orb = document.getElementById("breathOrb");
      const timerEl = document.getElementById("nsdrTime");

      function updateOrb() {
        const cur = cycle[stepIdx];
        orb.textContent = cur.label;
        orb.style.transform = `scale(${cur.scale})`;
        playTone(cur.freq, 120, "sine");
      }
      updateOrb();

      regInterval(() => {
        seconds--;
        stepLeft--;
        if (stepLeft <= 0) {
          stepIdx = (stepIdx + 1) % cycle.length;
          stepLeft = cycle[stepIdx].sec;
          haptic("light");
          updateOrb();
        }
        const m = Math.floor(Math.max(0, seconds) / 60);
        const s = Math.max(0, seconds) % 60;
        timerEl.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
        if (seconds <= 0) {
          clearActiveTimers();
          haptic("success");
          playTone(523, 280, "sine");
          orb.textContent = "ГОТОВО";
          orb.style.transform = "scale(1)";
          this.disabled = false;
          this.textContent = "Завершить";
          this.onclick = closeModal;
        }
      }, 1000);
    };
  }

  // --- 8. Adaptive Dual N-Back with Audio ---
  function launchNBack() {
    const N = state.nbackLevel || 2;
    const tokens = [
      { letter: "K", freq: 261.6 },
      { letter: "M", freq: 329.6 },
      { letter: "R", freq: 392.0 },
      { letter: "T", freq: 440.0 },
      { letter: "S", freq: 523.3 }
    ];
    const totalSteps = 14 + N;
    const seq = [];
    for (let i = 0; i < totalSteps; i++) {
      let pos = Math.floor(Math.random() * 9);
      let tokIdx = Math.floor(Math.random() * tokens.length);
      if (i >= N && Math.random() < 0.33) pos = seq[i - N].pos;
      if (i >= N && Math.random() < 0.33) tokIdx = seq[i - N].tokIdx;
      seq.push({ pos, tokIdx });
    }

    let step = 0, posHits = 0, posErr = 0, audHits = 0, audErr = 0, pickedPos = false, pickedAud = false;
    const body = openModal("СПОРТЗАЛ · SALA & GOBET 2019", `Адаптивный Dual ${N}-Back`, "");

    body.innerHTML = `
      <div class="notice-banner">
        <strong>Две сенсорные модальности:</strong> позиция загорается на сетке, а буква озвучивается звуком/голосом. Если точность ≥80% — уровень поднимется до ${Math.min(4, N + 1)}-Back.
      </div>
      <div class="card">
        <div class="kicker">ПРАВИЛА ${N}-BACK</div>
        <p style="font-size:13px;color:var(--text-2);line-height:1.5;margin:8px 0 0;">
          Жми <strong>«Позиция»</strong> или <strong>«Звук/Буква»</strong>, когда текущий стимул совпадает с тем, что был ровно <strong>${N} шаг(а) назад</strong>.
        </p>
      </div>
      <button class="btn-primary" id="nbStart">Начать со звуком (${totalSteps} шагов)</button>
    `;

    document.getElementById("nbStart").onclick = () => {
      getAudioCtx();
      body.innerHTML = `
        <div class="section-head" style="margin:0;">
          <span class="section-title" id="nbProg">Шаг 1 / ${totalSteps}</span>
          <span class="section-meta" id="nbStatus">запоминай первые ${N} шага</span>
        </div>
        <div class="nback-grid">
          ${Array.from({ length: 9 }).map((_, i) => `<div class="nback-cell" id="nbCell${i}"></div>`).join("")}
        </div>
        <div class="stroop-btns" style="margin-top:8px;">
          <button class="stroop-btn" id="btnPosMatch">Позиция (${N} назад)</button>
          <button class="stroop-btn" id="btnAudMatch">Звук (${N} назад)</button>
        </div>
      `;

      const btnPos = document.getElementById("btnPosMatch");
      const btnAud = document.getElementById("btnAudMatch");

      btnPos.onclick = () => {
        if (step < N || pickedPos) return;
        pickedPos = true;
        const match = seq[step].pos === seq[step - N].pos;
        if (match) posHits++; else posErr++;
        btnPos.classList.add(match ? "flash-ok" : "flash-err");
        haptic(match ? "light" : "error");
      };

      btnAud.onclick = () => {
        if (step < N || pickedAud) return;
        pickedAud = true;
        const match = seq[step].tokIdx === seq[step - N].tokIdx;
        if (match) audHits++; else audErr++;
        btnAud.classList.add(match ? "flash-ok" : "flash-err");
        haptic(match ? "light" : "error");
      };

      function showStep() {
        if (step >= totalSteps) {
          const totalTargets = seq.slice(N).reduce((acc, s, i) => acc + (s.pos === seq[i].pos ? 1 : 0) + (s.tokIdx === seq[i].tokIdx ? 1 : 0), 0);
          const hits = posHits + audHits;
          const errs = posErr + audErr;
          const acc = totalTargets > 0 ? Math.max(0, Math.round(((hits - errs * 0.5) / totalTargets) * 100)) : 100;
          let levelMsg = `Уровень остаётся ${N}-Back.`;
          if (acc >= 80 && N < 4) { state.nbackLevel = N + 1; levelMsg = `Точность ${acc}% → уровень повышен до ${N + 1}-Back!`; }
          else if (acc < 45 && N > 1) { state.nbackLevel = N - 1; levelMsg = `Точность ${acc}% → уровень снижен до ${N - 1}-Back для комфорта.`; }
          state.stats.lastNBack = { hits, errors: errs, level: N };
          saveState();
          haptic("success");

          body.innerHTML = `
            <div class="card-hero">
              <div class="kicker">DUAL ${N}-BACK ЗАВЕРШЁН</div>
              <div class="big-metric">${hits} <span class="metric-unit">попаданий</span></div>
              <p class="hero-sub">Ошибок/пропусков: ${errs}. ${levelMsg}</p>
            </div>
            <button class="btn-primary" id="nbDone">Готово</button>
          `;
          document.getElementById("nbDone").onclick = closeModal;
          return;
        }

        pickedPos = false;
        pickedAud = false;
        btnPos.classList.remove("flash-ok", "flash-err");
        btnAud.classList.remove("flash-ok", "flash-err");
        document.getElementById("nbProg").textContent = `Шаг ${step + 1} / ${totalSteps}`;
        document.getElementById("nbStatus").textContent = step < N ? `запоминай (${N - step})...` : `сравни с ${N} назад`;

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

        regTimeout(() => {
          cell.classList.remove("lit");
          cell.textContent = "";
        }, 1150);

        regTimeout(() => {
          if (step >= N) {
            if (seq[step].pos === seq[step - N].pos && !pickedPos) posErr++;
            if (seq[step].tokIdx === seq[step - N].tokIdx && !pickedAud) audErr++;
          }
          step++;
          showStep();
        }, 2200);
      }

      showStep();
    };
  }

  // --- Share & Profile ---
  function shareReport() {
    const a = computeAudit();
    const lastPvt = state.stats.pvtHistory[state.stats.pvtHistory.length - 1];
    const text = [
      `🧠 Cortex Lab — Когнитивный аудит`,
      `• Ресурс мозга сегодня: ${a.readiness}% (${a.statusLabel})`,
      `• Текущая утечка: ${a.netDrag > 0 ? `−${a.netDrag} экв. баллов IQ` : "0 б."}`,
      `• Сон: ${state.checkin.sleepHours} ч | Reels/Shorts: ${state.checkin.reelsHours} ч`,
      lastPvt ? `• Скорость реакции (PVT): ${lastPvt.medianMs} мс` : "",
      state.stats.lastMatrixScore !== null ? `• Матрицы: ${state.stats.lastMatrixScore}/6` : ""
    ].filter(Boolean).join("\n");

    haptic("medium");
    if (tg && tg.switchInlineQuery) {
      try { tg.switchInlineQuery(text, ["users", "groups", "channels"]); return; } catch (_) {}
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast("Отчёт скопирован для Telegram!"));
    } else {
      showToast("Отчёт готов!");
    }
  }

  function openProfileModal() {
    const body = openModal("ПРОФИЛЬ · ИНФО", "Cortex Lab (Telegram Mini App)", "");
    body.innerHTML = `
      <div class="card">
        <div class="kicker">НАЗНАЧЕНИЕ И ЮРИДИЧЕСКИЙ СТАТУС</div>
        <p style="font-size:13px;color:var(--text-2);line-height:1.5;margin:8px 0 0;">
          <strong>Cortex Lab</strong> — образовательный и трекинговый инструмент когнитивной эффективности на базе научных мета-анализов. Не является медицинским прибором или клиническим тестом IQ (WAIS).
        </p>
      </div>
      <div class="card">
        <div class="kicker">ХРАНЕНИЕ И СИНХРОНИЗАЦИЯ</div>
        <p style="font-size:13px;color:var(--text-2);line-height:1.5;margin:8px 0 0;">
          Реальных сессий в логе: <strong>${(state.stats.sessionLogs || []).length}</strong> · Фокус-минут: <strong>${state.stats.focusMinutes}</strong>. Данные сохраняются в памяти устройства и Telegram CloudStorage.
        </p>
      </div>
      <button class="btn-secondary" id="btnResetState" style="color:var(--danger);border-color:rgba(255,92,108,0.35);">
        Сбросить всю историю замеров
      </button>
    `;
    document.getElementById("btnResetState").onclick = () => {
      state = JSON.parse(JSON.stringify(DEFAULT_STATE));
      saveState();
      haptic("heavy");
      showToast("Данные сброшены");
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
        const badge = document.getElementById("platformBadge");
        if (badge && tg.initDataUnsafe && tg.initDataUnsafe.user) {
          badge.textContent = `@${tg.initDataUnsafe.user.username || tg.initDataUnsafe.user.first_name}`;
        }
      } catch (_) {}
      syncFromCloudStorage();
    }

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        haptic("light");
        currentTab = btn.getAttribute("data-tab");
        document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b === btn));
        render();
      });
    });

    document.getElementById("modalClose").addEventListener("click", () => { haptic("light"); closeModal(); });
    document.getElementById("btnShare").addEventListener("click", shareReport);
    document.getElementById("btnProfile").addEventListener("click", () => { haptic("light"); openProfileModal(); });
    document.getElementById("btnSound").addEventListener("click", () => {
      state.soundEnabled = !state.soundEnabled;
      saveState();
      haptic("light");
      if (state.soundEnabled) playTone(523, 80, "sine");
      render();
      showToast(state.soundEnabled ? "Звук включён" : "Звук выключен");
    });

    render();

    // Auto-open Duel if launched via ?duel=SEED
    const params = new URLSearchParams(window.location.search);
    const duelSeed = params.get("duel");
    if (duelSeed) {
      regTimeout(() => launchDuel(duelSeed), 250);
    }
  });
})();
