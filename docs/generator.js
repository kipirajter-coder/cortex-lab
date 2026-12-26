(function () {
  "use strict";

  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    const s = String(str || Date.now() + "-" + Math.random());
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function createRng(seedStr) {
    let a = hashSeed(seedStr);
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pick(rng, arr) {
    return arr[Math.floor(rng() * arr.length)];
  }

  function shuffle(rng, arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function buildDotGrid(realBad, realFp, badLbl, fpLbl) {
    const totalAlerts = realBad + realFp;
    const scaled = totalAlerts > 64;
    const gridTotal = scaled ? 64 : totalAlerts;
    const badDots = scaled ? Math.max(1, Math.round((realBad / totalAlerts) * gridTotal)) : realBad;
    const fpDots = Math.max(0, Math.min(gridTotal - badDots, scaled ? Math.round((realFp / totalAlerts) * gridTotal) : realFp));
    return {
      type: "dot-grid",
      total: gridTotal,
      bad: badDots,
      fp: fpDots,
      badLbl,
      fpLbl: scaled ? `${fpLbl} (масштаб)` : fpLbl
    };
  }

  function formatRub(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " ₽";
  }

  function buildUniqueOptions(rng, answer, candidatePool) {
    const seen = new Set([JSON.stringify(answer)]);
    const distractors = [];
    for (const c of candidatePool) {
      const key = JSON.stringify(c);
      if (!seen.has(key)) {
        seen.add(key);
        distractors.push(c);
      }
      if (distractors.length === 3) break;
    }
    const all = shuffle(rng, [answer, ...distractors]);
    const correct = all.findIndex((x) => JSON.stringify(x) === JSON.stringify(answer));
    return { options: all, correct };
  }

  // --- 1. Procedural 3x3 Matrices ---
  function genRotation(rng) {
    const shapes = shuffle(rng, ["arrow", "lbar", "chevron", "pointer"]);
    const step = pick(rng, [45, 90, -90, 135]);
    const baseRots = [
      Math.floor(rng() * 4) * 90,
      Math.floor(rng() * 4) * 90,
      Math.floor(rng() * 4) * 90
    ];
    const norm = (deg) => ((deg % 360) + 360) % 360;
    const cells = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        if (r === 2 && c === 2) cells.push(null);
        else cells.push({ type: shapes[r], rot: norm(baseRots[r] + c * step) });
      }
    }
    const answer = { type: shapes[2], rot: norm(baseRots[2] + 2 * step) };
    const pool = [
      { type: shapes[2], rot: norm(answer.rot + 90) },
      { type: shapes[2], rot: norm(answer.rot + 180) },
      { type: shapes[2], rot: norm(answer.rot + 270) },
      { type: shapes[2], rot: norm(answer.rot + 45) },
      { type: shapes[0], rot: answer.rot }
    ];
    const { options, correct } = buildUniqueOptions(rng, answer, pool);
    return {
      title: "Вращение в строках",
      rule: `В каждой строке фигура поворачивается на ${step > 0 ? "+" + step : step}° слева направо. Итоговый угол в правом нижнем углу: ${answer.rot}°.`,
      cells,
      options,
      correct
    };
  }

  function genDots(rng) {
    const start = pick(rng, [1, 2]);
    const startFill = rng() > 0.5;
    const cells = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const n = start + r + c;
        const fill = ((r + c) % 2 === 0) ? startFill : !startFill;
        if (r === 2 && c === 2) cells.push(null);
        else cells.push({ type: "dots", n, fill });
      }
    }
    const answer = { type: "dots", n: start + 4, fill: startFill };
    const pool = [
      { type: "dots", n: answer.n, fill: !answer.fill },
      { type: "dots", n: Math.max(1, answer.n - 1), fill: answer.fill },
      { type: "dots", n: Math.min(6, answer.n + 1), fill: answer.fill },
      { type: "dots", n: Math.max(1, answer.n - 1), fill: !answer.fill }
    ];
    const { options, correct } = buildUniqueOptions(rng, answer, pool);
    return {
      title: "Количество и инверсия",
      rule: `Число точек растёт на +1 по строке и столбцу (в ответе ${answer.n}), а заливка чередуется.`,
      cells,
      options,
      correct
    };
  }

  function genXor(rng) {
    const allDirs = ["T", "R", "B", "L"];
    const randMask = () => Math.floor(rng() * 14) + 1;
    const toDirs = (mask) => allDirs.filter((_, i) => (mask >> i) & 1);
    const cells = [];
    let ansMask = 0;
    for (let r = 0; r < 3; r++) {
      const m1 = randMask();
      let m2 = randMask();
      if (m1 === m2) m2 = (m2 ^ 3) || 5;
      const m3 = m1 ^ m2;
      if (r === 2) ansMask = m3;
      cells.push({ type: "spokes", dirs: toDirs(m1) });
      cells.push({ type: "spokes", dirs: toDirs(m2) });
      cells.push(r === 2 ? null : { type: "spokes", dirs: toDirs(m3) });
    }
    const answer = { type: "spokes", dirs: toDirs(ansMask) };
    const pool = [];
    for (let k = 1; k < 16; k++) {
      if (k !== ansMask) pool.push({ type: "spokes", dirs: toDirs(k) });
    }
    const { options, correct } = buildUniqueOptions(rng, answer, shuffle(rng, pool));
    return {
      title: "Исключающее сложение",
      rule: "В третьем столбце остаются только те лучи, которые есть в первой ИЛИ второй ячейке строки, но не в обеих сразу.",
      cells,
      options,
      correct
    };
  }

  function genDualAxis(rng) {
    const outers = shuffle(rng, ["circle", "square", "hex", "diamond"]);
    const inners = shuffle(rng, ["dot", "bar", "plus", "ring"]);
    const cells = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        if (r === 2 && c === 2) cells.push(null);
        else cells.push({ type: "frame", outer: outers[r], inner: inners[c] });
      }
    }
    const answer = { type: "frame", outer: outers[2], inner: inners[2] };
    const pool = [
      { type: "frame", outer: outers[2], inner: inners[1] },
      { type: "frame", outer: outers[1], inner: inners[2] },
      { type: "frame", outer: outers[2], inner: inners[0] },
      { type: "frame", outer: outers[0], inner: inners[2] }
    ];
    const { options, correct } = buildUniqueOptions(rng, answer, pool);
    return {
      title: "Двойная ось признаков",
      rule: "Строка задаёт внешнюю форму, столбец — внутренний символ.",
      cells,
      options,
      correct
    };
  }

  function genCorner(rng) {
    const step = pick(rng, [1, 3]);
    const startPos = Math.floor(rng() * 4);
    const startSlash = rng() > 0.5 ? 1 : -1;
    const cells = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const pos = (startPos + r + c * step + 12) % 4;
        const slash = ((r + c) % 2 === 0) ? startSlash : -startSlash;
        if (r === 2 && c === 2) cells.push(null);
        else cells.push({ type: "corner", pos, slash });
      }
    }
    const ansPos = (startPos + 2 + 2 * step + 12) % 4;
    const answer = { type: "corner", pos: ansPos, slash: startSlash };
    const pool = [
      { type: "corner", pos: ansPos, slash: -startSlash },
      { type: "corner", pos: (ansPos + 1) % 4, slash: startSlash },
      { type: "corner", pos: (ansPos + 2) % 4, slash: startSlash },
      { type: "corner", pos: (ansPos + 3) % 4, slash: -startSlash }
    ];
    const { options, correct } = buildUniqueOptions(rng, answer, pool);
    return {
      title: "Сдвиг точки и диагональ",
      rule: `Точка сдвигается по углам ${step === 1 ? "по часовой стрелке" : "против часовой стрелки"}, а центральная черта чередуется.`,
      cells,
      options,
      correct
    };
  }

  function genTripleCombo(rng) {
    const outers = shuffle(rng, ["circle", "square", "diamond"]);
    const inners = shuffle(rng, ["dot", "bar", "plus", "ring"]);
    const cells = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const outer = outers[(r + c) % 3];
        const inner = inners[(c + r * 2) % 3];
        const alt = (r + c) % 2 === 1;
        if (r === 2 && c === 2) cells.push(null);
        else cells.push({ type: "frame", outer, inner, alt });
      }
    }
    const ansOuter = outers[4 % 3];
    const ansInner = inners[(2 + 4) % 3];
    const answer = { type: "frame", outer: ansOuter, inner: ansInner, alt: false };
    const pool = [
      { type: "frame", outer: ansOuter, inner: ansInner, alt: true },
      { type: "frame", outer: outers[0], inner: ansInner, alt: false },
      { type: "frame", outer: ansOuter, inner: inners[1], alt: false },
      { type: "frame", outer: outers[2], inner: inners[0], alt: true }
    ];
    const { options, correct } = buildUniqueOptions(rng, answer, pool);
    return {
      title: "Тройной сдвиг признаков",
      rule: "Внешний контур и внутренняя фигура сдвигаются по диагоналям с шагом 1 и 2, а цвет центра чередуется в шахматном порядке.",
      cells,
      options,
      correct
    };
  }

  function generateMatrixSet(count, seedStr, tier) {
    const t = tier || 2;
    const rng = createRng(seedStr);
    const pool = t <= 1
      ? [genRotation, genDots, genDualAxis]
      : t === 2
      ? [genRotation, genDots, genDualAxis, genCorner]
      : [genCorner, genXor, genDualAxis, genTripleCombo];
    const generators = shuffle(rng, pool);
    const list = [];
    for (let i = 0; i < count; i++) {
      list.push(generators[i % generators.length](rng));
    }
    return list;
  }

  function renderCellSvg(spec) {
    const stroke = "#F2F0EC";
    const accent = "#EB6A42";
    if (!spec) return "?";

    if (spec.type === "arrow" || spec.type === "lbar" || spec.type === "chevron" || spec.type === "pointer") {
      let inner = "";
      if (spec.type === "arrow") {
        inner = `<path d="M25,9 L38,25 L30,25 L30,41 L20,41 L20,25 L12,25 Z" fill="${accent}"/>`;
      } else if (spec.type === "lbar") {
        inner = `<path d="M15,12 L15,38 L38,38" fill="none" stroke="${accent}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
      } else if (spec.type === "chevron") {
        inner = `<path d="M12,33 L25,15 L38,33" fill="none" stroke="${stroke}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`;
      } else {
        inner = `<polygon points="25,8 37,38 25,31 13,38" fill="none" stroke="${accent}" stroke-width="2.5" stroke-linejoin="round"/>`;
      }
      return `<svg viewBox="0 0 50 50" width="46" height="46"><g transform="rotate(${spec.rot} 25 25)">${inner}</g></svg>`;
    }

    if (spec.type === "dots") {
      const coords = {
        1: [[25, 25]],
        2: [[17, 25], [33, 25]],
        3: [[25, 15], [16, 33], [34, 33]],
        4: [[16, 16], [34, 16], [16, 34], [34, 34]],
        5: [[15, 15], [35, 15], [25, 25], [15, 35], [35, 35]],
        6: [[16, 14], [34, 14], [16, 25], [34, 25], [16, 36], [34, 36]]
      }[spec.n] || [[25, 25]];
      return `<svg viewBox="0 0 50 50" width="46" height="46">
        ${coords.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.3" fill="${spec.fill ? accent : "none"}" stroke="${accent}" stroke-width="2"/>`).join("")}
      </svg>`;
    }

    if (spec.type === "spokes") {
      const lines = {
        T: `<line x1="25" y1="25" x2="25" y2="8" stroke="${accent}" stroke-width="3" stroke-linecap="round"/>`,
        R: `<line x1="25" y1="25" x2="42" y2="25" stroke="${accent}" stroke-width="3" stroke-linecap="round"/>`,
        B: `<line x1="25" y1="25" x2="25" y2="42" stroke="${accent}" stroke-width="3" stroke-linecap="round"/>`,
        L: `<line x1="25" y1="25" x2="8" y2="25" stroke="${accent}" stroke-width="3" stroke-linecap="round"/>`
      };
      return `<svg viewBox="0 0 50 50" width="46" height="46">
        <circle cx="25" cy="25" r="3" fill="${stroke}"/>
        ${spec.dirs.map((d) => lines[d]).join("")}
      </svg>`;
    }

    if (spec.type === "frame") {
      const outer = spec.outer === "circle"
        ? `<circle cx="25" cy="25" r="17" fill="none" stroke="${stroke}" stroke-width="2.2"/>`
        : spec.outer === "square"
        ? `<rect x="9" y="9" width="32" height="32" rx="3" fill="none" stroke="${stroke}" stroke-width="2.2"/>`
        : spec.outer === "diamond"
        ? `<polygon points="25,6 44,25 25,44 6,25" fill="none" stroke="${stroke}" stroke-width="2.2"/>`
        : `<polygon points="25,7 41,16 41,34 25,43 9,34 9,16" fill="none" stroke="${stroke}" stroke-width="2.2"/>`;
      const innerColor = spec.alt ? "#4FA8E8" : accent;
      const inner = spec.inner === "dot"
        ? `<circle cx="25" cy="25" r="4.5" fill="${innerColor}"/>`
        : spec.inner === "bar"
        ? `<line x1="17" y1="25" x2="33" y2="25" stroke="${innerColor}" stroke-width="3" stroke-linecap="round"/>`
        : spec.inner === "ring"
        ? `<circle cx="25" cy="25" r="5" fill="none" stroke="${innerColor}" stroke-width="2.4"/>`
        : `<path d="M25,17 V33 M17,25 H33" stroke="${innerColor}" stroke-width="3" stroke-linecap="round"/>`;
      return `<svg viewBox="0 0 50 50" width="46" height="46">${outer}${inner}</svg>`;
    }

    if (spec.type === "corner") {
      const pts = [[13, 13], [37, 13], [37, 37], [13, 37]];
      const [cx, cy] = pts[spec.pos];
      const slash = spec.slash === 1
        ? `<line x1="18" y1="32" x2="32" y2="18" stroke="${stroke}" stroke-width="2.5" stroke-linecap="round"/>`
        : `<line x1="18" y1="18" x2="32" y2="32" stroke="${stroke}" stroke-width="2.5" stroke-linecap="round"/>`;
      return `<svg viewBox="0 0 50 50" width="46" height="46">
        <rect x="6" y="6" width="38" height="38" rx="4" fill="none" stroke="#2B3347" stroke-width="1.5"/>
        ${slash}
        <circle cx="${cx}" cy="${cy}" r="4.5" fill="${accent}"/>
      </svg>`;
    }
    return "";
  }

  // --- 2. Parametric Calc Scenario Generator ---
  function generateCalcScenario(seedStr, tier) {
    const t = tier || 2;
    const rng = createRng(seedStr);
    const kindPool = t <= 1
      ? [0, 2, 3]
      : t === 2
      ? [0, 1, 2, 3, 4]
      : [1, 4, 5, 6, 7];
    const kind = pick(rng, kindPool);

    if (kind === 0) {
      // Stacked discounts
      const goods = [
        ["Куртка", 10000], ["Гарнитура", 12000], ["Пара кроссовок", 8000],
        ["Рюкзак", 6000], ["Монитор", 20000]
      ];
      const pairs = [[30, 20], [20, 25], [30, 10], [40, 20], [25, 20]];
      const [item, price] = pick(rng, goods);
      const [d1, d2] = pick(rng, pairs);
      const after1 = price * (1 - d1 / 100);
      const finalPrice = Math.round(after1 * (1 - d2 / 100));
      const naivePrice = Math.round(price * (1 - (d1 + d2) / 100));
      const stepAlt1 = finalPrice - 200;
      const stepAlt2 = finalPrice + 400;
      const stepAlt3 = Math.round(price * (1 - d1 / 100)) - 400;
      const { options, correct } = buildUniqueOptions(rng, formatRub(finalPrice), [
        formatRub(naivePrice),
        formatRub(stepAlt1),
        formatRub(stepAlt2),
        formatRub(stepAlt3)
      ]);
      return {
        id: "gcalc-disc-" + Math.floor(rng() * 1e6),
        tag: "СКИДКИ",
        prompt: `${item} стоит ${formatRub(price)}. Магазин даёт скидку ${d1}%, а на кассе добавляет ещё −${d2}% от новой цены. Сколько ты заплатишь?`,
        options,
        correct,
        passLine: "Со скидками не запутался.",
        explain: `Сначала скидка ${d1}% от ${formatRub(price)} снижает цену до ${formatRub(after1)}. Затем ${d2}% считают уже от ${formatRub(after1)} — к оплате ${formatRub(finalPrice)}.`,
        visual: { type: "flow", steps: [{ val: formatRub(price), sub: "Старт" }, { val: formatRub(after1), sub: `−${d1}%` }, { val: "?", sub: `ещё −${d2}%`, accent: true }] }
      };
    }

    if (kind === 1) {
      // Drop then Rebound
      const drop = pick(rng, [20, 30, 40, 50]);
      const finalPct = Math.round((1 - drop / 100) * (1 + drop / 100) * 100);
      const loss = 100 - finalPct;
      const ans = `Ниже на ${loss}%`;
      const { options, correct } = buildUniqueOptions(rng, ans, [
        "Вернулась ровно к старту",
        `Ниже на ${Math.max(2, loss - 5)}%`,
        `Выше на ${Math.round(loss / 2)}%`,
        `Ниже на ${loss + 6}%`
      ]);
      return {
        id: "gcalc-drop-" + Math.floor(rng() * 1e6),
        tag: "ДЕНЬГИ",
        prompt: `Цена актива сначала упала на ${drop}%, а потом выросла на ${drop}%. Где сейчас твоя сумма относительно старта?`,
        options,
        correct,
        passLine: "Посчитал падение и отскок точно.",
        explain: `Если было 1 000 ₽, после −${drop}% осталось ${formatRub(1000 * (1 - drop / 100))}. Прирост +${drop}% считается уже от меньшей суммы — выходит ${formatRub(finalPct * 10)}, на ${loss}% ниже старта.`,
        visual: { type: "flow", steps: [{ val: "100%", sub: "Старт" }, { val: `${100 - drop}%`, sub: `−${drop}%`, err: true }, { val: "?", sub: `+${drop}% от остатка`, accent: true }] }
      };
    }

    if (kind === 2) {
      // Subscription months saved
      const monthly = pick(rng, [190, 290, 390, 490]);
      const freeMonths = pick(rng, [2, 3, 4]);
      const yearly = monthly * (12 - freeMonths);
      const fullYear = monthly * 12;
      const ans = `${freeMonths} мес.`;
      const { options, correct } = buildUniqueOptions(rng, ans, [
        "1 мес.", "2 мес.", "3 мес.", "4 мес.", "5 мес."
      ]);
      return {
        id: "gcalc-sub-" + Math.floor(rng() * 1e6),
        tag: "ПОДПИСКА",
        prompt: `Подписка стоит ${formatRub(monthly)} в месяц, а годовой тариф — ${formatRub(yearly)}. Сколько бесплатных месяцев ты получаешь при оплате за год?`,
        options,
        correct,
        passLine: "Экономию на тарифе оценил без ошибки.",
        explain: `По месяцам за год вышло бы ${formatRub(fullYear)}. Годовая цена ${formatRub(yearly)} экономит ${formatRub(fullYear - yearly)} — это ровно ${freeMonths} месяца.`,
        visual: { type: "scale", left: `12 × ${formatRub(monthly)}`, leftSub: "По месяцам", mid: "против", right: `${formatRub(yearly)} / год`, rightSub: "Годовой тариф" }
      };
    }

    if (kind === 3) {
      // Parallel work rate
      const workers = pick(rng, [3, 4, 5, 6]);
      const hours = pick(rng, [2, 3, 4, 5]);
      const bigN = workers * pick(rng, [10, 15, 20]);
      const ans = `За ${hours} ч`;
      const { options, correct } = buildUniqueOptions(rng, ans, [
        `За ${bigN} ч`,
        `За ${Math.round(bigN / workers)} ч`,
        `За ${hours * 2} ч`,
        `За ${Math.max(1, hours - 1)} ч`
      ]);
      return {
        id: "gcalc-rate-" + Math.floor(rng() * 1e6),
        tag: "ТЕМП",
        prompt: `${workers} ${workers >= 5 ? "мастеров" : "мастера"} собирают по одному шкафу за ${hours} ч. За сколько часов ${bigN} мастеров одновременно соберут ${bigN} шкафов?`,
        options,
        correct,
        passLine: "Ловушку с параллельной работой обошёл.",
        explain: `Один мастер собирает 1 шкаф за ${hours} ч. Если ${bigN} мастеров работают одновременно, все ${bigN} шкафов будут готовы за те же ${hours} ч.`,
        visual: { type: "scale", left: `${workers} чел → ${workers} шт`, leftSub: `${hours} ч работы`, mid: "▶", right: `${bigN} чел → ${bigN} шт`, rightSub: "Одновременно" }
      };
    }

    if (kind === 4) {
      // Zero-percent installment with hidden fee & monthly commission
      const price = pick(rng, [50000, 60000, 80000, 100000]);
      const feePct = pick(rng, [10, 12, 15]);
      const fee = Math.round(price * (feePct / 100));
      const servicePerMonth = pick(rng, [400, 500, 600]);
      const months = 10;
      const totalOverpay = fee + servicePerMonth * months;
      const realPct = Math.round((totalOverpay / price) * 100);
      const decoyPlus = Math.round(((totalOverpay + 2000) / price) * 100);
      const ans = `${formatRub(totalOverpay)} (${realPct}%)`;
      const { options, correct } = buildUniqueOptions(rng, ans, [
        `${formatRub(fee)} (${feePct}%)`,
        `${formatRub(servicePerMonth * months)} (${Math.round((servicePerMonth * months / price) * 100)}%)`,
        `${formatRub(totalOverpay + 2000)} (${decoyPlus}%)`,
        "0 ₽ (рассрочка честная)"
      ]);
      return {
        id: "gcalc-inst-" + Math.floor(rng() * 1e6),
        tag: "СКРЫТАЯ ПЕРЕПЛАТА",
        prompt: `Ноутбук за ${formatRub(price)} предлагают в «рассрочку 0%» на ${months} мес., но добавляют страховку ${formatRub(fee)} и СМС-сервис по ${formatRub(servicePerMonth)}/мес. Сколько ты переплатишь сверх цены?`,
        options,
        correct,
        passLine: "Реальную цену «бесплатной» рассрочки вскрыл.",
        explain: `Страховка ${formatRub(fee)} и ${months} мес. по ${formatRub(servicePerMonth)} дают ровно ${formatRub(totalOverpay)} переплаты, или ${realPct}% от цены товара.`,
        visual: { type: "flow", steps: [{ val: formatRub(price), sub: "Ценник" }, { val: `+${formatRub(fee)}`, sub: "Страховка", err: true }, { val: `+${formatRub(servicePerMonth)}/мес`, sub: `${months} мес. СМС`, accent: true }] }
      };
    }

    if (kind === 5) {
      // Inflation vs Deposit real purchasing power
      const dep = pick(rng, [18, 22, 26]);
      const inf = pick(rng, [8, 10, 12]);
      const ratio = ((1 + dep / 100) / (1 + inf / 100) - 1) * 100;
      const realNum = Number(ratio.toFixed(1));
      const realPct = ratio.toFixed(1).replace(".", ",").replace(",0", "");
      const naivePct = dep - inf;
      const altA = (realNum + 1.4).toFixed(1).replace(".", ",").replace(",0", "");
      const altB = Math.max(0.5, realNum - 1.6).toFixed(1).replace(".", ",").replace(",0", "");
      const ans = `+${realPct}%`;
      const { options, correct } = buildUniqueOptions(rng, ans, [
        `+${naivePct}%`,
        `+${altA}%`,
        `+${altB}%`,
        "0% (полностью съедено)"
      ]);
      return {
        id: "gcalc-inf-" + Math.floor(rng() * 1e6),
        tag: "ИНФЛЯЦИЯ",
        prompt: `Вклад принёс +${dep}% за год, а цены за это время выросли на +${inf}%. На сколько % реально выросла твоя покупательная способность?`,
        options,
        correct,
        passLine: "Посчитал реальный рост сверх инфляции.",
        explain: `Было 100 у.е. → стало ${100 + dep}. Товар стоил 100 → стал ${100 + inf}. Делим ${100 + dep} на ${100 + inf}: реальный рост +${realPct}%, а не простое вычитание ${dep}−${inf}.`,
        visual: { type: "scale", left: `${100 + dep} ₽`, leftSub: `Вклад +${dep}%`, mid: "÷", right: `${100 + inf} ₽`, rightSub: `Цены +${inf}%` }
      };
    }

    if (kind === 6) {
      // Buy with fee / spread then sell back
      const sum = pick(rng, [100000, 200000]);
      const fee = pick(rng, [3, 4, 5]);
      const afterBuy = sum * (1 - fee / 100);
      const afterSell = Math.round(afterBuy * (1 - fee / 100));
      const lost = sum - afterSell;
      const naiveLost = sum * (fee * 2 / 100);
      const ans = formatRub(afterSell);
      const { options, correct } = buildUniqueOptions(rng, ans, [
        formatRub(sum - naiveLost),
        formatRub(sum - Math.round(sum * fee / 100)),
        formatRub(afterSell - 1500),
        formatRub(afterSell + 1200)
      ]);
      return {
        id: "gcalc-fx-" + Math.floor(rng() * 1e6),
        tag: "КОМИССИЯ",
        prompt: `Ты обменял ${formatRub(sum)} с комиссией ${fee}% туда и тут же обратно с потерей ещё ${fee}% от остатка. Сколько рублей останется на руках?`,
        options,
        correct,
        passLine: "Двойную комиссию посчитал точно.",
        explain: `После первого обмена остаётся ${formatRub(afterBuy)}. Вторая комиссия ${fee}% берётся уже от ${formatRub(afterBuy)} — итог ${formatRub(afterSell)} (потеря ${formatRub(lost)}).`,
        visual: { type: "flow", steps: [{ val: formatRub(sum), sub: "Старт" }, { val: formatRub(afterBuy), sub: `−${fee}%`, err: true }, { val: "?", sub: `ещё −${fee}%`, accent: true }] }
      };
    }

    // kind === 7: Base rate rare events
    const total = 1000;
    const realBad = pick(rng, [2, 4, 5]);
    const fpPct = pick(rng, [4, 5, 8]);
    const fpCount = Math.round((total - realBad) * (fpPct / 100));
    const chance = Math.round((realBad / (realBad + fpCount)) * 100);
    const ans = `Около ${chance}%`;
    const { options, correct } = buildUniqueOptions(rng, ans, [
      `Около ${100 - fpPct}%`,
      `Около ${fpPct}%`,
      "Ровно 50%",
      `Около ${Math.min(90, chance * 3)}%`
    ]);
    return {
      id: "gcalc-bayes-" + Math.floor(rng() * 1e6),
      tag: "РЕДКИЙ ШАНС",
      prompt: `Из 1 000 посылок в системе проблемных ровно ${realBad}. Сканер находит все проблемы, но в ${fpPct}% случаев ошибается на нормальных. Сканер сработал — каков реальный шанс сбоя?`,
      options,
      correct,
      passLine: "Учёл долю редких событий без паники.",
      explain: `Проблемных ${realBad}, а ложных срабатываний среди ~${total - realBad} нормальных — около ${fpCount}. Итог: ${realBad} из ${realBad + fpCount}, около ${chance}%.`,
      visual: buildDotGrid(realBad, fpCount, `${realBad} сбой`, `~${fpCount} ложных`)
    };
  }

  // --- 3. Parametric Slider Guess Generator ---
  function generateSliderGuess(seedStr, allowBayes) {
    const rng = createRng(seedStr);
    const kind = Math.floor(rng() * (allowBayes ? 7 : 6));

    if (kind === 0) {
      const price = pick(rng, [8000, 10000, 12000, 15000]);
      const d1 = pick(rng, [20, 30, 40]);
      const d2 = pick(rng, [10, 20, 25]);
      const after1 = price * (1 - d1 / 100);
      const ans = Math.round(after1 * (1 - d2 / 100));
      const min = Math.round(price * 0.35 / 100) * 100;
      const max = Math.round(price * 0.85 / 100) * 100;
      return {
        id: "gsl-disc-" + Math.floor(rng() * 1e6),
        tag: "ОЦЕНКА ЦЕНЫ",
        prompt: `Товар стоит ${formatRub(price)}. Сначала скидка ${d1}%, а на кассе добавляют ещё −${d2}% от новой цены. Выставь итоговую сумму:`,
        min,
        max,
        step: 5,
        initial: Math.round(price * (1 - (d1 + d2) / 100) / 5) * 5,
        unit: " ₽",
        answer: ans,
        tolerance: 125,
        explain: `После −${d1}% цена снижается до ${formatRub(after1)}. Затем −${d2}% берут уже от ${formatRub(after1)} — выходит ${formatRub(ans)}.`,
        visual: { type: "flow", steps: [{ val: formatRub(price), sub: "Старт" }, { val: formatRub(after1), sub: `−${d1}%` }, { val: "?", sub: `−${d2}% от ${formatRub(after1)}`, accent: true }] }
      };
    }

    if (kind === 1) {
      const drop = pick(rng, [20, 30, 40, 50]);
      const finalPct = Math.round((1 - drop / 100) * (1 + drop / 100) * 100);
      const ans = finalPct - 100; // negative %
      return {
        id: "gsl-drop-" + Math.floor(rng() * 1e6),
        tag: "ПАДЕНИЕ И РОСТ",
        prompt: `Цена акции упала на ${drop}%, а затем выросла на ${drop}%. На сколько % она изменилась от старта?`,
        min: -50,
        max: 40,
        step: 1,
        initial: 5,
        unit: "%",
        answer: ans,
        tolerance: 3,
        explain: `От 1 000 ₽ после −${drop}% остаётся ${formatRub(1000 * (1 - drop / 100))}. Рост на +${drop}% от меньшей суммы не возвращает к старту — итог ${ans}%.`,
        visual: { type: "flow", steps: [{ val: "100%", sub: "Старт" }, { val: `${100 - drop}%`, sub: `−${drop}%`, err: true }, { val: "?", sub: `+${drop}% от остатка`, accent: true }] }
      };
    }

    if (kind === 2) {
      const price = pick(rng, [40000, 50000, 60000, 80000]);
      const pct = pick(rng, [8, 10, 12, 15]);
      const fee = Math.round(price * (pct / 100));
      return {
        id: "gsl-fee-" + Math.floor(rng() * 1e6),
        tag: "СКРЫТАЯ ПЕРЕПЛАТА",
        prompt: `Ноутбук стоит ${formatRub(price)}. В «рассрочку 0%» просят сразу доплатить ${formatRub(fee)} за страховку. Какая реальная переплата в процентах?`,
        min: 0,
        max: 30,
        step: 1,
        initial: 5,
        unit: "%",
        answer: pct,
        tolerance: 2,
        explain: `${formatRub(fee)} от ${formatRub(price)} — это ровно ${pct}% переплаты сразу на старте под видом обязательной услуги.`,
        visual: { type: "scale", left: `Цена ${formatRub(price)}`, leftSub: "Под видом 0%", mid: "+", right: formatRub(fee), rightSub: "Страховка сразу" }
      };
    }

    if (kind === 3) {
      // Average speed there & back (harmonic mean)
      const pairs = [[60, 40, 48], [90, 60, 72], [80, 40, 53], [60, 30, 40]];
      const [v1, v2, ans] = pick(rng, pairs);
      return {
        id: "gsl-spd-" + Math.floor(rng() * 1e6),
        tag: "СРЕДНЯЯ СКОРОСТЬ",
        prompt: `Курьер ехал туда со скоростью ${v1} км/ч, а обратно тем же путём с грузом — ${v2} км/ч. Выставь среднюю скорость за весь маршрут:`,
        min: Math.min(v1, v2) - 5,
        max: Math.max(v1, v2) + 5,
        step: 1,
        initial: Math.round((v1 + v2) / 2),
        unit: " км/ч",
        answer: ans,
        tolerance: 1,
        explain: `В медленную сторону тратится больше времени, поэтому средняя скорость ниже простого среднего: 2×${v1}×${v2} / (${v1}+${v2}) ≈ ${ans} км/ч.`,
        visual: { type: "scale", left: `Туда ${v1} км/ч`, leftSub: "быстрее", mid: "+", right: `Обратно ${v2} км/ч`, rightSub: "дольше в пути" }
      };
    }

    if (kind === 4) {
      // Margin vs markup
      const markup = pick(rng, [25, 50, 100]);
      const ans = Math.round((markup / (100 + markup)) * 100);
      return {
        id: "gsl-mrg-" + Math.floor(rng() * 1e6),
        tag: "МАРЖА В ЧЕКЕ",
        prompt: `Товар закупили за 1 000 ₽ и поставили наценку +${markup}% (продажа по ${formatRub(1000 * (1 + markup / 100))}). Какая доля (%) от итогового чека — прибыль?`,
        min: 10,
        max: 80,
        step: 1,
        initial: markup,
        unit: "%",
        answer: ans,
        tolerance: 3,
        explain: `Прибыль ${formatRub(markup * 10)} делят на цену продажи ${formatRub(1000 + markup * 10)}, а не на закупку. Маржа выходит ${ans}%, а не ${markup}%.`,
        explainVisual: { type: "bars", rows: [{ label: "Закупка", text: "1 000 ₽", pct: 100 - ans }, { label: "Прибыль в цене", text: `${ans}%`, pct: ans, accent: true }] }
      };
    }

    if (kind === 5) {
      // Rule of 72 doubling years
      const rate = pick(rng, [4, 6, 8, 9, 12, 18]);
      const ans = Math.round(72 / rate);
      return {
        id: "gsl-r72-" + Math.floor(rng() * 1e6),
        tag: "ПРАВИЛО 72",
        prompt: `Расходы растут на +${rate}% в год (сложный рост). Примерно через сколько лет сумма удвоится?`,
        min: 1,
        max: 30,
        step: 1,
        initial: Math.min(26, Math.round(100 / rate)),
        unit: " л.",
        answer: ans,
        tolerance: 1,
        explain: `По правилу 72: 72 ÷ ${rate} = ${ans} лет. Обычное деление 100 на ${rate} завышает срок, потому что каждый год процент идёт на накопленный прирост.`,
        visual: { type: "flow", steps: [{ val: "1×", sub: "Старт" }, { val: `+${rate}%`, sub: "в год", accent: true }, { val: "2×", sub: "через ? л." }] }
      };
    }

    const total = 1000;
    const fp = pick(rng, [3, 5, 8]);
    const falseAlarms = Math.round((total - 1) * (fp / 100));
    const ans = Math.max(1, Math.round((1 / (1 + falseAlarms)) * 100));
    return {
      id: "gsl-bayes-" + Math.floor(rng() * 1e6),
      tag: "РЕДКИЙ ШАНС",
      prompt: `На складе 1000 деталей. Бракованная среди них ровно 1, целых — 999. Прибор всегда ловит брак, но на ${fp}% целых деталей пищит ложно. Он запищал — каков реальный шанс, что деталь бракованная?`,
      min: 0,
      max: 100,
      step: 1,
      initial: 50,
      unit: "%",
      answer: ans,
      tolerance: 5,
      explain: `Из 1000 деталей брак всего 1, а ложный сигнал дадут ~${falseAlarms} целых деталей. Реальный шанс: 1 из ${1 + falseAlarms}, около ${ans}%.`,
      visual: buildDotGrid(1, falseAlarms, "1 брак", `~${falseAlarms} ложных`)
    };
  }

  function generateTruthTrap(seedStr) {
    const rng = createRng(seedStr);
    const kind = Math.floor(rng() * 3);

    if (kind === 0) {
      const up = pick(rng, [25, 60, 100]);
      const exactDown = (up / (100 + up)) * 100;
      const downStr = Number.isInteger(exactDown)
        ? String(exactDown)
        : exactDown.toFixed(1).replace(/\.0$/, "").replace(".", ",");
      const isTrap = rng() > 0.5;
      const claimedStr = isTrap ? String(up) : downStr;
      const isTruth = !isTrap;
      return {
        id: "gtf-" + Math.floor(rng() * 1e6),
        tag: "БЫСТРЫЙ РАСЧЁТ",
        statement: `Если цена выросла на ${up}%, то скидка −${claimedStr}% вернёт её ровно к прежней сумме.`,
        isTruth,
        explain: isTruth
          ? `После +${up}% цена стала ${100 + up}. Скидка ${claimedStr}% забирает ровно ${up} — возврат к 100.`
          : `После +${up}% цена стала ${100 + up}. Чтобы вернуться к 100, нужна скидка ровно ${downStr}%, а −${claimedStr}% опустит ниже старта.`,
        visual: { type: "flow", steps: [{ val: "100", sub: "Старт" }, { val: `${100 + up}`, sub: `+${up}%` }, { val: "100?", sub: `−${claimedStr}%`, accent: true }] }
      };
    }

    if (kind === 1) {
      const pct = pick(rng, [20, 30, 40, 50]);
      const loss = Math.round((pct * pct) / 100);
      const isTruth = rng() > 0.5;
      const statement = isTruth
        ? `После падения на −${pct}% и роста на +${pct}% итоговая сумма будет ниже старта на ${loss}%.`
        : `После падения на −${pct}% и роста на +${pct}% цена вернётся ровно к 100% от старта.`;
      return {
        id: "gtf-dr-" + Math.floor(rng() * 1e6),
        tag: "ПАДЕНИЕ И РОСТ",
        statement,
        isTruth,
        explain: `Со 100 ₽ после −${pct}% остаётся ${100 - pct} ₽. Рост +${pct}% от ${100 - pct} даёт ${100 - loss} ₽ — потеря ровно ${loss}%.`,
        visual: { type: "flow", steps: [{ val: "100", sub: "Старт" }, { val: `${100 - pct}`, sub: `−${pct}%`, err: true }, { val: `${100 - loss}`, sub: `+${pct}%`, accent: true }] }
      };
    }

    const d = pick(rng, [16, 20, 25]);
    const inf = pick(rng, [8, 10, 12]);
    const real = (((1 + d / 100) / (1 + inf / 100) - 1) * 100).toFixed(1).replace(".0", "");
    const naive = d - inf;
    const isTruth = rng() > 0.5;
    return {
      id: "gtf-inf-" + Math.floor(rng() * 1e6),
      tag: "ИНФЛЯЦИЯ",
      statement: isTruth
        ? `При доходе +${d}% и росте цен +${inf}% реальная выгода равна не ровно ${naive}%, а около +${real}%.`
        : `При вкладе +${d}% и инфляции +${inf}% реальная выгода всегда получается выше ${naive}%.`,
      isTruth,
      explain: `Делим ${100 + d} на ${100 + inf}: реальный прирост покупательной способности составляет +${real}%, что чуть меньше простого вычитания ${naive}%.`,
      visual: { type: "scale", left: `Вклад +${d}%`, leftSub: `${100 + d} ₽`, mid: "÷", right: `Цены +${inf}%`, rightSub: `${100 + inf} ₽` }
    };
  }

  // --- 3b. Procedural 4x4 Pair-Match Generator ---
  function generatePairMatch(seedStr, tier) {
    const rng = createRng(seedStr);
    const t = tier || 2;
    const d1 = pick(rng, [20, 30]);
    const d2 = pick(rng, [10, 20]);
    const combinedDisc = Math.round((1 - (1 - d1 / 100) * (1 - d2 / 100)) * 100);
    const dropP = pick(rng, [20, 30, 40]);
    const dropLoss = Math.round((dropP * dropP) / 100);
    const freeM = pick(rng, [2, 3]);
    const subSave = Math.round((freeM / 12) * 100);
    const markupM = pick(rng, [25, 50]);
    const marginRes = Math.round((markupM / (100 + markupM)) * 100);

    const calcPairs = [
      [`−${d1}%, потом −${d2}%`, `Скидка ${combinedDisc}%, не ${d1 + d2}%`],
      [`−${dropP}%, затем +${dropP}%`, `Итог ниже старта на ${dropLoss}%`],
      [`12 мес. по цене ${12 - freeM}`, `Выгода ${freeM === 3 ? "25" : `~${subSave}`}% за год`],
      [`Наценка +${markupM}%`, `Маржа в чеке ${marginRes}%`],
      [`Рост +100%, затем −50%`, `Ровно возврат к старту`],
      [`Туда 60, обратно 40`, `Средняя 48 км/ч`]
    ];

    const logicSpeechPairs = [
      ["«Сделай красиво»", "Нет измеримого критерия"],
      ["Подмена тезиса", "Спор с выдуманной крайностью"],
      ["Невозвратные траты", "Досмотреть скучное «раз куплено»"],
      ["Ошибка выжившего", "Судить только по победителям"],
      ["Ось графика не с 0", "Мелкий сдвиг раздут в ×5"],
      ["Эффект низкой базы", "«+300%» при росте с 1 до 4"],
      ["Апеллировать к...", "Ссылаться в защиту на факт"],
      ["Имплицитно", "Скрыто, между строк"],
      ["Прерогатива", "Исключительное право роли"],
      ["Откат к среднему", "После крайности идёт норма"],
      ["Цена-якорь", "Зачёркнутый выдуманный ценник"],
      ["Ложная развилка", "Навязано 2 крайности без 3-й"]
    ];

    const useCalc = t <= 2 && rng() < 0.55;
    const pool = useCalc
      ? shuffle(rng, calcPairs)
      : shuffle(rng, logicSpeechPairs);
    const pairs = pool.slice(0, 4);
    return {
      id: "gpm-" + Math.floor(rng() * 1e6),
      tag: useCalc ? "СВЕЖИЕ ПАРЫ · РАСЧЁТ" : "СВЕЖИЕ ПАРЫ · ЯСНОСТЬ",
      prompt: "Соедини левую ситуацию с точным смыслом:",
      pairs,
      explain: "Быстрое сопоставление закрепляет распознавание уловок и процентов без долгого счёта в уме."
    };
  }

  // --- 4. Parametric Chart-Fix Generator ---
  function generateChartFix(seedStr) {
    const rng = createRng(seedStr);
    const themes = [
      { title: "Продажи бренда (тыс. шт.)", prompt: "На слайде столбец «Апр» в 5 раз выше «Янв». Опусти начало шкалы до нуля, чтобы увидеть реальный рост.", labels: ["Янв", "Фев", "Мар", "Апр"], base: 96, deltas: [2, 3, 4, 6] },
      { title: "Расходы отдела (тыс. ₽)", prompt: "В отчёте пугают скачком расходов в 4 раза. Сдвинь шкалу к нулю и проверь настоящий масштаб.", labels: ["Кв 1", "Кв 2", "Кв 3", "Кв 4"], base: 198, deltas: [2, 3, 5, 8] },
      { title: "Подписчики канала (тыс.)", prompt: "Кажется, что аудитория взлетела в разы за месяц. Поставь шкалу на ноль и посмотри честно.", labels: ["Нед 1", "Нед 2", "Нед 3", "Нед 4"], base: 48, deltas: [1, 1.5, 2, 3] },
      { title: "Средний чек (₽)", prompt: "Отдел продаж показывает «рекордный рывок» чека. Проверь, что останется при честной шкале от нуля.", labels: ["Пн", "Вт", "Ср", "Чт"], base: 1450, deltas: [20, 30, 45, 70] },
      { title: "Охваты постов (тыс.)", prompt: "Скриншот обещает четырёхкратный рост охватов. Опусти начало шкалы вниз, чтобы увидеть правду.", labels: ["Мар", "Апр", "Май", "Июн"], base: 78, deltas: [1, 2, 3, 5] }
    ];
    const t = pick(rng, themes);
    const bump = Math.floor(rng() * 3);
    const values = t.deltas.map((d) => Math.round(t.base + d + bump));
    const startMin = Math.round(values[0] - Math.max(1, (values[3] - values[0]) * 0.25));
    const pctGrowth = (((values[3] - values[0]) / values[0]) * 100).toFixed(1);

    return {
      id: "gcf-" + Math.floor(rng() * 1e6),
      tag: "МАНИПУЛЯЦИЯ МАСШТАБОМ",
      prompt: t.prompt,
      chartTitle: t.title,
      labels: t.labels,
      values,
      startMin,
      targetMax: Math.max(4, Math.round(values[0] * 0.05)),
      explain: `При старте шкалы с нуля весь «взрывной рост» оказывается прибавкой всего на +${pctGrowth}% (с ${values[0]} до ${values[3]}).`
    };
  }

  // --- 5. Visual Pattern Scan (Odd-One-Out 4x4 for Track Выдержка) ---
  function generateOddOneOut(count, seedStr) {
    const rng = createRng(seedStr);
    const rounds = [];
    for (let r = 0; r < count; r++) {
      const mode = r % 3;
      const oddIdx = Math.floor(rng() * 16);
      const cells = [];
      if (mode === 0) {
        // 15 rotated arrows/bars same angle, 1 shifted by 45 or 90
        const baseRot = Math.floor(rng() * 8) * 45;
        const delta = pick(rng, [45, 90, -45]);
        const shape = pick(rng, ["lbar", "pointer", "chevron"]);
        for (let i = 0; i < 16; i++) {
          cells.push({ type: shape, rot: i === oddIdx ? (baseRot + delta + 360) % 360 : baseRot });
        }
      } else if (mode === 1) {
        // 15 dots with N dots, 1 with N+1 or N-1
        const nBase = pick(rng, [3, 4]);
        const nOdd = nBase === 3 ? 4 : 3;
        const fill = rng() > 0.5;
        for (let i = 0; i < 16; i++) {
          cells.push({ type: "dots", n: i === oddIdx ? nOdd : nBase, fill });
        }
      } else {
        // 15 corners in pos P, 1 in pos (P+1)%4
        const pBase = Math.floor(rng() * 4);
        const pOdd = (pBase + pick(rng, [1, 2])) % 4;
        const slash = rng() > 0.5 ? 1 : -1;
        for (let i = 0; i < 16; i++) {
          cells.push({ type: "corner", pos: i === oddIdx ? pOdd : pBase, slash });
        }
      }
      rounds.push({ cells, oddIdx });
    }
    return rounds;
  }

  // --- 6. Procedural Chat-Trap Generator (4 bubbles, 1 inconsistency) ---
  function generateChatTrap(seedStr, tier) {
    const rng = createRng(seedStr);
    const kind = Math.floor(rng() * 3);
    const t = tier || 2;

    if (kind === 0) {
      const price = pick(rng, [4000, 6000, 8000, 10000]);
      const d1 = pick(rng, [20, 30, 40]);
      const d2 = pick(rng, [10, 20, 25]);
      const rightFinal = Math.round(price * (1 - d1 / 100) * (1 - d2 / 100));
      const wrongFinal = Math.round(price * (1 - (d1 + d2) / 100));
      return {
        id: "gct-" + Math.floor(rng() * 1e6),
        tag: "СКРЫТЫЙ СЧЁТ",
        prompt: "Найди сообщение, где сумма после двойной скидки посчитана с подвохом:",
        messages: [
          { sender: "Продавец", side: "in", time: "12:01", text: `Сейчас на товар за ${price.toLocaleString("ru-RU")} ₽ действует базовая скидка −${d1}% и купон −${d2}%.` },
          { sender: "Продавец", side: "in", time: "12:02", text: `Скидки сработают подряд: в итоге к оплате выйдет ровно ${wrongFinal.toLocaleString("ru-RU")} ₽.` },
          { sender: "Ты", side: "out", time: "12:03", text: `Погоди, вторую скидку ведь берут уже от остатка, а не от ${price.toLocaleString("ru-RU")} ₽.` },
          { sender: "Ты", side: "out", time: "12:04", text: "Проверю сумму в корзине сам, чтобы не переплатить на этапе подтверждения." }
        ],
        trapIdx: 1,
        explain: `После −${d1}% остаётся ${Math.round(price * (1 - d1 / 100)).toLocaleString("ru-RU")} ₽, а ещё −${d2}% дадут ${rightFinal.toLocaleString("ru-RU")} ₽ (${wrongFinal.toLocaleString("ru-RU")} ₽ вышло бы при сложении процентов).`
      };
    }

    if (kind === 1) {
      const nRest = pick(rng, [19, 29, 39]);
      const total = nRest + 1;
      const normalM = pick(rng, [15, 20, 25]);
      const outlierM = pick(rng, [600, 900, 1200]);
      const realAvg = Math.round((nRest * normalM + outlierM) / total);
      return {
        id: "gct-avg-" + Math.floor(rng() * 1e6),
        tag: "СРЕДНЕЕ В ОТЧЁТЕ",
        prompt: "Укажи реплику, в которой числа среднего времени не сходятся:",
        messages: [
          { sender: "Поддержка", side: "in", time: "16:10", text: `Всего закрыли ${total} заявок, среднее время ответа вышло ${normalM} мин.` },
          { sender: "Менеджер", side: "out", time: "16:11", text: "Расскажи про самую сложную задержку — сколько времени заняла она?" },
          { sender: "Поддержка", side: "in", time: "16:12", text: `Один сложный тикет шёл ${outlierM} мин, а все остальные по ${normalM} минут.` },
          { sender: "Менеджер", side: "out", time: "16:13", text: "Открою журнал заявок, чтобы пересчитать среднее и медиану отдельно." }
        ],
        trapIdx: 2,
        explain: `Один выброс на ${outlierM} минут при ${nRest} заявках по ${normalM} минут сразу тянет среднее к ${realAvg} минутам, а не к ${normalM}.`
      };
    }

    const baseDays = pick(rng, [7, 10, 14]);
    const penaltyHours = pick(rng, [48, 72]);
    const realFree = baseDays - Math.round(penaltyHours / 24);
    const baseLabel = t >= 3 ? `льготный срок ${baseDays} дней` : `бесплатный период ${baseDays} дней`;
    return {
      id: "gct-tm-" + Math.floor(rng() * 1e6),
      tag: "СРОКИ И УСЛОВИЯ",
      prompt: "Тапни по реплике, которая обрезает обещанный бесплатный срок:",
      messages: [
        { sender: "Сервис", side: "in", time: "09:20", text: `Даём ${baseLabel}: всё спокойно протестируешь без оплаты.` },
        { sender: "Ты", side: "out", time: "09:21", text: "Если не подойдёт до конца срока, деньги точно не спишутся заранее?" },
        { sender: "Сервис", side: "in", time: "09:22", text: "Конечно, списание идёт только после завершения пробного доступа." },
        { sender: "Сервис", side: "in", time: "09:23", text: `Правило: отмена за ${penaltyHours} часов до конца, иначе сумма спишется без возврата.` }
      ],
      trapIdx: 3,
      explain: `Предупреждение за ${penaltyHours} ч до конца сокращает честный тест с ${baseDays} дней до ${realFree}.`
    };
  }

  // --- 7. Shared Stroop Task-Switch Card Generator ---
  const STROOP_COLORS = [
    { key: "red", word: "КРАСНЫЙ", hex: "#E55353" },
    { key: "blue", word: "СИНИЙ", hex: "#4FA8E8" },
    { key: "green", word: "ЗЕЛЁНЫЙ", hex: "#36B37E" },
    { key: "gold", word: "ЖЁЛТЫЙ", hex: "#F2B84B" }
  ];

  function generateStroopCard(seedStr, forceRule) {
    const rng = createRng(seedStr);
    const rule = forceRule || (rng() < 0.5 ? "ink" : "word");
    const wordIdx = Math.floor(rng() * STROOP_COLORS.length);
    let inkIdx = Math.floor(rng() * STROOP_COLORS.length);
    if (inkIdx === wordIdx) {
      inkIdx = (wordIdx + 1 + Math.floor(rng() * (STROOP_COLORS.length - 1))) % STROOP_COLORS.length;
    }
    const wordObj = STROOP_COLORS[wordIdx];
    const inkObj = STROOP_COLORS[inkIdx];
    const answerKey = rule === "ink" ? inkObj.key : wordObj.key;
    return {
      rule,
      ruleLabel: rule === "ink" ? "ЖМИ ПО ЦВЕТУ БУКВ" : "ЖМИ ПО СЛОВУ",
      displayWord: wordObj.word,
      displayHex: inkObj.hex,
      wordKey: wordObj.key,
      inkKey: inkObj.key,
      answerKey,
      colors: STROOP_COLORS
    };
  }

  // --- 8. Deterministic Ghost Duel v2 Board / Format Generators ---
  const DUEL_FORMAT_POOL = ["matrix", "odd", "stroop", "schulte4", "gorbov", "corsi", "gonogo", "chart", "slider"];
  const DUEL_BAIT_LABELS = ["СРОЧНО ЖМИ!", "БОНУС ×10", "СЕКРЕТ +40 IQ", "ПОСЛЕДНИЙ ШАНС", "АКЦИЯ 99%"];

  function shuffleWithRng(arr, rng) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function pickDuelFormats(seedStr) {
    const rng = createRng("gduel2-" + seedStr);
    return shuffleWithRng(DUEL_FORMAT_POOL, rng).slice(0, 5);
  }

  function generateCorsiSeq(seedStr) {
    const rng = createRng("gcorsi-" + seedStr);
    const len = rng() < 0.5 ? 3 : 4;
    const reverse = rng() < 0.45;
    const seq = shuffleWithRng([0, 1, 2, 3, 4, 5, 6, 7, 8], rng).slice(0, len);
    return { dim: 3, len, reverse, seq };
  }

  function generateGoNoGoSeq(seedStr, total) {
    const count = Math.max(7, Number(total) || 9);
    const rng = createRng("ggng-" + seedStr);
    const baitCount = 3 + (rng() < 0.5 ? 1 : 0); // 3 or 4 baits, 5 or 6 go signals (guarantees >=4 go, >=3 bait)
    const kinds = [];
    for (let i = 0; i < count; i++) kinds.push(i < baitCount);
    const shuffled = shuffleWithRng(kinds, rng);
    return shuffled.map((isBait) => ({
      isBait,
      label: isBait ? pick(rng, DUEL_BAIT_LABELS) : "ЦЕЛЬ · ЖМИ"
    }));
  }

  function generateSchulteBoard(seedStr, mode) {
    const rng = createRng("gsch-" + mode + "-" + seedStr);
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
      const maxN = mode === "5" ? 25 : 16;
      for (let i = 1; i <= maxN; i++) {
        cellsData.push({ n: i, col: "norm" });
        targets.push({ n: i, col: "norm" });
      }
    }
    return { cellsData: shuffleWithRng(cellsData, rng), targets };
  }

  window.CORTEX_GEN = {
    createRng,
    generateMatrixSet,
    renderCellSvg,
    generateCalcScenario,
    generateSliderGuess,
    generateChartFix,
    generateOddOneOut,
    generateTruthTrap,
    generatePairMatch,
    generateChatTrap,
    generateStroopCard,
    DUEL_FORMAT_POOL,
    pickDuelFormats,
    generateCorsiSeq,
    generateGoNoGoSeq,
    generateSchulteBoard
  };
})();
