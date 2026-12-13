// T03: testes do motor em Node.  node tools/test_machine.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
require('../src/data.js'); require('../src/rig.js');
const M = require('../src/machine.js');

let n = 0, fail = 0;
function t(name, fn) { n++; try { fn(); console.log('ok  ', name); } catch (e) { fail++; console.log('FALHA', name, '\n     ', e.message); } }
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
const C = M.CURVES, idx = (n) => M.CURVE_NAMES.indexOf(n);

t('curvas: extremos e meio', () => {
  for (const nm of ['linear', 'ease-in', 'ease-out', 'ease-in-out', 'sine', 'back-out']) {
    const f = C[idx(nm)]; assert.ok(near(f(0), 0) && near(f(1), 1), nm);
  }
  assert.ok(near(C[idx('linear')](0.3), 0.3));
  assert.ok(near(C[idx('ease-in-out')](0.5), 0.5, 2e-3));
  assert.ok(C[idx('ease-in')](0.25) < 0.25 && C[idx('ease-out')](0.25) > 0.25);
  let max = 0; for (let u = 0; u <= 1; u += 0.01) max = Math.max(max, C[idx('back-out')](u));
  assert.ok(max > 1.05, 'back-out passa do alvo: ' + max);
});

t('interpolação de trilha (idle-breathe, torso)', () => {
  const tr = M.CLIPS['idle-breathe'].tracks.torso, o = {};
  M.sampleTrack(tr, 0, o); assert.ok(near(o.sx, 1) && near(o.sy, 1));
  M.sampleTrack(tr, 1700, o); assert.ok(near(o.sx, 0.992) && near(o.sy, 1.025));
  M.sampleTrack(tr, 850, o); assert.ok(o.sy > 1 && o.sy < 1.025);
  M.sampleTrack(tr, 9999, o); assert.ok(near(o.sy, 1));
});

t('curva step mantém o valor até o quadro-chave', () => {
  const tr = [[0, 0, 0, 0, 1, 1, 0, 0], [400, 0, 5, 0, 1, 1, 0, idx('step')], [500, 0, 10, 0, 1, 1, 1, 0]], o = {};
  M.sampleTrack(tr, 399, o); assert.equal(o.y, 0);
  M.sampleTrack(tr, 400, o); assert.equal(o.y, 5);
});

t('trilha de um quadro vale como constante', () => {
  const o = {}; M.sampleTrack(M.CLIPS.reading.tracks['leg-back-near'], 1234, o); assert.equal(o.a, 0);
});

function fresh() { const m = new M(); m.frame(); return m; }

t('fim de clipe: celebrate-small dura 900 ms e volta ao repouso', () => {
  const m = fresh(); const ev = [];
  m.on('*', (e) => ev.push(e));
  m.set('celebrateLevel', 1); assert.equal(m.fire('celebrate', { prio: 4 }), 'iniciado');
  const t0 = m.now; m.advance(1000);
  const ini = ev.find((e) => e.camada === 'corpo' && e.para === 'act-celebrate-small');
  const fim = ev.find((e) => e.camada === 'corpo-fim' && e.de === 'act-celebrate-small');
  assert.ok(ini && fim); assert.ok(Math.abs((fim.t - ini.t) - 900) <= 17, 'duração ' + (fim.t - ini.t));
  assert.equal(m.body.state, 'idle'); assert.ok(ini.t === t0);
});

t('ponto de corte: goal.done durante greet entra em 620 ms', () => {
  const m = fresh(); const ev = []; m.on('*', (e) => ev.push(e));
  m.fire('greet', { prio: 3, interrupt: false }); m.advance(100);
  m.set('celebrateLevel', 1); assert.equal(m.fire('celebrate', { prio: 4, interrupt: true }), 'aguardando-corte');
  m.advance(700);
  const s = ev.find((e) => e.camada === 'corpo' && e.para === 'act-celebrate-small');
  assert.ok(s && s.t >= 620 && s.t <= 637, 't ' + (s && s.t));
});

