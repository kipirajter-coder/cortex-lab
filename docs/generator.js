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

  // Family 1: Rotation progression (+45/+90/-90) across rows with distinct shapes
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
      rule: `В каждой строке фигура сдвигается на ${step > 0 ? "+" + step : step}° слева направо. Угол в правом нижнем углу: ${answer.rot}°.`,
      cells,
      options,
      correct
    };
  }

  // Family 2: Count & Fill progression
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
      rule: `Число точек растёт на +1 по строке и столбцу (ответ: ${answer.n}), а заливка чередуется (полая ↔ закрашенная).`,
      cells,
      options,
      correct
    };
  }

  // Family 3: Geometric XOR on 4-spoke cross
  function genXor(rng) {
    const allDirs = ["T", "R", "B", "L"];
    const randMask = () => {
      let m = Math.floor(rng() * 14) + 1; // 1..14
      return m;
    };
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
      title: "Геометрический XOR",
      rule: "В 3-м столбце остаются только те лучи, которые есть в 1-й ИЛИ 2-й ячейке строки, но не в обеих сразу.",
      cells,
      options,
      correct
    };
  }

  // Family 4: Dual-axis Outer Shape × Inner Element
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

  // Family 5: Clockwise Corner Marker + Diagonal Alternation
  function genCorner(rng) {
    const step = pick(rng, [1, 3]); // +1 clockwise or -1 (3 mod 4)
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
      title: "Сдвиг маркера и диагональ",
      rule: `Точка смещается по углам с шагом ${step === 1 ? "по часовой" : "против часовой"} стрелки, а центральная черта чередуется (/ ↔ \\).`,
      cells,
      options,
      correct
    };
  }

  function generateMatrixSet(count, seedStr) {
    const rng = createRng(seedStr);
    const generators = shuffle(rng, [genRotation, genDots, genXor, genDualAxis, genCorner]);
    const list = [];
    for (let i = 0; i < count; i++) {
      const gen = generators[i % generators.length];
      list.push(gen(rng));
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
      const inner = spec.inner === "dot"
        ? `<circle cx="25" cy="25" r="4.5" fill="${accent}"/>`
        : spec.inner === "bar"
        ? `<line x1="17" y1="25" x2="33" y2="25" stroke="${accent}" stroke-width="3" stroke-linecap="round"/>`
        : spec.inner === "ring"
        ? `<circle cx="25" cy="25" r="5" fill="none" stroke="${accent}" stroke-width="2.4"/>`
        : `<path d="M25,17 V33 M17,25 H33" stroke="${accent}" stroke-width="3" stroke-linecap="round"/>`;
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

  window.CORTEX_GEN = {
    createRng,
    generateMatrixSet,
    renderCellSvg
  };
})();
