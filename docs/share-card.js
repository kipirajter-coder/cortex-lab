(function () {
  "use strict";
  window.Cortex = window.Cortex || {};
  window.Cortex.shareCard = {
    create: function (deps) {
      const {
        tg,
        DATA,
        RADAR_AXES,
        getState,
        getOverallLevelInfo,
        getLevelInfo,
        getTelegramUserProfile,
        totalXp,
        openModal,
        setModalScene,
        sfx,
        haptic,
        showToast
      } = deps;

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
    const myArt = getState().equippedBanner ? gallery.find((a) => a.id === getState().equippedBanner) : null;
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
    canvasRoundRectPath(ctx, 48, 44, 184, 52, 26);
    ctx.fill();
    ctx.strokeStyle = "rgba(235, 106, 66, 0.72)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#EB6A42";
    ctx.font = "800 24px monospace";
    ctx.textAlign = "center";
    ctx.fillText("CORTEX", 48 + 92, 78);

    const shortSeed = String(opts.displaySeed || opts.seed || "").slice(0, 6).toUpperCase();
    const rightTag = opts.mode === "duel"
      ? `ДУЭЛЬ · ${shortSeed}`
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
    ctx.fillText(`СЕРИЯ ${getState().streak} ДН.`, 503, 337);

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
        ctx.fillText(`КОД: ${shortSeed}`, W / 2, 1024);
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
      const pvtDisplay = opts.bestPvt ? String(opts.bestPvt).replace(/\s*мс/gi, " мс") : "—";
      const kpis = [
        { k: "ВСЕГО XP", v: String(totalXp(getState())), col: "#EB6A42" },
        { k: "ИДЕАЛЬНО", v: String(getState().campaign.perfect.length), col: "#F2B84B" },
        { k: "РЕАКЦИЯ", v: pvtDisplay, col: "#4FA8E8" }
      ];
      kpis.forEach((c, idx) => {
        const cx = 48 + idx * 274;
        drawCard(cx, 446, 256, 178, 22, c.col);
        ctx.textAlign = "center";
        ctx.fillStyle = "#CBD3E3";
        ctx.font = "800 24px monospace";
        ctx.fillText(c.k, cx + 128, 502);
        ctx.fillStyle = c.col;
        const pvtMatch = idx === 2 ? String(c.v).match(/^(\d+)\s*(мс)$/i) : null;
        if (pvtMatch) {
          ctx.textAlign = "left";
          ctx.font = "800 54px monospace";
          const wNum = ctx.measureText(pvtMatch[1]).width;
          ctx.font = "700 30px sans-serif";
          const wUnit = ctx.measureText(" мс").width;
          const sx = cx + 128 - (wNum + wUnit) / 2;
          ctx.font = "800 54px monospace";
          ctx.fillText(pvtMatch[1], sx, 582);
          ctx.font = "700 30px sans-serif";
          ctx.fillText(" мс", sx + wNum, 580);
        } else {
          ctx.font = "800 56px monospace";
          ctx.fillText(c.v, cx + 128, 582);
        }
      });

      // Radar block (clean flat surface)
      drawCard(48, 650, W - 96, 524, 26, "#343B4D");

      const cx = W / 2;
      const cy = 944;
      const maxR = 146;

      ctx.textAlign = "left";
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "800 28px monospace";
      ctx.fillText("ПРОФИЛЬ НАВЫКОВ", 82, 708);

      const tracks = RADAR_AXES;
      const levels = tracks.map((t) => getLevelInfo(getState().xp[t.key]).level);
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
    const modalSndBtn = document.getElementById("btnModalSound");
    if (modalSndBtn) modalSndBtn.classList.add("hidden");
    const pane = setModalScene(`
      <div class="share-card-wrap">
        <div class="share-card-skeleton" id="shareCardSkeleton">Собираем PNG-карточку…</div>
        <img class="share-card-img hidden" id="shareCardPreview" alt="Карточка Cortex" />
      </div>
      <button class="btn-primary" id="btnShareCardNative" type="button" style="text-transform:none;" disabled>Отправить картинку (Stories / чат)</button>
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

      return { getShareUrl, shareTextOrUrl, buildShareCardPng, openShareCardModal };
    }
  };
})();
