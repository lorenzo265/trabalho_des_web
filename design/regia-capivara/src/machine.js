/* machine.js: máquina de estados da Régia (camadas mundo, corpo, rosto, adereços, micro).
   Determinística: o tempo só anda por advance(ms). Sem DOM; roda no navegador e no Node.
   Semântica de mistura: ao trocar de clipe, o relógio do destino começa em 0 e a pose sai de um
   instantâneo da pose atual para a pose viva do destino, com curva ease-in-out (sobreposição).
   A duração da mistura é a do plano ou, se maior, a mínima que respeita A14 (12 graus e 6 unidades
   por quadro a 60 qps). Os dois ajustes estão registrados no relatório. */
(function (G) {
  'use strict';
  const D = G.CAPY_DATA, R = G.CapyRig;

  // ---------- curvas ----------
  function bezierFn(x1, y1, x2, y2) {
    const N = 400, xs = new Float64Array(N + 1), ys = new Float64Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const s = i / N, m = 1 - s;
      xs[i] = 3 * m * m * s * x1 + 3 * m * s * s * x2 + s * s * s;
      ys[i] = 3 * m * m * s * y1 + 3 * m * s * s * y2 + s * s * s;
    }
    return function (u) {
      if (u <= 0) return 0; if (u >= 1) return 1;
      let lo = 0, hi = N;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] < u) lo = mid; else hi = mid; }
      const f = (u - xs[lo]) / ((xs[hi] - xs[lo]) || 1);
      return ys[lo] + (ys[hi] - ys[lo]) * f;
    };
  }
  const CURVE_NAMES = D.curvas.map((c) => c[0]);
  const STEP = CURVE_NAMES.indexOf('step');
  const CURVES = D.curvas.map(([n, v]) => (n === 'step' ? null : bezierFn(v[0], v[1], v[2], v[3])));
  const EASE_IO = CURVES[CURVE_NAMES.indexOf('ease-in-out')];
  const EASE_PEAK = 1.75; // inclinação máxima de ease-in-out (0.42, 0, 0.58, 1), medida: 1.72

  // ---------- clipes ----------
  const CLIPS = {};
  for (const c of D.clipes) {
    CLIPS[c.id] = { id: c.id, dur: c.d, loop: !!c.l, layer: c.c, expr: c.e, prop: c.p, cut: c.k, rm: c.r, tracks: c.t };
  }
  // Complemento documentado (intenção da seção 6.3 que não está no JSON): to-flat pisca em 680 e a cabeça dá um toque.
  CLIPS['to-flat'].tracks = Object.assign({}, CLIPS['to-flat'].tracks, {
    head: [[0, 0, 0, 0, 1, 1, 1, 3], [560, 0, 0, 0, 1, 1, 1, 3], [680, 0, 0, 4, 1, 1, 1, 3], [900, 0, 0, 0, 1, 1, 1, 3]],
    'eyelid-top': [[0, 0, 0, 0, 1, 0.05, 1, 3], [640, 0, 0, 0, 1, 0.05, 1, 3], [700, 0, 0, 0, 1, 1, 1, 1], [800, 0, 0, 0, 1, 0.05, 1, 3]],
  });
  // Ajustes documentados no relatório (divergência de números do JSON, mantendo tempos e intenção):
  // present-proposal: com x 30, y 20, rot 60 o lápis atravessa o olho; ele desliza pelo alto da cabeça
  // e pousa na ponte do focinho, apontando para o cartão. offer-help: y 4 -> 1.5 para não tocar o olho.
  CLIPS['present-proposal'].tracks.pencil = [
    [0, 0, 0, 0, 1, 1, 1, 3], [120, 0, -2, -8, 1, 1, 1, 3], [400, 44, 3.5, 26, 1, 1, 1, 3],
    [480, 46, 3.2, 28, 1, 1, 1, 4], [800, 45, 3.5, 26, 1, 1, 1, 4], [1100, 0, 0, 0, 1, 1, 1, 3]];
  CLIPS['offer-help'].tracks.pencil = CLIPS['offer-help'].tracks.pencil.map((k) => (k[1] > 20 ? [k[0], k[1], 1.5, k[3], k[4], k[5], k[6], k[7]] : k));
  // studying: com a cabeça em repouso mais baixa (rig.js, HEAD_REST), o lápis desce 19 unidades para a ponta
  // tocar a página do livro em vez de furar o chão.
  CLIPS.studying.tracks.pencil = CLIPS.studying.tracks.pencil.map((k) => [k[0], k[1], k[2] - 19, k[3], k[4], k[5], k[6], k[7]]);
  const LOOP_OF_STATE = {}, STATE_OF_LOOP = {};
  for (const [id, camada, clip, loop] of D.estados) {
    if (camada === 'corpo' && loop) { LOOP_OF_STATE[id] = clip; STATE_OF_LOOP[clip] = id; }
  }
  const BASE_ORDER = D.regras.ordem_do_estado_base; // focus, studying, thinking, sleeping, offline, reading, carrying, idle
  const BASE_INPUT = { focus: 'isFocus', studying: 'isStudying', thinking: 'isThinking', sleeping: 'isAsleep', offline: 'isOffline', reading: 'isReading', carrying: 'isCarrying' };
  const TRIGGER_CLIP = {
    greet: 'greet', startle: 'startle', confuse: 'confused', nod: 'nod', shrug: 'shrug-ok', perk: 'perk-up',
    nudge: 'deadline-nudge', offer: 'offer-help', present: 'present-proposal', yawn: 'yawn', sleep: 'fall-asleep',
    wake: 'wake', tap: 'tap-react', carryIn: 'carry-in',
  };
  const MICRO_IDS = ['blink', 'ear-flick', 'look-around', 'sniff', 'pencil-tuck'];
  // durações de mistura vindas de plano.json (transicoes)
  const BLEND_TO = {}; let BLEND_ACT_END = 220, BLEND_WAKE_END = 200;
  for (const [de, para, , ms] of D.transicoes) {
    if (de === '*' && LOOP_OF_STATE[para]) BLEND_TO[para] = ms;
    else if (para.startsWith('act-')) BLEND_TO[para] = Math.max(BLEND_TO[para] ?? 0, ms);
    else if (de === 'act-*' && para === '@base') BLEND_ACT_END = ms;
    else if (de === 'act-wake' && para === '@base') BLEND_WAKE_END = ms;
  }
  BLEND_TO['act-fall-asleep'] = 200; BLEND_TO['act-wake'] = 0;
  const BREATH = new Set(['idle-breathe', 'focus-breathe', 'sleeping']);
  // movimento reduzido: tempo representativo da pose parada de cada loop
  const RM_LOOP_T = { thinking: 1600, sleeping: 1200 };
  // movimento reduzido: reação parada por clipe (texto de eventos[].movimento_reduzido)
  const RM_REACT = {
    greet: { expr: 'happy', ms: 1200 }, nod: { expr: 'soft-smile', ms: 600 },
    confused: { expr: 'confused', ms: 1300, prop: 'prop-mark' }, 'celebrate-small': { expr: 'happy', ms: 800 },
    celebrate: { expr: 'happy-open', ms: 1500, prop: 'prop-confetti', fade: true },
    'deadline-nudge': { expr: 'attentive', ms: 1000, hold: 480 }, 'offer-help': { expr: 'gentle', ms: 1400, hold: 900 },
    'perk-up': { expr: 'curious', ms: 700 }, startle: { expr: 'surprised', ms: 700 },
    'present-proposal': { expr: 'curious', ms: 900, hold: 520 }, 'shrug-ok': { expr: 'soft-smile', ms: 700 },
    yawn: { expr: 'sleepy', ms: 1500 }, 'tap-react': { expr: 'happy', ms: 500 },
    'carry-in': { expr: 'soft-smile', ms: 1000, hold: 2000 },
  };
  const RM_EAR_MAX = 12; // graus: a ponta da orelha anda menos de 2 unidades

  // ---------- amostragem ----------
  function setK(o, k) { o.x = k[1]; o.y = k[2]; o.rot = k[3]; o.sx = k[4]; o.sy = k[5]; o.a = k[6]; return o; }
  function sampleTrack(tr, t, o) {
    const n = tr.length;
    if (n === 1 || t <= tr[0][0]) return setK(o, tr[0]);
    if (t >= tr[n - 1][0]) return setK(o, tr[n - 1]);
    let i = 0; while (i < n - 2 && tr[i + 1][0] <= t) i++;
    const k0 = tr[i], k1 = tr[i + 1];
    if (k1[7] === STEP) return setK(o, k0);
    const e = CURVES[k1[7]]((t - k0[0]) / (k1[0] - k0[0]));
    o.x = k0[1] + (k1[1] - k0[1]) * e; o.y = k0[2] + (k1[2] - k0[2]) * e; o.rot = k0[3] + (k1[3] - k0[3]) * e;
    o.sx = k0[4] + (k1[4] - k0[4]) * e; o.sy = k0[5] + (k1[5] - k0[5]) * e; o.a = k0[6] + (k1[6] - k0[6]) * e;
    return o;
  }
  const CH = ['x', 'y', 'rot', 'sx', 'sy', 'a'];
  function copyPose(P) { const o = {}; for (const k in P) { const v = P[k]; o[k] = { x: v.x, y: v.y, rot: v.rot, sx: v.sx, sy: v.sy, a: v.a }; } return o; }
  function lerpPose(A, B, w) {
    const o = {};
    for (const k in B) {
      const a = A[k] || B[k], b = B[k];
      o[k] = { x: a.x + (b.x - a.x) * w, y: a.y + (b.y - a.y) * w, rot: a.rot + (b.rot - a.rot) * w, sx: a.sx + (b.sx - a.sx) * w, sy: a.sy + (b.sy - a.sy) * w, a: a.a + (b.a - a.a) * w };
    }
    return o;
  }
  const NOT_BODY = new Set(['layer-flat-outline', 'layer-strokes-large', 'layer-strokes-medium', 'layer-strokes-detail', 'layer-light', 'scene-wipe']);
  function poseDistance(A, B) {
    let xy = 0, rot = 0;
    for (const k in B) {
      if (NOT_BODY.has(k)) continue;
      if (A[k] && (A[k].a < 0.01 || B[k].a < 0.01)) continue;
      const a = A[k], b = B[k]; if (!a) continue;
      xy = Math.max(xy, Math.abs(a.x - b.x), Math.abs(a.y - b.y)); rot = Math.max(rot, Math.abs(a.rot - b.rot));
    }
    return { xy, rot };
  }

  // ---------- rosto ----------
  const FACE_NUM = ['lid', 'happy', 'white', 'eyeS', 'cheek', 'brow', 'browRot', 'ear', 'earFar', 'head'];
  function faceParams(id) {
    const e = R.EXPR[id] || R.EXPR.neutral;
    const f = { id, mouthW: {}, mouthS: e.mouthS.slice() };
    for (const k of FACE_NUM) f[k] = e[k];
    for (const m of R.MOUTHS) f.mouthW[m] = m === e.mouth ? 1 : 0;
    return f;
  }
  function lerpFace(A, B, w) {
    const f = { id: B.id, mouthW: {}, mouthS: [A.mouthS[0] + (B.mouthS[0] - A.mouthS[0]) * w, A.mouthS[1] + (B.mouthS[1] - A.mouthS[1]) * w] };
    for (const k of FACE_NUM) f[k] = A[k] + (B[k] - A[k]) * w;
    for (const m of R.MOUTHS) f.mouthW[m] = A.mouthW[m] + (B.mouthW[m] - A.mouthW[m]) * w;
    return f;
  }

  // ---------- gerador com semente ----------
  function mulberry32(a) {
    return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ---------- máquina ----------
  function Machine(opts) {
    opts = opts || {};
    this.inputs = {};
    for (const [id, tipo, padrao] of D.entradas) if (tipo !== 'gatilho') this.inputs[id] = padrao;
    this.now = 0;
    this.listeners = {};
    this.log = [];
    this.face = { cur: faceParams('neutral'), from: null, start: 0, id: 'neutral' };
    this.faceOverride = null;   // reação só de rosto (modo silencioso ou movimento reduzido)
    this.hold = null;           // movimento reduzido: pose parada de uma reação
    this.world = { state: 'world-flat', clip: null, start: 0, waiting: false, rm: false };
    this.micro = null; this.blink = null;
    this.pending = null; this.queue = null;
    this.body = { state: 'idle', clip: 'idle-breathe', start: 0, prio: 0, loop: true, blend: null };
    this.prop = 'prop-none';
    this.lastBody = null;
    this.seekLock = false;
    this.frameCache = null;
  }
  const M = Machine.prototype;

  M.on = function (name, fn) { (this.listeners[name] ||= []).push(fn); return () => { const a = this.listeners[name]; a.splice(a.indexOf(fn), 1); }; };
  M.emit = function (camada, de, para, clipe, extra) {
    const ev = Object.assign({ camada, de, para, clipe: clipe || '', t: Math.round(this.now * 1000) / 1000 }, extra || {});
    this.log.push(ev); if (this.log.length > 4000) this.log.splice(0, 1000);
    for (const k of [para, de, '*']) { const a = this.listeners[k]; if (a) for (const fn of a.slice()) { try { fn(ev); } catch (e) { console.error(e); } } }
    return ev;
  };

  M.set = function (id, v) {
    if (!(id in this.inputs)) { console.warn('entrada desconhecida', id); return; }
    const old = this.inputs[id];
    if (typeof old === 'boolean') v = !!v; else if (typeof old === 'number') v = Number(v);
    if (old === v) return;
    this.inputs[id] = v;
    this.emit('entrada', String(old), String(v), '', { entrada: id });
    if (id === 'reducedMotion') { this.micro = null; this.blink = null; }
  };
  M.get = function (id) { return this.inputs[id]; };

  M.base = function () {
    for (const s of BASE_ORDER) { const inp = BASE_INPUT[s]; if (!inp || this.inputs[inp]) return s; }
    return 'idle';
  };
  M.bodyTime = function () {
    const c = CLIPS[this.body.clip];
    let t = this.now - this.body.start;
    if (c.loop) {
      if (this.inputs.reducedMotion) return RM_LOOP_T[c.id] ?? 0;
      if (BREATH.has(c.id) && this.inputs.energy < 40) t *= 0.8;
      t = ((t % c.dur) + c.dur) % c.dur;
    }
    return t;
  };

  // ---------- rosto atual (com crossfade de 120 ms) ----------
  M.faceTarget = function () {
    if (this.faceOverride) return this.faceOverride.id;
    return CLIPS[this.body.clip].expr || 'neutral';
  };
  M.faceNow = function () {
    const id = this.faceTarget();
    if (id !== this.face.id) {
      const cur = this.face.from ? lerpFace(this.face.from, this.face.cur, EASE_IO(Math.min(1, (this.now - this.face.start) / 120))) : this.face.cur;
      const old = this.face.id;
      this.face = { from: cur, cur: faceParams(id), start: this.now, id };
      this.emit('rosto', 'face-' + old, 'face-' + id, this.body.clip);
    }
    const f = this.face;
    let out = f.cur;
    if (f.from) {
      const w = (this.now - f.start) / 120;
      if (w >= 1) f.from = null; else out = lerpFace(f.from, f.cur, EASE_IO(w));
    }
    if (this.inputs.energy < 40 && out.lid < 0.3 && out.happy < 0.5) { out = Object.assign({}, out, { lid: 0.3 }); }
    return out;
  };

  // pose do corpo para um clipe num tempo (rosto e trilhas; sem micro, sem mundo)
  M.clipPose = function (clipId, t, F) {
    const c = CLIPS[clipId];
    const P = R.restPose();
    const rm = this.inputs.reducedMotion;
    P.eye.sx = P.eye.sy = F.eyeS; P.eye.a = 1 - F.happy; P['eye-happy'].a = F.happy;
    P['eyelid-top'].sy = F.lid; P.brow.a = F.brow; P.brow.rot = F.browRot; P.cheek.a = F.cheek;
    P.ear.rot = rm ? Math.max(-RM_EAR_MAX, Math.min(RM_EAR_MAX, F.ear)) : F.ear;
    P['ear-far'].rot = rm ? Math.max(-RM_EAR_MAX, Math.min(RM_EAR_MAX, F.earFar)) : F.earFar;
    P.mouth.sx = F.mouthS[0]; P.mouth.sy = F.mouthS[1];
    const tr = c.tracks;
    if (!tr.head && !rm) P.head.rot = F.head;
    const o = {};
    for (const part in tr) {
      if (c.layer !== 'corpo') continue;
      sampleTrack(tr[part], t, o);
      const p = P[part];
      p.x = o.x; p.y = o.y; p.rot = o.rot; p.sx = o.sx; p.sy = o.sy; p.a = o.a;
      if (part === 'eye') p.a = o.a * (1 - F.happy);
    }
    if (clipId === 'carry-in') P.root.a *= Math.min(1, t / 260); // entra aparecendo, sem estalo
    return P;
  };

  // ---------- transições do corpo ----------
  // pose do corpo agora (clipe ou pose parada, mais a mistura em curso); sem efeitos colaterais além do rosto
  M.bodyPoseNow = function (F) {
    F = F || this.faceNow();
    if (this.fadeOut) {
      const P = copyPose(this.fadeOut.from); P.root.a *= Math.max(0, 1 - (this.now - this.fadeOut.start) / this.fadeOut.dur); return P;
    }
    const rm = this.inputs.reducedMotion;
    let P = (this.hold && rm) ? this.clipPose(this.hold.clip, this.hold.t, F) : this.clipPose(this.body.clip, this.bodyTime(), F);
    const bl = this.body.blend;
    if (bl && !rm) {
      const w = (this.now - bl.start) / bl.dur;
      if (w < 1) P = lerpPose(bl.from, P, EASE_IO(Math.max(0, w)));
    }
    return P;
  };
  M.currentBodyPose = function () { return this.bodyPoseNow(); };
  M.startClip = function (clipId, opts) {
    opts = opts || {};
    const c = CLIPS[clipId];
    // carry-in começa com ela fora de cena (root x -120): antes, ela some em 160 ms onde está (ajuste registrado)
    if (clipId === 'carry-in' && !opts.noFade && !this.inputs.reducedMotion) {
      this.fadeOut = { start: this.now, dur: 160, from: copyPose(this.bodyPoseNow()), opts: Object.assign({}, opts, { noFade: true, blend: 0 }) };
      return;
    }
    const from = copyPose(this.currentBodyPose());
    const stateId = c.loop ? STATE_OF_LOOP[clipId] : 'act-' + clipId;
    let B = opts.blend ?? (c.loop ? (BLEND_TO[stateId] ?? 260) : (BLEND_TO[stateId] ?? 120));
    const rm = this.inputs.reducedMotion;
    const old = this.body.state;
    this.body = { state: stateId, clip: clipId, start: this.now, prio: c.loop ? 0 : (opts.prio ?? 4), loop: c.loop, blend: null, event: opts.event || '' };
    if (rm) {
      if (old !== stateId) this.emit('troca', old, stateId, clipId);
    } else {
      // mistura adaptativa (A14): nada gira mais de 12 graus nem anda mais de 6 unidades por quadro
      const F = this.faceNow();
      const to = this.clipPose(clipId, 0, F);
      const dist = poseDistance(from, to);
      const need = EASE_PEAK * 16.667 * Math.max(dist.xy / 4.6, dist.rot / 9.2);
      if (need > B && !opts.noFade) B = Math.ceil(need / 10) * 10;
      if (B > 0) this.body.blend = { from, start: this.now, dur: B };
    }
    if (!c.loop) { this.micro = null; this.blink = null; }
    if (old !== stateId) this.emit('corpo', old, stateId, clipId, { mistura: this.body.blend ? this.body.blend.dur : 0, evento: opts.event || '' });
    else this.emit('corpo', old, stateId, clipId, { mistura: this.body.blend ? this.body.blend.dur : 0, reinicio: true, evento: opts.event || '' });
    const prop = c.prop ? c.prop.split(':')[0] : 'prop-none';
    if (prop !== this.prop) { this.emit('aderecos', this.prop, prop, clipId); this.prop = prop; }
  };
  M.goBase = function (blend) {
    const b = this.base();
    this.startClip(LOOP_OF_STATE[b], { blend });
  };

  // ---------- gatilhos ----------
  M.fire = function (trig, opts) {
    opts = opts || {};
    const prio = opts.prio ?? 4, interrupt = opts.interrupt ?? true;
    const I = this.inputs;
    if (trig === 'idleTick') return this.microTick();
    if (trig === 'celebrate') trig = I.celebrateLevel >= 2 ? 'celebrate-big' : 'celebrate-small';
    const asleep = I.isAsleep || this.body.clip === 'fall-asleep';
    if (trig === 'tap' && asleep) trig = 'wake';
    if (trig === 'wake') {
      if (!asleep) return 'ignorado';
      this.set('isAsleep', false);
      if (I.reducedMotion) { this.hold = null; this.goBase(0); return 'troca'; }
      this.queue = null; this.pending = null;
      this.startClip('wake', { prio: 5, blend: 0, event: opts.event });
      return 'iniciado';
    }
    if (asleep) {
      // dormindo, outras reações esperam o despertar na fila
      this.queue = { clip: null, trig, prio, interrupt, expires: this.now + 1500, event: opts.event };
      return 'na-fila';
    }
    if (trig === 'sleep') {
      if (!(this.body.loop && (this.body.state === 'idle' || this.body.state === 'offline'))) return 'ignorado';
      if (I.reducedMotion) { this.set('isAsleep', true); this.goBase(0); return 'troca'; }
      this.startClip('fall-asleep', { prio, event: opts.event });
      return 'iniciado';
    }
    const clipId = trig === 'celebrate-big' ? 'celebrate' : trig === 'celebrate-small' ? 'celebrate-small' : TRIGGER_CLIP[trig];
    if (!clipId) { console.warn('gatilho desconhecido', trig); return 'ignorado'; }
    if (I.reducedMotion) return this.rmReact(clipId, opts);
    if (opts.faceOnly || this.avatarMode) return this.faceOnly(clipId, opts);
    if (this.body.loop) { this.startClip(clipId, { prio, event: opts.event }); return 'iniciado'; }
    const c = CLIPS[this.body.clip];
    if (interrupt && prio >= this.body.prio) {
      if (this.bodyTime() >= c.cut) { this.startClip(clipId, { prio, event: opts.event }); return 'iniciado'; }
      if (!this.pending || prio >= this.pending.prio) this.pending = { clip: clipId, prio, event: opts.event };
      this.emit('fila', '', 'aguardando-corte', clipId, { evento: opts.event || '' });
      return 'aguardando-corte';
    }
    if (!this.queue || prio >= this.queue.prio) {
      this.queue = { clip: clipId, prio, interrupt, expires: this.now + D.regras.fila_validade_ms, event: opts.event };
      this.emit('fila', '', 'na-fila', clipId, { evento: opts.event || '' });
      return 'na-fila';
    }
    this.emit('fila', '', 'descartado', clipId, { evento: opts.event || '' });
    return 'descartado';
  };

  // reação só de rosto: expressão do clipe pelo tempo do clipe (modo silencioso, prioridade 4)
  M.faceOnly = function (clipId, opts) {
    const c = CLIPS[clipId];
    const ms = Math.max(500, Math.min(1500, c.dur));
    this.faceOverride = { id: c.expr || 'neutral', until: this.now + ms, clip: clipId };
    this.emit('rosto-reacao', '', 'face-' + (c.expr || 'neutral'), clipId, { ms, evento: (opts && opts.event) || '' });
    return 'rosto';
  };
  // movimento reduzido: troca de expressão (e pose parada quando o texto do plano pede), sem deslocamento animado
  M.rmReact = function (clipId, opts) {
    const r = RM_REACT[clipId] || { expr: CLIPS[clipId].expr || 'neutral', ms: 800 };
    this.faceOverride = { id: r.expr, until: this.now + r.ms, clip: clipId, prop: r.prop || null, fade: !!r.fade, start: this.now };
    if (r.hold != null) {
      this.hold = { clip: clipId, t: r.hold, until: this.now + r.ms };
      this.emit('troca', this.body.state, 'act-' + clipId, clipId);
    }
    this.emit('rosto-reacao', '', 'face-' + r.expr, clipId, { ms: r.ms, reduzido: true, evento: (opts && opts.event) || '' });
    return 'reduzido';
  };

  M.microTick = function () {
    const I = this.inputs;
    if (I.reducedMotion || !this.body.loop || this.hold) return 'ignorado';
    const id = MICRO_IDS[Math.max(0, Math.min(4, Math.round(I.idleVariant)))];
    const st = this.body.state;
    if (st === 'sleeping') return 'ignorado';
    if (st === 'focus' && id !== 'blink') return 'ignorado';
    if (id === 'blink') {
      this.blink = { start: this.now };
    } else {
      if (this.micro) return 'ignorado';
      this.micro = { clip: id, start: this.now };
      this.emit('micro', 'micro-off', 'micro-' + id, id);
    }
    return 'iniciado';
  };

  // ---------- relógio ----------
  M.advance = function (ms) {
    // passo interno de no máximo 1 quadro, para não perder pontos de corte e fins de clipe
    let left = ms;
    while (left > 1e-9) {
      const step = Math.min(left, 16.6667);
      this.now += step; left -= step;
      this.update();
    }
  };

  M.update = function () {
    const I = this.inputs;
    // camada mundo
    const W = this.world;
    const wantPainted = !!I.isPainted;
    if (!W.clip) {
      const need = (W.state === 'world-flat' && wantPainted) ? 'to-painted' : (W.state === 'world-painted' && !wantPainted) ? 'to-flat' : null;
      if (need) {
        const inAct = !this.body.loop && !I.reducedMotion && this.bodyTime() < CLIPS[this.body.clip].cut;
        if (inAct) { if (!W.waiting) { W.waiting = true; this.emit('mundo', W.state, W.state, need, { aguardando: true }); } }
        else {
          W.waiting = false; W.clip = need; W.start = this.now; W.rm = !!I.reducedMotion;
          const ns = need === 'to-painted' ? 'world-to-painted' : 'world-to-flat';
          this.emit('mundo', W.state, ns, need); W.state = ns;
        }
      }
    } else {
      const dur = W.rm ? 200 : CLIPS[W.clip].dur;
      if (this.now - W.start >= dur - 1e-6) {
        const ns = W.clip === 'to-painted' ? 'world-painted' : 'world-flat';
        this.emit('mundo', W.state, ns, W.clip); W.state = ns; W.clip = null;
      }
    }
    // reação só de rosto e pose parada
    if (this.faceOverride && this.now >= this.faceOverride.until) {
      const fo = this.faceOverride; this.faceOverride = null;
      this.emit('rosto-reacao', 'face-' + fo.id, '', fo.clip);
    }
    if (this.hold && this.now >= this.hold.until) {
      const h = this.hold; this.hold = null;
      this.emit('troca', 'act-' + h.clip, this.body.state, h.clip);
      if (h.clip === 'carry-in' && !I.isCarrying) { /* volta ao estado base */ }
    }
    // corpo
    if (this.fadeOut && this.now - this.fadeOut.start >= this.fadeOut.dur - 1e-6) { const fo = this.fadeOut; this.fadeOut = null; this.startClip('carry-in', fo.opts); }
    const c = CLIPS[this.body.clip];
    if (!this.body.loop) {
      const t = this.now - this.body.start;
      if (this.pending && t >= c.cut - 1e-6) {
        const p = this.pending; this.pending = null;
        this.startClip(p.clip, { prio: p.prio, event: p.event });
      } else if (t >= c.dur - 1e-6) {
        const endedClip = this.body.clip;
        this.emit('corpo-fim', 'act-' + endedClip, '', endedClip);
        if (endedClip === 'fall-asleep') this.set('isAsleep', true);
        const q = this.queue; this.queue = null;
        if (q && q.expires >= this.now) {
          if (q.clip) this.startClip(q.clip, { prio: q.prio, event: q.event, blend: BLEND_ACT_END });
          else { this.goBase(endedClip === 'wake' ? BLEND_WAKE_END : BLEND_ACT_END); this.fire(q.trig, { prio: q.prio, interrupt: q.interrupt, event: q.event }); }
        } else {
          if (q) this.emit('fila', 'na-fila', 'expirado', q.clip || q.trig);
          this.goBase(endedClip === 'fall-asleep' ? 0 : endedClip === 'wake' ? BLEND_WAKE_END : BLEND_ACT_END);
        }
      }
    } else {
      // evento de ciclo: marca cada volta do loop (A07 mede o período por ele)
      if (!I.reducedMotion) {
        let el = this.now - this.body.start; if (BREATH.has(c.id) && I.energy < 40) el *= 0.8;
        const n = Math.floor(el / c.dur + 1e-9);
        if (this.body.ciclo === undefined) this.body.ciclo = n;
        else if (n > this.body.ciclo) { this.body.ciclo = n; this.emit('ciclo', this.body.state, this.body.state, c.id, { n }); }
      }
      const b = this.base();
      if (b !== this.body.state) this.startClip(LOOP_OF_STATE[b]);
      if (this.queue && this.queue.expires < this.now) { this.emit('fila', 'na-fila', 'expirado', this.queue.clip || this.queue.trig); this.queue = null; }
    }
    // micro
    if (this.micro && this.now - this.micro.start >= CLIPS[this.micro.clip].dur - 1e-6) {
      this.emit('micro', 'micro-' + this.micro.clip, 'micro-off', this.micro.clip); this.micro = null;
    }
    if (this.blink && this.now - this.blink.start >= CLIPS.blink.dur - 1e-6) this.blink = null;
    if (this.body.blend && this.now - this.body.blend.start >= this.body.blend.dur) this.body.blend = null;
  };

  // ---------- quadro ----------
  const LAYERS = ['layer-flat-outline', 'layer-strokes-large', 'layer-strokes-medium', 'layer-strokes-detail', 'layer-light', 'scene-wipe'];
  function worldLayerEnd(painted) {
    return { 'layer-flat-outline': painted ? 0 : 1, 'layer-strokes-large': painted ? 1 : 0, 'layer-strokes-medium': painted ? 1 : 0, 'layer-strokes-detail': painted ? 1 : 0, 'layer-light': painted ? 1 : 0, 'scene-wipe': painted ? 1 : 0 };
  }

  M.frame = function () {
    const I = this.inputs, rm = I.reducedMotion;
    const F = this.faceNow();
    const P = this.bodyPoseNow(F);
    // adereço estático de reação reduzida
    const fo = this.faceOverride;
    if (fo && fo.prop && rm) {
      let a = 1;
      if (fo.fade) a = Math.max(0, Math.min(1, (fo.until - this.now) / 400));
      P[fo.prop].a = a;
    }
    const add = (part, o) => { const p = P[part]; p.x += o.x; p.y += o.y; p.rot += o.rot; p.sx *= o.sx; p.sy *= o.sy; };
    const tmp = {};
    // mundo: camadas absolutas; partes do corpo somadas
    const W = this.world;
    let layers;
    if (W.clip) {
      const tw = this.now - W.start;
      if (W.rm) {
        const u = Math.max(0, Math.min(1, tw / 200)), to = W.clip === 'to-painted';
        const A = worldLayerEnd(!to), B = worldLayerEnd(to); layers = {};
        for (const k of LAYERS) layers[k] = A[k] + (B[k] - A[k]) * u;
      } else {
        const wc = CLIPS[W.clip]; layers = worldLayerEnd(W.clip === 'to-flat');
        for (const part in wc.tracks) {
          sampleTrack(wc.tracks[part], tw, tmp);
          if (LAYERS.includes(part)) layers[part] = part === 'scene-wipe' ? tmp.sx : tmp.a;
          else if (part === 'eyelid-top') P[part].sy = Math.max(P[part].sy, tmp.sy);
          else add(part, tmp);
        }
      }
    } else layers = worldLayerEnd(W.state === 'world-painted');
    for (const k of LAYERS) { if (k === 'scene-wipe') { P[k].sx = P[k].sy = layers[k]; } else P[k].a = layers[k]; }
    // micro
    if (!rm) {
      if (this.blink) { sampleTrack(CLIPS.blink.tracks['eyelid-top'], this.now - this.blink.start, tmp); P['eyelid-top'].sy = Math.max(P['eyelid-top'].sy, tmp.sy); }
      if (this.micro) {
        const mc = CLIPS[this.micro.clip], tm = this.now - this.micro.start;
        for (const part in mc.tracks) {
          sampleTrack(mc.tracks[part], tm, tmp);
          if (part === 'eyelid-top') P[part].sy = Math.max(P[part].sy, tmp.sy); else add(part, tmp);
        }
      }
      // lookX: olho até 1.2 unidade, cabeça até 3 graus
      if (I.lookX) { P.eye.x += 1.2 * I.lookX; P['eye-happy'].x += 1.2 * I.lookX; P.head.rot += 3 * I.lookX; }
    }
    // bocejo: a boca abre junto com a escala da boca no clipe (fechada em 1, aberta a partir de 1,3)
    let mouthW = F.mouthW;
    if (F.id === 'yawn' && this.body.clip === 'yawn' && !rm) {
      const o = Math.max(0, Math.min(1, (P.mouth.sy - 1.02) / 0.28));
      mouthW = Object.assign({}, F.mouthW, { open: F.mouthW.open * o, flat: (F.mouthW.flat || 0) + F.mouthW.open * (1 - o) });
    }
    const c = CLIPS[this.body.clip];
    const mark = (c.prop && c.prop.startsWith('prop-mark:')) ? c.prop.split(':')[1] : 'question';
    this.frameCache = { pose: P, face: { mouthW, white: F.white, id: F.id }, mark, layers, rm, wipeRm: W.rm, t: this.now };
    return this.frameCache;
  };

  // ---------- testes e depuração ----------
  M.seek = function (clipId, t) {
    const c = CLIPS[clipId];
    if (!c) throw new Error('clipe desconhecido ' + clipId);
    if (c.layer === 'mundo') {
      const ns = clipId === 'to-painted' ? 'world-to-painted' : 'world-to-flat';
      this.world = { state: ns, clip: clipId, start: this.now - t, waiting: false, rm: false };
      this.inputs.isPainted = clipId === 'to-painted';
    } else if (c.layer === 'micro') {
      if (clipId === 'blink') this.blink = { start: this.now - t }; else this.micro = { clip: clipId, start: this.now - t };
    } else {
      const stateId = c.loop ? STATE_OF_LOOP[clipId] : 'act-' + clipId;
      this.body = { state: stateId, clip: clipId, start: this.now - t, prio: c.loop ? 0 : 4, loop: c.loop, blend: null };
      this.pending = null; this.queue = null; this.micro = null; this.blink = null; this.hold = null; this.faceOverride = null; this.fadeOut = null;
      const id = c.expr || 'neutral';
      this.face = { cur: faceParams(id), from: null, start: this.now, id };
    }
  };
  M.manifest = function () {
    return {
      partes: R.PARTS.map((p) => p.id), clipes: Object.keys(CLIPS), entradas: D.entradas.map((e) => e[0]),
      eventos: D.eventos.map((e) => e.id), estados: D.estados.map((s) => s[0]), expressoes: Object.keys(R.EXPR), poses: Object.keys(R.POSES),
    };
  };

  Machine.CLIPS = CLIPS; Machine.CURVES = CURVES; Machine.CURVE_NAMES = CURVE_NAMES; Machine.sampleTrack = sampleTrack;
  Machine.faceParams = faceParams; Machine.mulberry32 = mulberry32; Machine.MICRO_IDS = MICRO_IDS; Machine.BLEND_TO = BLEND_TO;
  Machine.RM_REACT = RM_REACT; Machine.LOOP_OF_STATE = LOOP_OF_STATE; Machine.copyPose = copyPose;
  G.CapyMachine = Machine;
  if (typeof module !== 'undefined') module.exports = Machine;
})(typeof window !== 'undefined' ? window : globalThis);
