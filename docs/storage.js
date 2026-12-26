(function () {
  "use strict";
  window.Cortex = window.Cortex || {};

  const STORAGE_KEY = "cortex_v3_state";
  const CAMP_KEY = "cortex_v3_camp";
  const LAB_KEY = "cortex_v3_lab";
  const SEEN_KEY = "cortex_v3_seen";
  const COVERS_KEY = "cortex_v3_prog_covers";
  const DAILY_LESSON_GOAL = 1;
  const SLEEP_BUCKETS = ["<6", "6-7", "7-8", "8+"];
  const SCREEN_BUCKETS = ["<1", "1-2", "2-4", "4+", "3+"];
  const CONTRACT_STATUS_CODES = { active: "a", completed: "c", failed: "f" };
  const CONTRACT_CODE_TO_STATUS = { a: "active", c: "completed", f: "failed" };

  const PROGRAM_COLORS = ["#EB6A42", "#E8A838", "#36B37E", "#4FA8E8", "#A678E8", "#E25B5B"];

  const PROGRAM_BLOCKS = [
    { id: "calc", label: "Расчёт и проценты", desc: "Скидки, рассрочки, ставки", track: "calc" },
    { id: "slider", label: "Ползунок шанса", desc: "Оценка рисков на шкале", track: "calc" },
    { id: "chart", label: "Почини график", desc: "Обрезанная ось и масштаб", track: "fact" },
    { id: "fact", label: "Фильтр фактов", desc: "Ошибки выборки и мифы", track: "fact" },
    { id: "truth", label: "Правда / Ловушка", desc: "Быстрая проверка тезисов", track: "fact" },
    { id: "trim", label: "Сжатие текста", desc: "Удаление воды и штампов", track: "speech" },
    { id: "speech", label: "Речь и споры", desc: "Смысл слов и аргументы", track: "speech" },
    { id: "pairs", label: "Пары понятий", desc: "Связь терминов и ходов", track: "speech" },
    { id: "matrix", label: "Матрицы 3×3", desc: "Закономерности и логика", track: "focus" },
    { id: "odd", label: "Поиск сбоя 4×4", desc: "Найди 1 лишний элемент", track: "focus" },
    { id: "chat", label: "Лжец в чате", desc: "Найди подвох в переписке", track: "fact" },
    { id: "order", label: "Цепочка 1→4", desc: "Выстрой логику по шагам", track: "speech" }
  ];

  const DEFAULT_STATE = {
    updatedAt: 0,
    onboarded: false,
    activeModule: 1,
    unlockedModule: 1,
    skippedModules: [],
    goal: "",
    goalDismissed: false,
    programs: [],
    soundEnabled: true,
    nbackLevel: 2,
    streak: 0,
    lastDailyDate: "",
    sparks: 10,
    freezes: 0,
    extraProgSlots: 0,
    artInv: {},
    equippedBanner: null,
    arenaLevel: 1,
    arenaStep: 0,
    duelWins: 0,
    lastDuelToken: "",
    avatarFrame: "frame-1",
    market: {
      lots: [],
      lastFreeRefresh: "",
      showcaseSlot: 0,
      showcaseSeed: 0,
      showcaseBought: []
    },
    dailyQuest: {
      date: "",
      lessonsToday: 0,
      chestClaimed: false
    },
    dailyQuests: {
      date: "",
      sessionsToday: 0,
      chestClaimed: false,
      xpToday: 0,
      correctToday: 0,
      perfectToday: 0,
      polygonToday: 0,
      metricTrainerToday: 0,
      q1Counted: false,
      q2Counted: false,
      q3Counted: false
    },
    monthlyQuests: {
      ym: "",
      count: 0
    },
    medals: [],
    unseenMedal: "",
    mistakeBank: [],
    streakContract: null,
    weekActivity: [],
    frozenDates: [],
    campaign: {
      completed: [],
      perfect: [],
      claimedChests: []
    },
    checkin: {
      sleepBucket: "6-7",
      screenBucket: "1-2",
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
    pvtHistory: [],
    matrixAttempts: 0,
    records: {
      corsiDirect: 0,
      corsiReverse: 0,
      stroopScore: 0,
      schulte4Ms: 0,
      schulte5Ms: 0,
      gorbovMs: 0,
      survivalWave: 0
    }
  };

  // --- Cortex 8.1: Art Rarities, Drop Tables, Inventory & Avatar Frames ---
  const MUSEUM_PACK_COST = 70;
  const MARKET_SLOT_MS = 2 * 60 * 60 * 1000;
  const MARKET_MAX_LOTS = 4;
  const MARKET_FEE_RATE = 0.10;

  const ART_DROP_WEIGHTS = {
    chapter: { common: 60, rare: 27, epic: 10.5, masterpiece: 2.5 },
    arena:   { common: 48, rare: 32, epic: 15,   masterpiece: 5 },
    pack:    { common: 25, rare: 43, epic: 24,   masterpiece: 8 },
    market:  { common: 45, rare: 33, epic: 17,   masterpiece: 5 }
  };

  const AVATAR_FRAMES = [
    { id: "frame-1",  minLevel: 1,  label: "Графит" },
    { id: "frame-5",  minLevel: 5,  label: "Патинированная бронза" },
    { id: "frame-10", minLevel: 10, label: "Гравюрное серебро" },
    { id: "frame-15", minLevel: 15, label: "Музейный багет" },
    { id: "frame-20", minLevel: 20, label: "Лавр" },
    { id: "frame-30", minLevel: 30, label: "Обсидиан и золото" }
  ];

  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function yesterdayKey() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function daysBetween(dateStrA, dateStrB) {
    if (!dateStrA || !dateStrB) return 999;
    const [ay, am, ad] = dateStrA.split("-").map(Number);
    const [by, bm, bd] = dateStrB.split("-").map(Number);
    return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
  }

  function dateKeyOffset(offsetDays) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function formatMidnightCountdown() {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
    const diffMs = Math.max(0, nextMidnight - now);
    const totalMin = Math.floor(diffMs / 60000);
    const hh = String(Math.floor(totalMin / 60)).padStart(2, "0");
    const mm = String(totalMin % 60).padStart(2, "0");
    return `${hh} ч ${mm} м`;
  }

  function currentMonthKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  function daysLeftInMonth() {
    const now = new Date();
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    return Math.max(0, lastDay - now.getDate());
  }

  const MONTH_ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
  const MONTH_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  const MEDAL_TARGET = 20;

  function formatMedalMeta(ym) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ""));
    if (!m) return { roman: "XII", year: "2026", title: "Медаль месяца", shortLabel: String(ym || "") };
    const yr = m[1];
    const mo = Math.max(1, Math.min(12, Number(m[2]) || 1));
    return {
      roman: MONTH_ROMAN[mo - 1],
      year: yr,
      title: `Медаль ${MONTH_GEN[mo - 1]}`,
      shortLabel: `${MONTH_ROMAN[mo - 1]} · ${yr}`
    };
  }

  const QUEST2_POOL = [
    { id: "xp100", title: "Набери 100 XP за день", metric: "xpToday", target: 100 },
    { id: "perf1", title: "Пройди любой сет на 100%", metric: "perfectToday", target: 1 },
    { id: "corr8", title: "Реши 8 задач без ошибок", metric: "correctToday", target: 8 }
  ];

  const QUEST3_POOL = [
    { id: "poly1", title: "Сыграй 1 режим в Полигоне", metric: "polygonToday", target: 1 },
    { id: "mt1", title: "Пройди тест скорости или внимания", metric: "metricTrainerToday", target: 1 },
    { id: "ses2", title: "Закрой 2 зачётных сета за день", metric: "sessionsToday", target: 2 }
  ];

  function hashDateSeed(dateStr) {
    let h = 0;
    const s = String(dateStr || todayKey());
    for (let i = 0; i < s.length; i++) {
      h = ((h * 31) + s.charCodeAt(i)) >>> 0;
    }
    return h;
  }

  function getDailyQuestDefs(dateStr) {
    const h = hashDateSeed(dateStr);
    const q2 = QUEST2_POOL[h % QUEST2_POOL.length];
    const q3 = QUEST3_POOL[((h >>> 3) + (h % 3)) % QUEST3_POOL.length];
    return { q2, q3 };
  }

  function makeFreshDailyQuests(today) {
    return {
      date: today,
      sessionsToday: 0,
      chestClaimed: false,
      xpToday: 0,
      correctToday: 0,
      perfectToday: 0,
      polygonToday: 0,
      metricTrainerToday: 0,
      q1Counted: false,
      q2Counted: false,
      q3Counted: false
    };
  }


  function pluralSparks(n) {
    const mod10 = n % 10, mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return "Искра";
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "Искры";
    return "Искр";
  }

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

  function utf8ByteLen(str) {
    try {
      return new TextEncoder().encode(String(str)).length;
    } catch (_) {
      return unescape(encodeURIComponent(String(str))).length;
    }
  }

  function normalizeContract(raw) {
    if (!raw || typeof raw !== "object") return null;
    const status = ["active", "completed", "failed"].includes(raw.status) ? raw.status : "";
    const targetDays = Number(raw.targetDays) || 0;
    const stake = Math.max(0, Number(raw.stake) || 0);
    const reward = Math.max(0, Number(raw.reward) || 0);
    if (!status || !targetDays) return null;
    return {
      targetDays,
      stake,
      reward,
      startedDate: String(raw.startedDate || ""),
      progressDays: Math.max(0, Math.min(targetDays, Number(raw.progressDays) || 0)),
      lastCountedDate: String(raw.lastCountedDate || ""),
      status
    };
  }

  function normalizeDailyQuests(raw, legacyDq) {
    const today = todayKey();
    const dq = raw && typeof raw === "object" ? raw : null;
    const leg = legacyDq && typeof legacyDq === "object" ? legacyDq : null;
    if (dq && dq.date) {
      return {
        date: String(dq.date),
        sessionsToday: Math.max(0, Number(dq.sessionsToday) || 0),
        chestClaimed: !!dq.chestClaimed,
        xpToday: Math.max(0, Number(dq.xpToday) || 0),
        correctToday: Math.max(0, Number(dq.correctToday) || 0),
        perfectToday: Math.max(0, Number(dq.perfectToday) || 0),
        polygonToday: Math.max(0, Number(dq.polygonToday) || 0),
        metricTrainerToday: Math.max(0, Number(dq.metricTrainerToday) || 0),
        q1Counted: !!(dq.q1Counted !== undefined ? dq.q1Counted : (Number(dq.sessionsToday) || 0) >= DAILY_LESSON_GOAL),
        q2Counted: !!(dq.q2Counted !== undefined ? dq.q2Counted : dq.q2Claimed),
        q3Counted: !!(dq.q3Counted !== undefined ? dq.q3Counted : dq.q3Claimed)
      };
    }
    const fresh = makeFreshDailyQuests(leg && leg.date ? String(leg.date) : today);
    if (leg) {
      fresh.sessionsToday = leg.lessonsToday !== undefined
        ? Math.max(0, Number(leg.lessonsToday) || 0)
        : ((Number(leg.xpToday) || 0) >= 40 ? 1 : 0);
      fresh.chestClaimed = !!leg.chestClaimed;
      if (fresh.sessionsToday >= DAILY_LESSON_GOAL) fresh.q1Counted = true;
    }
    return fresh;
  }

  function normalizeDateArray(arr, maxLen) {
    if (!Array.isArray(arr)) return [];
    const cleaned = Array.from(new Set(
      arr.map((d) => String(d || "")).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    )).sort();
    return cleaned.slice(-maxLen);
  }

  function packLabPayload(st, maxPvtOverride) {
    const progs = (Array.isArray(st.programs) ? st.programs : []).slice(0, 8).map((pr) => {
      const cIdx = Math.max(0, PROGRAM_COLORS.indexOf(pr.color));
      const blockIds = (Array.isArray(pr.blocks) ? pr.blocks : [])
        .map((bid) => PROGRAM_BLOCKS.findIndex((b) => b.id === bid))
        .filter((idx) => idx >= 0)
        .slice(0, 5);
      return [
        String(pr.id || "").replace(/^prog-/, ""),
        String(pr.title || "").slice(0, 32),
        Number(String(pr.artId || "art-1").replace(/^art-/, "")) || 1,
        pr.hasCustomCover ? 1 : 0,
        cIdx,
        pr.tempo === "dense" ? 1 : 0,
        Math.max(0, Number(pr.runs) || 0),
        pr.lastAcc !== null && pr.lastAcc !== undefined ? Math.round(Number(pr.lastAcc)) : -1,
        blockIds
      ];
    });
    const fullPvt = Array.isArray(st.pvtHistory) ? st.pvtHistory : [];
    const pvtSlice = typeof maxPvtOverride === "number" ? fullPvt.slice(-maxPvtOverride) : fullPvt;
    const packedPvt = pvtSlice.map((e) => [
      Math.floor((Number(e && e.ts) || Date.now()) / 1000),
      Math.round(Number(e && (e.medianMs ?? e.avg)) || 0),
      Math.max(0, Math.round(Number(e && e.lapses) || 0)),
      Math.max(0, SLEEP_BUCKETS.indexOf(e && e.sleepBucket)),
      Math.max(0, SCREEN_BUCKETS.indexOf(e && e.screenBucket))
    ]);
    const q = normalizeDailyQuests(st.dailyQuests, st.dailyQuest);
    const c = normalizeContract(st.streakContract);
    const mq = st.monthlyQuests && typeof st.monthlyQuests === "object"
      ? [String(st.monthlyQuests.ym || currentMonthKey()), Math.max(0, Number(st.monthlyQuests.count) || 0)]
      : [currentMonthKey(), 0];
    const obj = {
      v: 2,
      p: progs,
      t: packedPvt,
      m: (Array.isArray(st.mistakeBank) ? st.mistakeBank : []).slice(-15),
      q: [
        q.date, q.sessionsToday, q.chestClaimed ? 1 : 0,
        q.xpToday, q.correctToday, q.perfectToday,
        q.polygonToday, q.metricTrainerToday,
        q.q1Counted ? 1 : 0, q.q2Counted ? 1 : 0, q.q3Counted ? 1 : 0
      ],
      k: c ? [
        c.targetDays, c.stake, c.reward, c.startedDate,
        c.progressDays, c.lastCountedDate,
        CONTRACT_STATUS_CODES[c.status] || "a"
      ] : null,
      w: normalizeDateArray(st.weekActivity, 14),
      f: normalizeDateArray(st.frozenDates, 7),
      mq,
      md: Array.isArray(st.medals) ? Array.from(new Set(st.medals.map(String))).sort().slice(-24) : [],
      um: String(st.unseenMedal || "")
    };
    return JSON.stringify(obj);
  }

  function buildFittedLabPayload(st) {
    let payload = packLabPayload(st);
    const pvtLen = Array.isArray(st.pvtHistory) ? st.pvtHistory.length : 0;
    let cap = Math.min(pvtLen, 60);
    while (utf8ByteLen(payload) >= 3100 && cap > 5) {
      cap = Math.max(5, cap - 5);
      payload = packLabPayload(st, cap);
    }
    return payload;
  }

  function unpackLabPayload(rawLab) {
    if (!rawLab || typeof rawLab !== "object") return null;
    if ((rawLab.v === 1 || rawLab.v === 2) && (Array.isArray(rawLab.p) || Array.isArray(rawLab.t) || Array.isArray(rawLab.q))) {
      const programs = Array.isArray(rawLab.p) ? rawLab.p.map((arr, idx) => ({
        id: arr[0] ? (String(arr[0]).startsWith("prog-") ? String(arr[0]) : `prog-${arr[0]}`) : `prog-${idx}`,
        title: String(arr[1] || "Моя программа").slice(0, 32),
        artId: `art-${Number(arr[2]) || 1}`,
        hasCustomCover: !!arr[3],
        color: PROGRAM_COLORS[Number(arr[4])] || PROGRAM_COLORS[0],
        tempo: arr[5] ? "dense" : "light",
        runs: Math.max(0, Number(arr[6]) || 0),
        lastAcc: arr[7] >= 0 ? Math.max(0, Math.min(100, Number(arr[7]))) : null,
        blocks: Array.isArray(arr[8])
          ? arr[8].map((bi) => PROGRAM_BLOCKS[bi] && PROGRAM_BLOCKS[bi].id).filter(Boolean).slice(0, 5)
          : ["calc", "matrix"]
      })) : [];
      const pvtHistory = Array.isArray(rawLab.t) ? rawLab.t.map((arr) => ({
        ts: (Number(arr[0]) || 0) * 1000,
        medianMs: Number(arr[1]) || 0,
        lapses: Math.max(0, Number(arr[2]) || 0),
        sleepBucket: SLEEP_BUCKETS[Number(arr[3])] || "6-7",
        screenBucket: SCREEN_BUCKETS[Number(arr[4])] || "1-2"
      })) : [];
      const qa = Array.isArray(rawLab.q) ? rawLab.q : [];
      const dailyQuests = qa.length >= 11 ? {
        date: String(qa[0] || todayKey()),
        sessionsToday: Math.max(0, Number(qa[1]) || 0),
        chestClaimed: !!qa[2],
        xpToday: Math.max(0, Number(qa[3]) || 0),
        correctToday: Math.max(0, Number(qa[4]) || 0),
        perfectToday: Math.max(0, Number(qa[5]) || 0),
        polygonToday: Math.max(0, Number(qa[6]) || 0),
        metricTrainerToday: Math.max(0, Number(qa[7]) || 0),
        q1Counted: !!qa[8],
        q2Counted: !!qa[9],
        q3Counted: !!qa[10]
      } : (qa.length >= 10 ? {
        date: String(qa[0] || todayKey()),
        sessionsToday: Math.max(0, Number(qa[1]) || 0),
        chestClaimed: !!qa[2],
        xpToday: Math.max(0, Number(qa[3]) || 0),
        correctToday: Math.max(0, Number(qa[4]) || 0),
        perfectToday: Math.max(0, Number(qa[5]) || 0),
        polygonToday: Math.max(0, Number(qa[6]) || 0),
        metricTrainerToday: Math.max(0, Number(qa[7]) || 0),
        q1Counted: (Number(qa[1]) || 0) >= DAILY_LESSON_GOAL,
        q2Counted: !!qa[8],
        q3Counted: !!qa[9]
      } : null);
      const ka = Array.isArray(rawLab.k) ? rawLab.k : null;
      const streakContract = ka && ka.length >= 7 ? normalizeContract({
        targetDays: ka[0],
        stake: ka[1],
        reward: ka[2],
        startedDate: ka[3],
        progressDays: ka[4],
        lastCountedDate: ka[5],
        status: CONTRACT_CODE_TO_STATUS[ka[6]] || "active"
      }) : null;
      const mq = Array.isArray(rawLab.mq) && rawLab.mq.length >= 2
        ? { ym: String(rawLab.mq[0] || currentMonthKey()), count: Math.max(0, Number(rawLab.mq[1]) || 0) }
        : { ym: currentMonthKey(), count: 0 };
      const medals = Array.isArray(rawLab.md) ? Array.from(new Set(rawLab.md.map(String))).sort().slice(-24) : [];
      return {
        programs,
        pvtHistory,
        mistakeBank: Array.isArray(rawLab.m) ? Array.from(new Set(rawLab.m.map(String))).slice(-15) : [],
        dailyQuests,
        streakContract,
        weekActivity: normalizeDateArray(rawLab.w, 14),
        frozenDates: normalizeDateArray(rawLab.f, 7),
        monthlyQuests: mq,
        medals,
        unseenMedal: String(rawLab.um || "")
      };
    }
    return {
      programs: Array.isArray(rawLab.programs) ? rawLab.programs : undefined,
      pvtHistory: Array.isArray(rawLab.pvtHistory) ? rawLab.pvtHistory : undefined,
      mistakeBank: Array.isArray(rawLab.mistakeBank) ? rawLab.mistakeBank : undefined,
      dailyQuests: rawLab.dailyQuests || undefined,
      streakContract: normalizeContract(rawLab.streakContract),
      weekActivity: normalizeDateArray(rawLab.weekActivity, 14),
      frozenDates: normalizeDateArray(rawLab.frozenDates, 7),
      monthlyQuests: rawLab.monthlyQuests || undefined,
      medals: Array.isArray(rawLab.medals) ? rawLab.medals : undefined,
      unseenMedal: typeof rawLab.unseenMedal === "string" ? rawLab.unseenMedal : undefined
    };
  }


  function shuffleArray(arr, rngFn) {
    const out = arr.slice();
    const rand = rngFn || Math.random;
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function stripForMainStorage(st) {
    const s = st || DEFAULT_STATE;
    const ch = s.checkin || DEFAULT_STATE.checkin;
    const xp = s.xp || DEFAULT_STATE.xp;
    const rec = s.records || DEFAULT_STATE.records;
    return {
      updatedAt: Math.max(0, Number(s.updatedAt) || 0),
      onboarded: !!s.onboarded,
      activeModule: Math.max(1, Math.min(4, Number(s.activeModule) || 1)),
      unlockedModule: Math.max(1, Math.min(4, Number(s.unlockedModule) || 1)),
      skippedModules: Array.isArray(s.skippedModules) ? s.skippedModules.slice() : [],
      goal: String(s.goal || ""),
      goalDismissed: !!s.goalDismissed,
      soundEnabled: s.soundEnabled !== undefined ? !!s.soundEnabled : true,
      nbackLevel: Math.max(1, Math.min(4, Number(s.nbackLevel) || 2)),
      streak: Math.max(0, Number(s.streak) || 0),
      lastDailyDate: String(s.lastDailyDate || ""),
      sparks: Math.max(0, Number(s.sparks) || 0),
      freezes: Math.max(0, Math.min(2, Number(s.freezes) || 0)),
      extraProgSlots: Math.max(0, Math.min(3, Number(s.extraProgSlots) || 0)),
      equippedBanner: s.equippedBanner ? String(s.equippedBanner) : null,
      checkin: {
        sleepBucket: String(ch.sleepBucket || "6-7"),
        screenBucket: String(ch.screenBucket || "1-2"),
        workout: !!ch.workout,
        creatine: !!ch.creatine
      },
      xp: {
        calc: Number(xp.calc) || 0,
        fact: Number(xp.fact) || 0,
        speech: Number(xp.speech) || 0,
        focus: Number(xp.focus) || 0,
        speed: Number(xp.speed) || 0
      },
      matrixAttempts: Number(s.matrixAttempts) || 0,
      records: {
        corsiDirect: Math.max(0, Number(rec.corsiDirect) || 0),
        corsiReverse: Math.max(0, Number(rec.corsiReverse) || 0),
        stroopScore: Math.max(0, Number(rec.stroopScore) || 0),
        schulte4Ms: Math.max(0, Number(rec.schulte4Ms) || 0),
        schulte5Ms: Math.max(0, Number(rec.schulte5Ms) || 0),
        gorbovMs: Math.max(0, Number(rec.gorbovMs) || 0),
        survivalWave: Math.max(0, Number(rec.survivalWave) || 0)
      }
    };
  }


  function safeCssUrl(src) {
    const s = String(src || "").trim();
    if (!s || /['"()\r\n\\]/.test(s)) return "";
    if (/^(assets\/|\.\/assets\/|data:image\/(?:jpeg|jpg|png|webp|gif);base64,|https:\/\/)/i.test(s)) {
      return s;
    }
    return "";
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function pluralRu(n, one, few, many) {
    const num = Math.abs(Math.floor(Number(n) || 0));
    const m100 = num % 100;
    const m10 = m100 % 10;
    if (m100 >= 11 && m100 <= 19) return many;
    if (m10 === 1) return one;
    if (m10 >= 2 && m10 <= 4) return few;
    return many;
  }


  function loadCustomCovers() {
    try {
      const raw = localStorage.getItem(COVERS_KEY);
      if (raw) {
        const obj = JSON.parse(raw);
        if (obj && typeof obj === "object") return obj;
      }
    } catch (_) {}
    return {};
  }

  function saveCustomCover(progId, dataUrl) {
    try {
      const covers = loadCustomCovers();
      covers[progId] = dataUrl;
      localStorage.setItem(COVERS_KEY, JSON.stringify(covers));
      return true;
    } catch (_) {
      return false;
    }
  }

  function removeCustomCover(progId) {
    try {
      const covers = loadCustomCovers();
      if (progId in covers) {
        delete covers[progId];
        localStorage.setItem(COVERS_KEY, JSON.stringify(covers));
      }
    } catch (_) {}
  }


  window.Cortex.storage = {
    STORAGE_KEY,
    CAMP_KEY,
    LAB_KEY,
    SEEN_KEY,
    COVERS_KEY,
    DAILY_LESSON_GOAL,
    SLEEP_BUCKETS,
    SCREEN_BUCKETS,
    CONTRACT_STATUS_CODES,
    CONTRACT_CODE_TO_STATUS,
    PROGRAM_COLORS,
    PROGRAM_BLOCKS,
    DEFAULT_STATE,
    MUSEUM_PACK_COST,
    MARKET_SLOT_MS,
    MARKET_MAX_LOTS,
    MARKET_FEE_RATE,
    ART_DROP_WEIGHTS,
    AVATAR_FRAMES,
    MONTH_ROMAN,
    MONTH_GEN,
    MEDAL_TARGET,
    QUEST2_POOL,
    QUEST3_POOL,
    todayKey,
    yesterdayKey,
    daysBetween,
    dateKeyOffset,
    formatMidnightCountdown,
    currentMonthKey,
    daysLeftInMonth,
    formatMedalMeta,
    hashDateSeed,
    getDailyQuestDefs,
    makeFreshDailyQuests,
    pluralSparks,
    totalXp,
    migrateOldSkillsToXp,
    utf8ByteLen,
    normalizeContract,
    normalizeDailyQuests,
    normalizeDateArray,
    packLabPayload,
    buildFittedLabPayload,
    unpackLabPayload,
    shuffleArray,
    stripForMainStorage,
    safeCssUrl,
    escapeHtml,
    pluralRu,
    loadCustomCovers,
    saveCustomCover,
    removeCustomCover
  };
})();
