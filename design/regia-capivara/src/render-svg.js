/* render-svg.js: mundo plano. Um <g id="capy-<parte>"> por parte, com data-pivot, na ordem de desenho.
   Cada grupo recebe a matriz de mundo calculada a partir da pose (mesma matriz do render pintado). */
(function (G) {
  'use strict';
  const R = G.CapyRig;
  const NS = 'http://www.w3.org/2000/svg';
  let UID = 0;

  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  const mstr = (M) => `matrix(${M[0].toFixed(5)},${M[1].toFixed(5)},${M[2].toFixed(5)},${M[3].toFixed(5)},${M[4].toFixed(3)},${M[5].toFixed(3)})`;

  function visibleAt(prim, lod) {
    if (prim.only && prim.only !== lod) return false;
    if (prim.not && prim.not === lod) return false;
    if (prim.lod && prim.lod.includes(lod)) return false;
    if (lod === 'p28' && prim.lod && prim.lod.includes('p44')) return false;
    return true;
  }
  function strokeW(prim, part, lod) {
    if (part === 'mouth' && prim.stroke) return lod === 'p28' ? 3 : lod === 'p44' ? 2.6 : prim.w;
    return prim.w;
  }

  function SvgCapy(container, opts) {
    opts = opts || {};
    this.lod = opts.lod || 'full';
    const uid = 'c' + (++UID);
    this.uid = uid;
    const vb = opts.viewBox || [0, 0, 260, 210];
    const svg = el('svg', { xmlns: NS, viewBox: vb.join(' '), class: 'capy-svg', role: 'img', 'aria-label': opts.label || 'Régia, a capivara do EduMind' });
    if (opts.decorativa) { svg.removeAttribute('role'); svg.removeAttribute('aria-label'); svg.setAttribute('aria-hidden', 'true'); }
    this.svg = svg;
    const defs = el('defs', {}, svg);
    this.groups = {}; this.variants = {}; this.clips = []; this.special = {};
    for (const part of R.DRAW) {
      const g = el('g', { id: opts.idPrefix === false ? null : 'capy-' + part.id, 'data-part': part.id, 'data-pivot': part.px + ',' + part.py }, svg);
      this.groups[part.id] = g;
      const prims = R.GEO[part.id] || [];
      for (const prim of prims) {
        if (!visibleAt(prim, this.lod)) continue;
        let parent = g;
        if (prim.v) {
          const key = part.id + ':' + prim.v;
          if (!this.variants[key]) this.variants[key] = el('g', { 'data-v': prim.v }, g);
          parent = this.variants[key];
        }
        if (prim.clip || prim.k === 'lid') {
          // recorte: barriga e coxa no tronco; pálpebra no disco do olho
          const cid = uid + '-clip-' + part.id + '-' + this.clips.length;
          const cp = el('clipPath', { id: cid, clipPathUnits: 'userSpaceOnUse' }, defs);
          const src = prim.k === 'lid' ? 'eye' : prim.clip;
          const cpath = el('path', { d: prim.k === 'lid' ? R.EYE_CLIP : R.SHAPE[src] }, cp);
          this.clips.push({ part: part.id, src, path: cpath });
          parent = el('g', { 'clip-path': `url(#${cid})` }, parent);
        }
        const attrs = { d: prim.d };
        if (prim.fill) { attrs.fill = prim.fill; }
        else { attrs.fill = 'none'; attrs.stroke = prim.stroke; attrs['stroke-width'] = strokeW(prim, part.id, this.lod); attrs['stroke-linecap'] = 'round'; attrs['stroke-linejoin'] = 'round'; }
        if (prim.op != null) attrs.opacity = prim.op;
        if (prim.tf) attrs.transform = mstr(prim.tf);
        const p = el('path', attrs, parent);
        if (prim.k) this.special[prim.k] = p;
      }
    }
    container.appendChild(svg);
  }

  SvgCapy.prototype.render = function (frame) {
    const pose = Object.assign({}, frame.pose);
    if (this.lod === 'p28') { // olho maior em 28 px (seção 2.7): raio 4.6
      pose.eye = Object.assign({}, pose.eye, { sx: pose.eye.sx * 4.6 / 3.6, sy: pose.eye.sy * 4.6 / 3.6 });
      pose['eye-happy'] = Object.assign({}, pose['eye-happy'], { sx: 1.25, sy: 1.25 });
    }
    const { W, A } = R.world(pose);
    for (const part of R.DRAW) {
      const g = this.groups[part.id];
      if (R.RENDER_ONLY.has(part.id)) { g.setAttribute('transform', mstr(W[part.id])); continue; }
      const a = A[part.id];
      g.setAttribute('transform', mstr(W[part.id]));
      g.setAttribute('opacity', a.toFixed(3));
      g.style.display = a < 0.002 ? 'none' : '';
    }
    // recortes: conteúdo no espaço do grupo que recorta
    for (const c of this.clips) c.path.setAttribute('transform', mstr(R.mul(R.inv(W[c.part]), W[c.src])));
    // pálpebra: fração de fechamento como escala vertical a partir do pivô; cílio do olho fechado
    const lid = Math.max(0, Math.min(1, pose['eyelid-top'].sy));
    if (this.special.lid) this.special.lid.setAttribute('transform', `matrix(1,0,0,${lid.toFixed(4)},0,${(89.5 * (1 - lid)).toFixed(4)})`);
    if (this.special.lash) { const v = Math.max(0, Math.min(1, (lid - 0.72) / 0.24)); this.special.lash.setAttribute('opacity', v.toFixed(3)); }
    if (this.special.white) this.special.white.setAttribute('opacity', (frame.face.white || 0).toFixed(3));
    // variantes da boca e do sinal
    for (const m of R.MOUTHS) { const g = this.variants['mouth:' + m]; if (g) { const w = frame.face.mouthW[m] || 0; g.setAttribute('opacity', w.toFixed(3)); g.style.display = w < 0.002 ? 'none' : ''; } }
    for (const v of ['question', 'exclaim']) { const g = this.variants['prop-mark:' + v]; if (g) g.style.display = frame.mark === v ? '' : 'none'; }
  };

  G.CapySvg = SvgCapy;
})(window);
