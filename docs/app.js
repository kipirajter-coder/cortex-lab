(function () {
  "use strict";

  const DATA = window.CORTEX_DATA;
  const GEN = window.CORTEX_GEN;
  const {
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
  } = window.Cortex.storage;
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


  function hasCloudStorage() {
    return !!(tg && tg.CloudStorage && tg.isVersionAtLeast && tg.isVersionAtLeast("6.9"));
  }

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }


  let localDirtyAfterBoot = false;
  let state = loadLocalState();
  let seenIds = loadSeenIds();
  let currentTab = "today";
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
        if (qty >= 1) out[id] = 1;
      });
    } else if (Array.isArray(rawInv)) {
      rawInv.forEach((entry) => {
        if (Array.isArray(entry)) {
          if (entry.length < 2) return;
          const id = `art-${Number(entry[0]) || 0}`;
          if (validIds.size && !validIds.has(id)) return;
          if (Math.floor(Number(entry[1]) || 0) >= 1) out[id] = 1;
        } else {
          const id = `art-${Number(entry) || 0}`;
          if (validIds.size && !validIds.has(id)) return;
          if (Number(entry) > 0) out[id] = 1;
        }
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

  function rollNextLockedArt(rngFn) {
    const gallery = (DATA && DATA.artGallery) || [];
    const locked = gallery.filter((a) => !hasArt(a.id));
    if (!locked.length) return null;
    const rng = rngFn || Math.random;
    return locked[Math.floor(rng() * locked.length)] || locked[0];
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
    const validIds = new Set(((DATA && DATA.artGallery) || []).map((a) => a.id));
    const packedArts = Array.from(new Set(
      Object.keys(invObj)
        .filter((id) => (!validIds.size || validIds.has(id)) && Math.floor(Number(invObj[id]) || 0) >= 1)
        .map((id) => artIdNum(id))
        .filter((num) => num > 0)
    )).sort((a, b) => a - b);
    return JSON.stringify({
      v: 3,
      a: packedArts,
      campaign: st.campaign || { completed: [], perfect: [], claimedChests: [] },
      al: Math.max(1, Math.floor(Number(st && st.arenaLevel) || 1)),
      as: Math.max(0, Math.min(3, Math.floor(Number(st && st.arenaStep) || 0))),
      dw: Math.max(0, Math.floor(Number(st && st.duelWins) || 0)),
      ld: String((st && st.lastDuelToken) || "").slice(0, 32)
    });
  }

  function unpackCampPayload(rawCamp) {
    if (!rawCamp || typeof rawCamp !== "object") return null;
    const out = {};
    if (Array.isArray(rawCamp.a)) {
      out.artInv = normalizeArtInv(rawCamp.a, null);
    } else if (Array.isArray(rawCamp.i)) {
      out.artInv = normalizeArtInv(rawCamp.i, null);
    } else if (rawCamp.artInv && typeof rawCamp.artInv === "object") {
      out.artInv = normalizeArtInv(rawCamp.artInv, null);
    } else if (Array.isArray(rawCamp.unlockedArt)) {
      out.unlockedArt = rawCamp.unlockedArt;
    }
    if (rawCamp.campaign) out.campaign = rawCamp.campaign;
    if (rawCamp.al !== undefined) out.arenaLevel = Math.max(1, Math.floor(Number(rawCamp.al) || 1));
    if (rawCamp.as !== undefined) out.arenaStep = Math.max(0, Math.min(3, Math.floor(Number(rawCamp.as) || 0)));
    if (rawCamp.dw !== undefined) out.duelWins = Math.max(0, Math.floor(Number(rawCamp.dw) || 0));
    if (rawCamp.ld !== undefined) out.lastDuelToken = String(rawCamp.ld || "").slice(0, 32);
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
  let questCountdownInterval = null;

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


  // --- Audio & Haptics (extracted to docs/audio.js) ---
  const audioApi = window.Cortex.audio.create({
    isSoundEnabled: () => !!(state && state.soundEnabled),
    getTg: () => tg
  });
  const getAudioCtx = audioApi.getAudioCtx;
  const playTone = audioApi.playTone;
  const sfx = audioApi.sfx;
  const speakLetter = audioApi.speakLetter;
  const haptic = audioApi.haptic;

  // --- Persistence & CloudStorage ---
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
      arenaLevel: Math.max(1, Math.floor(Number(p.arenaLevel) || 1)),
      arenaStep: Math.max(0, Math.min(3, Math.floor(Number(p.arenaStep) || 0))),
      duelWins: Math.max(0, Math.floor(Number(p.duelWins) || 0)),
      lastDuelToken: typeof p.lastDuelToken === "string" ? p.lastDuelToken.slice(0, 32) : "",
      avatarFrame: "frame-1",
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
              if (campData.arenaLevel !== undefined) parsed.arenaLevel = campData.arenaLevel;
              if (campData.arenaStep !== undefined) parsed.arenaStep = campData.arenaStep;
              if (campData.duelWins !== undefined) parsed.duelWins = campData.duelWins;
              if (campData.lastDuelToken !== undefined) parsed.lastDuelToken = campData.lastDuelToken;
            }
            if (rawCamp && rawCamp.v !== 3) needMigrate = true;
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
          (state.arenaLevel || 1) > 1 ||
          (state.arenaStep || 0) > 0 ||
          (state.duelWins || 0) > 0 ||
          !!state.lastDuelToken ||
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
                  if (campData.arenaLevel !== undefined) rawMain.arenaLevel = campData.arenaLevel;
                  if (campData.arenaStep !== undefined) rawMain.arenaStep = campData.arenaStep;
                  if (campData.duelWins !== undefined) rawMain.duelWins = campData.duelWins;
                  if (campData.lastDuelToken !== undefined) rawMain.lastDuelToken = campData.lastDuelToken;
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
                (cloud.arenaLevel || 1) > (state.arenaLevel || 1) ||
                (cloud.duelWins || 0) > (state.duelWins || 0) ||
                (cloud.programs && cloud.programs.length > (state.programs ? state.programs.length : 0)) ||
                (!state.onboarded && cloud.onboarded);
              const shouldAdopt = (cloudTs > 0 && localTs > 0) ? (cloudTs > localTs) : cloudBetter;
              if (shouldAdopt) {
                state = cloud;
                const streakChanged = syncStreakOnLoad(false);
                if (!streakChanged) saveState(true, true);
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
      return shuffleArray(fresh).slice(0, count);
    }
    const poolIds = new Set(pool.map((x) => x.id));
    seenIds = seenIds.filter((id) => !poolIds.has(id));
    saveSeenIds();
    return shuffleArray(pool).slice(0, count);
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

    const contractCompleted = null;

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
    const gain = ok ? 10 + bonus : 0;
    state.xp[key] = (state.xp[key] || 0) + gain;
    saveState();
    const newLvl = getLevelInfo(state.xp[key]).level;
    const axisObj = RADAR_AXES.find((a) => a.key === key);
    return { gain, levelUp: newLvl > prevLvl ? newLvl : 0, axisLabel: axisObj ? axisObj.label : "" };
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
        <div style="font-family:var(--mono);font-size:10px;color:var(--text-2);margin-bottom:4px;">${escapeHtml(chart.title)} · старт оси: ${min}</div>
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
      { id: `ch${chNum}`, chNum, off: "off-c", icon: "chest", label: `Сундук Главы ${chNum}`, sub: getOwnedArtCount() < ((DATA.artGallery || []).length) ? "Картина + 25–35 ✦" : "+40 ✦ + 25–35 ✦", kind: "chest" }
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
        ...byId(DATA.trimTextTasks, ["tt-2", "tt-3", "tt-4", "tt-6"]).map((item, i) => ({ kind: "trim-text", track: "speech", label: `${i + 1}/5 · УБРАТЬ ВОДУ`, item })),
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
        { kind: "slider-guess", track: "calc", label: "2/4 · ПАДЕНИЕ И РОСТ", item: one(DATA.sliderGuessTasks, "sg-3", 2) },
        { kind: "quiz", track: "calc", label: "3/4 · СЕРИЯ МОНЕТЫ", item: one(DATA.calcScenarios, "calc-8", 7) },
        { kind: "truth-trap", track: "calc", label: "4/4 · СОВПАДЕНИЕ ДАТ", item: one(DATA.truthTrapTasks, "tf-24", 23) }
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
        { kind: "quiz", track: "fact", label: "2/5 · РАЗБОР НОВОСТИ", item: one(DATA.factScenarios, "fact-27", 0) },
        { kind: "quiz", track: "speech", label: "3/5 · РАБОЧИЙ ОТВЕТ", item: one(DATA.speechScenarios, "sp-25", 0) },
        { kind: "matrix", track: "focus", label: "4/5 · МАТРИЦА ПРОФИ", item: GEN.generateMatrixSet(1, "c84-m-" + lessonId, 4)[0] },
        { kind: "truth-trap", track: "calc", label: "5/5 · ФИНАЛЬНЫЙ ТЕЗИС", item: one(DATA.truthTrapTasks, "tf-24", 0) }
      ];
    }
    const tier = String(lessonId || "").startsWith("arena-")
      ? Math.min(4, 2 + Math.floor((state.arenaLevel || 1) / 2))
      : Math.min(4, Math.ceil(chNum / 2));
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

    if (currentTab === "quests") currentTab = "today";
    if (currentTab === "today") main.innerHTML = renderCampaignTab();
    else if (currentTab === "tracks") main.innerHTML = renderPolygonTab();
    else if (currentTab === "profile") main.innerHTML = renderProfileTab();
    else main.innerHTML = renderProgressTab();

    if (switchedTab) {
      main.scrollTop = 0;
      window.scrollTo(0, 0);
      requestAnimationFrame(() => {
        if (!shouldScrollActive) main.scrollTop = 0;
      });
    }

    bindArtImageLoaders(document.getElementById("mainContent"));

    if (questCountdownInterval) {
      clearInterval(questCountdownInterval);
      questCountdownInterval = null;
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
          <p class="hero-lead">3 коротких шага без скучных анкет: скорость реакции, визуальная логика и один кейс на расчёт или логику.</p>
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

    const chaptersToShow = CHAPTER_META.filter((c) => modMeta.chapters.includes(c.num));
    const claimed = state.campaign.claimedChests;
    const isCh8Done = ["8-1", "8-2", "8-3", "8-4"].every((id) => (state.campaign.completed || []).includes(id)) || claimed.includes("ch8");
    const showArenaCard = viewMod === 4 && !isModLocked && isCh8Done;
    const qSum = getDailyQuestsSummary();
    const qStripCls = qSum.chestReady ? "is-ready" : (qSum.chestClaimed ? "is-done" : "");
    const arenaLvl = Math.max(1, Number(state.arenaLevel) || 1);
    const arenaStep = Math.max(0, Math.min(3, Number(state.arenaStep) || 0));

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

      <button type="button" class="daily-quests-strip ${qStripCls}" id="btnOpenDailyQuests" aria-label="Открыть квесты дня">
        <div class="dqs-left">
          <div class="dqs-title">Квесты дня <span class="dqs-count">${qSum.doneCount}/3</span></div>
          <div class="dqs-segs" aria-hidden="true">
            ${[0, 1, 2].map((i) => `<span class="dqs-seg ${i < qSum.doneCount ? "filled" : ""}"></span>`).join("")}
          </div>
        </div>
        <div class="dqs-right">
          <span class="dqs-chest" aria-hidden="true">${qSum.chestClaimed ? "✓" : "🎁"}</span>
        </div>
      </button>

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

      ${showArenaCard ? `
        <section class="arena-endgame-card" id="arenaCard">
          <div class="arena-endgame-head">
            <div>
              <div class="arena-endgame-kicker">ЭНДГЕЙМ · АРЕНА</div>
              <h2 class="arena-endgame-title">Арена · Ур. ${arenaLvl}</h2>
              <div class="arena-endgame-sub">Случайные 6 раундов с растущим темпом · Сундук за каждый уровень</div>
            </div>
          </div>
          <div class="arena-step-row">
            <div class="arena-step-segs" aria-hidden="true">
              ${[0, 1, 2].map((i) => `<span class="arena-step-seg ${i < arenaStep ? "done" : ""}"></span>`).join("")}
            </div>
            <span class="arena-step-lbl">${arenaStep}/3 до сундука</span>
          </div>
          ${arenaStep >= 3
            ? `<button type="button" class="btn-primary" id="btnArenaChest">Открыть Сундук Арены · Ур. ${arenaLvl}</button>`
            : `<button type="button" class="btn-primary" id="btnArenaPlay">Играть сет Арены (${arenaStep + 1}/3) →</button>`}
        </section>
      ` : ""}
    `;
  }

  function renderPolygonTab() {
    const recCorsiD = state.records.corsiDirect ? `${state.records.corsiDirect} пл.` : "—";
    const recCorsiR = state.records.corsiReverse ? `${state.records.corsiReverse} пл.` : "—";
    const recSchulte4 = state.records.schulte4Ms ? `${(state.records.schulte4Ms / 1000).toFixed(1)} с` : "—";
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
      { key: "speed", axisLabel: "Скорость", attr: "schulte", name: "Таблица Шульте / Горбова", payoff: "Скорость поиска чисел периферийным зрением (качает навык «Скорость» + внимание).", foot: `4×4: ${recSchulte4} · 5×5: ${recSchulte5} · ГОРБОВ: ${recGorbov}`, cta: "НА РЕКОРД →" }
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
          <span class="mini-tile-title">⚔️ Дуэль-призрак</span>
          <span class="mini-tile-sub">${state.duelWins ? `Побед: ${state.duelWins} (${state.duelWins % 3}/3)` : "5 раундов 1 на 1"}</span>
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

  function openDailyQuestsSheet() {
    ensureDailyQuest();
    const sum = getDailyQuestsSummary();
    openModal("КВЕСТЫ ДНЯ", `${sum.doneCount} / 3 выполнено`, false);
    const modalSndBtn = document.getElementById("btnModalSound");
    if (modalSndBtn) modalSndBtn.classList.add("hidden");
    const pane = setModalScene(`
      <div style="display:flex;justify-content:space-between;align-items:center;font-family:var(--mono);font-size:11px;color:var(--text-3);">
        <span>Сброс в 00:00</span>
        <strong id="dqSheetTimer">${formatMidnightCountdown()}</strong>
      </div>
      <div style="display:flex;flex-direction:column;gap:9px;">
        ${sum.items.map((q) => {
          const pct = Math.min(100, Math.round((q.cur / Math.max(1, q.target)) * 100));
          return `
            <div class="dq-sheet-item ${q.done ? "done" : ""}">
              <div class="dq-sheet-top">
                <span class="dq-sheet-title">${q.done ? "✓ " : ""}${escapeHtml(q.title)}</span>
                <span class="dq-sheet-val">${q.cur}/${q.target}</span>
              </div>
              <div class="dq-sheet-track"><div class="dq-sheet-fill" style="width:${pct}%;"></div></div>
            </div>
          `;
        }).join("")}
      </div>
      <div class="card" style="padding:12px 14px;">
        <div style="font-size:13px;color:var(--text-2);line-height:1.42;">
          ${sum.chestClaimed
            ? "Сундук дня уже открыт сегодня. Новые задания появятся после полуночи."
            : (getOwnedArtCount() < (DATA.artGallery || []).length
                ? "Награда за 3/3: новая картина в коллекцию + 15–25 ✦."
                : "Коллекция 42/42 собрана — награда за 3/3: 15–25 ✦ и бонус +40 ✦.")}
        </div>
      </div>
      ${sum.chestReady
        ? `<button type="button" class="btn-primary" id="btnSheetOpenDailyChest">Открыть Сундук дня</button>`
        : `<button type="button" class="btn-secondary" id="btnSheetCloseDq">Закрыть</button>`}
    `, false);
    const tIv = regInterval(() => {
      if (document.hidden) return;
      const el = pane.querySelector("#dqSheetTimer");
      if (!el || !el.isConnected) { cancelRegInterval(tIv); return; }
      el.textContent = formatMidnightCountdown();
    }, 30000);
    const openBtn = pane.querySelector("#btnSheetOpenDailyChest");
    if (openBtn) {
      openBtn.onclick = () => {
        sfx("tap");
        haptic("medium");
        launchChestModal("daily", null);
      };
    }
    const closeBtn = pane.querySelector("#btnSheetCloseDq");
    if (closeBtn) closeBtn.onclick = () => { sfx("tap"); closeModal(); };
  }

  function renderProfileTab() {
    const gallery = DATA.artGallery || [];
    const unlockedCount = getOwnedArtCount();
    const ov = getOverallLevelInfo();
    const user = getTelegramUserProfile();
    const bannerArt = state.equippedBanner && hasArt(state.equippedBanner)
      ? gallery.find((a) => a.id === state.equippedBanner)
      : null;
    const duelWins = Math.max(0, Number(state.duelWins) || 0);

    const unlockedList = gallery.filter((art) => hasArt(art.id));
    const lockedList = gallery.filter((art) => !hasArt(art.id));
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
          <p class="gallery-help-note">42 картины без дубликатов. Источники: 8 сундуков глав, Сундук дня (3/3 квеста), сундуки Арены и каждые 3 победы в Дуэлях. При 42/42 выдаётся +40 ✦.</p>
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
            <div class="profile-avatar-v2 profile-avatar-static">
              ${user.photoUrl
                ? `<img class="profile-avatar-img" src="${escapeHtml(user.photoUrl)}" alt="${escapeHtml(user.name)}" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='grid';" /><span class="profile-avatar-fallback" style="display:none;">${escapeHtml(user.initial)}</span>`
                : `<span class="profile-avatar-fallback">${escapeHtml(user.initial)}</span>`}
            </div>
            <div class="profile-id-info">
              <div class="profile-name-row">
                <span class="profile-name-v2">${escapeHtml(user.name)}</span>
                <span class="profile-lvl-pill">УР. ${ov.level}</span>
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
            <div class="pss-cell">
              <span class="pss-val" style="color:var(--gold);">${duelWins}</span>
              <span class="pss-lbl">Побед</span>
            </div>
          </div>
        </div>
      </section>

      ${collectionPaneHtml}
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
          Заморозка спасает серию при пропуске дня, а дополнительные слоты расширяют «Мои программы» в «Полигоне».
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

  // --- Delegated Events on #mainContent (bound once at bootstrap) ---
  let _mainDelegationBound = false;
  function initMainDelegation() {
    if (_mainDelegationBound) return;
    const main = document.getElementById("mainContent");
    if (!main) return;
    _mainDelegationBound = true;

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

    main.addEventListener("pointerdown", (e) => {
      const tile = e.target.closest("[data-art]");
      if (!tile) return;
      const id = tile.getAttribute("data-art");
      const art = (DATA.artGallery || []).find((a) => a.id === id);
      if (art) preloadArtImage(art.img);
    }, { passive: true });

    main.addEventListener("click", (e) => {
      const target = e.target;
      if (!target || !target.closest) return;

      const entryGoalBtn = target.closest("[data-entry-goal]");
      if (entryGoalBtn) {
        const gKey = entryGoalBtn.getAttribute("data-entry-goal");
        state.goal = gKey;
        state.goalDismissed = false;
        ensureStarterProgram(gKey);
        saveState();
        trackEvent("onboarding_goal", { goal: gKey });
        sfx("ok", 1);
        haptic("success");
        showToast("Программа собрана во вкладке «Полигон»!");
        render();
        return;
      }

      if (target.closest("#btnEntryGoalSkip")) {
        state.goalDismissed = true;
        saveState();
        sfx("tap");
        haptic("light");
        render();
        return;
      }
      if (target.closest("#btnStartFtue")) { sfx("tap"); haptic("medium"); launchFTUE(); return; }
      if (target.closest("#btnSkipFtue")) {
        state.onboarded = true;
        saveState();
        sfx("tap");
        haptic("light");
        render();
        return;
      }

      const modBtn = target.closest("[data-select-mod]");
      if (modBtn) {
        const m = parseInt(modBtn.getAttribute("data-select-mod"), 10);
        if (!m || m === state.activeModule) return;
        state.activeModule = m;
        shouldScrollActive = false;
        saveState();
        sfx("tap");
        haptic("light");
        render();
        return;
      }

      const jumpBtn = target.closest("#btnPlacementTest");
      if (jumpBtn) {
        const targetMod = parseInt(jumpBtn.getAttribute("data-jump-mod"), 10);
        sfx("tap");
        haptic("medium");
        launchPlacementTest(targetMod);
        return;
      }

      if (target.closest("#btnAddProgram, #btnEmptyAddProgram")) { addProgHandler(); return; }

      const runProgBtn = target.closest("[data-run-prog]");
      if (runProgBtn) { sfx("tap"); haptic("medium"); launchProgram(runProgBtn.getAttribute("data-run-prog")); return; }
      const editProgBtn = target.closest("[data-edit-prog]");
      if (editProgBtn) { sfx("tap"); haptic("light"); openProgramBuilder(editProgBtn.getAttribute("data-edit-prog")); return; }

      if (target.closest("#btnOpenDailyQuests")) {
        sfx("tap");
        haptic("light");
        openDailyQuestsSheet();
        return;
      }

      if (target.closest("#btnArenaChest")) {
        if ((state.arenaStep || 0) < 3) return;
        sfx("tap");
        haptic("medium");
        launchChestModal("arena", Math.max(1, Number(state.arenaLevel) || 1));
        return;
      }

      if (target.closest("#btnArenaPlay")) {
        const al = Math.max(1, Number(state.arenaLevel) || 1);
        const as = Math.max(0, Math.min(2, Number(state.arenaStep) || 0));
        sfx("tap");
        haptic("medium");
        const runArenaSet = () => {
          const rounds = buildLessonRounds(8 + al, `arena-${al}-${as}`);
          runMixedSession(`АРЕНА · УР. ${al}`, `Сет ${as + 1} из 3`, rounds, (stats) => {
            if (stats.accPct < 60) {
              return {
                passed: false,
                failTag: "НУЖНО ДОЖАТЬ",
                failSub: "Для зачёта сета Арены нужно минимум 60% верных ответов.",
                retryFn: runArenaSet
              };
            }
            state.arenaStep = Math.min(3, (Number(state.arenaStep) || 0) + 1);
            saveState();
            return { passed: true };
          });
        };
        runArenaSet();
        return;
      }

      const campBtn = target.closest("[data-camp-id]");
      if (campBtn) {
        if (campBtn.disabled) return;
        const id = campBtn.getAttribute("data-camp-id");
        const ch = parseInt(campBtn.getAttribute("data-camp-ch"), 10);
        const kind = campBtn.getAttribute("data-camp-kind");
        sfx("tap");
        haptic("medium");

        if (kind === "chest") launchChestModal("chapter", ch);
        else if (kind === "odd") launchOddOneOut(id);
        else if (kind === "antibait") launchAntiBait(id);
        else if (kind === "nback") launchNBack(id);
        else if (kind === "blitz") launchBlitz(id);
        else {
          const lessonTitle = campBtn.closest(".route-node-wrap").querySelector(".route-node-label").textContent;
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
        return;
      }

      const actionBtn = target.closest("[data-action]");
      if (actionBtn) {
        sfx("tap");
        haptic("medium");
        const act = actionBtn.getAttribute("data-action");
        if (act === "duel") openDuelHub();
        else if (act === "blitz") launchBlitz(null);
        return;
      }

      const trackEl = target.closest("[data-track]");
      if (trackEl) {
        sfx("tap");
        haptic("medium");
        const t = trackEl.getAttribute("data-track");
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
        return;
      }

      if (target.closest("#btnOpenCheckin")) { sfx("tap"); haptic("light"); openCheckinModal(); return; }
      if (target.closest("#btnBuyFreeze")) {
        if (state.sparks < 30 || state.freezes >= 2) return;
        state.sparks -= 30;
        state.freezes += 1;
        saveState();
        sfx("win");
        haptic("success");
        showToast("Куплена заморозка серии (❄)!");
        render();
        return;
      }
      if (target.closest("#btnBuyExtraSlot")) {
        if (state.sparks < 50 || (state.extraProgSlots || 0) >= 3) return;
        state.sparks -= 50;
        state.extraProgSlots = (state.extraProgSlots || 0) + 1;
        saveState();
        sfx("win");
        haptic("success");
        showToast(`Открыт слот программ (${getMaxPrograms()}/8)!`);
        render();
        return;
      }


      const artTile = target.closest("[data-art]");
      if (artTile) {
        const id = artTile.getAttribute("data-art");
        const art = (DATA.artGallery || []).find((a) => a.id === id);
        if (art) { sfx("tap"); haptic("light"); openArtModal(art); }
        return;
      }
      if (target.closest("#btnGalleryHelp")) {
        sfx("tap");
        haptic("light");
        galleryHelpOpen = !galleryHelpOpen;
        render();
        return;
      }

      const lockedTile = target.closest("[data-locked-art]");
      if (lockedTile) {
        const id = lockedTile.getAttribute("data-locked-art");
        const art = (DATA.artGallery || []).find((a) => a.id === id);
        if (art) { sfx("tap"); haptic("light"); openLockedArtUnlockModal(art); }
        return;
      }
      if (target.closest("#btnSelectBanner")) { sfx("tap"); haptic("light"); openBannerPickerModal(); return; }
      if (target.closest("#btnProfileSettings")) { sfx("tap"); haptic("light"); openSettingsModal(); return; }
      if (target.closest("#btnToggleGallery")) {
        sfx("tap");
        haptic("light");
        galleryExpanded = !galleryExpanded;
        render();
        return;
      }

      const filterBtn = target.closest("[data-filter]");
      if (filterBtn) {
        sfx("tap");
        haptic("light");
        scienceFilter = filterBtn.getAttribute("data-filter");
        render();
        return;
      }

      if (target.closest("#btnMistakeReview")) {
        if (!state.mistakeBank || !state.mistakeBank.length) return;
        sfx("tap");
        haptic("medium");
        launchMistakeReview();
        return;
      }
      const weakBtn = target.closest("#btnWeakAxisDrill");
      if (weakBtn) {
        sfx("tap");
        haptic("medium");
        launchWeakestAxisDrill(weakBtn.getAttribute("data-weak-axis"));
        return;
      }
      if (target.closest("#btnShareResult")) {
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
        return;
      }
      if (target.closest("#btnAboutApp")) { sfx("tap"); haptic("light"); openAboutModal(); return; }
      if (target.closest("#btnPvtMode")) {
        sfx("tap");
        haptic("light");
        pvtChartMode = pvtChartMode === "all" ? "scroll" : "all";
        render();
        const sw = document.getElementById("pvtScrollWrap");
        if (sw) sw.scrollLeft = sw.scrollWidth;
      }
    });
  }

  function pickRandom(arr, count) {
    return shuffleArray(arr).slice(0, count);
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

  let modalBackOverride = null;

  function showFeedbackSheet({ ok, xpGain, levelUp, axisLabel, lead, explain, visual, btnLabel, onNext }) {
    const sheet = document.getElementById("feedbackSheet");
    const bd = document.getElementById("modalBackdrop");
    if (bd) bd.classList.remove("hidden");
    if (!sheet) return;
    const tone = ok ? "ok" : "err";
    const lvlStr = levelUp ? ` · ${axisLabel ? `${axisLabel} ` : ""}Ур. ${levelUp}!` : "";
    const xpText = xpGain > 0 ? `+${xpGain} XP${lvlStr}` : "";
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
    modalBackOverride = null;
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
    const mb = document.getElementById("modalBody");
    mb.classList.remove("is-3d-body");
    mb.innerHTML = "";
    document.getElementById("modalOverlay").classList.remove("hidden");
    if (tg) {
      try {
        if (tg.BackButton) tg.BackButton.show();
        if (showProgress && tg.enableClosingConfirmation) tg.enableClosingConfirmation();
        else if (!showProgress && tg.disableClosingConfirmation) tg.disableClosingConfirmation();
      } catch (_) {}
    }
    return mb;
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

  function handleModalClose() {
    if (typeof modalBackOverride === "function") {
      const fn = modalBackOverride;
      modalBackOverride = null;
      fn();
      return;
    }
    closeModal();
  }

  function closeModal() {
    modalBackOverride = null;
    clearActiveTimers();
    clearFeedbackSheet();
    setComboBadge(0);
    setBlitzTimer(null);
    try { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); } catch (_) {}
    document.getElementById("modalOverlay").classList.add("hidden");
    const mb = document.getElementById("modalBody");
    mb.classList.remove("is-3d-body");
    mb.innerHTML = "";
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
        <div style="font-size:12.5px;color:var(--text-2);text-align:center;line-height:1.35;">Найди фигуру на место «?» по правилу строк и столбцов</div>
        <div class="matrix-grid">
          ${p.cells.map((c) => `<div class="matrix-cell ${c === null ? "missing" : ""}">${GEN.renderCellSvg(c)}</div>`).join("")}
        </div>
        <div class="options-grid-4">
          ${p.options.map((opt, oi) => `<button class="option-svg-btn" data-opt="${oi}" aria-label="Вариант ${String.fromCharCode(65 + oi)}">${GEN.renderCellSvg(opt)}</button>`).join("")}
        </div>
        <div id="ftueMatFb" style="min-height:20px;text-align:center;font-family:var(--mono);font-size:13px;font-weight:800;"></div>
      `, true);
      let locked = false;
      pane.querySelectorAll("[data-opt]").forEach((btn) => {
        btn.onclick = () => {
          if (locked) return;
          locked = true;
          const pickIdx = parseInt(btn.getAttribute("data-opt"), 10);
          matrixOk = pickIdx === p.correct;
          btn.classList.add(matrixOk ? "correct" : "wrong");
          if (!matrixOk) {
            const rightBtn = pane.querySelector(`[data-opt="${p.correct}"]`);
            if (rightBtn) rightBtn.classList.add("correct");
            triggerShake(btn);
          } else {
            triggerPop(btn);
          }
          const fb = pane.querySelector("#ftueMatFb");
          if (fb) {
            fb.style.color = matrixOk ? "var(--ok)" : "var(--err)";
            fb.textContent = matrixOk ? "✓ Верно" : "✕ Мимо";
          }
          sfx(matrixOk ? "ok" : "err", 1);
          haptic(matrixOk ? "light" : "medium");
          regTimeout(runTrapStep, 350);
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
        axisLabel: res.axisLabel,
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
        const passTagCustom = completeMeta && completeMeta.passTag ? completeMeta.passTag : "";
        const passTagText = passTagCustom || (accPct === 100 && !allClean ? "100% (была неточность)" : "УРОК ПРОЙДЕН");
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
        const lefts = shuffleArray(pm.pairs.map((p, i) => ({ idx: i, text: p[0] })));
        const rights = shuffleArray(pm.pairs.map((p, i) => ({ idx: i, text: p[1] })));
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
          const fmtSg = (v) => sg.unit === " ₽" ? `${Number(v).toLocaleString("ru-RU")} ₽` : `${v}${sg.unit}`;
          const slot = pane.querySelector("#sgCompareSlot");
          slot.innerHTML = `
            <div class="guess-compare">
              <div class="guess-row"><span>Твоя оценка:</span> <strong>${fmtSg(guess)}</strong></div>
              <div class="guess-row"><span>Точный ответ:</span> <strong style="color:var(--ok);">${fmtSg(sg.answer)}</strong></div>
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
        const cards = shuffleArray(oc.steps.map((text, origIdx) => ({ text, origIdx })));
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

  // --- Trainers & Shared Finale Helper (extracted to docs/trainers.js) ---
  const trainersApi = window.Cortex.trainers.create({
    DATA,
    GEN,
    getState: () => state,
    markScrollActive: () => { shouldScrollActive = true; },
    reducedMotion,
    registerCleanup: (fn) => { activeCleanups.push(fn); },
    trackRaf: (id) => { activeRafs.push(id); },
    untrackRaf: (id) => { const idx = activeRafs.indexOf(id); if (idx >= 0) activeRafs.splice(idx, 1); },
    regTimeout,
    cancelRegTimeout,
    regInterval,
    cancelRegInterval,
    clearActiveTimers,
    openModal,
    closeModal,
    setModalScene,
    setModalProgress,
    setBlitzTimer,
    setComboBadge,
    renderStreakFlameScene,
    renderNewlyDoneQuestsHtml,
    bindFinaleQuestButtons,
    renderFinaleAccuracy,
    renderFinaleSpeed,
    renderVisual,
    renderFactChart,
    runMixedSession,
    pickRandom,
    addMistakeToBank,
    awardBonusXp,
    awardStepXp,
    completeCampaignLesson,
    markDailyExerciseDone,
    saveState,
    getAudioCtx,
    playTone,
    sfx,
    speakLetter,
    haptic,
    launchConfetti,
    triggerPop,
    triggerShake,
    showToast
  });
  const launchBlitz = trainersApi.launchBlitz;
  const openFocusMenu = trainersApi.openFocusMenu;
  const launchOddOneOut = trainersApi.launchOddOneOut;
  const launchAntiBait = trainersApi.launchAntiBait;
  const launchPVT = trainersApi.launchPVT;
  const launchNBack = trainersApi.launchNBack;
  const launchCorsi = trainersApi.launchCorsi;
  const launchStroopSwitch = trainersApi.launchStroopSwitch;
  const launchSchulte = trainersApi.launchSchulte;
  const runDuelRound = trainersApi.runDuelRound;

  // --- Share Card (extracted to docs/share-card.js) ---
  const shareCardApi = window.Cortex.shareCard.create({
    tg,
    DATA,
    RADAR_AXES,
    getState: () => state,
    getOverallLevelInfo,
    getLevelInfo,
    getTelegramUserProfile,
    totalXp,
    openModal,
    setModalScene,
    sfx,
    haptic,
    showToast
  });
  const getShareUrl = shareCardApi.getShareUrl;
  const shareTextOrUrl = shareCardApi.shareTextOrUrl;
  const openShareCardModal = shareCardApi.openShareCardModal;

  // --- 6. Ghost Duel v2 (5 mirrored rounds, bit-packed startapp tokens) ---
  const DUEL_FORMAT_META = {
    matrix: { short: "Матрица", icon: "◫" },
    odd: { short: "Поиск сбоя", icon: "⊞" },
    stroop: { short: "Струп", icon: "◈" },
    schulte4: { short: "Шульте 4×4", icon: "▦" },
    gorbov: { short: "Горбов Ч↔К", icon: "◧" },
    corsi: { short: "Светлячок", icon: "✦" },
    gonogo: { short: "Анти-приманка", icon: "◎" },
    chart: { short: "График", icon: "▁▃" },
    slider: { short: "Оценка %", icon: "↔" }
  };

  const B64U = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

  function bytesToB64Url(bytes) {
    let out = "";
    let bits = 0;
    let val = 0;
    for (let i = 0; i < bytes.length; i++) {
      val = (val << 8) | (bytes[i] & 0xFF);
      bits += 8;
      while (bits >= 6) {
        bits -= 6;
        out += B64U[(val >> bits) & 63];
      }
    }
    if (bits > 0) out += B64U[(val << (6 - bits)) & 63];
    return out;
  }

  function b64UrlToBytesStrict(str) {
    let bits = 0;
    let val = 0;
    const out = [];
    for (let i = 0; i < str.length; i++) {
      const idx = B64U.indexOf(str[i]);
      if (idx < 0) return null;
      val = (val << 6) | idx;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out.push((val >> bits) & 0xFF);
      }
    }
    if (bits > 0 && (val & ((1 << bits) - 1)) !== 0) return null;
    return new Uint8Array(out);
  }

  function duelCksum(bytes, bitLen, outBits) {
    const poly = outBits === 7 ? 0x09 : 0x03;
    const top = 1 << (outBits - 1);
    const mask = (1 << outBits) - 1;
    let crc = 0;
    for (let i = 0; i < bitLen; i++) {
      const bit = (bytes[i >> 3] >> (7 - (i & 7))) & 1;
      const msb = (crc & top) ? 1 : 0;
      crc = ((crc << 1) | bit) & mask;
      if (msb) crc ^= poly;
    }
    for (let i = 0; i < outBits; i++) {
      const msb = (crc & top) ? 1 : 0;
      crc = (crc << 1) & mask;
      if (msb) crc ^= poly;
    }
    return (crc ^ (outBits === 7 ? 0x55 : 0x0A)) & mask;
  }

  function duelWriteBits(bytes, posObj, value, count) {
    for (let i = count - 1; i >= 0; i--) {
      const bit = (value >>> i) & 1;
      const p = posObj.p++;
      if (bit) bytes[p >> 3] |= (1 << (7 - (p & 7)));
    }
  }

  function duelReadBits(bytes, posObj, count) {
    let v = 0;
    for (let i = 0; i < count; i++) {
      const p = posObj.p++;
      v = (v * 2) + ((bytes[p >> 3] >> (7 - (p & 7))) & 1);
    }
    return v;
  }

  function encodeDuelInvite(seedU32) {
    const bytes = new Uint8Array(5);
    const pos = { p: 0 };
    duelWriteBits(bytes, pos, 2, 3);
    duelWriteBits(bytes, pos, 0, 1);
    duelWriteBits(bytes, pos, seedU32 >>> 0, 32);
    duelWriteBits(bytes, pos, duelCksum(bytes, 36, 4), 4);
    return bytesToB64Url(bytes);
  }

  function encodeDuelGhost(seedU32, level, bannerNum, rounds) {
    const bytes = new Uint8Array(14);
    const pos = { p: 0 };
    duelWriteBits(bytes, pos, 2, 3);
    duelWriteBits(bytes, pos, 1, 1);
    duelWriteBits(bytes, pos, seedU32 >>> 0, 32);
    duelWriteBits(bytes, pos, Math.max(0, Math.min(255, Math.floor(level || 1))), 8);
    duelWriteBits(bytes, pos, Math.max(0, Math.min(63, Math.floor(bannerNum || 0))), 6);
    for (let i = 0; i < 5; i++) {
      const r = rounds[i] || { ok: false, ds: 0 };
      duelWriteBits(bytes, pos, r.ok ? 1 : 0, 1);
      duelWriteBits(bytes, pos, Math.max(0, Math.min(1023, Math.floor(r.ds || 0))), 10);
    }
    duelWriteBits(bytes, pos, duelCksum(bytes, 105, 7), 7);
    return bytesToB64Url(bytes);
  }

  function decodeDuelToken(rawInput) {
    const raw = String(rawInput || "").trim().replace(/^duel_/i, "");
    if (!raw) return null;
    if (raw.length === 7 && /^[A-Za-z0-9_-]{7}$/.test(raw)) {
      const bytes = b64UrlToBytesStrict(raw);
      if (bytes && bytes.length === 5) {
        const pos = { p: 0 };
        const ver = duelReadBits(bytes, pos, 3);
        const hasScore = duelReadBits(bytes, pos, 1);
        const seedU32 = duelReadBits(bytes, pos, 32) >>> 0;
        const ck = duelReadBits(bytes, pos, 4);
        if (ver === 2 && hasScore === 0 && ck === duelCksum(bytes, 36, 4)) {
          return { v: 2, hasScore: false, seedU32, seedHex: seedU32.toString(16).padStart(8, "0"), raw };
        }
      }
    }
    if (raw.length === 19 && /^[A-Za-z0-9_-]{19}$/.test(raw)) {
      const bytes = b64UrlToBytesStrict(raw);
      if (bytes && bytes.length === 14) {
        const pos = { p: 0 };
        const ver = duelReadBits(bytes, pos, 3);
        const hasScore = duelReadBits(bytes, pos, 1);
        const seedU32 = duelReadBits(bytes, pos, 32) >>> 0;
        const level = duelReadBits(bytes, pos, 8);
        const bannerNum = duelReadBits(bytes, pos, 6);
        const rounds = [];
        for (let i = 0; i < 5; i++) {
          const ok = duelReadBits(bytes, pos, 1) === 1;
          const ds = duelReadBits(bytes, pos, 10);
          rounds.push({ ok, ds });
        }
        const ck = duelReadBits(bytes, pos, 7);
        if (ver === 2 && hasScore === 1 && ck === duelCksum(bytes, 105, 7)) {
          const score = rounds.reduce((s, r) => s + (r.ok ? 1 : 0), 0);
          const totalDs = rounds.reduce((s, r) => s + r.ds, 0);
          return { v: 2, hasScore: true, seedU32, seedHex: seedU32.toString(16).padStart(8, "0"), level, bannerNum, rounds, score, totalDs, raw };
        }
      }
    }
    const leg = /^([a-z0-9]{4,12})(?:-([0-5])-([0-9]{1,4})(?:-([0-9]{1,3})-([0-9]{1,2}))?)?$/.exec(raw);
    if (leg) {
      const seedStr = leg[1];
      let h = 2166136261 >>> 0;
      for (let i = 0; i < seedStr.length; i++) {
        h ^= seedStr.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
      }
      const hasScore = leg[2] !== undefined;
      return {
        v: 1,
        hasScore,
        seedU32: h,
        seedHex: seedStr.slice(0, 8),
        level: leg[4] ? Number(leg[4]) : null,
        bannerNum: leg[5] ? Number(leg[5]) : 0,
        score: hasScore ? Number(leg[2]) : 0,
        totalDs: hasScore ? Number(leg[3]) * 10 : 0,
        rounds: null,
        raw
      };
    }
    return null;
  }

  function randomDuelSeedU32() {
    if (window.crypto && window.crypto.getRandomValues) {
      const a = new Uint32Array(1);
      window.crypto.getRandomValues(a);
      return a[0] >>> 0;
    }
    return (Math.floor(Math.random() * 0xFFFFFFFF)) >>> 0;
  }

  function hashTokenShort(str) {
    let h = 2166136261 >>> 0;
    const s = String(str || "");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
  }

  function duelBannerNum(artId) {
    const n = parseInt(String(artId || "").replace("art-", ""), 10);
    const exists = (DATA.artGallery || []).some((a) => a.id === `art-${n}`);
    return Number.isFinite(n) && n >= 1 && n <= 63 && exists ? n : 0;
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

  function extractDuelToken(raw) {
    let val = String(raw || "").trim();
    if (!val) return "";
    const saMatch = /startapp=duel_([A-Za-z0-9_-]{4,64})/i.exec(val);
    if (saMatch) val = saMatch[1];
    else {
      const sMatch = /[?&]start=duel_([A-Za-z0-9_-]{4,64})/i.exec(val);
      if (sMatch) val = sMatch[1];
      else {
        const qMatch = /[?&]duel=([A-Za-z0-9_-]{4,64})/i.exec(val);
        if (qMatch) val = qMatch[1];
      }
    }
    val = val.replace(/^duel_/i, "");
    if (/^[A-Za-z0-9_-]{4,64}$/.test(val) && !/^([A-Za-z0-9_-])\1+$/.test(val)) {
      return val;
    }
    return "";
  }

  function shareDuelInvite(url, text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(`${text}\n${url}`).catch(() => {});
      }
    } catch (_) {}
    if (tg && tg.openTelegramLink) {
      try {
        tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`);
        return;
      } catch (_) {}
    }
    shareTextOrUrl(text, url);
  }

  function openDuelHub() {
    const myLvl = getOverallLevelInfo().level;
    const myUser = getTelegramUserProfile();
    const apiBase = getApiBase();
    const dw = Math.max(0, Number(state.duelWins) || 0);
    openModal("ДУЭЛЬ-ПРИЗРАК", "5 раундов 1 на 1", false);
    const pane = setModalScene(`
      <div class="card">
        <div class="prompt-context" style="margin-bottom:6px;">ТВОЯ КАРТОЧКА · УР. ${myLvl} · ПОБЕД: ${dw} (${dw % 3}/3 до картины)</div>
        ${renderBannerArtMini(state.equippedBanner)}
        <div style="font-size:13px;color:var(--text-2);margin-top:8px;line-height:1.4;">
          5 случайных раундов на реакцию, память и логику. Один код — одинаковый набор для обоих.
        </div>
        <div class="duel-code-form">
          <input class="duel-code-input" id="duelCodeInput" type="text" placeholder="Код или ссылка от друга" autocomplete="off" spellcheck="false" />
          <button class="duel-code-btn" id="btnDuelAcceptCode" type="button">Принять</button>
        </div>
      </div>
      <div id="duelHubStatus"></div>
      <button class="btn-primary" id="btnDuelNewFriend" type="button">Создать дуэль (5 раундов)</button>
      ${apiBase
        ? `<button class="btn-secondary" id="btnDuelFindMatch" type="button">Найти соперника (Ур. ${myLvl} ± 2)</button>`
        : `<button class="duel-muted-link" id="btnDuelFindMatch" type="button">⏳ Скоро: автоподбор соперника</button>`}
    `, false);

    const statusBox = pane.querySelector("#duelHubStatus");
    const codeInput = pane.querySelector("#duelCodeInput");
    const acceptCodeBtn = pane.querySelector("#btnDuelAcceptCode");

    const submitManualCode = () => {
      const rawVal = (codeInput.value || "").trim();
      const token = extractDuelToken(rawVal);
      const parsed = token ? decodeDuelToken(token) : null;
      if (!token || !parsed) {
        sfx("err");
        haptic("error");
        statusBox.innerHTML = `
          <div class="card" style="border-color:var(--err);padding:10px 12px;">
            <div style="font-size:12.5px;color:var(--err);line-height:1.4;">
              ${!rawVal
                ? "Вставь код или ссылку на дуэль от друга."
                : "Код повреждён или неверного формата. Попроси друга прислать ссылку заново."}
            </div>
          </div>
        `;
        showToast(!rawVal ? "Вставь код дуэли" : "Код повреждён");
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
        showToast("Автоподбор откроется после подключения сервера");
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
        statusBox.innerHTML = `<div class="card" style="padding:11px 13px;"><div style="font-size:12.5px;color:var(--text-2);">Пока нет дуэлей уровня ${myLvl} ± 2.</div></div>`;
      } catch (_) {
        statusBox.innerHTML = `<div class="card" style="border-color:var(--err);padding:11px 13px;"><div style="font-size:12.5px;color:var(--err);">Сервер подбора недоступен — играй по ссылке.</div></div>`;
      }
      findBtn.disabled = false;
      findBtn.textContent = `Найти соперника (Ур. ${myLvl} ± 2)`;
    };
  }

  function launchDuel(incomingToken, serverOpponent) {
    const myLvl = getOverallLevelInfo().level;
    const rawClean = extractDuelToken(incomingToken || "");
    const decoded = rawClean ? decodeDuelToken(rawClean) : null;
    if (incomingToken && !decoded) {
      openDuelHub();
      showToast("Код дуэли повреждён");
      return;
    }

    const seedU32 = decoded ? decoded.seedU32 : randomDuelSeedU32();
    const seedHex = decoded ? decoded.seedHex : seedU32.toString(16).padStart(8, "0");
    const shortCode = seedHex.slice(0, 6).toUpperCase();
    const inviteToken = encodeDuelInvite(seedU32);
    const formats = GEN.pickDuelFormats(seedHex);

    let opp = null;
    if (serverOpponent) {
      opp = {
        name: serverOpponent.first_name || "Соперник",
        level: Number(serverOpponent.level) || 1,
        bannerId: serverOpponent.banner_id || "",
        score: Number(serverOpponent.score) || 0,
        totalDs: Math.max(0, Math.round((Number(serverOpponent.sec) || 0) * 10)),
        rounds: null,
        tokenHash: hashTokenShort(serverOpponent.seed + "-" + serverOpponent.score + "-" + serverOpponent.sec)
      };
    } else if (decoded && decoded.hasScore) {
      const bn = decoded.bannerNum;
      opp = {
        name: "Соперник",
        level: decoded.level || 1,
        bannerId: bn >= 1 && (DATA.artGallery || []).some((a) => a.id === `art-${bn}`) ? `art-${bn}` : "",
        score: decoded.score,
        totalDs: decoded.totalDs,
        rounds: decoded.rounds,
        tokenHash: hashTokenShort(decoded.raw)
      };
    }

    const duelPoint = (myR, oppR) => {
      if (myR.ok && !oppR.ok) return [1, 0];
      if (!myR.ok && oppR.ok) return [0, 1];
      if (myR.ok && oppR.ok) return myR.ds < oppR.ds ? [1, 0] : (myR.ds > oppR.ds ? [0, 1] : [0, 0]);
      return [0, 0];
    };

    const myRounds = [];
    let myPts = 0;
    let oppPts = 0;

    function runStep(idx) {
      if (idx >= 5) { finishDuel(); return; }
      const fmt = formats[idx];
      const meta = DUEL_FORMAT_META[fmt] || { short: fmt, icon: "•" };
      setModalProgress(idx / 5, idx > 0);
      const mTitle = document.getElementById("modalTitle");
      if (mTitle) mTitle.textContent = `Раунд ${idx + 1}/5 · ${meta.short}`;

      const oppR = opp && opp.rounds ? opp.rounds[idx] : null;
      const ghostHtml = oppR
        ? `<div class="duel-ghost-bar"><span>Р. ${idx + 1}/5 · Соперник: ${oppR.ok ? "✓" : "✕"} ${(oppR.ds / 10).toFixed(1)} с</span><span class="dgb-score">Счёт ${myPts}–${oppPts}</span></div>`
        : "";

      const pane = setModalScene(`
        ${ghostHtml}
        <div id="duelRoundMount" style="display:flex;flex-direction:column;gap:12px;"></div>
      `, idx > 0);
      const mount = pane.querySelector("#duelRoundMount");

      runDuelRound(fmt, `${seedHex}-r${idx}`, mount, ({ ok, ms }) => {
        const ds = Math.max(1, Math.min(1023, Math.round(ms / 100)));
        const myR = { ok: !!ok, ds, type: fmt };
        myRounds.push(myR);
        setModalProgress((idx + 1) / 5, ok);

        if (oppR) {
          const [dpM, dpO] = duelPoint(myR, oppR);
          myPts += dpM;
          oppPts += dpO;
          const status = myPts > oppPts
            ? { cls: "win", txt: `Ведёшь ${myPts}–${oppPts}` }
            : (myPts < oppPts ? { cls: "lose", txt: `Отстаёшь ${myPts}–${oppPts}, жми!` } : { cls: "", txt: `Ровно ${myPts}–${oppPts}` });
          const betweenPane = setModalScene(`
            <div class="duel-between-card">
              <div class="duel-between-status ${status.cls}">${status.txt}</div>
              <div style="font-size:15px;font-weight:800;">
                Ты ${myR.ok ? `<span style="color:var(--ok);">✓</span>` : `<span style="color:var(--err);">✕</span>`} ${(myR.ds / 10).toFixed(1)} с
                <span style="color:var(--text-3);margin:0 6px;">vs</span>
                Соперник ${oppR.ok ? `<span style="color:var(--ok);">✓</span>` : `<span style="color:var(--err);">✕</span>`} ${(oppR.ds / 10).toFixed(1)} с
              </div>
              <button class="btn-secondary" id="btnDuelNextRound" type="button">${idx + 1 < 5 ? "Дальше →" : "К итогу →"}</button>
            </div>
          `, true);
          let advanced = false;
          const goNext = () => {
            if (advanced) return;
            advanced = true;
            runStep(idx + 1);
          };
          betweenPane.querySelector("#btnDuelNextRound").onclick = () => { sfx("tap"); goNext(); };
          regTimeout(goNext, 1100);
        } else {
          regTimeout(() => runStep(idx + 1), 220);
        }
      });
    }

    function finishDuel() {
      setModalProgress(1, false);
      const mTitle = document.getElementById("modalTitle");
      if (mTitle) mTitle.textContent = "Итог дуэли";

      const myScore = myRounds.reduce((s, r) => s + (r.ok ? 1 : 0), 0);
      const myTotalDs = myRounds.reduce((s, r) => s + r.ds, 0);
      const mySecNum = Math.round(myTotalDs / 10);
      const mySecStr = (myTotalDs / 10).toFixed(1);
      const oppSecStr = opp ? (opp.totalDs / 10).toFixed(1) : "";

      const bNum = duelBannerNum(state.equippedBanner);
      const ghostToken = encodeDuelGhost(seedU32, myLvl, bNum, myRounds);
      const ghostUrl = getShareUrl(ghostToken);

      const myWon = opp ? (myScore > opp.score || (myScore === opp.score && myTotalDs < opp.totalDs)) : null;
      const isTie = opp ? (myScore === opp.score && myTotalDs === opp.totalDs) : null;

      let grantedDuelChest = false;
      if (opp && myWon && opp.tokenHash && opp.tokenHash !== state.lastDuelToken) {
        state.duelWins = Math.max(0, Number(state.duelWins) || 0) + 1;
        state.lastDuelToken = opp.tokenHash;
        if (state.duelWins % 3 === 0) grantedDuelChest = true;
      }

      const xpGain = awardBonusXp("focus", Math.max(10, myScore * 8)) + awardBonusXp("speed", Math.max(5, myScore * 4));
      const passed = opp ? (myWon || isTie || myScore >= 3) : myScore >= 2;
      if (passed) state.sparks = (state.sparks || 0) + 5;
      const streakRes = passed
        ? markDailyExerciseDone({ xp: xpGain, correct: myScore, perfect: myScore === 5, isPolygon: true, isMetricTrainer: false })
        : { extended: false, prevStreak: state.streak, newStreak: state.streak, newlyDoneQuests: [], contractCompleted: null };
      saveState();

      trackEvent("duel_done", { seed: seedHex, score: myScore, level: myLvl });
      submitDuelToApi(ghostToken, myScore, Math.max(1, mySecNum));

      if (myWon || (!opp && myScore >= 3)) { sfx("win"); launchConfetti(); haptic("success"); }
      else { sfx(isTie ? "ok" : "err"); haptic(isTie ? "medium" : "error"); }

      const dw = Math.max(0, Number(state.duelWins) || 0);
      const tableRows = myRounds.map((mr, i) => {
        const meta = DUEL_FORMAT_META[formats[i]] || { short: formats[i] };
        const or = opp && opp.rounds ? opp.rounds[i] : null;
        return `
          <tr>
            <td>${i + 1}. ${meta.short}</td>
            <td class="${mr.ok ? "ok" : "err"}">${mr.ok ? "✓" : "✕"} ${(mr.ds / 10).toFixed(1)} с</td>
            ${opp && opp.rounds ? `<td class="${or.ok ? "ok" : "err"}">${or.ok ? "✓" : "✕"} ${(or.ds / 10).toFixed(1)} с</td>` : ""}
          </tr>
        `;
      }).join("");

      const badge = !opp
        ? `РЕЗУЛЬТАТ ВЫЗОВА · +${passed ? 5 : 0} ✦`
        : (myWon ? "ПОБЕДА В ДУЭЛИ" : (isTie ? "РОВНАЯ НИЧЬЯ" : "СОПЕРНИК ВПЕРЕДИ"));
      const shareLabel = opp ? "Отправить ответный счёт" : "Отправить вызов со счётом";
      const shareMsg = opp
        ? `Cortex · Ответный счёт в дуэли ${shortCode}: ${myScore}/5 за ${mySecStr} с (против ${opp.score}/5 за ${oppSecStr} с)`
        : `Cortex · Дуэль ${shortCode}: ${myScore}/5 за ${mySecStr} с. Попробуй побить мой счёт!`;
      const patternArr = myRounds.map((r) => r.ok);

      const pane = setModalScene(`
        ${passed ? renderStreakFlameScene(streakRes) : ""}
        ${passed ? renderNewlyDoneQuestsHtml(streakRes) : ""}
        <div class="hero-card" ${myWon ? 'style="border-color:var(--ok);"' : (!myWon && opp && !isTie ? 'style="border-color:var(--err);"' : "")}>
          <div class="hero-tag" ${myWon ? 'style="color:var(--ok);"' : (!myWon && opp && !isTie ? 'style="color:var(--err);"' : "")}>${badge}</div>
          <div class="big-num">${myScore} <span style="font-size:18px;color:var(--text-2);">/ 5 · ${mySecStr} с</span></div>
          ${opp ? `<p class="hero-lead" style="margin-top:4px;">${escapeHtml(opp.name)}: <strong>${opp.score}/5</strong> за <strong>${oppSecStr} с</strong> · Побед до картины: <strong>${grantedDuelChest ? "3/3" : `${dw % 3}/3`}</strong></p>` : ""}
        </div>
        <div class="card" style="padding:10px 12px;">
          <table class="duel-table">
            <thead>
              <tr><th>Раунд</th><th>Ты</th>${opp && opp.rounds ? `<th>Соперник</th>` : ""}</tr>
            </thead>
            <tbody>${tableRows}</tbody>
          </table>
        </div>
        ${grantedDuelChest ? `<button class="btn-primary ok-btn" id="btnDuelChest" type="button">Открыть картину за 3 победы</button>` : ""}
        <button class="${grantedDuelChest ? "btn-secondary" : "btn-primary"}" id="btnDuelShareGhost" type="button">${shareLabel}</button>
        <div class="duel-row-actions">
          <button class="btn-secondary" id="btnDuelPng" type="button">PNG-карточка</button>
          <button class="btn-secondary" id="btnDuelRematch" type="button">Новая дуэль</button>
        </div>
        <button class="btn-secondary" id="btnDuelClose" type="button">Закрыть</button>
      `, true);

      if (passed) bindFinaleQuestButtons(pane);
      const chestBtn = pane.querySelector("#btnDuelChest");
      if (chestBtn) {
        chestBtn.onclick = () => { sfx("tap"); launchChestModal("duel", dw); };
      }
      pane.querySelector("#btnDuelShareGhost").onclick = () => {
        sfx("tap");
        haptic("light");
        shareDuelInvite(ghostUrl, shareMsg);
        showToast("Ссылка со счётом скопирована");
      };
      pane.querySelector("#btnDuelPng").onclick = () => {
        sfx("tap");
        haptic("light");
        openShareCardModal({
          modalTitle: "Карточка дуэли",
          cardOpts: {
            mode: "duel",
            seed: ghostToken,
            displaySeed: shortCode,
            score: myScore,
            total: 5,
            sec: mySecStr,
            pattern: patternArr,
            opp: opp ? { name: opp.name, level: opp.level, bannerId: opp.bannerId, score: opp.score, sec: oppSecStr } : null,
            won: myWon,
            tie: isTie
          },
          shareText: shareMsg,
          shareUrl: ghostUrl
        });
      };
      pane.querySelector("#btnDuelRematch").onclick = () => {
        sfx("tap");
        haptic("medium");
        launchDuel(null);
      };
      pane.querySelector("#btnDuelClose").onclick = () => { sfx("tap"); closeModal(); };
    }

    // Pre-duel Lobby (Player A: invite link + format preview; Player B: VS card + target)
    openModal(opp ? "ВЫЗОВ НА ДУЭЛЬ" : "ДУЭЛЬ · 5 РАУНДОВ", opp ? `Код ${shortCode}` : `Лобби · ${shortCode}`, true);
    const chipsHtml = `
      <div class="duel-rounds-chips">
        ${formats.map((f, i) => {
          const m = DUEL_FORMAT_META[f] || { short: f, icon: "•" };
          return `<span class="duel-round-chip">${i + 1}. ${m.icon} ${m.short}</span>`;
        }).join("")}
      </div>
    `;

    if (opp) {
      const oppSecStr = (opp.totalDs / 10).toFixed(1);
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
          <div class="hero-tag" style="margin-bottom:4px;">ЦЕЛЬ ДУЭЛИ</div>
          <div style="font-size:15px;font-weight:800;">Цель: <strong>${opp.score}/5</strong> за <strong>${oppSecStr} с</strong></div>
          ${chipsHtml}
        </div>
        <button class="btn-primary" id="btnStartDuelRounds" type="button">Принять дуэль →</button>
      `, false);
      vsPane.querySelector("#btnStartDuelRounds").onclick = () => {
        sfx("tap");
        haptic("medium");
        runStep(0);
      };
    } else {
      const inviteUrl = getShareUrl(inviteToken);
      const inviteMsg = `Вызов в Cortex (${shortCode}): 5 случайных раундов на реакцию, память и логику!`;
      const lobbyPane = setModalScene(`
        <div class="card">
          <div class="prompt-context">КОД ДУЭЛИ · ${shortCode}</div>
          <div style="font-size:13.5px;color:var(--text-2);line-height:1.4;margin-top:4px;">
            Пригласи друга до старта или начни сразу — после финиша сможешь отправить ссылку со своим счётом.
          </div>
          ${chipsHtml}
        </div>
        <div class="duel-row-actions">
          <button class="btn-secondary" id="btnLobbyCopy" type="button">Копировать ссылку</button>
          <button class="btn-secondary" id="btnLobbyShare" type="button">Отправить другу</button>
        </div>
        <button class="btn-primary" id="btnStartDuelRounds" type="button">Начать 5 раундов →</button>
      `, false);
      lobbyPane.querySelector("#btnLobbyCopy").onclick = () => {
        sfx("tap");
        haptic("light");
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(inviteUrl).catch(() => {});
        }
        showToast("Ссылка на дуэль скопирована");
      };
      lobbyPane.querySelector("#btnLobbyShare").onclick = () => {
        sfx("tap");
        haptic("light");
        shareDuelInvite(inviteUrl, inviteMsg);
      };
      lobbyPane.querySelector("#btnStartDuelRounds").onclick = () => {
        sfx("tap");
        haptic("medium");
        runStep(0);
      };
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
        titleInp.style.borderColor = "";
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
        const baseTitle = (draft.title || "").trim();
        if (!baseTitle) {
          titleInp.style.borderColor = "var(--err)";
          titleInp.focus();
          triggerShake(titleInp);
          sfx("err");
          haptic("error");
          showToast("Введи название программы");
          return;
        }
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
        let delArmed = false;
        delBtn.onclick = () => {
          if (!delArmed) {
            delArmed = true;
            delBtn.textContent = "Точно удалить? Нажми ещё раз";
            sfx("tap");
            haptic("light");
            regTimeout(() => {
              delArmed = false;
              if (delBtn.isConnected) delBtn.textContent = "Удалить программу";
            }, 4000);
            return;
          }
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
    const isArena = mode === "arena";
    const isDuel = mode === "duel";
    const chestKey = isArena ? `arena-${chNum}` : (isDuel ? `duel-${chNum}` : `ch${chNum}`);
    const alreadyDone = isDaily
      ? state.dailyQuests.chestClaimed
      : (isArena ? (Number(state.arenaStep) || 0) < 3 : state.campaign.claimedChests.includes(chestKey));
    if (isDaily && !alreadyDone && getDailyQuestsSummary().doneCount < 3) {
      showToast("Выполни все 3 квеста дня, чтобы открыть сундук");
      return;
    }
    const title = isDaily
      ? "Сундук дня"
      : (isArena ? `Сундук Арены · Ур. ${chNum}` : (isDuel ? "Награда за 3 победы" : `Сундук Главы ${chNum}`));
    openModal("НАГРАДА", title, false);

    if (alreadyDone) {
      const pane = setModalScene(`
        <div class="hero-card">
          <div class="hero-tag">СУНДУК УЖЕ ОТКРЫТ</div>
          <h3 class="hero-title">Награда уже в коллекции</h3>
          <p class="hero-lead">Все открытые картины можно посмотреть в разделе «Профиль».</p>
        </div>
        <button class="btn-primary" id="chestBack" type="button">Понятно</button>
      `, false);
      pane.querySelector("#chestBack").onclick = () => { sfx("tap"); closeModal(); };
      return;
    }

    const rolledArt = rollNextLockedArt();
    const allCollected = !rolledArt;
    if (rolledArt) preloadArtImage(rolledArt.img);

    const chestDesc = allCollected
      ? (isDaily ? "Вся коллекция 42/42 открыта · 15–25 ✦ и бонус +40 ✦" : "Вся коллекция 42/42 открыта · +40 ✦ вместо картины")
      : (isDaily ? "Внутри: 15–25 ✦ и новая картина в коллекцию" : (isDuel ? "Внутри: новая картина в коллекцию" : "Внутри: 25–35 ✦ и новая картина в коллекцию"));
    const kickerLabel = isDaily
      ? "КВЕСТЫ ДНЯ · 3 / 3"
      : (isArena ? `АРЕНА · УР. ${chNum}` : (isDuel ? "ДУЭЛЬ · 3 ПОБЕДЫ" : `ГЛАВА ${chNum} ПРОЙДЕНА`));

    const stagePane = setModalScene(`
      <div class="chest-stage">
        <div class="hero-tag">${kickerLabel}</div>
        <div class="chest-rig-wrap" id="chestRigWrap">
          <div class="sunbeams"></div>
          <div class="chest-shockwave" aria-hidden="true"></div>
          ${chestSparksHtml()}
          <button type="button" class="chest-btn" id="btnOpenChest" aria-label="Открыть сундук">
            ${chestSvgHtml()}
          </button>
        </div>
        <p class="chest-tap-hint" id="chestTapHint">Нажми на сундук</p>
        <p style="font-size:12.5px;color:var(--text-2);margin:0;">${chestDesc}</p>
      </div>
    `, false);

    let opening = false;
    stagePane.querySelector("#btnOpenChest").onclick = () => {
      if (opening) return;
      opening = true;

      const gallery = DATA.artGallery || [];
      const hadAnyBefore = getOwnedArtCount() > 0;
      const baseSparks = isDuel ? 0 : (isDaily ? (15 + Math.floor(Math.random() * 11)) : (25 + Math.floor(Math.random() * 11)));
      const collectionBonus = allCollected ? 40 : 0;
      const sparksWon = baseSparks + collectionBonus;

      if (rolledArt) addArtToInv(rolledArt.id, 1);
      if (sparksWon > 0) state.sparks = (state.sparks || 0) + sparksWon;
      if (rolledArt && !state.equippedBanner && !hadAnyBefore) {
        state.equippedBanner = rolledArt.id;
      }
      if (isDaily) {
        ensureDailyQuest();
        state.dailyQuests.chestClaimed = true;
        syncLegacyDailyQuestAlias();
      } else if (isArena) {
        state.arenaLevel = Math.max(1, Number(state.arenaLevel) || 1) + 1;
        state.arenaStep = 0;
      } else if (!state.campaign.claimedChests.includes(chestKey)) {
        state.campaign.claimedChests.push(chestKey);
      }
      saveState();
      renderTopbar();

      const btn = stagePane.querySelector("#btnOpenChest");
      const rig = stagePane.querySelector("#chestRigWrap");
      const hint = stagePane.querySelector("#chestTapHint");
      if (hint) hint.textContent = "Открываем...";
      if (rig) rig.classList.add("is-charging");
      btn.classList.add("opening");
      sfx("tap");
      haptic("medium");

      const phase2Ms = reducedMotion() ? 10 : 540;
      const phase3Ms = reducedMotion() ? 10 : 680;

      regTimeout(() => {
        if (rig) {
          rig.classList.remove("is-charging");
          rig.classList.add("is-burst");
        }
        btn.classList.remove("opening");
        btn.classList.add("opened");
        if (hint) hint.textContent = "Готово!";
        sfx("chest");
        launchConfetti();
        haptic("success");
        regTimeout(() => haptic("light"), 120);

        regTimeout(() => {
          const chestModalTitle = isDaily ? "Сундук дня" : (isArena ? `Сундук Арены · Ур. ${chNum}` : (isDuel ? "Награда за дуэль" : `Сундук главы ${chNum}`));
          const drawRewardReveal = (fromBack) => {
            if (fromBack) openModal("НАГРАДА", chestModalTitle, false);
            const rev = setModalScene(`
              <div class="reward-reveal">
                ${sparksWon > 0 ? `
                  <div class="hero-card" style="border-color:rgba(216,169,75,0.34);box-shadow:0 0 22px rgba(216,169,75,0.14), 0 5px 0 #08090C;">
                    <div class="hero-tag" style="color:var(--gold);">${allCollected ? "КОЛЛЕКЦИЯ 42/42 ОТКРЫТА" : "НАГРАДА ПОЛУЧЕНА"}</div>
                    <div class="big-num${!fromBack ? " pop-ok" : ""}" style="color:var(--gold);">+<span id="chestSparksAnim">${sparksWon}</span> ✦ ${pluralSparks(sparksWon)}</div>
                    ${allCollected ? `<p class="hero-lead" style="margin-top:6px;">Вся коллекция ${gallery.length}/${gallery.length} открыта · бонус +40 ✦</p>` : ""}
                  </div>
                ` : ""}
                ${rolledArt ? `
                  <div class="card art-reveal-card" id="chestArtPreview" style="padding:0;overflow:hidden;cursor:pointer;border:1px solid rgba(255,255,255,0.14);">
                    <div class="chapter-media art-img-wrap is-loading" style="position:relative;">
                      <div class="chapter-bg" style="background-image:url('${rolledArt.img}');"></div>
                      <img class="chapter-img art-fade-img" src="${rolledArt.img}" alt="${escapeHtml(rolledArt.title)}" decoding="async" fetchpriority="high" />
                      <span class="art-flip-chip">↻ 3D</span>
                    </div>
                    <div style="padding:13px 14px;">
                      <div style="font-family:var(--mono);font-size:10px;color:var(--ok);text-transform:uppercase;font-weight:700;margin-bottom:4px;">Новая в коллекции!</div>
                      <h3 style="font-size:16.5px;font-weight:800;margin:4px 0 2px;">${escapeHtml(rolledArt.title)}</h3>
                      <div style="font-size:12px;color:var(--text-2);margin-bottom:8px;">${escapeHtml(rolledArt.author)} · ${getOwnedArtCount()} / ${gallery.length} в коллекции</div>
                      <p style="font-size:13px;color:var(--text);line-height:1.45;margin:0 0 11px;">${escapeHtml(rolledArt.insight)}</p>
                      <button class="btn-secondary" id="btnChestInspect3d" type="button" style="min-height:42px;font-size:13px;">Осмотреть картину в 3D</button>
                    </div>
                  </div>
                ` : ""}
                <button class="btn-primary ok-btn" id="btnChestCollect" type="button">${allCollected ? "Отлично" : "Забрать в коллекцию"}</button>
              </div>
            `, !fromBack);
            const openChestArt = () => {
              if (!rolledArt) return;
              sfx("tap");
              haptic("light");
              shouldScrollActive = true;
              openArtModal(rolledArt, { onClose: () => drawRewardReveal(true) });
            };
            const previewEl = rev.querySelector("#chestArtPreview");
            bindArtImageLoaders(rev);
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
          };
          drawRewardReveal(false);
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
            Пройди любую главу на «Трассе», закрой квесты дня или забери сундук Арены — открытые полотна появятся здесь.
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

  function openLockedArtUnlockModal(art) {
    openModal("ЗАКРЫТАЯ КАРТИНА", art.title, false);
    const pane = setModalScene(`
      <div class="card" style="text-align:center;">
        <div style="width:52px;height:52px;margin:4px auto 10px;border-radius:14px;border:1px solid rgba(255,255,255,0.12);background:rgba(255,255,255,0.03);display:grid;place-items:center;color:var(--text-2);">
          ${nodeIconSvg("lock")}
        </div>
        <h3 style="margin:0 0 6px;font-size:17px;">${escapeHtml(art.title)}</h3>
        <div style="font-family:var(--mono);font-size:11.5px;color:var(--text-2);margin-bottom:10px;">${escapeHtml(art.author)}</div>
        <p style="font-size:13px;color:var(--text-2);line-height:1.5;margin:0;text-align:left;">
          Открывается без дубликатов из 4 источников:<br/>
          • 8 сундуков глав на «Трассе»<br/>
          • Сундук дня (за 3/3 квеста)<br/>
          • Сундуки Арены после Главы 8<br/>
          • Каждые 3 победы в Дуэлях
        </p>
      </div>
      <button class="btn-primary" id="btnCancelBuyArt" type="button">Понятно</button>
    `, false);
    pane.querySelector("#btnCancelBuyArt").onclick = () => { sfx("tap"); closeModal(); };
  }

  function openArtModal(art, opts) {
    const mb = openModal("КАРТИНА", art.title, false);
    modalBackOverride = opts && typeof opts.onClose === "function" ? opts.onClose : null;
    if (mb) mb.classList.add("is-3d-body");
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
    pane.classList.add("art-3d-pane");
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
        <div id="settingsVersionTap" style="margin-top:10px;padding:4px 0;font-family:var(--mono);font-size:11px;color:var(--text-3);user-select:none;-webkit-user-select:none;">Версия: 9.0</div>
      </div>
      <button class="btn-secondary" id="btnResetAll" type="button" style="color:var(--err);border-color:rgba(229,83,83,0.4);">
        Сбросить весь прогресс
      </button>
    `, false);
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
      state = JSON.parse(JSON.stringify(DEFAULT_STATE));
      seenIds = [];
      galleryExpanded = false;
      galleryHelpOpen = false;
      currentTab = "today";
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
    document.addEventListener("pointerup", () => {
      if (activePressEl && activePressEl.tagName === "BUTTON" && document.activeElement === activePressEl) {
        try { activePressEl.blur(); } catch (_) {}
      }
      clearPressed(false);
    }, { passive: true });
    document.addEventListener("pointercancel", () => clearPressed(true), { passive: true });
    window.addEventListener("blur", () => clearPressed(true));

    if (tg) {
      try {
        tg.ready();
        tg.expand();
        if (tg.BackButton) {
          tg.BackButton.onClick(() => {
            const ov = document.getElementById("modalOverlay");
            if (ov && !ov.classList.contains("hidden")) handleModalClose();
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

    document.getElementById("modalClose").addEventListener("click", () => { sfx("tap"); haptic("light"); handleModalClose(); });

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
    initMainDelegation();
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
