/* director.js: camada entre o app e a máquina. Recebe capy.send(evento), aplica o mapa da seção 4
   e as regras de 4.1 (intervalos, orçamento, janela de simultâneos, fila, modo silencioso, resumo),
   sorteia os micros de repouso com semente e pede balões. Usa o relógio da máquina. */
(function (G) {
  'use strict';
  const D = G.CAPY_DATA, Mx = G.CapyMachine;
  const RG = D.regras;
  const EV = {}; for (const e of D.eventos) EV[e.id] = e;
  const USER = new Set(['capy.tap', 'user.active']); // ações diretas além das de prioridade >= 4

  function parseEntrada(s, payload) {
    const steps = [];
    for (let part of s.split(';')) {
      part = part.trim(); if (!part) continue;
      const m = part.match(/^([A-Za-z]+)=(.+)$/);
      if (!m) { steps.push({ trig: part }); continue; }
      let [, k, v] = m;
      if (v.includes('|')) v = payload && payload.valor !== undefined ? String(payload.valor) : v.split('|')[0];
      if (v === 'n') v = payload && payload.n !== undefined ? String(payload.n) : '1';
      steps.push({ set: k, v: v === 'true' ? true : v === 'false' ? false : Number(v) });
    }
    return steps;
  }

  function Director(machine, opts) {
    opts = opts || {};
    this.m = machine;
    this.rng = Mx.mulberry32((opts.semente || 1) * 7919 + 17);
    this.bubble = opts.bubble || (() => {});
    this.reset();
    this.autoIdle = opts.inatividade !== false;
    this.microOn = opts.micro !== false;
    this.quietManual = false; this.typingUntil = -1; this.dialogOpen = false;
    this.log = [];
  }
  const P = Director.prototype;

  P.reset = function () {
    const now = this.m.now;
    this.session = { start: now, reactions: 0, bubbles: 0, lastProactive: -1e12, lastInteraction: now };
    this.lastByEvent = {}; this.lastBig = -1e12;
    this.summary = [];
    this.win = null;
    this.idleFired = false; this.sleepFired = false;
    this.nextBlink = now + this.rand(RG.micro.blink_intervalo_ms);
    this.nextMicro = now + this.rand(RG.micro.outros_intervalo_ms);
    this.lastMicro = null;
  };
  P.rand = function (r) { return r[0] + (r[1] - r[0]) * this.rng(); };
  P.note = function (tipo, id, extra) {
    const e = Object.assign({ tipo, evento: id, t: Math.round(this.m.now) }, extra || {});
    this.log.push(e); if (this.log.length > 2000) this.log.splice(0, 500);
    this.m.emit('diretor', '', tipo, id, extra);
  };
  P.quiet = function () {
    const I = this.m.inputs;
    return !!(this.quietManual || I.isStudying || I.isFocus || this.typingUntil > this.m.now || this.dialogOpen);
  };
  P.typed = function () { this.typingUntil = this.m.now + 4000; };
  P.dialog = function (open) { this.dialogOpen = !!open; };

  P.interaction = function () {
    const now = this.m.now;
    if (now - this.session.lastInteraction > RG.sessao_termina_apos_ms_sem_interacao) this.reset();
    this.session.lastInteraction = now; this.idleFired = false; this.sleepFired = false;
  };

  // ---------- entrada pública ----------
  P.send = function (id, payload) {
    payload = payload || {};
    const ev = EV[id];
    if (!ev) { console.warn('evento desconhecido', id); this.note('desconhecido', id); return 'desconhecido'; }
    const now = this.m.now;
    const direct = ev.prio >= 4 || USER.has(id);
    if (direct) this.interaction();
    // ação direta acorda quem dorme (e a reação espera na fila da máquina)
    if (direct && id !== 'user.active' && this.m.inputs.isAsleep) this.send('user.active');
    const steps = parseEntrada(ev.entrada, payload);
    const wasQuiet = this.quiet();
    // entradas booleanas e numéricas nunca se perdem
    for (const s of steps) if (s.set) this.m.set(s.set, s.v);
    if (s_has(steps, 'isQuiet')) this.quietManual = !!steps.find((s) => s.set === 'isQuiet').v;
    this.m.set('isQuiet', this.quiet());
    const trigs = steps.filter((s) => s.trig).map((s) => s.trig);
    // saída do modo silencioso com resumo
    if (wasQuiet && !this.quiet() && (id === 'timer.stop' || id === 'focus.exit') && this.summary.length) {
      const n = this.summary.length; this.summary = [];
      payload = Object.assign({}, payload, { texto: `Enquanto você estudava: ${n} ${n === 1 ? 'novidade' : 'novidades'}.`, resumo: true });
    }
    if (!trigs.length) {
      if (ev.prio <= 3 || !ev.balao) { /* evento de estado */ }
      this.note('estado', id);
      if (payload.texto) this.say(payload.texto, ev, true);
      return 'estado';
    }
    // intervalo mínimo por evento
    if (ev.min && this.lastByEvent[id] !== undefined && now - this.lastByEvent[id] < ev.min) {
      this.note('descartado', id, { motivo: 'intervalo do evento' }); return 'intervalo';
    }
    // modo silencioso
    if (this.quiet() && ev.prio < 5 && id !== 'user.active') {
      if (ev.prio <= 3 || this.m.inputs.isFocus) {
        if (ev.prio <= 3) this.summary.push(id);
        this.note('silencio', id, { resumo: this.summary.length }); this.lastByEvent[id] = now; return 'silencio';
      }
      // prioridade 4: só o rosto, sem pulo e sem balão
      this.lastByEvent[id] = now;
      for (const tg of trigs) this.m.fire(tg, { prio: ev.prio, interrupt: !!ev.int, event: id, faceOnly: true });
      this.note('rosto', id); return 'rosto';
    }
    const proactive = ev.prio <= 3;
    if (proactive) {
      if (this.session.reactions >= RG.orcamento_reacoes_proativas_por_sessao) { this.note('descartado', id, { motivo: 'orçamento' }); return 'orcamento'; }
      if (now - this.session.lastProactive < RG.intervalo_global_proativo_ms) { this.note('descartado', id, { motivo: 'intervalo global' }); return 'intervalo-global'; }
    }
    // comemoração grande no máximo a cada 10 min; a segunda vira pequena
    if (this.m.inputs.celebrateLevel >= 2 && trigs.includes('celebrate')) {
      if (now - this.lastBig < RG.celebrate_grande_intervalo_ms) this.m.set('celebrateLevel', 1);
      else this.lastBig = now;
    }
    const item = { id, ev, payload, trigs, t: now, proactive };
    if (proactive) {
      // janela de simultâneos: espera 300 ms; vence a maior prioridade, em empate a mais recente
      if (id === 'changes.new') item.n = payload.n || 1;
      if (!this.win) this.win = { until: now + RG.janela_de_simultaneos_ms, best: item, batch: item.n || 0 };
      else {
        if (id === 'changes.new') this.win.batch += item.n;
        if (item.ev.prio >= this.win.best.ev.prio) this.win.best = item;
        this.note('janela', id, { vencedor: this.win.best.id });
      }
      return 'janela';
    }
    // resposta direta: descarta proativos pendentes na janela e dispara já
    if (this.win) { this.note('descartado', this.win.best.id, { motivo: 'janela: ação direta venceu' }); this.win = null; }
    return this.dispatch(item);
  };
  function s_has(steps, k) { return steps.some((s) => s.set === k); }

  P.dispatch = function (item) {
    const { id, ev, payload, trigs, proactive } = item;
    let r = 'ignorado';
    for (const tg of trigs) r = this.m.fire(tg, { prio: ev.prio, interrupt: !!ev.int, event: id });
    this.lastByEvent[id] = this.m.now;
    if (r === 'ignorado' || r === 'descartado') { this.note('ignorado', id, { r }); return r; }
    if (proactive) { this.session.reactions++; this.session.lastProactive = this.m.now; }
    this.note('reacao', id, { r, proativa: proactive, reacoes: this.session.reactions });
    let text = payload.texto !== undefined ? payload.texto : ev.balao;
    if (id === 'changes.new' && item.batch) text = `${item.batch} ${item.batch === 1 ? 'novidade' : 'novidades'} da faculdade.`;
    if (text) this.say(text, ev, payload.resumo);
    return r;
  };

  P.say = function (text, ev, forced) {
    const proactive = ev.prio <= 3;
    if (this.quiet() && !forced) return;
    if (proactive && !forced) {
      if (this.session.bubbles >= RG.orcamento_baloes_proativos_por_sessao) { this.note('balao-descartado', ev.id, { motivo: 'orçamento de balões' }); return; }
      this.session.bubbles++;
    }
    this.note('balao', ev.id, { texto: text, baloes: this.session.bubbles });
    this.bubble(text, ev);
  };

  // ---------- relógio do diretor ----------
  P.update = function () {
    const now = this.m.now, I = this.m.inputs;
    this.m.set('isQuiet', this.quiet());
    if (this.win && now >= this.win.until) { const w = this.win; this.win = null; w.best.batch = w.batch; this.dispatch(w.best); }
    // inatividade (suposição do plano): 5 min boceja, 8 min dorme
    if (this.autoIdle) {
      const idle = now - this.session.lastInteraction;
      if (!this.idleFired && idle >= RG.inatividade.bocejo_ms) { this.idleFired = true; this.send('user.idle'); }
      if (!this.sleepFired && idle >= RG.inatividade.dormir_ms && !I.isStudying && !I.isFocus) { this.sleepFired = true; this.send('user.idleLong'); }
    }
    // micros de repouso: o diretor sorteia, a máquina executa
    if (this.microOn && !I.reducedMotion) {
      if (now >= this.nextBlink) {
        this.m.set('idleVariant', 0); this.m.fire('idleTick');
        if (this.rng() < 0.15) this.doubleBlink = now + 220;
        this.nextBlink = now + this.rand(RG.micro.blink_intervalo_ms);
      }
      if (this.doubleBlink && now >= this.doubleBlink) { this.doubleBlink = 0; this.m.set('idleVariant', 0); this.m.fire('idleTick'); }
      if (now >= this.nextMicro) {
        const pesos = RG.micro.pesos; let ids = Object.keys(pesos).filter((k) => k !== this.lastMicro);
        let tot = ids.reduce((s, k) => s + pesos[k], 0), r = this.rng() * tot, pick = ids[0];
        for (const k of ids) { r -= pesos[k]; if (r <= 0) { pick = k; break; } }
        this.m.set('idleVariant', Mx.MICRO_IDS.indexOf(pick));
        if (this.m.fire('idleTick') === 'iniciado') this.lastMicro = pick;
        this.nextMicro = now + this.rand(RG.micro.outros_intervalo_ms);
      }
    }
  };

  Director.EV = EV; Director.parseEntrada = parseEntrada;
  G.CapyDirector = Director;
  if (typeof module !== 'undefined') module.exports = Director;
})(typeof window !== 'undefined' ? window : globalThis);