t('fila: deadline.soon durante celebrate é descartado se a fila expira', () => {
  const m = fresh(); const ev = []; m.on('*', (e) => ev.push(e));
  m.set('celebrateLevel', 2); m.fire('celebrate', { prio: 4 }); m.advance(100);
  assert.equal(m.fire('nudge', { prio: 3, interrupt: false }), 'na-fila');
  m.advance(2500);
  assert.ok(!ev.some((e) => e.para === 'act-deadline-nudge'), 'não deveria tocar');
});

t('fila: deadline.soon perto do fim de celebrate toca depois', () => {
  const m = fresh(); const ev = []; m.on('*', (e) => ev.push(e));
  m.set('celebrateLevel', 2); m.fire('celebrate', { prio: 4 }); m.advance(1000);
  assert.equal(m.fire('nudge', { prio: 3, interrupt: false }), 'na-fila');
  m.advance(1500);
  const s = ev.find((e) => e.para === 'act-deadline-nudge'); assert.ok(s && s.t >= 1800 && s.t < 1820, 't ' + (s && s.t));
});

t('estado base: isStudying troca idle por studying; nunca dorme estudando', () => {
  const m = fresh(); m.set('isStudying', true); m.advance(20); assert.equal(m.body.state, 'studying');
  assert.equal(m.fire('sleep', { prio: 2 }), 'ignorado');
  m.set('isStudying', false); m.advance(20); assert.equal(m.body.state, 'idle');
});

t('sono: fall-asleep liga isAsleep e vai para sleeping; wake volta', () => {
  const m = fresh(); m.fire('sleep', { prio: 2 }); m.advance(2300);
  assert.equal(m.inputs.isAsleep, true); assert.equal(m.body.state, 'sleeping');
  m.fire('tap', { prio: 4 }); assert.equal(m.body.state, 'act-wake'); m.advance(1200); assert.equal(m.body.state, 'idle');
});

t('movimento reduzido: reação só de rosto, corpo parado', () => {
  const m = fresh(); m.set('reducedMotion', true); m.set('celebrateLevel', 1);
  assert.equal(m.fire('celebrate', { prio: 4 }), 'reduzido'); m.frame();
  assert.equal(m.body.state, 'idle'); assert.equal(m.faceTarget(), 'happy');
  const a = JSON.stringify(m.frame().pose.torso); m.advance(500); const b = JSON.stringify(m.frame().pose.torso);
  assert.equal(a, b, 'loop parado'); m.advance(1000); assert.equal(m.faceTarget(), 'neutral');
});

t('mundo: isPainted roda to-painted e termina em world-painted', () => {
  const m = fresh(); m.set('isPainted', true); m.advance(20); assert.equal(m.world.state, 'world-to-painted');
  m.advance(1450); assert.equal(m.world.state, 'world-painted');
  const f = m.frame(); assert.equal(f.layers['layer-strokes-large'], 1); assert.equal(f.layers['layer-flat-outline'], 0);
});

t('determinismo: mesma sequência, mesma pose', () => {
  const run = () => { const m = fresh(); m.set('celebrateLevel', 2); m.fire('celebrate'); m.advance(333); m.fire('nod'); m.advance(777); return JSON.stringify(m.frame().pose); };
  assert.equal(run(), run());
});

t('mistura adaptativa: studying -> nod não salta mais de 6 unidades por quadro', () => {
  const m = fresh(); m.set('isStudying', true); m.advance(1000); m.frame();
  m.set('isStudying', false); m.fire('nod', { prio: 4 });
  let prev = m.frame().pose, maxd = 0, maxr = 0;
  for (let i = 0; i < 90; i++) {
    m.advance(1000 / 60); const p = m.frame().pose;
    for (const k in p) { if (k.startsWith('layer') || k === 'scene-wipe') continue; maxd = Math.max(maxd, Math.abs(p[k].x - prev[k].x), Math.abs(p[k].y - prev[k].y)); maxr = Math.max(maxr, Math.abs(p[k].rot - prev[k].rot)); }
    prev = p;
  }
  assert.ok(maxd <= 6 && maxr <= 12, `max ${maxd.toFixed(2)} u, ${maxr.toFixed(2)} graus`);
});

console.log(`\n${n - fail} de ${n} testes passaram`);
process.exit(fail ? 1 : 0);
