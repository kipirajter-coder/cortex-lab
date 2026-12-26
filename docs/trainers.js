(function () {
  "use strict";
  window.Cortex = window.Cortex || {};
  window.Cortex.trainers = {
    create: function (deps) {
      const { shuffleArray, pluralRu } = window.Cortex.storage;
      const {
        DATA,
        GEN,
        getState,
        markScrollActive,
        reducedMotion,
        registerCleanup,
        trackRaf,
        untrackRaf,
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
      } = deps;

      // Shared finale renderer for Blitz, OddOneOut, AntiBait, N-Back, Corsi, Stroop, Schulte
      function renderTrainerFinale(opts) {
        const {
          passed,
          isNewRec,
          tag,
          bigNumHtml,
          leadHtml,
          metricsHtml,
          extraHtml,
          streakRes,
          doneId,
          doneLabel,
          retryId,
          retryLabel,
          showRetryWhenPassed,
          confetti,
          onDone,
          onRetry
        } = opts;
        if (passed) {
          sfx("win");
          haptic("success");
        } else {
          sfx("err");
          haptic("error");
        }
        const cardStyle = isNewRec
          ? 'style="border-color:var(--gold);"'
          : (!passed ? 'style="border-color:var(--err);"' : "");
        const tagStyle = isNewRec
          ? 'style="color:var(--gold);"'
          : (!passed ? 'style="color:var(--err);"' : "");
        const btnsHtml = !passed
          ? `<button class="btn-primary" id="${retryId}" type="button">${retryLabel || "Повторить"}</button><button class="btn-secondary" id="${doneId}" type="button">Закрыть</button>`
          : (showRetryWhenPassed
              ? `<div style="display:flex;flex-direction:column;gap:8px;width:100%;"><button class="btn-primary" id="${doneId}" type="button">${doneLabel || "Забрать опыт"}</button><button class="btn-secondary" id="${retryId}" type="button">${retryLabel || "Ещё раз"}</button></div>`
              : `<button class="btn-primary" id="${doneId}" type="button">${doneLabel || "Забрать опыт"}</button>`);
        const pane = setModalScene(`
          ${passed ? renderStreakFlameScene(streakRes) : ""}
          ${passed ? renderNewlyDoneQuestsHtml(streakRes) : ""}
          <div class="hero-card" ${cardStyle}>
            <div class="hero-tag" ${tagStyle}>${tag}</div>
            <div class="big-num">${bigNumHtml}</div>
            <p class="hero-lead">${leadHtml}</p>
          </div>
          ${metricsHtml || ""}
          ${extraHtml || ""}
          ${btnsHtml}
        `, true);
        if (passed) {
          bindFinaleQuestButtons(pane);
          if (confetti !== false) launchConfetti();
        }
        const doneBtn = pane.querySelector(`#${doneId}`);
        if (doneBtn) doneBtn.onclick = () => { sfx("tap"); if (onDone) onDone(); else closeModal(); };
        const retryBtn = pane.querySelector(`#${retryId}`);
        if (retryBtn) retryBtn.onclick = () => { sfx("tap"); if (onRetry) onRetry(); };
        return pane;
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
      const finalXp = passed ? awardBonusXp("calc", earned) : 0;
      let bonusSparks = passed ? 5 : 0;
      const isPerfect = hits === pool.length;
      if (passed && completeLessonId) {
        const res = completeCampaignLesson(completeLessonId, isPerfect);
        if (res.perfectBonus) bonusSparks += res.perfectBonus;
      }
      if (passed) getState().sparks = (getState().sparks || 0) + 5;
      const streakRes = passed
        ? markDailyExerciseDone({ xp: finalXp, correct: hits, perfect: isPerfect, isPolygon: !completeLessonId, isMetricTrainer: false })
        : { extended: false, prevStreak: getState().streak, newStreak: getState().streak, newlyDoneQuests: [], contractCompleted: null };
      saveState();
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
      renderTrainerFinale({
        passed,
        tag: passed ? `${isPerfect ? "👑 ЧИСТЫЙ БЛИЦ" : "БЛИЦ ЗАВЕРШЁН"} · +${bonusSparks} ✦` : "НУЖНО ПОТОЧНЕЕ",
        bigNumHtml: `${hits} <span style="font-size:18px;color:var(--text-2);">/ ${pool.length}</span>`,
        leadHtml: passed ? `Максимальное комбо в спринте: <strong>x${maxCombo}</strong>.` : `Для зачёта блица нужно минимум ${Math.ceil(pool.length * 0.5)}/${pool.length}.`,
        metricsHtml: renderFinaleSpeed(finalXp, `${hits}/${pool.length}`, `${sec} с`, "ТЕМП"),
        extraHtml: reviewHtml,
        streakRes,
        doneId: "blitzDone",
        retryId: "blitzRetry",
        retryLabel: "Повторить блиц",
        onDone: () => { markScrollActive(); closeModal(); },
        onRetry: () => launchBlitz(completeLessonId)
      });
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
          if (ok) earned += 10 + Math.min(Math.max(0, combo - 1), 4) * 2;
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
          <h3 class="track-name">Dual ${getState().nbackLevel}-Back со звуком</h3>
          <span class="lvl-badge">Адаптивно</span>
        </div>
        <p class="track-payoff">Удержание позиции и звука на ${getState().nbackLevel} шага назад. Тренирует концентрацию внимания.</p>
      </article>
    `, false);
    openModal("ПОЛИГОН · ВЫДЕРЖКА", "Выбери формат", false);
    document.getElementById("modalBody").appendChild(pane);

    pane.querySelector("#goOddOne").onclick = () => { sfx("tap"); haptic("medium"); launchOddOneOut(null); };
    pane.querySelector("#goAntiBait").onclick = () => { sfx("tap"); haptic("medium"); launchAntiBait(null); };
    pane.querySelector("#goMatrixSet").onclick = () => {
      sfx("tap");
      haptic("medium");
      getState().matrixAttempts += 1;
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
        const finalXp = passed ? awardBonusXp("focus", earned) : 0;
        let bonusSparks = passed ? 5 : 0;
        const isPerfect = hits === rounds.length;
        if (passed && completeLessonId) {
          const res = completeCampaignLesson(completeLessonId, isPerfect);
          if (res.perfectBonus) bonusSparks += res.perfectBonus;
        }
        if (passed) getState().sparks = (getState().sparks || 0) + 5;
        const streakRes = passed
          ? markDailyExerciseDone({ xp: finalXp, correct: hits, perfect: isPerfect, isPolygon: !completeLessonId, isMetricTrainer: false })
          : { extended: false, prevStreak: getState().streak, newStreak: getState().streak, newlyDoneQuests: [], contractCompleted: null };
        saveState();
        renderTrainerFinale({
          passed,
          tag: passed ? `${isPerfect ? "👑 ИДЕАЛЬНО" : "СКАН ЗАВЕРШЁН"} · +${bonusSparks} ✦` : "НУЖНО ВНИМАТЕЛЬНЕЕ",
          bigNumHtml: `${hits} <span style="font-size:16px;color:var(--text-2);">/ ${rounds.length}</span>`,
          leadHtml: passed ? `Все ${rounds.length} сеток пройдены за ${sec} с — чем быстрее темп, тем выше концентрация.` : `Нужно минимум ${Math.ceil(rounds.length * 0.5)}/${rounds.length} верных сеток.`,
          metricsHtml: renderFinaleSpeed(finalXp, `x${maxCombo}`, `${sec} с`, "КОМБО"),
          streakRes,
          doneId: "oddDone",
          retryId: "oddRetry",
          onDone: () => { markScrollActive(); closeModal(); },
          onRetry: () => launchOddOneOut(completeLessonId)
        });
        return;
      }

      const r = rounds[idx];
      let locked = false;
      const pane = setModalScene(`
        <div class="prompt-context">СЕТКА ${idx + 1} ИЗ ${rounds.length} · НАЙДИ 1 ЛИШНИЙ ЭЛЕМЕНТ</div>
        <div class="odd-grid">
          ${r.cells.map((c, ci) => `<button type="button" class="odd-cell" data-ci="${ci}" aria-label="Клетка ${ci + 1}">${GEN.renderCellSvg(c)}</button>`).join("")}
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
          if (ok) earned += 10 + Math.min(Math.max(0, combo - 1), 4) * 2;
          btn.classList.add(ok ? "flash-ok" : "flash-err");
          sfx(ok ? "ok" : "err", combo);
          haptic(ok ? "light" : "error");
          regTimeout(() => { idx++; renderGrid(); }, ok ? 460 : 900);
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
        const xpGain = passed ? awardBonusXp("focus", Math.max(5, hits * 5 - baitClicks * 3)) : 0;
        let bonusSparks = passed ? 5 : 0;
        const isPerfect = passed && baitClicks === 0 && misses === 0;
        if (passed && completeLessonId) {
          const res = completeCampaignLesson(completeLessonId, isPerfect);
          if (res.perfectBonus) bonusSparks += res.perfectBonus;
        }
        if (passed) getState().sparks = (getState().sparks || 0) + 5;
        const streakRes = passed
          ? markDailyExerciseDone({ xp: xpGain, correct: hits, perfect: isPerfect, isPolygon: !completeLessonId, isMetricTrainer: false })
          : { extended: false, prevStreak: getState().streak, newStreak: getState().streak, newlyDoneQuests: [], contractCompleted: null };
        saveState();
        renderTrainerFinale({
          passed,
          tag: passed ? `${isPerfect ? "👑 ЖЕЛЕЗНАЯ ВЫДЕРЖКА" : "ВЫДЕРЖКА"} · +${bonusSparks} ✦` : "ПОТРЕНИРУЙ ВЫДЕРЖКУ",
          bigNumHtml: `${hits} <span style="font-size:16px;color:var(--text-2);">попаданий</span>`,
          leadHtml: `Срывов на приманку: <strong>${baitClicks}</strong> · Пропусков: <strong>${misses}</strong>${!passed ? " · Нужно ≥ 50% и хотя бы 1 попадание." : "."}`,
          metricsHtml: renderFinaleAccuracy(xpGain, Math.min(100, accPct), `${baitClicks} срыв.`, passed, "СРЫВЫ"),
          streakRes,
          doneId: "abDone",
          retryId: "abRetry",
          onDone: () => { markScrollActive(); closeModal(); },
          onRetry: () => launchAntiBait(completeLessonId)
        });
        return;
      }

      responded = false;
      const isBait = Math.random() < 0.45;
      curKind = isBait ? "bait" : "go";
      const label = isBait ? baits[Math.floor(Math.random() * baits.length)] : "ЦЕЛЬ · ЖМИ";

      const pane = setModalScene(`
        <div class="prompt-context">СИГНАЛ ${step + 1} / ${total} · ПОПАДАНИЙ: ${hits} · СРЫВОВ: ${baitClicks}</div>
        <button type="button" id="abPad" class="pvt-pad ${curKind}" aria-label="${isBait ? "Приманка — не нажимай" : "Цель — нажми"}">
          <div style="font-size:24px;font-weight:800;color:${isBait ? "var(--accent)" : "var(--ok)"};">${label}</div>
          <div style="font-size:12px;color:var(--text-2);margin-top:6px;">${isBait ? "Не нажимай — это приманка" : "Быстрое касание!"}</div>
        </button>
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
    registerCleanup(() => document.removeEventListener("visibilitychange", onVisChange));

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
        <button type="button" id="pvtPad" class="pvt-pad waiting" aria-label="Поле реакции">
          <div style="font-size:19px;font-weight:800;">Жди зелёного сигнала...</div>
        </button>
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
        sleepBucket: getState().checkin.sleepBucket,
        screenBucket: getState().checkin.screenBucket
      };
      getState().pvtHistory.push(entry);
      if (getState().pvtHistory.length > 150) getState().pvtHistory.shift();

      const xpGain = awardBonusXp("speed", median <= 265 ? 35 : median <= 325 ? 25 : 15);
      getState().sparks = (getState().sparks || 0) + 5;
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
            <div class="section-title" style="margin:12px 0 4px;">Экранное время</div>
            <div class="chip-row">
              ${[["<1", "<1 ч"], ["1-2", "1–2 ч"], ["2-4", "2–4 ч"], ["4+", "4+ ч"]].map(([k, lbl]) => `
                <button type="button" class="chip-opt ${entry.screenBucket === k ? "active" : ""}" data-pvt-screen="${k}">${lbl}</button>
              `).join("")}
            </div>
          </div>
          <button class="btn-primary" id="pvtDone">Сохранить результат</button>
        `, animate);
        pane.querySelectorAll("[data-pvt-sleep]").forEach((b) => {
          b.onclick = () => {
            const val = b.getAttribute("data-pvt-sleep");
            entry.sleepBucket = val;
            getState().checkin.sleepBucket = val;
            saveState();
            sfx("tap");
            drawFinish(false);
          };
        });
        pane.querySelectorAll("[data-pvt-screen]").forEach((b) => {
          b.onclick = () => {
            const val = b.getAttribute("data-pvt-screen");
            entry.screenBucket = val;
            getState().checkin.screenBucket = val;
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


  // --- 7. Adaptive Dual N-Back ---
  function launchNBack(completeLessonId) {
    const N = getState().nbackLevel || 2;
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
    let showLetters = !getState().soundEnabled || noSpeechVoices;
    openModal("ПАМЯТЬ · N-BACK", `Dual ${N}-Back со звуком`, true);

    const intro = setModalScene(`
      <div class="prompt-card">
        <p class="prompt-main">Сравнивай текущую позицию или звук с тем, что было ровно <strong>${N} ${pluralRu(N, "шаг", "шага", "шагов")} назад</strong>. ${N === 1 ? "Первый 1 шаг" : `Первые ${N} ${pluralRu(N, "шаг", "шага", "шагов")}`} только запоминай.</p>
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
          if (acc >= 80 && N < 4) { getState().nbackLevel = N + 1; msg = `Точность ${acc}% — следующий запуск будет ${N + 1}-Back.`; }
          else if (acc < 45 && N > 1) { getState().nbackLevel = N - 1; msg = `Точность ${acc}% — снизили до ${N - 1}-Back.`; }

          const xpGain = passed ? awardBonusXp("focus", Math.max(5, hits * 6)) : 0;
          let bonusSparks = passed ? 5 : 0;
          const isPerfect = passed && acc === 100;
          if (passed && completeLessonId) {
            const res = completeCampaignLesson(completeLessonId, isPerfect);
            if (res.perfectBonus) bonusSparks += res.perfectBonus;
          }
          if (passed) getState().sparks = (getState().sparks || 0) + 5;
          const streakRes = passed
            ? markDailyExerciseDone({ xp: xpGain, correct: hits, perfect: isPerfect, isPolygon: !completeLessonId, isMetricTrainer: false })
            : { extended: false, prevStreak: getState().streak, newStreak: getState().streak, newlyDoneQuests: [], contractCompleted: null };
          saveState();

          const nextN = getState().nbackLevel || N;
          const lvlText = nextN !== N ? `Ур. ${N} → ${nextN}` : `Ур. ${N}`;
          renderTrainerFinale({
            passed,
            tag: passed ? `DUAL ${N}-BACK ЗАВЕРШЁН · +${bonusSparks} ✦` : "НУЖНО ХОТЯ БЫ 50%",
            bigNumHtml: `${hits} <span style="font-size:16px;color:var(--text-2);">${pluralRu(hits, "попадание", "попадания", "попаданий")}</span>`,
            leadHtml: `Ошибок: ${errs}. ${msg}`,
            metricsHtml: renderFinaleAccuracy(xpGain, Math.min(100, acc), lvlText, passed, "УРОВЕНЬ"),
            streakRes,
            doneId: "nbDone",
            retryId: "nbRetry",
            onDone: () => { markScrollActive(); closeModal(); },
            onRetry: () => launchNBack(completeLessonId)
          });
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
        cell.textContent = (showLetters || !getState().soundEnabled) ? tok.letter : "●";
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
        ? (getState().records.corsiReverse ? `Рекорд (обратный): ${getState().records.corsiReverse} пл.` : "Рекорда пока нет")
        : (getState().records.corsiDirect ? `Рекорд (прямой): ${getState().records.corsiDirect} пл.` : "Рекорда пока нет");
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
      const isNewRec = passed && bestCleared > (getState().records[recKey] || 0);
      if (isNewRec) getState().records[recKey] = bestCleared;
      const xpGain = passed ? awardBonusXp("focus", Math.max(12, bestCleared * 7)) : 0;
      if (passed) getState().sparks = (getState().sparks || 0) + 5;
      const streakRes = passed
        ? markDailyExerciseDone({ xp: xpGain, correct: bestCleared, perfect: false, isPolygon: true, isMetricTrainer: true })
        : { extended: false, prevStreak: getState().streak, newStreak: getState().streak, newlyDoneQuests: [], contractCompleted: null };
      saveState();
      renderTrainerFinale({
        passed,
        isNewRec,
        tag: !passed ? "НЕ ЗАСЧИТАНО" : `${isNewRec ? "👑 НОВЫЙ РЕКОРД" : "СВЕТЛЯЧОК ЗАВЕРШЁН"} · +5 ✦`,
        bigNumHtml: `${bestCleared} <span style="font-size:16px;color:var(--text-2);">${pluralRu(bestCleared, "плитка", "плитки", "плиток")} подряд</span>`,
        leadHtml: passed
          ? `${reverseMode ? "Обратный режим" : "Прямой режим"} · Личный рекорд: <strong>${getState().records[recKey]} пл.</strong>`
          : "Повтори хотя бы 1 последовательность без ошибки, чтобы засчитать тренировку.",
        metricsHtml: renderFinaleAccuracy(xpGain, passed ? Math.min(100, Math.round((bestCleared / 9) * 100)) : 0, reverseMode ? "N→1" : "1→N", passed, "РЕЖИМ"),
        streakRes,
        doneId: "corsiDone",
        retryId: "corsiRetry",
        retryLabel: passed ? "Сыграть ещё раз" : "Попробовать снова",
        showRetryWhenPassed: true,
        confetti: bestCleared >= 4,
        onRetry: () => launchCorsi(reverseMode)
      });
    }

    function startSequence() {
      setModalProgress((len - 3) / 6, len > 3);
      const gridDim = len >= 6 ? 4 : 3;
      const totalCells = gridDim * gridDim;
      const pool = shuffleArray(Array.from({ length: totalCells }, (_, i) => i));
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
          if (getState().soundEnabled) playTone(notes[cellIdx % notes.length], 190, "sine", 0.08, 0);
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
            if (getState().soundEnabled) playTone(notes[pick % notes.length], 140, "sine", 0.08, 0);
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
    let activeTimeout = null;
    openModal("КОНТРОЛЬ · ПЕРЕКЛЮЧЕНИЕ ПРАВИЛ", "Струп-переключатель", true);

    function clearStepTimers() {
      if (activeTimeout) { cancelRegTimeout(activeTimeout); activeTimeout = null; }
    }

    const intro = setModalScene(`
      <div class="prompt-card">
        <div class="prompt-context" style="margin-bottom:6px;">РЕКОРД: ${getState().records.stroopScore ? `${getState().records.stroopScore} ОЧК.` : "ПОКА НЕТ"}</div>
        <p class="prompt-main">Смотри на правило сверху: оно внезапно переключается между <strong>ЦВЕТОМ БУКВ</strong> и <strong>СМЫСЛОМ СЛОВА</strong>. 20 раундов на скорость.</p>
      </div>
      <button class="btn-primary" id="stroopStart" type="button">Старт (20 шагов)</button>
    `, false);

    function finishStroop() {
      clearStepTimers();
      setModalProgress(1, hits >= 10);
      const acc = Math.round((hits / total) * 100);
      const passed = acc >= 50;
      const isNewRec = passed && score > (getState().records.stroopScore || 0);
      if (isNewRec) getState().records.stroopScore = score;
      const avgSwitch = switchRts.length ? Math.round(switchRts.reduce((a, b) => a + b, 0) / switchRts.length) : 0;
      const xpGain = passed ? (awardBonusXp("focus", Math.max(12, Math.round(hits * 2.2))) + awardBonusXp("speed", Math.max(8, Math.round(hits * 1.4)))) : 0;
      if (passed) getState().sparks = (getState().sparks || 0) + 5;
      const streakRes = passed
        ? markDailyExerciseDone({ xp: xpGain, correct: hits, perfect: acc === 100, isPolygon: true, isMetricTrainer: true })
        : { extended: false, prevStreak: getState().streak, newStreak: getState().streak, newlyDoneQuests: [], contractCompleted: null };
      saveState();
      renderTrainerFinale({
        passed,
        isNewRec,
        tag: !passed ? "НУЖНО ТОЧНЕЕ" : `${isNewRec ? "👑 НОВЫЙ РЕКОРД" : "СТРУП ЗАВЕРШЁН"} · +5 ✦`,
        bigNumHtml: `${score} <span style="font-size:16px;color:var(--text-2);">очков</span>`,
        leadHtml: passed
          ? `Точность: ${hits}/${total} (${acc}%)${avgSwitch ? ` · Средний ответ при смене правила: ${avgSwitch} мс` : ""}.`
          : `Точность: ${hits}/${total} (${acc}%) — для зачёта и награды нужно хотя бы 50%.`,
        metricsHtml: renderFinaleAccuracy(xpGain, acc, `${score} очк.`, passed, "ОЧКИ"),
        streakRes,
        doneId: "stDone",
        retryId: "stRetry",
        retryLabel: passed ? "Ещё заход" : "Пройти снова",
        showRetryWhenPassed: true,
        onRetry: () => launchStroopSwitch()
      });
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
            untrackRaf(rafId);
            if (locked || !barEl.isConnected) return;
            barEl.style.transition = `width ${limitMs}ms linear`;
            barEl.style.width = "0%";
          });
          trackRaf(rafId);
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
          if (switched) switchRts.push(rt);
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
    openModal("ПЕРИФЕРИЙНЫЙ СКАН", "Шульте / Горбов", false);

    function stopClock() {
      if (clockIv) { cancelRegInterval(clockIv); clockIv = null; }
    }

    function fmtRec(ms) { return ms ? `${(ms / 1000).toFixed(1)} с` : "пока нет"; }

    function renderIntro() {
      const mTitle = document.getElementById("modalTitle");
      if (mTitle) mTitle.textContent = "Шульте / Горбов";
      const rec = mode === "4" ? getState().records.schulte4Ms : mode === "5" ? getState().records.schulte5Ms : getState().records.gorbovMs;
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
      cellsData = shuffleArray(cellsData);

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
            if (getState().soundEnabled) playTone(380 + step * 18, 42, "sine", 0.055, 0);
            haptic("light");
            step += 1;
            if (step >= targets.length) {
              stopClock();
              const penaltyMs = mistakes * 2000;
              const rawMs = Math.max(500, Math.round(performance.now() - startAt));
              const totalMs = rawMs + penaltyMs;
              const recKey = mode === "4" ? "schulte4Ms" : mode === "5" ? "schulte5Ms" : "gorbovMs";
              const prevBest = getState().records[recKey] || 0;
              const isNewRec = !prevBest || totalMs < prevBest;
              if (isNewRec) getState().records[recKey] = totalMs;
              const xpGain = awardBonusXp("speed", 18) + awardBonusXp("focus", 12);
              getState().sparks = (getState().sparks || 0) + 5;
              const streakRes = markDailyExerciseDone({ xp: xpGain, correct: targets.length, perfect: mistakes === 0, isPolygon: true, isMetricTrainer: true });
              saveState();
              renderTrainerFinale({
                passed: true,
                isNewRec,
                tag: `${isNewRec ? "👑 НОВЫЙ РЕКОРД" : "ТАБЛИЦА ПРОЙДЕНА"} · +5 ✦`,
                bigNumHtml: `${(totalMs / 1000).toFixed(1)} <span style="font-size:18px;color:var(--text-2);">сек</span>`,
                leadHtml: `Ошибок: <strong>${mistakes}</strong>${penaltyMs ? ` (+${mistakes * 2} с штраф)` : ""} · Рекорд: <strong>${(getState().records[recKey] / 1000).toFixed(1)} с</strong>.`,
                metricsHtml: renderFinaleSpeed(xpGain, `${targets.length}/${targets.length}`, `${(totalMs / 1000).toFixed(1)} с`, "СКОРОСТЬ"),
                streakRes,
                doneId: "scDone",
                retryId: "scRetry",
                retryLabel: "Ещё замер",
                showRetryWhenPassed: true,
                onRetry: () => launchSchulte(mode)
              });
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


  // --- 11. Embedded Ghost Duel v2 Round Runner (no XP / records / modal close) ---
  function runDuelRound(type, seedStr, container, onFinish) {
    let finished = false;
    const localTimers = [];
    const localIntervals = [];
    const localRafs = [];
    const tStart = performance.now();

    const later = (fn, ms) => {
      const id = setTimeout(() => {
        const i = localTimers.indexOf(id);
        if (i >= 0) localTimers.splice(i, 1);
        if (!finished && container.isConnected) fn();
      }, ms);
      localTimers.push(id);
      return id;
    };
    const clearLater = (id) => {
      clearTimeout(id);
      const i = localTimers.indexOf(id);
      if (i >= 0) localTimers.splice(i, 1);
    };
    const every = (fn, ms) => {
      const id = setInterval(() => {
        if (!finished && container.isConnected) fn();
      }, ms);
      localIntervals.push(id);
      return id;
    };
    const raf = (fn) => {
      const id = requestAnimationFrame(() => {
        const i = localRafs.indexOf(id);
        if (i >= 0) localRafs.splice(i, 1);
        if (!finished && container.isConnected) fn();
      });
      localRafs.push(id);
      return id;
    };
    const cleanup = () => {
      finished = true;
      localTimers.forEach(clearTimeout);
      localTimers.length = 0;
      localIntervals.forEach(clearInterval);
      localIntervals.length = 0;
      localRafs.forEach(cancelAnimationFrame);
      localRafs.length = 0;
    };
    registerCleanup(cleanup);

    const done = (ok, penaltyMs) => {
      if (finished) return;
      const ms = Math.max(100, Math.min(102300, Math.round(performance.now() - tStart + (penaltyMs || 0))));
      cleanup();
      onFinish({ ok: !!ok, ms });
    };

    const rng = GEN.createRng("dround-" + type + "-" + seedStr);

    if (type === "matrix") {
      const tier = rng() < 0.5 ? 2 : 3;
      const p = GEN.generateMatrixSet(1, "dmat-" + seedStr, tier)[0];
      container.innerHTML = `
        <div class="prompt-context">МАТРИЦА 3×3 · НАЙДИ ФИГУРУ</div>
        <div class="matrix-grid">
          ${p.cells.map((c) => `<div class="matrix-cell ${c === null ? "missing" : ""}">${GEN.renderCellSvg(c)}</div>`).join("")}
        </div>
        <div class="options-grid-4">
          ${p.options.map((opt, oi) => `<button type="button" class="option-svg-btn" data-dopt="${oi}" aria-label="Вариант ${oi + 1}">${GEN.renderCellSvg(opt)}</button>`).join("")}
        </div>
      `;
      let locked = false;
      container.querySelectorAll("[data-dopt]").forEach((btn) => {
        btn.onclick = () => {
          if (locked || finished) return;
          locked = true;
          const ok = parseInt(btn.getAttribute("data-dopt"), 10) === p.correct;
          btn.classList.add(ok ? "correct" : "wrong");
          if (!ok) {
            const rBtn = container.querySelector(`[data-dopt="${p.correct}"]`);
            if (rBtn) rBtn.classList.add("correct");
            triggerShake(btn);
          } else triggerPop(btn);
          sfx(ok ? "ok" : "err", 1);
          haptic(ok ? "light" : "error");
          later(() => done(ok, 0), 260);
        };
      });
      return cleanup;
    }

    if (type === "odd") {
      const r = GEN.generateOddOneOut(1, "dodd-" + seedStr)[0];
      container.innerHTML = `
        <div class="prompt-context">ПОИСК СБОЯ 4×4 · НАЙДИ 1 ЛИШНИЙ</div>
        <div class="odd-grid">
          ${r.cells.map((c, ci) => `<button type="button" class="odd-cell" data-dci="${ci}" aria-label="Клетка ${ci + 1}">${GEN.renderCellSvg(c)}</button>`).join("")}
        </div>
      `;
      let locked = false;
      container.querySelectorAll("[data-dci]").forEach((btn) => {
        btn.onclick = () => {
          if (locked || finished) return;
          locked = true;
          const ok = parseInt(btn.getAttribute("data-dci"), 10) === r.oddIdx;
          btn.classList.add(ok ? "flash-ok" : "flash-err");
          if (!ok) {
            const real = container.querySelector(`[data-dci="${r.oddIdx}"]`);
            if (real) real.classList.add("flash-ok");
            triggerShake(btn);
          } else triggerPop(btn);
          sfx(ok ? "ok" : "err", 1);
          haptic(ok ? "light" : "error");
          later(() => done(ok, 0), 280);
        };
      });
      return cleanup;
    }

    if (type === "stroop") {
      const total = 8;
      const flipAt = rng() < 0.5 ? 3 : 4; // 0-indexed: card 4 or 5
      const initRule = rng() < 0.5 ? "ink" : "word";
      let step = 0;
      let hits = 0;
      let stepTimer = null;

      function showStroop() {
        if (finished) return;
        if (step >= total) { done(hits >= 6, 0); return; }
        const rule = step >= flipAt ? (initRule === "ink" ? "word" : "ink") : initRule;
        const switched = step === flipAt;
        const card = GEN.generateStroopCard(`dstr-${seedStr}-${step}`, rule);
        const limitMs = 3000;
        container.innerHTML = `
          <div class="prompt-context">СТРУП ${step + 1}/${total} · ПОПАДАНИЙ: ${hits}</div>
          <div class="stroop-rule-pill ${rule} ${switched ? "rule-flip" : ""}">
            ${switched ? "⚡ СМЕНА: " : ""}${card.ruleLabel}
          </div>
          <div class="prompt-card stroop-stage">
            <div class="stroop-word" style="color:${card.displayHex};">${card.displayWord}</div>
            <div class="stroop-timer-track"><div class="stroop-timer-fill" id="dstTimerBar"></div></div>
          </div>
          <div class="stroop-grid-4">
            ${card.colors.map((c) => `
              <button type="button" class="stroop-color-btn" data-dsk="${c.key}">
                <span class="stroop-dot" style="background:${c.hex};"></span>
                <span>${c.word}</span>
              </button>
            `).join("")}
          </div>
        `;
        let locked = false;
        const barEl = container.querySelector("#dstTimerBar");
        if (barEl) {
          barEl.style.transition = "none";
          barEl.style.width = "100%";
          if (!reducedMotion()) {
            raf(() => {
              if (locked || !barEl.isConnected) return;
              barEl.style.transition = `width ${limitMs}ms linear`;
              barEl.style.width = "0%";
            });
          } else {
            barEl.style.width = "0%";
          }
        }
        const resolve = (ok, btn) => {
          if (locked || finished) return;
          locked = true;
          if (stepTimer) { clearLater(stepTimer); stepTimer = null; }
          if (ok) {
            hits += 1;
            if (btn) { btn.classList.add("flash-ok"); triggerPop(btn); }
            sfx("ok", hits);
            haptic("light");
          } else {
            if (btn) { btn.classList.add("flash-err"); triggerShake(btn); }
            else triggerShake(container.querySelector(".stroop-stage"));
            sfx("err");
            haptic("error");
          }
          step += 1;
          later(showStroop, 220);
        };
        stepTimer = later(() => resolve(false, null), limitMs);
        container.querySelectorAll("[data-dsk]").forEach((btn) => {
          btn.onclick = () => resolve(btn.getAttribute("data-dsk") === card.answerKey, btn);
        });
      }
      showStroop();
      return cleanup;
    }

    if (type === "schulte4" || type === "gorbov") {
      const mode = type === "gorbov" ? "gorbov" : "4";
      const { cellsData, targets } = GEN.generateSchulteBoard(seedStr, mode);
      let step = 0;
      let mistakes = 0;
      container.innerHTML = `
        <div class="schulte-hud">
          <div class="schulte-target-box">
            <span style="font-size:11px;color:var(--text-2);font-family:var(--mono);">ИЩИ:</span>
            <strong class="schulte-target-val" id="dscTarget"></strong>
          </div>
          <div class="schulte-clock" id="dscClock">0.0 с</div>
        </div>
        <div class="schulte-grid dim-4">
          ${cellsData.map((c, idx) => `<button type="button" class="schulte-cell ${c.col}" data-dsci="${idx}">${c.n}</button>`).join("")}
        </div>
      `;
      const targetEl = container.querySelector("#dscTarget");
      const clockEl = container.querySelector("#dscClock");
      const updateTarget = () => {
        const t = targets[step];
        if (!t || !targetEl) return;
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
      };
      updateTarget();
      every(() => {
        if (clockEl) clockEl.textContent = `${(((performance.now() - tStart) + mistakes * 2000) / 1000).toFixed(1)} с`;
      }, 100);
      container.querySelectorAll("[data-dsci]").forEach((btn) => {
        btn.onclick = () => {
          if (finished) return;
          const idx = parseInt(btn.getAttribute("data-dsci"), 10);
          const cell = cellsData[idx];
          const t = targets[step];
          if (!t) return;
          if (cell.n === t.n && cell.col === t.col) {
            btn.classList.add("done-cell");
            btn.disabled = true;
            if (getState().soundEnabled) playTone(380 + step * 18, 40, "sine", 0.055, 0);
            haptic("light");
            step += 1;
            if (step >= targets.length) done(true, mistakes * 2000);
            else updateTarget();
          } else {
            mistakes += 1;
            sfx("err");
            haptic("error");
            triggerShake(btn);
          }
        };
      });
      return cleanup;
    }

    if (type === "corsi") {
      const { len, reverse, seq } = GEN.generateCorsiSeq(seedStr);
      const notes = [261.6, 293.6, 329.6, 392.0, 440.0, 523.2, 587.3, 659.2, 783.9];
      let canTap = false;
      const tapped = [];
      container.innerHTML = `
        <div class="prompt-context" id="dcorsiStatus">СВЕТЛЯЧОК (${len} ПЛ. · ${reverse ? "ОБРАТНО" : "ПО ПОРЯДКУ"}) · СМОТРИ</div>
        <div class="corsi-grid">
          ${Array.from({ length: 9 }).map((_, i) => `<button type="button" class="corsi-cell" data-dcc="${i}" aria-label="Плитка ${i + 1}"></button>`).join("")}
        </div>
      `;
      const statusEl = container.querySelector("#dcorsiStatus");
      const cells = Array.from(container.querySelectorAll("[data-dcc]"));
      seq.forEach((cellIdx, stepIdx) => {
        later(() => {
          const el = cells[cellIdx];
          if (!el) return;
          el.classList.add("lit");
          if (getState().soundEnabled) playTone(notes[cellIdx % notes.length], 180, "sine", 0.08, 0);
          later(() => el.classList.remove("lit"), 420);
        }, 320 + stepIdx * 580);
      });
      later(() => {
        canTap = true;
        if (statusEl) statusEl.textContent = reverse ? `ПОВТОРИ ЗАДОМ НАПЕРЁД (0/${len})` : `ПОВТОРИ ПОРЯДОК (0/${len})`;
      }, 320 + seq.length * 580 + 50);
      cells.forEach((btn) => {
        btn.onclick = () => {
          if (!canTap || finished) return;
          const pick = parseInt(btn.getAttribute("data-dcc"), 10);
          const expected = reverse ? seq[seq.length - 1 - tapped.length] : seq[tapped.length];
          if (pick === expected) {
            tapped.push(pick);
            btn.classList.add("picked-ok");
            if (getState().soundEnabled) playTone(notes[pick % notes.length], 130, "sine", 0.08, 0);
            haptic("light");
            if (statusEl) statusEl.textContent = `${reverse ? "ОБРАТНО" : "ПОРЯДОК"} · ${tapped.length}/${len}`;
            if (tapped.length === seq.length) {
              canTap = false;
              sfx("ok", 2);
              later(() => done(true, 0), 260);
            }
          } else {
            canTap = false;
            btn.classList.add("picked-err");
            const missed = cells[expected];
            if (missed) missed.classList.add("lit");
            triggerShake(btn);
            sfx("err");
            haptic("error");
            later(() => done(false, 0), 420);
          }
        };
      });
      return cleanup;
    }

    if (type === "gonogo") {
      const signals = GEN.generateGoNoGoSeq(seedStr, 9);
      let step = 0;
      let hits = 0;
      let baitClicks = 0;
      let misses = 0;
      let responded = false;

      function nextSig() {
        if (finished) return;
        if (step >= signals.length) {
          done(baitClicks === 0 && misses <= 1, 0);
          return;
        }
        responded = false;
        const sig = signals[step];
        container.innerHTML = `
          <div class="prompt-context">АНТИ-ПРИМАНКА ${step + 1}/${signals.length} · ПОПАДАНИЙ: ${hits} · СРЫВОВ: ${baitClicks}</div>
          <button type="button" id="dabPad" class="pvt-pad ${sig.isBait ? "bait" : "go"}" aria-label="${sig.isBait ? "Приманка — не нажимай" : "Цель — нажми"}">
            <div style="font-size:24px;font-weight:800;color:${sig.isBait ? "var(--accent)" : "var(--ok)"};">${sig.label}</div>
            <div style="font-size:12px;color:var(--text-2);margin-top:6px;">${sig.isBait ? "Не нажимай — приманка" : "Жми!"}</div>
          </button>
        `;
        const pad = container.querySelector("#dabPad");
        if (pad) {
          pad.addEventListener("pointerdown", () => {
            if (responded || finished) return;
            responded = true;
            if (!sig.isBait) {
              hits += 1;
              sfx("ok", hits);
              haptic("light");
              pad.innerHTML = `<div style="font-size:22px;font-weight:800;color:var(--ok);">ЕСТЬ</div>`;
            } else {
              baitClicks += 1;
              sfx("err");
              haptic("error");
              pad.className = "pvt-pad early";
              triggerShake(pad);
              pad.innerHTML = `<div style="font-size:20px;font-weight:800;color:var(--err);">СРЫВ!</div>`;
            }
          });
        }
        later(() => {
          if (!responded && !sig.isBait) misses += 1;
          step += 1;
          nextSig();
        }, 1350);
      }
      nextSig();
      return cleanup;
    }

    if (type === "chart") {
      const cf = GEN.generateChartFix("dcf-" + seedStr);
      let curMin = cf.startMin;
      let locked = false;
      container.innerHTML = `
        <div class="prompt-context">ПОЧИНИ ГРАФИК · ОПУСТИ ОСЬ К НУЛЮ</div>
        <div class="prompt-card">
          <div id="dcfWrap">${renderFactChart({ title: cf.chartTitle, labels: cf.labels, values: cf.values, yMin: curMin })}</div>
        </div>
        <div class="slider-box">
          <div class="slider-head">
            <span class="slider-label">Начало шкалы слева</span>
            <span class="slider-val" id="dcfVal">${curMin}</span>
          </div>
          <input type="range" id="dcfRange" min="0" max="${cf.startMin}" step="1" value="${curMin}" />
        </div>
        <button class="btn-primary" id="dcfOk" type="button">Зафиксировать</button>
      `;
      const rngEl = container.querySelector("#dcfRange");
      rngEl.addEventListener("input", () => {
        if (locked || finished) return;
        curMin = parseInt(rngEl.value, 10);
        container.querySelector("#dcfVal").textContent = String(curMin);
        container.querySelector("#dcfWrap").innerHTML = renderFactChart({
          title: cf.chartTitle, labels: cf.labels, values: cf.values, yMin: curMin
        });
      });
      container.querySelector("#dcfOk").onclick = () => {
        if (locked || finished) return;
        locked = true;
        const ok = curMin <= cf.targetMax;
        sfx(ok ? "ok" : "err", 1);
        haptic(ok ? "light" : "error");
        later(() => done(ok, 0), 180);
      };
      return cleanup;
    }

    // Default / "slider"
    const sg = GEN.generateSliderGuess("dslf-" + seedStr, true);
    let guess = sg.initial;
    let locked = false;
    const fmt = (v) => sg.unit === " ₽" ? `${Number(v).toLocaleString("ru-RU")} ₽` : `${v}${sg.unit}`;
    container.innerHTML = `
      <div class="prompt-context">ОЦЕНКА НА ГЛАЗ · ${sg.tag}</div>
      <div class="prompt-card">
        <p class="prompt-main">${sg.prompt}</p>
        ${renderVisual(sg.visual)}
      </div>
      <div class="slider-box">
        <div class="slider-head">
          <span class="slider-label">Твоя оценка</span>
          <span class="slider-val" id="dsgVal">${fmt(guess)}</span>
        </div>
        <input type="range" id="dsgRange" min="${sg.min}" max="${sg.max}" step="${sg.step}" value="${guess}" />
      </div>
      <button class="btn-primary" id="dsgOk" type="button">Ответить</button>
    `;
    const rngEl = container.querySelector("#dsgRange");
    rngEl.addEventListener("input", () => {
      if (locked || finished) return;
      guess = parseFloat(rngEl.value);
      container.querySelector("#dsgVal").textContent = fmt(guess);
    });
    container.querySelector("#dsgOk").onclick = () => {
      if (locked || finished) return;
      locked = true;
      const ok = Math.abs(guess - sg.answer) <= sg.tolerance;
      sfx(ok ? "ok" : "err", 1);
      haptic(ok ? "light" : "error");
      later(() => done(ok, 0), 180);
    };
    return cleanup;
  }

      return {
        renderTrainerFinale,
        launchBlitz,
        openFocusMenu,
        launchOddOneOut,
        launchAntiBait,
        launchPVT,
        launchNBack,
        launchCorsi,
        launchStroopSwitch,
        launchSchulte,
        runDuelRound
      };
    }
  };
})();
