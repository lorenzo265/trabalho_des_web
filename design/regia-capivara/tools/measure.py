"""Bateria de aceite automática (seção 9.1). Saída: out/report.json.
   python3 tools/measure.py            -> todos
   python3 tools/measure.py A07 A14    -> só alguns
   python3 tools/measure.py --clipes studying,nod,celebrate-small A05 A07 A14 A15   (fatia vertical)"""
import os, sys, json, time, math, subprocess
import numpy as np, cv2
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
INDEX = 'file://' + os.path.join(ROOT, 'index.html')
CLIPE = 'file://' + os.path.join(ROOT, 'tools', 'pages', 'clipe.html')
PLANO = json.load(open(os.path.join(ROOT, 'data', 'plano.json')))
CLIPS = {c['id']: c for c in PLANO['clipes']}
EVENTS = PLANO['eventos']
REPORT = os.path.join(ROOT, 'out', 'report.json')
ARGS = ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']

def load_report():
    try: return json.load(open(REPORT))
    except Exception: return {'criterios': {}}

def save(rep):
    os.makedirs(os.path.dirname(REPORT), exist_ok=True)
    rep['gerado_em'] = time.strftime('%Y-%m-%d %H:%M:%S')
    json.dump(rep, open(REPORT, 'w'), indent=1, ensure_ascii=False)

def new_page(b, url, **kw):
    ctx = b.new_context(viewport=kw.get('viewport', {'width': 390, 'height': 844}), reduced_motion=kw.get('reduced_motion', 'no-preference'), device_scale_factor=1)
    pg = ctx.new_page()
    errs, reqs = [], []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.on('request', lambda r: reqs.append(r.url))
    pg.goto(url); pg.wait_for_timeout(kw.get('wait', 300))
    return ctx, pg, errs, reqs

