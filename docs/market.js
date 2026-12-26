(function () {
  "use strict";
  window.Cortex = window.Cortex || {};
  window.Cortex.market = {
    create: function (deps) {
      const {
        MUSEUM_PACK_COST,
        MARKET_SLOT_MS,
        MARKET_MAX_LOTS,
        MARKET_FEE_RATE,
        todayKey,
        escapeHtml
      } = window.Cortex.storage;
      const {
        DATA,
        getState,
        getHighlightArtId,
        setHighlightArtId,
        getMarketSubTab,
        setMarketSubTab,
        setProfileSubTab,
        normalizeMarketState,
        seededRand,
        rollArtByWeights,
        getArtRarityMeta,
        getArtQty,
        hasArt,
        addArtToInv,
        artThumbUrl,
        bindArtImageLoaders,
        hasMarketBadgeAlert,
        saveState,
        openModal,
        closeModal,
        setModalScene,
        sfx,
        haptic,
        showToast
      } = deps;

  function calcShowcaseSeed(slot) {
    return ((slot * 2654435761) ^ 0x5f3759df) >>> 0 || 1;
  }

  function syncMarketShowcaseChanged(isBootCheck) {
    if (!getState().market || typeof getState().market !== "object") {
      getState().market = normalizeMarketState({});
    }
    const curSlot = Math.floor(Date.now() / MARKET_SLOT_MS);
    if (getState().market.showcaseSlot !== curSlot || !getState().market.showcaseSeed) {
      getState().market.showcaseSlot = curSlot;
      getState().market.showcaseSeed = calcShowcaseSeed(curSlot);
      getState().market.showcaseBought = [];
      saveState(!!isBootCheck, !!isBootCheck);
      return true;
    }
    return false;
  }

  function syncMarketShowcase(isBootCheck) {
    syncMarketShowcaseChanged(isBootCheck);
    return getState().market;
  }

  function getMarketShowcaseView() {
    const mk = (getState().market && typeof getState().market === "object") ? getState().market : {};
    const curSlot = Math.floor(Date.now() / MARKET_SLOT_MS);
    if (mk.showcaseSlot === curSlot && mk.showcaseSeed) {
      return { slot: mk.showcaseSlot, seed: mk.showcaseSeed, bought: mk.showcaseBought || [] };
    }
    return { slot: curSlot, seed: calcShowcaseSeed(curSlot), bought: [] };
  }

  let _renderedShowcase = null;

  function buildMarketShowcaseLots() {
    const sv = getMarketShowcaseView();
    const rngObj = { s: sv.seed || 1 };
    const rng = () => seededRand(rngObj);
    const used = new Set();
    const boughtSet = new Set(sv.bought || []);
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
        slot: sv.slot,
        seed: sv.seed,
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
    const mk = (getState().market && typeof getState().market === "object") ? getState().market : normalizeMarketState({});
    const sv = getMarketShowcaseView();
    const gallery = DATA.artGallery || [];
    const lotAlert = hasMarketBadgeAlert();
    const lots = mk.lots || [];
    const freeRefreshAvail = mk.lastFreeRefresh !== todayKey();
    const canBuyPack = (getState().sparks || 0) >= MUSEUM_PACK_COST;

    let bodyHtml = "";
    if (getMarketSubTab() === "showcase") {
      const showcase = buildMarketShowcaseLots();
      _renderedShowcase = { slot: sv.slot, seed: sv.seed, items: showcase };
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
              const isHighlighted = getHighlightArtId() && getHighlightArtId() === item.art.id;
              return `
                <button type="button" class="market-lot-card ${item.bought ? "is-bought" : ""} ${isHighlighted ? "is-highlighted" : ""}" data-buy-slot="${item.slotIdx}" ${item.bought ? "disabled" : ""}>
                  <div class="market-lot-media art-img-wrap is-loading">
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
    } else if (getMarketSubTab() === "lots") {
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
                const isBanner = getState().equippedBanner === art.id;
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
        <button type="button" class="market-sub-btn ${getMarketSubTab() === "showcase" ? "active" : ""}" data-msub="showcase" role="tab" aria-selected="${getMarketSubTab() === "showcase"}">Витрина</button>
        <button type="button" class="market-sub-btn ${getMarketSubTab() === "lots" ? "active" : ""}" data-msub="lots" role="tab" aria-selected="${getMarketSubTab() === "lots"}">
          Мои лоты${lots.length ? ` (${lots.length})` : ""}${lotAlert ? `<span class="q-seg-dot" aria-hidden="true"></span>` : ""}
        </button>
        <button type="button" class="market-sub-btn ${getMarketSubTab() === "sell" ? "active" : ""}" data-msub="sell" role="tab" aria-selected="${getMarketSubTab() === "sell"}">Продать</button>
      </div>
      ${bodyHtml}
    `;
  }


  function openMarketBuyModal(item) {
    const ownedQty = getArtQty(item.art.id);
    const canBuy = (getState().sparks || 0) >= item.price;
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
        ${canBuy ? `Купить сейчас · ${item.price} ✦` : `Не хватает ${item.price - (getState().sparks || 0)} ✦`}
      </button>
      <button type="button" class="btn-secondary" id="btnCancelBuyLot">Закрыть</button>
    `, false);
    bindArtImageLoaders(pane);
    pane.querySelector("#btnCancelBuyLot").onclick = () => { sfx("tap"); closeModal(); };
    const buyBtn = pane.querySelector("#btnConfirmBuyLot");
    if (buyBtn && canBuy) {
      buyBtn.onclick = () => {
        const mk = syncMarketShowcase();
        if (mk.showcaseSlot !== item.slot || mk.showcaseSeed !== item.seed) {
          showToast("Витрина обновилась — смотри новые лоты");
          closeModal();
          return;
        }
        if (mk.showcaseBought.includes(item.slotIdx) || (getState().sparks || 0) < item.price) return;
        getState().sparks -= item.price;
        const newQty = addArtToInv(item.art.id, 1);
        mk.showcaseBought.push(item.slotIdx);
        setHighlightArtId("");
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
    const isBannerSingle = qty === 1 && getState().equippedBanner === art.id;
    const lotsCount = (getState().market && getState().market.lots ? getState().market.lots.length : 0);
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
          if (!getState().market || !Array.isArray(getState().market.lots)) getState().market = normalizeMarketState({});
          if (getState().market.lots.length >= MARKET_MAX_LOTS) return;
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
          getState().market.lots.push({
            id: `lot-${Math.floor(now / 1000)}-${getState().market.lots.length}`,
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
          setProfileSubTab("market");
          setMarketSubTab("lots");
          sfx("win");
          haptic("success");
          showToast(isBannerSingle ? "Лот выставлен · баннер снят" : "Картина выставлена на рынок!");
          closeModal();
        };
      }
    };
    draw();
  }


      function getRenderedShowcase() {
        return _renderedShowcase;
      }

      return {
        calcShowcaseSeed,
        syncMarketShowcaseChanged,
        syncMarketShowcase,
        getMarketShowcaseView,
        buildMarketShowcaseLots,
        formatMarketSlotCountdown,
        formatLotCountdown,
        calcMarketFee,
        getMarketDemandMeta,
        renderMarketPaneHtml,
        openMarketBuyModal,
        openMarketSellModal,
        getRenderedShowcase
      };
    }
  };
})();
