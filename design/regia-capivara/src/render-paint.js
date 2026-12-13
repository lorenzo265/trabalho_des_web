/* render-paint.js: mundo pintado. Pinceladas presas ao corpo (seção 7.2 do plano).
   Cada parte ganha, uma única vez e com semente fixa, sprites no espaço local da parte:
   base (chapado nítido), base suave (subpintura), linhas, pinceladas large, medium, detail e luz.
   A cada quadro os sprites são desenhados em Canvas 2D com a mesma matriz que o rig usa no SVG.
   Nada é sorteado de novo entre quadros (a não ser em reseed(), usado só no controle do teste de tremor). */
(function (G) {
  'use strict';
  const R = G.CapyRig, Mx = G.CapyMachine;
  const S = 2;                       // pixels de sprite por unidade
  const LAY = ['large', 'medium', 'detail'];
  const DENS = { large: 1.1, medium: 3.2, detail: 6.0 };
  const RAD = { large: [5, 7], medium: [2.5, 4], detail: [1, 1.8] };
  const LEN = [2.5, 5];
  const LIMITE = 900;
  const DETAIL_PARTS = new Set(['eye', 'nose', 'pencil', 'mouth', 'eye-happy', 'brow']);
  const SKIP = new Set(['eyelid-top']);  // pálpebra é vetorial (escala de fechamento e recorte no olho)
  const SCENE = {
    estudo: { cores: ['#ef8a6b', '#f2b75f', '#9b76b9', '#f9c46b'], sol: [1, -0.45] },
    foco: { cores: ['#7ea5e6', '#c29af0', '#f3cf7a', '#f6e7b4'], sol: [0.8, 0.6] },
  };
  const LUZ = '#f6d98a', FRIA = '#6f5f9e';

  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  function rgb2hsv(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, mx ? d / mx : 0, mx]; }
  function hsv2rgb(h, s, v) { const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c; let r = 0, g = 0, b = 0; if (h < 60) [r, g, b] = [c, x, 0]; else if (h < 120) [r, g, b] = [x, c, 0]; else if (h < 180) [r, g, b] = [0, c, x]; else if (h < 240) [r, g, b] = [0, x, c]; else if (h < 300) [r, g, b] = [x, 0, c]; else [r, g, b] = [c, 0, x]; return [(r + m) * 255, (g + m) * 255, (b + m) * 255]; }
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const css = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a == null ? 1 : a})`;

  function primsOf(id) {
    return (R.GEO[id] || []).filter((p) => !(p.only) && !(p.k === 'lid' || p.k === 'lash'));
  }
  function drawPrims(ctx, prims, filter) {
    for (const p of prims) {
      if (filter && !filter(p)) continue;
      ctx.save();
      if (p.tf) ctx.transform(p.tf[0], p.tf[1], p.tf[2], p.tf[3], p.tf[4], p.tf[5]);
      const path = p._p || (p._p = new Path2D(p.d));
      ctx.globalAlpha = p.op != null ? p.op : 1;
      if (p.fill) { ctx.fillStyle = p.fill; ctx.fill(path); }
      else { ctx.strokeStyle = p.stroke; ctx.lineWidth = p.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(path); }
      ctx.restore();
    }
  }
  function mk(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }

  function Paint(container, opts) {
    opts = opts || {};
    this.cena = opts.cena || 'estudo';
    this.seed = opts.semente || 7;
    this.canvas = document.createElement('canvas'); this.canvas.className = 'capy-paint'; this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.style.display = 'none';
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.built = false;
    this.stats = null;
  }
  const P = Paint.prototype;

  // máscara e cores de cada parte, no repouso, numa tela de 1 pixel por unidade (com margem)
  P.analyse = function () {
    const W = 300, H = 250, OX = 20, OY = 20;
    const out = {};
    const torsoPath = new Path2D(R.SHAPE.torso);
    for (const part of R.DRAW) {
      if (R.RENDER_ONLY.has(part.id) || SKIP.has(part.id)) continue;
      const prims = primsOf(part.id); if (!prims.length) continue;
      const variants = {};
      for (const p of prims) { const v = p.k === 'white' ? 'white' : (p.v || ''); (variants[v] ||= []).push(p); }
      const info = { id: part.id, variants: {} };
      for (const v in variants) {
        const c = mk(W, H), x = c.getContext('2d');
        x.translate(OX, OY);
        if (variants[v].some((p) => p.clip)) { x.clip(torsoPath); }
        drawPrims(x, variants[v]);
        const img = x.getImageData(0, 0, W, H).data;
        let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, area = 0;
        for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) { const a = img[(yy * W + xx) * 4 + 3]; if (a > 8) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; } if (a > 127) area++; }
        if (x1 < 0) continue;
        info.variants[v] = { prims: variants[v], img, W, H, OX, OY, bbox: [x0 - OX - 5, y0 - OY - 5, x1 - OX + 6, y1 - OY + 6], area, clip: variants[v].some((p) => p.clip) };
      }
      out[part.id] = info;
    }
    return out;
  };

  P.build = function () {
    const t0 = performance.now();
    this.info = this.analyse();
    this.makeStrokes(this.seed);
    this.built = true;
    this.buildMs = performance.now() - t0;
  };

  // gera pinceladas no espaço local de cada parte e pré-renderiza os sprites
  P.makeStrokes = function (seed) {
    const rng = Mx.mulberry32(seed);
    const U = (a, b) => a + (b - a) * rng();
    const scene = SCENE[this.cena] || SCENE.estudo;
    const sceneCols = scene.cores.map(hex);
    const sun = (() => { const [a, b] = scene.sol; const n = Math.hypot(a, b); return [a / n, b / n]; })();
    // contagem planejada e limite de 900
    const plan = [];
    for (const id in this.info) for (const v in this.info[id].variants) {
      const vi = this.info[id].variants[v];
      for (const L of LAY) {
        let n;
        if (L === 'detail') n = DETAIL_PARTS.has(id) ? Math.max(4, DENS.detail * vi.area / 100) : DENS.detail * Math.min(vi.area, borderArea(vi)) / 100;
        else n = DENS[L] * vi.area / 100;
        if (id.startsWith('prop-')) n *= L === 'detail' ? 0.3 : 0.6;
        if (L === 'large' && vi.area < 260) n = 0;                // partes pequenas não levam pincelada larga
        if (L === 'medium' && DETAIL_PARTS.has(id)) n *= 0.35;      // olho, nariz, lápis e boca: forma preservada
        if (L === 'detail') n += lineStrokes(vi);                   // traços finos entram na conta do limite
        plan.push({ id, v, L, n });
      }
    }
    const tot = plan.reduce((s, p) => s + p.n, 0);
    let k = 1; if (tot > LIMITE) { const det = plan.filter((p) => p.L === 'detail').reduce((s, p) => s + p.n, 0); k = Math.max(0.2, (LIMITE - Math.min(det, LIMITE * 0.45)) / (tot - det)); }
    const counts = {}; let total = 0;
    const detTot = plan.filter((q) => q.L === 'detail').reduce((s, q) => s + q.n, 0);
    const kd = Math.min(1, LIMITE * 0.45 / Math.max(1, detTot));
    for (const p of plan) {
      let n = p.L === 'detail' ? p.n * kd : p.n * k;
      n = Math.round(n); counts[p.id + '|' + p.v + '|' + p.L] = n; total += n;
    }
    this.sprites = {};
    let made = 0;
    for (const id in this.info) {
      this.sprites[id] = {};
      for (const v in this.info[id].variants) {
        const vi = this.info[id].variants[v];
        const [bx0, by0, bx1, by1] = vi.bbox; const bw = bx1 - bx0, bh = by1 - by0;
        const sp = { x: bx0, y: by0, w: bw, h: bh, clip: vi.clip };
        const ctxOf = () => { const c = mk(bw * S, bh * S); const x = c.getContext('2d'); x.setTransform(S, 0, 0, S, -bx0 * S, -by0 * S); return [c, x]; };
        // base nítida e linhas
        let [c, x] = ctxOf(); if (vi.clip) x.clip(new Path2D(R.SHAPE.torso)); drawPrims(x, vi.prims, (p) => !!p.fill); sp.base = c;
        if (vi.prims.some((p) => !p.fill)) { [c, x] = ctxOf(); drawPrims(x, vi.prims, (p) => !p.fill); sp.lines = c; }
        // subpintura suave: o chapado com a borda desfeita
        [c, x] = ctxOf(); x.filter = 'blur(' + (0.7 * S) + 'px)'; x.drawImage(sp.base, bx0, by0, bw, bh); x.filter = 'none'; sp.soft = c;
        // máscara dilatada (transbordo de 1,5 unidade)
        const inside = (px, py, dil) => {
          const ix = Math.round(px + vi.OX), iy = Math.round(py + vi.OY);
          if (ix < 1 || iy < 1 || ix >= vi.W - 1 || iy >= vi.H - 1) return false;
          if (!dil) return vi.img[(iy * vi.W + ix) * 4 + 3] > 127;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (vi.img[((iy + dy) * vi.W + ix + dx) * 4 + 3] > 127) return true;
          return false;
        };
        const colorAt = (px, py) => { const ix = Math.round(px + vi.OX), iy = Math.round(py + vi.OY); const i = (iy * vi.W + ix) * 4; return [vi.img[i], vi.img[i + 1], vi.img[i + 2], vi.img[i + 3]]; };
        const grad = (px, py) => { const a = (dx, dy) => { const ix = Math.round(px + vi.OX + dx), iy = Math.round(py + vi.OY + dy); return (ix < 0 || iy < 0 || ix >= vi.W || iy >= vi.H) ? 0 : vi.img[(iy * vi.W + ix) * 4 + 3]; }; return [a(2, 0) - a(-2, 0), a(0, 2) - a(0, -2)]; };
        const nearEdge = (px, py) => { for (const [dx, dy] of [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, -2], [2, -2], [-2, 2]]) if (!inside(px + dx, py + dy)) return true; return false; };
        const dirAt = (px, py, edge) => {
          if (id === 'pencil') return -24 * Math.PI / 180;
          if (id.startsWith('leg')) return Math.PI / 2 + U(-0.15, 0.15);
          if (edge) { const g = grad(px, py); if (Math.hypot(g[0], g[1]) > 20) return Math.atan2(g[1], g[0]) + Math.PI / 2; }
          if (id === 'haunch') return Math.atan2(py - 150, px - 66);
          if (id === 'torso') return 0.06 + (px - 90) * -0.0012 + U(-0.12, 0.12);
          if (id === 'head') return 0.16 + U(-0.15, 0.15);
          if (id === 'muzzle') return 0.05 + U(-0.12, 0.12);
          return U(-0.25, 0.25);
        };
        const strokeColor = (base, L) => {
          let [h, s2, vv] = rgb2hsv(base[0], base[1], base[2]);
          h = (h + U(-6, 6) + 360) % 360; vv = Math.max(0, Math.min(1, vv * (1 + U(-0.08, 0.08))));
          let c2 = hsv2rgb(h, s2, vv);
          if (L !== 'detail' && rng() < 0.12) c2 = mix(c2, sceneCols[Math.floor(rng() * sceneCols.length)], 0.3);
          return c2;
        };
        const drawStroke = (x2, cx, cy, ang, len, r, col, alpha) => {
          const ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux, bend = r * U(-0.6, 0.6);
          const N = 8, left = [], right = [];
          for (let i = 0; i <= N; i++) {
            const s = i / N, t = s - 0.5;
            const px = cx + ux * t * len + nx * bend * (1 - 4 * t * t), py = cy + uy * t * len + ny * bend * (1 - 4 * t * t);
            const w = r * (0.32 + 0.68 * Math.pow(Math.sin(Math.PI * Math.min(0.98, Math.max(0.02, s))), 0.7));
            left.push([px + nx * w, py + ny * w]); right.push([px - nx * w, py - ny * w]);
          }
          x2.beginPath(); x2.moveTo(left[0][0], left[0][1]);
          for (const p of left) x2.lineTo(p[0], p[1]);
          for (let i = right.length - 1; i >= 0; i--) x2.lineTo(right[i][0], right[i][1]);
          x2.closePath(); x2.fillStyle = css(col, alpha); x2.fill();
          if (r >= 2.4) { // cerdas
            for (let j = 0; j < 2; j++) {
              const off = U(-0.55, 0.55) * r, dv = U(-0.07, 0.07);
              x2.beginPath();
              for (let i = 0; i <= N; i++) { const t = i / N - 0.5; const px = cx + ux * t * len * 0.9 + nx * (bend * (1 - 4 * t * t) + off), py = cy + uy * t * len * 0.9 + ny * (bend * (1 - 4 * t * t) + off); if (i) x2.lineTo(px, py); else x2.moveTo(px, py); }
              x2.strokeStyle = css(col.map((q) => Math.max(0, Math.min(255, q * (1 + dv)))), 0.55); x2.lineWidth = Math.max(0.35, r / 4); x2.lineCap = 'round'; x2.stroke();
            }
          }
        };
        for (const L of LAY) {
          let n = counts[id + '|' + v + '|' + L] || 0;
          if (L === 'detail') n = Math.max(0, n - Math.round(lineStrokes(vi) * kd));
          [c, x] = ctxOf();
          let placed = 0, tries = 0;
          while (placed < n && tries < n * 40) {
            tries++;
            const px = U(bx0, bx1), py = U(by0, by1);
            if (!inside(px, py)) continue;
            const edge = nearEdge(px, py);
            if (L === 'detail' && !DETAIL_PARTS.has(id) && !edge) continue;
            const r = U(RAD[L][0], RAD[L][1]) * (vi.area < 120 ? 0.55 : 1);
            let len = U(LEN[0], LEN[1]) * r; const ang = dirAt(px, py, edge);
            const col0 = colorAt(px, py); if (col0[3] < 100) continue;
            // transbordo de no máximo 1,5 unidade: pontas e lados dentro da máscara dilatada
            let ok = false;
            for (let a = 0; a < 3 && !ok; a++) {
              const ex = Math.cos(ang) * len / 2, ey = Math.sin(ang) * len / 2, sx = -Math.sin(ang) * r * 0.7, sy = Math.cos(ang) * r * 0.7;
              ok = inside(px + ex, py + ey, true) && inside(px - ex, py - ey, true) && inside(px + sx, py + sy, true) && inside(px - sx, py - sy, true);
              if (!ok) len *= 0.6;
            }
            if (!ok) continue;
            drawStroke(x, px, py, ang, len, r, strokeColor(col0, L), L === 'large' ? 0.82 : L === 'medium' ? 0.86 : 0.92);
            placed++;
          }
          // linhas finas (boca, sobrancelha, dedos, narinas, arco do olho feliz) viram pinceladas de detalhe ao longo do traço
          if (L === 'detail') for (const p of vi.prims) {
            if (p.fill || (p.op != null && p.op < 0.6)) continue;
            const pe = document.createElementNS('http://www.w3.org/2000/svg', 'path'); pe.setAttribute('d', p.d);
            const tot2 = pe.getTotalLength(); const col = hex(p.stroke);
            const step = LINE_STEP / Math.max(0.2, kd);
            for (let s = 0; s <= tot2; s += step) {
              const a1 = pe.getPointAtLength(Math.max(0, s - 0.5)), a2 = pe.getPointAtLength(Math.min(tot2, s + 0.5)), m = pe.getPointAtLength(s);
              let mx = m.x, my = m.y; const ang = Math.atan2(a2.y - a1.y, a2.x - a1.x);
              if (p.tf) { const q = R.apply(p.tf, mx, my); mx = q[0]; my = q[1]; }
              drawStroke(x, mx + U(-0.2, 0.2), my + U(-0.2, 0.2), ang + U(-0.15, 0.15), p.w * U(1.3, 1.9), p.w * 0.5 * U(0.85, 1.05), strokeColor(col, 'detail'), 0.95);
              placed++;
            }
          }
          sp[L] = c; made += placed;
        }
        // luz da cena: quente do lado do sol, fria do lado oposto (35% de sombra fria)
        [c, x] = ctxOf();
        const cxm = (bx0 + bx1) / 2, cym = (by0 + by1) / 2, ext = Math.max(bw, bh) / 2;
        const nl = Math.round(0.9 * vi.area / 100 * (id.startsWith('prop-') ? 0.3 : 1));
        let pl = 0, tr = 0;
        while (pl < nl && tr < nl * 30) {
          tr++;
          const px = U(bx0, bx1), py = U(by0, by1); if (!inside(px, py)) continue;
          const d = ((px - cxm) * sun[0] + (py - cym) * sun[1]) / ext;
          const col0 = colorAt(px, py); if (col0[3] < 100) continue;
          const r = U(2.6, 4.2) * (vi.area < 120 ? 0.5 : 1); const ang = dirAt(px, py, nearEdge(px, py));
          if (d > 0.35) drawStroke(x, px, py, ang, U(2.5, 4) * r, r, mix(col0, hex(LUZ), U(0.3, 0.5)), 0.42);
          else if (d < -0.35) drawStroke(x, px, py, ang, U(2.5, 4) * r, r, mix(col0, hex(FRIA), 0.35), 0.45);
          else continue;
          pl++;
        }
        sp.light = c;
        this.sprites[id][v] = sp;
      }
    }
    this.stats = { pinceladas: made, planejadas: total, limite: LIMITE, semente: seed, ms: 0 };
    return this.stats;
  };
  const LINE_STEP = 1.6;
  function lineStrokes(vi) { let n = 0; for (const p of vi.prims) if (!p.fill && !(p.op != null && p.op < 0.6)) { const pe = document.createElementNS('http://www.w3.org/2000/svg', 'path'); pe.setAttribute('d', p.d); n += Math.floor(pe.getTotalLength() / LINE_STEP) + 1; } return n; }
  function borderArea(vi) { // área aproximada da faixa de 3 unidades junto à borda
    const per = 2 * ((vi.bbox[2] - vi.bbox[0]) + (vi.bbox[3] - vi.bbox[1]));
    return per * 3 * 0.8;
  }

  P.reseed = function (seed) { this.makeStrokes(seed); };
  P.hide = function () { this.canvas.style.display = 'none'; };
  P.memory = function () {
    let b = 0; for (const id in this.sprites) for (const v in this.sprites[id]) for (const k of ['base', 'lines', 'soft', 'large', 'medium', 'detail', 'light']) { const c = this.sprites[id][v][k]; if (c) b += c.width * c.height * 4; }
    return b;
  };

  P.render = function (frame) {
    if (!this.built) this.build();
    const cv = this.canvas;
    cv.style.display = '';
    const rect = cv.getBoundingClientRect();
    const dpr = G.devicePixelRatio || 1;
    const W = Math.round((rect.width || 338) * dpr), H = Math.round((rect.height || 273) * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const ctx = this.ctx, k = W / 260;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'medium';
    const L = frame.layers, pose = frame.pose;
    const { W: Wm, A } = R.world(pose);
    const flat = L['layer-flat-outline'], lay = { large: L['layer-strokes-large'], medium: L['layer-strokes-medium'], detail: L['layer-strokes-detail'] }, light = L['layer-light'];
    const paintAmt = Math.max(lay.large, lay.medium, lay.detail);
    let calls = 0;
    for (const part of R.DRAW) {
      const id = part.id; if (R.RENDER_ONLY.has(id)) continue;
      const a = A[id]; if (a < 0.002) continue;
      const M = Wm[id];
      ctx.setTransform(k * M[0], k * M[1], k * M[2], k * M[3], k * M[4], k * M[5]);
      if (id === 'eyelid-top') { this.drawLid(ctx, pose, Wm, k, a); continue; }
      const sps = this.sprites[id]; if (!sps) continue;
      for (const v in sps) {
        let w = 1;
        if (id === 'mouth') w = frame.face.mouthW[v] || 0;
        else if (id === 'prop-mark') w = v === frame.mark ? 1 : 0;
        else if (v === 'white') w = frame.face.white || 0;
        const av = a * w; if (av < 0.002) continue;
        const sp = sps[v];
        const d = (img, al) => { if (!img || al < 0.002) return; ctx.globalAlpha = Math.min(1, al); ctx.drawImage(img, sp.x, sp.y, sp.w, sp.h); calls++; };
        // base nítida no plano, subpintura suave no pintado; olho, nariz, lápis e boca mantêm a base nítida
        const keep = DETAIL_PARTS.has(id);
        // subpintura por baixo (já opaca com 1/3 da tinta) e base nítida saindo por cima: nunca fica translúcida
        if (!keep) d(sp.soft, av * Math.min(1, paintAmt * 3));
        d(sp.base, av * (keep ? 1 : 1 - paintAmt));
        d(sp.lines, av * flat);
        d(sp.large, av * lay.large); d(sp.medium, av * lay.medium); d(sp.detail, av * lay.detail);
        d(sp.light, av * light);
      }
    }
    ctx.globalAlpha = 1;
    this.lastCalls = calls;
  };

  // pálpebra: vetorial, recortada no disco do olho, fração de fechamento como escala vertical
  P.drawLid = function (ctx, pose, Wm, k, a) {
    const lid = Math.max(0, Math.min(1, pose['eyelid-top'].sy));
    const lidP = this._lid || (this._lid = new Path2D(R.GEO['eyelid-top'][0].d));
    const lashP = this._lash || (this._lash = new Path2D(R.GEO['eyelid-top'][1].d));
    const eyeP = this._eye || (this._eye = new Path2D(R.EYE_CLIP));
    ctx.save();
    const E = Wm.eye; ctx.setTransform(k * E[0], k * E[1], k * E[2], k * E[3], k * E[4], k * E[5]); ctx.clip(eyeP);
    const Lm = Wm['eyelid-top']; ctx.setTransform(k * Lm[0], k * Lm[1], k * Lm[2], k * Lm[3], k * Lm[4], k * Lm[5]);
    ctx.transform(1, 0, 0, lid, 0, 89.5 * (1 - lid));
    ctx.globalAlpha = a; ctx.fillStyle = R.PAL.pelo; ctx.fill(lidP);
    ctx.restore();
    const v = Math.max(0, Math.min(1, (lid - 0.72) / 0.24));
    if (v > 0.002) { ctx.globalAlpha = a * v; ctx.strokeStyle = R.PAL.olho; ctx.lineWidth = 1.9; ctx.lineCap = 'round'; ctx.stroke(lashP); ctx.globalAlpha = 1; }
  };

  G.CapyPaint = Paint;
})(window);