# ---------------------------------------------------------------- A14 e A15 (amostragem de pose)
JS_SAMPLE = r"""
([clips, withBlends]) => {
  const M = CapyMachine, CL = M.CLIPS, R = CapyRig;
  const STEP = M.CURVE_NAMES.indexOf('step');
  const skip = new Set(['scene-wipe','layer-flat-outline','layer-strokes-large','layer-strokes-medium','layer-strokes-detail','layer-light']);
  const out = { a14: [], a15: [], amostras: 0 };
  // partes cujo trecho atual usa curva step: não entram em A14
  function stepParts(clip, t) {
    const s = new Set(); const tr = CL[clip].tracks;
    for (const p in tr) { const k = tr[p]; for (let i = 0; i + 1 < k.length; i++) if (k[i+1][7] === STEP && t >= k[i][0] - 17 && t <= k[i+1][0] + 17) s.add(p); }
    return s;
  }
  function check(label, P0, P1, steps) {
    let worst = { d: 0, r: 0 };
    const A0 = R.world(P0).A, A1 = R.world(P1).A;   // opacidade acumulada pela hierarquia
    for (const k in P1) {
      if (skip.has(k) || (steps && steps.has(k))) continue;
      const a = P0[k], b = P1[k];
      if (A0[k] < 0.01 || A1[k] < 0.01) continue;   // parte invisível num dos quadros: não há salto visível
      const d = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)), r = Math.abs(a.rot - b.rot);
      if (d > 6 || r > 12) out.a14.push({ label, parte: k, d: +d.toFixed(2), rot: +r.toFixed(2) });
      worst.d = Math.max(worst.d, d); worst.r = Math.max(worst.r, r);
    }
    for (const k of ['body','torso']) { const v = P1[k].sx * P1[k].sy; if (v < 0.95 - 1e-9 || v > 1.05 + 1e-9) out.a15.push({ label, parte: k, vol: +v.toFixed(4) }); }
    out.amostras++;
    return worst;
  }
  const maxes = {};
  for (const clip of clips) {
    const c = CL[clip]; const m = new M(); m.set('celebrateLevel', 2);
    if (c.layer === 'mundo') { m.seek('idle-breathe', 0); }
    m.seek(clip, 0); let prev = M.copyPose(m.frame().pose); let w = { d: 0, r: 0 };
    for (let t = 1000/60; t <= c.dur + 1e-6; t += 1000/60) {
      m.seek(clip, Math.min(t, c.dur)); if (c.layer !== 'corpo') m.seek(clip, Math.min(t, c.dur));
      const P = M.copyPose(m.frame().pose);
      const r = check(clip + '@' + Math.round(t), prev, P, stepParts(clip, t)); w.d = Math.max(w.d, r.d); w.r = Math.max(w.r, r.r); prev = P;
    }
    if (c.loop) { m.seek(clip, c.dur - 0.001); const a = M.copyPose(m.frame().pose); m.seek(clip, 0); const b = M.copyPose(m.frame().pose); check(clip + '@volta-do-loop', a, b, null); }
    maxes[clip] = { max_u: +w.d.toFixed(2), max_graus: +w.r.toFixed(2) };
  }
  // misturas: de cada loop para cada clipe de execução única e de volta
  if (withBlends) {
    const loops = { idle: null, studying: 'isStudying', reading: 'isReading', thinking: 'isThinking', carrying: 'isCarrying', offline: 'isOffline', focus: 'isFocus' };
    const trig = { greet:'greet', startle:'startle', celebrate:'celebrate', 'celebrate-small':'celebrate', confused:'confuse', nod:'nod', 'shrug-ok':'shrug', 'perk-up':'perk',
      'deadline-nudge':'nudge', 'offer-help':'offer', 'present-proposal':'present', yawn:'yawn', 'tap-react':'tap', 'carry-in':'carryIn' };
    for (const st in loops) for (const clip of clips) {
      if (!trig[clip]) continue;
      const m = new M(); if (loops[st]) m.set(loops[st], true); m.advance(900); m.frame();
      m.set('celebrateLevel', clip === 'celebrate' ? 2 : 1);
      m.fire(trig[clip], { prio: 4 }); let prev = M.copyPose(m.frame().pose); let w = { d: 0, r: 0 };
      for (let i = 0; i < 200; i++) { m.advance(1000/60); const P = M.copyPose(m.frame().pose); const r = check(st + '->' + clip + '#' + i, prev, P, null); w.d = Math.max(w.d, r.d); w.r = Math.max(w.r, r.r); prev = P; }
      maxes[st + '->' + clip + '->' + st] = { max_u: +w.d.toFixed(2), max_graus: +w.r.toFixed(2) };
    }
    // trocas de loop
    const keys = Object.keys(loops);
    for (const a of keys) for (const b of keys) { if (a === b) continue;
      const m = new M(); if (loops[a]) m.set(loops[a], true); m.advance(700); m.frame(); let prev = M.copyPose(m.frame().pose);
      if (loops[a]) m.set(loops[a], false); if (loops[b]) m.set(loops[b], true); let w = { d: 0, r: 0 };
      for (let i = 0; i < 60; i++) { m.advance(1000/60); const P = M.copyPose(m.frame().pose); const r = check(a + '=>' + b + '#' + i, prev, P, null); w.d = Math.max(w.d, r.d); w.r = Math.max(w.r, r.r); prev = P; }
      maxes[a + '=>' + b] = { max_u: +w.d.toFixed(2), max_graus: +w.r.toFixed(2) };
    }
    // dormir e acordar
    const m = new M(); m.frame(); let prev = M.copyPose(m.frame().pose); m.fire('sleep', { prio: 2 }); let w = { d: 0, r: 0 };
    for (let i = 0; i < 280; i++) { if (i === 200) m.fire('wake', { prio: 5 }); m.advance(1000/60); const P = M.copyPose(m.frame().pose); const r = check('sono#' + i, prev, P, null); w.d = Math.max(w.d, r.d); w.r = Math.max(w.r, r.r); prev = P; }
    maxes['sono e despertar'] = { max_u: +w.d.toFixed(2), max_graus: +w.r.toFixed(2) };
  }
  out.maximos = maxes;
  return out;
}
"""

def a14_a15(b, clips, blends=True):
    ctx, pg, errs, _ = new_page(b, CLIPE)
    r = pg.evaluate(JS_SAMPLE, [clips, blends])
    ctx.close()
    a14 = {'resultado': 'passou' if not r['a14'] else 'falhou', 'amostras': r['amostras'], 'violacoes': r['a14'][:40], 'n_violacoes': len(r['a14']),
           'maximos_por_clipe_e_mistura': r['maximos']}
    a15 = {'resultado': 'passou' if not r['a15'] else 'falhou', 'amostras': r['amostras'], 'violacoes': r['a15'][:40], 'n_violacoes': len(r['a15'])}
    return a14, a15

