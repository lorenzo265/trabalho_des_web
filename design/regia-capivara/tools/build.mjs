// Build da Régia.
//   node tools/build.mjs data   -> src/data.js (plano.json compactado, fonte única dos clipes)
//   node tools/build.mjs dist   -> dist/capivara.html autocontido (CSS, JS, dados e fundos embutidos)
//   node tools/build.mjs        -> os dois
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const P = (...a) => path.join(ROOT, ...a);
const CURVAS = ['linear', 'ease-in', 'ease-out', 'ease-in-out', 'sine', 'back-out', 'step'];
const r3 = (v) => Math.round(v * 1000) / 1000;

function buildData() {
  const d = JSON.parse(fs.readFileSync(P('data', 'plano.json'), 'utf8'));
  const partes = d.partes.map((p) => [p.id, p.pai, p.pivo[0], p.pivo[1], p.z, p.repouso || null]);
  const clipes = d.clipes.map((c) => {
    const t = {};
    for (const k of c.quadros_chave) {
      const ci = CURVAS.indexOf(k.curva);
      if (ci < 0) throw new Error('curva desconhecida ' + k.curva + ' em ' + c.id);
      (t[k.parte] ||= []).push([k.t_ms, r3(k.x), r3(k.y), r3(k.rot), r3(k.esc_x), r3(k.esc_y), r3(k.alpha), ci]);
    }
    for (const arr of Object.values(t)) arr.sort((a, b) => a[0] - b[0]);
    return {
      id: c.id, d: c.duracao_ms, l: c.loop ? 1 : 0, c: c.camada, e: c.expressao, p: c.adereco,
      k: c.ponto_de_corte_ms, r: c.movimento_reduzido, t,
    };
  });
  const eventos = d.eventos.map((e) => ({
    id: e.id, app: e.evento_do_app, reacao: e.reacao, clipe: e.clipe, entrada: e.entrada,
    prio: e.prioridade, int: e.interrompe ? 1 : 0, dur: e.duracao_ms, mundo: e.mundo,
    rm: e.movimento_reduzido, min: e.intervalo_minimo_ms, sup: e.suposicao ? 1 : 0, balao: e.balao_exemplo,
  }));
  const entradas = d.entradas.map((e) => [e.id, e.tipo, e.padrao]);
  const estados = d.estados.map((s) => [s.id, s.camada, s.clipe, s.loop ? 1 : 0]);
  const transicoes = d.transicoes.map((s) => [s.de, s.para, s.condicao, s.duracao_ms]);
  const out = {
    versao: d.versao, nome: d.nome.escolhido, partes, clipes, eventos, entradas, estados, transicoes,
    regras: d.regras, curvas: CURVAS.map((n) => [n, d.curvas[n]]),
    expressoes: d.expressoes.map((x) => [x.id, x.nome]),
    poses: d.poses.map((x) => [x.id, x.nome]),
    paleta: d.marca.paleta.map((c) => [c.id, c.hex]),
  };
  const json = JSON.stringify(out);
  const js = '/* gerado por tools/build.mjs a partir de data/plano.json; não editar */\n' +
    '(function (g) { g.CAPY_DATA = ' + json + '; })(typeof window !== "undefined" ? window : globalThis);\n';
  fs.writeFileSync(P('src', 'data.js'), js);
  const clipBytes = JSON.stringify(clipes).length;
  console.log(`src/data.js: ${js.length} bytes (clipes ${clipBytes} bytes, ${d.clipes.reduce((s, c) => s + c.quadros_chave.length, 0)} quadros-chave)`);
}

function buildFundos() {
  // fundos em data URI: o Chrome não aceita textura WebGL de imagem aberta por file://
  const dir = P('assets', 'bg'); const out = {};
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort()) out[f.replace('.jpg', '')] = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(dir, f)).toString('base64');
  const js = '/* gerado por tools/build.mjs a partir de assets/bg/*.jpg; não editar */\n(function (g) { g.CAPY_FUNDOS = ' + JSON.stringify(out) + '; })(window);\n';
  fs.writeFileSync(P('src', 'fundos.js'), js);
  console.log(`src/fundos.js: ${js.length} bytes`);
}

function buildDist() {
  let html = fs.readFileSync(P('index.html'), 'utf8');
  // CSS
  html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, f) => `<style>\n${fs.readFileSync(P(f), 'utf8')}\n</style>`);
  // scripts
  html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, f) => {
    const code = fs.readFileSync(P(f), 'utf8').replace(/<\/script/g, '<\\/script');
    return `<script>/* ${f} */\n${code}\n</script>`;
  });
  // fundos: já entram como data URI em src/fundos.js (não contam no orçamento de 300 KB, que é sem imagens)
  const imgBytes = fs.statSync(P('src', 'fundos.js')).size;
  fs.mkdirSync(P('dist'), { recursive: true });
  fs.writeFileSync(P('dist', 'capivara.html'), html);
  const total = Buffer.byteLength(html);
  const semImg = total - imgBytes;
  fs.writeFileSync(P('dist', 'peso.json'), JSON.stringify({ total_bytes: total, imagens_bytes: imgBytes, sem_imagens_bytes: semImg }, null, 1));
  console.log(`dist/capivara.html: ${total} bytes, sem imagens ${semImg} bytes (${(semImg / 1024).toFixed(1)} KB)`);
}

const cmd = process.argv[2] || 'all';
if (cmd === 'data' || cmd === 'all') { buildData(); buildFundos(); }
if (cmd === 'fundos') buildFundos();
if (cmd === 'dist' || cmd === 'all') buildDist();
