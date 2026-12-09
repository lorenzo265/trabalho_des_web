// Gera docs/arquitetura/fluxo-da-ia.html (node docs/arquitetura/fluxo-da-ia.build.mjs): fluxograma do que a IA faz no EduMind (SVG estático, sem script na página).
import { writeFileSync } from 'node:fs';

const LANES = ['Aluno', 'API do EduMind', 'Banco de dados', 'Modelo de IA'];
const LW = 190, BW = 140, BH = 44, PAD = 25, TOP0 = 56, PITCH = 70;
const W = LW * 4, H = 790;
const left = (l) => l * LW + PAD;
const right = (l) => l * LW + PAD + BW;
const cx = (l) => l * LW + LW / 2;
const top = (r) => TOP0 + (r - 1) * PITCH;
const mid = (r) => top(r) + BH / 2;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const out = [];
const text = (x, y, s, cls = 'tx', anchor = 'middle') => out.push(`<text class="${cls}" x="${x}" y="${y}" text-anchor="${anchor}">${esc(s)}</text>`);
function box(l, r, lines, cls = 'bx', tcls = 'tx') {
  const y = top(r);
  out.push(`<rect class="${cls}" x="${left(l)}" y="${y}" width="${BW}" height="${BH}" rx="4"/>`);
  if (lines.length === 1) text(cx(l), y + 26, lines[0], tcls);
  else { text(cx(l), y + 19, lines[0], tcls); text(cx(l), y + 34, lines[1], tcls); }
}
function arrow(r, from, to, label, y = mid(r)) {
  const [x1, x2] = to > from ? [right(from), left(to) - 1] : [left(from), right(to) + 1];
  out.push(`<line class="ln" x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" marker-end="url(#ah)"/>`);
  if (label) text((x1 + x2) / 2, y - 7, label, 'lb');
}

// fundo: faixa da IA (fora do EduMind), separadores e cabeçalhos
out.push(`<rect class="out" x="${LW * 3}" y="0" width="${LW}" height="${H}"/>`);
for (const x of [LW, LW * 2]) out.push(`<line class="sep" x1="${x}" y1="0" x2="${x}" y2="${H - 40}"/>`);
out.push(`<line class="edge" x1="${LW * 3}" y1="0" x2="${LW * 3}" y2="${H}"/>`);
LANES.forEach((n, i) => text(cx(i), 26, n, 'hd'));
out.push(`<line class="sep" x1="0" y1="40" x2="${W}" y2="40"/>`);

// espinha: o caminho de cada pergunta pela API (r8 → r9 tracejado: o aluno decide depois)
for (let r = 1; r <= 9; r++) {
  out.push(`<line class="ln${r === 8 ? ' dash' : ''}" x1="${cx(1)}" y1="${top(r) + BH}" x2="${cx(1)}" y2="${top(r + 1) - 1}" marker-end="url(#ah)"/>`);
}
text(cx(1) - 8, top(9) - 9, 'depois, quando o aluno decide', 'lb', 'end');

