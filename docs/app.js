(function () {
  "use strict";

  const DATA = window.CORTEX_DATA;
  const GEN = window.CORTEX_GEN;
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
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;

  const GOAL_OPTIONS = [
    {
      key: "calc",
      title: "Считать без ошибок",
      sub: "Скидки, тарифы, рассрочки и реальные проценты",
      starterTitle: "Холодный расчёт",
      starterBlocks: ["calc", "slider", "matrix"],
      starterColor: "#E8A838"
    },
    {
      key: "fact",
      title: "Фильтровать манипуляции",
      sub: "Графики, громкие заголовки, выборки и статистика",
      starterTitle: "Фильтр шума",
      starterBlocks: ["chart", "truth", "fact"],
      starterColor: "#E25B5B"
    },
    {
      key: "speech",
      title: "Чётко говорить и спорить",
      sub: "Чёткая речь без воды, паронимы и переговоры",
      starterTitle: "Ясная речь",
      starterBlocks: ["trim", "speech", "pairs"],
      starterColor: "#EB6A42"
    },
    {
      key: "focus",
      title: "Ускорить внимание и логику",
      sub: "Матрицы 3×3, поиск сбоя 4×4 и фокус",
      starterTitle: "Разгон внимания",
      starterBlocks: ["matrix", "odd", "truth"],
      starterColor: "#4FA8E8"
    }
  ];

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

  function hasCloudStorage() {
    return !!(tg && tg.CloudStorage && tg.isVersionAtLeast && tg.isVersionAtLeast("6.9"));
  }

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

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

  let localDirtyAfterBoot = false;
  let state = loadLocalState();
  let seenIds = loadSeenIds();
  let currentTab = "today";
  let questsSubTab = "quests";
  let profileSubTab = "collection";
  let marketSubTab = "showcase";
  let highlightArtId = "";
  let scienceFilter = "all";
  let pvtChartMode = "all";
  let galleryExpanded = false;
  let galleryHelpOpen = false;
  const _preloadedArt = new Set();

  function getArtRarityMeta(artOrKey) {
    const key = typeof artOrKey === "string"
      ? artOrKey
      : (artOrKey && artOrKey.rarity ? artOrKey.rarity : "common");
    const tbl = (DATA && DATA.artRarities) || {};
    return tbl[key] || tbl.common || { key: "common", label: "Обычная", color: "#8A93A2", basePrice: 25, order: 0 };
  }

  function artIdNum(artId) {
    const m = /^art-(\d+)$/.exec(String(artId || ""));
    return m ? Number(m[1]) : 0;
  }

  function normalizeArtInv(rawInv, legacyArr) {
    const validIds = new Set(((DATA && DATA.artGallery) || []).map((a) => a.id));
    const out = {};
    if (rawInv && typeof rawInv === "object" && !Array.isArray(rawInv)) {
      Object.keys(rawInv).forEach((id) => {
        if (validIds.size && !validIds.has(id)) return;
        const qty = Math.floor(Number(rawInv[id]) || 0);
        if (qty >= 1) out[id] = qty;
      });
    } else if (Array.isArray(rawInv)) {
      rawInv.forEach((pair) => {
        if (!Array.isArray(pair) || pair.length < 2) return;
        const id = `art-${Number(pair[0]) || 0}`;
        if (validIds.size && !validIds.has(id)) return;
        const qty = Math.floor(Number(pair[1]) || 0);
        if (qty >= 1) out[id] = (out[id] || 0) + qty;
      });
    }
    if (!Object.keys(out).length && Array.isArray(legacyArr) && legacyArr.length) {
      legacyArr.forEach((id) => {
        const s = String(id || "");
        if (validIds.size && !validIds.has(s)) return;
        if (s) out[s] = Math.max(1, out[s] || 0);
      });
    }
    return out;
  }

  function getArtQtyFrom(inv, artId) {
    return Math.max(0, Math.floor(Number(inv && inv[artId]) || 0));
  }

  function getArtQty(artId) {
    return getArtQtyFrom(state && state.artInv, artId);
  }

  function hasArt(artId) {
    return getArtQty(artId) >= 1;
  }

  function getOwnedArtCountFrom(inv) {
    if (!inv || typeof inv !== "object") return 0;
    return Object.keys(inv).reduce((acc, k) => acc + ((Number(inv[k]) || 0) >= 1 ? 1 : 0), 0);
  }

  function getOwnedArtCount() {
    return getOwnedArtCountFrom(state && state.artInv);
  }

  function getTotalArtCopiesFrom(inv) {
    if (!inv || typeof inv !== "object") return 0;
    return Object.keys(inv).reduce((acc, k) => acc + Math.max(0, Math.floor(Number(inv[k]) || 0)), 0);
  }

  function addArtToInv(artId, delta) {
    if (!artId) return 0;
    if (!state.artInv || typeof state.artInv !== "object") state.artInv = {};
    const prev = getArtQty(artId);
    const next = Math.max(0, prev + Math.floor(Number(delta) || 0));
    if (next <= 0) {
      delete state.artInv[artId];
      if (state.equippedBanner === artId) state.equippedBanner = null;
    } else {
      state.artInv[artId] = next;
    }
    return next;
  }

  function seededRand(seedObj) {
    seedObj.s = (Math.imul(1664525, seedObj.s) + 1013904223) >>> 0;
    return seedObj.s / 4294967296;
  }

  function rollArtByWeights(poolName, excludeIdsSet, rngFn) {
    const gallery = (DATA && DATA.artGallery) || [];
    if (!gallery.length) return null;
    const rng = rngFn || Math.random;
    const weights = ART_DROP_WEIGHTS[poolName] || ART_DROP_WEIGHTS.chapter;
    const keys = ["common", "rare", "epic", "masterpiece"];
    const totalW = keys.reduce((s, k) => s + (weights[k] || 0), 0);
    let r = rng() * totalW;
    let pickedKey = "common";
    for (const k of keys) {
      r -= (weights[k] || 0);
      if (r <= 0) { pickedKey = k; break; }
    }
    let candidates = gallery.filter((a) => (a.rarity || "common") === pickedKey && (!excludeIdsSet || !excludeIdsSet.has(a.id)));
    if (!candidates.length) {
      candidates = gallery.filter((a) => !excludeIdsSet || !excludeIdsSet.has(a.id));
    }
    if (!candidates.length) candidates = gallery;
    return candidates[Math.floor(rng() * candidates.length)] || gallery[0];
  }

  function getActiveAvatarFrameId(lvlOverride) {
    const lvl = typeof lvlOverride === "number" ? lvlOverride : getOverallLevelInfo().level;
    const chosen = AVATAR_FRAMES.find((f) => f.id === state.avatarFrame);
    if (chosen && lvl >= chosen.minLevel) return chosen.id;
    return "frame-1";
  }

  function renderAvatarFrameAccentHtml(frameId) {
    if (frameId === "frame-10") {
      return `<svg class="af-accent" viewBox="0 0 68 68" aria-hidden="true" fill="none" stroke="rgba(216,228,244,0.88)" stroke-width="1.8" stroke-linecap="round"><path d="M4 20A16 16 0 0 1 20 4"/><path d="M48 4A16 16 0 0 1 64 20"/><path d="M64 48A16 16 0 0 1 48 64"/><path d="M20 64A16 16 0 0 1 4 48"/></svg>`;
    }
    if (frameId === "frame-15") {
      return `<svg class="af-accent" viewBox="0 0 68 68" aria-hidden="true" fill="none" stroke="rgba(229,169,60,0.9)" stroke-width="1.9" stroke-linecap="round"><path d="M3.5 22A18.5 18.5 0 0 1 22 3.5"/><path d="M46 3.5A18.5 18.5 0 0 1 64.5 22"/><path d="M64.5 46A18.5 18.5 0 0 1 46 64.5"/><path d="M22 64.5A18.5 18.5 0 0 1 3.5 46"/><circle cx="9.5" cy="9.5" r="1.5" fill="rgba(245,204,112,0.95)"/><circle cx="58.5" cy="9.5" r="1.5" fill="rgba(245,204,112,0.95)"/><circle cx="58.5" cy="58.5" r="1.5" fill="rgba(245,204,112,0.95)"/><circle cx="9.5" cy="58.5" r="1.5" fill="rgba(245,204,112,0.95)"/></svg>`;
    }
    if (frameId === "frame-20") {
      return `<svg class="af-accent af-laurel" viewBox="0 0 76 76" aria-hidden="true">
        <path d="M24 66c-9-3-16-10-18-19" fill="none" stroke="#E5A93C" stroke-width="1.4" stroke-linecap="round"/>
        <path d="M52 66c9-3 16-10 18-19" fill="none" stroke="#E5A93C" stroke-width="1.4" stroke-linecap="round"/>
        <ellipse cx="9" cy="54" rx="2.2" ry="4" fill="#E5A93C" transform="rotate(-32 9 54)"/>
        <ellipse cx="14.5" cy="60.5" rx="2.2" ry="3.9" fill="#E5A93C" transform="rotate(-55 14.5 60.5)"/>
        <ellipse cx="22.5" cy="65" rx="2" ry="3.6" fill="#E5A93C" transform="rotate(-76 22.5 65)"/>
        <ellipse cx="67" cy="54" rx="2.2" ry="4" fill="#E5A93C" transform="rotate(32 67 54)"/>
        <ellipse cx="61.5" cy="60.5" rx="2.2" ry="3.9" fill="#E5A93C" transform="rotate(55 61.5 60.5)"/>
        <ellipse cx="53.5" cy="65" rx="2" ry="3.6" fill="#E5A93C" transform="rotate(76 53.5 65)"/>
        <circle cx="38" cy="67" r="2.3" fill="#F5CA6E"/>
      </svg>`;
    }
    if (frameId === "frame-30") {
      return `<svg class="af-accent" viewBox="0 0 68 68" aria-hidden="true" fill="none"><rect x="3" y="3" width="62" height="62" rx="19" stroke="rgba(229,169,60,0.88)" stroke-width="1.3"/><path d="M4 21A17 17 0 0 1 21 4M47 4A17 17 0 0 1 64 21M64 47A17 17 0 0 1 47 64M21 64A17 17 0 0 1 4 47" stroke="rgba(255,224,142,0.95)" stroke-width="2" stroke-linecap="round"/></svg>`;
    }
    return "";
  }

  function normalizeMarketState(rawMk) {
    const validIds = new Set(((DATA && DATA.artGallery) || []).map((a) => a.id));
    const mk = rawMk && typeof rawMk === "object" ? rawMk : {};
    const rawLots = Array.isArray(mk.lots) ? mk.lots : [];
    const lots = rawLots.slice(0, MARKET_MAX_LOTS).map((l, idx) => {
      if (!l || typeof l !== "object") return null;
      const artId = String(l.artId || "");
      if (validIds.size && !validIds.has(artId)) return null;
      const price = Math.max(5, Math.round(Number(l.price) || 25));
      const fee = Math.max(1, Math.ceil(price * MARKET_FEE_RATE));
      const durHrs = l.durationHrs === 3 ? 3 : 1;
      const createdAt = Math.max(0, Number(l.createdAt) || Date.now());
      const expiresAt = Math.max(createdAt + 1000, Number(l.expiresAt) || (createdAt + durHrs * 3600000));
      const buyoutAt = l.buyoutAt ? Math.max(createdAt, Number(l.buyoutAt)) : null;
      const status = l.status === "sold" || l.status === "expired" ? l.status : "active";
      return {
        id: String(l.id || `lot-${createdAt}-${idx}`),
        artId,
        price,
        fee,
        payout: Math.max(1, price - fee),
        durationHrs: durHrs,
        createdAt,
        expiresAt,
        buyoutAt,
        status
      };
    }).filter(Boolean);
    return {
      lots,
      lastFreeRefresh: typeof mk.lastFreeRefresh === "string" ? mk.lastFreeRefresh : "",
      showcaseSlot: Math.max(0, Number(mk.showcaseSlot) || 0),
      showcaseSeed: Math.max(0, Number(mk.showcaseSeed) || 0),
      showcaseBought: Array.isArray(mk.showcaseBought)
        ? Array.from(new Set(mk.showcaseBought.map(Number).filter((x) => x >= 0 && x < 8)))
        : []
    };
  }

  function packCampPayload(st) {
    const invObj = st && st.artInv && typeof st.artInv === "object" ? st.artInv : {};
    const packedInv = Object.keys(invObj)
      .map((id) => [artIdNum(id), Math.max(0, Math.floor(Number(invObj[id]) || 0))])
      .filter((pair) => pair[0] > 0 && pair[1] >= 1)
      .sort((a, b) => a[0] - b[0]);
    const mk = normalizeMarketState(st && st.market);
    const packedLots = mk.lots.map((l) => [
      artIdNum(l.artId),
      l.price,
      l.durationHrs,
      Math.floor(l.createdAt / 1000),
      Math.floor(l.expiresAt / 1000),
      l.buyoutAt ? Math.floor(l.buyoutAt / 1000) : 0,
      l.status === "sold" ? 1 : (l.status === "expired" ? 2 : 0)
    ]);
    return JSON.stringify({
      v: 2,
      i: packedInv,
      campaign: st.campaign || { completed: [], perfect: [], claimedChests: [] },
      mk: {
        l: packedLots,
        s: [mk.showcaseSlot, mk.showcaseSeed, mk.lastFreeRefresh, mk.showcaseBought]
      }
    });
  }

  function unpackCampPayload(rawCamp) {
    if (!rawCamp || typeof rawCamp !== "object") return null;
    const out = {};
    if (Array.isArray(rawCamp.i)) {
      out.artInv = normalizeArtInv(rawCamp.i, null);
    } else if (rawCamp.artInv && typeof rawCamp.artInv === "object") {
      out.artInv = normalizeArtInv(rawCamp.artInv, null);
    } else if (Array.isArray(rawCamp.unlockedArt)) {
      out.unlockedArt = rawCamp.unlockedArt;
    }
    if (rawCamp.campaign) out.campaign = rawCamp.campaign;
    if (rawCamp.mk && typeof rawCamp.mk === "object") {
      const sArr = Array.isArray(rawCamp.mk.s) ? rawCamp.mk.s : [];
      const lots = Array.isArray(rawCamp.mk.l) ? rawCamp.mk.l.map((a, idx) => {
        if (!Array.isArray(a) || a.length < 7) return null;
        return {
          id: `lot-${a[3]}-${idx}`,
          artId: `art-${Number(a[0]) || 0}`,
          price: Number(a[1]) || 25,
          durationHrs: Number(a[2]) === 3 ? 3 : 1,
          createdAt: (Number(a[3]) || 0) * 1000,
          expiresAt: (Number(a[4]) || 0) * 1000,
          buyoutAt: Number(a[5]) > 0 ? Number(a[5]) * 1000 : null,
          status: a[6] === 1 ? "sold" : (a[6] === 2 ? "expired" : "active")
        };
      }).filter(Boolean) : [];
      out.market = normalizeMarketState({
        lots,
        showcaseSlot: Number(sArr[0]) || 0,
        showcaseSeed: Number(sArr[1]) || 0,
        lastFreeRefresh: String(sArr[2] || ""),
        showcaseBought: Array.isArray(sArr[3]) ? sArr[3] : []
      });
    } else if (rawCamp.market) {
      out.market = normalizeMarketState(rawCamp.market);
    }
    return out;
  }

  function hasMarketBadgeAlert() {
    const lots = (state.market && state.market.lots) || [];
    return lots.some((l) => l.status === "sold" || l.status === "expired");
  }

  function syncMarketLots(isBootCheck) {
    if (!state.market || !Array.isArray(state.market.lots)) return false;
    const now = Date.now();
    let changed = false;
    state.market.lots.forEach((l) => {
      if (l.status !== "active") return;
      if (l.buyoutAt && now >= l.buyoutAt) {
        l.status = "sold";
        changed = true;
      } else if (now >= l.expiresAt) {
        l.status = "expired";
        changed = true;
      }
    });
    if (changed) saveState(!!isBootCheck, !!isBootCheck);
    return changed;
  }

  function artThumbUrl(art) {
    const src = typeof art === "string" ? art : (art && art.img ? art.img : "");
    if (!src) return "";
    const m = /^(assets\/art\/)([^/]+)\.jpg$/i.exec(src);
    return m ? `${m[1]}thumbs/${m[2]}.webp` : src;
  }

  function preloadArtImage(url) {
    if (!url || _preloadedArt.has(url)) return;
    _preloadedArt.add(url);
    try {
      const im = new Image();
      im.decoding = "async";
      im.src = url;
    } catch (_) {}
  }

  function bindArtImageLoaders(root) {
    const scope = root || document;
    scope.querySelectorAll(".art-img-wrap img.art-fade-img").forEach((img) => {
      const wrap = img.closest(".art-img-wrap");
      const finish = () => {
        img.classList.add("is-loaded");
        if (wrap) wrap.classList.remove("is-loading");
      };
      if (img.complete && img.naturalWidth > 0) {
        finish();
        return;
      }
      img.addEventListener("load", finish, { once: true });
      img.addEventListener("error", () => {
        const fb = img.getAttribute("data-fallback-src");
        if (fb && img.getAttribute("src") !== fb) {
          img.removeAttribute("data-fallback-src");
          img.addEventListener("load", finish, { once: true });
          img.addEventListener("error", finish, { once: true });
          img.src = fb;
        } else {
          finish();
        }
      }, { once: true });
    });
  }
  let activeTimers = [];
  let activeIntervals = [];
  let activeRafs = [];
  let activeCleanups = [];
  let confettiRaf = null;
  let shouldScrollActive = true;
  let lastRenderedTab = "";
  let audioCtx = null;
  let questCountdownInterval = null;
  let bgMarketInterval = null;

  const MODULE_META = [
    { num: 1, title: "Старт", sub: "Базовые числа, первые графики и короткие фразы", chapters: [1, 2], color: "#E8A838" },
    { num: 2, title: "Уверенный", sub: "Точная речь, тарифы, выборки и матрицы", chapters: [3, 4], color: "#EB6A42" },
    { num: 3, title: "Аналитик", sub: "Скрытая цена, редкие вероятности и блиц на темп", chapters: [5, 6], color: "#4FA8E8" },
    { num: 4, title: "Профи", sub: "Двойные правила, переговоры и Арена", chapters: [7, 8], color: "#A678E8" }
  ];

  // --- Campaign Chapters Definition (8 Chapters + Color Profiles) ---
  const CHAPTER_META = [
    { num: 1, title: "Холодный старт", sub: "Базовые скидки, бытовые числа и импульс", artId: "art-1", color: "#E8A838" },
    { num: 2, title: "Фильтр шума", sub: "Шкалы графиков и уловки рекламы", artId: "art-2", color: "#E25B5B" },
    { num: 3, title: "Ясная речь", sub: "Сжатие текста и точный смысл слов", artId: "art-3", color: "#EB6A42" },
    { num: 4, title: "Против толпы", sub: "Стадные решения, анти-приманка и матрицы", artId: "art-4", color: "#4FA8E8" },
    { num: 5, title: "Экономика внимания", sub: "Тарифы-приманки, поиск сбоя и тезисы", artId: "art-5", color: "#F5B041" },
    { num: 6, title: "Цена шанса", sub: "Сложный рост, редкие события и блиц", artId: "art-6", color: "#7C96D6" },
    { num: 7, title: "Скрытые связи", sub: "Ошибка выжившего и Dual N-Back", artId: "art-7", color: "#36B37E" },
    { num: 8, title: "Мастер ясности", sub: "Комплексные кейсы и финальный блиц", artId: "art-8", color: "#A678E8" }
  ];

  // --- Vector SVG Icons ---
  function nodeIconSvg(kind) {
    const stroke = "currentColor";
    const icons = {
      lock: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round"><rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V7.5a4 4 0 018 0V11"/></svg>`,
      check: `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="${stroke}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5 9.5-9.5"/></svg>`,
      crown: `<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M3 18h18v2H3v-2zm0-2l2-9 4.5 4L12 5l2.5 6L19 7l2 9H3z"/></svg>`,
      star: `<svg viewBox="0 0 20 20" width="12" height="12" fill="currentColor"><path d="M10 1.5l2.4 5 5.6.8-4 3.9 1 5.5L10 14l-5 2.7 1-5.5-4-3.9 5.6-.8L10 1.5z"/></svg>`,
      scale: `<svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="${stroke}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16M7 20h10M5 8h14"/><path d="M5 8l-2.5 5a3 3 0 005 0L5 8zm14 0l-2.5 5a3 3 0 005 0L19 8z"/></svg>`,
      truth: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7l3 3 5-5"/><path d="M14 15l6 6m0-6l-6 6"/></svg>`,
      matrix: `<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="${stroke}" stroke-width="2.1"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" stroke-dasharray="2 2"/></svg>`,
      bolt: `<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M13 2L4.5 13.5h6L9.5 22l9-12h-6L13 2z"/></svg>`,
      chart: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round"><path d="M4 19h16"/><rect x="6" y="12" width="3" height="7" rx="1" fill="currentColor" stroke="none"/><rect x="11" y="8" width="3" height="11" rx="1" fill="currentColor" stroke="none"/><rect x="16" y="4" width="3" height="15" rx="1" fill="currentColor" stroke="none"/></svg>`,
      pairs: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="${stroke}" stroke-width="2.1" stroke-linecap="round"><rect x="3" y="5" width="7" height="5" rx="1.5"/><rect x="14" y="5" width="7" height="5" rx="1.5"/><rect x="3" y="14" width="7" height="5" rx="1.5"/><rect x="14" y="14" width="7" height="5" rx="1.5"/><path d="M10 7.5h4M10 16.5h4"/></svg>`,
      target: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="${stroke}" stroke-width="2.1"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg>`,
      trim: `<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h10M4 12h16M4 17h7"/><path d="M16 15l4 4m0-4l-4 4"/></svg>`,
      speech: `<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="${stroke}" stroke-width="2.1" stroke-linejoin="round"><path d="M4 6a2 2 0 012-2h12a2 2 0 012 2v9a2 2 0 01-2 2H9l-4 3v-3H6a2 2 0 01-2-2V6z"/></svg>`,
      chest: `<svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="${stroke}" stroke-width="2.1" stroke-linejoin="round"><rect x="3" y="9" width="18" height="11" rx="2.5"/><path d="M3 10c0-3.5 18-3.5 18 0"/><path d="M3 13h18"/><rect x="10" y="11" width="4" height="4" rx="1" fill="currentColor" stroke="none"/></svg>`,
      soundOn: `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h3.5L11 4v12l-4.5-4H3V8z" fill="currentColor"/><path d="M14.2 6.8a4.5 4.5 0 010 6.4M16.5 4.5a7.5 7.5 0 010 11"/></svg>`,
      soundOff: `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h3.5L11 4v12l-4.5-4H3V8z" fill="currentColor"/><path d="M14 7.5l4 5m0-5l-4 5"/></svg>`
    };
    return icons[kind] || icons.bolt;
  }

  // --- Date Helpers ---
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

  function ensureMonthlyQuests() {
    const ym = currentMonthKey();
    if (!state.monthlyQuests || state.monthlyQuests.ym !== ym) {
      state.monthlyQuests = { ym, count: 0 };
    }
    if (!Array.isArray(state.medals)) state.medals = [];
  }

  function syncQuestProgressToMonth() {
    ensureMonthlyQuests();
    const q = state.dailyQuests;
    if (!q) return false;
    const defs = getDailyQuestDefs(q.date);
    let newlyUnlockedMedal = false;
    const slotDone = [
      (q.sessionsToday || 0) >= DAILY_LESSON_GOAL,
      (Number(q[defs.q2.metric]) || 0) >= defs.q2.target,
      (Number(q[defs.q3.metric]) || 0) >= defs.q3.target
    ];
    const flags = ["q1Counted", "q2Counted", "q3Counted"];
    for (let i = 0; i < 3; i++) {
      if (slotDone[i] && !q[flags[i]]) {
        q[flags[i]] = true;
        state.monthlyQuests.count = Math.min(999, (state.monthlyQuests.count || 0) + 1);
      }
    }
    if (state.monthlyQuests.count >= MEDAL_TARGET && !state.medals.includes(state.monthlyQuests.ym)) {
      state.medals.push(state.monthlyQuests.ym);
      state.medals = Array.from(new Set(state.medals)).sort().slice(-24);
      state.unseenMedal = state.monthlyQuests.ym;
      newlyUnlockedMedal = true;
    }
    return newlyUnlockedMedal;
  }

  function syncLegacyDailyQuestAlias() {
    const q = state.dailyQuests || makeFreshDailyQuests(todayKey());
    state.dailyQuest = {
      date: q.date,
      lessonsToday: q.sessionsToday,
      chestClaimed: !!q.chestClaimed
    };
  }

  function ensureDailyQuest() {
    const today = todayKey();
    if (!state.dailyQuests || state.dailyQuests.date !== today) {
      const legacy = state.dailyQuest && state.dailyQuest.date === today ? state.dailyQuest : null;
      const fresh = makeFreshDailyQuests(today);
      if (legacy) {
        fresh.sessionsToday = Math.max(0, Number(legacy.lessonsToday) || 0);
        fresh.chestClaimed = !!legacy.chestClaimed;
      }
      state.dailyQuests = fresh;
    }
    ensureMonthlyQuests();
    syncLegacyDailyQuestAlias();
  }

  function pluralSparks(n) {
    const mod10 = n % 10, mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return "Искра";
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "Искры";
    return "Искр";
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
      const peak = gainPeak || 0.095;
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
      playTone(420, 30, "sine", 0.05, 0);
    } else if (kind === "ok") {
      const step = Math.min(Math.max(0, (combo || 1) - 1), 8);
      const root = 440 * Math.pow(1.05946, step);
      playTone(root, 72, "triangle", 0.085, 0);
      playTone(root * 1.26, 120, "sine", 0.1, 0.052);
    } else if (kind === "err") {
      playTone(195, 90, "triangle", 0.085, 0);
      playTone(145, 125, "triangle", 0.075, 0.068);
    } else if (kind === "win") {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => playTone(f, 110, "sine", 0.095, i * 0.068));
    } else if (kind === "chest") {
      [440, 554.37, 659.25, 880, 1108.73].forEach((f, i) => playTone(f, 130, "triangle", 0.105, i * 0.072));
    }
  }

  function speakLetter(letter, freq) {
    if (!state.soundEnabled) return;
    playTone(freq, 200, "triangle", 0.09, 0);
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
        if (type === "success" || type === "error" || type === "warning") tg.HapticFeedback.notificationOccurred(type);
        else tg.HapticFeedback.impactOccurred(type || "light");
      }
    } catch (_) {}
  }

  // --- Persistence & CloudStorage ---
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

  function mergeState(parsed) {
    const p = parsed || {};
    const xp = p.xp ? Object.assign({}, DEFAULT_STATE.xp, p.xp) : migrateOldSkillsToXp(p.skills);
    const camp = p.campaign && typeof p.campaign === "object" ? p.campaign : {};
    const dqNorm = normalizeDailyQuests(p.dailyQuests, p.dailyQuest);
    const validBlockIds = new Set(PROGRAM_BLOCKS.map((b) => b.id));
    const progs = Array.isArray(p.programs)
      ? p.programs.slice(0, 8).map((pr, idx) => ({
          id: String((pr && pr.id) || `prog-${idx}`),
          title: String((pr && pr.title) || "Моя программа").slice(0, 32),
          artId: String((pr && pr.artId) || "art-1"),
          hasCustomCover: !!(pr && pr.hasCustomCover),
          color: PROGRAM_COLORS.includes(pr && pr.color) ? pr.color : PROGRAM_COLORS[0],
          tempo: pr && pr.tempo === "dense" ? "dense" : "light",
          runs: Math.max(0, Number(pr && pr.runs) || 0),
          lastAcc: pr && pr.lastAcc !== undefined && pr.lastAcc !== null ? Math.max(0, Math.min(100, Number(pr.lastAcc))) : null,
          blocks: Array.isArray(pr && pr.blocks)
            ? pr.blocks.filter((b) => validBlockIds.has(b)).slice(0, 5)
            : ["calc", "matrix"]
        }))
      : [];

    return {
      updatedAt: Math.max(0, Number(p.updatedAt) || 0),
      onboarded: !!p.onboarded,
      activeModule: Math.max(1, Math.min(4, Number(p.activeModule) || 1)),
      unlockedModule: Math.max(1, Math.min(4, Number(p.unlockedModule) || 1)),
      skippedModules: Array.isArray(p.skippedModules) ? Array.from(new Set(p.skippedModules.map(Number).filter((x) => x >= 1 && x <= 4))) : [],
      goal: typeof p.goal === "string" ? p.goal.slice(0, 32) : "",
      goalDismissed: !!p.goalDismissed,
      programs: progs,
      soundEnabled: p.soundEnabled !== undefined ? !!p.soundEnabled : true,
      nbackLevel: Math.max(1, Math.min(4, Number(p.nbackLevel) || 2)),
      streak: Math.max(0, Number(p.streak) || 0),
      lastDailyDate: String(p.lastDailyDate || ""),
      sparks: p.sparks !== undefined ? Math.max(0, Number(p.sparks) || 0) : DEFAULT_STATE.sparks,
      freezes: Math.max(0, Math.min(2, Number(p.freezes) || 0)),
      extraProgSlots: Math.max(0, Math.min(3, Number(p.extraProgSlots) || 0)),
      artInv: normalizeArtInv(p.artInv, p.unlockedArt),
      equippedBanner: (() => {
        const inv = normalizeArtInv(p.artInv, p.unlockedArt);
        if (typeof p.equippedBanner === "string" && p.equippedBanner && getArtQtyFrom(inv, p.equippedBanner) >= 1) {
          return p.equippedBanner;
        }
        return null;
      })(),
      avatarFrame: AVATAR_FRAMES.some((f) => f.id === p.avatarFrame) ? p.avatarFrame : "frame-1",
      market: normalizeMarketState(p.market),
      dailyQuest: {
        date: dqNorm.date,
        lessonsToday: dqNorm.sessionsToday,
        chestClaimed: !!dqNorm.chestClaimed
      },
      dailyQuests: dqNorm,
      monthlyQuests: (p.monthlyQuests && typeof p.monthlyQuests === "object" && p.monthlyQuests.ym)
        ? { ym: String(p.monthlyQuests.ym), count: Math.max(0, Number(p.monthlyQuests.count) || 0) }
        : { ym: currentMonthKey(), count: 0 },
      medals: Array.isArray(p.medals) ? Array.from(new Set(p.medals.map(String))).sort().slice(-24) : [],
      unseenMedal: typeof p.unseenMedal === "string" ? p.unseenMedal : "",
      mistakeBank: Array.isArray(p.mistakeBank) ? Array.from(new Set(p.mistakeBank.map(String))).slice(-15) : [],
      streakContract: normalizeContract(p.streakContract),
      weekActivity: normalizeDateArray(p.weekActivity, 14),
      frozenDates: normalizeDateArray(p.frozenDates, 7),
      campaign: {
        completed: Array.isArray(camp.completed) ? Array.from(new Set(camp.completed)) : [],
        perfect: Array.isArray(camp.perfect) ? Array.from(new Set(camp.perfect)) : [],
        claimedChests: Array.isArray(camp.claimedChests) ? Array.from(new Set(camp.claimedChests)) : []
      },
      checkin: Object.assign({}, DEFAULT_STATE.checkin, p.checkin || {}),
      xp,
      pvtHistory: Array.isArray(p.pvtHistory) ? p.pvtHistory : [],
      matrixAttempts: Number(p.matrixAttempts) || 0,
      records: {
        corsiDirect: Math.max(0, Number(p.records && p.records.corsiDirect) || 0),
        corsiReverse: Math.max(0, Number(p.records && p.records.corsiReverse) || 0),
        stroopScore: Math.max(0, Number(p.records && p.records.stroopScore) || 0),
        schulte4Ms: Math.max(0, Number(p.records && p.records.schulte4Ms) || 0),
        schulte5Ms: Math.max(0, Number(p.records && p.records.schulte5Ms) || 0),
        gorbovMs: Math.max(0, Number(p.records && p.records.gorbovMs) || 0),
        survivalWave: Math.max(0, Number(p.records && p.records.survivalWave) || 0)
      }
    };
  }

  function stripForMainStorage(st) {
    const mainCopy = JSON.parse(JSON.stringify(st));
    delete mainCopy.unlockedArt;
    delete mainCopy.artInv;
    delete mainCopy.market;
    delete mainCopy.campaign;
    delete mainCopy.programs;
    delete mainCopy.pvtHistory;
    delete mainCopy.mistakeBank;
    delete mainCopy.dailyQuests;
    delete mainCopy.dailyQuest;
    delete mainCopy.streakContract;
    delete mainCopy.weekActivity;
    delete mainCopy.frozenDates;
    delete mainCopy.monthlyQuests;
    delete mainCopy.medals;
    delete mainCopy.unseenMedal;
    return mainCopy;
  }

  function loadLocalState() {
    try {
      const rawMainStr = localStorage.getItem(STORAGE_KEY);
      if (rawMainStr) {
        const parsed = JSON.parse(rawMainStr);
        let needMigrate = false;

        // Read split CAMP_KEY if present
        const rawCampStr = localStorage.getItem(CAMP_KEY);
        if (rawCampStr) {
          try {
            const rawCamp = JSON.parse(rawCampStr);
            const campData = unpackCampPayload(rawCamp);
            if (campData) {
              if (campData.artInv) parsed.artInv = campData.artInv;
              if (Array.isArray(campData.unlockedArt)) {
                parsed.unlockedArt = campData.unlockedArt;
                needMigrate = true;
              }
              if (campData.campaign) parsed.campaign = campData.campaign;
              if (campData.market) parsed.market = campData.market;
            }
            if (rawCamp && rawCamp.v !== 2) needMigrate = true;
          } catch (_) {}
        } else if (Array.isArray(parsed.unlockedArt) || parsed.artInv || parsed.campaign) {
          needMigrate = true;
        }

        // Read split LAB_KEY if present; otherwise migrate from legacy STORAGE_KEY
        const hadLegacyMainLab =
          Array.isArray(parsed.programs) ||
          Array.isArray(parsed.pvtHistory) ||
          Array.isArray(parsed.mistakeBank) ||
          !!parsed.dailyQuest ||
          !!parsed.dailyQuests ||
          !!parsed.streakContract;
        if (hadLegacyMainLab) needMigrate = true;

        const rawLabStr = localStorage.getItem(LAB_KEY);
        if (rawLabStr) {
          try {
            const labData = unpackLabPayload(JSON.parse(rawLabStr));
            if (labData) {
              if (labData.programs !== undefined) parsed.programs = labData.programs;
              if (labData.pvtHistory !== undefined) parsed.pvtHistory = labData.pvtHistory;
              if (labData.mistakeBank !== undefined) parsed.mistakeBank = labData.mistakeBank;
              if (labData.dailyQuests) parsed.dailyQuests = labData.dailyQuests;
              if (labData.streakContract !== undefined) parsed.streakContract = labData.streakContract;
              if (labData.weekActivity !== undefined) parsed.weekActivity = labData.weekActivity;
              if (labData.frozenDates !== undefined) parsed.frozenDates = labData.frozenDates;
              if (labData.monthlyQuests !== undefined) parsed.monthlyQuests = labData.monthlyQuests;
              if (labData.medals !== undefined) parsed.medals = labData.medals;
              if (labData.unseenMedal !== undefined) parsed.unseenMedal = labData.unseenMedal;
            }
          } catch (_) {}
        }

        const merged = mergeState(parsed);
        const rawBanner = parsed && typeof parsed.equippedBanner === "string" && parsed.equippedBanner ? parsed.equippedBanner : null;
        if (needMigrate || merged.equippedBanner !== rawBanner) {
          const mainCopy = stripForMainStorage(merged);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(mainCopy));
          localStorage.setItem(CAMP_KEY, packCampPayload(merged));
          localStorage.setItem(LAB_KEY, buildFittedLabPayload(merged));
        }
        return merged;
      }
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
      if (hasCloudStorage()) tg.CloudStorage.setItem(SEEN_KEY, JSON.stringify(trimmed));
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

  function saveState(skipCloud, preserveTimestamp) {
    try {
      if (!preserveTimestamp) {
        state.updatedAt = Date.now();
        localDirtyAfterBoot = true;
      }
      syncLegacyDailyQuestAlias();
      const mainCopy = stripForMainStorage(state);
      const mainStr = JSON.stringify(mainCopy);
      const campStr = packCampPayload(state);
      const labStr = buildFittedLabPayload(state);

      localStorage.setItem(STORAGE_KEY, mainStr);
      localStorage.setItem(CAMP_KEY, campStr);
      localStorage.setItem(LAB_KEY, labStr);

      if (!skipCloud && hasCloudStorage()) {
        tg.CloudStorage.setItem(STORAGE_KEY, mainStr);
        const camp = state.campaign || { completed: [], perfect: [], claimedChests: [] };
        const hasCampData =
          getOwnedArtCount() > 0 ||
          (state.market && state.market.lots && state.market.lots.length > 0) ||
          (state.market && state.market.showcaseSlot > 0) ||
          camp.completed.length || camp.perfect.length || camp.claimedChests.length;
        if (hasCampData) {
          tg.CloudStorage.setItem(CAMP_KEY, campStr);
        } else if (tg.CloudStorage.removeItem) {
          tg.CloudStorage.removeItem(CAMP_KEY);
        }
        const hasLabData =
          (state.programs && state.programs.length) ||
          (state.pvtHistory && state.pvtHistory.length) ||
          (state.mistakeBank && state.mistakeBank.length) ||
          (state.weekActivity && state.weekActivity.length) ||
          (state.frozenDates && state.frozenDates.length) ||
          !!state.streakContract ||
          (state.monthlyQuests && state.monthlyQuests.count > 0) ||
          (state.medals && state.medals.length > 0) ||
          !!state.unseenMedal ||
          (state.dailyQuests && (state.dailyQuests.sessionsToday > 0 || state.dailyQuests.xpToday > 0 || state.dailyQuests.chestClaimed || state.dailyQuests.q1Counted || state.dailyQuests.q2Counted || state.dailyQuests.q3Counted));
        if (hasLabData) {
          tg.CloudStorage.setItem(LAB_KEY, labStr);
        } else if (tg.CloudStorage.removeItem) {
          tg.CloudStorage.removeItem(LAB_KEY);
        }
      }
    } catch (_) {}
  }

  function syncCloud() {
    if (!hasCloudStorage() || localDirtyAfterBoot) return;
    try {
      tg.CloudStorage.getItem(STORAGE_KEY, (err, val) => {
        if (err || !val || localDirtyAfterBoot) return;
        tg.CloudStorage.getItem(CAMP_KEY, (campErr, campVal) => {
          if (localDirtyAfterBoot) return;
          tg.CloudStorage.getItem(LAB_KEY, (labErr, labVal) => {
            if (localDirtyAfterBoot) return;
            try {
              const rawMain = JSON.parse(val);
              if (!campErr && campVal) {
                const campData = unpackCampPayload(JSON.parse(campVal));
                if (campData) {
                  if (campData.artInv) rawMain.artInv = campData.artInv;
                  if (Array.isArray(campData.unlockedArt)) rawMain.unlockedArt = campData.unlockedArt;
                  if (campData.campaign) rawMain.campaign = campData.campaign;
                  if (campData.market) rawMain.market = campData.market;
                }
              }
              if (!labErr && labVal) {
                const labData = unpackLabPayload(JSON.parse(labVal));
                if (labData) {
                  if (labData.programs !== undefined) rawMain.programs = labData.programs;
                  if (labData.pvtHistory !== undefined) rawMain.pvtHistory = labData.pvtHistory;
                  if (labData.mistakeBank !== undefined) rawMain.mistakeBank = labData.mistakeBank;
                  if (labData.dailyQuests) rawMain.dailyQuests = labData.dailyQuests;
                  if (labData.streakContract !== undefined) rawMain.streakContract = labData.streakContract;
                  if (labData.weekActivity !== undefined) rawMain.weekActivity = labData.weekActivity;
                  if (labData.frozenDates !== undefined) rawMain.frozenDates = labData.frozenDates;
                  if (labData.monthlyQuests !== undefined) rawMain.monthlyQuests = labData.monthlyQuests;
                  if (labData.medals !== undefined) rawMain.medals = labData.medals;
                  if (labData.unseenMedal !== undefined) rawMain.unseenMedal = labData.unseenMedal;
                }
              }
              const cloud = mergeState(rawMain);
              const localTs = Number(state.updatedAt) || 0;
              const cloudTs = Number(cloud.updatedAt) || 0;
              const cloudBetter =
                cloud.pvtHistory.length > state.pvtHistory.length ||
                totalXp(cloud) > totalXp(state) ||
                cloud.campaign.completed.length > state.campaign.completed.length ||
                cloud.streak > state.streak ||
                getOwnedArtCountFrom(cloud.artInv) > getOwnedArtCount() ||
                getTotalArtCopiesFrom(cloud.artInv) > getTotalArtCopiesFrom(state.artInv) ||
                (cloud.programs && cloud.programs.length > (state.programs ? state.programs.length : 0)) ||
                (!state.onboarded && cloud.onboarded);
              const shouldAdopt = (cloudTs > 0 && localTs > 0) ? (cloudTs > localTs) : cloudBetter;
              if (shouldAdopt) {
                state = cloud;
                const streakChanged = syncStreakOnLoad(false);
                const marketChanged = syncMarketLots(false);
                if (!streakChanged && !marketChanged) saveState(true, true);
                render();
              }
            } catch (_) {}
          });
        });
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

  // --- Economy: XP, Levels, Daily Goal & Streak ---
  function getLevelInfo(xpVal) {
    let rem = Math.max(0, Math.floor(Number(xpVal) || 0));
    let level = 1;
    let need = 50;
    while (rem >= need && level < 50) {
      rem -= need;
      level += 1;
      need = 50 * level;
    }
    return { level, cur: rem, need, pct: Math.min(100, Math.round((rem / need) * 100)) };
  }

  function getOverallLevelInfo() {
    let rem = totalXp(state);
    let level = 1;
    let need = 100;
    while (rem >= need && level < 99) {
      rem -= need;
      level += 1;
      need = 100 * level;
    }
    return { level, cur: rem, need, totalXpVal: totalXp(state), pct: Math.min(100, Math.round((rem / need) * 100)) };
  }

  function getApiBase() {
    try {
      const apiParam = new URLSearchParams(window.location.search).get("api");
      if (!apiParam) return "";
      const parsed = new URL(apiParam, window.location.origin);
      const isHttps = parsed.protocol === "https:";
      const isLocalHttp = parsed.protocol === "http:" && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
      if (!isHttps && !isLocalHttp) return "";
      return `${parsed.origin}${parsed.pathname}`.replace(/\/$/, "");
    } catch (_) {
      return "";
    }
  }

  function safeCssUrl(src) {
    const s = String(src || "").trim();
    if (!s || /['"()\r\n\\]/.test(s)) return "";
    if (/^(assets\/|\.\/assets\/|data:image\/(?:jpeg|jpg|png|webp|gif);base64,|https:\/\/)/i.test(s)) {
      return s;
    }
    return "";
  }

  function getTelegramUserProfile() {
    const u = tg && tg.initDataUnsafe && tg.initDataUnsafe.user ? tg.initDataUnsafe.user : null;
    const rawFull = u ? [u.first_name, u.last_name].filter(Boolean).join(" ").trim() : "";
    const hasReadableName = /[A-Za-zА-Яа-яЁё0-9]/.test(rawFull);
    const cleanUsername = u && u.username ? String(u.username).replace(/^@/, "").trim() : "";
    const handle = cleanUsername ? `@${cleanUsername}` : "";
    const name = hasReadableName ? rawFull : (handle || "Игрок Cortex");
    const photoUrl = u && u.photo_url ? String(u.photo_url) : "";
    const initial = name.replace(/[^A-Za-zА-Яа-яЁё0-9]/g, "").slice(0, 1).toUpperCase() || "C";
    return { id: u && u.id ? u.id : null, name, handle, photoUrl, initial };
  }

  function syncStreakOnLoad(isBootCheck) {
    if (!state.streak || !state.lastDailyDate) return false;
    const diff = daysBetween(state.lastDailyDate, todayKey());
    if (diff <= 1) return false;
    if (diff === 2 && state.freezes > 0) {
      const yKey = yesterdayKey();
      state.freezes -= 1;
      state.lastDailyDate = yKey;
      state.frozenDates = normalizeDateArray((state.frozenDates || []).concat([yKey]), 7);
      saveState(!!isBootCheck, !!isBootCheck);
      return "froze";
    }
    state.streak = 0;
    state.lastDailyDate = "";
    if (state.streakContract && state.streakContract.status === "active") {
      state.streakContract.status = "failed";
    }
    saveState(!!isBootCheck, !!isBootCheck);
    return "reset";
  }

  function markDailyActivity() {
    const today = todayKey();
    const prevStreak = state.streak;
    if (!state.lastDailyDate) {
      state.streak = 1;
    } else if (state.lastDailyDate === today) {
      state.streak = Math.max(1, state.streak);
    } else {
      const diff = daysBetween(state.lastDailyDate, today);
      if (diff === 1) {
        state.streak += 1;
      } else if (diff === 2 && state.freezes > 0) {
        const yKey = yesterdayKey();
        state.freezes -= 1;
        state.streak += 1;
        state.frozenDates = normalizeDateArray((state.frozenDates || []).concat([yKey]), 7);
        showToast("Заморозка спасла серию дней!");
      } else {
        state.streak = 1;
        if (state.streakContract && state.streakContract.status === "active") {
          state.streakContract.status = "failed";
        }
      }
    }
    state.lastDailyDate = today;
    state.weekActivity = normalizeDateArray((state.weekActivity || []).concat([today]), 14);
    return prevStreak;
  }

  function getQuestStatus(slot) {
    ensureDailyQuest();
    const q = state.dailyQuests;
    const defs = getDailyQuestDefs(q.date);
    if (slot === 1) {
      const cur = Math.min(DAILY_LESSON_GOAL, q.sessionsToday || 0);
      return { slot: 1, title: "Пройди 1 урок или тренировку", cur, target: DAILY_LESSON_GOAL, done: cur >= DAILY_LESSON_GOAL };
    }
    const def = slot === 2 ? defs.q2 : defs.q3;
    const rawVal = Number(q[def.metric]) || 0;
    const cur = Math.min(def.target, rawVal);
    return { slot, id: def.id, title: def.title, cur, target: def.target, done: rawVal >= def.target };
  }

  function getDailyQuestsSummary() {
    ensureDailyQuest();
    const items = [getQuestStatus(1), getQuestStatus(2), getQuestStatus(3)];
    const doneCount = items.filter((x) => x.done).length;
    const chestClaimed = !!state.dailyQuests.chestClaimed;
    const chestReady = doneCount === 3 && !chestClaimed;
    return { items, doneCount, chestClaimed, chestReady };
  }

  function hasQuestsBadgeAlert() {
    ensureDailyQuest();
    const sum = getDailyQuestsSummary();
    if (sum.chestReady) return true;
    if (state.streakContract && state.streakContract.status === "completed") return true;
    if (state.unseenMedal) return true;
    return false;
  }

  function markDailyExerciseDone(meta) {
    ensureDailyQuest();
    const m = meta || {};
    const q = state.dailyQuests;
    const prevSummary = getDailyQuestsSummary();
    const wasDone = q.sessionsToday >= DAILY_LESSON_GOAL;
    const today = todayKey();

    q.sessionsToday = (q.sessionsToday || 0) + 1;
    q.xpToday = (q.xpToday || 0) + Math.max(0, Math.round(Number(m.xp) || 0));
    q.correctToday = (q.correctToday || 0) + Math.max(0, Math.round(Number(m.correct) || 0));
    if (m.perfect) q.perfectToday = (q.perfectToday || 0) + 1;
    if (m.isPolygon) q.polygonToday = (q.polygonToday || 0) + 1;
    if (m.isMetricTrainer) q.metricTrainerToday = (q.metricTrainerToday || 0) + 1;

    syncLegacyDailyQuestAlias();
    state.weekActivity = normalizeDateArray((state.weekActivity || []).concat([today]), 14);

    let extended = false;
    let prevStreak = state.streak;
    if (!wasDone) {
      prevStreak = markDailyActivity();
      extended = true;
    }

    let contractCompleted = null;
    if (state.streakContract && state.streakContract.status === "active" && state.streakContract.lastCountedDate !== today) {
      state.streakContract.progressDays = Math.min(state.streakContract.targetDays, (state.streakContract.progressDays || 0) + 1);
      state.streakContract.lastCountedDate = today;
      if (state.streakContract.progressDays >= state.streakContract.targetDays) {
        state.streakContract.status = "completed";
        contractCompleted = { reward: state.streakContract.reward, targetDays: state.streakContract.targetDays };
      }
    }

    const medalUnlocked = syncQuestProgressToMonth();
    const nextSummary = getDailyQuestsSummary();
    const justUnlockedChest = !prevSummary.chestReady && nextSummary.chestReady;

    saveState();
    return {
      extended,
      prevStreak,
      newStreak: state.streak,
      questsDone: nextSummary.doneCount,
      prevQuestsDone: prevSummary.doneCount,
      justUnlockedChest,
      chestClaimed: nextSummary.chestClaimed,
      medalUnlocked,
      contractCompleted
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
    const gain = Math.max(0, Math.floor(amount || 0));
    state.xp[key] = (state.xp[key] || 0) + gain;
    saveState();
    return gain;
  }

  function completeCampaignLesson(lessonId, isPerfect) {
    const isFirstComplete = !state.campaign.completed.includes(lessonId);
    if (isFirstComplete) state.campaign.completed.push(lessonId);
    let perfectBonus = 0;
    if (isPerfect && !state.campaign.perfect.includes(lessonId)) {
      state.campaign.perfect.push(lessonId);
      perfectBonus = 5;
      state.sparks = (state.sparks || 0) + perfectBonus;
    }
    saveState();
    syncUnlockedModule();
    trackEvent("lesson_done", { lessonId, perfect: isPerfect });
    return { isFirstComplete, perfectBonus };
  }

  function syncUnlockedModule() {
    let highest = state.unlockedModule || 1;
    const completed = state.campaign.completed || [];
    for (const mod of MODULE_META) {
      const doneMod = mod.chapters.every((ch) => [1, 2, 3, 4].every((i) => completed.includes(`${ch}-${i}`)));
      if (doneMod && mod.num < 4) highest = Math.max(highest, mod.num + 1);
      const touched = mod.chapters.some((ch) => [1, 2, 3, 4].some((i) => completed.includes(`${ch}-${i}`)));
      if (touched) highest = Math.max(highest, mod.num);
    }
    if (highest !== state.unlockedModule) {
      state.unlockedModule = highest;
      saveState();
    }
  }

  // --- Analytics, Custom Covers & Playlist Helpers ---
  function getMaxPrograms() {
    return 5 + (state.extraProgSlots || 0);
  }

  function getArtUnlockCost(idx) {
    return idx < 8 ? 45 : 65;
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

  function trackEvent(eventName, payload) {
    try {
      const apiBase = getApiBase();
      if (!apiBase || !tg || !tg.initData) return;
      fetch(`${apiBase}/api/event`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          initData: tg.initData,
          event: eventName,
          payload: payload || {}
        })
      }).catch(() => {});
    } catch (_) {}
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

  function pickRandomGalleryArt() {
    const gallery = DATA.artGallery || [];
    if (!gallery.length) return { id: "art-1", img: "" };
    const unlocked = gallery.filter((a) => hasArt(a.id));
    const pool = unlocked.length ? unlocked : [gallery[0]];
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function medianOfSorted(vals) {
    if (!vals.length) return 0;
    const mid = Math.floor(vals.length / 2);
    return vals.length % 2 === 1 ? vals[mid] : Math.round((vals[mid - 1] + vals[mid]) / 2);
  }

  function getProgramCoverSrc(prog, draftCustomImg) {
    if (draftCustomImg) return draftCustomImg;
    if (prog && prog.hasCustomCover) {
      const covers = loadCustomCovers();
      if (covers[prog.id]) return covers[prog.id];
    }
    const gallery = DATA.artGallery || [];
    const found = gallery.find((a) => a.id === (prog && prog.artId)) || gallery[0];
    return found ? found.img : "";
  }

  function ensureStarterProgram(goalKey) {
    if (!Array.isArray(state.programs)) state.programs = [];
    if (state.programs.length > 0) return;
    const preset = GOAL_OPTIONS.find((g) => g.key === goalKey) || GOAL_OPTIONS[0];
    const randArt = pickRandomGalleryArt();
    state.programs.push({
      id: "prog-" + Date.now().toString(36),
      title: preset.starterTitle,
      artId: randArt.id,
      hasCustomCover: false,
      color: preset.starterColor,
      tempo: "light",
      blocks: preset.starterBlocks.slice()
    });
  }

  function compressUploadedPhoto(file, callback) {
    if (!file) return;
    if (!file.type || !file.type.startsWith("image/")) {
      showToast("Выбери файл изображения (JPG, PNG, WebP)");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      showToast("Фото слишком большое (максимум 10 МБ)");
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => showToast("Не удалось прочитать фото");
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const w = 360;
        const h = 200;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        const scale = Math.max(w / img.width, h / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
        callback(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.onerror = () => showToast("Не удалось прочитать фото");
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  // --- Timers, Particles & Micro-Physics ---
  function regTimeout(fn, ms) {
    let id = 0;
    id = setTimeout(() => {
      const idx = activeTimers.indexOf(id);
      if (idx >= 0) activeTimers.splice(idx, 1);
      fn();
    }, ms);
    activeTimers.push(id);
    return id;
  }

  function cancelRegTimeout(id) {
    if (!id) return;
    clearTimeout(id);
    const idx = activeTimers.indexOf(id);
    if (idx >= 0) activeTimers.splice(idx, 1);
  }

  function regInterval(fn, ms) {
    const id = setInterval(fn, ms);
    activeIntervals.push(id);
    return id;
  }

  function cancelRegInterval(id) {
    if (!id) return;
    clearInterval(id);
    const idx = activeIntervals.indexOf(id);
    if (idx >= 0) activeIntervals.splice(idx, 1);
  }

  function clearActiveTimers() {
    activeTimers.forEach((id) => clearTimeout(id));
    activeTimers = [];
    activeIntervals.forEach((id) => clearInterval(id));
    activeIntervals = [];
    activeRafs.forEach((id) => cancelAnimationFrame(id));
    activeRafs = [];
    const cleanups = activeCleanups;
    activeCleanups = [];
    cleanups.forEach((fn) => {
      try { fn(); } catch (_) {}
    });
    stopConfetti();
  }

  function triggerShake(el) {
    if (!el) return;
    el.classList.remove("shake-err");
    void el.offsetWidth;
    el.classList.add("shake-err");
  }

  function triggerPop(el) {
    if (!el) return;
    el.classList.remove("pop-ok");
    void el.offsetWidth;
    el.classList.add("pop-ok");
  }

  function animateNumber(el, target, prefix, suffix) {
    if (!el || !el.isConnected) return;
    if (reducedMotion()) {
      el.textContent = `${prefix}${target}${suffix}`;
      return;
    }
    const start = performance.now();
    const dur = 440;
    let rafId = 0;
    function tick(now) {
      const idx = activeRafs.indexOf(rafId);
      if (idx >= 0) activeRafs.splice(idx, 1);
      if (!el.isConnected) return;
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = `${prefix}${Math.round(target * eased)}${suffix}`;
      if (p < 1) {
        rafId = requestAnimationFrame(tick);
        activeRafs.push(rafId);
      }
    }
    rafId = requestAnimationFrame(tick);
    activeRafs.push(rafId);
  }

  function stopConfetti() {
    if (confettiRaf) {
      cancelAnimationFrame(confettiRaf);
      confettiRaf = null;
    }
    const cvs = document.getElementById("confettiCanvas");
    if (cvs) {
      cvs.classList.add("hidden");
      const ctx = cvs.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, cvs.width, cvs.height);
    }
  }

  function launchConfetti() {
    if (reducedMotion()) return;
    const cvs = document.getElementById("confettiCanvas");
    if (!cvs) return;
    stopConfetti();
    cvs.width = window.innerWidth;
    cvs.height = window.innerHeight;
    cvs.classList.remove("hidden");
    const ctx = cvs.getContext("2d");
    const colors = ["#EB6A42", "#F5B041", "#36B37E", "#4FA8E8", "#F4F2ED"];
    const cx = cvs.width / 2;
    const cy = cvs.height * 0.34;
    const particles = Array.from({ length: 40 }).map(() => {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.6 + Math.random() * 5.8;
      return {
        x: cx + (Math.random() - 0.5) * 44,
        y: cy + (Math.random() - 0.5) * 24,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 2.9,
        size: 4.5 + Math.random() * 4.5,
        color: colors[Math.floor(Math.random() * colors.length)],
        rot: Math.random() * 6.28
      };
    });
    const started = performance.now();
    function frame(now) {
      const elapsed = now - started;
      if (elapsed > 1200) {
        stopConfetti();
        return;
      }
      ctx.clearRect(0, 0, cvs.width, cvs.height);
      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.19;
        p.rot += 0.14;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - elapsed / 1200);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        ctx.restore();
      });
      confettiRaf = requestAnimationFrame(frame);
    }
    confettiRaf = requestAnimationFrame(frame);
  }

  function showToast(text) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = text;
    el.classList.remove("hidden");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.add("hidden"), 2500);
  }

  // --- Animated Streak Flame Micro-Scene + Mon-Sun Strip ---
  function renderWeeklyStreakStrip() {
    const labels = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
    const now = new Date();
    const todayIso = todayKey();
    const tomorrowIso = dateKeyOffset(1);
    const dow = (now.getDay() + 6) % 7; // Mon=0..Sun=6
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow);
    const doneSet = new Set(state.weekActivity || []);
    if (state.lastDailyDate) doneSet.add(state.lastDailyDate);
    const frozenSet = new Set(state.frozenDates || []);

    const cells = labels.map((lbl, i) => {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const isToday = key === todayIso;
      const isTomorrow = key === tomorrowIso;
      const isFrozen = frozenSet.has(key);
      const isDone = doneSet.has(key) || isToday;
      let cls = "week-dot";
      let inner = "";
      if (isToday) {
        cls += " today";
        inner = `<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-6.5"/></svg>`;
      } else if (isFrozen) {
        cls += " frozen";
        inner = `❄`;
      } else if (isDone) {
        cls += " done";
        inner = `<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-6.5"/></svg>`;
      } else if (isTomorrow) {
        cls += " tomorrow";
      }
      return `
        <div class="week-day-cell ${isToday ? "is-today" : ""}">
          <span class="${cls}">${inner}</span>
          <span class="week-day-lbl">${lbl}</span>
        </div>
      `;
    }).join("");

    return `<div class="week-strip" aria-label="Активность за неделю">${cells}</div>`;
  }

  function renderNewlyDoneQuestsHtml(streakRes) {
    if (!streakRes) return "";
    const parts = [];
    if (streakRes.justUnlockedChest) {
      parts.push(`
        <div class="finale-chest-banner">
          <div class="finale-quest-meta">
            <span class="finale-quest-kicker" style="color:var(--gold);">КВЕСТЫ ДНЯ · 3 / 3</span>
            <span class="finale-quest-title">Сундук дня готов к открытию!</span>
          </div>
          <button type="button" class="quest-claim-btn" data-open-daily-chest="1">Открыть →</button>
        </div>
      `);
    } else if (typeof streakRes.questsDone === "number" && streakRes.questsDone > (streakRes.prevQuestsDone || 0) && streakRes.questsDone < 3) {
      parts.push(`<div class="finale-quest-pill">Квесты дня: <strong>${streakRes.questsDone} / 3</strong></div>`);
    }
    if (streakRes.medalUnlocked) {
      parts.push(`<div class="finale-quest-pill gold">Новая медаль месяца получена!</div>`);
    }
    if (streakRes.contractCompleted) {
      parts.push(`<div class="finale-quest-pill gold">Пари выполнено · забери +${streakRes.contractCompleted.reward} ✦ в «Заданиях»</div>`);
    }
    return parts.length ? `<div class="finale-quests-box">${parts.join("")}</div>` : "";
  }

  function bindFinaleQuestButtons(pane) {
    if (!pane) return;
    pane.querySelectorAll("[data-open-daily-chest]").forEach((btn) => {
      btn.onclick = () => {
        sfx("tap");
        haptic("medium");
        launchChestModal("daily", null);
      };
    });
  }

  function renderStreakFlameScene(streakRes) {
    if (!streakRes || !streakRes.extended) return "";
    const prev = streakRes.prevStreak;
    const next = streakRes.newStreak;
    return `
      <div class="streak-hero-scene">
        <div class="streak-hero-top">
          <svg viewBox="0 0 44 50" width="42" height="48" aria-hidden="true">
            <g class="flame-outer">
              <path d="M22 3C26 12 37 17 37 29a15 15 0 01-30 0c0-8 4.5-14 9-18-.4 4.2 1.8 6.5 3.6 7.5C20 12 21 7 22 3z" fill="#EB6A42"/>
            </g>
            <g class="flame-inner">
              <path d="M22 17c2.4 5 7.5 8 7.5 14a7.5 7.5 0 01-15 0c0-4 2.5-7 4.5-9-.2 2.2 1 3.4 2 4 .2-3.2.6-6 1-9z" fill="#F5B041"/>
            </g>
          </svg>
          <div style="flex:1;">
            <div style="font-family:var(--mono);font-size:10px;color:var(--accent);font-weight:800;letter-spacing:0.06em;">СЕРИЯ ПРОДЛЕНА</div>
            <div style="font-size:15px;font-weight:800;display:flex;align-items:baseline;gap:6px;margin-top:2px;">
              <span class="streak-drum-wrap">
                <span class="streak-drum">
                  <span>${prev}</span>
                  <span>${next}</span>
                </span>
              </span>
              <span>дн. подряд</span>
            </div>
          </div>
        </div>
        ${renderWeeklyStreakStrip()}
      </div>
    `;
  }

  // --- Shared SVG Fact Chart & Explanatory Visual Diagrams ---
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
      const fill = i === vals.length - 1 ? "url(#barHotGrad)" : "#3E434F";
      return `
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="3.5" fill="${fill}" />
        <text x="${(x + bw / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" fill="#F4F2ED" font-size="9.5" font-family="monospace">${v}</text>
        <text x="${(x + bw / 2).toFixed(1)}" y="${h - 6}" text-anchor="middle" fill="#A0A3AD" font-size="9">${chart.labels[i]}</text>
      `;
    }).join("");

    return `
      <div class="vis-box" style="padding:9px 9px 5px;">
        <div style="font-family:var(--mono);font-size:10px;color:var(--text-2);margin-bottom:4px;">${escapeHtml(chart.title)} (старт оси: ${min})</div>
        <svg viewBox="0 0 ${w} ${h}" width="100%" height="110" style="display:block;">
          <defs>
            <linearGradient id="barHotGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#F58E54"/>
              <stop offset="100%" stop-color="#EB6A42"/>
            </linearGradient>
          </defs>
          <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${h - padB}" stroke="#2B2E36" stroke-width="1"/>
          <line x1="${padL}" y1="${h - padB}" x2="${w - padR}" y2="${h - padB}" stroke="#2B2E36" stroke-width="1"/>
          <text x="${padL - 4}" y="${h - padB}" text-anchor="end" fill="#A0A3AD" font-size="9" font-family="monospace">${min}</text>
          ${bars}
        </svg>
      </div>
    `;
  }

  function renderVisual(vis) {
    if (!vis) return "";

    if (vis.type === "flow") {
      return `
        <div class="vis-box">
          <div class="vis-flow">
            ${vis.steps.map((s, i) => `
              ${i > 0 ? `<span class="vis-arrow">→</span>` : ""}
              <div class="vis-step ${s.accent ? "accent" : s.ok ? "ok" : s.err ? "err" : ""}">
                <div class="vis-step-val">${s.val}</div>
                <div class="vis-step-sub">${s.sub}</div>
              </div>
            `).join("")}
          </div>
        </div>
      `;
    }

    if (vis.type === "scale") {
      return `
        <div class="vis-box">
          <div class="vis-scale">
            <div class="vis-scale-card">
              <div class="vis-scale-main">${vis.left}</div>
              ${vis.leftSub ? `<div class="vis-scale-sub">${vis.leftSub}</div>` : ""}
            </div>
            <div class="vis-scale-mid">${vis.mid || "vs"}</div>
            <div class="vis-scale-card">
              <div class="vis-scale-main">${vis.right}</div>
              ${vis.rightSub ? `<div class="vis-scale-sub">${vis.rightSub}</div>` : ""}
            </div>
          </div>
        </div>
      `;
    }

    if (vis.type === "bars") {
      return `
        <div class="vis-box">
          <div class="vis-bars">
            ${vis.rows.map((row) => `
              <div class="vis-bar-row">
                <div class="vis-bar-top">
                  <span>${row.label}</span>
                  <strong>${row.text}</strong>
                </div>
                <div class="vis-bar-track">
                  <div class="vis-bar-fill ${row.accent ? "accent" : row.ok ? "ok" : row.err ? "err" : ""}" style="width:${Math.max(6, Math.min(100, row.pct))}%;"></div>
                </div>
              </div>
            `).join("")}
          </div>
        </div>
      `;
    }

    if (vis.type === "coins") {
      return `
        <div class="vis-box">
          <div class="vis-coins">
            ${vis.items.map((c) => `<span class="vis-coin">${c}</span>`).join("")}
            <span class="vis-arrow">→</span>
            <span class="vis-coin q">${vis.next || "?"}</span>
          </div>
        </div>
      `;
    }

    if (vis.type === "dot-grid") {
      const n = Math.min(64, Math.max(10, vis.total || 40));
      const badN = Math.min(n, vis.bad || 1);
      const fpN = Math.min(n - badN, vis.fp || 0);
      const dots = [];
      for (let i = 0; i < n; i++) {
        const cls = i < badN ? "bad" : i < badN + fpN ? "fp" : "";
        dots.push(`<span class="vis-dot ${cls}"></span>`);
      }
      return `
        <div class="vis-box">
          <div class="vis-dots">${dots.join("")}</div>
          <div class="vis-legend">
            <span style="color:var(--err);">■ ${vis.badLbl}</span>
            <span style="color:var(--gold);">■ ${vis.fpLbl}</span>
          </div>
        </div>
      `;
    }

    if (vis.type === "dual-line") {
      return `
        <div class="vis-box">
          <div style="display:flex;justify-content:space-between;font-family:var(--mono);font-size:10px;margin-bottom:4px;">
            <span style="color:#EB6A42;">● ${vis.labelA || "График А"}</span>
            <span style="color:#4FA8E8;">● ${vis.labelB || "График Б"}</span>
          </div>
          <svg viewBox="0 0 260 66" width="100%" height="66" style="display:block;">
            <line x1="12" y1="58" x2="248" y2="58" stroke="#2B2E36" stroke-width="1"/>
            <polyline class="pvt-line-anim" points="16,52 62,43 108,35 154,28 200,19 242,10" fill="none" stroke="#EB6A42" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
            <polyline class="pvt-line-anim" points="16,56 62,48 108,39 154,32 200,24 242,14" fill="none" stroke="#4FA8E8" stroke-width="2.2" stroke-dasharray="4 3" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
      `;
    }

    if (vis.type === "cut-axis") {
      return renderFactChart({
        title: "Ось обрезана снизу",
        labels: vis.labels || ["Янв", "Фев", "Мар", "Апр"],
        values: vis.values || [95.5, 96.2, 97.1, 98.4],
        yMin: vis.yMin || 95
      });
    }

    return "";
  }

  // --- Topbar & Ambient Chapter Tint ---
  function renderTopbar() {
    const sparksVal = document.getElementById("pillSparksVal");
    if (sparksVal) sparksVal.textContent = String(state.sparks || 0);

    const streakVal = document.getElementById("pillStreakVal");
    const streakPill = document.getElementById("pillStreak");
    if (streakVal) {
      streakVal.textContent = state.freezes > 0
        ? `${state.streak} ❄${state.freezes}`
        : String(state.streak);
    }
    if (streakPill) {
      const savedToday = state.lastDailyDate === todayKey();
      streakPill.classList.toggle("lit", savedToday);
      streakPill.classList.toggle("idle", !savedToday);
    }

    const qDot = document.getElementById("navQuestsDot");
    if (qDot) {
      qDot.classList.toggle("hidden", !hasQuestsBadgeAlert());
    }
    const pDot = document.getElementById("navProfileDot");
    if (pDot) {
      pDot.classList.toggle("hidden", !hasMarketBadgeAlert());
    }

    const modalSound = document.getElementById("btnModalSound");
    if (modalSound) {
      modalSound.innerHTML = nodeIconSvg(state.soundEnabled ? "soundOn" : "soundOff");
    }

    const shell = document.getElementById("app");
    if (shell) {
      const modMeta = MODULE_META.find((m) => m.num === (state.activeModule || 1)) || MODULE_META[0];
      let activeCh = modMeta.chapters[0];
      for (const ch of modMeta.chapters) {
        const nodes = buildChapterNodes(ch);
        const unfinished = nodes.some((n) =>
          n.kind === "chest"
            ? !state.campaign.claimedChests.includes(n.id)
            : !state.campaign.completed.includes(n.id)
        );
        activeCh = ch;
        if (unfinished) break;
      }
      shell.className = `app-shell ch-theme-${activeCh}`;
    }
  }

  function buildChapterNodes(chNum) {
    const defs = {
      1: [
        { id: "1-1", off: "off-c", icon: "scale", label: "Урок 1 · Скидки", sub: "Проценты и покупки", kind: "lesson" },
        { id: "1-2", off: "off-l", icon: "truth", label: "Урок 2 · Правда/Ловушка", sub: "Быстрая проверка мифов", kind: "lesson" },
        { id: "1-3", off: "off-c", icon: "matrix", label: "Урок 3 · Первые матрицы", sub: "Поиск закономерностей", kind: "lesson" },
        { id: "1-4", off: "off-r", icon: "bolt", label: "Урок 4 · Разгон", sub: "Смешанный тест + ползунок", kind: "lesson" }
      ],
      2: [
        { id: "2-1", off: "off-c", icon: "chart", label: "Урок 1 · Масштаб", sub: "Подмены на графиках", kind: "lesson" },
        { id: "2-2", off: "off-l", icon: "pairs", label: "Урок 2 · Пары фактов", sub: "Уловки в новостях и цифрах", kind: "lesson" },
        { id: "2-3", off: "off-c", icon: "target", label: "Урок 3 · Реклама", sub: "Отделяем реальный риск", kind: "lesson" },
        { id: "2-4", off: "off-r", icon: "scale", label: "Урок 4 · Итог главы", sub: "Графики + кейсы", kind: "lesson" }
      ],
      3: [
        { id: "3-1", off: "off-c", icon: "trim", label: "Урок 1 · Без воды", sub: "Чистим канцелярит", kind: "lesson" },
        { id: "3-2", off: "off-l", icon: "speech", label: "Урок 2 · Смысл слов", sub: "Точные формулировки", kind: "lesson" },
        { id: "3-3", off: "off-c", icon: "pairs", label: "Урок 3 · Пары смысла", sub: "Штампы против сути", kind: "lesson" },
        { id: "3-4", off: "off-r", icon: "speech", label: "Урок 4 · Споры и дело", sub: "Сильные ответы + сжатие", kind: "lesson" }
      ],
      4: [
        { id: "4-1", off: "off-c", icon: "target", label: "Урок 1 · Анти-приманка", sub: "Игнорируй кликбейт", kind: "antibait" },
        { id: "4-2", off: "off-l", icon: "scale", label: "Урок 2 · Стадный эффект", sub: "Невозвратные траты и толпа", kind: "lesson" },
        { id: "4-3", off: "off-c", icon: "matrix", label: "Урок 3 · Логика 3×3", sub: "Сет матриц", kind: "lesson" },
        { id: "4-4", off: "off-r", icon: "bolt", label: "Урок 4 · Проверка", sub: "Сложный микс главы", kind: "lesson" }
      ],
      5: [
        { id: "5-1", off: "off-c", icon: "matrix", label: "Урок 1 · Поиск сбоя", sub: "5 сеток 4×4 на внимание", kind: "odd" },
        { id: "5-2", off: "off-l", icon: "scale", label: "Урок 2 · Скрытая цена", sub: "Тарифы, подписки и кэшбэк", kind: "lesson" },
        { id: "5-3", off: "off-c", icon: "trim", label: "Урок 3 · Жёсткий редактор", sub: "Сжатие длинных текстов", kind: "lesson" },
        { id: "5-4", off: "off-r", icon: "pairs", label: "Урок 4 · Пары денег", sub: "Бытовая математика", kind: "lesson" }
      ],
      6: [
        { id: "6-1", off: "off-c", icon: "target", label: "Урок 1 · Редкие шансы", sub: "Вероятности без иллюзий", kind: "lesson" },
        { id: "6-2", off: "off-l", icon: "chart", label: "Урок 2 · Удвоение", sub: "Ползунки и сложный рост", kind: "lesson" },
        { id: "6-3", off: "off-c", icon: "bolt", label: "Урок 3 · Блиц 60с", sub: "Быстрые тезисы на время", kind: "blitz" },
        { id: "6-4", off: "off-r", icon: "scale", label: "Урок 4 · Итог главы", sub: "Холодный расчёт", kind: "lesson" }
      ],
      7: [
        { id: "7-1", off: "off-c", icon: "target", label: "Урок 1 · Dual N-Back", sub: `Память позиции и звука (${state.nbackLevel}-Back)`, kind: "nback" },
        { id: "7-2", off: "off-l", icon: "chart", label: "Урок 2 · Ошибка выжившего", sub: "Причина ≠ совпадение", kind: "lesson" },
        { id: "7-3", off: "off-c", icon: "matrix", label: "Урок 3 · Сложные матрицы", sub: "Двойные правила 3×3", kind: "lesson" },
        { id: "7-4", off: "off-r", icon: "pairs", label: "Урок 4 · Гигиена мозга", sub: "Пары науки и фактов", kind: "lesson" }
      ],
      8: [
        { id: "8-1", off: "off-c", icon: "speech", label: "Урок 1 · Переговоры", sub: "Пары манипуляций и речь", kind: "lesson" },
        { id: "8-2", off: "off-l", icon: "chart", label: "Урок 2 · Полный разбор", sub: "График + слайдер + текст", kind: "lesson" },
        { id: "8-3", off: "off-c", icon: "bolt", label: "Урок 3 · Большой блиц", sub: "12 тезисов на темп", kind: "blitz" },
        { id: "8-4", off: "off-r", icon: "crown", label: "Урок 4 · Финал кампании", sub: "Главный микс всех сфер", kind: "lesson" }
      ]
    };

    const lessons = defs[chNum] || [
      { id: `${chNum}-1`, off: "off-c", icon: "bolt", label: "Арена · Микс", sub: "Процедурный сет", kind: "lesson" },
      { id: `${chNum}-2`, off: "off-l", icon: "matrix", label: "Арена · Скан 4×4", sub: "Поиск сбоя на время", kind: "odd" },
      { id: `${chNum}-3`, off: "off-c", icon: "bolt", label: "Арена · Блиц", sub: "60 сек на логику", kind: "blitz" },
      { id: `${chNum}-4`, off: "off-r", icon: "crown", label: "Арена · Мастер", sub: "Сложные задачи", kind: "lesson" }
    ];

    return [
      ...lessons.map((l) => Object.assign({}, l, { chNum })),
      { id: `ch${chNum}`, chNum, off: "off-c", icon: "chest", label: chNum <= 8 ? `Сундук Главы ${chNum}` : `Сундук Арены #${chNum - 8}`, sub: chNum <= 30 ? "Картина + 25–35 ✦" : "Награда + 25–35 ✦", kind: "chest" }
    ];
  }

  function buildLessonRounds(chNum, lessonId) {
    const rng = GEN.createRng("camp-" + lessonId);
    const pick = (arr, n) => {
      const copy = arr.slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy.slice(0, n);
    };
    const byId = (arr, ids) => ids.map((id) => arr.find((x) => x.id === id)).filter(Boolean);
    const one = (arr, id, fallbackIdx = 0) => arr.find((x) => x.id === id) || arr[fallbackIdx] || arr[0];

    if (lessonId === "1-1") {
      const qs = byId(DATA.calcScenarios, ["calc-1", "calc-6", "calc-13", "calc-14"]);
      const sg = DATA.sliderGuessTasks.find((x) => x.id === "sg-2");
      return [
        ...qs.map((item, i) => ({ kind: "quiz", track: "calc", label: `ШАГ ${i + 1}/5 · ${item.tag}`, item })),
        { kind: "slider-guess", track: "calc", label: "ШАГ 5/5 · ЗАКРЕПИТЬ", item: sg }
      ];
    }
    if (lessonId === "1-2") {
      const tfs = pick(DATA.truthTrapTasks, 5);
      return tfs.map((item, i) => ({ kind: "truth-trap", track: "calc", label: `ШАГ ${i + 1}/5 · ПРАВДА ИЛИ ЛОВУШКА`, item }));
    }
    if (lessonId === "1-3") {
      const mats = GEN.generateMatrixSet(5, "c1-m-" + lessonId, 1);
      return mats.map((m, i) => ({ kind: "matrix", track: "focus", label: `МАТРИЦА ${i + 1}/5`, item: m }));
    }
    if (lessonId === "1-4") {
      return [
        { kind: "quiz", track: "calc", label: "1/5 · БЫТОВАЯ ЗАДАЧА", item: GEN.generateCalcScenario("c14-a") },
        { kind: "slider-guess", track: "calc", label: "2/5 · ОЦЕНКА", item: GEN.generateSliderGuess("c14-s", false) },
        { kind: "truth-trap", track: "fact", label: "3/5 · ПРОВЕРКА", item: one(DATA.truthTrapTasks, "tf-10", 9) },
        { kind: "trim-text", track: "speech", label: "4/5 · ЯСНОСТЬ", item: DATA.trimTextTasks[0] },
        { kind: "matrix", track: "focus", label: "5/5 · ЛОГИКА", item: GEN.generateMatrixSet(1, "c14-m")[0] }
      ];
    }
    if (lessonId === "2-1") {
      return [
        { kind: "quiz", track: "fact", label: "1/5 · ГРАФИК", item: DATA.factScenarios[0] },
        { kind: "chart-fix", track: "fact", label: "2/5 · ПОЧИНИ ОСИ", item: DATA.chartFixTasks[1] },
        { kind: "quiz", track: "fact", label: "3/5 · ЗУМ ОКНА", item: one(DATA.factScenarios, "fact-24", 1) },
        { kind: "truth-trap", track: "fact", label: "4/5 · ФАКТ", item: DATA.truthTrapTasks[12] },
        { kind: "chart-fix", track: "fact", label: "5/5 · ПРОВЕРКА", item: GEN.generateChartFix("c21-cf") }
      ];
    }
    if (lessonId === "2-2") {
      return [
        { kind: "pair-match", track: "fact", label: "1/4 · СОБЕРИ ПАРЫ", item: DATA.pairMatchTasks[2] },
        ...byId(DATA.factScenarios, ["fact-3", "fact-7", "fact-9"]).map((item, i) => ({ kind: "quiz", track: "fact", label: `${i + 2}/4 · ${item.tag}`, item }))
      ];
    }
    if (lessonId === "2-3") {
      return [
        ...byId(DATA.factScenarios, ["fact-2", "fact-11", "fact-12", "fact-8"]).map((item, i) => ({ kind: "quiz", track: "fact", label: `${i + 1}/5 · ${item.tag}`, item })),
        { kind: "truth-trap", track: "fact", label: "5/5 · ЗАГОЛОВОК", item: DATA.truthTrapTasks[7] }
      ];
    }
    if (lessonId === "2-4") {
      return [
        { kind: "chart-fix", track: "fact", label: "1/5 · МАСШТАБ", item: DATA.chartFixTasks[2] || GEN.generateChartFix("c24-cf") },
        { kind: "pair-match", track: "fact", label: "2/5 · ПАРЫ УЛОВОК", item: DATA.pairMatchTasks[1] },
        { kind: "quiz", track: "fact", label: "3/5 · КЕЙС", item: DATA.factScenarios[3] },
        { kind: "truth-trap", track: "fact", label: "4/5 · ТЕЗИС", item: DATA.truthTrapTasks[3] },
        { kind: "matrix", track: "focus", label: "5/5 · ЛОГИКА", item: GEN.generateMatrixSet(1, "c24-m")[0] }
      ];
    }
    if (lessonId === "3-1") {
      return [
        ...DATA.trimTextTasks.slice(0, 4).map((item, i) => ({ kind: "trim-text", track: "speech", label: `${i + 1}/5 · УБРАТЬ ВОДУ`, item })),
        { kind: "quiz", track: "speech", label: "5/5 · ЖИВАЯ РЕЧЬ", item: DATA.speechScenarios[1] }
      ];
    }
    if (lessonId === "3-2") {
      return byId(DATA.speechScenarios, ["sp-1", "sp-3", "sp-5", "sp-7", "sp-8"]).map((item, i) => ({ kind: "quiz", track: "speech", label: `${i + 1}/5 · ${item.tag}`, item }));
    }
    if (lessonId === "3-3") {
      return [
        { kind: "pair-match", track: "speech", label: "1/4 · ТЕРМИНЫ", item: DATA.pairMatchTasks[0] },
        { kind: "pair-match", track: "speech", label: "2/4 · ШТАМПЫ", item: DATA.pairMatchTasks[3] },
        { kind: "trim-text", track: "speech", label: "3/4 · СЖАТИЕ", item: DATA.trimTextTasks[4] },
        { kind: "truth-trap", track: "speech", label: "4/4 · РЕЧЬ", item: DATA.truthTrapTasks[2] }
      ];
    }
    if (lessonId === "3-4") {
      return [
        ...byId(DATA.speechScenarios, ["sp-6", "sp-11", "sp-15", "sp-16"]).map((item, i) => ({ kind: "quiz", track: "speech", label: `${i + 1}/5 · ${item.tag}`, item })),
        { kind: "trim-text", track: "speech", label: "5/5 · СООБЩЕНИЕ", item: DATA.trimTextTasks[6] }
      ];
    }
    if (lessonId === "6-1") {
      return [
        { kind: "quiz", track: "calc", label: "1/4 · БАЗОВАЯ ДОЛЯ", item: DATA.calcScenarios.find((x) => x.id === "calc-3") },
        { kind: "slider-guess", track: "calc", label: "2/4 · ПОЛЗУНОК ШАНСА", item: DATA.sliderGuessTasks.find((x) => x.id === "sg-1") },
        { kind: "quiz", track: "calc", label: "3/4 · СЕРИЯ МОНЕТЫ", item: DATA.calcScenarios[7] },
        { kind: "truth-trap", track: "calc", label: "4/4 · ИЛЛЮЗИЯ СЕРИИ", item: DATA.truthTrapTasks[1] }
      ];
    }

    const cPool = pick(DATA.calcScenarios, 2);
    const fPool = pick(DATA.factScenarios, 2);
    const ttPool = pick(DATA.truthTrapTasks, 2);
    const pm = pick(DATA.pairMatchTasks, 1)[0];
    const trim = pick(DATA.trimTextTasks, 1)[0];
    const cf = pick(DATA.chartFixTasks, 1)[0];
    const mat = GEN.generateMatrixSet(1, "mat-" + lessonId, Math.min(4, Math.ceil(chNum / 2)))[0];

    if (lessonId === "4-2") {
      return [
        { kind: "quiz", track: "calc", label: "1/5 · НЕВОЗВРАТНЫЕ ТРАТЫ", item: one(DATA.calcScenarios, "calc-4", 3) },
        { kind: "quiz", track: "fact", label: "2/5 · ЭФФЕКТ БАРНУМА", item: one(DATA.factScenarios, "fact-21", 4) },
        { kind: "quiz", track: "speech", label: "3/5 · СТАДНЫЙ ДОВОД", item: one(DATA.speechScenarios, "sp-22", 5) },
        { kind: "quiz", track: "fact", label: "4/5 · ЯКОРЬ ЦЕНЫ", item: one(DATA.factScenarios, "fact-19", 6) },
        { kind: "truth-trap", track: "fact", label: "5/5 · ИЛЛЮЗИЯ ТАРИФА", item: one(DATA.truthTrapTasks, "tf-22", 10) }
      ];
    }
    if (lessonId === "4-3") {
      const mats43 = GEN.generateMatrixSet(4, "c43-m-" + lessonId, 2);
      const odd43 = GEN.generateOddOneOut(1, "c43-o-" + lessonId)[0];
      return [
        ...mats43.map((m, i) => ({ kind: "matrix", track: "focus", label: `МАТРИЦА ${i + 1}/5`, item: m })),
        { kind: "odd-one", track: "focus", label: "5/5 · СКАН 4×4", item: odd43 }
      ];
    }
    if (chNum === 4) {
      return [
        { kind: "quiz", track: "calc", label: "1/5 · РАССРОЧКА", item: one(DATA.calcScenarios, "calc-9", 8) },
        { kind: "quiz", track: "fact", label: "2/5 · ЗНАМЕНАТЕЛЬ", item: one(DATA.factScenarios, "fact-15", 7) },
        { kind: "quiz", track: "speech", label: "3/5 · ТОЧНОЕ СЛОВО", item: one(DATA.speechScenarios, "sp-17", 8) },
        { kind: "matrix", track: "focus", label: "4/5 · МАТРИЦА", item: mat },
        { kind: "slider-guess", track: "calc", label: "5/5 · ОЦЕНКА", item: GEN.generateSliderGuess("c44-" + lessonId, false) }
      ];
    }
    if (lessonId === "5-2") {
      return [
        { kind: "quiz", track: "calc", label: "1/5 · КЕШБЭК И БАЛЛЫ", item: one(DATA.calcScenarios, "calc-19", 0) },
        { kind: "quiz", track: "calc", label: "2/5 · ДОСТАВКА", item: one(DATA.calcScenarios, "calc-16", 1) },
        { kind: "quiz", track: "calc", label: "3/5 · ПОДПИСКА", item: one(DATA.calcScenarios, "calc-15", 2) },
        { kind: "slider-guess", track: "calc", label: "4/5 · СТРАХОВКА", item: one(DATA.sliderGuessTasks, "sg-4", 3) },
        { kind: "quiz", track: "calc", label: "5/5 · СКРЫТЫЕ ПЛАТЕЖИ", item: GEN.generateCalcScenario("c52-" + lessonId, 3) }
      ];
    }
    if (lessonId === "5-3") {
      return [
        { kind: "trim-text", track: "speech", label: "1/5 · ОТЧЁТ ЗА ДЕНЬ", item: one(DATA.trimTextTasks, "tt-10", 9) },
        { kind: "trim-text", track: "speech", label: "2/5 · БАГ-РЕПОРТ", item: one(DATA.trimTextTasks, "tt-12", 11) },
        { kind: "trim-text", track: "speech", label: "3/5 · ВАКАНСИЯ", item: one(DATA.trimTextTasks, "tt-13", 12) },
        { kind: "trim-text", track: "speech", label: "4/5 · РЕЗЮМЕ", item: one(DATA.trimTextTasks, "tt-18", 17) },
        { kind: "quiz", track: "speech", label: "5/5 · СРОК В ЧАТЕ", item: one(DATA.speechScenarios, "sp-11", 10) }
      ];
    }
    if (chNum === 5) {
      return [
        { kind: "pair-match", track: "calc", label: "1/5 · ПАРЫ РАСЧЁТА", item: one(DATA.pairMatchTasks, "pm-5", 4) },
        { kind: "quiz", track: "calc", label: "2/5 · МАРЖА И НАЦЕНКА", item: one(DATA.calcScenarios, "calc-18", 0) },
        { kind: "quiz", track: "calc", label: "3/5 · БАЗА СРАВНЕНИЯ", item: one(DATA.calcScenarios, "calc-21", 1) },
        { kind: "quiz", track: "calc", label: "4/5 · ГОДОВОЙ БЮДЖЕТ", item: one(DATA.calcScenarios, "calc-22", 2) },
        { kind: "slider-guess", track: "calc", label: "5/5 · ПАДЕНИЕ И РОСТ", item: one(DATA.sliderGuessTasks, "sg-3", 2) }
      ];
    }
    if (lessonId === "6-2") {
      return [
        { kind: "quiz", track: "calc", label: "1/5 · ПРАВИЛО 72", item: one(DATA.calcScenarios, "calc-20", 4) },
        { kind: "slider-guess", track: "calc", label: "2/5 · ОЦЕНКА РИСКА", item: GEN.generateSliderGuess("c62-s1", true) },
        { kind: "quiz", track: "calc", label: "3/5 · УДВОЕНИЕ", item: one(DATA.calcScenarios, "calc-5", 4) },
        { kind: "truth-trap", track: "calc", label: "4/5 · ОБРАТНЫЙ ПРОЦЕНТ", item: GEN.generateTruthTrap("c62-t") },
        { kind: "slider-guess", track: "calc", label: "5/5 · ДВЕ СКИДКИ", item: GEN.generateSliderGuess("c62-s2", false) }
      ];
    }
    if (chNum === 6 && lessonId !== "6-1") {
      return [
        { kind: "quiz", track: "calc", label: "1/5 · СРЕДНЯЯ СКОРОСТЬ", item: one(DATA.calcScenarios, "calc-17", 0) },
        { kind: "quiz", track: "calc", label: "2/5 · КОМИССИЯ", item: GEN.generateCalcScenario("c64-g1", 3) },
        { kind: "truth-trap", track: "calc", label: "3/5 · +50% И −50%", item: one(DATA.truthTrapTasks, "tf-21", 0) },
        { kind: "quiz", track: "calc", label: "4/5 · ИНФЛЯЦИЯ", item: GEN.generateCalcScenario("c64-g2", 4) },
        { kind: "matrix", track: "focus", label: "5/5 · ЛОГИКА 3×3", item: mat }
      ];
    }
    if (lessonId === "7-2") {
      return [
        { kind: "quiz", track: "fact", label: "1/5 · ЧУЖОЙ УСПЕХ", item: one(DATA.factScenarios, "fact-5", 4) },
        { kind: "quiz", track: "fact", label: "2/5 · ПРИЧИНА И СВЯЗЬ", item: one(DATA.factScenarios, "fact-6", 5) },
        { kind: "quiz", track: "fact", label: "3/5 · СЕРИИ И СПАДЫ", item: one(DATA.factScenarios, "fact-14", 13) },
        { kind: "quiz", track: "fact", label: "4/5 · ИТОГИ ГРУПП", item: one(DATA.factScenarios, "fact-17", 0) },
        { kind: "quiz", track: "fact", label: "5/5 · ТИШИНА ОТЧЁТОВ", item: one(DATA.factScenarios, "fact-18", 1) }
      ];
    }
    if (lessonId === "7-3") {
      const mats73 = GEN.generateMatrixSet(4, "c73-m-" + lessonId, 4);
      const odd73 = GEN.generateOddOneOut(1, "c73-o-" + lessonId)[0];
      return [
        ...mats73.map((m, i) => ({ kind: "matrix", track: "focus", label: `МАТРИЦА ${i + 1}/5 · ПРОФИ`, item: m })),
        { kind: "odd-one", track: "focus", label: "5/5 · СКАН 4×4", item: odd73 }
      ];
    }
    if (chNum === 7) {
      return [
        { kind: "pair-match", track: "fact", label: "1/5 · ГИГИЕНА МОЗГА", item: one(DATA.pairMatchTasks, "pm-7", 6) },
        { kind: "quiz", track: "fact", label: "2/5 · ПРОВЕРКА ЭФФЕКТА", item: one(DATA.factScenarios, "fact-4", 3) },
        { kind: "truth-trap", track: "fact", label: "3/5 · НЕДОСЫП И РЕАКЦИЯ", item: one(DATA.truthTrapTasks, "tf-5", 4) },
        { kind: "truth-trap", track: "fact", label: "4/5 · ЭФФЕКТ ТЕСТА", item: one(DATA.truthTrapTasks, "tf-19", 18) },
        { kind: "truth-trap", track: "fact", label: "5/5 · ЛЕНТА ПЕРЕД СНОМ", item: one(DATA.truthTrapTasks, "tf-23", 22) }
      ];
    }
    if (lessonId === "8-1") {
      return [
        { kind: "pair-match", track: "speech", label: "1/5 · ПАРЫ ПЕРЕГОВОРОВ", item: one(DATA.pairMatchTasks, "pm-8", 7) },
        { kind: "quiz", track: "speech", label: "2/5 · ЗАЩИТА ЦЕНЫ", item: one(DATA.speechScenarios, "sp-16", 15) },
        { kind: "quiz", track: "speech", label: "3/5 · ПОДМЕНА ТЕЗИСА", item: one(DATA.speechScenarios, "sp-19", 16) },
        { kind: "quiz", track: "speech", label: "4/5 · ЛОЖНАЯ РАЗВИЛКА", item: one(DATA.speechScenarios, "sp-20", 17) },
        { kind: "quiz", track: "speech", label: "5/5 · ДЕЛОВОЙ ТОН", item: one(DATA.speechScenarios, "sp-21", 18) }
      ];
    }
    if (lessonId === "8-2") {
      return [
        { kind: "chart-fix", track: "fact", label: "1/5 · ПОЧИНИ ОСИ", item: one(DATA.chartFixTasks, "cf-6", 0) },
        { kind: "slider-guess", track: "calc", label: "2/5 · РЕДКИЙ ШАНС", item: one(DATA.sliderGuessTasks, "sg-1", 0) },
        { kind: "trim-text", track: "speech", label: "3/5 · КОРОТКО О ГЛАВНОМ", item: one(DATA.trimTextTasks, "tt-19", 0) },
        { kind: "quiz", track: "fact", label: "4/5 · ЦИФРЫ В ПРОГНОЗЕ", item: one(DATA.factScenarios, "fact-20", 0) },
        { kind: "quiz", track: "speech", label: "5/5 · СЛОВА В КОНТЕКСТЕ", item: one(DATA.speechScenarios, "sp-18", 0) }
      ];
    }
    if (chNum === 8) {
      return [
        { kind: "quiz", track: "calc", label: "1/5 · ПРОФИ-РАСЧЁТ", item: GEN.generateCalcScenario("c84-c-" + lessonId, 4) },
        { kind: "quiz", track: "fact", label: "2/5 · ПОДБОР ФАКТОВ", item: one(DATA.factScenarios, "fact-27", 0) },
        { kind: "quiz", track: "speech", label: "3/5 · РАБОЧИЙ ОТВЕТ", item: one(DATA.speechScenarios, "sp-25", 0) },
        { kind: "matrix", track: "focus", label: "4/5 · МАТРИЦА ПРОФИ", item: GEN.generateMatrixSet(1, "c84-m-" + lessonId, 4)[0] },
        { kind: "truth-trap", track: "calc", label: "5/5 · ФИНАЛЬНЫЙ ТЕЗИС", item: one(DATA.truthTrapTasks, "tf-24", 0) }
      ];
    }
    const tier = Math.min(4, Math.ceil(chNum / 2));
    const arenaCt = rng() > 0.45 ? GEN.generateChatTrap("act-" + lessonId, tier) : pick(DATA.chatTrapTasks, 1)[0];
    const arenaOc = pick(DATA.orderChainTasks, 1)[0];
    return [
      { kind: "slider-guess", track: "calc", label: "1/6 · ОЦЕНКА", item: GEN.generateSliderGuess("a-" + lessonId, chNum >= 6) },
      { kind: "chat-trap", track: "fact", label: "2/6 · ПОДВОХ В ЧАТЕ", item: arenaCt },
      { kind: "order-chain", track: "speech", label: "3/6 · ЦЕПОЧКА 1→4", item: arenaOc },
      { kind: "pair-match", track: "speech", label: "4/6 · ПАРЫ", item: rng() > 0.45 ? GEN.generatePairMatch("apm-" + lessonId, tier) : pm },
      { kind: "quiz", track: chNum % 2 === 0 ? "fact" : "calc", label: "5/6 · КЕЙС", item: rng() > 0.45 ? GEN.generateCalcScenario("aq-" + lessonId, tier) : fPool[0] },
      { kind: "truth-trap", track: "calc", label: "6/6 · ФИНАЛ", item: rng() > 0.5 ? GEN.generateTruthTrap("att-" + lessonId) : ttPool[0] }
    ];
  }

  function render() {
    ensureDailyQuest();
    renderTopbar();
    const navEl = document.getElementById("bottomNav");
    if (navEl) navEl.classList.toggle("hidden", !state.onboarded);
    document.querySelectorAll(".nav-btn").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-tab") === currentTab);
    });

    const main = document.getElementById("mainContent");
    const switchedTab = lastRenderedTab !== currentTab;
    if (switchedTab) {
      main.classList.remove("tab-enter");
      void main.offsetWidth;
      main.classList.add("tab-enter");
      lastRenderedTab = currentTab;
    }

    if (currentTab === "quests" && questsSubTab === "medals" && state.unseenMedal) {
      state.unseenMedal = "";
      saveState();
    }
    if (currentTab === "today") main.innerHTML = renderCampaignTab();
    else if (currentTab === "tracks") main.innerHTML = renderPolygonTab();
    else if (currentTab === "quests") main.innerHTML = renderQuestsTab();
    else if (currentTab === "profile") main.innerHTML = renderProfileTab();
    else main.innerHTML = renderProgressTab();

    if (switchedTab) {
      main.scrollTop = 0;
      window.scrollTo(0, 0);
      requestAnimationFrame(() => {
        if (!shouldScrollActive) main.scrollTop = 0;
      });
    }

    bindEvents();
    bindArtImageLoaders(document.getElementById("mainContent"));

    if (questCountdownInterval) {
      clearInterval(questCountdownInterval);
      questCountdownInterval = null;
    }

    if (currentTab === "quests" && state.onboarded) {
      const timerEl = document.getElementById("questTimerVal");
      if (timerEl) {
        questCountdownInterval = setInterval(() => {
          if (document.hidden) return;
          const el = document.getElementById("questTimerVal");
          if (!el) {
            clearInterval(questCountdownInterval);
            questCountdownInterval = null;
            return;
          }
          el.textContent = formatMidnightCountdown();
        }, 30000);
      }
    } else if (currentTab === "profile" && profileSubTab === "market" && state.onboarded) {
      questCountdownInterval = setInterval(() => {
        if (document.hidden) return;
        const sEl = document.getElementById("marketTimerVal");
        if (sEl) sEl.textContent = formatMarketSlotCountdown();
        document.querySelectorAll("[data-lot-exp]").forEach((el) => {
          const exp = Number(el.getAttribute("data-lot-exp")) || 0;
          el.textContent = formatLotCountdown(exp);
        });
        if (syncMarketLots()) {
          renderTopbar();
          render();
        }
      }, 30000);
    }

    if (currentTab === "today" && state.onboarded) {
      requestAnimationFrame(() => {
        drawChapterPaths();
        if (shouldScrollActive) {
          shouldScrollActive = false;
          const activeBtn = document.querySelector(".route-node-btn.active, .route-node-btn.chest-ready");
          if (activeBtn) {
            const viewRect = main.getBoundingClientRect();
            const btnRect = activeBtn.getBoundingClientRect();
            if (btnRect.bottom > viewRect.bottom - 20 || btnRect.top < viewRect.top + 12) {
              try { activeBtn.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "nearest" }); } catch (_) {}
            }
          }
        }
      });
    }
  }

  function drawChapterPaths() {
    document.querySelectorAll(".chapter-section").forEach((sec) => {
      const chColor = sec.getAttribute("data-ch-color") || "#EB6A42";
      const stage = sec.querySelector(".route-stage");
      if (!stage) return;
      const svg = stage.querySelector(".route-svg");
      const btns = Array.from(stage.querySelectorAll(".route-node-btn"));
      if (!svg || btns.length < 2) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      svg.setAttribute("viewBox", `0 0 ${rect.width} ${rect.height}`);
      const pts = btns.map((b) => {
        const r = b.getBoundingClientRect();
        return {
          x: r.left - rect.left + r.width / 2,
          y: r.top - rect.top + r.height / 2,
          done: b.classList.contains("done") || b.classList.contains("perfect")
        };
      });

      let paths = "";
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const midY = (a.y + b.y) / 2;
        const d = `M ${a.x.toFixed(1)},${a.y.toFixed(1)} C ${a.x.toFixed(1)},${midY.toFixed(1)} ${b.x.toFixed(1)},${midY.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
        if (a.done) {
          paths += `<path d="${d}" fill="none" stroke="${chColor}" stroke-width="11" stroke-linecap="round" opacity="0.20" />`;
          paths += `<path d="${d}" fill="none" stroke="#36B37E" stroke-width="4.5" stroke-linecap="round" opacity="0.92" />`;
        } else {
          paths += `<path d="${d}" fill="none" stroke="#2D323E" stroke-width="4" stroke-linecap="round" stroke-dasharray="6 7" />`;
        }
      }
      svg.innerHTML = paths;
    });
  }

  function renderCampaignTab() {
    if (!state.onboarded && !state.goal && !state.goalDismissed) {
      return `
        <section class="hero-card">
          <div class="hero-tag">СТАРТ · 1 ШАГ</div>
          <h1 class="hero-title">Зачем тебе Cortex?</h1>
          <p class="hero-lead">Выбери главную цель — сразу соберём твою первую программу тренировок во вкладке «Полигон».</p>
          <div class="goal-list" style="margin-top:6px;">
            ${GOAL_OPTIONS.map((g) => `
              <button type="button" class="goal-card" data-entry-goal="${g.key}">
                <div>
                  <div class="goal-title">${g.title}</div>
                  <div class="goal-sub">${g.sub}</div>
                </div>
                <span class="goal-arrow">→</span>
              </button>
            `).join("")}
          </div>
        </section>
        <button class="btn-secondary" id="btnEntryGoalSkip" type="button">Пропустить</button>
      `;
    }

    if (!state.onboarded) {
      return `
        <section class="hero-card">
          <div class="hero-tag">БЫСТРАЯ ПРОВЕРКА · 45 СЕК</div>
          <h1 class="hero-title">Замерь скорость и внимание прямо сейчас</h1>
          <p class="hero-lead">3 коротких шага без скучных анкет: скорость реакции, визуальная логика и один бытовой расчёт.</p>
          <button class="btn-primary" id="btnStartFtue" type="button">Пройти проверку (45 сек)</button>
        </section>
        <button class="btn-secondary" id="btnSkipFtue" type="button">Пропустить → сразу на трассу</button>
      `;
    }

    syncUnlockedModule();
    ensureDailyQuest();

    const viewMod = Math.max(1, Math.min(4, state.activeModule || 1));
    const modMeta = MODULE_META.find((m) => m.num === viewMod) || MODULE_META[0];
    const isModLocked = viewMod > (state.unlockedModule || 1);

    let chaptersToShow = CHAPTER_META.filter((c) => modMeta.chapters.includes(c.num));
    const claimed = state.campaign.claimedChests;
    if (viewMod === 4 && !isModLocked) {
      const gallery = DATA.artGallery || [];
      let extraArenaNum = 9;
      while (claimed.includes(`ch${extraArenaNum - 1}`)) {
        const art = gallery[extraArenaNum - 1] || gallery[(extraArenaNum - 1) % gallery.length];
        chaptersToShow.push({
          num: extraArenaNum,
          title: `Арена #${extraArenaNum - 8}`,
          sub: "Арена · процедурные сеты",
          artId: art.id,
          color: CHAPTER_META[(extraArenaNum - 1) % CHAPTER_META.length].color
        });
        extraArenaNum++;
        if (extraArenaNum > gallery.length) break;
      }
    }

    const allChapters = chaptersToShow.map((meta) => ({ meta, nodes: buildChapterNodes(meta.num) }));
    let foundNext = isModLocked;

    return `
      <div class="module-switcher" aria-label="Модули сложности">
        ${MODULE_META.map((m) => {
          const locked = m.num > (state.unlockedModule || 1);
          const skipped = (state.skippedModules || []).includes(m.num);
          const done = !locked && (skipped || m.chapters.every((ch) => [1, 2, 3, 4].every((i) => (state.campaign.completed || []).includes(`${ch}-${i}`))));
          const cls = `${m.num === viewMod ? "active" : ""} ${locked ? "locked" : done ? "done" : ""}`.trim();
          const badge = locked ? `М${m.num} 🔒` : done ? `М${m.num} ✓` : `МОДУЛЬ ${m.num}`;
          return `
            <button type="button" class="mod-pill ${cls}" data-select-mod="${m.num}">
              <span class="mod-pill-num">${badge}</span>
              <span class="mod-pill-name">${m.title}</span>
            </button>
          `;
        }).join("")}
      </div>

      ${isModLocked ? `
        <section class="jump-card">
          <div class="hero-tag" style="margin:0;">МОДУЛЬ ${viewMod} · ${modMeta.title.toUpperCase()}</div>
          <p class="hero-lead" style="margin:0;">
            ${modMeta.sub}. Чтобы не ждать открытия по главам, сдай короткий проверочный тест из 5 заданий этого уровня (нужно ≥ 4/5).${viewMod - (state.unlockedModule || 1) > 1 ? ` При успешной сдаче откроются Модули 2–${viewMod}.` : ""}
          </p>
          <button class="btn-primary" id="btnPlacementTest" data-jump-mod="${viewMod}" type="button">
            Перейти через тест (5 задач)
          </button>
        </section>
      ` : ""}

      ${allChapters.map(({ meta, nodes }, chIdx) => {
        const themeIdx = ((meta.num - 1) % 8) + 1;
        const art = (DATA.artGallery || []).find((a) => a.id === meta.artId) || DATA.artGallery[0];
        const doneInCh = nodes.filter((n) =>
          n.kind === "chest"
            ? state.campaign.claimedChests.includes(n.id)
            : state.campaign.completed.includes(n.id)
        ).length;

        return `
          <section class="chapter-section ch-theme-${themeIdx}" id="chapter-${meta.num}" data-ch-color="${meta.color}">
            <div class="chapter-banner">
              <div class="chapter-media">
                <div class="chapter-bg" style="background-image:url('${safeCssUrl(art.img)}');"></div>
                <img class="chapter-img" src="${escapeHtml(art.img)}" alt="${escapeHtml(art.title)}" ${chIdx === 0 ? 'decoding="async" fetchpriority="high"' : 'loading="lazy" decoding="async"'} />
              </div>
              <div class="chapter-meta">
                <div>
                  <div class="chapter-kicker">ГЛАВА ${meta.num} · ${escapeHtml(art.title)}</div>
                  <h2 class="chapter-title">${meta.title}</h2>
                  <div class="chapter-sub">${meta.sub}</div>
                </div>
                <span class="route-progress-pill">${doneInCh} / ${nodes.length}</span>
              </div>
            </div>

            <div class="route-stage">
              <svg class="route-svg" aria-hidden="true"></svg>
              <div class="route-nodes">
                ${nodes.map((n) => {
                  const isChest = n.kind === "chest";
                  const isDone = isChest
                    ? state.campaign.claimedChests.includes(n.id)
                    : state.campaign.completed.includes(n.id);
                  const isPerfect = !isChest && state.campaign.perfect.includes(n.id);

                  let cls = "locked";
                  let disabled = true;
                  let tagText = "";
                  if (isDone) {
                    cls = isPerfect ? "perfect" : "done";
                    disabled = false;
                  } else if (!foundNext) {
                    foundNext = true;
                    cls = isChest ? "chest-ready" : "active";
                    disabled = false;
                    tagText = isChest ? "ОТКРЫТЬ" : "СТАРТ";
                  }

                  const iconName = isPerfect ? "crown" : isDone ? "check" : disabled ? "lock" : n.icon;
                  return `
                    <div class="route-node-wrap ${n.off}">
                      <button
                        type="button"
                        class="route-node-btn ${cls}"
                        data-camp-id="${n.id}"
                        data-camp-ch="${n.chNum}"
                        data-camp-kind="${n.kind}"
                        ${disabled ? "disabled" : ""}
                        aria-label="${n.label}">
                        ${tagText ? `<span class="route-start-tag">${tagText}</span>` : ""}
                        ${isPerfect ? `<span class="route-crown-tag">${nodeIconSvg("star")}</span>` : ""}
                        ${nodeIconSvg(iconName)}
                      </button>
                      <div class="route-node-label">${n.label}</div>
                      <div class="route-node-sub">${isPerfect ? "Идеально · 100%" : isDone ? "Пройдено" : n.sub}</div>
                    </div>
                  `;
                }).join("")}
              </div>
            </div>
          </section>
        `;
      }).join("")}
    `;
  }

  function renderPolygonTab() {
    const recCorsiD = state.records.corsiDirect ? `${state.records.corsiDirect} пл.` : "—";
    const recCorsiR = state.records.corsiReverse ? `${state.records.corsiReverse} пл.` : "—";
    const recSchulte5 = state.records.schulte5Ms ? `${(state.records.schulte5Ms / 1000).toFixed(1)} с` : "—";
    const recGorbov = state.records.gorbovMs ? `${(state.records.gorbovMs / 1000).toFixed(1)} с` : "—";

    const tracks = [
      { key: "speed", axisLabel: "Скорость", attr: "pvt-track", name: "Скорость реакции (PVT)", payoff: "Чистый тест внимания в миллисекундах — проверяй, как сон меняет твой темп.", foot: `ЗАМЕРОВ: ${state.pvtHistory.length}`, cta: "ЗАМЕРИТЬ →" },
      { key: "calc", axisLabel: "Расчёт", attr: "calc", name: "Холодный расчёт", payoff: "Скидки, проценты, переплаты по рассрочке и ползунок оценки.", foot: "СВОБОДНЫЙ СЕТ · 4 РАУНДА", cta: "НАЧАТЬ →" },
      { key: "fact", axisLabel: "Факты", attr: "fact", name: "Чистый факт", payoff: "Починка обрезанных графиков, проверка заголовков и статистики.", foot: "ШКАЛА ГРАФИКА + 3 КЕЙСА", cta: "НАЧАТЬ →" },
      { key: "speech", axisLabel: "Речь", attr: "speech", name: "Точная мысль", payoff: "Вычёркивание воды и канцелярита + смысл сложных слов.", foot: "СЖАТИЕ ТЕКСТА + 3 КЕЙСА", cta: "НАЧАТЬ →" },
      { key: "focus", axisLabel: "Выдержка", attr: "focus-menu", name: "Выдержка и память", payoff: "Поиск сбоя 4×4, Анти-приманка, Матрицы 3×3 и Dual N-Back со звуком.", foot: "4 РЕЖИМА НА ВЫБОР", cta: "ОТКРЫТЬ →" },
      { key: "focus", axisLabel: "Выдержка", attr: "corsi", name: "Светлячок (Corsi)", payoff: "Пространственная память: повторяй вспышки плиток по порядку или задом наперёд.", foot: `РЕКОРД: ${recCorsiD} / ${recCorsiR}`, cta: "ЗАПУСТИТЬ →" },
      { key: "focus", axisLabel: "Выдержка", attr: "stroop", name: "Струп-переключатель", payoff: "Торможение импульса: правило резко переключается между цветом букв и словом.", foot: `РЕКОРД: ${state.records.stroopScore ? `${state.records.stroopScore} ОЧК.` : "ПОКА НЕТ"} · 20 ШАГОВ`, cta: "СТАРТ →" },
      { key: "speed", axisLabel: "Скорость", attr: "schulte", name: "Таблица Шульте / Горбова", payoff: "Скорость поиска чисел периферийным зрением (качает навык «Скорость» + внимание).", foot: `5×5: ${recSchulte5} · ГОРБОВ: ${recGorbov}`, cta: "НА РЕКОРД →" }
    ];

    const lastPvt = state.pvtHistory[state.pvtHistory.length - 1];
    const progs = state.programs || [];
    const maxProgs = getMaxPrograms();

    return `
      <div class="prog-header-bar">
        <h2 class="section-title" style="margin:0;">Мои программы (${progs.length}/${maxProgs})</h2>
        <button class="prog-add-btn" id="btnAddProgram" type="button" ${progs.length >= maxProgs ? "disabled" : ""}>
          + Собрать
        </button>
      </div>

      ${progs.length ? `
        <div class="prog-list">
          ${progs.map((p) => {
            const coverSrc = safeCssUrl(getProgramCoverSrc(p));
            const blockLabels = (p.blocks || []).map((bid) => {
              const found = PROGRAM_BLOCKS.find((b) => b.id === bid);
              return found ? found.label : bid;
            });
            const roundsTotal = p.tempo === "dense" ? blockLabels.length * 2 : blockLabels.length;
            return `
              <article class="prog-card">
                <div class="prog-cover" style="${coverSrc ? `background-image:url('${coverSrc}')` : "background:#1B1D24"};">
                  <span class="prog-cover-accent" style="background:${p.color};"></span>
                  <span class="prog-cover-title">${escapeHtml(p.title)}</span>
                  <span class="prog-cover-meta">${roundsTotal} ${pluralRu(roundsTotal, "раунд", "раунда", "раундов")} · ${p.tempo === "dense" ? "Плотный" : "Лёгкий"}${p.runs ? ` · ${p.runs} прох.${p.lastAcc !== null && p.lastAcc !== undefined ? ` (${p.lastAcc}%)` : ""}` : ""}</span>
                </div>
                <div class="prog-body">
                  <div class="prog-tags">
                    ${blockLabels.map((lbl) => `<span class="prog-tag">${lbl}</span>`).join("")}
                  </div>
                  <div class="prog-actions">
                    <button class="prog-play-btn" type="button" data-run-prog="${p.id}">Запустить программу →</button>
                    <button class="prog-edit-btn" type="button" data-edit-prog="${p.id}" aria-label="Настроить программу">✎</button>
                  </div>
                </div>
              </article>
            `;
          }).join("")}
        </div>
      ` : `
        <div class="prog-empty">
          <p style="margin:0 0 10px;font-size:13px;color:var(--text-2);line-height:1.4;">
            Собирай личные программы как плейлисты: своё название, обложка и набор тренажёров под задачу.
          </p>
          <button class="btn-secondary" id="btnEmptyAddProgram" type="button">+ Собрать первую программу</button>
        </div>
      `}

      <div class="section-head">
        <h2 class="section-title">Полигон тренажёров</h2>
        <span class="section-meta">вне очереди трассы</span>
      </div>

      <div class="split-row">
        <button class="mini-tile blitz-tile" data-action="blitz" type="button">
          <span class="mini-tile-kicker" style="color:var(--accent);">На время · 60 сек</span>
          <span class="mini-tile-title">⚡ Блиц-проверка</span>
          <span class="mini-tile-sub">Правда или Ловушка</span>
        </button>
        <button class="mini-tile duel-tile" data-action="duel" type="button">
          <span class="mini-tile-kicker" style="color:var(--ice);">Соревнование</span>
          <span class="mini-tile-title">⚔️ Дуэль по сиду</span>
          <span class="mini-tile-sub">${state.duelStats && state.duelStats.played ? `Сыграно: ${state.duelStats.played}` : "Баттл 1 на 1 по коду"}</span>
        </button>
      </div>

      ${tracks.map((tr) => {
        const lvl = getLevelInfo(state.xp[tr.key] || 0);
        return `
          <article class="track-card" data-track="${tr.attr}">
            <div class="track-top">
              <h3 class="track-name">${tr.name}</h3>
              <span class="lvl-badge">${tr.axisLabel} · Ур. ${lvl.level}</span>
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

  const RADAR_AXES = [
    { key: "calc", label: "Расчёт" },
    { key: "fact", label: "Факты" },
    { key: "speech", label: "Речь" },
    { key: "focus", label: "Выдержка" },
    { key: "speed", label: "Скорость" }
  ];

  function renderRadarSvg() {
    const axes = RADAR_AXES;
    const cx = 160, cy = 122, rMax = 72;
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
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const lx = cx + (rMax + (Math.abs(cos) > 0.5 ? 16 : 0)) * cos;
      const ly = cy + (rMax + 20) * sin + (i === 0 ? -2 : sin > 0.5 ? 4 : 3);
      const anchor = Math.abs(cos) < 0.25 ? "middle" : (cos > 0 ? "start" : "end");
      const lvl = getLevelInfo(state.xp[ax.key] || 0).level;
      return `<text class="radar-axis-label" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}" fill="#A0A3AD" font-size="11" font-weight="700">${ax.label} · ${lvl}</text>`;
    }).join("");

    return `
      <svg class="radar-svg" viewBox="0 0 320 244" width="100%" height="230" style="display:block;margin:0 auto;">
        ${rings}
        ${spokes}
        <polygon class="radar-poly-anim" points="${dataPts}" fill="rgba(235, 106, 66, 0.24)" stroke="#EB6A42" stroke-width="2.4"/>
        ${labels}
      </svg>
    `;
  }

  function renderPvtChart() {
    const rawHist = state.pvtHistory;
    if (rawHist.length < 2) {
      return `<div style="font-size:13px;color:var(--text-2);padding:8px 0;">Сделай хотя бы 2 замера скорости, чтобы увидеть динамику.</div>`;
    }
    const cleanHist = rawHist.filter((h) => h.medianMs > 0 && h.medianMs <= 1500);
    const outliersCount = rawHist.length - cleanHist.length;
    const hist = cleanHist.length >= 2 ? cleanHist : rawHist.slice(-12).map((h) => ({ ...h, medianMs: Math.min(1500, h.medianMs) }));
    const vals = hist.map((h) => h.medianMs);
    const firstVal = vals[0];
    const lastVal = vals[vals.length - 1];
    let bestIdx = 0;
    vals.forEach((v, i) => { if (v < vals[bestIdx]) bestIdx = i; });
    const bestVal = vals[bestIdx];

    const min = Math.min(...vals) - 18;
    const max = Math.max(...vals) + 18;
    const isScroll = pvtChartMode === "scroll" && hist.length > 8;
    const w = isScroll ? Math.max(280, hist.length * 40) : 280;
    const h = 104;
    const plotTop = 20;
    const plotBot = h - 14;
    const pts = vals.map((v, i) => {
      const x = (i / (vals.length - 1)) * (w - 32) + 16;
      const y = plotBot - ((v - min) / Math.max(1, max - min)) * (plotBot - plotTop);
      return { x: +x.toFixed(1), y: +y.toFixed(1), v, i };
    });
    const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
    const areaD = `${d} L${pts[pts.length - 1].x},${plotBot + 2} L${pts[0].x},${plotBot + 2} Z`;

    const showLabel = (i) => {
      if (isScroll || hist.length <= 9) return true;
      return i === 0 || i === bestIdx || i === pts.length - 1;
    };

    return `
      <div class="pvt-summary-row">
        <span>Старт: <strong>${firstVal} мс</strong></span>
        <span>Лучший: <strong class="best">${bestVal} мс</strong></span>
        <span>Сейчас: <strong>${lastVal} мс</strong></span>
      </div>
      <div class="${isScroll ? "pvt-scroll-wrap" : ""}" id="pvtScrollWrap">
        <svg viewBox="0 0 ${w} ${h}" width="${isScroll ? w : "100%"}" height="108" style="display:block;">
          <line x1="16" y1="${pts[0].y}" x2="${w - 16}" y2="${pts[0].y}" stroke="#2B2E36" stroke-dasharray="3 3" stroke-width="1"/>
          <path d="${areaD}" fill="rgba(235, 106, 66, 0.14)"/>
          <path class="pvt-line-anim" pathLength="1" d="${d}" fill="none" stroke="#EB6A42" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
          ${pts.map((p) => {
            const isBest = p.i === bestIdx;
            const color = isBest ? "#36B37E" : "#EB6A42";
            const r = isBest || p.i === 0 || p.i === pts.length - 1 ? 3.8 : 2.5;
            return `
              ${isBest ? `<circle class="best-beacon" cx="${p.x}" cy="${p.y}" r="4.5" fill="none" stroke="#36B37E" stroke-width="1.6"/>` : ""}
              <circle cx="${p.x}" cy="${p.y}" r="${r}" fill="${color}"/>
              ${showLabel(p.i) ? `<text x="${p.x}" y="${Math.max(11, p.y - 8)}" text-anchor="middle" fill="${isBest ? "#36B37E" : "#F4F2ED"}" font-size="9.5" font-weight="${isBest ? "800" : "600"}" font-family="monospace">${p.v}</text>` : ""}
            `;
          }).join("")}
        </svg>
      </div>
      ${outliersCount > 0 ? `<div style="font-size:11px;color:var(--text-3);margin-top:4px;">Отвлечения >1.5 с (${outliersCount}) не искажают масштаб.</div>` : ""}
      ${isScroll ? `<div class="pvt-scroll-hint">← листай историю →</div>` : ""}
    `;
  }

  function computeSleepInsight() {
    const raw = state.pvtHistory;
    if (raw.length < 3) {
      return `Замеров скорости: ${raw.length}/3. После 3 замеров при разном сне покажем влияние недосыпа на твой темп.`;
    }
    const clean = raw.filter((x) => x.medianMs > 0 && x.medianMs <= 1500);
    const pool = clean.length >= 2 ? clean : raw;
    const vals = pool.map((x) => x.medianMs).sort((a, b) => a - b);
    const med = medianOfSorted(vals);
    const low = pool.filter((x) => x.sleepBucket === "<6" || x.sleepBucket === "6-7");
    const good = pool.filter((x) => x.sleepBucket === "7-8" || x.sleepBucket === "8+");
    if (low.length > 0 && good.length > 0) {
      const mLow = medianOfSorted(low.map((x) => x.medianMs).sort((a, b) => a - b));
      const mGood = medianOfSorted(good.map((x) => x.medianMs).sort((a, b) => a - b));
      if (mLow > mGood + 5) {
        return `По твоим замерам: при сне ≤7 ч медиана реакции медленнее на +${mLow - mGood} мс (${mLow} против ${mGood} мс).`;
      }
    }
    return `Медиана скорости по ${pool.length} замерам: ${med} мс. Сделай замеры при разном сне (<7 ч и 7–8+ ч), чтобы увидеть разницу.`;
  }

  function renderBannerArtMini(artId) {
    const art = artId ? (DATA.artGallery || []).find((a) => a.id === artId) : null;
    if (!art) return `<div class="duel-mini-art empty">Без баннера</div>`;
    return `<div class="duel-mini-art" style="background-image:url('${safeCssUrl(art.img)}');"><span>${escapeHtml(art.title)}</span></div>`;
  }

  function renderMedalSvg(ym, unlocked, size) {
    const meta = formatMedalMeta(ym);
    const sz = size || 126;
    const strokeMain = unlocked ? "#F5B041" : "#6B6F7A";
    const strokeSoft = unlocked ? "rgba(245,176,65,0.45)" : "rgba(107,111,122,0.32)";
    const fillCore = unlocked ? "url(#medalGoldBg)" : "#161922";
    const textMain = unlocked ? "#FFF3D2" : "#8E93A1";
    const textSub = unlocked ? "#F5B041" : "#6B6F7A";
    const leafCol = unlocked ? "#E5A93C" : "#555A66";
    const leaves = [-62, -44, -26, -8, 10, 28, 46].map((deg) => {
      return `
        <ellipse cx="22" cy="64" rx="5.2" ry="9.5" fill="${leafCol}" opacity="${unlocked ? "0.92" : "0.55"}" transform="rotate(${deg} 64 64) rotate(-28 22 64)"/>
        <ellipse cx="106" cy="64" rx="5.2" ry="9.5" fill="${leafCol}" opacity="${unlocked ? "0.92" : "0.55"}" transform="rotate(${-deg} 64 64) rotate(28 106 64)"/>
      `;
    }).join("");
    return `
      <svg class="medal-svg ${unlocked ? "unlocked" : "locked"}" viewBox="0 0 128 128" width="${sz}" height="${sz}" aria-hidden="true">
        <defs>
          <radialGradient id="medalGoldBg" cx="50%" cy="35%" r="65%">
            <stop offset="0%" stop-color="#3B2D14"/>
            <stop offset="100%" stop-color="#19150E"/>
          </radialGradient>
        </defs>
        ${leaves}
        <circle cx="64" cy="64" r="39" fill="${fillCore}" stroke="${strokeMain}" stroke-width="2.6"/>
        <circle cx="64" cy="64" r="33" fill="none" stroke="${strokeSoft}" stroke-width="1.2" stroke-dasharray="2.5 2.5"/>
        <text x="64" y="61" text-anchor="middle" fill="${textMain}" font-family="Georgia, serif" font-size="22" font-weight="700" letter-spacing="1">${meta.roman}</text>
        <text x="64" y="79" text-anchor="middle" fill="${textSub}" font-family="monospace" font-size="10.5" font-weight="800" letter-spacing="1.4">${meta.year}</text>
      </svg>
    `;
  }

  function renderQuestsTab() {
    ensureDailyQuest();
    ensureMonthlyQuests();
    const sum = getDailyQuestsSummary();
    const c = state.streakContract;
    const todayDone = state.lastDailyDate === todayKey();
    const galleryLen = (DATA.artGallery || []).length;
    const allArtUnlocked = getOwnedArtCount() >= galleryLen;

    const ym = currentMonthKey();
    const monthMeta = formatMedalMeta(ym);
    const monthCount = state.monthlyQuests && state.monthlyQuests.ym === ym ? (state.monthlyQuests.count || 0) : 0;
    const hasCurrentMedal = (state.medals || []).includes(ym);
    const monthPct = Math.min(100, Math.round((monthCount / MEDAL_TARGET) * 100));
    const daysLeft = daysLeftInMonth();

    const segHtml = [0, 1, 2].map((i) => `<span class="chest-seg ${i < sum.doneCount ? "filled" : ""}"></span>`).join("");

    const wagerBody = (() => {
      if (c && c.status === "failed") {
        return `
          <div class="wager-status-block failed">
            <div class="wager-status-title">Пари сорвано · ставка сгорела</div>
            <p class="wager-sub">Серия оборвалась на ${c.progressDays} из ${c.targetDays} дн. (−${c.stake} ✦).</p>
            <button class="btn-secondary" id="btnContractDismiss" type="button" style="min-height:42px;">Понятно</button>
          </div>
        `;
      }
      if (c && c.status === "completed") {
        return `
          <div class="wager-status-block completed">
            <div class="wager-status-title">Пари выполнено · ${c.targetDays} / ${c.targetDays} дн.</div>
            <p class="wager-sub">Дисциплина сработала — забирай выигрыш.</p>
            <button class="btn-primary ok-btn" id="btnContractClaim" type="button">Забрать +${c.reward} ✦</button>
          </div>
        `;
      }
      if (c && c.status === "active") {
        const nextDayNum = Math.min(c.targetDays, c.progressDays + 1);
        const countedToday = c.lastCountedDate === todayKey();
        const segs = Array.from({ length: c.targetDays }, (_, i) => {
          const dayNum = i + 1;
          const isDone = dayNum <= c.progressDays;
          const isNext = !countedToday && dayNum === nextDayNum;
          return `<span class="wager-seg ${isDone ? "done" : isNext ? "next" : ""}">${isDone ? "✓" : dayNum}</span>`;
        }).join("");
        return `
          <div class="wager-active-head">
            <span>Ставка <strong>${c.stake} ✦</strong> → Награда <strong class="gold">${c.reward} ✦</strong></span>
            <span class="wager-active-cnt">${c.progressDays} / ${c.targetDays}</span>
          </div>
          <div class="wager-segments ${c.targetDays === 14 ? "is-14" : "is-7"}" aria-label="Прогресс пари ${c.progressDays} из ${c.targetDays} дней">${segs}</div>
          <div class="wager-foot-note">
            ${countedToday
              ? `День ${c.progressDays} из ${c.targetDays} засчитан ✓ · Продолжай завтра`
              : `Закрой 1 зачётный урок сегодня, чтобы засчитать день ${nextDayNum}`}
          </div>
        `;
      }
      return `
        <div class="wager-grid">
          <div class="wager-opt">
            <div class="wager-opt-days">7 дней</div>
            <div class="wager-opt-meta">Ставка 30 ✦ → <strong>90 ✦</strong></div>
            <button type="button" class="wager-opt-btn" id="btnStartContract7" ${state.sparks >= 30 ? "" : "disabled"}>
              ${state.sparks >= 30 ? "Поставить 30 ✦" : `Нужно ещё ${30 - state.sparks} ✦`}
            </button>
          </div>
          <div class="wager-opt">
            <div class="wager-opt-days">14 дней</div>
            <div class="wager-opt-meta">Ставка 50 ✦ → <strong>180 ✦</strong></div>
            <button type="button" class="wager-opt-btn" id="btnStartContract14" ${state.sparks >= 50 ? "" : "disabled"}>
              ${state.sparks >= 50 ? "Поставить 50 ✦" : `Нужно ещё ${50 - state.sparks} ✦`}
            </button>
          </div>
        </div>
        ${todayDone ? `<div class="wager-foot-note">Сегодняшний день уже закрыт — сразу засчитается как&nbsp;1&#8209;й.</div>` : ""}
      `;
    })();

    const questsPaneHtml = `
      <section class="card q-section-card">
        <div class="dq-header">
          <span class="dq-title">КВЕСТЫ ДНЯ</span>
          <span class="dq-timer">до 00:00 · <span id="questTimerVal">${formatMidnightCountdown()}</span></span>
        </div>

        <div class="chest-progress-row">
          <div class="chest-progress-left">
            <div class="chest-seg-track" aria-label="Выполнено ${sum.doneCount} из 3 квестов">${segHtml}</div>
            <div class="chest-seg-caption">
              ${sum.chestClaimed
                ? "✓ Сундук дня открыт · возвращайся завтра"
                : allArtUnlocked
                  ? "Выполни все 3 задания — получишь +40 ✦ за полную коллекцию"
                  : "Выполни все 3 задания, чтобы открыть Сундук дня (картина + 15–25 ✦)"}
            </div>
          </div>
          <div class="chest-track-icon ${sum.chestReady ? "ready" : sum.chestClaimed ? "claimed" : ""}" aria-hidden="true">
            ${nodeIconSvg(sum.chestClaimed ? "check" : "chest")}
          </div>
        </div>

        <div class="dq-clean-list">
          ${sum.items.map((q) => {
            const pct = Math.min(100, Math.round((q.cur / Math.max(1, q.target)) * 100));
            return `
              <div class="dq-clean-row ${q.done ? "is-done" : ""}">
                <div class="dq-clean-main">
                  <div class="dq-clean-title">${q.title}</div>
                  <div class="dq-clean-bar"><div class="dq-clean-fill ${q.done ? "done" : ""}" style="width:${pct}%;"></div></div>
                </div>
                <div class="dq-clean-side">
                  ${q.done ? `<span class="dq-check-mark" aria-label="Выполнено">✓</span>` : `<span class="dq-clean-cnt">${q.cur}/${q.target}</span>`}
                </div>
              </div>
            `;
          }).join("")}
        </div>

        ${sum.chestReady ? `
          <button type="button" class="btn-primary chest-open-cta" id="btnDailyChest">Открыть Сундук дня</button>
        ` : ""}
      </section>

      <section class="card q-section-card">
        <div class="dq-header">
          <span class="dq-title">ПАРИ НА СЕРИЮ</span>
          ${(!c || c.status !== "active") ? `<span class="wager-bal-chip">✦ ${state.sparks}</span>` : ""}
        </div>
        <p class="wager-sub">Поставь Искры на свою дисциплину. Выдержи серию — заберёшь ×3, сорвёшь — ставка сгорит.</p>
        ${wagerBody}
      </section>
    `;

    const medalsPaneHtml = `
      <section class="card medal-hero-card">
        <div class="medal-hero-kicker">${monthMeta.shortLabel}</div>
        <div class="medal-hero-art">
          ${renderMedalSvg(ym, hasCurrentMedal, 146)}
        </div>
        <h2 class="medal-hero-title">${monthMeta.title}</h2>
        ${hasCurrentMedal
          ? `<span class="medal-earned-badge">Получена ✓</span>`
          : `
            <div class="medal-prog-wrap">
              <div class="medal-prog-top">
                <span>Выполнено квестов</span>
                <strong>${Math.min(MEDAL_TARGET, monthCount)} / ${MEDAL_TARGET}</strong>
              </div>
              <div class="xp-track"><div class="xp-fill" style="width:${monthPct}%;background:var(--gold);"></div></div>
              <div class="medal-days-left">До конца месяца: ${daysLeft} ${pluralRu(daysLeft, "день", "дня", "дней")}</div>
            </div>
          `}
      </section>

      <section class="card">
        <div class="section-head" style="margin-top:0;margin-bottom:10px;">
          <h3 class="section-title">Коллекция медалей</h3>
          <span class="section-meta">${(state.medals || []).length}</span>
        </div>
        ${(state.medals || []).length ? `
          <div class="medal-shelf">
            ${(state.medals || []).slice().reverse().map((mYm) => {
              const mm = formatMedalMeta(mYm);
              return `
                <div class="medal-shelf-item">
                  ${renderMedalSvg(mYm, true, 78)}
                  <span class="medal-shelf-title">${mm.title}</span>
                  <span class="medal-shelf-sub">${mm.shortLabel}</span>
                </div>
              `;
            }).join("")}
          </div>
        ` : `
          <p class="medal-empty-note">Здесь будут храниться твои медали по месяцам. Выполни 20 квестов в этом месяце, чтобы открыть первую.</p>
        `}
      </section>
    `;

    return `
      <div class="q-seg-switch" role="tablist" aria-label="Раздел заданий">
        <button type="button" class="q-seg-btn ${questsSubTab === "quests" ? "active" : ""}" data-qsub="quests" role="tab" aria-selected="${questsSubTab === "quests"}">Квесты</button>
        <button type="button" class="q-seg-btn ${questsSubTab === "medals" ? "active" : ""}" data-qsub="medals" role="tab" aria-selected="${questsSubTab === "medals"}">
          Медали${state.unseenMedal ? `<span class="q-seg-dot" aria-hidden="true"></span>` : ""}
        </button>
      </div>
      ${questsSubTab === "medals" ? medalsPaneHtml : questsPaneHtml}
    `;
  }

  function ensureMarketShowcase() {
    if (!state.market || typeof state.market !== "object") {
      state.market = normalizeMarketState({});
    }
    const curSlot = Math.floor(Date.now() / MARKET_SLOT_MS);
    if (state.market.showcaseSlot !== curSlot || !state.market.showcaseSeed) {
      state.market.showcaseSlot = curSlot;
      state.market.showcaseSeed = ((curSlot * 2654435761) ^ 0x5f3759df) >>> 0 || 1;
      state.market.showcaseBought = [];
      saveState();
    }
    return state.market;
  }

  let _renderedShowcase = null;

  function buildMarketShowcaseLots() {
    const mk = ensureMarketShowcase();
    const rngObj = { s: mk.showcaseSeed || 1 };
    const rng = () => seededRand(rngObj);
    const used = new Set();
    const boughtSet = new Set(mk.showcaseBought || []);
    const out = [];
    for (let i = 0; i < 8; i++) {
      const art = rollArtByWeights("market", used, rng);
      if (!art) break;
      used.add(art.id);
      const rm = getArtRarityMeta(art);
      const mult = 0.75 + rng() * 0.55;
      const rawPrice = rm.basePrice * mult;
      const price = Math.max(10, Math.round(rawPrice / 5) * 5);
      out.push({
        slot: mk.showcaseSlot,
        seed: mk.showcaseSeed,
        slotIdx: i,
        art,
        rm,
        price,
        basePrice: rm.basePrice,
        bought: boughtSet.has(i)
      });
    }
    return out;
  }

  function formatMarketSlotCountdown() {
    const nextMs = (Math.floor(Date.now() / MARKET_SLOT_MS) + 1) * MARKET_SLOT_MS;
    const remSec = Math.max(0, Math.floor((nextMs - Date.now()) / 1000));
    const h = Math.floor(remSec / 3600);
    const m = Math.floor((remSec % 3600) / 60);
    return `${String(h).padStart(2, "0")} ч ${String(m).padStart(2, "0")} м`;
  }

  function formatLotCountdown(expiresAt) {
    const remSec = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
    if (remSec <= 0) return "меньше 1 м";
    const h = Math.floor(remSec / 3600);
    const m = Math.ceil((remSec % 3600) / 60);
    if (h > 0) return `${h} ч ${m} м`;
    return `${m} м`;
  }

  function calcMarketFee(price) {
    return Math.max(1, Math.ceil(price * MARKET_FEE_RATE));
  }

  function getMarketDemandMeta(ratio) {
    if (ratio <= 0.85) {
      return { label: "Высокий спрос · уйдёт быстро", color: "var(--ok)", prob: 0.95, tMin: 0.10, tMax: 0.35 };
    }
    if (ratio <= 1.05) {
      return { label: "Рыночная цена · хороший шанс", color: "var(--gold)", prob: 0.80, tMin: 0.25, tMax: 0.75 };
    }
    if (ratio <= 1.25) {
      return { label: "Выше рынка · продаётся редко", color: "#EB8A42", prob: 0.40, tMin: 0.55, tMax: 0.95 };
    }
    return { label: "Очень дорого · почти не берут", color: "var(--err)", prob: 0.10, tMin: 0.75, tMax: 0.98 };
  }

  function renderMarketPaneHtml() {
    syncMarketLots();
    const mk = ensureMarketShowcase();
    const gallery = DATA.artGallery || [];
    const lotAlert = hasMarketBadgeAlert();
    const lots = mk.lots || [];
    const freeRefreshAvail = mk.lastFreeRefresh !== todayKey();
    const canBuyPack = (state.sparks || 0) >= MUSEUM_PACK_COST;

    let bodyHtml = "";
    if (marketSubTab === "showcase") {
      const showcase = buildMarketShowcaseLots();
      _renderedShowcase = { slot: mk.showcaseSlot, seed: mk.showcaseSeed, items: showcase };
      bodyHtml = `
        <section class="market-pack-card">
          <div class="market-pack-info">
            <div class="market-pack-title">Музейный пак</div>
            <div class="market-pack-sub">Повышенный шанс: Редкая 43% · Эпик 24% · Шедевр 8%</div>
          </div>
          <button type="button" class="btn-primary market-pack-btn ${canBuyPack ? "" : "muted-btn"}" id="btnBuyMuseumPack" ${canBuyPack ? "" : "disabled"}>
            Открыть · ${MUSEUM_PACK_COST} ✦
          </button>
        </section>

        <section class="card">
          <div class="market-showcase-head">
            <div class="market-showcase-title-wrap">
              <span class="market-kicker">ВИТРИНА</span>
              <span class="market-timer">Обновление: <strong id="marketTimerVal">${formatMarketSlotCountdown()}</strong></span>
            </div>
            <button type="button" class="market-refresh-btn ${freeRefreshAvail ? "" : "is-used"}" id="btnMarketRefresh" ${freeRefreshAvail ? "" : "disabled"}>
              ${freeRefreshAvail ? "↻ Обновить" : "Обновлено сегодня"}
            </button>
          </div>
          <div class="market-grid">
            ${showcase.map((item) => {
              const ownedQty = getArtQty(item.art.id);
              const isHighlighted = highlightArtId && highlightArtId === item.art.id;
              return `
                <button type="button" class="market-lot-card art-img-wrap is-loading ${item.bought ? "is-bought" : ""} ${isHighlighted ? "is-highlighted" : ""}" data-buy-slot="${item.slotIdx}" ${item.bought ? "disabled" : ""}>
                  <div class="market-lot-media">
                    <img class="art-fade-img" src="${artThumbUrl(item.art)}" data-fallback-src="${item.art.img}" alt="${escapeHtml(item.art.title)}" loading="lazy" decoding="async" />
                    ${ownedQty > 0 ? `<span class="market-owned-tag">×${ownedQty}</span>` : ""}
                  </div>
                  <div class="market-lot-meta">
                    <span class="market-lot-title">${escapeHtml(item.art.title)}</span>
                    <span class="market-lot-sub-row">
                      <span class="metal-label" style="--mc:${item.rm.color};"><span class="metal-dot" aria-hidden="true"></span>${item.rm.label}</span>
                      <span class="market-lot-price ${item.bought ? "bought" : ""}">${item.bought ? "Куплено ✓" : `${item.price} ✦`}</span>
                    </span>
                  </div>
                </button>
              `;
            }).join("")}
          </div>
        </section>
      `;
    } else if (marketSubTab === "lots") {
      bodyHtml = `
        <section class="card">
          <div class="section-head" style="margin-top:0;margin-bottom:10px;">
            <h3 class="section-title">Мои лоты</h3>
            <span class="section-meta">${lots.length} / ${MARKET_MAX_LOTS}</span>
          </div>
          ${lots.length ? `
            <div class="my-lots-list">
              ${lots.map((lot) => {
                const art = gallery.find((a) => a.id === lot.artId);
                if (!art) return "";
                const rm = getArtRarityMeta(art);
                const statusClass = lot.status === "sold" ? "is-sold" : (lot.status === "expired" ? "is-expired" : "is-active");
                return `
                  <div class="my-lot-row ${statusClass}">
                    <div class="my-lot-thumb art-img-wrap is-loading">
                      <img class="art-fade-img" src="${artThumbUrl(art)}" data-fallback-src="${art.img}" alt="${escapeHtml(art.title)}" loading="lazy" decoding="async" />
                    </div>
                    <div class="my-lot-info">
                      <div class="my-lot-head">
                        <span class="my-lot-title">${escapeHtml(art.title)}</span>
                        <span class="my-lot-price">${lot.price} ✦</span>
                      </div>
                      <div class="my-lot-meta-line">
                        <span class="metal-label" style="--mc:${rm.color};"><span class="metal-dot" aria-hidden="true"></span>${rm.label}</span>
                        ${lot.status === "active"
                          ? `<span class="lot-status-txt">На торгах · осталось <strong data-lot-exp="${lot.expiresAt}">${formatLotCountdown(lot.expiresAt)}</strong></span>`
                          : (lot.status === "sold"
                              ? `<span class="lot-sold-txt">Куплено коллекционером ✓</span>`
                              : `<span class="lot-exp-txt">Срок вышел · не куплено</span>`)}
                      </div>
                      ${lot.status === "sold" ? `
                        <button type="button" class="btn-primary lot-action-btn" data-claim-lot="${escapeHtml(lot.id)}">Забрать +${lot.payout} ✦</button>
                      ` : (lot.status === "expired" ? `
                        <button type="button" class="btn-secondary lot-action-btn" data-return-lot="${escapeHtml(lot.id)}">Вернуть в коллекцию</button>
                      ` : "")}
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          ` : `
            <p class="market-empty-note">Активных лотов пока нет. Выставь картину во вкладке «Продать» — коллекционеры раскупают выгодные предложения.</p>
          `}
        </section>
      `;
    } else {
      const rarityRank = (a) => getArtRarityMeta(a).order;
      const ownedArts = gallery
        .filter((a) => hasArt(a.id))
        .sort((a, b) => rarityRank(b) - rarityRank(a));
      bodyHtml = `
        <section class="card">
          <div class="section-head" style="margin-top:0;margin-bottom:10px;">
            <h3 class="section-title">Выбери картину для продажи</h3>
            <span class="section-meta">${lots.length} / ${MARKET_MAX_LOTS} слотов</span>
          </div>
          ${ownedArts.length ? `
            <div class="gallery-grid">
              ${ownedArts.map((art) => {
                const qty = getArtQty(art.id);
                const rm = getArtRarityMeta(art);
                const isBanner = state.equippedBanner === art.id;
                return `
                  <button type="button" class="art-tile art-img-wrap is-loading ${isBanner ? "equipped" : ""}" data-sell-art="${art.id}">
                    <img class="art-fade-img" src="${artThumbUrl(art)}" data-fallback-src="${art.img}" alt="${escapeHtml(art.title)}" loading="lazy" decoding="async" />
                    ${isBanner ? `<span class="art-equipped-badge">БАННЕР</span>` : ""}
                    ${qty > 1 ? `<span class="art-qty-badge">×${qty}</span>` : ""}
                    <span class="art-tile-cap">${escapeHtml(art.title)}</span>
                  </button>
                `;
              }).join("")}
            </div>
          ` : `
            <p class="market-empty-note">У тебя пока нет картин для продажи.</p>
          `}
        </section>
      `;
    }

    return `
      <div class="market-sub-nav" role="tablist" aria-label="Раздел рынка">
        <button type="button" class="market-sub-btn ${marketSubTab === "showcase" ? "active" : ""}" data-msub="showcase" role="tab" aria-selected="${marketSubTab === "showcase"}">Витрина</button>
        <button type="button" class="market-sub-btn ${marketSubTab === "lots" ? "active" : ""}" data-msub="lots" role="tab" aria-selected="${marketSubTab === "lots"}">
          Мои лоты${lots.length ? ` (${lots.length})` : ""}${lotAlert ? `<span class="q-seg-dot" aria-hidden="true"></span>` : ""}
        </button>
        <button type="button" class="market-sub-btn ${marketSubTab === "sell" ? "active" : ""}" data-msub="sell" role="tab" aria-selected="${marketSubTab === "sell"}">Продать</button>
      </div>
      ${bodyHtml}
    `;
  }

  function renderProfileTab() {
    syncMarketLots();
    const gallery = DATA.artGallery || [];
    const unlockedCount = getOwnedArtCount();
    const ov = getOverallLevelInfo();
    const user = getTelegramUserProfile();
    const activeFrameId = getActiveAvatarFrameId(ov.level);
    const bannerArt = state.equippedBanner && hasArt(state.equippedBanner)
      ? gallery.find((a) => a.id === state.equippedBanner)
      : null;
    const medalsCount = (state.medals || []).length;
    const marketAlert = hasMarketBadgeAlert();

    const rarityRank = (art) => getArtRarityMeta(art).order;
    const unlockedList = gallery
      .filter((art) => hasArt(art.id))
      .sort((a, b) => rarityRank(b) - rarityRank(a));
    const lockedList = gallery
      .filter((art) => !hasArt(art.id))
      .sort((a, b) => rarityRank(b) - rarityRank(a));
    const lockedAllCount = lockedList.length;
    const targetLocked = unlockedCount % 2 === 0 ? 4 : 3;
    const visibleGallery = galleryExpanded
      ? unlockedList.concat(lockedList)
      : unlockedList.concat(lockedList.slice(0, targetLocked));

    const collectionPaneHtml = `
      <section class="card">
        <div class="section-head gallery-head-row">
          <div class="gallery-title-group">
            <h3 class="section-title">Галерея коллекции</h3>
            <button type="button" class="gallery-help-btn ${galleryHelpOpen ? "active" : ""}" id="btnGalleryHelp" aria-label="Как открывать картины" aria-expanded="${galleryHelpOpen}">?</button>
          </div>
          <span class="section-meta">${unlockedCount} / ${gallery.length}</span>
        </div>
        ${galleryHelpOpen ? `
          <p class="gallery-help-note">Картины бывают 4 редкостей (Обычная, Редкая, Эпическая, Шедевр). Выпадают в сундуках, Музейном паке и продаются на Рынке. Дубликаты ×2+ можно выгодно продать.</p>
        ` : ""}
        <div class="gallery-grid">
          ${visibleGallery.map((art) => {
            const qty = getArtQty(art.id);
            const has = qty >= 1;
            const rm = getArtRarityMeta(art);
            const isEquipped = has && state.equippedBanner === art.id;
            if (!has) {
              return `
                <button type="button" class="art-tile locked" data-locked-art="${art.id}">
                  ${nodeIconSvg("lock")}
                  <span class="art-locked-title">${escapeHtml(art.title)}</span>
                </button>
              `;
            }
            return `
              <button type="button" class="art-tile art-img-wrap is-loading ${isEquipped ? "equipped" : ""}" data-art="${art.id}">
                <img class="art-fade-img" src="${artThumbUrl(art)}" data-fallback-src="${art.img}" alt="${escapeHtml(art.title)}" loading="lazy" decoding="async" />
                ${isEquipped ? `<span class="art-equipped-badge">БАННЕР</span>` : ""}
                ${qty > 1 ? `<span class="art-qty-badge">×${qty}</span>` : ""}
                <span class="art-tile-cap">${escapeHtml(art.title)}</span>
              </button>
            `;
          }).join("")}
        </div>
        ${lockedAllCount > targetLocked ? `
          <button type="button" class="btn-secondary" id="btnToggleGallery" style="margin-top:10px;">
            ${galleryExpanded ? "Свернуть" : `Показать всю коллекцию (${gallery.length})`}
          </button>
        ` : ""}
      </section>
    `;

    return `
      <section class="profile-hero ${bannerArt ? "has-banner" : "no-banner"}">
        <div class="profile-banner-layer ${bannerArt ? "art-img-wrap is-loading" : "is-empty"}">
          ${bannerArt ? `<img class="profile-banner-img art-fade-img" src="${bannerArt.img}" alt="${escapeHtml(bannerArt.title)}" decoding="async" fetchpriority="high" />` : ""}
          <div class="profile-banner-fade" aria-hidden="true"></div>
          <div class="profile-banner-actions">
            <button type="button" class="profile-glass-btn" id="btnSelectBanner" aria-label="${bannerArt ? "Сменить баннер" : "Выбрать баннер"}" title="${bannerArt ? "Сменить баннер" : "Выбрать баннер"}">
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="3"></rect>
                <circle cx="8.8" cy="9.5" r="1.6"></circle>
                <path d="M21 15l-4.5-4.5L7 20"></path>
              </svg>
            </button>
            <button type="button" class="profile-glass-btn" id="btnProfileSettings" aria-label="Настройки" title="Настройки">
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="3"></circle>
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
              </svg>
            </button>
          </div>
        </div>

        <div class="profile-id-panel">
          <div class="profile-id-top">
            <button type="button" class="profile-avatar-v2 profile-avatar-btn ${activeFrameId}" id="btnAvatarFrame" aria-label="Сменить рамку профиля" title="Рамки профиля">
              ${user.photoUrl
                ? `<img class="profile-avatar-img" src="${escapeHtml(user.photoUrl)}" alt="${escapeHtml(user.name)}" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='grid';" /><span class="profile-avatar-fallback" style="display:none;">${escapeHtml(user.initial)}</span>`
                : `<span class="profile-avatar-fallback">${escapeHtml(user.initial)}</span>`}
              ${renderAvatarFrameAccentHtml(activeFrameId)}
              <span class="profile-avatar-hint" aria-hidden="true">
                <svg viewBox="0 0 16 16" width="9" height="9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 5.5v-3h3M10.5 2.5h3v3M13.5 10.5v3h-3M5.5 13.5h-3v-3"/></svg>
              </span>
            </button>
            <div class="profile-id-info">
              <div class="profile-name-row">
                <span class="profile-name-v2">${escapeHtml(user.name)}</span>
                <span class="profile-lvl-pill">УР. ${ov.level}</span>
                ${medalsCount > 0 ? `
                  <button type="button" class="profile-medal-chip" id="btnProfileMedals" aria-label="Открыть медали">
                    <span class="pmc-dot" aria-hidden="true"></span>${medalsCount}
                  </button>
                ` : ""}
              </div>
              <div class="profile-sub-banner ${bannerArt ? "" : "is-muted"}">${bannerArt ? escapeHtml(bannerArt.title) : "Баннер не выбран"}</div>
            </div>
          </div>

          <div class="profile-xp-v2">
            <div class="profile-xp-track"><div class="profile-xp-fill" style="width:${ov.pct}%;"></div></div>
            <span class="profile-xp-num">${ov.cur} / ${ov.need} XP</span>
          </div>

          <div class="profile-status-strip">
            <div class="pss-cell">
              <span class="pss-val" style="color:var(--ok);">${unlockedCount}/${gallery.length}</span>
              <span class="pss-lbl">Картин</span>
            </div>
            <div class="pss-sep" aria-hidden="true"></div>
            <div class="pss-cell">
              <span class="pss-val" style="color:var(--gold);">${state.campaign.perfect.length}</span>
              <span class="pss-lbl">Идеально 👑</span>
            </div>
            <div class="pss-sep" aria-hidden="true"></div>
            <button type="button" class="pss-cell pss-btn" id="btnProfileMedalsStrip">
              <span class="pss-val" style="color:var(--gold);">${medalsCount}</span>
              <span class="pss-lbl">Медалей</span>
            </button>
          </div>
        </div>
      </section>

      <div class="q-seg-switch" role="tablist" aria-label="Раздел профиля">
        <button type="button" class="q-seg-btn ${profileSubTab === "collection" ? "active" : ""}" data-psub="collection" role="tab" aria-selected="${profileSubTab === "collection"}">Коллекция</button>
        <button type="button" class="q-seg-btn ${profileSubTab === "market" ? "active" : ""}" data-psub="market" role="tab" aria-selected="${profileSubTab === "market"}">
          Рынок${marketAlert ? `<span class="q-seg-dot" aria-hidden="true"></span>` : ""}
        </button>
      </div>

      ${profileSubTab === "market" ? renderMarketPaneHtml() : collectionPaneHtml}
    `;
  }

  function renderProgressTab() {
    const notes = DATA.scienceNotes.filter((n) => scienceFilter === "all" || n.category === scienceFilter);
    const gallery = DATA.artGallery || [];
    const unlockedCount = getOwnedArtCount();
    const freezeCost = 30;
    const slotCost = 50;
    const maxProgs = getMaxPrograms();
    const canBuyFreeze = state.sparks >= freezeCost && state.freezes < 2;
    const canBuySlot = state.sparks >= slotCost && (state.extraProgSlots || 0) < 3;

    return `
      <section class="card">
        <div class="kpi-trio">
          <div class="kpi-cell">
            <div class="kpi-val" style="color:var(--accent);">${totalXp(state)}</div>
            <div class="kpi-lbl">Всего XP</div>
          </div>
          <div class="kpi-cell">
            <div class="kpi-val" style="color:var(--gold);">${state.campaign.perfect.length}</div>
            <div class="kpi-lbl">Идеально 👑</div>
          </div>
          <div class="kpi-cell">
            <div class="kpi-val" style="color:var(--ok);">${unlockedCount}/${gallery.length}</div>
            <div class="kpi-lbl">Картин</div>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="section-head" style="margin-top:0;">
          <h3 class="section-title">Профиль навыков</h3>
          <span class="section-meta">по уровням треков</span>
        </div>
        ${renderRadarSvg()}
        ${(() => {
          const mCount = Array.isArray(state.mistakeBank) ? state.mistakeBank.length : 0;
          const weak = getWeakestAxis();
          return `
            <div class="radar-actions-grid ${mCount ? "two-col" : "single-col"}">
              ${mCount ? `
                <button class="btn-secondary radar-act-btn has-mistakes" id="btnMistakeReview" type="button">
                  Разобрать ошибки (${mCount})
                </button>
              ` : ""}
              <button class="btn-secondary radar-act-btn weak-btn" id="btnWeakAxisDrill" type="button" data-weak-axis="${weak.key}">
                Подтянуть: ${weak.label} →
              </button>
            </div>
          `;
        })()}
        <button class="btn-secondary" id="btnShareResult" type="button" style="margin-top:8px;">Поделиться результатом</button>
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
        <button type="button" id="btnOpenCheckin" class="btn-secondary" style="margin-top:10px;padding:9px 12px;font-size:12.5px;">
          Сон (${state.checkin.sleepBucket} ч) · Экран (${state.checkin.screenBucket} ч) — изменить
        </button>
      </section>

      <section class="card">
        <div class="section-head" style="margin-top:0;margin-bottom:10px;">
          <h3 class="section-title">Магазин и защита серии</h3>
          <span class="section-meta">✦ ${state.sparks} · ❄ ${state.freezes}/2</span>
        </div>
        <p style="font-size:12.5px;color:var(--text-2);margin:0 0 10px;line-height:1.42;">
          Заморозка спасает серию при пропуске дня. А ещё за Искры можно расширить слоты программ или досрочно открыть любую картину в «Профиле».
        </p>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <button class="btn-secondary" id="btnBuyFreeze" type="button" ${canBuyFreeze ? "" : "disabled"}>
            ${state.freezes >= 2 ? "Заморозка: максимум (2 / 2 ❄)" : `Купить заморозку · ${freezeCost} ✦`}
          </button>
          <button class="btn-secondary" id="btnBuyExtraSlot" type="button" ${canBuySlot ? "" : "disabled"}>
            ${maxProgs >= 8 ? "Слоты программ: максимум (8 / 8)" : `+1 слот «Моих программ» (${maxProgs}/8) · ${slotCost} ✦`}
          </button>
        </div>
      </section>

      <section class="card">
        <div class="section-head" style="margin-top:0;margin-bottom:10px;">
          <h3 class="section-title">Личные рекорды тренажёров</h3>
          <span class="section-meta">Полигон</span>
        </div>
        <div class="records-grid">
          <div class="record-cell">
            <span class="record-lbl">Светлячок (1→N)</span>
            <strong class="record-val" style="color:var(--ice);">${state.records.corsiDirect ? `${state.records.corsiDirect} пл.` : "—"}</strong>
          </div>
          <div class="record-cell">
            <span class="record-lbl">Светлячок (N→1)</span>
            <strong class="record-val" style="color:var(--accent);">${state.records.corsiReverse ? `${state.records.corsiReverse} пл.` : "—"}</strong>
          </div>
          <div class="record-cell">
            <span class="record-lbl">Шульте 5×5</span>
            <strong class="record-val" style="color:var(--ok);">${state.records.schulte5Ms ? `${(state.records.schulte5Ms / 1000).toFixed(1)} с` : "—"}</strong>
          </div>
          <div class="record-cell">
            <span class="record-lbl">Горбов 4×4</span>
            <strong class="record-val">${state.records.gorbovMs ? `${(state.records.gorbovMs / 1000).toFixed(1)} с` : "—"}</strong>
          </div>
          <div class="record-cell">
            <span class="record-lbl">Струп</span>
            <strong class="record-val" style="color:var(--gold);">${state.records.stroopScore ? `${state.records.stroopScore} очк.` : "—"}</strong>
          </div>
          <div class="record-cell">
            <span class="record-lbl">Шульте 4×4</span>
            <strong class="record-val">${state.records.schulte4Ms ? `${(state.records.schulte4Ms / 1000).toFixed(1)} с` : "—"}</strong>
          </div>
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
    `;
  }

  // --- Bind Events ---
  function bindEvents() {
    document.querySelectorAll("[data-entry-goal]").forEach((btn) => {
      btn.onclick = () => {
        const gKey = btn.getAttribute("data-entry-goal");
        state.goal = gKey;
        state.goalDismissed = false;
        ensureStarterProgram(gKey);
        saveState();
        trackEvent("onboarding_goal", { goal: gKey });
        sfx("ok", 1);
        haptic("success");
        showToast("Программа собрана во вкладке «Полигон»!");
        render();
      };
    });

    const entrySkipBtn = document.getElementById("btnEntryGoalSkip");
    if (entrySkipBtn) {
      entrySkipBtn.onclick = () => {
        state.goalDismissed = true;
        saveState();
        sfx("tap");
        haptic("light");
        render();
      };
    }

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

    document.querySelectorAll("[data-select-mod]").forEach((btn) => {
      btn.onclick = () => {
        const m = parseInt(btn.getAttribute("data-select-mod"), 10);
        if (!m || m === state.activeModule) return;
        state.activeModule = m;
        shouldScrollActive = false;
        saveState();
        sfx("tap");
        haptic("light");
        render();
      };
    });

    const jumpBtn = document.getElementById("btnPlacementTest");
    if (jumpBtn) {
      jumpBtn.onclick = () => {
        const targetMod = parseInt(jumpBtn.getAttribute("data-jump-mod"), 10);
        sfx("tap");
        haptic("medium");
        launchPlacementTest(targetMod);
      };
    }

    const addProgHandler = () => {
      sfx("tap");
      haptic("light");
      const limit = getMaxPrograms();
      if ((state.programs || []).length >= limit) {
        showToast(limit < 8 ? `Лимит ${limit} программ — расширь слоты за ✦ в «Прогрессе».` : "Максимум 8 программ.");
        return;
      }
      openProgramBuilder(null);
    };
    const btnAddProg = document.getElementById("btnAddProgram");
    if (btnAddProg) btnAddProg.onclick = addProgHandler;
    const btnEmptyProg = document.getElementById("btnEmptyAddProgram");
    if (btnEmptyProg) btnEmptyProg.onclick = addProgHandler;

    document.querySelectorAll("[data-run-prog]").forEach((btn) => {
      btn.onclick = () => { sfx("tap"); haptic("medium"); launchProgram(btn.getAttribute("data-run-prog")); };
    });
    document.querySelectorAll("[data-edit-prog]").forEach((btn) => {
      btn.onclick = () => { sfx("tap"); haptic("light"); openProgramBuilder(btn.getAttribute("data-edit-prog")); };
    });

    const dailyChestBtn = document.getElementById("btnDailyChest");
    if (dailyChestBtn) {
      dailyChestBtn.onclick = () => {
        ensureDailyQuest();
        if (!getDailyQuestsSummary().chestReady) return;
        sfx("tap");
        haptic("medium");
        launchChestModal("daily", null);
      };
    }

    document.querySelectorAll("[data-qsub]").forEach((btn) => {
      btn.onclick = () => {
        const sub = btn.getAttribute("data-qsub");
        if (!sub || sub === questsSubTab) return;
        questsSubTab = sub;
        if (sub === "medals" && state.unseenMedal) {
          state.unseenMedal = "";
          saveState();
        }
        sfx("tap");
        haptic("light");
        render();
      };
    });

    const profMedalsBtn = document.getElementById("btnProfileMedals");
    if (profMedalsBtn) {
      profMedalsBtn.onclick = () => {
        sfx("tap");
        haptic("light");
        currentTab = "quests";
        questsSubTab = "medals";
        if (state.unseenMedal) {
          state.unseenMedal = "";
          saveState();
        }
        shouldScrollActive = false;
        render();
      };
    }

    document.querySelectorAll("[data-camp-id]").forEach((btn) => {
      btn.onclick = () => {
        if (btn.disabled) return;
        const id = btn.getAttribute("data-camp-id");
        const ch = parseInt(btn.getAttribute("data-camp-ch"), 10);
        const kind = btn.getAttribute("data-camp-kind");
        sfx("tap");
        haptic("medium");

        if (kind === "chest") launchChestModal("chapter", ch);
        else if (kind === "odd") launchOddOneOut(id);
        else if (kind === "antibait") launchAntiBait(id);
        else if (kind === "nback") launchNBack(id);
        else if (kind === "blitz") launchBlitz(id);
        else {
          const lessonTitle = btn.closest(".route-node-wrap").querySelector(".route-node-label").textContent;
          const runCampaignLesson = () => {
            const rounds = buildLessonRounds(ch, id);
            runMixedSession(`ГЛАВА ${ch}`, lessonTitle, rounds, (stats) => {
              if (stats.accPct < 60) {
                return {
                  passed: false,
                  failTag: "НУЖНО ДОЖАТЬ",
                  failSub: "Для зачёта урока на трассе нужно минимум 60% верных ответов.",
                  retryFn: runCampaignLesson
                };
              }
              return Object.assign({ passed: true }, completeCampaignLesson(id, stats.allClean && stats.correctCount === stats.totalSteps));
            });
          };
          runCampaignLesson();
        }
      };
    });

    document.querySelectorAll("[data-action]").forEach((el) => {
      el.onclick = () => {
        sfx("tap");
        haptic("medium");
        const act = el.getAttribute("data-action");
        if (act === "duel") openDuelHub();
        else if (act === "blitz") launchBlitz(null);
      };
    });

    document.querySelectorAll("[data-track]").forEach((el) => {
      el.onclick = () => {
        sfx("tap");
        haptic("medium");
        const t = el.getAttribute("data-track");
        if (t === "calc") {
          const sg = Math.random() < 0.65
            ? GEN.generateSliderGuess("sg-" + Date.now() + "-" + Math.random(), false)
            : pickUnseen(DATA.sliderGuessTasks.filter((x) => x.id !== "sg-1"), 1)[0];
          const genCalc = GEN.generateCalcScenario("gc-" + Date.now() + "-" + Math.random());
          const qs = pickUnseen(DATA.calcScenarios, 2);
          const rounds = [
            { kind: "slider-guess", track: "calc", label: `ИНТЕРАКТИВ 1/4 · ${sg.tag}`, item: sg },
            { kind: "quiz", track: "calc", label: `КЕЙС 2/4 · ${genCalc.tag}`, item: genCalc },
            ...qs.map((item, i) => ({ kind: "quiz", track: "calc", label: `КЕЙС ${i + 3}/4 · ${item.tag}`, item }))
          ];
          runMixedSession("ПОЛИГОН · РАСЧЁТ", "Деньги и шансы", rounds, null);
        } else if (t === "fact") {
          const cf = Math.random() < 0.7
            ? GEN.generateChartFix("cf-" + Date.now() + "-" + Math.random())
            : pickUnseen(DATA.chartFixTasks, 1)[0];
          const qs = pickUnseen(DATA.factScenarios, 3);
          const rounds = [
            { kind: "chart-fix", track: "fact", label: `ИНТЕРАКТИВ 1/4 · ${cf.tag}`, item: cf },
            ...qs.map((item, i) => ({ kind: "quiz", track: "fact", label: `КЕЙС ${i + 2}/4 · ${item.tag}`, item }))
          ];
          runMixedSession("ПОЛИГОН · ФАКТЫ", "Чистый факт", rounds, null);
        } else if (t === "speech") {
          const tt = pickUnseen(DATA.trimTextTasks, 1)[0];
          const qs = pickUnseen(DATA.speechScenarios, 3);
          const rounds = [
            { kind: "trim-text", track: "speech", label: `ИНТЕРАКТИВ 1/4 · ${tt.tag}`, item: tt },
            ...qs.map((item, i) => ({ kind: "quiz", track: "speech", label: `КЕЙС ${i + 2}/4 · ${item.tag}`, item }))
          ];
          runMixedSession("ПОЛИГОН · РЕЧЬ", "Точная мысль", rounds, null);
        } else if (t === "focus-menu") openFocusMenu();
        else if (t === "pvt-track") launchPVT(5);
        else if (t === "corsi") launchCorsi();
        else if (t === "stroop") launchStroopSwitch();
        else if (t === "schulte") launchSchulte();
      };
    });

    const checkinBtn = document.getElementById("btnOpenCheckin");
    if (checkinBtn) checkinBtn.onclick = () => { sfx("tap"); haptic("light"); openCheckinModal(); };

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

    const buySlotBtn = document.getElementById("btnBuyExtraSlot");
    if (buySlotBtn) {
      buySlotBtn.onclick = () => {
        if (state.sparks < 50 || (state.extraProgSlots || 0) >= 3) return;
        state.sparks -= 50;
        state.extraProgSlots = (state.extraProgSlots || 0) + 1;
        saveState();
        sfx("win");
        haptic("success");
        showToast(`Открыт слот программ (${getMaxPrograms()}/8)!`);
        render();
      };
    }

    const startContract = (targetDays, stake, reward) => {
      if (state.streakContract && state.streakContract.status === "active") return;
      if (state.sparks < stake) return;
      const today = todayKey();
      const alreadyDoneToday = state.lastDailyDate === today;
      state.sparks -= stake;
      state.streakContract = {
        targetDays,
        stake,
        reward,
        startedDate: today,
        progressDays: alreadyDoneToday ? 1 : 0,
        lastCountedDate: alreadyDoneToday ? today : "",
        status: "active"
      };
      saveState();
      sfx("win");
      haptic("success");
      showToast(`Пари на ${targetDays} дн. запущено!`);
      render();
    };
    const c7Btn = document.getElementById("btnStartContract7");
    if (c7Btn) c7Btn.onclick = () => startContract(7, 30, 90);
    const c14Btn = document.getElementById("btnStartContract14");
    if (c14Btn) c14Btn.onclick = () => startContract(14, 50, 180);

    const cClaimBtn = document.getElementById("btnContractClaim");
    if (cClaimBtn) {
      cClaimBtn.onclick = () => {
        if (!state.streakContract || state.streakContract.status !== "completed") return;
        const won = state.streakContract.reward;
        state.sparks = (state.sparks || 0) + won;
        state.streakContract = null;
        saveState();
        sfx("win");
        launchConfetti();
        haptic("success");
        showToast(`Пари выполнено! +${won} ✦`);
        render();
      };
    }

    const cDismissBtn = document.getElementById("btnContractDismiss");
    if (cDismissBtn) {
      cDismissBtn.onclick = () => {
        state.streakContract = null;
        saveState();
        sfx("tap");
        haptic("light");
        render();
      };
    }

    document.querySelectorAll("[data-art]").forEach((tile) => {
      const id = tile.getAttribute("data-art");
      const art = (DATA.artGallery || []).find((a) => a.id === id);
      tile.addEventListener("pointerdown", () => {
        if (art) preloadArtImage(art.img);
      }, { passive: true });
      tile.onclick = () => {
        if (art) { sfx("tap"); haptic("light"); openArtModal(art); }
      };
    });

    const galleryHelpBtn = document.getElementById("btnGalleryHelp");
    if (galleryHelpBtn) {
      galleryHelpBtn.onclick = () => {
        sfx("tap");
        haptic("light");
        galleryHelpOpen = !galleryHelpOpen;
        render();
      };
    }

    const profMedalsStrip = document.getElementById("btnProfileMedalsStrip");
    if (profMedalsStrip) {
      profMedalsStrip.onclick = () => {
        sfx("tap");
        haptic("light");
        currentTab = "quests";
        questsSubTab = "medals";
        if (state.unseenMedal) {
          state.unseenMedal = "";
          saveState();
        }
        shouldScrollActive = false;
        render();
      };
    }

    document.querySelectorAll("[data-locked-art]").forEach((tile) => {
      tile.onclick = () => {
        const id = tile.getAttribute("data-locked-art");
        const gallery = DATA.artGallery || [];
        const art = gallery.find((a) => a.id === id);
        if (art) {
          sfx("tap");
          haptic("light");
          openLockedArtUnlockModal(art);
        }
      };
    });

    const avatarFrameBtn = document.getElementById("btnAvatarFrame");
    if (avatarFrameBtn) {
      avatarFrameBtn.onclick = () => {
        sfx("tap");
        haptic("light");
        openAvatarFramesModal();
      };
    }

    document.querySelectorAll("[data-psub]").forEach((btn) => {
      btn.onclick = () => {
        const sub = btn.getAttribute("data-psub");
        if (sub === "collection" || sub === "market") {
          sfx("tap");
          haptic("light");
          profileSubTab = sub;
          if (sub === "market") highlightArtId = "";
          render();
        }
      };
    });

    document.querySelectorAll("[data-msub]").forEach((btn) => {
      btn.onclick = () => {
        const sub = btn.getAttribute("data-msub");
        if (sub === "showcase" || sub === "lots" || sub === "sell") {
          sfx("tap");
          haptic("light");
          marketSubTab = sub;
          highlightArtId = "";
          render();
        }
      };
    });

    const buyPackBtn = document.getElementById("btnBuyMuseumPack");
    if (buyPackBtn) {
      buyPackBtn.onclick = () => {
        if ((state.sparks || 0) < MUSEUM_PACK_COST) {
          showToast(`Не хватает ${MUSEUM_PACK_COST - (state.sparks || 0)} ✦`);
          return;
        }
        sfx("tap");
        haptic("medium");
        launchChestModal("pack", 0);
      };
    }

    const refreshMktBtn = document.getElementById("btnMarketRefresh");
    if (refreshMktBtn) {
      refreshMktBtn.onclick = () => {
        const mk = ensureMarketShowcase();
        const today = todayKey();
        if (mk.lastFreeRefresh === today) {
          showToast("Бесплатное обновление уже использовано сегодня");
          return;
        }
        mk.lastFreeRefresh = today;
        mk.showcaseSeed = ((mk.showcaseSeed * 1664525) + 1013904223 + (Date.now() & 0xffff)) >>> 0 || 7;
        mk.showcaseBought = [];
        highlightArtId = "";
        saveState();
        sfx("tap");
        haptic("light");
        showToast("Витрина обновлена!");
        render();
      };
    }

    document.querySelectorAll("[data-buy-slot]").forEach((card) => {
      card.onclick = () => {
        const slotIdx = Number(card.getAttribute("data-buy-slot"));
        const mk = ensureMarketShowcase();
        if (!_renderedShowcase || _renderedShowcase.slot !== mk.showcaseSlot || _renderedShowcase.seed !== mk.showcaseSeed) {
          showToast("Витрина обновилась — смотри новые лоты");
          render();
          return;
        }
        const item = _renderedShowcase.items.find((x) => x.slotIdx === slotIdx);
        if (item && !item.bought && !mk.showcaseBought.includes(slotIdx)) {
          sfx("tap");
          haptic("light");
          openMarketBuyModal(item);
        }
      };
    });

    document.querySelectorAll("[data-sell-art]").forEach((card) => {
      card.onclick = () => {
        const artId = card.getAttribute("data-sell-art");
        const art = (DATA.artGallery || []).find((a) => a.id === artId);
        if (art && hasArt(art.id)) {
          sfx("tap");
          haptic("light");
          openMarketSellModal(art);
        }
      };
    });

    document.querySelectorAll("[data-claim-lot]").forEach((btn) => {
      btn.onclick = () => {
        const lotId = btn.getAttribute("data-claim-lot");
        const lots = (state.market && state.market.lots) || [];
        const idx = lots.findIndex((l) => l.id === lotId && l.status === "sold");
        if (idx < 0) return;
        const lot = lots[idx];
        state.sparks = (state.sparks || 0) + lot.payout;
        lots.splice(idx, 1);
        saveState();
        sfx("win");
        haptic("success");
        showToast(`Получено +${lot.payout} ✦`);
        render();
      };
    });

    document.querySelectorAll("[data-return-lot]").forEach((btn) => {
      btn.onclick = () => {
        const lotId = btn.getAttribute("data-return-lot");
        const lots = (state.market && state.market.lots) || [];
        const idx = lots.findIndex((l) => l.id === lotId && l.status === "expired");
        if (idx < 0) return;
        const lot = lots[idx];
        addArtToInv(lot.artId, 1);
        lots.splice(idx, 1);
        saveState();
        sfx("tap");
        haptic("light");
        showToast("Картина возвращена в коллекцию");
        render();
      };
    });

    const selectBannerBtn = document.getElementById("btnSelectBanner");
    if (selectBannerBtn) {
      selectBannerBtn.onclick = () => {
        sfx("tap");
        haptic("light");
        openBannerPickerModal();
      };
    }

    const profileSettingsBtn = document.getElementById("btnProfileSettings");
    if (profileSettingsBtn) {
      profileSettingsBtn.onclick = () => { sfx("tap"); haptic("light"); openSettingsModal(); };
    }

    const toggleGalleryBtn = document.getElementById("btnToggleGallery");
    if (toggleGalleryBtn) {
      toggleGalleryBtn.onclick = () => {
        sfx("tap");
        haptic("light");
        galleryExpanded = !galleryExpanded;
        render();
      };
    }

    document.querySelectorAll("[data-filter]").forEach((p) => {
      p.onclick = () => { sfx("tap"); haptic("light"); scienceFilter = p.getAttribute("data-filter"); render(); };
    });

    const mistakeBtn = document.getElementById("btnMistakeReview");
    if (mistakeBtn) {
      mistakeBtn.onclick = () => {
        if (!state.mistakeBank || !state.mistakeBank.length) return;
        sfx("tap");
        haptic("medium");
        launchMistakeReview();
      };
    }

    const weakBtn = document.getElementById("btnWeakAxisDrill");
    if (weakBtn) {
      weakBtn.onclick = () => {
        sfx("tap");
        haptic("medium");
        launchWeakestAxisDrill(weakBtn.getAttribute("data-weak-axis"));
      };
    }

    const shareBtn = document.getElementById("btnShareResult");
    if (shareBtn) {
      shareBtn.onclick = () => {
        sfx("tap");
        haptic("light");
        const validPvt = state.pvtHistory.map((p) => Number(p && (p.medianMs ?? p.avg))).filter((n) => Number.isFinite(n) && n > 0 && n <= 1500);
        const bestPvt = validPvt.length ? `${Math.min(...validPvt)} мс` : "—";
        const msg = `Cortex · Серия: ${state.streak} дн. · Опыт: ${totalXp(state)} XP · Идеально: ${state.campaign.perfect.length} · Лучшая реакция: ${bestPvt}`;
        openShareCardModal({
          modalTitle: "Карточка профиля",
          cardOpts: { mode: "progress", bestPvt },
          shareText: msg,
          shareUrl: getShareUrl(null)
        });
      };
    }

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

  // --- Two-Buffer Slide Engine & Living Modal Controls ---
  function applyStagger(pane) {
    const items = pane.querySelectorAll(".choice-btn, .truth-btn, .pair-tile, .option-svg-btn, .finale-card");
    items.forEach((el, idx) => {
      el.setAttribute("data-stagger", "1");
      el.style.setProperty("--stagger-i", String(idx));
    });
  }

  function setModalScene(html, animateSlide) {
    const body = document.getElementById("modalBody");
    if (!body) return null;
    body.scrollTop = 0;
    body.innerHTML = `<div class="scene-pane ${animateSlide && !reducedMotion() ? "enter-right" : ""}">${html}</div>`;
    const pane = body.querySelector(".scene-pane");
    applyStagger(pane);
    return pane;
  }

  function emitProgressSparks(fracPct) {
    if (reducedMotion() || fracPct <= 0) return;
    const layer = document.getElementById("progSparkLayer");
    if (!layer) return;
    const rect = layer.getBoundingClientRect();
    if (rect.width <= 0) return;
    const originX = 16 + ((rect.width - 32) * Math.min(100, fracPct)) / 100;
    for (let i = 0; i < 4; i++) {
      const sp = document.createElement("span");
      sp.className = "prog-spark";
      sp.style.left = `${originX}px`;
      sp.style.top = "10px";
      sp.style.setProperty("--dx", `${(Math.random() - 0.3) * 28}px`);
      sp.style.setProperty("--dy", `${-8 - Math.random() * 18}px`);
      layer.appendChild(sp);
      regTimeout(() => sp.remove(), 520);
    }
  }

  function clearFeedbackSheet() {
    const sheet = document.getElementById("feedbackSheet");
    const bd = document.getElementById("modalBackdrop");
    if (bd) bd.classList.add("hidden");
    if (!sheet) return;
    sheet.className = "feedback-sheet hidden";
    sheet.innerHTML = "";
  }

  function setComboBadge(combo) {
    const badge = document.getElementById("comboBadge");
    const bar = document.getElementById("modalProgressBar");
    if (bar) bar.classList.toggle("combo-hot", combo >= 2);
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

  function setBlitzTimer(textOrNull) {
    const el = document.getElementById("blitzTimer");
    if (!el) return;
    if (!textOrNull) {
      el.classList.add("hidden");
      el.textContent = "";
    } else {
      el.textContent = textOrNull;
      el.classList.remove("hidden");
    }
  }

  function showFeedbackSheet({ ok, xpGain, levelUp, lead, explain, visual, btnLabel, onNext }) {
    const sheet = document.getElementById("feedbackSheet");
    const bd = document.getElementById("modalBackdrop");
    if (bd) bd.classList.remove("hidden");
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
      ${visual ? `<div style="margin-top:4px;">${renderVisual(visual)}</div>` : ""}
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
    setBlitzTimer(null);
    renderTopbar();
    document.getElementById("modalKicker").textContent = kicker;
    document.getElementById("modalTitle").textContent = title;
    const pWrap = document.getElementById("modalProgressWrap");
    const pBar = document.getElementById("modalProgressBar");
    pWrap.classList.toggle("hidden", !showProgress);
    pBar.style.width = "0%";
    const modalSndBtn = document.getElementById("btnModalSound");
    if (modalSndBtn) modalSndBtn.classList.remove("hidden");
    document.getElementById("modalBody").innerHTML = "";
    document.getElementById("modalOverlay").classList.remove("hidden");
    if (tg) {
      try {
        if (tg.BackButton) tg.BackButton.show();
        if (showProgress && tg.enableClosingConfirmation) tg.enableClosingConfirmation();
        else if (!showProgress && tg.disableClosingConfirmation) tg.disableClosingConfirmation();
      } catch (_) {}
    }
    return document.getElementById("modalBody");
  }

  function setModalProgress(frac, withSpark) {
    const bar = document.getElementById("modalProgressBar");
    if (!bar) return;
    const pct = Math.max(0, Math.min(100, Math.round(frac * 100)));
    bar.style.width = `${pct}%`;
    if (withSpark && pct > 0) {
      bar.classList.remove("shimmer");
      void bar.offsetWidth;
      bar.classList.add("shimmer");
      emitProgressSparks(pct);
    }
  }

  function closeModal() {
    clearActiveTimers();
    clearFeedbackSheet();
    setComboBadge(0);
    setBlitzTimer(null);
    try { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); } catch (_) {}
    document.getElementById("modalOverlay").classList.add("hidden");
    document.getElementById("modalBody").innerHTML = "";
    if (tg) {
      try {
        if (tg.BackButton) tg.BackButton.hide();
        if (tg.disableClosingConfirmation) tg.disableClosingConfirmation();
      } catch (_) {}
    }
    render();
  }

  function renderFinaleAccuracy(xpNum, accPct, comboText, animate, thirdCap) {
    const accTone = accPct < 50 ? "bad" : "";
    const html = `
      <div class="finale-grid">
        <div class="finale-card xp">
          <div class="finale-cap">ОПЫТ</div>
          <div class="finale-val" id="finXp">+${animate ? 0 : xpNum}</div>
        </div>
        <div class="finale-card acc ${accTone}">
          <div class="finale-cap">ТОЧНОСТЬ</div>
          <div class="finale-val" id="finAcc">${animate ? 0 : accPct}%</div>
        </div>
        <div class="finale-card combo">
          <div class="finale-cap">${thirdCap || "КОМБО"}</div>
          <div class="finale-val">${comboText}</div>
        </div>
      </div>
    `;
    if (animate) {
      requestAnimationFrame(() => {
        animateNumber(document.getElementById("finXp"), xpNum, "+", "");
        animateNumber(document.getElementById("finAcc"), accPct, "", "%");
      });
    }
    return html;
  }

  function renderFinaleSpeed(xpNum, metricText, timeText, thirdCap) {
    return `
      <div class="finale-grid">
        <div class="finale-card xp">
          <div class="finale-cap">ОПЫТ</div>
          <div class="finale-val">+${xpNum}</div>
        </div>
        <div class="finale-card combo">
          <div class="finale-cap">${thirdCap || "СЧЁТ"}</div>
          <div class="finale-val">${metricText}</div>
        </div>
        <div class="finale-card acc">
          <div class="finale-cap">ВРЕМЯ</div>
          <div class="finale-val">${timeText}</div>
        </div>
      </div>
    `;
  }

  // --- 1. FTUE 45-Second Check ---
  function launchFTUE() {
    openModal("ПРОВЕРКА · 3 ШАГА", "Состояние головы сейчас", true);
    let pvtTimes = [];
    let matrixOk = false;
    let calcOk = false;

    let tapIdx = 0, phase = "wait", goAt = 0, waitTimer = null;
    function runTapStep() {
      setModalProgress(tapIdx / 5, tapIdx > 0);
      if (tapIdx >= 3) { runMatrixStep(); return; }
      phase = "wait";
      const pane = setModalScene(`
        <div class="prompt-context">ШАГ 1/3 · СКОРОСТЬ (${tapIdx + 1} из 3)</div>
        <div id="ftuePad" class="pvt-pad waiting">
          <div style="font-size:19px;font-weight:800;">Жди зелёного сигнала...</div>
          <div style="font-size:12.5px;color:var(--text-2);margin-top:6px;">Коснись экрана сразу, как загорится</div>
        </div>
      `, tapIdx > 0);
      const pad = pane.querySelector("#ftuePad");
      pad.addEventListener("pointerdown", () => {
        if (phase === "wait") {
          phase = "early";
          clearTimeout(waitTimer);
          sfx("err");
          haptic("error");
          pad.className = "pvt-pad early";
          triggerShake(pad);
          pad.innerHTML = `<div style="font-size:18px;font-weight:800;">Слишком рано</div>`;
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
          regTimeout(runTapStep, 520);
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
      setModalProgress(0.6, true);
      const p = GEN.generateMatrixSet(1, "ftue-" + Date.now())[0];
      const pane = setModalScene(`
        <div class="prompt-context">ШАГ 2/3 · ПОИСК ЗАКОНОМЕРНОСТИ</div>
        <div class="matrix-grid">
          ${p.cells.map((c) => `<div class="matrix-cell ${c === null ? "missing" : ""}">${GEN.renderCellSvg(c)}</div>`).join("")}
        </div>
        <div class="options-grid-4">
          ${p.options.map((opt, oi) => `<button class="option-svg-btn" data-opt="${oi}" aria-label="Вариант ${String.fromCharCode(65 + oi)}">${GEN.renderCellSvg(opt)}</button>`).join("")}
        </div>
      `, true);
      pane.querySelectorAll("[data-opt]").forEach((btn) => {
        btn.onclick = () => {
          matrixOk = parseInt(btn.getAttribute("data-opt"), 10) === p.correct;
          sfx(matrixOk ? "ok" : "err", 1);
          haptic(matrixOk ? "light" : "medium");
          runTrapStep();
        };
      });
    }

    function runTrapStep() {
      setModalProgress(0.85, true);
      const roll = Math.random();
      let q, ctxLabel, trackKey;
      if (roll < 0.4) {
        q = GEN.generateCalcScenario("ftue-calc-" + Date.now());
        ctxLabel = "ШАГ 3/3 · БЫТОВОЙ РАСЧЁТ";
        trackKey = "calc";
      } else if (roll < 0.7) {
        q = pickRandom(DATA.factScenarios.filter((x) => !x.chart), 1)[0];
        ctxLabel = "ШАГ 3/3 · ЧИСТЫЙ ФАКТ";
        trackKey = "fact";
      } else {
        q = pickRandom(DATA.speechScenarios, 1)[0];
        ctxLabel = "ШАГ 3/3 · ТОЧНАЯ МЫСЛЬ";
        trackKey = "speech";
      }
      const pane = setModalScene(`
        <div class="prompt-context">${ctxLabel}</div>
        <div class="prompt-card">
          <p class="prompt-main">${q.prompt}</p>
          ${q.question ? `<p style="font-size:13.5px;color:var(--accent);font-weight:700;margin:10px 0 0;">${q.question}</p>` : ""}
          ${renderVisual(q.visual)}
        </div>
        <div class="choices-col">
          ${q.options.map((opt, oi) => `<button class="choice-btn" data-oi="${oi}">${opt}</button>`).join("")}
        </div>
      `, true);
      pane.querySelectorAll("[data-oi]").forEach((btn) => {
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
      setModalProgress(1, true);
      const sorted = pvtTimes.slice().sort((a, b) => a - b);
      const median = medianOfSorted(sorted) || 280;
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
      launchConfetti();
      haptic("success");

      const acc = Math.round((((matrixOk ? 1 : 0) + (calcOk ? 1 : 0)) / 2) * 100);
      const trapText = calcOk
        ? (q.passLine || "На третьем шаге ответил точно.")
        : `На третьем шаге промахнулся: ${q.explain}`;

      const pane = setModalScene(`
        <div class="hero-card">
          <div class="hero-tag">ПРОФИЛЬ ОТКРЫТ · +5 ✦</div>
          <div class="big-num">${median} <span style="font-size:16px;color:var(--text-2);">мс</span></div>
          <p class="hero-lead">${trapText}</p>
        </div>
        ${renderFinaleAccuracy(earned, acc, `x${calcOk && matrixOk ? 2 : 1}`, true)}
        <button class="btn-primary" id="ftueDone" type="button">Открыть трассу</button>
      `, true);
      pane.querySelector("#ftueDone").onclick = () => { sfx("tap"); shouldScrollActive = true; closeModal(); };
    }

    runTapStep();
  }

  // --- Mistake Bank & Weakest Axis Helpers ---
  const STATIC_TASK_POOLS = [
    { arr: () => DATA.calcScenarios || [], kind: "quiz", track: "calc" },
    { arr: () => DATA.factScenarios || [], kind: "quiz", track: "fact" },
    { arr: () => DATA.speechScenarios || [], kind: "quiz", track: "speech" },
    { arr: () => DATA.truthTrapTasks || [], kind: "truth-trap", track: "fact" },
    { arr: () => DATA.trimTextTasks || [], kind: "trim-text", track: "speech" },
    { arr: () => DATA.chatTrapTasks || [], kind: "chat-trap", track: "fact" },
    { arr: () => DATA.orderChainTasks || [], kind: "order-chain", track: "speech" }
  ];

  function findStaticTaskById(taskId) {
    if (!taskId) return null;
    const id = String(taskId);
    for (let i = 0; i < STATIC_TASK_POOLS.length; i++) {
      const pool = STATIC_TASK_POOLS[i];
      const found = pool.arr().find((x) => x && String(x.id) === id);
      if (found) return { item: found, kind: pool.kind, track: pool.track };
    }
    return null;
  }

  function addMistakeToBank(taskId) {
    if (!taskId || !findStaticTaskById(taskId)) return;
    if (!Array.isArray(state.mistakeBank)) state.mistakeBank = [];
    const id = String(taskId);
    if (state.mistakeBank.includes(id)) return;
    state.mistakeBank.push(id);
    if (state.mistakeBank.length > 15) {
      state.mistakeBank = state.mistakeBank.slice(-15);
    }
    saveState();
  }

  function removeMistakeFromBank(taskId) {
    if (!taskId || !Array.isArray(state.mistakeBank)) return false;
    const id = String(taskId);
    const before = state.mistakeBank.length;
    state.mistakeBank = state.mistakeBank.filter((x) => x !== id);
    if (state.mistakeBank.length !== before) {
      saveState();
      return true;
    }
    return false;
  }

  function getWeakestAxis() {
    let best = null;
    RADAR_AXES.forEach((ax) => {
      const xpVal = Number(state.xp && state.xp[ax.key]) || 0;
      const lvl = getLevelInfo(xpVal).level;
      if (!best || lvl < best.level || (lvl === best.level && xpVal < best.xpVal)) {
        best = { key: ax.key, label: ax.label, level: lvl, xpVal };
      }
    });
    return best || { key: "calc", label: "Расчёт", level: 1, xpVal: 0 };
  }

  function launchMistakeReview() {
    if (!Array.isArray(state.mistakeBank) || !state.mistakeBank.length) {
      showToast("Ошибок нет — всё чисто!");
      return;
    }
    const validIds = state.mistakeBank.filter((id) => !!findStaticTaskById(id));
    if (validIds.length !== state.mistakeBank.length) {
      state.mistakeBank = validIds;
      saveState();
    }
    if (!validIds.length) {
      showToast("Ошибок нет — всё чисто!");
      render();
      return;
    }
    const pickedIds = validIds.slice(0, 5);
    const rounds = pickedIds.map((id, i) => {
      const entry = findStaticTaskById(id);
      return {
        kind: entry.kind,
        track: entry.track,
        label: `ОШИБКА ${i + 1}/${pickedIds.length}${entry.item.tag ? ` · ${entry.item.tag}` : ""}`,
        item: entry.item,
        _isMistakeReview: true
      };
    });
    let fixedCount = 0;
    runMixedSession("БАНК ОШИБОК", "Разбор ошибок", rounds, (stats) => {
      return {
        passed: fixedCount > 0,
        overrideSparks: fixedCount * 2,
        passTag: `ИСПРАВЛЕНО: ${fixedCount} ИЗ ${rounds.length}`,
        failTag: "ОШИБКИ ОСТАЛИСЬ",
        failSub: "Верно решённые кейсы сразу списываются из банка (+2 ✦ за каждый). Попробуй ещё раз!"
      };
    }, {
      onMistakeFixed: () => {
        fixedCount += 1;
        state.sparks = (state.sparks || 0) + 2;
        saveState();
      }
    });
  }

  function launchWeakestAxisDrill(axisKey) {
    const key = axisKey || getWeakestAxis().key;
    if (key === "calc") {
      const sg = Math.random() < 0.65
        ? GEN.generateSliderGuess("wsg-" + Date.now(), false)
        : pickUnseen(DATA.sliderGuessTasks.filter((x) => x.id !== "sg-1"), 1)[0];
      const genCalc = GEN.generateCalcScenario("wgc-" + Date.now());
      const qs = pickUnseen(DATA.calcScenarios, 2);
      const rounds = [
        { kind: "slider-guess", track: "calc", label: `ИНТЕРАКТИВ 1/4 · ${sg.tag}`, item: sg },
        { kind: "quiz", track: "calc", label: `КЕЙС 2/4 · ${genCalc.tag}`, item: genCalc },
        ...qs.map((item, i) => ({ kind: "quiz", track: "calc", label: `КЕЙС ${i + 3}/4 · ${item.tag}`, item }))
      ];
      runMixedSession("СЛАБОЕ ЗВЕНО · РАСЧЁТ", "Холодный расчёт", rounds, null);
    } else if (key === "fact") {
      const cf = Math.random() < 0.7
        ? GEN.generateChartFix("wcf-" + Date.now())
        : pickUnseen(DATA.chartFixTasks, 1)[0];
      const qs = pickUnseen(DATA.factScenarios, 3);
      const rounds = [
        { kind: "chart-fix", track: "fact", label: `ИНТЕРАКТИВ 1/4 · ${cf.tag}`, item: cf },
        ...qs.map((item, i) => ({ kind: "quiz", track: "fact", label: `КЕЙС ${i + 2}/4 · ${item.tag}`, item }))
      ];
      runMixedSession("СЛАБОЕ ЗВЕНО · ФАКТЫ", "Чистый факт", rounds, null);
    } else if (key === "speech") {
      const tt = pickUnseen(DATA.trimTextTasks, 1)[0];
      const qs = pickUnseen(DATA.speechScenarios, 3);
      const rounds = [
        { kind: "trim-text", track: "speech", label: `ИНТЕРАКТИВ 1/4 · ${tt.tag}`, item: tt },
        ...qs.map((item, i) => ({ kind: "quiz", track: "speech", label: `КЕЙС ${i + 2}/4 · ${item.tag}`, item }))
      ];
      runMixedSession("СЛАБОЕ ЗВЕНО · РЕЧЬ", "Точная мысль", rounds, null);
    } else if (key === "focus") {
      const mats = GEN.generateMatrixSet(4, "wmat-" + Date.now());
      const rounds = mats.map((item, i) => ({
        kind: "matrix", track: "focus", label: `МАТРИЦА ${i + 1}/4`, item
      }));
      runMixedSession("СЛАБОЕ ЗВЕНО · ВЫДЕРЖКА", "Логика и внимание", rounds, null);
    } else {
      launchSchulte();
    }
  }

  // --- 2. Mixed Session Runner (Two-Buffer Slides + Shimmer Bar + Streak Drum) ---
  function runMixedSession(kicker, title, rounds, onComplete, sessionOpts) {
    let idx = 0;
    let combo = 0;
    let maxCombo = 0;
    let sessionXp = 0;
    let perfectSteps = 0;
    let allClean = true;
    const pattern = [];
    openModal(kicker, title, true);

    function finishRound(ok, isClean, track, lead, explain, visual) {
      const curRound = rounds[idx];
      const curItemId = curRound && curRound.item ? curRound.item.id : "";
      if (!ok && curItemId) {
        addMistakeToBank(curItemId);
      } else if (ok && curRound && curRound._isMistakeReview && curItemId) {
        if (removeMistakeFromBank(curItemId) && sessionOpts && typeof sessionOpts.onMistakeFixed === "function") {
          sessionOpts.onMistakeFixed(curItemId);
        }
      }
      pattern.push(ok);
      if (ok) perfectSteps += 1;
      if (!isClean) allClean = false;
      if (ok) {
        combo += 1;
        if (combo > maxCombo) maxCombo = combo;
      } else {
        combo = 0;
      }
      setComboBadge(combo);
      setModalProgress((idx + 1) / rounds.length, ok);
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
        visual,
        btnLabel: idx + 1 < rounds.length ? "Дальше" : "К итогу",
        onNext: () => { idx++; renderRound(); }
      });
    }

    function renderRound() {
      clearFeedbackSheet();
      const slideIn = idx > 0;
      if (idx >= rounds.length) {
        setComboBadge(0);
        setModalProgress(1, false);
        const totalSteps = rounds.length;
        const accPct = totalSteps > 0 ? Math.round((perfectSteps / totalSteps) * 100) : 100;
        const completeMeta = onComplete ? onComplete({ pattern, correctCount: perfectSteps, totalSteps, accPct, allClean }) : null;
        const passed = completeMeta && typeof completeMeta.passed === "boolean"
          ? completeMeta.passed
          : (totalSteps >= 3 ? accPct >= 50 : true);

        let bonusSparks = 0;
        let extraPolygonPerfect = 0;
        let streakRes = { extended: false, prevStreak: state.streak, newStreak: state.streak, newlyDoneQuests: [], contractCompleted: null };
        if (passed) {
          if (completeMeta && typeof completeMeta.overrideSparks === "number") {
            bonusSparks = completeMeta.overrideSparks;
          } else {
            bonusSparks = 5;
            if (completeMeta && completeMeta.perfectBonus) {
              bonusSparks += completeMeta.perfectBonus;
            } else if (accPct === 100 && allClean && (!completeMeta || completeMeta.isFirstComplete === undefined)) {
              extraPolygonPerfect = 3;
              bonusSparks += 3;
            }
            state.sparks = (state.sparks || 0) + 5 + extraPolygonPerfect;
          }
          streakRes = markDailyExerciseDone({
            xp: sessionXp,
            correct: perfectSteps,
            perfect: accPct === 100 && allClean,
            isPolygon: String(kicker || "").startsWith("ПОЛИГОН") || kicker === "МОЯ ПРОГРАММА",
            isMetricTrainer: false
          });
        }
        saveState();

        if (passed) {
          sfx("win");
          haptic("success");
        } else {
          sfx("err");
          haptic("error");
        }

        const grid = pattern.map((ok) => (ok ? "🟩" : "🟥")).join(" ");
        const isGolden = passed && accPct === 100 && allClean;
        const passTagText = completeMeta && completeMeta.passTag ? completeMeta.passTag : "УРОК ПРОЙДЕН";
        const heroTag = passed
          ? `${isGolden ? "👑 ИДЕАЛЬНО (100%)" : passTagText} · +${bonusSparks} ✦`
          : (completeMeta && completeMeta.failTag ? completeMeta.failTag : "НУЖНО ТОЧНЕЕ");
        const failNoteHtml = !passed
          ? `<p class="hero-lead">${(completeMeta && completeMeta.failSub) || `Набрано ${accPct}% — нужно хотя бы 50%, чтобы засчитать прохождение.`}</p>`
          : "";
        const retryFn = completeMeta && typeof completeMeta.retryFn === "function"
          ? completeMeta.retryFn
          : (!passed ? () => runMixedSession(kicker, title, rounds, onComplete, sessionOpts) : null);
        const extraHtml = completeMeta && completeMeta.extraHtml ? completeMeta.extraHtml : "";
      const shareIconSvg = `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:5px;" aria-hidden="true"><rect x="2.5" y="3.5" width="15" height="13" rx="2.5"/><circle cx="7.2" cy="8.2" r="1.4" fill="currentColor" stroke="none"/><path d="M4.5 14l3.5-3.4 2.7 2.4 2.3-2 2.5 3"/></svg>`;
        const shareBtnHtml = completeMeta && completeMeta.shareText
          ? `<button class="btn-secondary" id="sessShare" type="button" style="margin-top:8px;">${shareIconSvg}${completeMeta.shareLabel || "Карточка результата"}</button>`
          : (passed ? `<button class="btn-secondary" id="sessShare" type="button" style="margin-top:8px;">${shareIconSvg}Карточка результата</button>` : "");
        const rematchBtnHtml = completeMeta && completeMeta.rematchFn
          ? `<button class="btn-secondary" id="sessRematch" type="button" style="margin-top:8px;">${completeMeta.rematchLabel || "Реванш"}</button>`
          : "";
        const pane = setModalScene(`
          ${passed ? renderStreakFlameScene(streakRes) : ""}
          ${passed ? renderNewlyDoneQuestsHtml(streakRes) : ""}
          <div class="hero-card" ${isGolden ? 'style="border-color:var(--gold);"' : !passed ? 'style="border-color:var(--err);"' : ""}>
            <div class="hero-tag" ${isGolden ? 'style="color:var(--gold);"' : !passed ? 'style="color:var(--err);"' : ""}>
              ${heroTag}
            </div>
            <div class="big-num">${perfectSteps} <span style="font-size:18px;color:var(--text-2);">/ ${totalSteps}</span></div>
            <div class="wordle-box" style="margin-top:4px;">${grid}</div>
            ${failNoteHtml}
          </div>
          ${extraHtml}
          ${renderFinaleAccuracy(sessionXp, accPct, `x${maxCombo}`, true)}
          ${!passed && retryFn ? `<button class="btn-primary" id="sessRetry" type="button">Пройти заново</button><button class="btn-secondary" id="sessDone" type="button">Закрыть</button>` : `<button class="btn-primary ${isGolden ? "ok-btn" : ""}" id="sessDone" type="button">${passed ? "Забрать опыт" : "Закрыть"}</button>`}
          ${shareBtnHtml}
          ${rematchBtnHtml}
        `, true);
        if (passed) { bindFinaleQuestButtons(pane); launchConfetti(); }
        pane.querySelector("#sessDone").onclick = () => { sfx("tap"); shouldScrollActive = true; closeModal(); };
        const sessRetryBtn = pane.querySelector("#sessRetry");
        if (sessRetryBtn && retryFn) {
          sessRetryBtn.onclick = () => { sfx("tap"); haptic("medium"); retryFn(); };
        }
        const sessShareBtn = pane.querySelector("#sessShare");
        if (sessShareBtn) {
          sessShareBtn.onclick = () => {
            sfx("tap");
            haptic("light");
            const fallbackMsg = `Cortex · ${title}: ${perfectSteps}/${totalSteps} (${accPct}% · +${sessionXp} XP)`;
            const cardOpts = (completeMeta && completeMeta.cardMeta)
              ? completeMeta.cardMeta
              : { mode: "session", title, score: perfectSteps, total: totalSteps, accPct, xp: sessionXp, maxCombo, pattern: pattern.slice() };
            openShareCardModal({
              modalTitle: cardOpts.mode === "duel" ? "Карточка дуэли" : "Карточка результата",
              cardOpts,
              shareText: (completeMeta && completeMeta.shareText) ? completeMeta.shareText : fallbackMsg,
              shareUrl: (completeMeta && completeMeta.shareUrl) ? completeMeta.shareUrl : getShareUrl(null)
            });
          };
        }
        const sessRematchBtn = pane.querySelector("#sessRematch");
        if (sessRematchBtn && completeMeta && completeMeta.rematchFn) {
          sessRematchBtn.onclick = () => {
            sfx("tap");
            haptic("light");
            completeMeta.rematchFn();
          };
        }
        return;
      }

      const r = rounds[idx];
      if (r.item && r.item.id) markSeen(r.item.id);

      if (r.kind === "truth-trap") {
        const tf = r.item;
        const pane = setModalScene(`
          <div class="prompt-context">${r.label}</div>
          <div class="prompt-card">
            <p class="prompt-main">${tf.statement}</p>
            ${renderVisual(tf.visual)}
          </div>
          <div class="truth-grid">
            <button type="button" class="truth-btn" data-tf="1"><span style="font-size:22px;">✓</span><span>Правда</span></button>
            <button type="button" class="truth-btn" data-tf="0"><span style="font-size:22px;">✕</span><span>Ловушка</span></button>
          </div>
        `, slideIn);
        let locked = false;
        pane.querySelectorAll("[data-tf]").forEach((btn) => {
          btn.onclick = () => {
            if (locked) return;
            locked = true;
            const pickTrue = btn.getAttribute("data-tf") === "1";
            const ok = pickTrue === tf.isTruth;
            pane.querySelectorAll("[data-tf]").forEach((b) => {
              const bTrue = b.getAttribute("data-tf") === "1";
              if (bTrue === tf.isTruth) b.classList.add("correct");
              else if (b === btn && !ok) b.classList.add("wrong");
            });
            if (ok) triggerPop(btn);
            else triggerShake(btn);
            finishRound(ok, ok, r.track, ok ? "В точку!" : "Попался на миф", tf.explain, tf.explainVisual);
          };
        });
        return;
      }

      if (r.kind === "pair-match") {
        const pm = r.item;
        const lefts = pm.pairs.map((p, i) => ({ idx: i, text: p[0] })).sort(() => Math.random() - 0.5);
        const rights = pm.pairs.map((p, i) => ({ idx: i, text: p[1] })).sort(() => Math.random() - 0.5);
        let selL = null, selR = null, matched = new Set(), mistakes = 0, matchStreak = 0;

        const pane = setModalScene(`
          <div class="prompt-context">${r.label}</div>
          <div class="prompt-card"><p class="prompt-main">${pm.prompt}</p></div>
          <div class="pairs-grid">
            ${lefts.map((lx, i) => {
              const rx = rights[i];
              return `<button type="button" class="pair-tile" data-side="L" data-pidx="${lx.idx}">${lx.text}</button>`
                + `<button type="button" class="pair-tile" data-side="R" data-pidx="${rx.idx}">${rx.text}</button>`;
            }).join("")}
          </div>
        `, slideIn);

        function tryMatch() {
          if (!selL || !selR) return;
          const li = parseInt(selL.getAttribute("data-pidx"), 10);
          const ri = parseInt(selR.getAttribute("data-pidx"), 10);
          const a = selL, b = selR;
          selL = null; selR = null;
          a.classList.remove("selected");
          b.classList.remove("selected");

          if (li === ri) {
            matched.add(li);
            matchStreak += 1;
            a.classList.add("matched");
            b.classList.add("matched");
            a.disabled = true;
            b.disabled = true;
            triggerPop(a);
            triggerPop(b);
            sfx("ok", matchStreak);
            haptic("light");
            if (matched.size === pm.pairs.length) {
              const ok = mistakes <= 1;
              const clean = mistakes === 0;
              const lead = clean ? "Идеальные пары!" : ok ? "Собрано почти чисто" : `Ошибок при подборе: ${mistakes}`;
              regTimeout(() => finishRound(ok, clean, r.track, lead, pm.explain), 240);
            }
          } else {
            mistakes += 1;
            matchStreak = 0;
            a.classList.add("wrong");
            b.classList.add("wrong");
            triggerShake(a);
            triggerShake(b);
            sfx("err");
            haptic("error");
            regTimeout(() => { a.classList.remove("wrong"); b.classList.remove("wrong"); }, 340);
          }
        }

        pane.querySelectorAll(".pair-tile").forEach((tile) => {
          tile.onclick = () => {
            if (tile.disabled) return;
            const side = tile.getAttribute("data-side");
            sfx("tap");
            if (side === "L") {
              if (selL) selL.classList.remove("selected");
              selL = tile;
              tile.classList.add("selected");
            } else {
              if (selR) selR.classList.remove("selected");
              selR = tile;
              tile.classList.add("selected");
            }
            tryMatch();
          };
        });
        return;
      }

      if (r.kind === "chart-fix") {
        const cf = r.item;
        let curMin = cf.startMin;
        let done = false;
        const pane = setModalScene(`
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
        `, slideIn);
        const rngEl = pane.querySelector("#cfRange");
        rngEl.addEventListener("input", () => {
          if (done) return;
          curMin = parseInt(rngEl.value, 10);
          pane.querySelector("#cfVal").textContent = curMin;
          pane.querySelector("#cfChartWrap").innerHTML = renderFactChart({
            title: cf.chartTitle, labels: cf.labels, values: cf.values, yMin: curMin
          });
        });
        pane.querySelector("#cfCheckBtn").onclick = () => {
          if (done) return;
          done = true;
          rngEl.disabled = true;
          pane.querySelector("#cfCheckBtn").classList.add("hidden");
          const ok = curMin <= cf.targetMax;
          finishRound(ok, ok, r.track, ok ? "Масштаб выправлен!" : "Шкала ещё завышена", cf.explain);
        };
        return;
      }

      if (r.kind === "trim-text") {
        const tt = r.item;
        const cutSet = new Set();
        let done = false;
        const pane = setModalScene(`
          <div class="prompt-context">${r.label}</div>
          <div class="prompt-card">
            <p class="prompt-main" style="color:var(--accent);">${tt.prompt}</p>
            <div class="trim-preview" id="trimPreview"></div>
          </div>
          <div class="trim-cloud" id="trimCloud">
            ${tt.chunks.map((c, ci) => `<button type="button" class="trim-chip" data-ci="${ci}">${c.text}</button>`).join("")}
          </div>
          <button class="btn-primary" id="ttCheckBtn">Проверить фразу</button>
        `, slideIn);
        function formatTrimPhrase(chunks) {
          let txt = chunks.map((c) => c.text).join(" ").trim();
          txt = txt.replace(/[,;:\s—-]+$/, "");
          txt = txt.replace(/^([a-zа-яё])/i, (m) => m.toUpperCase());
          if (txt && !/[.!?]$/.test(txt)) txt += ".";
          return txt;
        }
        function updatePreview() {
          const kept = formatTrimPhrase(tt.chunks.filter((_, i) => !cutSet.has(i)));
          pane.querySelector("#trimPreview").innerHTML = kept
            ? `<span style="color:var(--text-2);font-size:11.5px;font-family:var(--mono);display:block;margin-bottom:2px;">ИТОГОВАЯ ФРАЗА</span>«${kept}»`
            : `<span style="color:var(--err);">Осталось пусто — оставь суть фразы.</span>`;
        }
        updatePreview();
        pane.querySelectorAll("[data-ci]").forEach((chip) => {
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
        pane.querySelector("#ttCheckBtn").onclick = () => {
          if (done) return;
          done = true;
          pane.querySelector("#ttCheckBtn").classList.add("hidden");
          let mistakes = 0;
          pane.querySelectorAll("[data-ci]").forEach((chip) => {
            const ci = parseInt(chip.getAttribute("data-ci"), 10);
            const isJunk = tt.chunks[ci].junk;
            const wasCut = cutSet.has(ci);
            chip.classList.remove("cut");
            if (isJunk && wasCut) chip.classList.add("res-cut-ok");
            else if (!isJunk && !wasCut) chip.classList.add("res-kept-ok");
            else {
              mistakes++;
              chip.classList.add("res-miss");
              triggerShake(chip);
            }
          });
          const ideal = formatTrimPhrase(tt.chunks.filter((c) => !c.junk));
          const ok = mistakes <= 1;
          const lead = mistakes === 0 ? "Чисто!" : ok ? "Почти чисто (1 промах)" : "Многовато лишнего";
          const richExplain = mistakes === 0
            ? tt.explain
            : `${tt.explain}<div class="wordle-box" style="margin-top:8px;text-align:left;font-size:12.5px;"><strong>Эталон:</strong> «${ideal}»</div>`;
          finishRound(ok, mistakes === 0, r.track, lead, richExplain);
        };
        return;
      }

      if (r.kind === "slider-guess") {
        const sg = r.item;
        let guess = sg.initial;
        let done = false;
        const pane = setModalScene(`
          <div class="prompt-context">${r.label}</div>
          <div class="prompt-card">
            <p class="prompt-main">${sg.prompt}</p>
            ${renderVisual(sg.visual)}
          </div>
          <div class="slider-box">
            <div class="slider-head">
              <span class="slider-label">Твоя оценка</span>
              <span class="slider-val" id="sgVal">${guess}${sg.unit}</span>
            </div>
            <input type="range" id="sgRange" min="${sg.min}" max="${sg.max}" step="${sg.step}" value="${guess}" />
          </div>
          <div id="sgCompareSlot"></div>
          <button class="btn-primary" id="sgCheckBtn">Проверить ответ</button>
        `, slideIn);
        const rngEl = pane.querySelector("#sgRange");
        rngEl.addEventListener("input", () => {
          if (done) return;
          guess = parseFloat(rngEl.value);
          pane.querySelector("#sgVal").textContent = `${guess}${sg.unit}`;
        });
        pane.querySelector("#sgCheckBtn").onclick = () => {
          if (done) return;
          done = true;
          rngEl.disabled = true;
          pane.querySelector("#sgCheckBtn").classList.add("hidden");
          const diff = Math.abs(guess - sg.answer);
          const ok = diff <= sg.tolerance;
          const slot = pane.querySelector("#sgCompareSlot");
          slot.innerHTML = `
            <div class="guess-compare">
              <div class="guess-row"><span>Твоя оценка:</span><strong>${guess}${sg.unit}</strong></div>
              <div class="guess-row"><span>Точный ответ:</span><strong style="color:var(--ok);">${sg.answer}${sg.unit}</strong></div>
            </div>
          `;
          if (!ok) triggerShake(slot);
          finishRound(ok, ok, r.track, ok ? "В цель!" : "Мимо", sg.explain, sg.explainVisual);
        };
        return;
      }

      if (r.kind === "matrix") {
        const p = r.item;
        const pane = setModalScene(`
          <div class="prompt-context">${r.label}</div>
          <div style="font-size:12.5px;color:var(--text-2);text-align:center;line-height:1.35;">Найди правило в рядах и столбцах и выбери недостающую фигуру:</div>
          <div class="matrix-grid">
            ${p.cells.map((c) => `<div class="matrix-cell ${c === null ? "missing" : ""}">${GEN.renderCellSvg(c)}</div>`).join("")}
          </div>
          <div class="options-grid-4">
            ${p.options.map((opt, oi) => `<button class="option-svg-btn" data-opt="${oi}" aria-label="Вариант ${oi + 1}">${GEN.renderCellSvg(opt)}</button>`).join("")}
          </div>
        `, slideIn);
        let locked = false;
        pane.querySelectorAll("[data-opt]").forEach((btn) => {
          btn.onclick = () => {
            if (locked) return;
            locked = true;
            const pick = parseInt(btn.getAttribute("data-opt"), 10);
            const ok = pick === p.correct;
            pane.querySelectorAll("[data-opt]").forEach((b, bi) => {
              if (bi === p.correct) b.classList.add("correct");
              else if (bi === pick && !ok) b.classList.add("wrong");
            });
            if (ok) triggerPop(btn);
            else triggerShake(btn);
            finishRound(ok, ok, r.track, ok ? "Верно!" : "Мимо", p.rule);
          };
        });
        return;
      }

      if (r.kind === "odd-one") {
        const g = r.item;
        const pane = setModalScene(`
          <div class="prompt-context">${r.label} · НАЙДИ 1 ЛИШНИЙ</div>
          <div class="odd-grid">
            ${g.cells.map((c, ci) => `<button type="button" class="odd-cell" data-ci="${ci}">${GEN.renderCellSvg(c)}</button>`).join("")}
          </div>
        `, slideIn);
        let locked = false;
        pane.querySelectorAll("[data-ci]").forEach((btn) => {
          btn.onclick = () => {
            if (locked) return;
            locked = true;
            const pick = parseInt(btn.getAttribute("data-ci"), 10);
            const ok = pick === g.oddIdx;
            if (ok) triggerPop(btn);
            else {
              triggerShake(btn);
              const real = pane.querySelector(`[data-ci="${g.oddIdx}"]`);
              if (real) real.classList.add("flash-ok");
            }
            btn.classList.add(ok ? "flash-ok" : "flash-err");
            finishRound(ok, ok, r.track, ok ? "Точный глаз!" : "Сбой был в другом элементе", "Правило сетки отличается ровно у одной ячейки — ищи нарушение формы, цвета или угла.");
          };
        });
        return;
      }

      if (r.kind === "chat-trap") {
        const ct = r.item;
        const pane = setModalScene(`
          <div class="prompt-context">${r.label} · ТАП ПО ПОДВОХУ</div>
          <div class="prompt-card" style="margin-bottom:10px;padding:12px 14px;">
            <p class="prompt-main" style="font-size:14.5px;margin:0;">${ct.prompt}</p>
          </div>
          <div class="chat-thread">
            ${ct.messages.map((m, mi) => `
              <button type="button" class="chat-bubble ${m.side === "out" ? "out" : "in"}" data-cmsg="${mi}">
                <span class="chat-meta"><span>${m.sender}</span><span>${m.time}</span></span>
                <span class="chat-text">${m.text}</span>
              </button>
            `).join("")}
          </div>
        `, slideIn);
        let locked = false;
        pane.querySelectorAll("[data-cmsg]").forEach((btn) => {
          btn.onclick = () => {
            if (locked) return;
            locked = true;
            const pick = parseInt(btn.getAttribute("data-cmsg"), 10);
            const ok = pick === ct.trapIdx;
            pane.querySelectorAll("[data-cmsg]").forEach((b, bi) => {
              if (bi === ct.trapIdx) b.classList.add("correct");
              else if (bi === pick && !ok) b.classList.add("wrong");
            });
            if (ok) triggerPop(btn);
            else triggerShake(btn);
            finishRound(ok, ok, r.track, ok ? "Нестыковка поймана!" : "Противоречие было в другой реплике", ct.explain);
          };
        });
        return;
      }

      if (r.kind === "order-chain") {
        const oc = r.item;
        const cards = oc.steps.map((text, origIdx) => ({ text, origIdx })).sort(() => Math.random() - 0.5);
        if (cards.every((c, idx) => c.origIdx === idx)) {
          [cards[0], cards[1]] = [cards[1], cards[0]];
        }
        let pickedIdx = [];
        let locked = false;
        const pane = setModalScene(`
          <div class="prompt-context">${r.label} · ТАПАЙ В ПОРЯДКЕ 1→4</div>
          <div class="prompt-card" style="margin-bottom:10px;padding:12px 14px;">
            <p class="prompt-main" style="font-size:14.5px;margin:0;">${oc.prompt}</p>
          </div>
          <div class="order-list">
            ${cards.map((c, di) => `
              <button type="button" class="order-item" data-odi="${di}">
                <span class="order-badge">·</span>
                <span class="order-text">${c.text}</span>
              </button>
            `).join("")}
          </div>
        `, slideIn);
        function refreshBadges() {
          pane.querySelectorAll("[data-odi]").forEach((el) => {
            const di = parseInt(el.getAttribute("data-odi"), 10);
            const pos = pickedIdx.indexOf(di);
            el.classList.toggle("picked", pos !== -1);
            el.querySelector(".order-badge").textContent = pos !== -1 ? String(pos + 1) : "·";
          });
        }
        pane.querySelectorAll("[data-odi]").forEach((btn) => {
          btn.onclick = () => {
            if (locked) return;
            const di = parseInt(btn.getAttribute("data-odi"), 10);
            const existingPos = pickedIdx.indexOf(di);
            if (existingPos !== -1) {
              pickedIdx = pickedIdx.slice(0, existingPos);
              sfx("tap");
              refreshBadges();
              return;
            }
            pickedIdx.push(di);
            sfx("tap");
            haptic("light");
            refreshBadges();
            if (pickedIdx.length === cards.length) {
              locked = true;
              const ok = pickedIdx.every((selDi, seqPos) => cards[selDi].origIdx === seqPos);
              pane.querySelectorAll("[data-odi]").forEach((el) => {
                const di = parseInt(el.getAttribute("data-odi"), 10);
                const seqPos = pickedIdx.indexOf(di);
                el.classList.add(cards[di].origIdx === seqPos ? "correct" : "wrong");
              });
              if (ok) triggerPop(btn);
              else triggerShake(pane.querySelector(".order-list"));
              const richExplain = ok
                ? oc.explain
                : `${oc.explain}<div class="wordle-box" style="margin-top:8px;text-align:left;font-size:12px;"><strong>Верная цепь:</strong><br/>${oc.steps.map((s, si) => `${si + 1}) ${s}`).join("<br/>")}</div>`;
              finishRound(ok, ok, r.track, ok ? "Цепочка собрана!" : "Порядок сбился", richExplain);
            }
          };
        });
        return;
      }

      const item = r.item;
      const pane = setModalScene(`
        <div class="prompt-context">${r.label}</div>
        <div class="prompt-card">
          <p class="prompt-main">${escapeHtml(item.prompt)}</p>
          ${item.question ? `<p style="font-size:13.5px;color:var(--accent);font-weight:700;margin:10px 0 0;">${escapeHtml(item.question)}</p>` : ""}
          ${renderFactChart(item.chart)}
          ${!item.chart ? renderVisual(item.visual) : ""}
        </div>
        <div class="choices-col">
          ${item.options.map((opt, oi) => `<button class="choice-btn" data-oi="${oi}">${opt}</button>`).join("")}
        </div>
      `, slideIn);

      let answered = false;
      pane.querySelectorAll("[data-oi]").forEach((btn) => {
        btn.onclick = () => {
          if (answered) return;
          answered = true;
          const pick = parseInt(btn.getAttribute("data-oi"), 10);
          const ok = pick === item.correct;
          pane.querySelectorAll("[data-oi]").forEach((b, bi) => {
            if (bi === item.correct) b.classList.add("correct");
            else if (bi === pick && !ok) b.classList.add("wrong");
          });
          if (ok) triggerPop(btn);
          else triggerShake(btn);
          finishRound(ok, ok, r.track, ok ? "Верно!" : "Разбор", item.explain, item.explainVisual);
        };
      });
    }

    renderRound();
  }

  // --- 3. Blitz 60s Sprint Mode ---
  function launchBlitz(completeLessonId) {
    const pool = pickRandom(DATA.truthTrapTasks, 10).concat([
      GEN.generateTruthTrap("bl1-" + Date.now()),
      GEN.generateTruthTrap("bl2-" + Date.now())
    ]).slice(0, 12);

    let idx = 0, hits = 0, combo = 0, maxCombo = 0, earned = 0, secLeft = 60;
    const blitzMistakes = [];
    const startedAt = Date.now();
    openModal("БЛИЦ · 60 СЕКУНД", "Темп и интуиция", false);

    function startClock() {
      const pWrap = document.getElementById("modalProgressWrap");
      if (pWrap) pWrap.classList.remove("hidden");
      setBlitzTimer(`${secLeft}с`);
      regInterval(() => {
        secLeft -= 1;
        setBlitzTimer(`${Math.max(0, secLeft)}с`);
        if (secLeft <= 0) finishBlitz();
      }, 1000);
    }

    function finishBlitz() {
      clearActiveTimers();
      setBlitzTimer(null);
      setComboBadge(0);
      setModalProgress(1, false);
      const sec = Math.max(1, Math.min(60, Math.round((Date.now() - startedAt) / 1000)));
      const passed = hits >= Math.ceil(pool.length * 0.5);
      let bonusSparks = passed ? 5 : 0;
      const isPerfect = hits === pool.length;
      if (passed && completeLessonId) {
        const res = completeCampaignLesson(completeLessonId, isPerfect);
        if (res.perfectBonus) bonusSparks += res.perfectBonus;
      }
      if (passed) state.sparks = (state.sparks || 0) + 5;
      const streakRes = passed
        ? markDailyExerciseDone({ xp: earned, correct: hits, perfect: isPerfect, isPolygon: !completeLessonId, isMetricTrainer: false })
        : { extended: false, prevStreak: state.streak, newStreak: state.streak, newlyDoneQuests: [], contractCompleted: null };
      saveState();
      if (passed) {
        sfx("win");
        haptic("success");
      } else {
        sfx("err");
        haptic("error");
      }

      const reviewHtml = blitzMistakes.length
        ? `<details class="blitz-review-card">
            <summary class="blitz-review-head">Разбор ошибок (${blitzMistakes.length})</summary>
            <div class="blitz-review-list">
              ${blitzMistakes.map((m) => `
                <div class="blitz-review-item">
                  <div class="blitz-review-q">${m.statement}</div>
                  <div class="blitz-review-ans">Верно: <strong class="${m.isTruth ? "tag-truth" : "tag-trap"}">${m.isTruth ? "Правда" : "Ловушка"}</strong>${m.explain ? ` — ${m.explain}` : ""}</div>
                </div>
              `).join("")}
            </div>
          </details>`
        : "";

      const pane = setModalScene(`
        ${passed ? renderStreakFlameScene(streakRes) : ""}
        ${passed ? renderNewlyDoneQuestsHtml(streakRes) : ""}
        <div class="hero-card" ${!passed ? 'style="border-color:var(--err);"' : ""}>
          <div class="hero-tag" ${!passed ? 'style="color:var(--err);"' : ""}>
            ${passed ? `${isPerfect ? "👑 ЧИСТЫЙ БЛИЦ" : "БЛИЦ ЗАВЕРШЁН"} · +${bonusSparks} ✦` : "НУЖНО ПОТОЧНЕЕ"}
          </div>
          <div class="big-num">${hits} <span style="font-size:18px;color:var(--text-2);">/ ${pool.length}</span></div>
          <p class="hero-lead">${passed ? `Максимальное комбо в спринте: <strong>x${maxCombo}</strong>.` : `Для зачёта блица нужно минимум ${Math.ceil(pool.length * 0.5)}/${pool.length}.`}</p>
        </div>
        ${renderFinaleSpeed(earned, `${hits}/${pool.length}`, `${sec} с`, "ТЕМП")}
        ${reviewHtml}
        ${!passed ? `<button class="btn-primary" id="blitzRetry" type="button">Повторить блиц</button><button class="btn-secondary" id="blitzDone" type="button">Закрыть</button>` : `<button class="btn-primary" id="blitzDone" type="button">Забрать опыт</button>`}
      `, true);
      if (passed) { bindFinaleQuestButtons(pane); launchConfetti(); }
      pane.querySelector("#blitzDone").onclick = () => { sfx("tap"); shouldScrollActive = true; closeModal(); };
      const br = pane.querySelector("#blitzRetry");
      if (br) br.onclick = () => { sfx("tap"); launchBlitz(completeLessonId); };
    }

    function nextCard() {
      setModalProgress(idx / pool.length, idx > 0);
      if (idx >= pool.length || secLeft <= 0) { finishBlitz(); return; }
      const tf = pool[idx];
      const pane = setModalScene(`
        <div class="prompt-context">ТЕЗИС ${idx + 1} ИЗ ${pool.length} · ${tf.tag}</div>
        <div class="prompt-card">
          <p class="prompt-main">${tf.statement}</p>
          ${renderVisual(tf.visual)}
        </div>
        <div class="truth-grid">
          <button type="button" class="truth-btn" data-btf="1"><span style="font-size:22px;">✓</span><span>Правда</span></button>
          <button type="button" class="truth-btn" data-btf="0"><span style="font-size:22px;">✕</span><span>Ловушка</span></button>
        </div>
      `, idx > 0);
      let locked = false;
      pane.querySelectorAll("[data-btf]").forEach((btn) => {
        btn.onclick = () => {
          if (locked) return;
          locked = true;
          const ok = (btn.getAttribute("data-btf") === "1") === tf.isTruth;
          if (ok) {
            hits++;
            combo++;
            if (combo > maxCombo) maxCombo = combo;
            btn.classList.add("correct");
            triggerPop(btn);
          } else {
            combo = 0;
            if (tf && tf.id) addMistakeToBank(tf.id);
            blitzMistakes.push({ statement: tf.statement, isTruth: tf.isTruth, explain: tf.explain });
            btn.classList.add("wrong");
            triggerShake(btn);
          }
          setComboBadge(combo);
          earned += awardStepXp("calc", ok, combo).gain;
          sfx(ok ? "ok" : "err", combo);
          haptic(ok ? "light" : "error");
          regTimeout(() => { idx++; nextCard(); }, 280);
        };
      });
    }

    const intro = setModalScene(`
      <div class="prompt-card">
        <p class="prompt-main">60 секунд на 12 коротких тезисов: жми <strong>Правда</strong> или <strong>Ловушка</strong> как можно точнее и быстрее.</p>
      </div>
      <button class="btn-primary" id="blitzStartBtn" type="button">Старт Блица</button>
    `, false);
    intro.querySelector("#blitzStartBtn").onclick = () => {
      getAudioCtx();
      sfx("tap");
      startClock();
      nextCard();
    };
  }

  // --- 4. Focus Menu & Formats ---
  function openFocusMenu() {
    const pane = setModalScene(`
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
    `, false);
    openModal("ПОЛИГОН · ВЫДЕРЖКА", "Выбери формат", false);
    document.getElementById("modalBody").appendChild(pane);

    pane.querySelector("#goOddOne").onclick = () => { sfx("tap"); haptic("medium"); launchOddOneOut(null); };
    pane.querySelector("#goAntiBait").onclick = () => { sfx("tap"); haptic("medium"); launchAntiBait(null); };
    pane.querySelector("#goMatrixSet").onclick = () => {
      sfx("tap");
      haptic("medium");
      state.matrixAttempts += 1;
      saveState();
      const mats = GEN.generateMatrixSet(5, "m-" + Date.now()).map((m, i) => ({
        kind: "matrix", track: "focus", label: `МАТРИЦА ${i + 1} ИЗ 5`, item: m
      }));
      runMixedSession("ВЫДЕРЖКА", "Прогрессивные матрицы", mats, null);
    };
    pane.querySelector("#goNBack").onclick = () => { sfx("tap"); haptic("medium"); launchNBack(null); };
  }

  function launchOddOneOut(completeLessonId) {
    const rounds = GEN.generateOddOneOut(5, "odd-" + Date.now());
    let idx = 0, hits = 0, combo = 0, maxCombo = 0, earned = 0;
    const startedAt = Date.now();
    openModal("ВЫДЕРЖКА · ВНИМАНИЕ", "Поиск сбоя 4×4", true);

    function renderGrid() {
      setModalProgress(idx / rounds.length, idx > 0);
      if (idx >= rounds.length) {
        setComboBadge(0);
        const sec = ((Date.now() - startedAt) / 1000).toFixed(1);
        const passed = hits >= Math.ceil(rounds.length * 0.5);
        let bonusSparks = passed ? 5 : 0;
        const isPerfect = hits === rounds.length;
        if (passed && completeLessonId) {
          const res = completeCampaignLesson(completeLessonId, isPerfect);
          if (res.perfectBonus) bonusSparks += res.perfectBonus;
        }
        if (passed) state.sparks = (state.sparks || 0) + 5;
        const streakRes = passed
          ? markDailyExerciseDone({ xp: earned, correct: hits, perfect: isPerfect, isPolygon: !completeLessonId, isMetricTrainer: false })
          : { extended: false, prevStreak: state.streak, newStreak: state.streak, newlyDoneQuests: [], contractCompleted: null };
        saveState();
        if (passed) {
          sfx("win");
          haptic("success");
        } else {
          sfx("err");
          haptic("error");
        }
        const pane = setModalScene(`
          ${passed ? renderStreakFlameScene(streakRes) : ""}
          ${passed ? renderNewlyDoneQuestsHtml(streakRes) : ""}
          <div class="hero-card" ${!passed ? 'style="border-color:var(--err);"' : ""}>
            <div class="hero-tag" ${!passed ? 'style="color:var(--err);"' : ""}>
              ${passed ? `${isPerfect ? "👑 ИДЕАЛЬНО" : "СКАН ЗАВЕРШЁН"} · +${bonusSparks} ✦` : "НУЖНО ВНИМАТЕЛЬНЕЕ"}
            </div>
            <div class="big-num">${hits} <span style="font-size:16px;color:var(--text-2);">/ ${rounds.length}</span></div>
            <p class="hero-lead">${passed ? `Все ${rounds.length} сеток пройдены за ${sec} с — чем быстрее темп, тем выше концентрация.` : `Нужно минимум ${Math.ceil(rounds.length * 0.5)}/${rounds.length} верных сеток.`}</p>
          </div>
          ${renderFinaleSpeed(earned, `x${maxCombo}`, `${sec} с`, "КОМБО")}
          ${!passed ? `<button class="btn-primary" id="oddRetry">Повторить</button><button class="btn-secondary" id="oddDone">Закрыть</button>` : `<button class="btn-primary" id="oddDone">Забрать опыт</button>`}
        `, true);
        if (passed) { bindFinaleQuestButtons(pane); launchConfetti(); }
        pane.querySelector("#oddDone").onclick = () => { sfx("tap"); shouldScrollActive = true; closeModal(); };
        const oddRetryBtn = pane.querySelector("#oddRetry");
        if (oddRetryBtn) oddRetryBtn.onclick = () => { sfx("tap"); launchOddOneOut(completeLessonId); };
        return;
      }

      const r = rounds[idx];
      let locked = false;
      const pane = setModalScene(`
        <div class="prompt-context">СЕТКА ${idx + 1} ИЗ ${rounds.length} · НАЙДИ 1 ЛИШНИЙ ЭЛЕМЕНТ</div>
        <div class="odd-grid">
          ${r.cells.map((c, ci) => `<button type="button" class="odd-cell" data-ci="${ci}">${GEN.renderCellSvg(c)}</button>`).join("")}
        </div>
      `, idx > 0);
      pane.querySelectorAll("[data-ci]").forEach((btn) => {
        btn.onclick = () => {
          if (locked) return;
          locked = true;
          const pick = parseInt(btn.getAttribute("data-ci"), 10);
          const ok = pick === r.oddIdx;
          if (ok) {
            hits++;
            combo++;
            if (combo > maxCombo) maxCombo = combo;
            triggerPop(btn);
          } else {
            combo = 0;
            triggerShake(btn);
            const real = pane.querySelector(`[data-ci="${r.oddIdx}"]`);
            if (real) real.classList.add("flash-ok");
          }
          setComboBadge(combo);
          earned += awardStepXp("focus", ok, combo).gain;
          btn.classList.add(ok ? "flash-ok" : "flash-err");
          sfx(ok ? "ok" : "err", combo);
          haptic(ok ? "light" : "error");
          regTimeout(() => { idx++; renderGrid(); }, 460);
        };
      });
    }

    renderGrid();
  }

  function launchAntiBait(completeLessonId) {
    const baits = ["СРОЧНО ЖМИ!", "БОНУС ×10", "СЕКРЕТ +40 IQ", "ПОСЛЕДНИЙ ШАНС"];
    const total = 12;
    let step = 0, hits = 0, baitClicks = 0, misses = 0, curKind = "wait", responded = false;
    openModal("ВЫДЕРЖКА · 30 СЕК", "Анти-приманка", true);

    const intro = setModalScene(`
      <div class="prompt-card">
        <p class="prompt-main">Правило одно: нажимай только на <strong>ЗЕЛЁНЫЙ «ЦЕЛЬ»</strong>. Оранжевые кликбейт-приманки пропускай.</p>
      </div>
      <button class="btn-primary" id="abStart">Начать (12 сигналов)</button>
    `, false);
    intro.querySelector("#abStart").onclick = () => {
      getAudioCtx();
      sfx("tap");
      nextStimulus();
    };

    function nextStimulus() {
      setModalProgress(step / total, step > 0);
      if (step >= total) {
        const targetsTotal = Math.max(1, hits + misses);
        const accPct = Math.max(0, Math.round(((hits - baitClicks) / targetsTotal) * 100));
        const passed = hits > 0 && accPct >= 50;
        const xpGain = awardBonusXp("focus", Math.max(5, hits * 5 - baitClicks * 3));
        let bonusSparks = passed ? 5 : 0;
        const isPerfect = passed && baitClicks === 0 && misses === 0;
        if (passed && completeLessonId) {
          const res = completeCampaignLesson(completeLessonId, isPerfect);
          if (res.perfectBonus) bonusSparks += res.perfectBonus;
        }
        if (passed) state.sparks = (state.sparks || 0) + 5;
        const streakRes = passed
          ? markDailyExerciseDone({ xp: xpGain, correct: hits, perfect: isPerfect, isPolygon: !completeLessonId, isMetricTrainer: false })
          : { extended: false, prevStreak: state.streak, newStreak: state.streak, newlyDoneQuests: [], contractCompleted: null };
        saveState();
        if (passed) {
          sfx("win");
          haptic("success");
        } else {
          sfx("err");
          haptic("error");
        }
        const pane = setModalScene(`
          ${passed ? renderStreakFlameScene(streakRes) : ""}
          ${passed ? renderNewlyDoneQuestsHtml(streakRes) : ""}
          <div class="hero-card" ${!passed ? 'style="border-color:var(--err);"' : ""}>
            <div class="hero-tag" ${!passed ? 'style="color:var(--err);"' : ""}>
              ${passed ? `${isPerfect ? "👑 ЖЕЛЕЗНАЯ ВЫДЕРЖКА" : "ВЫДЕРЖКА"} · +${bonusSparks} ✦` : "ПОТРЕНИРУЙ ВЫДЕРЖКУ"}
            </div>
            <div class="big-num">${hits} <span style="font-size:16px;color:var(--text-2);">попаданий</span></div>
            <p class="hero-lead">Срывов на приманку: <strong>${baitClicks}</strong> · Пропусков: <strong>${misses}</strong>${!passed ? " · Нужно ≥ 50% и хотя бы 1 попадание." : "."}</p>
          </div>
          ${renderFinaleAccuracy(xpGain, Math.min(100, accPct), `${baitClicks} срыв.`, passed, "СРЫВЫ")}
          ${!passed ? `<button class="btn-primary" id="abRetry">Повторить</button><button class="btn-secondary" id="abDone">Закрыть</button>` : `<button class="btn-primary" id="abDone">Забрать опыт</button>`}
        `, true);
        if (passed) { bindFinaleQuestButtons(pane); launchConfetti(); }
        pane.querySelector("#abDone").onclick = () => { sfx("tap"); shouldScrollActive = true; closeModal(); };
        const abRetryBtn = pane.querySelector("#abRetry");
        if (abRetryBtn) abRetryBtn.onclick = () => { sfx("tap"); launchAntiBait(completeLessonId); };
        return;
      }

      responded = false;
      const isBait = Math.random() < 0.45;
      curKind = isBait ? "bait" : "go";
      const label = isBait ? baits[Math.floor(Math.random() * baits.length)] : "ЦЕЛЬ · ЖМИ";

      const pane = setModalScene(`
        <div class="prompt-context">СИГНАЛ ${step + 1} / ${total} · ПОПАДАНИЙ: ${hits} · СРЫВОВ: ${baitClicks}</div>
        <div id="abPad" class="pvt-pad ${curKind}">
          <div style="font-size:24px;font-weight:800;color:${isBait ? "var(--accent)" : "var(--ok)"};">${label}</div>
          <div style="font-size:12px;color:var(--text-2);margin-top:6px;">${isBait ? "Не нажимай — это приманка" : "Быстрое касание!"}</div>
        </div>
      `, false);

      const pad = pane.querySelector("#abPad");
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
          triggerShake(pad);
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
  function launchPVT(trialsTotal) {
    let trial = 0, phase = "wait", goAt = 0, waitTimer = null, interrupted = false;
    const times = [];
    openModal("ЗАМЕР СОСТОЯНИЯ", "Скорость реакции (PVT)", true);

    const onVisChange = () => {
      if (document.hidden) {
        if (phase === "wait" || phase === "go") {
          cancelRegTimeout(waitTimer);
          waitTimer = null;
          phase = "paused";
          interrupted = true;
        }
      } else if (interrupted && phase === "paused") {
        interrupted = false;
        showToast("Замер прерван — повтор попытки");
        nextTrial();
      }
    };
    document.addEventListener("visibilitychange", onVisChange);
    activeCleanups.push(() => document.removeEventListener("visibilitychange", onVisChange));

    function drawIntro() {
      const pane = setModalScene(`
        <div class="prompt-card">
          <p class="prompt-main">Нажимай на экран сразу, как появится зелёный сигнал. ${trialsTotal} замеров, около 20 секунд.</p>
        </div>
        <button class="btn-primary" id="pvtStart">Начать замер</button>
      `, false);
      pane.querySelector("#pvtStart").onclick = () => {
        getAudioCtx();
        sfx("tap");
        nextTrial();
      };
    }

    function nextTrial() {
      setModalProgress(trial / trialsTotal, trial > 0);
      if (trial >= trialsTotal) { finish(); return; }
      phase = "wait";
      const pane = setModalScene(`
        <div class="prompt-context">ЗАМЕР ${trial + 1} ИЗ ${trialsTotal}</div>
        <div id="pvtPad" class="pvt-pad waiting">
          <div style="font-size:19px;font-weight:800;">Жди зелёного сигнала...</div>
        </div>
      `, false);
      const pad = pane.querySelector("#pvtPad");
      pad.addEventListener("pointerdown", () => {
        if (phase === "wait") {
          phase = "early";
          cancelRegTimeout(waitTimer);
          waitTimer = null;
          sfx("err");
          haptic("error");
          pad.className = "pvt-pad early";
          triggerShake(pad);
          pad.innerHTML = `<div style="font-size:19px;font-weight:800;">Рано!</div>`;
          regTimeout(nextTrial, 750);
        } else if (phase === "go") {
          const rt = Math.round(performance.now() - goAt);
          if (rt > 5000) {
            phase = "pause";
            sfx("err");
            haptic("error");
            pad.className = "pvt-pad early";
            pad.innerHTML = `<div style="font-size:17px;font-weight:800;">Слишком долго (&gt;5 с) — повтор</div>`;
            regTimeout(nextTrial, 750);
            return;
          }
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
        waitTimer = null;
        if (phase !== "wait") return;
        phase = "go";
        goAt = performance.now();
        pad.className = "pvt-pad go";
        pad.innerHTML = `<div style="font-size:26px;font-weight:800;color:var(--ok);">ЖМИ!</div>`;
        playTone(640, 65, "sine", 0.08, 0);
      }, 1100 + Math.random() * 2100);
    }

    function finish() {
      setModalProgress(1, true);
      const sorted = times.slice().sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)] || 280;
      const lapses = times.filter((t) => t > 400).length;
      const entry = {
        ts: Date.now(),
        medianMs: median,
        lapses,
        sleepBucket: state.checkin.sleepBucket,
        screenBucket: state.checkin.screenBucket
      };
      state.pvtHistory.push(entry);
      if (state.pvtHistory.length > 150) state.pvtHistory.shift();

      const xpGain = awardBonusXp("speed", median <= 265 ? 35 : median <= 325 ? 25 : 15);
      state.sparks = (state.sparks || 0) + 5;
      const streakRes = markDailyExerciseDone({ xp: xpGain, correct: times.length, perfect: lapses === 0, isPolygon: true, isMetricTrainer: true });
      saveState();
      sfx("win");
      launchConfetti();
      haptic("success");

      const note = median <= 265 ? "Ясная голова, высокий темп." : median <= 325 ? "Нормальный рабочий темп." : "Есть утомление или влияние недосыпа.";

      function drawFinish(animate) {
        const pane = setModalScene(`
          ${renderStreakFlameScene(streakRes)}
          ${renderNewlyDoneQuestsHtml(streakRes)}
          <div class="hero-card">
            <div class="hero-tag">ИТОГ PVT · +5 ✦</div>
            <div class="big-num">${median} <span style="font-size:16px;color:var(--text-2);">мс</span></div>
            <p class="hero-lead">${note} Сбоев >400 мс: ${lapses}.</p>
          </div>
          ${renderFinaleSpeed(xpGain, `${lapses} сб.`, `${median} мс`, "СБОЕВ")}
          <div class="card">
            <div class="section-title" style="margin-bottom:4px;">Отметка сна для этого замера</div>
            <div class="chip-row">
              ${[["<6", "<6 ч"], ["6-7", "6–7 ч"], ["7-8", "7–8 ч"], ["8+", "8+ ч"]].map(([k, lbl]) => `
                <button type="button" class="chip-opt ${entry.sleepBucket === k ? "active" : ""}" data-pvt-sleep="${k}">${lbl}</button>
              `).join("")}
            </div>
          </div>
          <button class="btn-primary" id="pvtDone">Сохранить результат</button>
        `, animate);
        pane.querySelectorAll("[data-pvt-sleep]").forEach((b) => {
          b.onclick = () => {
            const val = b.getAttribute("data-pvt-sleep");
            entry.sleepBucket = val;
            state.checkin.sleepBucket = val;
            saveState();
            sfx("tap");
            drawFinish(false);
          };
        });
        bindFinaleQuestButtons(pane);
        pane.querySelector("#pvtDone").onclick = () => { sfx("tap"); closeModal(); };
      }

      drawFinish(true);
    }

    drawIntro();
  }

  function getShareUrl(duelSeed) {
    const botParam = new URLSearchParams(window.location.search).get("bot");
    if (botParam && duelSeed) {
      return `https://t.me/${encodeURIComponent(botParam)}?start=duel_${encodeURIComponent(duelSeed)}`;
    }
    if (botParam) {
      return `https://t.me/${encodeURIComponent(botParam)}`;
    }
    const base = window.location.origin + window.location.pathname;
    return duelSeed ? `${base}?duel=${encodeURIComponent(duelSeed)}` : base;
  }

  function shareTextOrUrl(text, url) {
    const fullText = url ? `${text}\n${url}` : text;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(fullText).catch(() => {});
    }
    const inTelegramClient = !!(tg && tg.openTelegramLink && (tg.initData || (tg.platform && tg.platform !== "unknown")));
    if (inTelegramClient && url && !/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(url)) {
      const tgShare = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
      tg.openTelegramLink(tgShare);
      return;
    }
    showToast("Результат и ссылка скопированы");
  }

  function loadSameOriginImage(src) {
    return new Promise((resolve) => {
      if (!src) { resolve(null); return; }
      const img = new Image();
      const done = (ok) => resolve(ok && img.naturalWidth > 0 ? img : null);
      img.onload = () => done(true);
      img.onerror = () => done(false);
      img.src = src;
    });
  }

  function canvasRoundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function drawCoverArt(ctx, img, x, y, w, h) {
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    const dx = x + (w - dw) / 2;
    const dy = y + (h - dh) * 0.35;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
  }

  async function buildShareCardPng(opts) {
    const W = 900;
    const H = 1350;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    const gallery = DATA.artGallery || [];
    const myArt = state.equippedBanner ? gallery.find((a) => a.id === state.equippedBanner) : null;
    const oppArt = opts && opts.opp && opts.opp.bannerId
      ? gallery.find((a) => a.id === opts.opp.bannerId)
      : null;

    const [bannerImg, oppImg] = await Promise.all([
      loadSameOriginImage(myArt ? myArt.img : ""),
      loadSameOriginImage(oppArt ? oppArt.img : "")
    ]);

    // Clean flat dark card helper matching Cortex UI (no gradients or glow)
    const drawCard = (x, y, w, h, r, borderCol) => {
      ctx.fillStyle = "#141720";
      canvasRoundRectPath(ctx, x, y, w, h, r);
      ctx.fill();
      ctx.strokeStyle = borderCol || "#2D3444";
      ctx.lineWidth = 2.5;
      ctx.stroke();
    };

    // 1. Clean base background + crisp top painting banner
    ctx.fillStyle = "#0B0D11";
    ctx.fillRect(0, 0, W, H);

    if (bannerImg) {
      drawCoverArt(ctx, bannerImg, 0, 0, W, 465);
      const grad = ctx.createLinearGradient(0, 0, 0, 470);
      grad.addColorStop(0, "rgba(11,13,17,0.08)");
      grad.addColorStop(0.4, "rgba(11,13,17,0.30)");
      grad.addColorStop(0.78, "rgba(11,13,17,0.86)");
      grad.addColorStop(1, "rgba(11,13,17,1)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, 470);
    } else {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, 465);
      bgGrad.addColorStop(0, "#161A24");
      bgGrad.addColorStop(1, "#11141C");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, 465);
    }

    // Clean subtle gold outer border
    ctx.strokeStyle = "rgba(242, 184, 75, 0.45)";
    ctx.lineWidth = 3;
    canvasRoundRectPath(ctx, 18, 18, W - 36, H - 36, 36);
    ctx.stroke();

    // Top brand stamp + right tag
    ctx.fillStyle = "rgba(15, 17, 23, 0.84)";
    canvasRoundRectPath(ctx, 48, 44, 252, 52, 26);
    ctx.fill();
    ctx.strokeStyle = "rgba(235, 106, 66, 0.72)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#EB6A42";
    ctx.font = "800 24px monospace";
    ctx.textAlign = "left";
    ctx.fillText("CORTEX · LAB", 76, 78);

    const rightTag = opts.mode === "duel"
      ? `ДУЭЛЬ · ${String(opts.seed || "").toUpperCase()}`
      : (opts.mode === "session" ? "ТРЕНИРОВКА" : "ПРОФИЛЬ");
    ctx.fillStyle = "rgba(15, 17, 23, 0.84)";
    canvasRoundRectPath(ctx, W - 320, 44, 272, 52, 26);
    ctx.fill();
    ctx.strokeStyle = "#343B4D";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "800 23px monospace";
    ctx.textAlign = "center";
    ctx.fillText(rightTag, W - 184, 78);

    // Player identity row
    const user = getTelegramUserProfile();
    const ov = getOverallLevelInfo();

    ctx.fillStyle = "#EB6A42";
    canvasRoundRectPath(ctx, 52, 240, 106, 106, 28);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "800 50px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(user.initial, 105, 310);

    ctx.textAlign = "left";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "800 44px sans-serif";
    ctx.fillText(String(user.name).slice(0, 18), 182, 288);

    // Level & streak pills
    ctx.fillStyle = "rgba(11, 13, 19, 0.78)";
    canvasRoundRectPath(ctx, 182, 308, 206, 42, 21);
    ctx.fill();
    ctx.strokeStyle = "rgba(242, 184, 75, 0.85)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#FAD068";
    ctx.font = "800 22px monospace";
    ctx.textAlign = "center";
    ctx.fillText(`УРОВЕНЬ ${ov.level}`, 285, 337);

    ctx.fillStyle = "rgba(11, 13, 19, 0.78)";
    canvasRoundRectPath(ctx, 404, 308, 198, 42, 21);
    ctx.fill();
    ctx.strokeStyle = "rgba(235, 106, 66, 0.85)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#FF9E70";
    ctx.fillText(`СЕРИЯ ${state.streak} ДН.`, 503, 337);

    if (myArt) {
      const bannerTitle = myArt.title.slice(0, 32);
      ctx.font = "700 21px sans-serif";
      const lblW = ctx.measureText("Баннер:").width;
      const titleW = ctx.measureText(bannerTitle).width;
      const pillW = Math.min(W - 104, Math.max(280, Math.ceil(lblW + titleW + 58)));
      ctx.fillStyle = "rgba(15, 18, 26, 0.84)";
      canvasRoundRectPath(ctx, 52, 376, pillW, 42, 21);
      ctx.fill();
      ctx.strokeStyle = "rgba(242, 184, 75, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.textAlign = "left";
      ctx.fillStyle = "#F2B84B";
      ctx.fillText("Баннер:", 72, 405);
      ctx.fillStyle = "#F4F6FB";
      ctx.fillText(bannerTitle, 72 + lblW + 10, 405);
    }

    // Main content block (y: 446..1180)
    if (opts.mode === "duel") {
      const hasOpp = !!opts.opp;
      const badgeColor = !hasOpp ? "#EB6A42" : (opts.won ? "#36B37E" : opts.tie ? "#F2B84B" : "#E25B5B");
      const badgeText = !hasOpp ? "ВЫЗОВ НА БАТТЛ" : (opts.won ? "ПОБЕДА В ДУЭЛИ" : opts.tie ? "РОВНАЯ НИЧЬЯ" : "СОПЕРНИК ВПЕРЕДИ");

      drawCard(48, 446, W - 96, 334, 28, badgeColor);

      ctx.textAlign = "center";
      ctx.fillStyle = badgeColor;
      ctx.font = "800 28px monospace";
      ctx.fillText(badgeText, W / 2, 504);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "800 104px monospace";
      ctx.fillText(`${opts.score} / ${opts.total || 5}`, W / 2, 616);

      ctx.fillStyle = "#CBD3E3";
      ctx.font = "700 32px monospace";
      ctx.fillText(`Время: ${opts.sec} с`, W / 2, 668);

      const pat = Array.isArray(opts.pattern) ? opts.pattern : [];
      if (pat.length) {
        const sq = 46;
        const gap = 14;
        const startX = (W - (pat.length * sq + (pat.length - 1) * gap)) / 2;
        pat.forEach((ok, idx) => {
          const sx = startX + idx * (sq + gap);
          ctx.fillStyle = ok ? "#36B37E" : "#E25B5B";
          canvasRoundRectPath(ctx, sx, 704, sq, sq, 10);
          ctx.fill();
        });
      }

      if (hasOpp) {
        const drawSideCard = (x, titleLbl, artObj, imgObj, metaText, accent) => {
          drawCard(x, 808, 386, 356, 24, accent);
          ctx.save();
          canvasRoundRectPath(ctx, x + 16, 824, 354, 176, 14);
          ctx.clip();
          if (imgObj) {
            drawCoverArt(ctx, imgObj, x + 16, 824, 354, 176);
          } else {
            ctx.fillStyle = "#1E2536";
            ctx.fillRect(x + 16, 824, 354, 176);
          }
          ctx.restore();
          ctx.textAlign = "left";
          ctx.fillStyle = "#CBD3E3";
          ctx.font = "700 23px monospace";
          ctx.fillText(titleLbl.slice(0, 22), x + 22, 1042);
          ctx.fillStyle = "#FFFFFF";
          ctx.font = "800 36px monospace";
          ctx.fillText(metaText, x + 22, 1094);
          ctx.fillStyle = accent;
          ctx.font = "700 21px sans-serif";
          ctx.fillText(artObj ? artObj.title.slice(0, 24) : "Без баннера", x + 22, 1138);
        };
        drawSideCard(48, `ТЫ · УР. ${ov.level}`, myArt, bannerImg, `${opts.score}/5 · ${opts.sec} с`, "#EB6A42");
        const oppName = String(opts.opp.name || "Соперник");
        const oppLvlLbl = opts.opp.level ? `${oppName} · УР. ${opts.opp.level}` : oppName;
        drawSideCard(466, oppLvlLbl, oppArt, oppImg, `${opts.opp.score}/5 · ${opts.opp.sec} с`, "#4FA8E8");
      } else {
        drawCard(48, 808, W - 96, 356, 24, "#EB6A42");
        ctx.textAlign = "center";
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "800 38px sans-serif";
        ctx.fillText("Попробуй побить мой результат", W / 2, 954);
        ctx.fillStyle = "#F2B84B";
        ctx.font = "800 44px monospace";
        ctx.fillText(`КОД: ${String(opts.seed || "").toUpperCase()}`, W / 2, 1024);
      }
    } else if (opts.mode === "session") {
      const heroCol = opts.accPct === 100 ? "#F2B84B" : "#36B37E";
      drawCard(48, 446, W - 96, 384, 28, heroCol);

      ctx.textAlign = "center";
      ctx.fillStyle = heroCol;
      ctx.font = "800 28px monospace";
      ctx.fillText(opts.accPct === 100 ? "ИДЕАЛЬНО · 100%" : "УРОК ПРОЙДЕН", W / 2, 506);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "800 36px sans-serif";
      ctx.fillText(String(opts.title || "Тренировка").slice(0, 30), W / 2, 562);

      ctx.font = "800 104px monospace";
      ctx.fillText(`${opts.score} / ${opts.total}`, W / 2, 680);

      const pat = Array.isArray(opts.pattern) ? opts.pattern : [];
      if (pat.length) {
        const sq = 46;
        const gap = 14;
        const startX = (W - (pat.length * sq + (pat.length - 1) * gap)) / 2;
        pat.forEach((ok, idx) => {
          ctx.fillStyle = ok ? "#36B37E" : "#E25B5B";
          canvasRoundRectPath(ctx, startX + idx * (sq + gap), 722, sq, sq, 10);
          ctx.fill();
        });
      }

      const cards = [
        { k: "ОПЫТ", v: `+${opts.xp || 0}`, col: "#F2B84B" },
        { k: "ТОЧНОСТЬ", v: `${opts.accPct || 0}%`, col: "#36B37E" },
        { k: "КОМБО", v: `x${opts.maxCombo || 1}`, col: "#4FA8E8" }
      ];
      cards.forEach((c, idx) => {
        const cx = 48 + idx * 274;
        drawCard(cx, 862, 256, 264, 24, c.col);
        ctx.textAlign = "center";
        ctx.fillStyle = c.col;
        ctx.font = "800 25px monospace";
        ctx.fillText(c.k, cx + 128, 938);
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "800 68px monospace";
        ctx.fillText(c.v, cx + 128, 1044);
      });
    } else {
      // Progress / Radar Mode
      const kpis = [
        { k: "ВСЕГО XP", v: String(totalXp(state)), col: "#EB6A42" },
        { k: "ИДЕАЛЬНО", v: String(state.campaign.perfect.length), col: "#F2B84B" },
        { k: "РЕАКЦИЯ", v: String(opts.bestPvt || "—"), col: "#4FA8E8" }
      ];
      kpis.forEach((c, idx) => {
        const cx = 48 + idx * 274;
        drawCard(cx, 446, 256, 178, 22, c.col);
        ctx.textAlign = "center";
        ctx.fillStyle = "#CBD3E3";
        ctx.font = "800 24px monospace";
        ctx.fillText(c.k, cx + 128, 502);
        ctx.fillStyle = c.col;
        ctx.font = "800 56px monospace";
        ctx.fillText(c.v, cx + 128, 582);
      });

      // Radar block (clean flat surface)
      drawCard(48, 650, W - 96, 524, 26, "#343B4D");

      const cx = W / 2;
      const cy = 934;
      const maxR = 128;

      ctx.textAlign = "left";
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "800 28px monospace";
      ctx.fillText("ПРОФИЛЬ НАВЫКОВ", 82, 708);

      const tracks = RADAR_AXES;
      const levels = tracks.map((t) => getLevelInfo(state.xp[t.key]).level);
      const maxLvl = Math.max(5, ...levels);
      const pt = (i, r) => {
        const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
        return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
      };

      tracks.forEach((_, i) => {
        const [ox, oy] = pt(i, maxR);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(ox, oy);
        ctx.strokeStyle = "rgba(155, 168, 194, 0.22)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });

      [1, 0.66, 0.33].forEach((frac, idx) => {
        ctx.beginPath();
        tracks.forEach((_, i) => {
          const [px, py] = pt(i, maxR * frac);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.strokeStyle = idx === 0 ? "#49546E" : "#343D52";
        ctx.lineWidth = 2;
        ctx.stroke();
      });

      ctx.beginPath();
      const polyPts = tracks.map((_, i) => {
        const r = Math.max(24, (levels[i] / maxLvl) * maxR);
        return pt(i, r);
      });
      polyPts.forEach(([px, py], i) => {
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();

      ctx.fillStyle = "rgba(235, 106, 66, 0.32)";
      ctx.fill();
      ctx.strokeStyle = "#EB6A42";
      ctx.lineWidth = 4;
      ctx.stroke();

      polyPts.forEach(([px, py]) => {
        ctx.beginPath();
        ctx.arc(px, py, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = "#FFFFFF";
        ctx.fill();
        ctx.strokeStyle = "#EB6A42";
        ctx.lineWidth = 2.5;
        ctx.stroke();
      });

      tracks.forEach((t, i) => {
        const [rawLx, ly] = pt(i, maxR + 56);
        const lx = i === 1 ? rawLx + 16 : (i === 4 ? rawLx - 16 : rawLx);
        const leftTxt = `${t.label} · `;
        const rightTxt = String(levels[i]);
        ctx.textAlign = "left";
        ctx.font = "700 26px sans-serif";
        const w1 = ctx.measureText(leftTxt).width;
        ctx.font = "800 26px monospace";
        const w2 = ctx.measureText(rightTxt).width;
        const startX = lx - (w1 + w2) / 2;
        ctx.fillStyle = "#F4F6FB";
        ctx.font = "700 26px sans-serif";
        ctx.fillText(leftTxt, startX, ly + 8);
        ctx.fillStyle = "#F2B84B";
        ctx.font = "800 26px monospace";
        ctx.fillText(rightTxt, startX + w1, ly + 8);
      });
    }

    // Footer bar
    ctx.strokeStyle = "rgba(255, 255, 255, 0.10)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(48, 1212);
    ctx.lineTo(W - 48, 1212);
    ctx.stroke();

    ctx.fillStyle = "rgba(235, 106, 66, 0.16)";
    canvasRoundRectPath(ctx, 48, 1236, 332, 50, 25);
    ctx.fill();
    ctx.strokeStyle = "rgba(235, 106, 66, 0.55)";
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = "#FF9E70";
    ctx.font = "800 24px monospace";
    ctx.fillText("@cortex_lab_iq_bot", 214, 1269);

    ctx.textAlign = "right";
    ctx.fillStyle = "#CBD3E3";
    ctx.font = "700 24px sans-serif";
    ctx.fillText("Тренажёр ясности и внимания", W - 48, 1269);

    const dataUrl = canvas.toDataURL("image/png");
    const blob = await new Promise((resolve) => {
      if (canvas.toBlob) canvas.toBlob((b) => resolve(b), "image/png");
      else resolve(null);
    });
    return { dataUrl, blob };
  }

  function openShareCardModal({ modalTitle, cardOpts, shareText, shareUrl }) {
    openModal("ШЕРИНГ · PNG", modalTitle || "Карточка результата", false);
    const pane = setModalScene(`
      <div class="share-card-wrap">
        <div class="share-card-skeleton" id="shareCardSkeleton">Собираем PNG-карточку…</div>
        <img class="share-card-img hidden" id="shareCardPreview" alt="Карточка Cortex" />
      </div>
      <button class="btn-primary" id="btnShareCardNative" type="button" disabled>Отправить картинку (Stories / чат)</button>
      <button class="btn-secondary" id="btnShareCardSave" type="button" disabled>Сохранить PNG</button>
      <button class="btn-secondary" id="btnShareCardLink" type="button">Отправить текстом и ссылкой</button>
    `, false);

    let generated = null;
    const imgEl = pane.querySelector("#shareCardPreview");
    const skelEl = pane.querySelector("#shareCardSkeleton");
    const btnNative = pane.querySelector("#btnShareCardNative");
    const btnSave = pane.querySelector("#btnShareCardSave");
    const btnLink = pane.querySelector("#btnShareCardLink");

    const triggerDownload = () => {
      if (!generated || !generated.dataUrl) return;
      const a = document.createElement("a");
      a.href = generated.dataUrl;
      a.download = `cortex-${cardOpts.mode || "card"}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    };

    buildShareCardPng(cardOpts).then((res) => {
      generated = res;
      if (!pane.isConnected) return;
      if (imgEl && skelEl) {
        imgEl.src = res.dataUrl;
        skelEl.classList.add("hidden");
        imgEl.classList.remove("hidden");
      }
      if (btnNative) btnNative.disabled = false;
      if (btnSave) btnSave.disabled = false;
    }).catch(() => {
      if (skelEl) skelEl.textContent = "Не удалось собрать PNG — отправь текстом ниже";
    });

    if (btnNative) {
      btnNative.onclick = async () => {
        sfx("tap");
        haptic("medium");
        if (!generated) return;
        const fullText = shareUrl ? `${shareText}\n${shareUrl}` : shareText;
        if (generated.blob && navigator.share) {
          try {
            const file = new File([generated.blob], "cortex-card.png", { type: "image/png" });
            if (!navigator.canShare || navigator.canShare({ files: [file] })) {
              await navigator.share({ files: [file], title: "Cortex", text: fullText });
              return;
            }
          } catch (err) {
            if (err && err.name === "AbortError") return;
          }
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(fullText).catch(() => {});
        }
        triggerDownload();
        showToast("PNG сохранён и текст скопирован — прикрепи в Stories или чат!");
      };
    }

    if (btnSave) {
      btnSave.onclick = () => {
        sfx("tap");
        haptic("light");
        triggerDownload();
        showToast("PNG сохранён (или зажми картинку для сохранения)");
      };
    }

    if (btnLink) {
      btnLink.onclick = () => {
        sfx("tap");
        haptic("light");
        shareTextOrUrl(shareText, shareUrl);
      };
    }
  }

  // --- 6. Seeded & Level-Matched Banner Duel ---
  function duelBannerNum(artId) {
    const n = parseInt(String(artId || "").replace("art-", ""), 10);
    const exists = (DATA.artGallery || []).some((a) => a.id === `art-${n}`);
    return Number.isFinite(n) && n >= 1 && exists ? n : 0;
  }

  function submitDuelToApi(seed, score, sec) {
    try {
      const apiBase = getApiBase();
      if (!apiBase || !tg || !tg.initData) return;
      const myLvl = getOverallLevelInfo().level;
      fetch(`${apiBase}/api/duel/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          initData: tg.initData,
          level: myLvl,
          bannerId: state.equippedBanner || "",
          seed,
          score,
          sec
        })
      }).catch(() => {});
    } catch (_) {}
  }

  function openDuelHub() {
    const myLvl = getOverallLevelInfo().level;
    const myUser = getTelegramUserProfile();
    const apiBase = getApiBase();
    openModal("АРЕНА ДУЭЛЕЙ", "Баттл с баннером", false);
    const pane = setModalScene(`
      <div class="card">
        <div class="prompt-context" style="margin-bottom:6px;">ТВОЯ КАРТОЧКА В БАТТЛЕ · УР. ${myLvl}</div>
        ${renderBannerArtMini(state.equippedBanner)}
        <div style="font-size:13px;color:var(--text-2);margin-top:8px;line-height:1.4;">
          Введи код от друга, создай новый вызов или подбери соперника уровня <strong>${Math.max(1, myLvl - 2)}–${myLvl + 2}</strong>.
        </div>
        <div class="duel-code-form">
          <input class="duel-code-input" id="duelCodeInput" type="text" placeholder="Код или ссылка от друга" autocomplete="off" spellcheck="false" />
          <button class="duel-code-btn" id="btnDuelAcceptCode" type="button">Принять</button>
        </div>
      </div>
      <div id="duelHubStatus"></div>
      <button class="${apiBase ? "btn-primary" : "btn-secondary"}" id="btnDuelFindMatch" type="button">
        ${apiBase ? `⚔️ Найти соперника (Ур. ${myLvl} ± 2)` : `⏳ Скоро: автоподбор соперника (Ур. ${myLvl} ± 2)`}
      </button>
      <button class="${apiBase ? "btn-secondary" : "btn-primary"}" id="btnDuelNewFriend" type="button">🔗 Бросить вызов другу (новый код)</button>
    `, false);

    const statusBox = pane.querySelector("#duelHubStatus");
    const codeInput = pane.querySelector("#duelCodeInput");
    const acceptCodeBtn = pane.querySelector("#btnDuelAcceptCode");

    function extractDuelToken(raw) {
      let val = String(raw || "").trim();
      if (!val) return "";
      const saMatch = /startapp=duel_([^&\s]+)/i.exec(val);
      if (saMatch) val = decodeURIComponent(saMatch[1]);
      else {
        const qMatch = /[?&]duel=([^&\s]+)/i.exec(val);
        if (qMatch) val = decodeURIComponent(qMatch[1]);
      }
      if (/^[a-z0-9]{4,12}(?:-[0-5]-[0-9]{1,4}(?:-[0-9]{1,3}-[0-9]{1,2})?)?$/i.test(val) && !/^([a-z0-9])\1+$/i.test(val)) {
        return val;
      }
      return "";
    }

    const submitManualCode = () => {
      const rawVal = (codeInput.value || "").trim();
      const token = extractDuelToken(rawVal);
      if (!token) {
        sfx("err");
        haptic("error");
        statusBox.innerHTML = `
          <div class="card" style="border-color:var(--err);padding:10px 12px;">
            <div style="font-size:12.5px;color:var(--err);line-height:1.4;">
              ${!rawVal
                ? "Вставь код или ссылку на дуэль от друга."
                : "Неверный формат. Нужен код от друга (например, <code>5ur3r9b</code>) или полная ссылка."}
            </div>
          </div>
        `;
        showToast(!rawVal ? "Вставь код дуэли" : "Проверь формат кода");
        return;
      }
      sfx("tap");
      haptic("medium");
      launchDuel(token);
    };
    acceptCodeBtn.onclick = submitManualCode;
    codeInput.addEventListener("keydown", (e) => { if (e.key === "Enter") submitManualCode(); });

    pane.querySelector("#btnDuelNewFriend").onclick = () => {
      sfx("tap");
      haptic("medium");
      launchDuel(null);
    };

    const findBtn = pane.querySelector("#btnDuelFindMatch");
    findBtn.onclick = async () => {
      sfx("tap");
      haptic("light");
      if (!apiBase) {
        showToast("Автоподбор откроется после запуска сервера");
        statusBox.innerHTML = `
          <div class="card" style="border-color:rgba(242,184,75,0.45);padding:11px 13px;">
            <div style="font-size:12.5px;color:var(--text-2);line-height:1.4;">
              Автоматический подбор соперника по уровню появится после запуска онлайн-арены. Сейчас уже работает вызов друга и вход по коду выше — твой <strong>Уровень ${myLvl}</strong> и баннер видны сопернику!
            </div>
          </div>
        `;
        return;
      }
      findBtn.disabled = true;
      findBtn.textContent = "Ищем соперника...";
      try {
        const uid = myUser.id ? encodeURIComponent(String(myUser.id)) : "";
        const resp = await fetch(`${apiBase}/api/duel/match?level=${myLvl}&exclude_uid=${uid}`);
        const data = await resp.json();
        if (data && data.opponent) {
          launchDuel(data.opponent.seed, data.opponent);
          return;
        }
        statusBox.innerHTML = `
          <div class="card" style="padding:11px 13px;">
            <div style="font-size:12.5px;color:var(--text-2);line-height:1.4;">
              Пока нет записанных баттлов уровня ${myLvl} ± 2. Сыграй первый раунд — твой баннер и результат сразу попадут в подбор!
            </div>
          </div>
        `;
      } catch (_) {
        statusBox.innerHTML = `
          <div class="card" style="border-color:var(--err);padding:11px 13px;">
            <div style="font-size:12.5px;color:var(--err);">Сервер подбора временно недоступен — попробуй вызов по ссылке.</div>
          </div>
        `;
      }
      findBtn.disabled = false;
      findBtn.textContent = `⚔️ Найти соперника (Ур. ${myLvl} ± 2)`;
    };
  }

  function launchDuel(incomingSeed, serverOpponent) {
    const myLvl = getOverallLevelInfo().level;
    const raw = String(incomingSeed || "").trim();
    let seed = raw;
    let opp = serverOpponent ? {
      name: serverOpponent.first_name || "Соперник",
      level: Number(serverOpponent.level) || 1,
      bannerId: serverOpponent.banner_id || "",
      score: Number(serverOpponent.score),
      sec: Number(serverOpponent.sec)
    } : null;

    const match = /^([a-z0-9]{4,12})-([0-5])-([0-9]{1,4})(?:-([0-9]{1,3})-([0-9]{1,2}))?$/i.exec(raw);
    if (!opp && match) {
      seed = match[1];
      const bn = match[5] ? Number(match[5]) : 0;
      opp = {
        name: "Соперник",
        level: match[4] ? Number(match[4]) : null,
        bannerId: bn >= 1 && (DATA.artGallery || []).some((a) => a.id === `art-${bn}`) ? `art-${bn}` : "",
        score: Number(match[2]),
        sec: Number(match[3])
      };
    } else if (!seed) {
      seed = Math.random().toString(36).slice(2, 9);
    }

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

    function startDuelRounds() {
      const startedAt = Date.now();
      const modalSub = opp
        ? `Цель: ${opp.score}/5 за ${opp.sec} с · Код ${seed}`
        : `Код: ${seed}`;
      runMixedSession("ДУЭЛЬ", modalSub, rounds, (stats) => {
        const sec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        const boxes = stats.pattern.map((x) => (x ? "🟩" : "🟥")).join(" ");
        let compareHtml = "";
        if (opp) {
          const myWon = stats.correctCount > opp.score || (stats.correctCount === opp.score && sec < opp.sec);
          const isTie = stats.correctCount === opp.score && sec === opp.sec;
          const cls = myWon ? "win" : (isTie ? "tie" : "lose");
          const badge = myWon ? "ПОБЕДА НАД СОПЕРНИКОМ" : (isTie ? "РОВНАЯ НИЧЬЯ" : "СОПЕРНИК ВПЕРЕДИ");
          compareHtml = `
            <div class="duel-compare-banner ${cls}">
              <div class="duel-compare-tag">${badge}</div>
              <div class="duel-vs-row">
                <div class="duel-side">
                  ${renderBannerArtMini(state.equippedBanner)}
                  <div class="duel-side-meta">Ты (Ур. ${myLvl}): <strong>${stats.correctCount}/5</strong> (${sec} с)</div>
                </div>
                <div class="duel-side">
                  ${renderBannerArtMini(opp.bannerId)}
                  <div class="duel-side-meta">${escapeHtml(opp.name)}${opp.level ? ` (Ур. ${escapeHtml(opp.level)})` : ""}: <strong>${escapeHtml(opp.score)}/5</strong> (${escapeHtml(opp.sec)} с)</div>
                </div>
              </div>
            </div>
          `;
        }
        const bNum = duelBannerNum(state.equippedBanner);
        const encodedSeed = `${seed}-${stats.correctCount}-${sec}-${myLvl}-${bNum}`;
        const msg = `Cortex · Дуэль ${seed} (Ур. ${myLvl})\n${boxes} · ${stats.correctCount}/5 за ${sec} сек\nПопробуй побить мой результат и баннер:`;
        const shareUrl = getShareUrl(encodedSeed);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(`${msg}\n${shareUrl}`).catch(() => {});
        }
        showToast(`Дуэль ${seed} (${sec}с): итог скопирован`);
        trackEvent("duel_done", { seed, score: stats.correctCount, level: myLvl });
        submitDuelToApi(seed, stats.correctCount, sec);
        const passed = opp
          ? (stats.correctCount > opp.score || (stats.correctCount === opp.score && sec < opp.sec) || (stats.correctCount === opp.score && sec === opp.sec && stats.accPct >= 50))
          : stats.accPct >= 50;
        const myWon = opp ? (stats.correctCount > opp.score || (stats.correctCount === opp.score && sec < opp.sec)) : null;
        const isTie = opp ? (stats.correctCount === opp.score && sec === opp.sec) : null;
        return {
          passed,
          passTag: "ДУЭЛЬ ЗАВЕРШЕНА",
          failTag: opp && !myWon && !isTie ? "СОПЕРНИК ВПЕРЕДИ" : "ДУЭЛЬ ЗАВЕРШЕНА",
          failSub: opp && !myWon && !isTie && stats.accPct >= 50
            ? `Счёт ${stats.correctCount}/5 — соперник оказался быстрее или точнее. Можно взять реванш.`
            : `Набрано ${stats.accPct}% — для награды и серии нужно минимум 50%.`,
          extraHtml: compareHtml,
          shareLabel: opp ? "Карточка и счёт в ответ" : "Карточка дуэли",
          shareText: msg,
          shareUrl,
          cardMeta: {
            mode: "duel",
            seed,
            score: stats.correctCount,
            total: 5,
            sec,
            pattern: stats.pattern.slice(),
            opp,
            won: myWon,
            tie: isTie
          },
          rematchLabel: serverOpponent ? "Следующий соперник" : "Реванш (новый код)",
          rematchFn: () => (serverOpponent ? openDuelHub() : launchDuel(null))
        };
      });
    }

    if (opp) {
      openModal("ВЫЗОВ НА БАТТЛ", `Код ${seed}`, true);
      const vsPane = setModalScene(`
        <div class="vs-card">
          <div class="duel-vs-col">
            <span class="prompt-context">ТЫ · УР. ${myLvl}</span>
            ${renderBannerArtMini(state.equippedBanner)}
          </div>
          <div class="vs-badge">VS</div>
          <div class="duel-vs-col">
            <span class="prompt-context">${escapeHtml(opp.name)}${opp.level ? ` · УР. ${opp.level}` : ""}</span>
            ${renderBannerArtMini(opp.bannerId)}
          </div>
        </div>
        <div class="hero-card" style="padding:13px 15px;">
          <div class="hero-tag" style="margin-bottom:4px;">ЦЕЛЬ БАТТЛА</div>
          <div style="font-size:15px;font-weight:800;">Нужно набрать лучше <strong>${escapeHtml(opp.score)}/5</strong> (быстрее <strong>${escapeHtml(opp.sec)} с</strong>)</div>
        </div>
        <button class="btn-primary" id="btnStartDuelRounds" type="button">Принять баттл →</button>
      `, false);
      vsPane.querySelector("#btnStartDuelRounds").onclick = () => {
        sfx("tap");
        haptic("medium");
        startDuelRounds();
      };
    } else {
      startDuelRounds();
    }
  }

  // --- 6b. Custom Playlist Programs ---

  function buildRoundFromBlock(blockId, idxLabel) {
    if (blockId === "calc") {
      const q = Math.random() < 0.45
        ? GEN.generateCalcScenario("pgc-" + Date.now() + "-" + Math.random())
        : pickUnseen(DATA.calcScenarios, 1)[0];
      return { kind: "quiz", track: "calc", label: `${idxLabel} · ${q.tag}`, item: q };
    }
    if (blockId === "slider") {
      const sg = Math.random() < 0.72
        ? GEN.generateSliderGuess("pgsg-" + Date.now() + "-" + Math.random(), true)
        : pickUnseen(DATA.sliderGuessTasks, 1)[0];
      return { kind: "slider-guess", track: "calc", label: `${idxLabel} · ${sg.tag}`, item: sg };
    }
    if (blockId === "chart") {
      const cf = Math.random() < 0.65
        ? GEN.generateChartFix("pgcf-" + Date.now() + "-" + Math.random())
        : pickUnseen(DATA.chartFixTasks, 1)[0];
      return { kind: "chart-fix", track: "fact", label: `${idxLabel} · ${cf.tag}`, item: cf };
    }
    if (blockId === "fact") {
      const f = pickUnseen(DATA.factScenarios, 1)[0];
      return { kind: "quiz", track: "fact", label: `${idxLabel} · ${f.tag}`, item: f };
    }
    if (blockId === "truth") {
      const tf = Math.random() < 0.35
        ? GEN.generateTruthTrap("pgtf-" + Date.now() + "-" + Math.random())
        : pickUnseen(DATA.truthTrapTasks, 1)[0];
      return { kind: "truth-trap", track: "fact", label: `${idxLabel} · ${tf.tag}`, item: tf };
    }
    if (blockId === "trim") {
      const tt = pickUnseen(DATA.trimTextTasks, 1)[0];
      return { kind: "trim-text", track: "speech", label: `${idxLabel} · ${tt.tag}`, item: tt };
    }
    if (blockId === "speech") {
      const s = pickUnseen(DATA.speechScenarios, 1)[0];
      return { kind: "quiz", track: "speech", label: `${idxLabel} · ${s.tag}`, item: s };
    }
    if (blockId === "pairs") {
      const pm = Math.random() < 0.45
        ? GEN.generatePairMatch("pgpm-" + Date.now() + "-" + Math.random(), Math.max(2, state.unlockedModule || 2))
        : pickUnseen(DATA.pairMatchTasks, 1)[0];
      return { kind: "pair-match", track: "speech", label: `${idxLabel} · ${pm.tag}`, item: pm };
    }
    if (blockId === "odd") {
      const odd = GEN.generateOddOneOut(1, "pgodd-" + Date.now() + "-" + Math.random())[0];
      return { kind: "odd-one", track: "focus", label: `${idxLabel} · СБОЙ 4×4`, item: odd };
    }
    if (blockId === "chat") {
      const ct = Math.random() < 0.55
        ? GEN.generateChatTrap("pgct-" + Date.now() + "-" + Math.random(), Math.max(2, state.unlockedModule || 2))
        : pickUnseen(DATA.chatTrapTasks, 1)[0];
      return { kind: "chat-trap", track: "fact", label: `${idxLabel} · ${ct.tag}`, item: ct };
    }
    if (blockId === "order") {
      const oc = pickUnseen(DATA.orderChainTasks, 1)[0];
      return { kind: "order-chain", track: "speech", label: `${idxLabel} · ${oc.tag}`, item: oc };
    }
    const mat = GEN.generateMatrixSet(1, "pgmat-" + Date.now() + "-" + Math.random())[0];
    return { kind: "matrix", track: "focus", label: `${idxLabel} · МАТРИЦА`, item: mat };
  }

  function launchProgram(progId) {
    const prog = (state.programs || []).find((p) => p.id === progId);
    if (!prog) return;
    const rawBlocks = (prog.blocks && prog.blocks.length ? prog.blocks : ["calc", "matrix"]);
    const seq = prog.tempo === "dense" ? rawBlocks.concat(rawBlocks) : rawBlocks;
    const rounds = seq.map((bid, i) => buildRoundFromBlock(bid, `ШАГ ${i + 1}/${seq.length}`));
    runMixedSession("МОЯ ПРОГРАММА", prog.title, rounds, (stats) => {
      prog.runs = (prog.runs || 0) + 1;
      prog.lastAcc = stats && stats.accPct !== undefined ? stats.accPct : null;
      saveState();
      trackEvent("program_run", { id: prog.id, blocks: rawBlocks.length, tempo: prog.tempo, acc: prog.lastAcc });
      return null;
    });
  }

  function openProgramBuilder(editId) {
    const existing = editId ? (state.programs || []).find((p) => p.id === editId) : null;
    const randArt = pickRandomGalleryArt();
    const draft = existing ? {
      id: existing.id,
      title: existing.title,
      artId: existing.artId,
      hasCustomCover: !!existing.hasCustomCover,
      customImg: existing.hasCustomCover ? (loadCustomCovers()[existing.id] || "") : "",
      color: existing.color || PROGRAM_COLORS[0],
      tempo: existing.tempo || "light",
      blocks: existing.blocks ? existing.blocks.slice() : ["calc", "matrix"]
    } : {
      id: "prog-" + Date.now().toString(36),
      title: "Моя программа",
      artId: randArt.id,
      hasCustomCover: false,
      customImg: "",
      color: PROGRAM_COLORS[Math.floor(Math.random() * PROGRAM_COLORS.length)],
      tempo: "light",
      blocks: ["calc", "fact", "matrix"]
    };

    openModal("КОНСТРУКТОР", existing ? "Настроить программу" : "Новая программа", false);
    const gallery = DATA.artGallery || [];
    const unlockedCovers = gallery.filter((a) => hasArt(a.id));
    const availableCovers = unlockedCovers.length ? unlockedCovers : gallery.slice(0, 1);
    if (!availableCovers.some((a) => a.id === draft.artId)) {
      draft.artId = availableCovers[0].id;
    }

    function renderBuilder() {
      const modalBody = document.getElementById("modalBody");
      const prevScroll = modalBody ? modalBody.scrollTop : 0;
      const coverSrc = safeCssUrl(getProgramCoverSrc(draft, draft.customImg));
      const roundsCount = draft.tempo === "dense" ? draft.blocks.length * 2 : draft.blocks.length;
      const pane = setModalScene(`
        <div class="prog-card" style="margin-bottom:4px;">
          <div class="prog-cover" style="${coverSrc ? `background-image:url('${coverSrc}')` : "background:#1B1D24"};height:88px;">
            <span class="prog-cover-accent" style="background:${draft.color};"></span>
            <span class="prog-cover-title" id="pbPreviewTitle">${escapeHtml(draft.title || "Без названия")}</span>
            <span class="prog-cover-meta">${roundsCount} ${pluralRu(roundsCount, "раунд", "раунда", "раундов")}</span>
          </div>
        </div>

        <div>
          <div class="prompt-context" style="margin-bottom:6px;">НАЗВАНИЕ</div>
          <input class="text-input" id="pbTitleInput" type="text" maxlength="32" value="${escapeHtml(draft.title)}" placeholder="Например: Разгон перед работой" />
        </div>

        <div>
          <div class="prog-header-bar" style="margin:0 0 6px;">
            <span class="prompt-context" style="margin:0;">ОБЛОЖКА И ЦВЕТ</span>
            <div style="display:flex;gap:6px;">
              <button type="button" class="pvt-mode-btn" id="pbRandArt">🎲 Случайная</button>
              <button type="button" class="pvt-mode-btn" id="pbUploadPhoto">📷 Своё фото</button>
              ${draft.customImg ? `<button type="button" class="pvt-mode-btn" id="pbClearPhoto">✕ Сброс</button>` : ""}
            </div>
          </div>
          <input type="file" id="pbFileInput" accept="image/*" class="hidden" />
          <div class="cover-picker-row">
            ${availableCovers.map((a) => `
              <button type="button" class="cover-thumb-btn ${!draft.customImg && draft.artId === a.id ? "active" : ""}" data-art-pick="${a.id}" title="${escapeHtml(a.title)}">
                <img src="${artThumbUrl(a)}" data-fallback-src="${a.img}" onerror="if(this.dataset.fallbackSrc&&this.src!==this.dataset.fallbackSrc){this.src=this.dataset.fallbackSrc;}" alt="${escapeHtml(a.title)}" loading="lazy" decoding="async" />
              </button>
            `).join("")}
          </div>
          <div class="color-dots-row" style="margin-top:8px;">
            ${PROGRAM_COLORS.map((c) => `
              <button type="button" class="color-dot-btn ${draft.color === c ? "active" : ""}" data-color-pick="${c}" style="background:${c};" aria-label="Цвет"></button>
            `).join("")}
          </div>
        </div>

        <div>
          <div class="prompt-context" style="margin-bottom:6px;">ТЕМП СЕССИИ</div>
          <div class="chip-row" style="margin-top:0;">
            <button type="button" class="chip-opt ${draft.tempo === "light" ? "active" : ""}" data-tempo="light">Лёгкий (по 1 раунду)</button>
            <button type="button" class="chip-opt ${draft.tempo === "dense" ? "active" : ""}" data-tempo="dense">Плотный (×2 раунда)</button>
          </div>
        </div>

        <div>
          <div class="prompt-context" style="margin-bottom:6px;">ТРЕНАЖЁРЫ (${draft.blocks.length}/5 · минимум 2)</div>
          <div class="block-picker-grid">
            ${PROGRAM_BLOCKS.map((b) => {
              const on = draft.blocks.includes(b.id);
              return `
                <button type="button" class="block-pick-btn ${on ? "active" : ""}" data-block-pick="${b.id}">
                  <strong>${on ? "✓ " : ""}${b.label}</strong>
                  <span>${b.desc}</span>
                </button>
              `;
            }).join("")}
          </div>
        </div>

        <button class="btn-primary" id="pbSave" type="button">${existing ? "Сохранить изменения" : "Создать программу"}</button>
        ${existing ? `<button class="btn-secondary" id="pbDelete" type="button" style="color:var(--err);border-color:rgba(229,83,83,0.4);">Удалить программу</button>` : ""}
      `, false);
      if (modalBody && prevScroll > 0) modalBody.scrollTop = prevScroll;

      const titleInp = pane.querySelector("#pbTitleInput");
      titleInp.oninput = () => {
        draft.title = titleInp.value.slice(0, 32);
        const prev = pane.querySelector("#pbPreviewTitle");
        if (prev) prev.textContent = draft.title || "Без названия";
      };

      pane.querySelector("#pbRandArt").onclick = () => {
        sfx("tap");
        draft.customImg = "";
        draft.hasCustomCover = false;
        draft.artId = pickRandomGalleryArt().id;
        renderBuilder();
      };

      const fileInp = pane.querySelector("#pbFileInput");
      pane.querySelector("#pbUploadPhoto").onclick = () => { sfx("tap"); fileInp.click(); };
      fileInp.onchange = () => {
        const f = fileInp.files && fileInp.files[0];
        if (!f) return;
        compressUploadedPhoto(f, (dataUrl) => {
          draft.customImg = dataUrl;
          draft.hasCustomCover = true;
          sfx("ok", 1);
          renderBuilder();
        });
      };

      const clearBtn = pane.querySelector("#pbClearPhoto");
      if (clearBtn) {
        clearBtn.onclick = () => {
          sfx("tap");
          draft.customImg = "";
          draft.hasCustomCover = false;
          renderBuilder();
        };
      }

      pane.querySelectorAll("[data-art-pick]").forEach((btn) => {
        btn.onclick = () => {
          sfx("tap");
          draft.artId = btn.getAttribute("data-art-pick");
          draft.customImg = "";
          draft.hasCustomCover = false;
          renderBuilder();
        };
      });

      pane.querySelectorAll("[data-color-pick]").forEach((btn) => {
        btn.onclick = () => {
          sfx("tap");
          draft.color = btn.getAttribute("data-color-pick");
          renderBuilder();
        };
      });

      pane.querySelectorAll("[data-tempo]").forEach((btn) => {
        btn.onclick = () => {
          sfx("tap");
          draft.tempo = btn.getAttribute("data-tempo");
          renderBuilder();
        };
      });

      pane.querySelectorAll("[data-block-pick]").forEach((btn) => {
        btn.onclick = () => {
          const bid = btn.getAttribute("data-block-pick");
          const i = draft.blocks.indexOf(bid);
          if (i >= 0) {
            if (draft.blocks.length <= 2) {
              showToast("Оставь минимум 2 блока");
              return;
            }
            draft.blocks.splice(i, 1);
          } else {
            if (draft.blocks.length >= 5) {
              showToast("Максимум 5 блоков в программе");
              return;
            }
            draft.blocks.push(bid);
          }
          sfx("tap");
          renderBuilder();
        };
      });

      pane.querySelector("#pbSave").onclick = () => {
        const baseTitle = (draft.title || "").trim() || "Моя программа";
        if (!state.programs) state.programs = [];
        let cleanTitle = baseTitle;
        const usedLower = new Set(state.programs.filter((p) => p.id !== draft.id).map((p) => String(p.title || "").trim().toLowerCase()));
        if (usedLower.has(cleanTitle.toLowerCase())) {
          let num = 2;
          while (usedLower.has(`${baseTitle} ${num}`.toLowerCase())) num++;
          cleanTitle = `${baseTitle} ${num}`.slice(0, 32);
        }
        let hasCustomCover = !!draft.customImg;
        if (draft.customImg) {
          const savedCover = saveCustomCover(draft.id, draft.customImg);
          if (!savedCover) {
            hasCustomCover = false;
            showToast("Обложка не сохранилась (мало памяти) — выбрана картина");
          }
        } else {
          removeCustomCover(draft.id);
        }
        const savedObj = {
          id: draft.id,
          title: cleanTitle,
          artId: draft.artId,
          hasCustomCover,
          color: draft.color,
          tempo: draft.tempo,
          blocks: draft.blocks.slice(0, 5)
        };
        const exIdx = state.programs.findIndex((p) => p.id === draft.id);
        if (exIdx >= 0) state.programs[exIdx] = savedObj;
        else state.programs.push(savedObj);
        saveState();
        sfx("win");
        haptic("success");
        showToast(existing ? "Программа обновлена" : "Программа создана");
        closeModal();
      };

      const delBtn = pane.querySelector("#pbDelete");
      if (delBtn) {
        delBtn.onclick = () => {
          state.programs = (state.programs || []).filter((p) => p.id !== draft.id);
          removeCustomCover(draft.id);
          saveState();
          sfx("err");
          showToast("Программа удалена");
          closeModal();
        };
      }
    }

    renderBuilder();
  }

  function launchPlacementTest(targetMod) {
    const modMeta = MODULE_META.find((m) => m.num === targetMod) || MODULE_META[1];
    const seed = "jump-" + targetMod + "-" + Date.now();
    const pickTier = (arr, t) => {
      const matched = arr.filter((x) => (x.tier || 2) >= Math.min(4, t));
      const pool = matched.length ? matched : arr;
      return pool[Math.floor(Math.random() * pool.length)];
    };
    const calcQ = GEN.generateCalcScenario(seed + "-c", targetMod);
    const sliderQ = GEN.generateSliderGuess(seed + "-s", targetMod >= 3);
    const factQ = pickTier(DATA.factScenarios, targetMod);
    const speechQ = pickTier(DATA.speechScenarios, targetMod);
    const matQ = GEN.generateMatrixSet(1, seed + "-m", targetMod)[0];

    const rounds = [
      { kind: "quiz", track: "calc", label: `ТЕСТ 1/5 · ${calcQ.tag}`, item: calcQ },
      { kind: "quiz", track: "fact", label: `ТЕСТ 2/5 · ${factQ.tag}`, item: factQ },
      { kind: "quiz", track: "speech", label: `ТЕСТ 3/5 · ${speechQ.tag}`, item: speechQ },
      { kind: "slider-guess", track: "calc", label: `ТЕСТ 4/5 · ${sliderQ.tag}`, item: sliderQ },
      { kind: "matrix", track: "focus", label: "ТЕСТ 5/5 · ЛОГИКА 3×3", item: matQ }
    ];

    runMixedSession("ПРОВЕРКА УРОВНЯ", `Переход в Модуль ${targetMod} · ${modMeta.title}`, rounds, (stats) => {
      const passed = stats.correctCount >= 4;
      if (passed) {
        state.unlockedModule = Math.max(state.unlockedModule || 1, targetMod);
        state.activeModule = targetMod;
        if (!Array.isArray(state.skippedModules)) state.skippedModules = [];
        for (let k = 1; k < targetMod; k++) {
          if (!state.skippedModules.includes(k)) state.skippedModules.push(k);
        }
        saveState();
        trackEvent("module_jump", { to: targetMod, score: stats.correctCount });
        showToast(`🔓 Модуль ${targetMod} (${modMeta.title}) открыт!`);
        return { passed: true };
      }
      return {
        passed: false,
        failTag: "ТЕСТ НЕ СДАН",
        failSub: `Набрано ${stats.correctCount}/5 — для перехода в Модуль ${targetMod} нужно минимум 4/5.`,
        retryFn: () => launchPlacementTest(targetMod)
      };
    });
  }

  // --- 7. Adaptive Dual N-Back ---
  function launchNBack(completeLessonId) {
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
    let hasPosTarget = false;
    for (let i = 0; i < totalSteps; i++) {
      let pos = Math.floor(Math.random() * 9);
      let tokIdx = Math.floor(Math.random() * tokens.length);
      if (i >= N && Math.random() < 0.34) {
        pos = seq[i - N].pos;
        hasPosTarget = true;
      }
      if (i >= N && Math.random() < 0.34) tokIdx = seq[i - N].tokIdx;
      seq.push({ pos, tokIdx });
    }
    if (!hasPosTarget && totalSteps > N) {
      seq[totalSteps - 1].pos = seq[totalSteps - 1 - N].pos;
    }

    let step = 0, posHits = 0, posErr = 0, audHits = 0, audErr = 0, pickedPos = false, pickedAud = false;
    const noSpeechVoices = typeof speechSynthesis === "undefined" || (speechSynthesis.getVoices && speechSynthesis.getVoices().length === 0);
    let showLetters = !state.soundEnabled || noSpeechVoices;
    openModal("ВЫДЕРЖКА · SALA & GOBET 2019", `Dual ${N}-Back со звуком`, true);

    const intro = setModalScene(`
      <div class="prompt-card">
        <p class="prompt-main">Сравнивай текущую позицию или звук с тем, что было ровно <strong>${N} ${pluralRu(N, "шаг", "шага", "шагов")} назад</strong>. Первые ${N} ${pluralRu(N, "шаг", "шага", "шагов")} только запоминай.</p>
        <label class="nback-toggle-row">
          <input type="checkbox" id="nbLettersToggle" ${showLetters ? "checked" : ""} />
          <span>Показывать буквы на клетках (подсказка без звука)</span>
        </label>
      </div>
      <button class="btn-primary" id="nbStart">Начать (${totalSteps} шагов)</button>
    `, false);

    intro.querySelector("#nbLettersToggle").onchange = (e) => { showLetters = !!e.target.checked; };

    intro.querySelector("#nbStart").onclick = () => {
      getAudioCtx();
      sfx("tap");
      const boardPane = setModalScene(`
        <div class="prompt-context" id="nbProg">Шаг 1 / ${totalSteps}</div>
        <div class="nback-grid">
          ${Array.from({ length: 9 }).map((_, i) => `<div class="nback-cell" id="nbCell${i}"></div>`).join("")}
        </div>
        <div class="stroop-btns" style="margin-top:8px;">
          <button class="stroop-btn" id="btnPosMatch">Позиция (${N})</button>
          <button class="stroop-btn" id="btnAudMatch">Звук (${N})</button>
        </div>
      `, true);

      const bPos = boardPane.querySelector("#btnPosMatch");
      const bAud = boardPane.querySelector("#btnAudMatch");

      bPos.onclick = () => {
        if (step < N || pickedPos) return;
        pickedPos = true;
        const ok = seq[step].pos === seq[step - N].pos;
        if (ok) { posHits++; triggerPop(bPos); } else { posErr++; triggerShake(bPos); }
        bPos.classList.add(ok ? "flash-ok" : "flash-err");
        sfx(ok ? "ok" : "err", posHits + audHits);
        haptic(ok ? "light" : "error");
      };
      bAud.onclick = () => {
        if (step < N || pickedAud) return;
        pickedAud = true;
        const ok = seq[step].tokIdx === seq[step - N].tokIdx;
        if (ok) { audHits++; triggerPop(bAud); } else { audErr++; triggerShake(bAud); }
        bAud.classList.add(ok ? "flash-ok" : "flash-err");
        sfx(ok ? "ok" : "err", posHits + audHits);
        haptic(ok ? "light" : "error");
      };

      function showStep() {
        setModalProgress(step / totalSteps, step > 0);
        if (step >= totalSteps) {
          const targets = seq.slice(N).reduce((acc, s, i) => acc + (s.pos === seq[i].pos ? 1 : 0) + (s.tokIdx === seq[i].tokIdx ? 1 : 0), 0);
          const hits = posHits + audHits;
          const errs = posErr + audErr;
          const acc = targets > 0 ? Math.max(0, Math.round(((hits - errs * 0.5) / targets) * 100)) : 100;
          const passed = acc >= 50 && hits > 0;
          let msg = `Уровень остаётся ${N}-Back.`;
          if (acc >= 80 && N < 4) { state.nbackLevel = N + 1; msg = `Точность ${acc}% — следующий запуск будет ${N + 1}-Back.`; }
          else if (acc < 45 && N > 1) { state.nbackLevel = N - 1; msg = `Точность ${acc}% — снизили до ${N - 1}-Back.`; }

          const xpGain = passed ? awardBonusXp("focus", Math.max(5, hits * 6)) : 0;
          let bonusSparks = passed ? 5 : 0;
          const isPerfect = passed && acc === 100;
          if (passed && completeLessonId) {
            const res = completeCampaignLesson(completeLessonId, isPerfect);
            if (res.perfectBonus) bonusSparks += res.perfectBonus;
          }
          if (passed) state.sparks = (state.sparks || 0) + 5;
          const streakRes = passed
            ? markDailyExerciseDone({ xp: xpGain, correct: hits, perfect: isPerfect, isPolygon: !completeLessonId, isMetricTrainer: false })
            : { extended: false, prevStreak: state.streak, newStreak: state.streak, newlyDoneQuests: [], contractCompleted: null };
          saveState();

          const fin = setModalScene(`
            ${passed ? renderStreakFlameScene(streakRes) : ""}
            ${passed ? renderNewlyDoneQuestsHtml(streakRes) : ""}
            <div class="hero-card" ${!passed ? 'style="border-color:var(--err);"' : ""}>
              <div class="hero-tag" ${!passed ? 'style="color:var(--err);"' : ""}>
                ${passed ? `DUAL ${N}-BACK ЗАВЕРШЁН · +${bonusSparks} ✦` : `НУЖНО ХОТЯ БЫ 50%`}
              </div>
              <div class="big-num">${hits} <span style="font-size:16px;color:var(--text-2);">${pluralRu(hits, "попадание", "попадания", "попаданий")}</span></div>
              <p class="hero-lead">Ошибок: ${errs}. ${msg}</p>
            </div>
            ${renderFinaleAccuracy(xpGain, Math.min(100, acc), `Ур. ${N}`, passed, "УРОВЕНЬ")}
            ${!passed ? `<button class="btn-primary" id="nbRetry">Повторить</button><button class="btn-secondary" id="nbDone">Закрыть</button>` : `<button class="btn-primary" id="nbDone">Забрать опыт</button>`}
          `, true);
          if (passed) {
            bindFinaleQuestButtons(fin);
            sfx("win");
            launchConfetti();
            haptic("success");
          } else {
            sfx("err");
            haptic("error");
          }
          fin.querySelector("#nbDone").onclick = () => { sfx("tap"); shouldScrollActive = true; closeModal(); };
          const nbRetryBtn = fin.querySelector("#nbRetry");
          if (nbRetryBtn) nbRetryBtn.onclick = () => { sfx("tap"); launchNBack(completeLessonId); };
          return;
        }

        pickedPos = false; pickedAud = false;
        bPos.classList.remove("flash-ok", "flash-err");
        bAud.classList.remove("flash-ok", "flash-err");
        const isWarmup = step < N;
        bPos.disabled = isWarmup;
        bAud.disabled = isWarmup;
        bPos.textContent = isWarmup ? `Запоминай (${step + 1}/${N})` : `Позиция (${N})`;
        bAud.textContent = isWarmup ? "Слушай…" : `Звук (${N})`;
        boardPane.querySelector("#nbProg").textContent = isWarmup
          ? `Шаг ${step + 1}/${totalSteps} · запоминай (сравнение с шага ${N + 1})`
          : `Шаг ${step + 1}/${totalSteps} · сравни на ${N} ${pluralRu(N, "шаг", "шага", "шагов")} назад`;

        for (let i = 0; i < 9; i++) {
          const c = boardPane.querySelector(`#nbCell${i}`);
          c.classList.remove("lit");
          c.textContent = "";
        }
        const cur = seq[step];
        const tok = tokens[cur.tokIdx];
        const cell = boardPane.querySelector(`#nbCell${cur.pos}`);
        cell.classList.add("lit");
        cell.textContent = (showLetters || !state.soundEnabled) ? tok.letter : "●";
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

  // --- 8. Corsi Block-Tapping ("Светлячок": Прямой / Обратный) ---
  function launchCorsi(initReverse) {
    let reverseMode = !!initReverse;
    let len = 3;
    let bestCleared = 0;
    let chancesLeft = 2;
    const notes = [261.6, 293.6, 329.6, 392.0, 440.0, 523.2, 587.3, 659.2, 783.9];
    openModal("ПАМЯТЬ · CORSI BLOCKS", "Светлячок", true);

    function renderIntro() {
      const recText = reverseMode
        ? (state.records.corsiReverse ? `Рекорд (обратный): ${state.records.corsiReverse} пл.` : "Рекорда пока нет")
        : (state.records.corsiDirect ? `Рекорд (прямой): ${state.records.corsiDirect} пл.` : "Рекорда пока нет");
      const pane = setModalScene(`
        <div class="prompt-card">
          <div class="prompt-context" style="margin-bottom:6px;">РЕЖИМ ХОДА · ${recText}</div>
          <div class="filter-row" style="margin:6px 0 10px;">
            <button type="button" class="filter-pill ${!reverseMode ? "active" : ""}" id="cModeDirect">Прямой (1 → N)</button>
            <button type="button" class="filter-pill ${reverseMode ? "active" : ""}" id="cModeRev">Обратный (N → 1)</button>
          </div>
          <p class="prompt-main" style="margin:0;">
            ${reverseMode
              ? "Запомни вспышки на сетке и повтори их <strong>задом наперёд</strong> — от последней к первой."
              : "Запомни порядок вспышек на сетке и повтори его касаниями."}
          </p>
        </div>
        <button class="btn-primary" id="corsiStart" type="button">Начать ${len === 2 ? "со 2" : `с ${len}`} плиток</button>
      `, false);
      pane.querySelector("#cModeDirect").onclick = () => { sfx("tap"); reverseMode = false; renderIntro(); };
      pane.querySelector("#cModeRev").onclick = () => { sfx("tap"); reverseMode = true; renderIntro(); };
      pane.querySelector("#corsiStart").onclick = () => { getAudioCtx(); sfx("tap"); startSequence(); };
    }

    function finishCorsi() {
      setModalProgress(1, bestCleared > 0);
      const passed = bestCleared > 0;
      const recKey = reverseMode ? "corsiReverse" : "corsiDirect";
      const isNewRec = passed && bestCleared > (state.records[recKey] || 0);
      if (isNewRec) state.records[recKey] = bestCleared;
      const xpGain = passed ? awardBonusXp("focus", Math.max(12, bestCleared * 7)) : 0;
      if (passed) state.sparks = (state.sparks || 0) + 5;
      const streakRes = passed
        ? markDailyExerciseDone({ xp: xpGain, correct: bestCleared, perfect: false, isPolygon: true, isMetricTrainer: true })
        : { extended: false, prevStreak: state.streak, newStreak: state.streak, newlyDoneQuests: [], contractCompleted: null };
      saveState();
      if (passed) {
        sfx("win");
        if (bestCleared >= 4) launchConfetti();
        haptic("success");
      } else {
        sfx("err");
        haptic("error");
      }
      const fin = setModalScene(`
        ${passed ? renderStreakFlameScene(streakRes) : ""}
        ${passed ? renderNewlyDoneQuestsHtml(streakRes) : ""}
        <div class="hero-card" ${isNewRec ? 'style="border-color:var(--gold);"' : !passed ? 'style="border-color:var(--err);"' : ""}>
          <div class="hero-tag" ${isNewRec ? 'style="color:var(--gold);"' : !passed ? 'style="color:var(--err);"' : ""}>
            ${!passed ? "НЕ ЗАСЧИТАНО" : `${isNewRec ? "👑 НОВЫЙ РЕКОРД" : "СВЕТЛЯЧОК ЗАВЕРШЁН"} · +5 ✦`}
          </div>
          <div class="big-num">${bestCleared} <span style="font-size:16px;color:var(--text-2);">${pluralRu(bestCleared, "плитка", "плитки", "плиток")} подряд</span></div>
          <p class="hero-lead">${passed
            ? `${reverseMode ? "Обратный режим" : "Прямой режим"} · Личный рекорд: <strong>${state.records[recKey]} пл.</strong>`
            : "Повтори хотя бы 1 последовательность без ошибки, чтобы засчитать тренировку."}</p>
        </div>
        ${renderFinaleAccuracy(xpGain, passed ? Math.min(100, Math.round((bestCleared / 9) * 100)) : 0, reverseMode ? "N→1" : "1→N", passed, "РЕЖИМ")}
        <div style="display:flex;flex-direction:column;gap:8px;width:100%;">
          ${!passed ? `<button class="btn-primary" id="corsiRetry" type="button">Попробовать снова</button><button class="btn-secondary" id="corsiDone" type="button">Закрыть</button>` : `<button class="btn-primary" id="corsiDone" type="button">Забрать опыт</button><button class="btn-secondary" id="corsiRetry" type="button">Сыграть ещё раз</button>`}
        </div>
      `, true);
      if (passed) bindFinaleQuestButtons(fin);
      fin.querySelector("#corsiDone").onclick = () => { sfx("tap"); closeModal(); };
      fin.querySelector("#corsiRetry").onclick = () => { sfx("tap"); launchCorsi(reverseMode); };
    }

    function startSequence() {
      setModalProgress((len - 3) / 6, len > 3);
      const gridDim = len >= 6 ? 4 : 3;
      const totalCells = gridDim * gridDim;
      const pool = Array.from({ length: totalCells }, (_, i) => i).sort(() => Math.random() - 0.5);
      const seq = pool.slice(0, len);
      let canTap = false;
      let tapped = [];

      const board = setModalScene(`
        <div class="prompt-context" id="corsiStatus">ДЛИНА ${len} · СМОТРИ ВНИМАТЕЛЬНО (${chancesLeft} поп.)</div>
        <div class="corsi-grid ${gridDim === 4 ? "size4" : ""}" id="corsiGrid">
          ${Array.from({ length: totalCells }).map((_, i) => `<button type="button" class="corsi-cell" data-cc="${i}" aria-label="Плитка ${i + 1}"></button>`).join("")}
        </div>
      `, true);

      const statusEl = board.querySelector("#corsiStatus");
      const cells = Array.from(board.querySelectorAll("[data-cc]"));

      seq.forEach((cellIdx, stepIdx) => {
        regTimeout(() => {
          const el = cells[cellIdx];
          if (!el) return;
          el.classList.add("lit");
          if (state.soundEnabled) playTone(notes[cellIdx % notes.length], 190, "sine", 0.08, 0);
          regTimeout(() => el.classList.remove("lit"), 440);
        }, 380 + stepIdx * 620);
      });

      regTimeout(() => {
        canTap = true;
        statusEl.textContent = reverseMode
          ? `ДЛИНА ${len} · ПОВТОРИ ЗАДОМ НАПЕРЁД (0/${len})`
          : `ДЛИНА ${len} · ПОВТОРИ ПОРЯДОК (0/${len})`;
      }, 380 + seq.length * 620 + 60);

      cells.forEach((btn) => {
        btn.onclick = () => {
          if (!canTap) return;
          const pick = parseInt(btn.getAttribute("data-cc"), 10);
          const expectedIdx = reverseMode ? seq[seq.length - 1 - tapped.length] : seq[tapped.length];
          if (pick === expectedIdx) {
            tapped.push(pick);
            btn.classList.add("picked-ok");
            if (state.soundEnabled) playTone(notes[pick % notes.length], 140, "sine", 0.08, 0);
            haptic("light");
            statusEl.textContent = `${reverseMode ? "ОБРАТНО" : "ПОРЯДОК"} · ${tapped.length}/${len}`;
            if (tapped.length === seq.length) {
              canTap = false;
              bestCleared = Math.max(bestCleared, len);
              sfx("ok", len - 2);
              if (len >= 9) {
                regTimeout(finishCorsi, 520);
              } else {
                len += 1;
                chancesLeft = 2;
                regTimeout(startSequence, 620);
              }
            }
          } else {
            canTap = false;
            btn.classList.add("picked-err");
            triggerShake(btn);
            sfx("err");
            haptic("error");
            chancesLeft -= 1;
            if (chancesLeft > 0) {
              statusEl.textContent = `ОШИБКА! ПОСЛЕДНЯЯ ПОПЫТКА НА ДЛИНЕ ${len}`;
              regTimeout(startSequence, 900);
            } else {
              const missedBtn = cells[expectedIdx];
              if (missedBtn) missedBtn.classList.add("lit");
              regTimeout(finishCorsi, 850);
            }
          }
        };
      });
    }

    renderIntro();
  }

  // --- 9. Stroop + Task Switching ("Струп-переключатель") ---
  function launchStroopSwitch() {
    const total = 20;
    let step = 0;
    let score = 0;
    let hits = 0;
    let combo = 0;
    let rule = "ink";
    let stepsSinceSwitch = 0;
    let nextSwitchIn = 3 + Math.floor(Math.random() * 3);
    const switchRts = [];
    const repeatRts = [];
    let activeTimeout = null;
    openModal("КОНТРОЛЬ · TASK SWITCHING", "Струп-переключатель", true);

    function clearStepTimers() {
      if (activeTimeout) { cancelRegTimeout(activeTimeout); activeTimeout = null; }
    }

    const intro = setModalScene(`
      <div class="prompt-card">
        <div class="prompt-context" style="margin-bottom:6px;">РЕКОРД: ${state.records.stroopScore ? `${state.records.stroopScore} ОЧК.` : "ПОКА НЕТ"}</div>
        <p class="prompt-main">Смотри на правило сверху: оно внезапно переключается между <strong>ЦВЕТОМ БУКВ</strong> и <strong>СМЫСЛОМ СЛОВА</strong>. 20 раундов на скорость.</p>
      </div>
      <button class="btn-primary" id="stroopStart" type="button">Старт (20 шагов)</button>
    `, false);

    function finishStroop() {
      clearStepTimers();
      setModalProgress(1, hits >= 10);
      const acc = Math.round((hits / total) * 100);
      const passed = acc >= 50;
      const isNewRec = passed && score > (state.records.stroopScore || 0);
      if (isNewRec) state.records.stroopScore = score;
      const avgSwitch = switchRts.length ? Math.round(switchRts.reduce((a, b) => a + b, 0) / switchRts.length) : 0;
      const xpGain = passed ? (awardBonusXp("focus", Math.max(12, Math.round(hits * 2.2))) + awardBonusXp("speed", Math.max(8, Math.round(hits * 1.4)))) : 0;
      if (passed) state.sparks = (state.sparks || 0) + 5;
      const streakRes = passed
        ? markDailyExerciseDone({ xp: xpGain, correct: hits, perfect: acc === 100, isPolygon: true, isMetricTrainer: true })
        : { extended: false, prevStreak: state.streak, newStreak: state.streak, newlyDoneQuests: [], contractCompleted: null };
      saveState();
      if (passed) {
        sfx("win");
        haptic("success");
      } else {
        sfx("err");
        haptic("error");
      }
      const fin = setModalScene(`
        ${passed ? renderStreakFlameScene(streakRes) : ""}
        ${passed ? renderNewlyDoneQuestsHtml(streakRes) : ""}
        <div class="hero-card" ${isNewRec ? 'style="border-color:var(--gold);"' : !passed ? 'style="border-color:var(--err);"' : ""}>
          <div class="hero-tag" ${isNewRec ? 'style="color:var(--gold);"' : !passed ? 'style="color:var(--err);"' : ""}>
            ${!passed ? "НУЖНО ТОЧНЕЕ" : `${isNewRec ? "👑 НОВЫЙ РЕКОРД" : "СТРУП ЗАВЕРШЁН"} · +5 ✦`}
          </div>
          <div class="big-num">${score} <span style="font-size:16px;color:var(--text-2);">очков</span></div>
          <p class="hero-lead">${passed
            ? `Точность: ${hits}/${total} (${acc}%)${avgSwitch ? ` · Средний ответ при смене правила: ${avgSwitch} мс` : ""}.`
            : `Точность: ${hits}/${total} (${acc}%) — для зачёта и награды нужно хотя бы 50%.`}</p>
        </div>
        ${renderFinaleAccuracy(xpGain, acc, `${score} очк.`, passed, "ОЧКИ")}
        <div style="display:flex;flex-direction:column;gap:8px;width:100%;">
          ${!passed ? `<button class="btn-primary" id="stRetry" type="button">Пройти снова</button><button class="btn-secondary" id="stDone" type="button">Закрыть</button>` : `<button class="btn-primary" id="stDone" type="button">Забрать опыт</button><button class="btn-secondary" id="stRetry" type="button">Ещё заход</button>`}
        </div>
      `, true);
      if (passed) { bindFinaleQuestButtons(fin); launchConfetti(); }
      fin.querySelector("#stDone").onclick = () => { sfx("tap"); closeModal(); };
      fin.querySelector("#stRetry").onclick = () => { sfx("tap"); launchStroopSwitch(); };
    }

    function nextStep() {
      clearStepTimers();
      setModalProgress(step / total, step > 0);
      if (step >= total) { finishStroop(); return; }

      let switched = false;
      if (step > 0 && stepsSinceSwitch >= nextSwitchIn) {
        rule = rule === "ink" ? "word" : "ink";
        stepsSinceSwitch = 0;
        nextSwitchIn = 3 + Math.floor(Math.random() * 3);
        switched = true;
      }
      stepsSinceSwitch += 1;

      const card = GEN.generateStroopCard("str-" + step + "-" + Date.now(), rule);
      const limitMs = Math.max(1900, 3300 - step * 65);
      const t0 = performance.now();

      const pane = setModalScene(`
        <div class="prompt-context">ШАГ ${step + 1}/${total} · СЧЁТ: ${score}</div>
        <div class="stroop-rule-pill ${rule} ${switched ? "rule-flip" : ""}">
          ${switched ? "⚡ СМЕНА ПРАВИЛА: " : ""}${card.ruleLabel}
        </div>
        <div class="prompt-card stroop-stage">
          <div class="stroop-word" style="color:${card.displayHex};">${card.displayWord}</div>
          <div class="stroop-timer-track"><div class="stroop-timer-fill" id="stTimerBar"></div></div>
        </div>
        <div class="stroop-grid-4">
          ${card.colors.map((c) => `
            <button type="button" class="stroop-color-btn" data-sk="${c.key}">
              <span class="stroop-dot" style="background:${c.hex};"></span>
              <span>${c.word}</span>
            </button>
          `).join("")}
        </div>
      `, false);

      let locked = false;
      const barEl = pane.querySelector("#stTimerBar");
      if (barEl) {
        barEl.style.transition = "none";
        barEl.style.width = "100%";
        if (reducedMotion()) {
          barEl.style.width = "0%";
        } else {
          const rafId = requestAnimationFrame(() => {
            const idx = activeRafs.indexOf(rafId);
            if (idx >= 0) activeRafs.splice(idx, 1);
            if (locked || !barEl.isConnected) return;
            barEl.style.transition = `width ${limitMs}ms linear`;
            barEl.style.width = "0%";
          });
          activeRafs.push(rafId);
        }
      }

      function resolveStep(ok, btn) {
        if (locked) return;
        locked = true;
        clearStepTimers();
        if (barEl && barEl.isConnected) {
          barEl.style.width = getComputedStyle(barEl).width;
          barEl.style.transition = "none";
        }
        const rt = Math.round(performance.now() - t0);
        if (ok) {
          hits += 1;
          combo += 1;
          const speedBonus = Math.max(0, Math.round((limitMs - rt) / 30));
          score += 100 + speedBonus + Math.min(combo, 6) * 15;
          if (switched) switchRts.push(rt); else repeatRts.push(rt);
          if (btn) { btn.classList.add("flash-ok"); triggerPop(btn); }
          sfx("ok", combo);
          haptic("light");
        } else {
          combo = 0;
          if (btn) { btn.classList.add("flash-err"); triggerShake(btn); }
          else triggerShake(pane.querySelector(".stroop-stage"));
          sfx("err");
          haptic("error");
        }
        setComboBadge(combo);
        step += 1;
        regTimeout(nextStep, 300);
      }

      activeTimeout = regTimeout(() => resolveStep(false, null), limitMs);
      pane.querySelectorAll("[data-sk]").forEach((btn) => {
        btn.onclick = () => resolveStep(btn.getAttribute("data-sk") === card.answerKey, btn);
      });
    }

    intro.querySelector("#stroopStart").onclick = () => { getAudioCtx(); sfx("tap"); nextStep(); };
  }

  // --- 10. Schulte / Gorbov Peripheral Scan ("Шульте / Горбов") ---
  function launchSchulte(initMode) {
    let mode = initMode === "4" || initMode === "gorbov" ? initMode : "5"; // "4" | "5" | "gorbov"
    let dimDone = false;
    let clockIv = null;
    openModal("ПЕРИФЕРИЙНЫЙ СКАН", "Таблица Шульте", false);

    function stopClock() {
      if (clockIv) { cancelRegInterval(clockIv); clockIv = null; }
    }

    function fmtRec(ms) { return ms ? `${(ms / 1000).toFixed(1)} с` : "пока нет"; }

    function renderIntro() {
      const mTitle = document.getElementById("modalTitle");
      if (mTitle) mTitle.textContent = mode === "gorbov" ? "Таблица Горбова (Ч↔К)" : "Таблица Шульте";
      const rec = mode === "4" ? state.records.schulte4Ms : mode === "5" ? state.records.schulte5Ms : state.records.gorbovMs;
      if (mode !== "gorbov") dimDone = true;
      const pane = setModalScene(`
        <div class="prompt-card">
          <div class="prompt-context" style="margin-bottom:6px;">РЕКОРД РЕЖИМА: ${fmtRec(rec)}</div>
          <div class="filter-row" style="margin:6px 0 10px;">
            <button type="button" class="filter-pill ${mode === "4" ? "active" : ""}" id="scM4">4×4 (1–16)</button>
            <button type="button" class="filter-pill ${mode === "5" ? "active" : ""}" id="scM5">5×5 (1–25)</button>
            <button type="button" class="filter-pill ${mode === "gorbov" ? "active" : ""}" id="scMG">Горбов (Ч↔К)</button>
          </div>
          <p class="prompt-main" style="margin:0;">
            ${mode === "gorbov"
              ? "Чередуй два ряда на одной сетке: <strong>чёрные 1→8 вверх</strong> и <strong>красные 8→1 вниз</strong> (Ч1 → К8 → Ч2 → К7…). За ошибку +2 с."
              : "Удерживай взгляд ближе к центру сетки и быстро находи числа по порядку от 1 до " + (mode === "4" ? "16" : "25") + ". За ошибку +2 с."}
          </p>
          ${mode === "gorbov" ? `
            <label class="schulte-hint-row">
              <input type="checkbox" id="scDimToggle" ${dimDone ? "checked" : ""} />
              <span>Для новичков: затемнять уже нажатые клетки</span>
            </label>
          ` : ""}
        </div>
        <button class="btn-primary" id="schulteStart" type="button">Запустить таблицу</button>
      `, false);
      pane.querySelector("#scM4").onclick = () => { sfx("tap"); mode = "4"; dimDone = true; renderIntro(); };
      pane.querySelector("#scM5").onclick = () => { sfx("tap"); mode = "5"; dimDone = true; renderIntro(); };
      pane.querySelector("#scMG").onclick = () => { sfx("tap"); mode = "gorbov"; dimDone = false; renderIntro(); };
      const dt = pane.querySelector("#scDimToggle");
      if (dt) dt.onchange = (e) => { dimDone = !!e.target.checked; };
      pane.querySelector("#schulteStart").onclick = () => { getAudioCtx(); sfx("tap"); startBoard(); };
    }

    function startBoard() {
      let cellsData = [];
      let targets = [];
      if (mode === "gorbov") {
        for (let i = 1; i <= 8; i++) {
          cellsData.push({ n: i, col: "black" });
          cellsData.push({ n: i, col: "red" });
        }
        for (let i = 1; i <= 8; i++) {
          targets.push({ n: i, col: "black" });
          targets.push({ n: 9 - i, col: "red" });
        }
      } else {
        const maxN = mode === "4" ? 16 : 25;
        for (let i = 1; i <= maxN; i++) {
          cellsData.push({ n: i, col: "norm" });
          targets.push({ n: i, col: "norm" });
        }
      }
      cellsData.sort(() => Math.random() - 0.5);

      let step = 0;
      let mistakes = 0;
      const startAt = performance.now();
      const dim = mode === "5" ? 5 : 4;

      const board = setModalScene(`
        <div class="schulte-hud">
          <div class="schulte-target-box">
            <span style="font-size:11px;color:var(--text-2);font-family:var(--mono);">ИЩИ:</span>
            <strong class="schulte-target-val" id="scTarget"></strong>
          </div>
          <div class="schulte-clock" id="scClock">0.0 с</div>
        </div>
        <div class="schulte-grid dim-${dim}" id="scGrid">
          ${cellsData.map((c, idx) => `
            <button type="button" class="schulte-cell ${c.col}${mode === "5" && idx === 12 ? " center-mark" : ""}" data-sci="${idx}">
              ${c.n}
            </button>
          `).join("")}
        </div>
      `, true);

      const targetEl = board.querySelector("#scTarget");
      const clockEl = board.querySelector("#scClock");

      function updateTarget() {
        if (step >= targets.length) return;
        const t = targets[step];
        if (t.col === "red") {
          targetEl.textContent = `Красное ${t.n}`;
          targetEl.style.color = "var(--err)";
        } else if (t.col === "black") {
          targetEl.textContent = `Чёрное ${t.n}`;
          targetEl.style.color = "#F4F2ED";
        } else {
          targetEl.textContent = String(t.n);
          targetEl.style.color = "var(--accent)";
        }
      }
      updateTarget();

      clockIv = regInterval(() => {
        const s = (((performance.now() - startAt) + mistakes * 2000) / 1000).toFixed(1);
        if (clockEl) clockEl.textContent = `${s} с`;
      }, 100);

      board.querySelectorAll("[data-sci]").forEach((btn) => {
        btn.onclick = () => {
          const idx = parseInt(btn.getAttribute("data-sci"), 10);
          const cell = cellsData[idx];
          const t = targets[step];
          if (!t) return;
          if (cell.n === t.n && cell.col === t.col) {
            if (dimDone) {
              btn.classList.add("done-cell");
              btn.disabled = true;
            } else {
              triggerPop(btn);
            }
            if (state.soundEnabled) playTone(380 + step * 18, 42, "sine", 0.055, 0);
            haptic("light");
            step += 1;
            if (step >= targets.length) {
              stopClock();
              const penaltyMs = mistakes * 2000;
              const rawMs = Math.max(500, Math.round(performance.now() - startAt));
              const totalMs = rawMs + penaltyMs;
              const recKey = mode === "4" ? "schulte4Ms" : mode === "5" ? "schulte5Ms" : "gorbovMs";
              const prevBest = state.records[recKey] || 0;
              const isNewRec = !prevBest || totalMs < prevBest;
              if (isNewRec) state.records[recKey] = totalMs;
              const xpGain = awardBonusXp("speed", 18) + awardBonusXp("focus", 12);
              state.sparks = (state.sparks || 0) + 5;
              const streakRes = markDailyExerciseDone({ xp: xpGain, correct: targets.length, perfect: mistakes === 0, isPolygon: true, isMetricTrainer: true });
              saveState();
              sfx("win");
              launchConfetti();
              haptic("success");
              const fin = setModalScene(`
                ${renderStreakFlameScene(streakRes)}
                ${renderNewlyDoneQuestsHtml(streakRes)}
                <div class="hero-card" ${isNewRec ? 'style="border-color:var(--gold);"' : ""}>
                  <div class="hero-tag" ${isNewRec ? 'style="color:var(--gold);"' : ""}>
                    ${isNewRec ? "👑 НОВЫЙ РЕКОРД" : "ТАБЛИЦА ПРОЙДЕНА"} · +5 ✦
                  </div>
                  <div class="big-num">${(totalMs / 1000).toFixed(1)} <span style="font-size:18px;color:var(--text-2);">сек</span></div>
                  <p class="hero-lead">Ошибок: <strong>${mistakes}</strong>${penaltyMs ? ` (+${mistakes * 2} с штраф)` : ""} · Рекорд: <strong>${(state.records[recKey] / 1000).toFixed(1)} с</strong>.</p>
                </div>
                ${renderFinaleSpeed(xpGain, `${targets.length}/${targets.length}`, `${(totalMs / 1000).toFixed(1)} с`, "СКОРОСТЬ")}
                <div style="display:flex;flex-direction:column;gap:8px;width:100%;">
                  <button class="btn-primary" id="scDone" type="button">Забрать опыт</button>
                  <button class="btn-secondary" id="scRetry" type="button">Ещё замер</button>
                </div>
              `, true);
              bindFinaleQuestButtons(fin);
              fin.querySelector("#scDone").onclick = () => { sfx("tap"); closeModal(); };
              fin.querySelector("#scRetry").onclick = () => { sfx("tap"); launchSchulte(mode); };
            } else {
              updateTarget();
            }
          } else {
            mistakes += 1;
            sfx("err");
            haptic("error");
            triggerShake(btn);
          }
        };
      });
    }

    renderIntro();
  }

  // --- 8. 4-Beat Rigged Museum-Gold SVG Chest & Art Gallery Inspection ---
  function chestSvgHtml() {
    return `
      <svg viewBox="0 0 160 144" width="176" height="158" aria-hidden="true">
        <defs>
          <linearGradient id="chestWoodBody" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#313746"/>
            <stop offset="100%" stop-color="#191D26"/>
          </linearGradient>
          <linearGradient id="chestWoodLid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#434B5E"/>
            <stop offset="100%" stop-color="#272D3B"/>
          </linearGradient>
          <linearGradient id="chestGold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#FFE08A"/>
            <stop offset="48%" stop-color="#F5B041"/>
            <stop offset="100%" stop-color="#B87616"/>
          </linearGradient>
          <linearGradient id="chestBeamGrad" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stop-color="rgba(255,224,138,0.9)"/>
            <stop offset="55%" stop-color="rgba(245,176,65,0.34)"/>
            <stop offset="100%" stop-color="rgba(245,176,65,0)"/>
          </linearGradient>
          <radialGradient id="chestCavityGlow" cx="50%" cy="60%" r="55%">
            <stop offset="0%" stop-color="#FFF2B8"/>
            <stop offset="50%" stop-color="#F5B041"/>
            <stop offset="100%" stop-color="#593506"/>
          </radialGradient>
        </defs>

        <!-- Ground contact shadow -->
        <ellipse class="chest-shadow" cx="80" cy="128" rx="56" ry="9" fill="rgba(0,0,0,0.58)"/>

        <!-- Light pillar erupting behind lid when opened -->
        <polygon class="chest-light-beam" points="32,66 128,66 154,-6 6,-6" fill="url(#chestBeamGrad)"/>

        <!-- Inner glowing cavity revealed under the lifted lid -->
        <rect class="chest-inner-glow" x="28" y="58" width="104" height="22" rx="6" fill="url(#chestCavityGlow)"/>

        <!-- Chest body -->
        <g class="chest-body">
          <rect x="26" y="66" width="108" height="58" rx="12" fill="url(#chestWoodBody)" stroke="url(#chestGold)" stroke-width="3.6"/>
          <!-- Wood panel bevel lines -->
          <line x1="34" y1="86" x2="126" y2="86" stroke="rgba(0,0,0,0.35)" stroke-width="2"/>
          <line x1="34" y1="104" x2="126" y2="104" stroke="rgba(0,0,0,0.35)" stroke-width="2"/>
          <!-- Vertical brass straps -->
          <rect x="44" y="67" width="10" height="56" fill="url(#chestGold)" opacity="0.92"/>
          <rect x="106" y="67" width="10" height="56" fill="url(#chestGold)" opacity="0.92"/>
          <!-- Corner iron/gold rivets -->
          <circle cx="49" cy="76" r="1.9" fill="#5A3908"/>
          <circle cx="49" cy="112" r="1.9" fill="#5A3908"/>
          <circle cx="111" cy="76" r="1.9" fill="#5A3908"/>
          <circle cx="111" cy="112" r="1.9" fill="#5A3908"/>
          <!-- Glowing seam when charging / cracked -->
          <rect class="chest-glow-slit" x="28" y="61" width="104" height="10" rx="4" fill="#FFE69A"/>
        </g>

        <!-- Lid hinged at exact left seam (24, 66) -->
        <g class="chest-lid">
          <path d="M24 66 C24 30, 136 30, 136 66 Z" fill="url(#chestWoodLid)" stroke="url(#chestGold)" stroke-width="3.6"/>
          <!-- Top specular curve highlight -->
          <path d="M40 48 C56 38, 104 38, 120 48" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="3.5" stroke-linecap="round"/>
          <!-- Lid brass straps -->
          <path d="M44 41 L54 39 L54 66 L44 66 Z" fill="url(#chestGold)"/>
          <path d="M106 39 L116 41 L116 66 L106 66 Z" fill="url(#chestGold)"/>
          <!-- Bottom rim band -->
          <rect x="23" y="61" width="114" height="9" rx="3.5" fill="url(#chestGold)"/>
          <!-- Traveling glint highlight -->
          <rect class="chest-glint" x="58" y="39" width="16" height="30" rx="4" fill="#FFFFFF" opacity="0" transform="skewX(-22)"/>
        </g>

        <!-- Separate brass clasp/lock that pops up and away -->
        <g class="chest-lock">
          <rect x="65" y="56" width="30" height="24" rx="7" fill="url(#chestGold)" stroke="#7E4F0E" stroke-width="2.4"/>
          <circle cx="80" cy="66" r="3.8" fill="#1A1D24"/>
          <path d="M77.6 67 L82.4 67 L81.2 74.5 L78.8 74.5 Z" fill="#1A1D24"/>
          <line x1="70" y1="60" x2="90" y2="60" stroke="rgba(255,255,255,0.45)" stroke-width="1.6" stroke-linecap="round"/>
        </g>
      </svg>
    `;
  }

  function chestSparksHtml() {
    const sparks = [
      { dx: "-78px", dy: "-74px", delay: "0.02s", col: "#FFE08A" },
      { dx: "78px", dy: "-70px", delay: "0.05s", col: "#F5B041" },
      { dx: "-44px", dy: "-102px", delay: "0.08s", col: "#FFFFFF" },
      { dx: "44px", dy: "-98px", delay: "0.04s", col: "#FFE08A" },
      { dx: "-98px", dy: "-24px", delay: "0.10s", col: "#EB6A42" },
      { dx: "98px", dy: "-28px", delay: "0.07s", col: "#EB6A42" },
      { dx: "-14px", dy: "-114px", delay: "0.12s", col: "#F5B041" },
      { dx: "18px", dy: "-108px", delay: "0.09s", col: "#FFFFFF" }
    ];
    return `<div class="chest-sparks-layer" aria-hidden="true">${sparks.map((s) =>
      `<span class="chest-spark-p" style="--dx:${s.dx};--dy:${s.dy};--sp-delay:${s.delay};--sp-col:${s.col};"></span>`
    ).join("")}</div>`;
  }

  function launchChestModal(mode, chNum) {
    ensureDailyQuest();
    const isDaily = mode === "daily";
    const isPack = mode === "pack";
    const chestKey = `ch${chNum}`;
    const alreadyDone = isPack
      ? false
      : (isDaily ? state.dailyQuests.chestClaimed : state.campaign.claimedChests.includes(chestKey));
    if (isDaily && !alreadyDone && getDailyQuestsSummary().doneCount < 3) {
      showToast("Выполни все 3 квеста дня, чтобы открыть сундук");
      return;
    }
    const title = isPack
      ? "Музейный пак"
      : (isDaily ? "Сундук дня" : (chNum <= 8 ? `Сундук Главы ${chNum}` : `Сундук Арены #${chNum - 8}`));
    openModal(isPack ? "МУЗЕЙНЫЙ ПАК" : "НАГРАДА", title, false);

    if (alreadyDone) {
      const pane = setModalScene(`
        <div class="hero-card">
          <div class="hero-tag">СУНДУК УЖЕ ОТКРЫТ</div>
          <h3 class="hero-title">Награда уже в коллекции</h3>
          <p class="hero-lead">Все открытые картины можно посмотреть в разделе «Профиль → Коллекция».</p>
        </div>
        <button class="btn-primary" id="chestBack" type="button">Понятно</button>
      `, false);
      pane.querySelector("#chestBack").onclick = () => { sfx("tap"); closeModal(); };
      return;
    }

    // Roll reward immediately when closed chest opens so exact art is preloaded
    const poolName = isPack ? "pack" : (!isDaily && chNum > 8 ? "arena" : "chapter");
    const rolledArt = rollArtByWeights(poolName);
    const rolledMeta = getArtRarityMeta(rolledArt);
    const rarityGlowCls = rolledMeta.key === "masterpiece"
      ? "rarity-masterpiece"
      : (rolledMeta.key === "epic" ? "rarity-epic" : "");
    if (rolledArt) preloadArtImage(rolledArt.img);

    const chestDesc = isPack
      ? "Внутри: 1 случайная картина (Редкая 43% · Эпик 24% · Шедевр 8%)"
      : (isDaily
          ? "Внутри: 15–25 ✦ и случайная картина в коллекцию"
          : (chNum > 8
              ? "Внутри: 25–35 ✦ и повышенный шанс редкой картины"
              : "Внутри: 25–35 ✦ и случайная картина в коллекцию"));

    const stagePane = setModalScene(`
      <div class="chest-stage">
        <div class="hero-tag">${isPack ? "МУЗЕЙНЫЙ ПАК · ОТКРЫТИЕ" : (isDaily ? "КВЕСТЫ ДНЯ · 3 / 3" : `ГЛАВА ${chNum} ПРОЙДЕНА`)}</div>
        <div class="chest-rig-wrap" id="chestRigWrap">
          <div class="sunbeams"></div>
          <div class="chest-shockwave" aria-hidden="true"></div>
          ${chestSparksHtml()}
          <button type="button" class="chest-btn" id="btnOpenChest" aria-label="Открыть сундук">
            ${chestSvgHtml()}
          </button>
        </div>
        <p class="chest-tap-hint" id="chestTapHint">${isPack ? "Нажми, чтобы вскрыть пак" : "Нажми на сундук"}</p>
        <p style="font-size:12.5px;color:var(--text-2);margin:0;">${chestDesc}</p>
      </div>
    `, false);

    let opening = false;
    stagePane.querySelector("#btnOpenChest").onclick = () => {
      if (opening) return;
      if (isPack && (state.sparks || 0) < MUSEUM_PACK_COST) {
        showToast(`Не хватает ${MUSEUM_PACK_COST - (state.sparks || 0)} ✦`);
        closeModal();
        return;
      }
      opening = true;

      // Commit reward atomically on lid tap so closing mid-animation never loses Sparks or painting
      const gallery = DATA.artGallery || [];
      const hadAnyBefore = getOwnedArtCount() > 0;
      const sparksWon = isPack
        ? 0
        : (isDaily ? (15 + Math.floor(Math.random() * 11)) : (25 + Math.floor(Math.random() * 11)));
      if (isPack) state.sparks -= MUSEUM_PACK_COST;
      const prevQty = rolledArt ? getArtQty(rolledArt.id) : 0;
      const newQty = rolledArt ? addArtToInv(rolledArt.id, 1) : 0;
      const isDuplicate = prevQty >= 1;
      if (sparksWon > 0) state.sparks = (state.sparks || 0) + sparksWon;
      if (rolledArt && !state.equippedBanner && !hadAnyBefore) {
        state.equippedBanner = rolledArt.id;
      }
      if (isDaily) {
        ensureDailyQuest();
        state.dailyQuests.chestClaimed = true;
        syncLegacyDailyQuestAlias();
      } else if (!isPack && !state.campaign.claimedChests.includes(chestKey)) {
        state.campaign.claimedChests.push(chestKey);
      }
      saveState();
      renderTopbar();

      const btn = stagePane.querySelector("#btnOpenChest");
      const rig = stagePane.querySelector("#chestRigWrap");
      const hint = stagePane.querySelector("#chestTapHint");
      if (hint) hint.textContent = "Открываем...";
      if (rig) {
        rig.classList.add("is-charging");
        if (rarityGlowCls) rig.classList.add(rarityGlowCls);
      }
      btn.classList.add("opening");
      sfx("tap");
      haptic("medium");

      const phase2Ms = reducedMotion() ? 10 : 540;
      const phase3Ms = reducedMotion() ? 10 : 680;

      regTimeout(() => {
        if (rig) {
          rig.classList.remove("is-charging");
          rig.classList.add("is-burst");
          if (rarityGlowCls) rig.classList.add(rarityGlowCls);
        }
        btn.classList.remove("opening");
        btn.classList.add("opened");
        if (hint) hint.textContent = "Готово!";
        sfx("chest");
        launchConfetti();
        haptic("success");
        regTimeout(() => haptic("light"), 120);

        regTimeout(() => {
          const statusLine = isDuplicate
            ? `Дубликат · теперь ×${newQty} (можно продать на Рынке)`
            : "Новая в коллекции!";

          const rev = setModalScene(`
            <div class="reward-reveal">
              ${sparksWon > 0 ? `
                <div class="hero-card" style="border-color:rgba(216,169,75,0.34);box-shadow:0 0 22px rgba(216,169,75,0.14), 0 5px 0 #08090C;">
                  <div class="hero-tag" style="color:var(--gold);">НАГРАДА ПОЛУЧЕНА</div>
                  <div class="big-num" style="color:var(--gold);">+<span id="chestSparksAnim">${reducedMotion() ? sparksWon : 0}</span> ✦ ${pluralSparks(sparksWon)}</div>
                </div>
              ` : `
                <div class="hero-card" style="border-color:rgba(255,255,255,0.14);padding:12px 14px;">
                  <div class="hero-tag" style="color:var(--text-2);">МУЗЕЙНЫЙ ПАК</div>
                  <div style="font-size:15px;font-weight:800;color:#fff;margin-top:2px;">${statusLine}</div>
                </div>
              `}
              ${rolledArt ? `
                <div class="card art-reveal-card" id="chestArtPreview" style="padding:0;overflow:hidden;cursor:pointer;border:1px solid rgba(255,255,255,0.14);">
                  <div class="chapter-media art-img-wrap is-loading" style="position:relative;">
                    <div class="chapter-bg" style="background-image:url('${rolledArt.img}');"></div>
                    <img class="chapter-img art-fade-img" src="${rolledArt.img}" alt="${escapeHtml(rolledArt.title)}" decoding="async" fetchpriority="high" />
                    <span class="art-flip-chip">↻ 3D</span>
                  </div>
                  <div style="padding:13px 14px;">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
                      <span class="metal-plaque" style="--mc:${rolledMeta.color};"><span class="metal-dot" aria-hidden="true"></span>${rolledMeta.label}</span>
                      <span style="font-family:var(--mono);font-size:10px;color:${isDuplicate ? "var(--text-2)" : "var(--ok)"};text-transform:uppercase;font-weight:700;">${statusLine}</span>
                    </div>
                    <h3 style="font-size:16.5px;font-weight:800;margin:4px 0 2px;">${escapeHtml(rolledArt.title)}</h3>
                    <div style="font-size:12px;color:var(--text-2);margin-bottom:8px;">${escapeHtml(rolledArt.author)} · ${getOwnedArtCount()} / ${gallery.length} в коллекции</div>
                    <p style="font-size:13px;color:var(--text);line-height:1.45;margin:0 0 11px;">${escapeHtml(rolledArt.insight)}</p>
                    <button class="btn-secondary" id="btnChestInspect3d" type="button" style="min-height:42px;font-size:13px;">Осмотреть картину в 3D</button>
                  </div>
                </div>
              ` : ""}
              <button class="btn-primary ok-btn" id="btnChestCollect" type="button">${isDuplicate ? "Отлично" : "Забрать в коллекцию"}</button>
            </div>
          `, true);
          const openChestArt = () => {
            if (!rolledArt) return;
            sfx("tap");
            haptic("light");
            shouldScrollActive = true;
            openArtModal(rolledArt);
          };
          const previewEl = rev.querySelector("#chestArtPreview");
          bindArtImageLoaders(rev);
          const sparksCounterEl = rev.querySelector("#chestSparksAnim");
          if (sparksCounterEl && !reducedMotion()) {
            const cStart = performance.now();
            const cDur = 520;
            const tickSparks = (now) => {
              if (!sparksCounterEl.isConnected) return;
              const p = Math.min(1, (now - cStart) / cDur);
              const eased = 1 - Math.pow(1 - p, 3);
              sparksCounterEl.textContent = String(Math.round(sparksWon * eased));
              if (p < 1) requestAnimationFrame(tickSparks);
            };
            requestAnimationFrame(tickSparks);
          }
          const inspectBtn = rev.querySelector("#btnChestInspect3d");
          if (previewEl) {
            previewEl.onclick = (e) => {
              if (e.target && e.target.closest && e.target.closest("#btnChestInspect3d")) return;
              openChestArt();
            };
          }
          if (inspectBtn) {
            inspectBtn.onclick = (e) => {
              e.stopPropagation();
              openChestArt();
            };
          }
          rev.querySelector("#btnChestCollect").onclick = () => { sfx("tap"); shouldScrollActive = true; closeModal(); };
        }, phase3Ms);
      }, phase2Ms);
    };
  }

  function openBannerPickerModal() {
    const gallery = DATA.artGallery || [];
    const unlocked = gallery.filter((a) => hasArt(a.id));
    openModal("БАННЕР ПРОФИЛЯ", "Выбор обложки", false);
    if (!unlocked.length) {
      setModalScene(`
        <div class="card">
          <div class="section-title" style="margin-bottom:6px;">Коллекция пока закрыта</div>
          <p style="font-size:13.5px;color:var(--text-2);line-height:1.5;margin:0;">
            Пройди любую главу на «Трассе», открой сундук или купи картину на Рынке — открытые полотна появятся здесь.
          </p>
        </div>
      `, false);
      return;
    }
    const pane = setModalScene(`
      <div class="gallery-grid">
        ${unlocked.map((art) => {
          const isEquipped = state.equippedBanner === art.id;
          const rm = getArtRarityMeta(art);
          return `
            <button type="button" class="art-tile art-img-wrap is-loading ${isEquipped ? "equipped" : ""}" data-pick-banner="${art.id}">
              <img class="art-fade-img" src="${artThumbUrl(art)}" data-fallback-src="${art.img}" alt="${escapeHtml(art.title)}" loading="lazy" decoding="async" />
              ${isEquipped ? `<span class="art-equipped-badge">БАННЕР</span>` : ""}
              <span class="art-tile-cap">${escapeHtml(art.title)}</span>
            </button>
          `;
        }).join("")}
      </div>
      ${state.equippedBanner ? `<button class="btn-secondary" id="btnClearBanner" type="button">Убрать баннер</button>` : ""}
    `, false);

    bindArtImageLoaders(pane);
    pane.querySelectorAll("[data-pick-banner]").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute("data-pick-banner");
        if (!hasArt(id)) return;
        state.equippedBanner = id;
        saveState();
        sfx("win");
        haptic("success");
        showToast("Баннер профиля обновлён!");
        closeModal();
      };
    });

    const clearBtn = pane.querySelector("#btnClearBanner");
    if (clearBtn) {
      clearBtn.onclick = () => {
        state.equippedBanner = null;
        saveState();
        sfx("tap");
        haptic("light");
        showToast("Баннер снят");
        closeModal();
      };
    }
  }

  function openAvatarFramesModal() {
    const ov = getOverallLevelInfo();
    const user = getTelegramUserProfile();
    const activeFrame = getActiveAvatarFrameId(ov.level);
    openModal("ПРОФИЛЬ", "Рамки профиля", false);
    const modalSndBtn = document.getElementById("btnModalSound");
    if (modalSndBtn) modalSndBtn.classList.add("hidden");

    const draw = () => {
      const curActive = getActiveAvatarFrameId(ov.level);
      const pane = setModalScene(`
        <div class="frames-grid">
          ${AVATAR_FRAMES.map((f) => {
            const unlocked = ov.level >= f.minLevel;
            const equipped = curActive === f.id;
            const statusText = equipped
              ? "Надета ✓"
              : (unlocked ? "Надеть" : `С уровня ${f.minLevel}`);
            return `
              <button type="button" class="frame-opt ${equipped ? "is-equipped" : ""} ${unlocked ? "" : "is-locked"}" data-pick-frame="${f.id}" ${unlocked ? "" : "disabled"}>
                <span class="profile-avatar-v2 frame-preview ${f.id}">
                  ${user.photoUrl
                    ? `<img class="profile-avatar-img" src="${escapeHtml(user.photoUrl)}" alt="${escapeHtml(user.name)}" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='grid';" /><span class="profile-avatar-fallback" style="display:none;">${escapeHtml(user.initial)}</span>`
                    : `<span class="profile-avatar-fallback">${escapeHtml(user.initial)}</span>`}
                  ${renderAvatarFrameAccentHtml(f.id)}
                </span>
                <span class="frame-opt-name">${f.label}</span>
                <span class="frame-opt-status ${equipped ? "ok" : ""}">${statusText}</span>
              </button>
            `;
          }).join("")}
        </div>
        <button class="btn-secondary" id="btnFramesClose" type="button">Закрыть</button>
      `, false);
      pane.querySelectorAll("[data-pick-frame]").forEach((btn) => {
        btn.onclick = () => {
          const fid = btn.getAttribute("data-pick-frame");
          const meta = AVATAR_FRAMES.find((x) => x.id === fid);
          if (!meta || ov.level < meta.minLevel) return;
          state.avatarFrame = fid;
          saveState();
          sfx("win");
          haptic("success");
          showToast(`Рамка «${meta.label}» надета`);
          draw();
        };
      });
      pane.querySelector("#btnFramesClose").onclick = () => { sfx("tap"); closeModal(); };
    };
    draw();
  }

  function openMarketBuyModal(item) {
    const ownedQty = getArtQty(item.art.id);
    const canBuy = (state.sparks || 0) >= item.price;
    openModal("АРТ-РЫНОК · ПОКУПКА", item.art.title, false);
    const modalSndBtn = document.getElementById("btnModalSound");
    if (modalSndBtn) modalSndBtn.classList.add("hidden");
    const pane = setModalScene(`
      <div class="card market-modal-card" style="padding:0;overflow:hidden;border:1px solid rgba(255,255,255,0.12);">
        <div class="chapter-media art-img-wrap is-loading" style="position:relative;">
          <div class="chapter-bg" style="background-image:url('${item.art.img}');"></div>
          <img class="chapter-img art-fade-img" src="${item.art.img}" alt="${escapeHtml(item.art.title)}" decoding="async" fetchpriority="high" />
        </div>
        <div style="padding:14px;">
          <div style="margin-bottom:6px;">
            <span class="metal-plaque" style="--mc:${item.rm.color};"><span class="metal-dot" aria-hidden="true"></span>${item.rm.label}</span>
          </div>
          <h3 style="margin:0 0 2px;font-size:17px;font-weight:800;">${escapeHtml(item.art.title)}</h3>
          <div style="font-size:12px;color:var(--text-2);margin-bottom:12px;">${escapeHtml(item.art.author)}</div>
          <div class="market-detail-rows">
            <div class="market-detail-row">
              <span>Цена</span>
              <strong style="color:var(--gold);font-family:var(--mono);">${item.price} ✦</strong>
            </div>
            <div class="market-detail-row">
              <span>Средняя по рынку</span>
              <span style="font-family:var(--mono);color:var(--text-2);">~${item.basePrice} ✦</span>
            </div>
            <div class="market-detail-row">
              <span>В коллекции</span>
              <span style="font-family:var(--mono);">${ownedQty} шт.</span>
            </div>
          </div>
        </div>
      </div>
      <button type="button" class="btn-primary ${canBuy ? "" : "muted-btn"}" id="btnConfirmBuyLot" ${canBuy ? "" : "disabled"}>
        ${canBuy ? `Купить сейчас · ${item.price} ✦` : `Не хватает ${item.price - (state.sparks || 0)} ✦`}
      </button>
      <button type="button" class="btn-secondary" id="btnCancelBuyLot">Закрыть</button>
    `, false);
    bindArtImageLoaders(pane);
    pane.querySelector("#btnCancelBuyLot").onclick = () => { sfx("tap"); closeModal(); };
    const buyBtn = pane.querySelector("#btnConfirmBuyLot");
    if (buyBtn && canBuy) {
      buyBtn.onclick = () => {
        const mk = ensureMarketShowcase();
        if (mk.showcaseSlot !== item.slot || mk.showcaseSeed !== item.seed) {
          showToast("Витрина обновилась — смотри новые лоты");
          closeModal();
          return;
        }
        if (mk.showcaseBought.includes(item.slotIdx) || (state.sparks || 0) < item.price) return;
        state.sparks -= item.price;
        const newQty = addArtToInv(item.art.id, 1);
        mk.showcaseBought.push(item.slotIdx);
        highlightArtId = "";
        saveState();
        sfx("win");
        haptic("success");
        showToast(newQty === 1 ? `Куплено: ${item.art.title}!` : `Дубликат куплен · теперь ×${newQty}`);
        closeModal();
      };
    }
  }

  function openMarketSellModal(art) {
    const rm = getArtRarityMeta(art);
    const qty = getArtQty(art.id);
    const isBannerSingle = qty === 1 && state.equippedBanner === art.id;
    const lotsCount = (state.market && state.market.lots ? state.market.lots.length : 0);
    const slotsFull = lotsCount >= MARKET_MAX_LOTS;

    const minP = Math.max(5, Math.round((rm.basePrice * 0.60) / 5) * 5);
    const maxP = Math.max(minP + 5, Math.round((rm.basePrice * 1.60) / 5) * 5);
    let price = Math.max(minP, Math.min(maxP, Math.round(rm.basePrice / 5) * 5));
    let durHrs = 1;

    openModal("АРТ-РЫНОК · ПРОДАЖА", art.title, false);
    const modalSndBtn = document.getElementById("btnModalSound");
    if (modalSndBtn) modalSndBtn.classList.add("hidden");

    const draw = () => {
      const fee = calcMarketFee(price);
      const payout = Math.max(1, price - fee);
      const ratio = price / rm.basePrice;
      const demand = getMarketDemandMeta(ratio);
      const pane = setModalScene(`
        <div class="card market-modal-card" style="padding:0;overflow:hidden;border:1px solid rgba(255,255,255,0.12);">
          <div class="chapter-media art-img-wrap is-loading" style="position:relative;height:142px;">
            <div class="chapter-bg" style="background-image:url('${art.img}');"></div>
            <img class="chapter-img art-fade-img" src="${art.img}" alt="${escapeHtml(art.title)}" decoding="async" fetchpriority="high" />
          </div>
          <div style="padding:13px 14px;">
            <div style="margin-bottom:6px;">
              <span class="metal-plaque" style="--mc:${rm.color};"><span class="metal-dot" aria-hidden="true"></span>${rm.label}</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">
              <h3 style="margin:0;font-size:16px;font-weight:800;">${escapeHtml(art.title)}</h3>
              <span style="font-family:var(--mono);font-size:11.5px;color:var(--text-2);white-space:nowrap;">×${qty} шт.</span>
            </div>
            <div style="font-size:12px;color:var(--text-2);margin-top:2px;">Средняя цена: ~${rm.basePrice} ✦</div>
            ${isBannerSingle ? `
              <div class="sell-banner-warn">Стоит на баннере — после выставления фон профиля станет тёмным.</div>
            ` : ""}
          </div>
        </div>

        <div class="card" style="display:flex;flex-direction:column;gap:11px;">
          <div class="sell-price-top">
            <button type="button" class="sell-step-btn" id="btnPriceMinus" ${price <= minP ? "disabled" : ""}>−5</button>
            <div class="sell-price-val" id="sellPriceVal">${price} ✦</div>
            <button type="button" class="sell-step-btn" id="btnPricePlus" ${price >= maxP ? "disabled" : ""}>+5</button>
          </div>
          <input type="range" class="sell-range" id="sellPriceRange" min="${minP}" max="${maxP}" step="5" value="${price}" />
          <div class="sell-demand-line" id="sellDemandLine" style="color:${demand.color};">${demand.label}</div>

          <div class="sell-dur-row">
            <button type="button" class="sell-dur-pill ${durHrs === 1 ? "active" : ""}" data-dur="1">1 час</button>
            <button type="button" class="sell-dur-pill ${durHrs === 3 ? "active" : ""}" data-dur="3">3 часа</button>
          </div>

          <div class="market-detail-rows compact">
            <div class="market-detail-row">
              <span>Комиссия рынка (10%)</span>
              <span style="font-family:var(--mono);color:var(--text-2);" id="sellFeeVal">−${fee} ✦</span>
            </div>
            <div class="market-detail-row">
              <strong>Ты получишь</strong>
              <strong style="font-family:var(--mono);color:var(--gold);" id="sellPayoutVal">${payout} ✦</strong>
            </div>
          </div>
        </div>

        <button type="button" class="btn-primary ${slotsFull ? "muted-btn" : ""}" id="btnListLot" ${slotsFull ? "disabled" : ""}>
          ${slotsFull ? `Все слоты заняты (${MARKET_MAX_LOTS}/${MARKET_MAX_LOTS})` : "Выставить на рынок"}
        </button>
        <button type="button" class="btn-secondary" id="btnCancelSellLot">Отмена</button>
      `, false);
      bindArtImageLoaders(pane);

      const syncPriceUi = () => {
        const f = calcMarketFee(price);
        const pay = Math.max(1, price - f);
        const dm = getMarketDemandMeta(price / rm.basePrice);
        const pv = pane.querySelector("#sellPriceVal");
        const fv = pane.querySelector("#sellFeeVal");
        const ov = pane.querySelector("#sellPayoutVal");
        const dl = pane.querySelector("#sellDemandLine");
        const rg = pane.querySelector("#sellPriceRange");
        const mn = pane.querySelector("#btnPriceMinus");
        const pl = pane.querySelector("#btnPricePlus");
        if (pv) pv.textContent = `${price} ✦`;
        if (fv) fv.textContent = `−${f} ✦`;
        if (ov) ov.textContent = `${pay} ✦`;
        if (dl) { dl.textContent = dm.label; dl.style.color = dm.color; }
        if (rg) rg.value = String(price);
        if (mn) mn.disabled = price <= minP;
        if (pl) pl.disabled = price >= maxP;
      };

      pane.querySelector("#btnPriceMinus").onclick = () => {
        price = Math.max(minP, price - 5);
        sfx("tap");
        syncPriceUi();
      };
      pane.querySelector("#btnPricePlus").onclick = () => {
        price = Math.min(maxP, price + 5);
        sfx("tap");
        syncPriceUi();
      };
      pane.querySelector("#sellPriceRange").addEventListener("input", (e) => {
        price = Math.max(minP, Math.min(maxP, Math.round(Number(e.target.value) / 5) * 5));
        syncPriceUi();
      });
      pane.querySelectorAll("[data-dur]").forEach((b) => {
        b.onclick = () => {
          durHrs = Number(b.getAttribute("data-dur")) === 3 ? 3 : 1;
          sfx("tap");
          pane.querySelectorAll("[data-dur]").forEach((x) => x.classList.toggle("active", Number(x.getAttribute("data-dur")) === durHrs));
        };
      });
      pane.querySelector("#btnCancelSellLot").onclick = () => { sfx("tap"); closeModal(); };
      const listBtn = pane.querySelector("#btnListLot");
      if (listBtn && !slotsFull) {
        listBtn.onclick = () => {
          if (!hasArt(art.id)) return;
          if (!state.market || !Array.isArray(state.market.lots)) state.market = normalizeMarketState({});
          if (state.market.lots.length >= MARKET_MAX_LOTS) return;
          const now = Date.now();
          const durMs = durHrs * 3600000;
          const dm = getMarketDemandMeta(price / rm.basePrice);
          const willBuy = Math.random() < dm.prob;
          const buyoutAt = willBuy
            ? Math.round(now + durMs * (dm.tMin + Math.random() * (dm.tMax - dm.tMin)))
            : null;
          const f = calcMarketFee(price);
          const pay = Math.max(1, price - f);

          // Escrow immediately removes 1 copy (and resets equippedBanner to null if last copy)
          addArtToInv(art.id, -1);
          state.market.lots.push({
            id: `lot-${Math.floor(now / 1000)}-${state.market.lots.length}`,
            artId: art.id,
            price,
            fee: f,
            payout: pay,
            durationHrs: durHrs,
            createdAt: now,
            expiresAt: now + durMs,
            buyoutAt,
            status: "active"
          });
          saveState();
          profileSubTab = "market";
          marketSubTab = "lots";
          sfx("win");
          haptic("success");
          showToast(isBannerSingle ? "Лот выставлен · баннер снят" : "Картина выставлена на рынок!");
          closeModal();
        };
      }
    };
    draw();
  }

  function openLockedArtUnlockModal(art) {
    const rm = getArtRarityMeta(art);
    openModal("ЗАКРЫТАЯ КАРТИНА", art.title, false);
    const pane = setModalScene(`
      <div class="card" style="text-align:center;">
        <div style="width:52px;height:52px;margin:4px auto 10px;border-radius:14px;border:1px solid rgba(255,255,255,0.12);background:rgba(255,255,255,0.03);display:grid;place-items:center;color:var(--text-2);">
          ${nodeIconSvg("lock")}
        </div>
        <div style="margin-bottom:8px;">
          <span class="metal-plaque" style="--mc:${rm.color};"><span class="metal-dot" aria-hidden="true"></span>${rm.label}</span>
        </div>
        <h3 style="margin:0 0 6px;font-size:17px;">${escapeHtml(art.title)}</h3>
        <div style="font-family:var(--mono);font-size:11.5px;color:var(--text-2);margin-bottom:10px;">${escapeHtml(art.author)}</div>
        <p style="font-size:13px;color:var(--text-2);line-height:1.45;margin:0;">
          Выпадает в сундуках, Музейном паке или появляется на Рынке.
        </p>
      </div>
      <button class="btn-primary" id="btnFindOnMarket" type="button">Искать на Рынке →</button>
      <button class="btn-secondary" id="btnCancelBuyArt" type="button">Закрыть</button>
    `, false);
    pane.querySelector("#btnCancelBuyArt").onclick = () => { sfx("tap"); closeModal(); };
    pane.querySelector("#btnFindOnMarket").onclick = () => {
      sfx("tap");
      haptic("light");
      currentTab = "profile";
      profileSubTab = "market";
      marketSubTab = "showcase";
      highlightArtId = art.id;
      closeModal();
    };
  }

  function openArtModal(art) {
    const rm = getArtRarityMeta(art);
    openModal("КАРТИНА", art.title, false);
    const modalSndBtn = document.getElementById("btnModalSound");
    if (modalSndBtn) modalSndBtn.classList.add("hidden");
    const pane = setModalScene(`
      <div class="art-3d-stage" id="artTiltStage">
        <div class="art-3d-tilt" id="artTiltCard">
          <div class="art-3d-flipper" id="artFlipCard">
            <div class="art-face art-face-front art-img-wrap is-loading">
              <img class="art-full-img art-fade-img" src="${art.img}" alt="${escapeHtml(art.title)}" draggable="false" decoding="async" fetchpriority="high" />
              <span class="art-flip-chip">↻ Оборот</span>
            </div>
            <div class="art-face art-face-back">
              <div class="art-back-top">
                <span class="art-back-kicker">НА ОБОРОТЕ</span>
                <span class="metal-label" style="--mc:${rm.color};"><span class="metal-dot" aria-hidden="true"></span>${rm.label}</span>
              </div>
              <h3 class="art-back-title">${escapeHtml(art.title)}</h3>
              <div class="art-back-author">${escapeHtml(art.author)}</div>
              <div class="art-back-rule"></div>
              <p class="art-back-insight">${escapeHtml(art.insight)}</p>
              <span class="art-flip-chip">↻ Картина</span>
            </div>
          </div>
        </div>
      </div>
    `, false);

    const stage = pane.querySelector("#artTiltStage");
    bindArtImageLoaders(pane);
    const tiltWrap = pane.querySelector("#artTiltCard");
    const flipCard = pane.querySelector("#artFlipCard");
    const fullImg = pane.querySelector(".art-full-img");
    if (!stage || !tiltWrap || !flipCard) return;

    const fitCardAspect = () => {
      if (!fullImg || !fullImg.naturalWidth || !fullImg.naturalHeight) return;
      const ratio = fullImg.naturalWidth / fullImg.naturalHeight;
      const maxW = Math.min(window.innerWidth - 36, 420);
      const maxH = Math.min(window.innerHeight * 0.60, 480);
      let w = maxW;
      let h = w / ratio;
      if (h > maxH) {
        h = maxH;
        w = h * ratio;
      }
      if (w < 240 && maxW >= 240) {
        w = 240;
        h = Math.min(maxH, w / ratio);
      }
      tiltWrap.style.width = `${Math.round(w)}px`;
      tiltWrap.style.height = `${Math.round(h)}px`;
    };
    if (fullImg) {
      if (fullImg.complete && fullImg.naturalWidth > 0) fitCardAspect();
      else fullImg.addEventListener("load", fitCardAspect, { once: true });
    }

    stage.addEventListener("contextmenu", (e) => e.preventDefault());

    let targetRx = 0;
    let targetRy = 0;
    let curRx = 0;
    let curRy = 0;
    let pointerDown = false;
    let dragged = false;
    let downX = 0;
    let downY = 0;

    let animRaf = null;
    const stopAnim = () => {
      if (animRaf) {
        cancelAnimationFrame(animRaf);
        animRaf = null;
      }
    };
    const animTick = () => {
      animRaf = null;
      if (!tiltWrap.isConnected) return;
      const dx = targetRx - curRx;
      const dy = targetRy - curRy;
      if (Math.abs(dx) > 0.02 || Math.abs(dy) > 0.02) {
        curRx += dx * 0.14;
        curRy += dy * 0.14;
        tiltWrap.style.transform = `rotateX(${curRx.toFixed(2)}deg) rotateY(${curRy.toFixed(2)}deg)`;
        animRaf = requestAnimationFrame(animTick);
      } else {
        curRx = targetRx;
        curRy = targetRy;
        tiltWrap.style.transform = `rotateX(${curRx.toFixed(2)}deg) rotateY(${curRy.toFixed(2)}deg)`;
      }
    };
    const ensureAnim = () => {
      if (reducedMotion() || animRaf || !tiltWrap.isConnected) return;
      if (Math.abs(targetRx - curRx) <= 0.02 && Math.abs(targetRy - curRy) <= 0.02) return;
      animRaf = requestAnimationFrame(animTick);
    };
    activeCleanups.push(stopAnim);

    const setTiltTarget = (clientX, clientY) => {
      if (reducedMotion()) return;
      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const py = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      targetRy = (px - 0.5) * 24;
      targetRx = (0.5 - py) * 20;
      ensureAnim();
    };

    const resetTiltTarget = () => {
      pointerDown = false;
      targetRx = 0;
      targetRy = 0;
      ensureAnim();
    };

    stage.addEventListener("pointerdown", (e) => {
      pointerDown = true;
      dragged = false;
      downX = e.clientX;
      downY = e.clientY;
      if (stage.setPointerCapture) {
        try { stage.setPointerCapture(e.pointerId); } catch (_) {}
      }
      setTiltTarget(e.clientX, e.clientY);
    });

    stage.addEventListener("pointermove", (e) => {
      if (!pointerDown && e.pointerType === "touch") return;
      if (pointerDown && Math.hypot(e.clientX - downX, e.clientY - downY) > 9) {
        dragged = true;
      }
      setTiltTarget(e.clientX, e.clientY);
    });

    stage.addEventListener("pointerup", () => {
      const shouldFlip = pointerDown && !dragged;
      resetTiltTarget();
      if (shouldFlip) {
        flipCard.classList.toggle("is-flipped");
        sfx("tap");
        haptic("light");
      }
    });

    stage.addEventListener("pointercancel", resetTiltTarget);
    stage.addEventListener("pointerleave", resetTiltTarget);
  }

  // --- Check-in Sheet & About ---
  function openCheckinModal() {
    openModal("СОСТОЯНИЕ СЕГОДНЯ", "Сон и экран для графика PVT", false);
    function draw() {
      const c = state.checkin;
      const pane = setModalScene(`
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
        <button class="btn-primary" id="saveCheckinBtn">Сохранить</button>
      `, false);
      pane.querySelectorAll("[data-sleep]").forEach((b) => {
        b.onclick = () => { state.checkin.sleepBucket = b.getAttribute("data-sleep"); sfx("tap"); haptic("light"); draw(); };
      });
      pane.querySelectorAll("[data-screen]").forEach((b) => {
        b.onclick = () => { state.checkin.screenBucket = b.getAttribute("data-screen"); sfx("tap"); haptic("light"); draw(); };
      });
      pane.querySelector("#saveCheckinBtn").onclick = () => {
        saveState();
        sfx("win");
        haptic("success");
        showToast("Отметка обновлена");
        closeModal();
      };
    }
    draw();
  }

  function openSettingsModal() {
    openModal("ПРОФИЛЬ", "Настройки и о приложении", false);
    const modalSndBtn = document.getElementById("btnModalSound");
    if (modalSndBtn) modalSndBtn.classList.add("hidden");
    const pane = setModalScene(`
      <button class="btn-secondary" id="btnSettingsSound" type="button">
        Звуковые эффекты: ${state.soundEnabled ? "Включены 🔊" : "Выключены 🔇"}
      </button>
      <div class="card">
        <div class="section-title" style="margin-bottom:6px;">Честный дисклеймер</div>
        <p style="font-size:13.5px;color:var(--text-2);line-height:1.5;margin:0;">
          Cortex — образовательный тренажёр внимания, бытового расчёта и ясности речи. Приложение не является медицинским прибором или клиническим тестом IQ.
        </p>
        <div id="settingsVersionTap" style="margin-top:10px;padding:4px 0;font-family:var(--mono);font-size:11px;color:var(--text-3);user-select:none;-webkit-user-select:none;">Версия: 8.1</div>
      </div>
      <button class="btn-secondary" id="btnResetAll" type="button" style="color:var(--err);border-color:rgba(229,83,83,0.4);">
        Сбросить весь прогресс
      </button>
    `, false);
    // TEMP owner-only QA trigger (remove before public release)
    const _tgUid = tg && tg.initDataUnsafe && tg.initDataUnsafe.user ? Number(tg.initDataUnsafe.user.id) : 0;
    if (_tgUid === 6130232454) {
      const verEl = pane.querySelector("#settingsVersionTap");
      if (verEl) {
        let verTaps = 0;
        let verTapTimer = null;
        verEl.onclick = () => {
          verTaps += 1;
          clearTimeout(verTapTimer);
          if (verTaps >= 5) {
            verTaps = 0;
            state.sparks = 100000;
            saveState();
            renderTopbar();
            sfx("win");
            haptic("success");
            showToast("Тест: баланс 100 000 ✦");
            return;
          }
          verTapTimer = setTimeout(() => { verTaps = 0; }, 2500);
        };
      }
    }
    const sndBtn = pane.querySelector("#btnSettingsSound");
    sndBtn.onclick = () => {
      state.soundEnabled = !state.soundEnabled;
      saveState();
      haptic("light");
      if (state.soundEnabled) sfx("ok", 1);
      sndBtn.textContent = `Звуковые эффекты: ${state.soundEnabled ? "Включены 🔊" : "Выключены 🔇"}`;
      renderTopbar();
      showToast(state.soundEnabled ? "Звук включён" : "Звук выключен");
    };
    const resetBtn = pane.querySelector("#btnResetAll");
    let resetArmed = false;
    resetBtn.onclick = () => {
      if (!resetArmed) {
        resetArmed = true;
        resetBtn.textContent = "Точно сбросить? Нажми ещё раз";
        sfx("tap");
        haptic("light");
        regTimeout(() => {
          resetArmed = false;
          if (resetBtn.isConnected) resetBtn.textContent = "Сбросить весь прогресс";
        }, 4000);
        return;
      }
      localDirtyAfterBoot = true;
      if (questCountdownInterval) {
        clearInterval(questCountdownInterval);
        questCountdownInterval = null;
      }
      if (bgMarketInterval) {
        clearInterval(bgMarketInterval);
        bgMarketInterval = null;
      }
      state = JSON.parse(JSON.stringify(DEFAULT_STATE));
      seenIds = [];
      galleryExpanded = false;
      galleryHelpOpen = false;
      profileSubTab = "collection";
      marketSubTab = "showcase";
      highlightArtId = "";
      currentTab = "today";
      questsSubTab = "quests";
      shouldScrollActive = false;
      try {
        localStorage.removeItem(COVERS_KEY);
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(CAMP_KEY);
        localStorage.removeItem(LAB_KEY);
        localStorage.removeItem(SEEN_KEY);
      } catch (_) {}
      if (hasCloudStorage() && tg.CloudStorage.removeItem) {
        try {
          tg.CloudStorage.removeItem(STORAGE_KEY);
          tg.CloudStorage.removeItem(CAMP_KEY);
          tg.CloudStorage.removeItem(LAB_KEY);
          tg.CloudStorage.removeItem(SEEN_KEY);
        } catch (_) {}
      }
      sfx("err");
      haptic("heavy");
      showToast("Прогресс сброшен");
      closeModal();
    };
  }

  function openAboutModal() {
    openSettingsModal();
  }

  // --- Bootstrap ---
  document.addEventListener("DOMContentLoaded", () => {
    // Universal instant tactile press dwell (fixes WebView skipping :active on quick taps)
    const PRESS_SELECTOR = "button:not(:disabled), .track-card, .mini-tile, .art-tile:not(.locked)";
    let activePressEl = null;
    let pressStartAt = 0;
    let pressReleaseTimer = null;
    const clearPressed = (immediate) => {
      if (!activePressEl) return;
      const el = activePressEl;
      const elapsed = performance.now() - pressStartAt;
      const remain = immediate ? 0 : Math.max(0, 95 - elapsed);
      clearTimeout(pressReleaseTimer);
      if (remain > 0) {
        pressReleaseTimer = setTimeout(() => {
          el.classList.remove("is-pressed");
          if (activePressEl === el) activePressEl = null;
        }, remain);
      } else {
        el.classList.remove("is-pressed");
        activePressEl = null;
      }
    };
    document.addEventListener("pointerdown", (e) => {
      const target = e.target && e.target.closest ? e.target.closest(PRESS_SELECTOR) : null;
      if (!target || target.disabled) return;
      clearPressed(true);
      activePressEl = target;
      pressStartAt = performance.now();
      target.classList.add("is-pressed");
    }, { passive: true });
    document.addEventListener("pointerup", () => clearPressed(false), { passive: true });
    document.addEventListener("pointercancel", () => clearPressed(true), { passive: true });
    window.addEventListener("blur", () => clearPressed(true));

    if (tg) {
      try {
        tg.ready();
        tg.expand();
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
        shouldScrollActive = false;
        render();
      });
    });

    document.getElementById("modalClose").addEventListener("click", () => { sfx("tap"); haptic("light"); closeModal(); });

    const modalSoundBtn = document.getElementById("btnModalSound");
    if (modalSoundBtn) {
      modalSoundBtn.addEventListener("click", () => {
        state.soundEnabled = !state.soundEnabled;
        saveState();
        renderTopbar();
        if (state.soundEnabled) sfx("ok", 1);
      });
    }

    const pillSparks = document.getElementById("pillSparks");
    if (pillSparks) {
      pillSparks.addEventListener("click", () => {
        sfx("tap");
        currentTab = "progress";
        render();
        showToast("Искры ✦ можно тратить на заморозку серии ❄");
      });
    }

    const pillStreak = document.getElementById("pillStreak");
    if (pillStreak) {
      pillStreak.addEventListener("click", () => {
        sfx("tap");
        ensureDailyQuest();
        const done = state.dailyQuests.sessionsToday >= DAILY_LESSON_GOAL;
        showToast(`Серия: ${state.streak} дн. · Сегодня: ${done ? "цель закрыта ✓" : "остался 1 урок целиком"}`);
      });
    }

    window.addEventListener("resize", () => {
      if (currentTab === "today" && state.onboarded) drawChapterPaths();
    });

    const splash = document.getElementById("appSplash");
    if (splash) {
      const holdMs = reducedMotion() ? 0 : 750;
      setTimeout(() => {
        splash.classList.add("done");
        setTimeout(() => splash.remove(), 360);
      }, holdMs);
    }

    const isBootCloud = hasCloudStorage();
    const streakSyncRes = syncStreakOnLoad(isBootCloud);
    syncMarketLots(isBootCloud);
    if (bgMarketInterval) clearInterval(bgMarketInterval);
    bgMarketInterval = setInterval(() => {
      if (document.hidden || (currentTab === "profile" && profileSubTab === "market")) return;
      if (syncMarketLots()) {
        renderTopbar();
        if (currentTab === "profile" && profileSubTab === "market") render();
      }
    }, 30000);
    render();
    if (streakSyncRes === "froze") {
      showToast("Заморозка спасла серию дней!");
    }

    const startParam = tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param
      ? String(tg.initDataUnsafe.start_param)
      : "";
    const duelSeed = new URLSearchParams(window.location.search).get("duel")
      || (startParam.startsWith("duel_") ? startParam.slice(5) : "");
    if (duelSeed) {
      regTimeout(() => launchDuel(duelSeed), 250);
    }
  });
})();
