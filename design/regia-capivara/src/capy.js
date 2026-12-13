/* capy.js: API pública da Régia.
   capy.mount(el, {mundo, tamanho, semente, relogio, reduzido, tema, cena})
   capy.send(evento, payload) · capy.set(entrada, valor) · capy.fire(gatilho) · capy.on(estado|'*', fn)
   capy.get(entrada) · capy.state(camada) · capy.clock('manual'|'real') · capy.tick(ms) · capy.seek(clipe, t) · capy.freeze(b)
   capy.debug.pose() · capy.debug.manifest() · capy.debug.frames(clipe, n) */
(function (G) {
  'use strict';
  const D = G.CAPY_DATA, R = G.CapyRig, Mx = G.CapyMachine, Dir = G.CapyDirector;
  const FACE_PARTS = new Set(['eye', 'eye-happy', 'eyelid-top', 'brow', 'cheek', 'mouth', 'nose', 'ear', 'ear-far', 'muzzle']);
  const STATE_LABEL = {
    idle: 'em repouso', studying: 'estudando junto', reading: 'lendo junto', thinking: 'pensando', sleeping: 'dormindo',
    focus: 'no modo foco, respirando devagar', carrying: 'carregando livros', offline: 'esperando a conexão',
  };

  function Capy() {
    this.listeners = [];
    this.mode = 'real'; this.frozen = false; this.speed = 1;
    this.size = 260; this.mounted = false;
  }
  const P = Capy.prototype;

  P.mount = function (el, opts) {
    opts = Object.assign({ mundo: 'plano', tamanho: 260, semente: 1, relogio: 'real', reduzido: null, tema: 'claro', cena: 'estudo' }, opts || {});
    this.opts = opts;
    const m = this.machine = new Mx({ semente: opts.semente });
    const stage = this.stage = document.createElement('div');
    stage.className = 'capy-stage'; stage.dataset.tema = opts.tema;
    stage.innerHTML = '<div class="capy-flatbg" aria-hidden="true"></div>';
    el.appendChild(stage);
    // cenário pintado (WebGL nível 1, reserva R3)
    this.scene = G.CapyScene ? new G.CapyScene(stage, { cena: opts.cena, semente: opts.semente, now: () => this.machine.now }) : null;
    // personagem
    const box = this.box = document.createElement('div');
    box.className = 'capy-char'; box.setAttribute('role', 'img');
    stage.appendChild(box);
    this.svg = new G.CapySvg(box, { decorativa: true });
    this.paint = G.CapyPaint ? new G.CapyPaint(box, { semente: 7, cena: opts.cena }) : null;
    this.hit = document.createElement('button');
    this.hit.type = 'button'; this.hit.className = 'capy-hit'; this.hit.setAttribute('data-touch', '');
    this.hit.setAttribute('aria-label', 'Tocar na Régia');
    this.hit.addEventListener('click', () => this.send('capy.tap'));
    box.appendChild(this.hit);
    // avatar (tamanhos pequenos)
    this.avatarBox = document.createElement('div'); this.avatarBox.className = 'capy-avatar'; this.avatarBox.hidden = true;
    this.avatarBox.setAttribute('role', 'img'); stage.appendChild(this.avatarBox);
    this.avatars = {};
    // balão
    this.bubble = new G.CapyBubble(stage, () => this.machine.now);
    this.director = new Dir(m, { semente: opts.semente, bubble: (txt) => this.bubble.show(txt) });
    // troca suave (movimento reduzido): instantâneo da imagem anterior some em 200 ms
    m.on('troca', () => this.crossfade());
    m.on('*', (e) => { for (const fn of this.listeners) if (fn.name === '*' || fn.name === e.para || fn.name === e.de) fn.fn(e); });
    m.on('corpo', () => this.updateLabel());
    // movimento reduzido: preferência do sistema ou parâmetro
    const mq = G.matchMedia ? G.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const rm = opts.reduzido != null ? !!opts.reduzido : !!(mq && mq.matches);
    m.set('reducedMotion', rm);
    if (mq && opts.reduzido == null && mq.addEventListener) mq.addEventListener('change', (e) => m.set('reducedMotion', e.matches));
    if (opts.mundo === 'pintado') { m.set('isPainted', true); m.world = { state: 'world-painted', clip: null, start: 0, waiting: false, rm: false }; }
    this.setSize(opts.tamanho);
    this.clock(opts.relogio);
    this.updateLabel();
    this.mounted = true;
    this.render();
    const loop = (ts) => {
      if (this.mode === 'real' && !this.frozen) {
        const dt = this.lastTs == null ? 16.667 : Math.min(100, ts - this.lastTs);
        this.step(dt * this.speed);
        this.render();
      }
      this.lastTs = ts;
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
    return this;
  };

  P.step = function (ms) {
    let left = ms;
    while (left > 1e-9) {
      const s = Math.min(left, 16.6667);
      this.machine.advance(s); this.director.update(); this.bubble.update();
      left -= s;
    }
  };

  P.updateLabel = function () {
    if (!this.box) return;
    const st = this.machine.body.state;
    const txt = 'Régia, a capivara do EduMind, ' + (STATE_LABEL[st] || 'reagindo');
    this.box.setAttribute('aria-label', txt);
    this.avatarBox.setAttribute('aria-label', 'Régia, a capivara do EduMind');
  };

  P.crossfade = function () {
    if (!this.box || this.avatarMode) return;
    const painted = this.machine.world.state !== 'world-flat';
    let snap;
    if (painted && this.paint) { snap = document.createElement('canvas'); snap.width = this.paint.canvas.width; snap.height = this.paint.canvas.height; snap.getContext('2d').drawImage(this.paint.canvas, 0, 0); }
    else snap = this.svg.svg.cloneNode(true);
    snap.classList.add('capy-snap'); snap.setAttribute('aria-hidden', 'true');
    this.box.appendChild(snap);
    snap.getBoundingClientRect();
    requestAnimationFrame(() => { snap.style.opacity = '0'; });
    setTimeout(() => snap.remove(), 260);
  };

  P.render = function () {
    const f = this.machine.frame();
    this.lastFrame = f;
    if (this.avatarMode) {
      const pose = R.restPose();
      for (const k of FACE_PARTS) pose[k] = f.pose[k];
      for (const k in pose) if (k.startsWith('prop-')) pose[k].a = 0;
      this.avatar.render({ pose, face: f.face, mark: f.mark, layers: f.layers });
      return f;
    }
    const L = f.layers;
    const flat = this.machine.world.state === 'world-flat' && !this.machine.world.clip;
    // cenário
    if (this.scene) this.scene.render(L['scene-wipe'], f.wipeRm, this.machine.inputs.isFocus);
    // personagem: plano em SVG; pintado (e transições) em Canvas 2D com a mesma pose
    if (flat || !this.paint) { this.svg.svg.style.display = ''; if (this.paint) this.paint.hide(); this.svg.render(f); }
    else { this.svg.svg.style.display = 'none'; this.paint.render(f); }
    // modo foco: 78% da escala na cena
    const sc = this.machine.inputs.isFocus ? 0.78 : 1;
    if (this._sc !== sc) { this._sc = sc; this.box.style.transform = sc === 1 ? '' : `scale(${sc})`; }
    for (const fn of this.frameHooks || []) fn(f);
    return f;
  };

  P.setSize = function (px) {
    this.size = px = Number(px);
    this.avatarMode = px < 260;
    this.machine.avatarMode = this.avatarMode;
    this.box.hidden = this.avatarMode;
    this.avatarBox.hidden = !this.avatarMode;
    if (this.avatarMode) {
      const lod = px <= 28 ? 'p28' : px <= 44 ? 'p44' : 'full';
      if (!this.avatars[lod]) { this.avatars[lod] = new G.CapySvg(this.avatarBox, { lod, viewBox: R.BUSTO, decorativa: true, idPrefix: false }); }
      for (const k in this.avatars) this.avatars[k].svg.style.display = k === lod ? '' : 'none';
      this.avatar = this.avatars[lod];
      this.avatarBox.style.width = this.avatarBox.style.height = px + 'px';
    }
    if (this.mounted) this.render();
  };

  // ---------- API ----------
  P.send = function (ev, payload) { const r = this.director.send(ev, payload); if (this.mode === 'manual') this.render(); return r; };
  P.set = function (k, v) {
    if (k === 'isQuiet') { this.director.quietManual = !!v; }
    this.machine.set(k, v); if (this.mode === 'manual') this.render();
  };
  P.fire = function (trig, opts) { const r = this.machine.fire(trig, Object.assign({ prio: 4, interrupt: true }, opts || {})); if (this.mode === 'manual') this.render(); return r; };
  P.on = function (name, fn) { const h = { name, fn }; this.listeners.push(h); return () => { this.listeners.splice(this.listeners.indexOf(h), 1); }; };
  P.get = function (k) { return this.machine.inputs[k]; };
  P.state = function (camada) {
    const m = this.machine;
    const s = { mundo: m.world.state, corpo: m.body.state, rosto: 'face-' + m.face.id, aderecos: m.prop, micro: m.micro ? 'micro-' + m.micro.clip : (m.blink ? 'micro-blink' : 'micro-off') };
    return camada ? s[camada] : s;
  };
  P.clock = function (mode) { this.mode = mode === 'manual' ? 'manual' : 'real'; this.lastTs = null; return this.mode; };
  P.tick = function (ms) { this.step(ms == null ? 16.667 : ms); return this.render(); };
  P.seek = function (clip, t) { this.machine.seek(clip, t || 0); return this.render(); };
  P.freeze = function (b) { this.frozen = !!b; this.lastTs = null; };
  P.theme = function (t) { this.stage.dataset.tema = t; };

  P.debug = {};
  Capy.prototype.makeDebug = function () {
    const self = this;
    return {
      pose: () => Mx.copyPose(self.lastFrame ? self.lastFrame.pose : self.machine.frame().pose),
      frame: () => self.lastFrame,
      manifest: () => self.machine.manifest(),
      machine: () => self.machine,
      director: () => self.director,
      log: () => self.machine.log.slice(),
      // pontos de mundo (cantos da caixa de cada parte) para medir deslocamento real (A05)
      points: () => {
        const { W, A } = R.world(self.lastFrame.pose); const out = {};
        for (const p of R.PARTS) { if (R.RENDER_ONLY.has(p.id) || !BOX[p.id]) continue; const b = BOX[p.id]; out[p.id] = { a: A[p.id], pts: [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]].map(([x, y]) => R.apply(W[p.id], x, y)) }; }
        return out;
      },
      // quadros de um clipe como PNG (data URL), para o botão Exportar quadros
      frames: async (clip, n) => {
        const c = Mx.CLIPS[clip]; n = n || 8; const urls = [];
        for (let i = 0; i < n; i++) {
          const t = Math.round(c.dur * i / (n - 1 || 1));
          self.seek(clip, Math.min(t, c.dur - 1));
          urls.push(await svgToPng(self.svg.svg, 520, 420));
        }
        return urls;
      },
    };
  };
  // caixas de cada parte no repouso, para debug.points (calculadas uma vez a partir dos números dos caminhos)
  const BOX = {};
  for (const id in R.GEO) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const pr of R.GEO[id]) {
      if (pr.tf || /a/i.test(pr.d)) continue;
      const nums = pr.d.match(/-?\d+(\.\d+)?/g).map(Number);
      for (let i = 0; i + 1 < nums.length; i += 2) { x0 = Math.min(x0, nums[i]); x1 = Math.max(x1, nums[i]); y0 = Math.min(y0, nums[i + 1]); y1 = Math.max(y1, nums[i + 1]); }
    }
    if (x0 < 1e9) BOX[id] = [x0, y0, x1, y1];
  }
  BOX.ear = [148, 73, 157, 81]; BOX['ear-far'] = [163, 74, 170, 81]; BOX.eye = [171.5, 89.5, 180.5, 98.5]; BOX.cheek = [170, 111.5, 180.4, 118.5];
  BOX.pencil = [136, 72, 168, 92]; BOX.shadow = [44, 184, 200, 195];

  async function svgToPng(svg, w, h) {
    const clone = svg.cloneNode(true); clone.setAttribute('width', w); clone.setAttribute('height', h);
    const xml = new XMLSerializer().serializeToString(clone);
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml); await img.decode();
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const cx = cv.getContext('2d');
    cx.fillStyle = getComputedStyle(document.querySelector('.capy-stage')).getPropertyValue('--capy-fundo') || '#fbfaf6'; cx.fillRect(0, 0, w, h);
    cx.drawImage(img, 0, 0, w, h); return cv.toDataURL('image/png');
  }

  function create() { const c = new Capy(); c.debug = c.makeDebug(); return c; }
  G.Capy = Capy; G.capy = create(); G.createCapy = create;
})(window);