// 1 pergunta → 2 grava → 3 monta o pedido
box(0, 1, ['Faz uma pergunta']); box(1, 1, ['Confere login', 'e limites']); arrow(1, 0, 1, 'envia');
box(1, 2, ['Grava a pergunta']); box(2, 2, ['Conversa']); arrow(2, 1, 2, 'grava');
box(1, 3, ['Monta o pedido']); box(2, 3, ['Situação, PDFs', 'e histórico']); arrow(3, 2, 1, 'lê');
// 4 escolhe o modelo → caixa da IA com os três modos
box(1, 4, ['Escolhe o modelo']);
const iy = top(4) - 14, ih = 140;
out.push(`<rect class="bx" x="${left(3)}" y="${iy}" width="${BW}" height="${ih}" rx="4"/>`);
text(cx(3), iy + 17, 'Um modelo por vez', 'tx b');
[['Claude', 'com ferramentas'], ['OpenRouter', 'só texto'], ['Demonstração', 'no ar hoje']].forEach(([n, s], i) => {
  const y = iy + 26 + i * 37, live = i === 2;
  out.push(`<rect class="${live ? 'inv' : 'sub'}" x="${left(3) + 8}" y="${y}" width="${BW - 16}" height="32" rx="3"/>`);
  text(cx(3), y + 14, n, live ? 'tx b ivt' : 'tx b');
  text(cx(3), y + 27, s, live ? 'sm ivt' : 'sm');
});
arrow(4, 1, 3, 'regras + dados');
// 5 texto aos poucos
box(1, 5, ['Repassa o texto']); arrow(5, 3, 1, 'texto aos poucos'); box(0, 5, ['Lê a resposta', 'chegando']); arrow(5, 1, 0, 'mostra');
// 6–7 pedido de mudança → proposta
box(3, 6, ['Pede uma mudança', '(Claude ou demo)']); box(1, 6, ['Valida o pedido']); arrow(6, 3, 1, 'pedido de mudança');
box(1, 7, ['Grava a proposta']); box(2, 7, ['Proposta pendente', 'vale 24 h']); arrow(7, 1, 2, 'grava');
// 8 fecha o turno
box(1, 8, ['Fecha o turno']); box(0, 8, ['Vê o cartão', 'da proposta']); arrow(8, 1, 0, 'cartão');
box(2, 8, ['Resposta', 'na conversa']); arrow(8, 1, 2, 'grava');
// 9 confirmar → aplica
box(0, 9, ['Confirmar'], 'yel', 'tx b yt'); box(1, 9, ['Confere de novo', 'e aplica']); arrow(9, 0, 1, '');
box(2, 9, ['Metas, tópicos', 'ou plano']); arrow(9, 1, 2, 'aplica');
// 10 devolve o que mudou
box(1, 10, ['Devolve o que mudou']); box(0, 10, ['Telas se atualizam']); arrow(10, 1, 0, '');
// zonas embaixo
out.push(`<line class="sep" x1="12" y1="${H - 26}" x2="${LW * 3 - 12}" y2="${H - 26}"/>`);
text(LW * 1.5, H - 9, 'dentro do EduMind', 'lb');
text(cx(3), H - 9, 'fora do EduMind', 'lb');

