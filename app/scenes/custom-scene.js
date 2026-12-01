(function () {
  'use strict';
  const qs = new URLSearchParams(location.search);
  const mediaUrl = window.__customMediaUrl || qs.get('media') || '';
  const vid = document.getElementById('bgVideo');
  let bgImg = null, isVideo = false, particles = [];

  const BG_PRESETS = {
    ocean:  ['#0f2027', '#203a43', '#2c5364'],
    sunset: ['#351c4d', '#9b3657', '#f07b53'],
    forest: ['#134e5e', '#2c7744', '#71b280'],
    aurora: ['#090d16', '#113a4c', '#1c7c6e'],
    warm:   ['#f6efe4', '#ead9c3', '#d7bfa1']
  };

  if (mediaUrl) {
    if (/\.(mp4|webm)(\?|$)/i.test(mediaUrl)) {
      isVideo = true;
      vid.crossOrigin = 'anonymous';
      vid.src = mediaUrl;
      vid.play().catch(() => {});
    } else {
      bgImg = new Image();
      bgImg.crossOrigin = 'anonymous';
      bgImg.src = mediaUrl;
    }
  }

  window.addEventListener('deskland:pause', e => {
    if (!isVideo || !vid) return;
    if (e.detail && e.detail.paused) { try { vid.pause(); } catch (_) {} }
    else { vid.play().catch(() => {}); }
  });

  function wrapCoord(v, max) {
    return ((v % max) + max) % max;
  }

  function rebuildParticles(api) {
    const n = Math.max(0, Math.min(160, Math.round(Number(api.P.density ?? 45))));
    particles = [];
    for (let i = 0; i < n; i++) {
      particles.push({
        x: Math.random() * api.W,
        y: Math.random() * api.H,
        r: 1.8 + Math.random() * 3.4,
        sp: 0.45 + Math.random() * 0.9,
        ph: Math.random() * 6.28
      });
    }
  }

  function drawCover(ctx, media, W, H) {
    const mw = media.videoWidth || media.naturalWidth || W;
    const mh = media.videoHeight || media.naturalHeight || H;
    if (!mw || !mh) return;
    const k = Math.max(W / mw, H / mh);
    const dw = mw * k, dh = mh * k;
    ctx.drawImage(media, (W - dw) * 0.5, (H - dh) * 0.5, dw, dh);
  }

  function drawOrganicBlob(ctx, cx, cy, rad, warpAmt, seedOff, t) {
    const pts = 18;
    ctx.beginPath();
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const wobble = 1 + (warpAmt / 220) * Math.sin(a * 3 + seedOff + t * 0.35) + (warpAmt / 340) * Math.cos(a * 5 - seedOff);
      const px = cx + Math.cos(a) * rad * wobble;
      const py = cy + Math.sin(a) * rad * wobble;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  LexDeskScene.create({
    defaults: Object.assign({
      islandStyle: 0, sigma: 82, warp: 26, particles: 0, density: 45, speed: 1.0, accent: '#38bdf8', bgPreset: 'ocean'
    }, window.__customDefaults || {}),
    init(api) { rebuildParticles(api); },
    onResize(api) { rebuildParticles(api); },
    onSettings(api) { rebuildParticles(api); },
    render(ctx, api, t) {
      if (isVideo && vid.readyState >= 2) {
        drawCover(ctx, vid, api.W, api.H);
      } else if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
        drawCover(ctx, bgImg, api.W, api.H);
      } else {
        const cols = BG_PRESETS[api.P.bgPreset] || BG_PRESETS.ocean;
        const g = ctx.createLinearGradient(0, 0, api.W, api.H);
        g.addColorStop(0, cols[0]); g.addColorStop(0.5, cols[1]); g.addColorStop(1, cols[2]);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, api.W, api.H);
      }

      if (Number(api.P.adaptive) !== 0 && api.icons.length) {
        const style = Number(api.P.islandStyle ?? 0);
        const sigma = Math.max(36, Number(api.P.sigma ?? 82));
        const warp = Math.max(0, Number(api.P.warp ?? 26));
        const rad = sigma * 0.65;
        const pad = Math.max(6, (sigma - 52) * 0.28);
        const accent = api.P.accent || '#38bdf8';

        for (let idx = 0; idx < api.icons.length; idx++) {
          const ic = api.icons[idx];
          const cx = ic.x + ic.w / 2, cy = ic.y + ic.h / 2;
          ctx.save();
          if (style === 0) {
            const rx = ic.x - pad, ry = ic.y - pad * 0.8, rw = ic.w + pad * 2, rh = ic.h + pad * 1.6;
            const cr = Math.min(28, 12 + warp * 0.22);
            ctx.fillStyle = 'rgba(255,255,255,0.19)';
            ctx.strokeStyle = 'rgba(255,255,255,0.54)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(rx, ry, rw, rh, cr) : ctx.rect(rx, ry, rw, rh);
            ctx.fill(); ctx.stroke();
          } else if (style === 1) {
            ctx.fillStyle = 'rgba(56,210,208,0.38)';
            drawOrganicBlob(ctx, cx, cy, rad * 1.16, warp, idx * 1.7, t);
            ctx.fill();
            ctx.fillStyle = 'rgba(248,236,212,0.92)';
            drawOrganicBlob(ctx, cx, cy, rad * 0.88, warp, idx * 1.7 + 0.5, t);
            ctx.fill();
          } else if (style === 2) {
            ctx.fillStyle = 'rgba(255,255,255,0.88)';
            ctx.beginPath(); ctx.arc(cx, cy, rad * 0.78, 0, 6.28); ctx.fill();
            const wob = 0.34 + warp * 0.003;
            for (let j = 0; j < 4; j++) {
              const a = j * 1.57 + Math.sin(t + j + idx) * 0.12;
              ctx.beginPath(); ctx.arc(cx + Math.cos(a) * rad * wob, cy + Math.sin(a) * rad * wob * 0.85, rad * 0.56, 0, 6.28); ctx.fill();
            }
          } else if (style === 3) {
            const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, rad * 1.25);
            g.addColorStop(0, 'rgba(15,23,42,0.58)');
            g.addColorStop(1, 'rgba(15,23,42,0)');
            ctx.fillStyle = g;
            drawOrganicBlob(ctx, cx, cy, rad * 1.25, warp, idx, t);
            ctx.fill();
          } else {
            const rx = ic.x - pad, ry = ic.y - pad * 0.75, rw = ic.w + pad * 2, rh = ic.h + pad * 1.5;
            const cr = Math.min(22, 6 + warp * 0.2);
            ctx.fillStyle = 'rgba(10,15,28,0.64)';
            ctx.strokeStyle = accent;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(rx, ry, rw, rh, cr) : ctx.rect(rx, ry, rw, rh);
            ctx.fill(); ctx.stroke();
          }
          ctx.restore();
        }
      }

      const kind = Number(api.P.particles ?? 0);
      const spMul = Number(api.P.speed ?? 1.0);
      if (kind < 5) {
        for (const p of particles) {
          ctx.save();
          if (kind === 0) {
            p.x = wrapCoord(p.x + Math.sin(t * 0.8 + p.ph) * 0.6 * spMul, api.W);
            p.y = wrapCoord(p.y + Math.cos(t * 0.7 + p.ph) * 0.5 * spMul, api.H);
            const a = 0.3 + 0.7 * Math.abs(Math.sin(t * 2 + p.ph));
            ctx.fillStyle = `rgba(253,224,71,${a.toFixed(2)})`;
            ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.28); ctx.fill();
          } else if (kind === 1) {
            p.y = wrapCoord(p.y + p.sp * spMul, api.H + 12);
            p.x = wrapCoord(p.x + Math.sin(t + p.ph) * 0.5, api.W);
            ctx.fillStyle = 'rgba(255,255,255,0.88)';
            ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.85, 0, 6.28); ctx.fill();
          } else if (kind === 2) {
            p.y = wrapCoord(p.y + p.sp * 0.9 * spMul, api.H + 16);
            p.x = wrapCoord(p.x + 0.6 * spMul + Math.sin(t * 1.4 + p.ph) * 0.7, api.W);
            ctx.translate(p.x, p.y); ctx.rotate(t + p.ph);
            ctx.fillStyle = 'rgba(251,182,206,0.88)';
            ctx.beginPath(); ctx.ellipse(0, 0, p.r * 1.4, p.r * 0.75, 0, 0, 6.28); ctx.fill();
          } else if (kind === 3) {
            p.y = wrapCoord(p.y + p.sp * 6.5 * spMul, api.H + 24);
            p.x = wrapCoord(p.x + 1.1 * spMul, api.W);
            ctx.strokeStyle = 'rgba(200,230,255,0.45)'; ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - 2, p.y - 12); ctx.stroke();
          } else if (kind === 4) {
            const tw = 0.25 + 0.75 * Math.abs(Math.sin(t * 1.6 + p.ph));
            ctx.fillStyle = `rgba(255,255,255,${tw.toFixed(2)})`;
            ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.6, 0, 6.28); ctx.fill();
          }
          ctx.restore();
        }
      }
      api.drawRipples(ctx, '255,255,255');
    }
  });
})();
