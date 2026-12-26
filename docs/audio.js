(function () {
  "use strict";
  window.Cortex = window.Cortex || {};
  window.Cortex.audio = {
    create: function (deps) {
      let audioCtx = null;
      const isSoundOn = () => !!deps.isSoundEnabled();
      const getTg = () => deps.getTg();

  function getAudioCtx() {
    if (!isSoundOn()) return null;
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
    if (!isSoundOn()) return;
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
    if (!isSoundOn()) return;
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
      const _tg = getTg(); if (_tg && _tg.HapticFeedback) {
        if (type === "success" || type === "error" || type === "warning") _tg.HapticFeedback.notificationOccurred(type);
        else _tg.HapticFeedback.impactOccurred(type || "light");
      }
    } catch (_) {}
  }


      return { getAudioCtx, playTone, sfx, speakLetter, haptic };
    }
  };
})();