# ---------------------------------------------------------------- A07 (durações)
JS_DUR = r"""
([clips]) => {
  const M = CapyMachine, CL = M.CLIPS; const res = {};
  const trig = { greet:'greet', startle:'startle', celebrate:'celebrate', 'celebrate-small':'celebrate', confused:'confuse', nod:'nod', 'shrug-ok':'shrug', 'perk-up':'perk',
      'deadline-nudge':'nudge', 'offer-help':'offer', 'present-proposal':'present', yawn:'yawn', 'tap-react':'tap', 'carry-in':'carryIn', 'fall-asleep':'sleep', wake:'wake' };
  const loopIn = { 'idle-breathe': null, studying: 'isStudying', reading: 'isReading', thinking: 'isThinking', sleeping: 'isAsleep', 'focus-breathe': 'isFocus', carrying: 'isCarrying', 'offline-wait': 'isOffline' };
  for (const clip of clips) {
    const c = CL[clip]; const m = new M(); const ev = []; m.on('*', e => ev.push(e)); m.frame();
    if (c.layer === 'corpo' && !c.loop) {
      if (clip === 'wake') { m.fire('sleep', {prio:2}); m.advance(2400); ev.length = 0; }
      m.set('celebrateLevel', clip === 'celebrate' ? 2 : 1);
      m.fire(trig[clip], { prio: 5 });
      for (let i = 0; i < 400; i++) m.advance(1000/60);
      const a = ev.find(e => e.camada === 'corpo' && e.para === 'act-' + clip), z = ev.find(e => e.camada === 'corpo-fim' && e.de === 'act-' + clip);
      res[clip] = { esperado: c.dur, medido: a && z ? +(z.t - a.t).toFixed(1) : null };
    } else if (c.layer === 'corpo') {
      // loop: mede o intervalo entre dois eventos de ciclo
      if (loopIn[clip]) m.set(loopIn[clip], true); m.advance(100);
      for (let i = 0; i < 1000 && ev.filter(e => e.camada === 'ciclo' && e.clipe === clip).length < 3; i++) m.advance(1000/60);
      const cy = ev.filter(e => e.camada === 'ciclo' && e.clipe === clip);
      res[clip] = { esperado: c.dur, medido: cy.length >= 2 ? +(cy[1].t - cy[0].t).toFixed(1) : null, nota: 'intervalo entre eventos de ciclo' };
    } else if (c.layer === 'mundo') {
      if (clip === 'to-flat') { m.set('isPainted', true); m.advance(1600); ev.length = 0; m.set('isPainted', false); } else m.set('isPainted', true);
      for (let i = 0; i < 200; i++) m.advance(1000/60);
      const a = ev.find(e => e.camada === 'mundo' && e.clipe === clip && e.para.startsWith('world-to')), z = ev.find(e => e.camada === 'mundo' && e.clipe === clip && !e.para.startsWith('world-to') && !e.aguardando);
      res[clip] = { esperado: c.dur, medido: a && z ? +(z.t - a.t).toFixed(1) : null };
    } else {
      m.set('idleVariant', M.MICRO_IDS.indexOf(clip)); m.fire('idleTick');
      const t0 = m.now; let t1 = null;
      for (let i = 0; i < 300; i++) { m.advance(1000/60); const on = clip === 'blink' ? !!m.blink : !!m.micro; if (!on) { t1 = m.now; break; } }
      res[clip] = { esperado: c.dur, medido: t1 != null ? +(t1 - t0).toFixed(1) : null };
    }
  }
  return res;
}
"""
JS_DUR_REAL = r"""
async ([clips]) => {
  const res = {}; const trig = { 'celebrate-small':'celebrate', nod:'nod', celebrate:'celebrate', greet:'greet', confused:'confuse', 'perk-up':'perk', startle:'startle' };
  for (const clip of clips) {
    if (!trig[clip]) continue;
    capy.machine.seek('idle-breathe', 0); capy.set('celebrateLevel', clip === 'celebrate' ? 2 : 1);
    let a = null, z = null;
    const off1 = capy.on('act-' + clip, (e) => { if (e.para === 'act-' + clip && a == null) a = performance.now(); });
    const off2 = capy.on('*', (e) => { if (e.camada === 'corpo-fim' && e.de === 'act-' + clip && z == null) z = performance.now(); });
    capy.fire(trig[clip], { prio: 5 });
    const c = CapyMachine.CLIPS[clip];
    await new Promise(r => setTimeout(r, c.dur + 400));
    off1(); off2();
    res[clip] = { esperado: c.dur, medido: a && z ? +(z - a).toFixed(1) : null };
  }
  return res;
}
"""

def a07(b, clips):
    ctx, pg, errs, _ = new_page(b, CLIPE)
    man = pg.evaluate(JS_DUR, [clips])
    ctx.close()
    ctx, pg, errs, _ = new_page(b, INDEX + '?relogio=real&semente=1')
    pg.evaluate('()=>{capy.director.microOn=false;capy.director.autoIdle=false;}')
    real = pg.evaluate(JS_DUR_REAL, [clips])
    ctx.close()
    bad = [k for k, v in man.items() if v['medido'] is None or abs(v['medido'] - v['esperado']) > 17]
    badr = [k for k, v in real.items() if v['medido'] is None or abs(v['medido'] - v['esperado']) > 50]
    return {'resultado': 'passou' if not bad and not badr else 'falhou', 'relogio_manual': man, 'relogio_real': real,
            'fora_da_tolerancia_manual': bad, 'fora_da_tolerancia_real': badr}