const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Fluxograma de um turno do Professor Tutor: a pergunta passa pela API, que lê a situação do aluno no banco e chama um modelo de IA; a IA devolve texto e, no máximo, um pedido de mudança, que vira proposta pendente; só quando o aluno clica em Confirmar a API grava a mudança no banco. Nenhuma seta vai da IA para o banco.">
<defs><marker id="ah" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0 L8,4 L0,8 z" class="ahd"/></marker></defs>
${out.join('\n')}
</svg>`;

const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>IA no EduMind</title>
<meta name="claude:search" content="Fluxograma técnico de como a inteligência artificial funciona hoje no app EduMind: o caminho de uma pergunta ao Professor Tutor, o que vai para o modelo, os três modos (Claude, OpenRouter, demonstração) e as propostas que o aluno confirma. Página de leitura com um diagrama de raias, tabelas e listas, em preto, branco, cinza concreto e um destaque amarelo. Também serve como diagrama de arquitetura ou explicação do fluxo do chatbot.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
/* VOICE work: diagrama técnico para o grupo e o professor, seco e exato
   IDEA prancha de arquiteto: um caminho único (a API) cortando raias, com a raia da IA fora do prédio
   PICTURE fluxograma de raias de um turno do Tutor; o amarelo marca o único ponto que grava mudanças: o Confirmar do aluno
   COLOUR branco, preto, planos de concreto #d8d8d4, amarelo de segurança #ffe600 só no Confirmar; noite #1a1a19
   TYPE Hanken Grotesk 500/700 nos títulos, Hanken Grotesk 400 no texto
   LAYOUT título e números no topo; diagrama largo com a legenda ao lado; depois dados e modos em duas colunas; no celular empilha e o diagrama rola de lado */
:root{color-scheme:light dark;--bg:light-dark(#ffffff,#1a1a19);--ink:light-dark(#111111,#ecece8);--muted:light-dark(#55554f,#a8a8a1);--plane:light-dark(#d8d8d4,#2c2c2a);--soft:light-dark(#f1f1ef,#232322);--rule:light-dark(#c4c4bf,#3d3d3a);--yel:#ffe600}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
html,body{margin:0}
body{background:var(--bg);color:var(--ink);font:16px/1.55 "Hanken Grotesk",system-ui,sans-serif;overflow-x:clip}
.band{padding-block:clamp(28px,4vw,56px);padding-left:max(5vw,16px);padding-right:max(5vw,16px)}
.wrap{max-width:1240px;margin:0 auto}
h1{font-weight:600;font-size:clamp(30px,4.2vw,48px);line-height:1.05;letter-spacing:-.02em;margin:0 0 14px;max-width:22ch;text-wrap:balance}
h2{font-weight:600;font-size:22px;line-height:1.2;letter-spacing:-.01em;margin:0 0 12px;text-wrap:balance}
p{margin:0 0 12px}
.lead{max-width:68ch;font-size:17px}
.figs{display:grid;grid-template-columns:repeat(auto-fit,minmax(10em,1fr));gap:0;margin-top:24px;border-top:1px solid var(--ink)}
.figs div{padding:12px 12px 4px 0}
.figs b{display:block;font-size:clamp(20px,2.6vw,34px);font-weight:600;line-height:1.1;white-space:nowrap}
.figs span{color:var(--muted);font-size:14px}
.top{background:var(--plane)}
.flow{display:grid;gap:20px clamp(24px,4vw,48px);align-items:start}
@media(min-width:1100px){.flow{grid-template-columns:minmax(0,820px) minmax(0,1fr)}.flow figcaption{position:sticky;top:24px}}
.rule{border-top:1px solid var(--rule)}
.key{list-style:none;padding:0;margin:16px 0 0}
.key li{display:flex;gap:10px;align-items:center;margin:8px 0;font-size:15px}
.k{flex:none;width:28px;height:18px;border-radius:3px;border:1.2px solid var(--ink)}
.kin{background:var(--ink)}
.kyel{background:var(--yel);border-color:#111}
.kdash{border:0;height:0;border-top:2px dashed var(--ink)}
.kout{background:var(--plane);border-color:var(--rule)}
figure{margin:0}
.scroll{overflow-x:auto}
.hint{display:none;font-size:14px;color:var(--muted);margin:0 0 8px}
@media(max-width:680px){.hint{display:block}}
.scroll svg{display:block;width:100%;min-width:640px;max-width:820px;height:auto}
figcaption{font-size:16px;max-width:60ch}
svg .out{fill:var(--plane)}
svg .sep{stroke:var(--rule);stroke-width:1}
svg .edge{stroke:var(--ink);stroke-width:2}
svg .bx{fill:var(--bg);stroke:var(--ink);stroke-width:1.2}
svg .sub{fill:var(--soft);stroke:var(--rule)}
svg .inv{fill:var(--ink)}
svg .yel{fill:var(--yel);stroke:#111;stroke-width:1.6}
svg .ln{stroke:var(--ink);stroke-width:1.4;fill:none}
svg .dash{stroke-dasharray:5 4}
svg .ahd{fill:var(--ink)}
svg text{font-family:"Hanken Grotesk",system-ui,sans-serif}
svg .tx{fill:var(--ink);font-size:12.5px}
svg .b{font-weight:700}
svg .sm{fill:var(--muted);font-size:11.5px}
svg .ivt{fill:var(--bg)}
svg .yt{fill:#111}
svg .hd{fill:var(--ink);font-size:13px;font-weight:700}
svg .lb{fill:var(--muted);font-size:11.5px;paint-order:stroke;stroke:var(--bg);stroke-width:4px;stroke-linejoin:round}
dl{margin:0 0 28px;display:grid;grid-template-columns:9.5em minmax(0,1fr);border-top:1px solid var(--ink)}
dt,dd{margin:0;padding:9px 0;border-bottom:1px solid var(--rule)}
dt{font-weight:600;padding-right:12px}
table{border-collapse:collapse;width:100%;font-size:15px}
th,td{text-align:left;vertical-align:top;padding:9px 10px 9px 0;border-bottom:1px solid var(--rule)}
th{font-weight:600;border-bottom:1px solid var(--ink);font-size:14px}
td code,dd code,p code{font-size:13px;background:var(--soft);padding:1px 4px;border-radius:3px}
.live{background:var(--ink);color:var(--bg);font-size:12px;font-weight:700;padding:2px 6px;border-radius:3px;white-space:nowrap}
.note{font-size:14px;color:var(--muted)}
.cols{display:grid;gap:clamp(20px,3vw,40px)}
@media(min-width:760px){.cols{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
ul{margin:0 0 12px;padding-left:1.1em}
li{margin:4px 0}
.states{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0 0;padding:0;list-style:none}
.states li{margin:0;border:1px solid var(--ink);border-radius:4px;padding:6px 10px;font-size:14px;background:var(--bg)}
.states .arr{border:0;padding:0;background:none;color:var(--muted)}
.states .ok{background:var(--yel);color:#111;border-color:#111}
.foot{font-size:13px;color:var(--muted);border-top:1px solid var(--rule)}
@media(max-width:600px){dl{grid-template-columns:minmax(0,1fr)}dt{border-bottom:0;padding-bottom:0}table{font-size:13px}th,td{padding:6px 4px}.stack thead{display:none}.stack tr{display:grid;padding-block:10px;border-bottom:1px solid var(--rule)}.stack td{display:flex;justify-content:space-between;gap:12px;border:0;padding:3px 0}.stack td::before{content:attr(data-l);font-weight:600;flex:none}}
</style>
</head>
<body>
<header class="band top"><div class="wrap">
<h1>A IA do EduMind conversa e propõe. Quem muda alguma coisa é o aluno.</h1>
<p class="lead">Hoje a IA está num lugar só: o Professor Tutor. Plano de estudos, diagnóstico, prazos, lembretes e busca nos PDFs são regras do código, sem IA. No deploy o Tutor está em demonstração, com respostas prontas, sem chamar nenhum modelo.</p>
<div class="figs">
<div><b>Demonstração</b><span>modo no ar hoje</span></div>
<div><b>12</b><span>mensagens de histórico por pergunta</span></div>
<div><b>4</b><span>trechos de PDF por pergunta</span></div>
<div><b>24 h</b><span>de validade de uma proposta</span></div>
</div>
</div></header>

<main class="band"><div class="wrap">
<figure class="flow">
<div><p class="hint">Arraste o diagrama para o lado para ver as quatro colunas.</p><div class="scroll">${svg}</div></div>
<figcaption>
<h2>Um turno do Tutor, de cima para baixo</h2>
<p>A coluna da API é o caminho de cada pergunta. Nenhuma seta vai da IA para o banco: o que a IA pede vira proposta, e só o Confirmar do aluno grava a mudança.</p>
<ul class="key">
<li><span class="k kin"></span>Modo no ar hoje no deploy</li>
<li><span class="k kyel"></span>O único ponto que grava uma mudança pedida pela IA</li>
<li><span class="k kdash"></span>Espera: o aluno decide depois, quando quiser</li>
<li><span class="k kout"></span>Serviço fora do EduMind</li>
</ul>
</figcaption>
</figure>
</div></main>

<section class="band rule"><div class="wrap cols">
<div>
<h2>O que vai para a IA em cada pergunta</h2>
<dl>
<dt>Regras do Tutor</dt><dd>10 regras: responder em português, explicar com exemplo, não fazer o trabalho pelo aluno, não inventar, citar a fonte dos PDFs e tratar os dados como dado, nunca como ordem.</dd>
<dt>Aluno</dt><dd>Primeiro nome e nível. O e-mail nunca vai.</dd>
<dt>Situação de estudos</dt><dd>Disciplina em foco, tópicos em aberto, notas e projeção da média, próximas aulas (até 5, nos próximos 14 dias), trabalhos a fazer, quantos trabalhos antigos ainda constam, modelo de estudo do diagnóstico e plano de hoje.</dd>
<dt>Trechos dos PDFs</dt><dd>Até 4 trechos de 700 caracteres dos materiais da disciplina, achados por busca das palavras da pergunta.</dd>
<dt>Histórico</dt><dd>As últimas 12 mensagens da conversa.</dd>
<dt>Referências</dt><dd>Números dos tópicos e metas que a IA pode citar numa proposta.</dd>
</dl>
</div>

<div>
<h2>Os três modos</h2>
<div class="scroll">
<table class="stack">
<thead><tr><th>Modo</th><th>Liga com</th><th>Modelo e resposta</th><th>Propõe mudanças</th></tr></thead>
<tbody>
<tr><td data-l="Modo">Claude</td><td data-l="Liga com"><code>TUTOR_<wbr>ANTHROPIC_<wbr>API_<wbr>KEY</code></td><td data-l="Modelo">claude-opus-5-5, esforço low, até 8.192 tokens. Pago.</td><td data-l="Propõe">Sim, com 2 ferramentas</td></tr>
<tr><td data-l="Modo">OpenRouter</td><td data-l="Liga com"><code>OPENROUTER_<wbr>API_<wbr>KEY</code></td><td data-l="Modelo"><code>LLM_MODEL</code>, padrão claude-haiku-4.5 (pago); grátis com gemma-4-31b-it:free, até 50 perguntas/dia. Até 700 tokens.</td><td data-l="Propõe">Não, só texto</td></tr>
<tr><td data-l="Modo">Demonstração <span class="live">no ar</span></td><td data-l="Liga com">Nenhuma chave</td><td data-l="Modelo">Nenhum: respostas prontas, sem custo.</td><td data-l="Propõe">Sim, por frases fixas</td></tr>
</tbody>
</table>
</div>
<p class="note">Com as duas chaves, vale a do Claude. Na demonstração, "terminei Normalização" ou "tenho prova de Redes sexta" geram um cartão de proposta.</p>
</div>
</div></section>

<section class="band" style="background:var(--soft)"><div class="wrap">
<h2>O que a IA pode propor, e o que nunca faz</h2>
<div class="cols">
<div>
<p><strong>Pode propor, sempre num cartão que o aluno confirma:</strong></p>
<ul>
<li>criar uma meta de hoje até daqui a 6 dias</li>
<li>marcar uma meta como feita ou mudar o dia dela</li>
<li>mudar o status ou o prazo de um tópico</li>
<li>avisar uma prova (até 60 dias à frente)</li>
<li>pouco tempo na semana, trabalho já pronto ou foco numa disciplina</li>
</ul>
<p class="note">No máximo uma proposta por resposta, com até 10 ações. Ao confirmar, a API confere tudo de novo antes de gravar.</p>
</div>
<div>
<p><strong>Nunca:</strong></p>
<ul>
<li>apaga nada</li>
<li>mexe em notas, pesos ou tempo estudado</li>
<li>mexe na conta ou nos dados do LEX</li>
<li>muda textos escritos pelo aluno</li>
</ul>
<p><strong>O caminho de uma proposta</strong></p>
<ul class="states">
<li>Pendente</li><li class="arr">→</li><li class="ok">Feita</li><li>Recusada</li><li>Expirou (24 h)</li><li>Não foi possível</li>
</ul>
<p class="note">"Não foi possível" aparece quando algo mudou desde a proposta. Nesse caso nada é alterado.</p>
</div>
</div>
</div></section>

<section class="band"><div class="wrap cols">
<div>
<h2>Onde não tem IA</h2>
<ul>
<li><strong>Plano de estudos e diagnóstico:</strong> um motor de regras calcula os próximos 7 dias.</li>
<li><strong>Prazos e lembretes:</strong> regras fixas, as mesmas na API e no app.</li>
<li><strong>Busca nos PDFs:</strong> busca por palavras no banco (SQLite FTS5).</li>
<li><strong>LEX:</strong> a importação e a sincronização leem o portal com regras fixas.</li>
</ul>
<p class="note">Essas partes funcionam igual com ou sem chave de IA.</p>
</div>
<div>
<h2>Proteções em cada pergunta</h2>
<ul>
<li>Até 20 perguntas por minuto por aluno, e uma resposta por vez.</li>
<li>Os dados e os PDFs vão marcados como dado: o texto de um PDF não vira ordem para a IA.</li>
<li>Se a resposta cair no meio, o que chegou fica gravado com o aviso "[resposta interrompida]".</li>
<li>Uma falha da IA vira uma mensagem amigável na tela, nunca um erro técnico.</li>
</ul>
</div>
</div></section>

<footer class="band foot"><div class="wrap">Fonte: código da branch main do EduMind (commit aadd750): apps/api/src/modules/chat, apps/api/src/modules/proposals e packages/contracts. 09/12/2026.</div></footer>
</body>
</html>
`;
writeFileSync(new URL('./fluxo-da-ia.html', import.meta.url), html);
console.log('ok', html.split('\n').length, 'linhas');
