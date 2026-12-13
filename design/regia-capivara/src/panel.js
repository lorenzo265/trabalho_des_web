/* panel.js: painel de testes. Um botão por evento (44), um controle por entrada, mundo, tema, movimento
   reduzido, semente, velocidade, tamanho, registro ao vivo e exportação de quadros. Alvos de 44 px ou mais. */
(function (G) {
  'use strict';
  const D = G.CAPY_DATA;
  const VAL = { // eventos com valor: rótulos e payloads
    'tutor.thinking': [['ligar', { valor: true }], ['desligar', { valor: false }]],
    'reading.start': [['ligar', { valor: true }], ['desligar', { valor: false }]],
    'subjects.list': [['ligar', { valor: true }], ['desligar', { valor: false }]],
    'deadline.soon': [['', { valor: 1 }]], 'streak.days': [['', { n: 7 }]], 'changes.new': [['', { n: 3 }]],
  };
  function h(tag, attrs, kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) { if (k === 'on') for (const ev in attrs.on) e.addEventListener(ev, attrs.on[ev]); else if (k === 'text') e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]); }
    for (const c of kids || []) if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    return e;
  }

  function Panel(root, capy, opts) {
    opts = opts || {};
    this.capy = capy;
    const only = opts.somente ? new Set(opts.somente) : null;
    root.classList.add('capy-panel');
    // eventos por domínio
    const evs = D.eventos.filter((e) => !only || only.has(e.id));
    const dom = {};
    for (const e of evs) (dom[e.id.split('.')[0]] ||= []).push(e);
    const secE = h('section', { 'aria-labelledby': 'p-ev' }, [h('h2', { id: 'p-ev', text: `Eventos do app (${evs.length})` })]);
    for (const d in dom) {
      const grp = h('div', { class: 'p-grp', role: 'group', 'aria-label': d }, [h('span', { class: 'p-dom', text: d })]);
      for (const e of dom[d]) {
        for (const [lbl, payload] of (VAL[e.id] || [['', {}]])) {
          const b = h('button', { type: 'button', 'data-touch': '', 'data-evento': e.id, title: `${e.app} · ${e.reacao} · clipe ${e.clipe} · prioridade ${e.prio}`,
            on: { click: () => { capy.send(e.id, Object.assign({}, payload)); } } }, [e.id + (lbl ? ` (${lbl})` : '')]);
          grp.appendChild(b);
        }
      }
      secE.appendChild(grp);
    }
    root.appendChild(secE);
    if (opts.somente) { this.addLog(root); return; }
    // entradas
    const secI = h('section', { 'aria-labelledby': 'p-in' }, [h('h2', { id: 'p-in', text: 'Entradas da máquina' })]);
    const gB = h('div', { class: 'p-grp' }), gN = h('div', { class: 'p-grp' }), gT = h('div', { class: 'p-grp' });
    this.inputsEl = {};
    for (const [id, tipo, padrao] of D.entradas) {
      if (tipo === 'booleano') {
        const cb = h('input', { type: 'checkbox', id: 'in-' + id, on: { change: (ev) => capy.set(id, ev.target.checked) } });
        if (padrao) cb.checked = true;
        this.inputsEl[id] = cb;
        gB.appendChild(h('label', { class: 'p-chk', for: 'in-' + id, 'data-touch': '' }, [cb, id]));
      } else if (tipo === 'numero') {
        const inp = h('input', { type: 'number', id: 'in-' + id, value: String(padrao), step: id === 'lookX' ? '0.5' : '1', 'data-touch': '', 'aria-label': id,
          on: { change: (ev) => capy.set(id, Number(ev.target.value)) } });
        this.inputsEl[id] = inp;
        gN.appendChild(h('label', { class: 'p-num', for: 'in-' + id }, [id, inp]));
      } else {
        gT.appendChild(h('button', { type: 'button', 'data-touch': '', on: { click: () => capy.fire(id) } }, [id]));
      }
    }
    secI.append(h('h3', { text: 'Booleanos' }), gB, h('h3', { text: 'Números' }), gN, h('h3', { text: 'Gatilhos' }), gT);
    root.appendChild(secI);
    // ambiente
    const secA = h('section', { 'aria-labelledby': 'p-amb' }, [h('h2', { id: 'p-amb', text: 'Ambiente' })]);
    const g1 = h('div', { class: 'p-grp' });
    g1.append(
      h('button', { type: 'button', 'data-touch': '', on: { click: () => capy.send('study.enter') } }, ['Mundo pintado']),
      h('button', { type: 'button', 'data-touch': '', on: { click: () => { capy.send('focus.exit'); capy.send('study.exit'); } } }, ['Mundo plano']),
      h('button', { type: 'button', 'data-touch': '', on: { click: () => capy.theme('claro') } }, ['Tema claro']),
      h('button', { type: 'button', 'data-touch': '', on: { click: () => capy.theme('escuro') } }, ['Tema escuro']),
      h('button', { type: 'button', 'data-touch': '', on: { click: () => { capy.speed = 0.25; } } }, ['Velocidade 0,25']),
      h('button', { type: 'button', 'data-touch': '', on: { click: () => { capy.speed = 1; } } }, ['Velocidade 1']),
    );
    const rm = h('input', { type: 'checkbox', id: 'p-rm', on: { change: (ev) => capy.set('reducedMotion', ev.target.checked) } });
    const seed = h('input', { type: 'number', id: 'p-seed', value: String(capy.opts.semente || 1), 'data-touch': '' });
    const g2 = h('div', { class: 'p-grp' }, [
      h('label', { class: 'p-chk', for: 'p-rm', 'data-touch': '' }, [rm, 'Movimento reduzido']),
      h('label', { class: 'p-num', for: 'p-seed' }, ['Semente', seed]),
      h('button', { type: 'button', 'data-touch': '', on: { click: () => { const u = new URL(location.href); u.searchParams.set('semente', seed.value); location.href = u.toString(); } } }, ['Aplicar semente']),
    ]);
    const g3 = h('div', { class: 'p-grp', role: 'group', 'aria-label': 'Tamanho' }, [h('span', { class: 'p-dom', text: 'tamanho' })]);
    for (const s of [260, 112, 72, 44, 28]) g3.appendChild(h('button', { type: 'button', 'data-touch': '', on: { click: () => capy.setSize(s) } }, [s + ' px']));
    const exp = h('button', { type: 'button', 'data-touch': '', on: { click: () => this.exportFrames() } }, ['Exportar quadros do clipe atual']);
    secA.append(g1, g2, g3, h('div', { class: 'p-grp' }, [exp]));
    root.appendChild(secA);
    this.rm = rm;
    this.addLog(root);
  }
  Panel.prototype.addLog = function (root) {
    const capy = this.capy;
    const sec = h('section', { 'aria-labelledby': 'p-log' }, [h('h2', { id: 'p-log', text: 'Registro' })]);
    this.stateEl = h('pre', { class: 'p-state' }); this.logEl = h('ol', { class: 'p-log', 'aria-live': 'off' });
    sec.append(this.stateEl, this.logEl); root.appendChild(sec);
    capy.on('*', (e) => {
      if (e.camada === 'entrada' && this.inputsEl && this.inputsEl[e.entrada]) {
        const el = this.inputsEl[e.entrada]; const v = capy.get(e.entrada);
        if (el.type === 'checkbox') el.checked = !!v; else el.value = String(v);
      }
      if (e.camada === 'entrada' && e.entrada === 'reducedMotion' && this.rm) this.rm.checked = capy.get('reducedMotion');
      const li = h('li', { text: `${(e.t / 1000).toFixed(2)} s · ${e.camada} · ${e.de || '—'} → ${e.para || '—'}${e.clipe ? ' · ' + e.clipe : ''}${e.motivo ? ' · ' + e.motivo : ''}` });
      this.logEl.prepend(li); while (this.logEl.children.length > 60) this.logEl.lastChild.remove();
    });
    const tick = () => {
      const s = capy.state(); const ds = capy.director.session;
      this.stateEl.textContent = `mundo ${s.mundo}\ncorpo ${s.corpo}\nrosto ${s.rosto}\nadereços ${s.aderecos}\nmicro ${s.micro}\n` +
        `silencioso ${capy.get('isQuiet') ? 'sim' : 'não'} · reações proativas ${ds.reactions}/12 · balões ${ds.bubbles}/3 · resumo ${capy.director.summary.length}`;
      setTimeout(tick, 250);
    };
    tick();
  };
  Panel.prototype.exportFrames = async function () {
    const clip = this.capy.machine.body.clip;
    const urls = await this.capy.debug.frames(clip, 8);
    urls.forEach((u, i) => { const a = document.createElement('a'); a.href = u; a.download = `${clip}-${i}.png`; document.body.appendChild(a); a.click(); a.remove(); });
    this.capy.machine.seek(this.capy.machine.base() === 'idle' ? 'idle-breathe' : clip, 0);
  };
  G.CapyPanel = Panel;
})(window);