# ---------------------------------------------------------------- A08 e A09 (quadros por segundo)
JS_FPS = r"""
async ([ms, celebrateEvery, painted]) => {
  capy.director.microOn = true; capy.director.autoIdle = false;
  if (painted) { capy.send('study.enter'); await new Promise(r => setTimeout(r, 1600)); capy.send('timer.start'); await new Promise(r => setTimeout(r, 600)); }
  const iv = []; let last = null; const t0 = performance.now(); let lastC = t0;
  await new Promise((resolve) => {
    function f(ts) { if (last != null) iv.push(ts - last); last = ts;
      if (celebrateEvery && ts - lastC >= celebrateEvery) { lastC = ts; capy.set('celebrateLevel', 2); capy.fire('celebrate', { prio: 4 }); }
      if (ts - t0 < ms) requestAnimationFrame(f); else resolve(); }
    requestAnimationFrame(f);
  });
  iv.sort((a, b) => a - b);
  const p95 = iv[Math.floor(iv.length * 0.95)]; const over = iv.filter(v => v > 33).length / iv.length;
  const mean = iv.reduce((s, v) => s + v, 0) / iv.length;
  return { quadros: iv.length, p95_ms: +p95.toFixed(2), acima_33ms: +(over * 100).toFixed(2), media_ms: +mean.toFixed(2), qps: +(1000 / mean).toFixed(1), corpo: capy.state('corpo'), mundo: capy.state('mundo') };
}
"""

def a08(b):
    ctx, pg, errs, _ = new_page(b, INDEX + '?relogio=real&semente=1')
    r = pg.evaluate(JS_FPS, [10000, 2000, False]); ctx.close()
    r['resultado'] = 'passou' if r['p95_ms'] <= 18 and r['acima_33ms'] <= 2 else 'falhou'
    return r

def a09(b):
    ctx, pg, errs, _ = new_page(b, INDEX + '?relogio=real&semente=1', wait=800)
    r = pg.evaluate(JS_FPS, [10000, 0, True]); ctx.close()
    r['resultado'] = 'passou' if r['qps'] >= 30 else 'falhou'
    r['erros_console'] = errs[:3]
    return r

# ---------------------------------------------------------------- A05 (movimento reduzido)
JS_RM = r"""
async ([evid, payload]) => {
  capy.director.microOn = false; capy.director.autoIdle = false;
  const ev = []; capy.on('*', e => ev.push(e));
  capy.tick(50);
  const pts0 = capy.debug.points();
  capy.send(evid, payload);
  const samples = []; let prev = capy.debug.points(); let maxd = 0, maxdSwap = 0; let swaps = 0;
  const swapT = () => ev.filter(e => e.camada === 'troca').map(e => e.t);
  for (let i = 0; i < 80; i++) {
    const nsw = ev.filter(e => e.camada === 'troca').length;
    capy.tick(50);
    const cur = capy.debug.points(); let d = 0;
    for (const k in cur) { if (!prev[k] || cur[k].a < 0.01 || prev[k].a < 0.01) continue; for (let j = 0; j < 4; j++) d = Math.max(d, Math.hypot(cur[k].pts[j][0] - prev[k].pts[j][0], cur[k].pts[j][1] - prev[k].pts[j][1])); }
    const swapped = ev.filter(e => e.camada === 'troca').length > nsw || ev.some(e => e.camada === 'entrada' && e.entrada === 'isAsleep' && e.t > capy.machine.now - 51);
    if (swapped) { maxdSwap = Math.max(maxdSwap, d); swaps++; } else maxd = Math.max(maxd, d);
    samples.push(d); prev = cur;
  }
  // loop parado: 1 s sem nenhuma mudança no fim
  const a = JSON.stringify(capy.debug.pose()); capy.tick(1000); const b = JSON.stringify(capy.debug.pose());
  const faces = ev.filter(e => e.camada === 'rosto-reacao' && e.para).map(e => e.para);
  const world = ev.filter(e => e.camada === 'mundo' && e.para && !e.aguardando);
  let worldMs = null; if (world.length >= 2) worldMs = +(world[1].t - world[0].t).toFixed(1);
  const states = ev.filter(e => e.camada === 'corpo').map(e => e.para);
  return { maxd: +maxd.toFixed(3), trocas: swaps, maxdTroca: +maxdSwap.toFixed(2), parado_no_fim: a === b, rostos: faces, mundo_ms: worldMs, corpo: states, base: capy.state('corpo') };
}
"""

def a05(b, only=None):
    res = {}; fails = []
    for e in EVENTS:
        if only and e['clipe'] not in only and e['id'] not in only: continue
        ctx, pg, errs, _ = new_page(b, INDEX + '?relogio=manual&semente=1', reduced_motion='reduce', wait=150)
        payload = {'valor': True} if '|' in e['entrada'] and 'true' in e['entrada'] else ({'n': 3} if e['id'] in ('changes.new', 'streak.days') else {})
        pre = None
        if e['id'] in ('study.exit',): pg.evaluate('()=>{capy.send("study.enter"); capy.tick(400);}')
        if e['id'] == 'focus.exit': pg.evaluate('()=>{capy.send("focus.enter"); capy.tick(400);}')
        if e['id'] == 'user.active': pg.evaluate('()=>{capy.send("user.idleLong"); capy.tick(400);}')
        if e['id'] == 'pwa.online': pg.evaluate('()=>{capy.send("pwa.offline"); capy.tick(400);}')
        if e['id'] == 'timer.stop': pg.evaluate('()=>{capy.send("timer.start"); capy.tick(400);}')
        r = pg.evaluate(JS_RM, [e['id'], payload])
        rm_media = pg.evaluate('()=>capy.get("reducedMotion")')
        ctx.close()
        ok = r['maxd'] <= 2.0 and r['parado_no_fim'] and rm_media
        if r['mundo_ms'] is not None: ok = ok and abs(r['mundo_ms'] - 200) <= 17
        # expressão final: precisa de uma reação de rosto, de uma troca de pose ou de uma mudança de estado/mundo
        reacted = bool(r['rostos']) or r['trocas'] > 0 or r['mundo_ms'] is not None or e['clipe'] in ('studying', 'thinking', 'reading', 'carrying', 'offline-wait', 'focus-breathe')
        r['reagiu'] = reacted
        ok = ok and reacted
        res[e['id']] = r
        if not ok: fails.append(e['id'])
    return {'resultado': 'passou' if not fails else 'falhou', 'falhas': fails, 'por_evento': res,
            'regra': 'deslocamento entre amostras de 50 ms medido nos cantos da caixa de cada parte (unidades do mundo), fora dos quadros de troca de pose (crossfade de 200 ms); loop parado no fim; transição de mundo em 200 ms'}

# ---------------------------------------------------------------- A11 (manifesto)
def a11(b):
    ctx, pg, errs, _ = new_page(b, INDEX + '?relogio=manual')
    man = pg.evaluate('()=>capy.debug.manifest()')
    dom = pg.evaluate('()=>[...document.querySelectorAll(".capy-char svg [id^=capy-]")].map(e=>e.id.slice(5))')
    ctx.close()
    plano = {'partes': [p['id'] for p in PLANO['partes']], 'clipes': [c['id'] for c in PLANO['clipes']], 'entradas': [e['id'] for e in PLANO['entradas']],
             'eventos': [e['id'] for e in PLANO['eventos']], 'estados': [s['id'] for s in PLANO['estados']]}
    diff = {}
    for k in plano:
        a, p = set(man[k]), set(plano[k])
        diff[k] = {'faltando': sorted(p - a), 'sobrando': sorted(a - p), 'n_plano': len(p), 'n_prototipo': len(a)}
    svg_missing = sorted(set(plano['partes']) - set(dom))
    ok = all(not v['faltando'] and not v['sobrando'] for v in diff.values()) and not svg_missing
    return {'resultado': 'passou' if ok else 'falhou', 'comparacao': diff, 'partes_sem_g_no_svg': svg_missing}

# ---------------------------------------------------------------- A12 (sossego) e A13 (prioridade)
def roteiro(b, nome):
    rot = json.load(open(os.path.join(ROOT, 'tools', 'roteiros', nome)))
    ctx, pg, errs, _ = new_page(b, INDEX + '?relogio=manual&semente=1')
    r = pg.evaluate(r"""
    (rot) => {
      const d = capy.director; d.microOn = false; d.autoIdle = false;
      if (rot.preparo) for (const p of rot.preparo) { if (p.set) capy.set(p.set, p.v); if (p.send) capy.send(p.send, p.payload || {}); }
      const ev = []; capy.on('*', e => ev.push(e));
      const t0 = capy.machine.now; let ti = 0;
      const passos = rot.passos.slice().sort((a, b) => a.t - b.t);
      const end = (rot.duracao_ms || passos[passos.length - 1].t + 3000);
      for (let t = 0; t <= end; t += 1000/60) {
        while (ti < passos.length && passos[ti].t <= t) { const p = passos[ti++]; if (p.send) capy.send(p.send, p.payload || {}); if (p.set) capy.set(p.set, p.v); }
        capy.tick(1000/60);
      }
      const reacoes = ev.filter(e => e.camada === 'diretor' && e.para === 'reacao').map(e => ({ t: +(e.t - t0).toFixed(0), evento: e.clipe }));
      const proativas = d.log.filter(l => l.tipo === 'reacao' && l.proativa).map(l => ({ t: l.t - Math.round(t0), evento: l.evento }));
      const baloes = d.log.filter(l => l.tipo === 'balao').map(l => ({ t: l.t - Math.round(t0), evento: l.evento, texto: l.texto }));
      const corpo = ev.filter(e => e.camada === 'corpo').map(e => ({ t: +(e.t - t0).toFixed(0), para: e.para, evento: e.evento || '' }));
      const mundo = ev.filter(e => e.camada === 'mundo').map(e => ({ t: +(e.t - t0).toFixed(0), para: e.para, aguardando: !!e.aguardando }));
      const rosto = ev.filter(e => e.camada === 'rosto-reacao' && e.para).map(e => ({ t: +(e.t - t0).toFixed(0), para: e.para, clipe: e.clipe }));
      return { reacoes, proativas, baloes, corpo, mundo, rosto, log: d.log.slice(-80) };
    }""", rot)
    ctx.close()
    return rot, r

def a12(b):
    rot, r = roteiro(b, 'sossego.json')
    pro = r['proativas']; gaps = [pro[i]['t'] - pro[i - 1]['t'] for i in range(1, len(pro))]
    acts = [c for c in r['corpo'] if c['para'].startswith('act-')]
    rot2, rq = roteiro(b, 'sossego_silencio.json')
    pq = rq['proativas']; bq = [x for x in rq['baloes']]
    ok = len(pro) <= 12 and len(r['baloes']) <= 3 and all(g >= 8000 for g in gaps) and len(pq) == 0 and len(bq) == 0 and not [c for c in rq['corpo'] if c['para'].startswith('act-')]
    return {'resultado': 'passou' if ok else 'falhou', 'eventos_enviados': len(rot['passos']), 'reacoes_proativas': len(pro), 'baloes': len(r['baloes']),
            'menor_intervalo_ms': min(gaps) if gaps else None, 'inicios_de_clipe': len(acts),
            'com_isQuiet': {'eventos_enviados': len(rot2['passos']), 'reacoes_proativas': len(pq), 'baloes': len(bq), 'clipes_de_corpo': len([c for c in rq['corpo'] if c['para'].startswith('act-')]), 'rostos': len(rq['rosto'])},
            'detalhe': {'proativas': pro, 'baloes': r['baloes']}}

def a13(b):
    rot, r = roteiro(b, 'prioridade.json')
    corpo = r['corpo']
    def first(para, after=0):
        for c in corpo:
            if c['para'] == para and c['t'] >= after: return c['t']
        return None
    # caso 1: greet em 0, goal.done em 200 -> celebrate-small no ponto de corte de greet (620)
    g = first('act-greet'); cs = first('act-celebrate-small')
    c1 = g is not None and cs is not None and 610 <= cs - g <= 640
    # caso 2: celebrate em 4000, deadline.soon em 4100 (fila expira) e outro em 5200 (toca depois do fim em 5800)
    cel = first('act-celebrate', 3000); dn = [c['t'] for c in corpo if c['para'] == 'act-deadline-nudge']
    c2 = cel is not None and all(t >= cel + 1800 - 17 for t in dn)
    # caso 3: study.enter em 9000 durante celebrate-small (pulo) começa no ponto de corte e nunca é perdido
    mw = [m for m in r['mundo'] if m['para'] == 'world-to-painted' and not m['aguardando']]
    c3 = bool(mw)
    ok = c1 and c2 and c3
    return {'resultado': 'passou' if ok else 'falhou', 'caso_goal_durante_greet': {'greet': g, 'celebrate_small': cs, 'passou': c1},
            'caso_deadline_durante_celebrate': {'celebrate': cel, 'deadline_nudge': dn, 'passou': c2},
            'caso_study_enter': {'transicoes': r['mundo'], 'passou': c3}, 'corpo': corpo}

# ---------------------------------------------------------------- A03, A04, A16 (balão e alvos)
def lum(c):
    c = [x / 255 for x in c]; c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
def ratio(a, b):
    la, lb = lum(a), lum(b); return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)

def a03(b):
    out = {}; ok = True
    for tema in ['claro', 'escuro']:
        for mundo in ['plano', 'pintado']:
            ctx, pg, errs, _ = new_page(b, INDEX + f'?relogio=manual&tema={tema}&mundo={mundo}', viewport={'width': 1200, 'height': 900}, wait=900)
            pg.evaluate('()=>{capy.send("plan.adjusted"); capy.tick(50);}')
            cols = pg.evaluate("""()=>{const b=document.querySelector('.capy-bubble'); const t=b.querySelector('.capy-bubble-text'); const cs=getComputedStyle(b), ct=getComputedStyle(t);
              const r=b.getBoundingClientRect(); return {bg:cs.backgroundColor, fg:ct.color, box:[r.x,r.y,r.width,r.height]}}""")
            png = pg.screenshot(); img = cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_COLOR)[..., ::-1]
            x, y, w, h = [int(v) for v in cols['box']]
            # 5 amostras do fundo real dentro do balão (longe do texto: cantos internos e meio da borda de baixo)
            pts = [(x + 6, y + 6), (x + w - 50, y + 4), (x + 6, y + h - 6), (x + w // 2, y + h - 4), (x + w - 50, y + h - 5)]
            amostras = [tuple(int(v) for v in img[py, px]) for px, py in pts]
            p = lambda s: tuple(int(float(v)) for v in s[s.index('(') + 1:s.index(')')].split(',')[:3])
            fg, bg = p(cols['fg']), p(cols['bg'])
            rr = ratio(fg, bg); rs = min(ratio(fg, a) for a in amostras)
            out[f'{tema}_{mundo}'] = {'texto': cols['fg'], 'fundo': cols['bg'], 'contraste_computado': round(rr, 2), 'menor_contraste_nas_amostras': round(rs, 2), 'amostras': amostras}
            ok = ok and rr >= 4.5 and rs >= 4.5
            ctx.close()
    return {'resultado': 'passou' if ok else 'falhou', 'medidas': out}

def a04(b):
    ctx, pg, errs, _ = new_page(b, INDEX + '?relogio=manual', viewport={'width': 390, 'height': 844})
    pg.evaluate('()=>{capy.send("plan.adjusted"); capy.tick(50);}')
    r = pg.evaluate("""()=>[...document.querySelectorAll('[data-touch]')].filter(e=>{const s=getComputedStyle(e); return s.display!=='none' && e.offsetParent!==null || e.classList.contains('capy-bubble-close')}).map(e=>{const r=e.getBoundingClientRect(); return {el:(e.dataset.evento||e.getAttribute('aria-label')||e.textContent||e.id||e.className).slice(0,40), w:+r.width.toFixed(1), h:+r.height.toFixed(1)}})""")
    ctx.close()
    small = [x for x in r if x['w'] < 44 or x['h'] < 44]
    return {'resultado': 'passou' if r and not small else 'falhou', 'alvos': len(r), 'menores_que_44': small, 'menor': min(r, key=lambda x: min(x['w'], x['h'])) if r else None}

def a16(b):
    ctx, pg, errs, _ = new_page(b, INDEX + '?relogio=manual', viewport={'width': 1200, 'height': 900})
    r = pg.evaluate("""async ()=>{
      const out = {};
      const btn = document.querySelector('[data-evento="goal.done"]'); btn.focus();
      const before = document.activeElement;
      capy.send('plan.adjusted'); capy.tick(20);
      const b = document.querySelector('.capy-bubble');
      out.role = b.getAttribute('role'); out.live = b.getAttribute('aria-live');
      out.foco_mantido = document.activeElement === before;
      out.visivel = !b.hidden; const txt = b.textContent.replace('×','').trim(); out.texto = txt;
      const dur = 4000 + 60 * txt.length; out.duracao_esperada = dur;
      let t = 0; while (!b.hidden && t < 12000) { capy.tick(20); t += 20; }
      out.sumiu_em_ms = t + 20;
      capy.send('plan.adjusted'.replace('adjusted','adjusted')); capy.machine.now += 0;
      // toque no botão de fechar
      capy.director.lastByEvent = {}; capy.send('network.error'); capy.tick(20);
      out.aberto_para_toque = !b.hidden; b.querySelector('.capy-bubble-close').click(); out.fecha_com_toque = b.hidden;
      // Esc
      capy.director.lastByEvent = {}; capy.send('proposal.failed'); capy.tick(20); out.aberto_para_esc = !b.hidden;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); out.fecha_com_esc = b.hidden;
      out.foco_final_mantido = document.activeElement === before;
      out.close_tabindex = b.querySelector('.capy-bubble-close').tabIndex;
      return out; }""")
    ctx.close()
    ok = r['role'] == 'status' and r['live'] == 'polite' and r['foco_mantido'] and r['foco_final_mantido'] and r['fecha_com_toque'] and r['fecha_com_esc'] and abs(r['sumiu_em_ms'] - r['duracao_esperada']) <= 40 and r['sumiu_em_ms'] <= 8000
    r['resultado'] = 'passou' if ok else 'falhou'
    return r

# ---------------------------------------------------------------- A10 (peso e rede)
def a10(b):
    subprocess.run(['node', os.path.join(ROOT, 'tools', 'build.mjs'), 'dist'], check=True, capture_output=True)
    peso = json.load(open(os.path.join(ROOT, 'dist', 'peso.json')))
    bgs = {f: os.path.getsize(os.path.join(ROOT, 'assets', 'bg', f)) for f in os.listdir(os.path.join(ROOT, 'assets', 'bg')) if f.endswith('.jpg')}
    ctx, pg, errs, reqs = new_page(b, 'file://' + os.path.join(ROOT, 'dist', 'capivara.html') + '?relogio=real', wait=600)
    pg.evaluate('()=>{capy.send("study.enter");}'); pg.wait_for_timeout(1800)
    ctx.close()
    ctx2, pg2, errs2, reqs2 = new_page(b, INDEX + '?relogio=real', wait=600)
    pg2.evaluate('()=>{capy.send("study.enter");}'); pg2.wait_for_timeout(1800)
    ctx2.close()
    folder = 'file://' + ROOT
    externas = [u for u in reqs + reqs2 if not (u.startswith(folder) or u.startswith('data:') or u.startswith('blob:'))]
    ok = peso['sem_imagens_bytes'] <= 300 * 1024 and all(v <= 150 * 1024 for v in bgs.values()) and not externas
    return {'resultado': 'passou' if ok else 'falhou', 'dist_sem_imagens_kb': round(peso['sem_imagens_bytes'] / 1024, 1), 'dist_total_kb': round(peso['total_bytes'] / 1024, 1),
            'fundos_kb': {k: round(v / 1024, 1) for k, v in bgs.items()}, 'requisicoes_externas': externas, 'erros_console_dist': errs[:5], 'erros_console_index': errs2[:5]}

# ---------------------------------------------------------------- execução
def main():
    args = sys.argv[1:]
    clips = None
    if '--clipes' in args:
        i = args.index('--clipes'); clips = args[i + 1].split(','); del args[i:i + 2]
    which = args or ['A01', 'A03', 'A04', 'A05', 'A06', 'A07', 'A08', 'A09', 'A10', 'A11', 'A12', 'A13', 'A14', 'A15', 'A16']
    rep = load_report(); C = rep.setdefault('criterios', {})
    allc = clips or list(CLIPS)
    with sync_playwright() as p:
        b = p.chromium.launch(args=ARGS)
        for w in which:
            t0 = time.time()
            if w == 'A01':
                subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'silhouette.py')], check=True, capture_output=True)
                s = json.load(open(os.path.join(ROOT, 'out', 'silhouette.json'))); C['A01'] = {'resultado': s['A01'], 'medidas_28px': {k: v for k, v in s['medidas'].items() if k.startswith('28')}, 'nota': s['nota']}
            elif w == 'A03': C['A03'] = a03(b)
            elif w == 'A04': C['A04'] = a04(b)
            elif w == 'A05': C['A05' + ('_fatia' if clips else '')] = a05(b, set(clips) if clips else None)
            elif w == 'A06':
                tj = os.path.join(ROOT, 'out', 'tremor.json')
                C['A06'] = json.load(open(tj))['A06'] if os.path.exists(tj) else {'resultado': 'não testado'}
            elif w == 'A07': C['A07' + ('_fatia' if clips else '')] = a07(b, allc)
            elif w == 'A08': C['A08'] = a08(b)
            elif w == 'A09': C['A09'] = a09(b)
            elif w == 'A10': C['A10'] = a10(b)
            elif w == 'A11': C['A11'] = a11(b)
            elif w == 'A12': C['A12'] = a12(b)
            elif w == 'A13': C['A13'] = a13(b)
            elif w in ('A14', 'A15'):
                if 'A14' in which and w == 'A15' and ('A14' + ('_fatia' if clips else '')) in C and C.get('_a1415_done'): continue
                r14, r15 = a14_a15(b, allc, blends=True)
                C['A14' + ('_fatia' if clips else '')] = r14; C['A15' + ('_fatia' if clips else '')] = r15; C['_a1415_done'] = True
            elif w == 'A16': C['A16'] = a16(b)
            k = w + ('_fatia' if clips and w in ('A05', 'A07', 'A14', 'A15') else '')
            if k in C: C[k]['segundos'] = round(time.time() - t0, 1)
            print(w, '->', C.get(k, {}).get('resultado'), f'({time.time() - t0:.1f} s)', flush=True)
            save(rep)
        C.pop('_a1415_done', None)
        b.close()
    save(rep)

if __name__ == '__main__':
    main()
