/* rig.js: a Régia v3. Partes, pivôs, caminhos e expressões.
   Unidades: tela de 260 x 210, y para baixo, chão em y = 188, olhando para a direita.
   Toda a geometria está nas coordenadas do mundo em repouso; o pivô e a hierarquia vêm de plano.json.
   Canais de pose por parte: x, y, rot (somados ao repouso), sx, sy, a (valores absolutos).
   Exceção documentada no plano: em eyelid-top, sy é a fração de fechamento (0 aberto, 1 fechado). */
(function (G) {
  'use strict';
  const D = G.CAPY_DATA;

  const PAL = {};
  for (const [id, hex] of D.paleta) PAL[id] = hex;
  // cores de cena e adereços (fora da paleta do personagem)
  const CENA = {
    capa: '#3a4796', pagina: '#fbf7ee', pagina2: '#f1ead8', linhaPagina: '#bdb6a4',
    livro1: '#4a6fb5', livro2: '#e8a23a', livro3: '#6dbd8d', lombada: '#fbfaf6',
    zzz: '#6a7fd1', pensamento: '#b9b0dc', marca: '#3a4796', sombra: PAL['linha'],
    confete: ['#f2c340', '#e8836f', '#6a7fd1', '#6dbd8d'],
  };

  // ---------- utilidades de matriz 2D: [a, b, c, d, e, f] como em SVG matrix() ----------
  const I = [1, 0, 0, 1, 0, 0];
  function mul(M, N) {
    return [
      M[0] * N[0] + M[2] * N[1], M[1] * N[0] + M[3] * N[1],
      M[0] * N[2] + M[2] * N[3], M[1] * N[2] + M[3] * N[3],
      M[0] * N[4] + M[2] * N[5] + M[4], M[1] * N[4] + M[3] * N[5] + M[5],
    ];
  }
  function inv(M) {
    const det = M[0] * M[3] - M[1] * M[2] || 1e-9;
    const a = M[3] / det, b = -M[1] / det, c = -M[2] / det, d = M[0] / det;
    return [a, b, c, d, -(a * M[4] + c * M[5]), -(b * M[4] + d * M[5])];
  }
  function local(px, py, x, y, rot, sx, sy) {
    const r = rot * Math.PI / 180, co = Math.cos(r), si = Math.sin(r);
    const a = co * sx, b = si * sx, c = -si * sy, d = co * sy;
    return [a, b, c, d, px + x - (a * px + c * py), py + y - (b * px + d * py)];
  }
  function tfRot(cx, cy, deg) { return local(cx, cy, 0, 0, deg, 1, 1); }
  function apply(M, x, y) { return [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]; }

  // ---------- partes (ordem, pais, pivôs, z) ----------
  const PARTS = D.partes.map(([id, pai, px, py, z, rep], i) => ({ id, pai, px, py, z, rep: rep || {}, i }));
  const BY = {}; PARTS.forEach((p) => { BY[p.id] = p; });
  // ordem topológica (pais antes dos filhos)
  const TOPO = [];
  (function () {
    const seen = new Set();
    function visit(p) { if (seen.has(p.id)) return; if (p.pai && BY[p.pai]) visit(BY[p.pai]); seen.add(p.id); TOPO.push(p); }
    PARTS.forEach(visit);
  })();
  // ordem de desenho. Divergência registrada: o lápis é desenhado logo abaixo da orelha próxima
  // (z efetivo 11.9 em vez de 13) para ficar "atrás da orelha", como pede a marca.
  const ZFIX = { pencil: 11.9, 'leg-back-near': 5.5, 'leg-front-near': 5.5, 'legs-tucked': 5.6 };
  const DRAW = PARTS.slice().sort((a, b) => ((ZFIX[a.id] ?? a.z) - (ZFIX[b.id] ?? b.z)) || (a.i - b.i));
  const RENDER_ONLY = new Set(['root', 'body', 'layer-flat-outline', 'layer-strokes-large', 'layer-strokes-medium',
    'layer-strokes-detail', 'layer-light', 'scene-wipe']);

  function restPose() {
    const P = {};
    for (const p of PARTS) {
      P[p.id] = { x: 0, y: 0, rot: 0, sx: p.rep.esc_x ?? 1, sy: p.rep.esc_y ?? 1, a: p.rep.alpha ?? 1 };
    }
    return P;
  }

  // matrizes de mundo e alpha acumulado. eyelid-top: sy é fechamento, então a matriz usa sy = 1.
  // Repouso da cabeça (ajuste de desenho registrado no relatório): a cabeça fica um pouco mais baixa e
  // inclinada que na geometria do plano, como a capivara real carrega a cabeça. Os quadros-chave continuam
  // relativos ao repouso; a matriz fixa entra antes da pose, no espaço do pai.
  const HEAD_REST = { dy: 12, rot: 4, s: 0.9 };
  function world(pose) {
    const W = {}, A = {};
    const HR = (HEAD_REST.dy || HEAD_REST.rot || HEAD_REST.s) ? local(150, 118, 0, HEAD_REST.dy, HEAD_REST.rot, HEAD_REST.s || 1, HEAD_REST.s || 1) : null;
    for (const p of TOPO) {
      const v = pose[p.id];
      const sy = p.id === 'eyelid-top' ? 1 : v.sy;
      let L = local(p.px, p.py, v.x, v.y, v.rot, v.sx, sy);
      if (HR && p.id === 'head') L = mul(HR, L);
      const parent = p.pai && W[p.pai];
      W[p.id] = parent ? mul(parent, L) : L;
      A[p.id] = (p.pai && A[p.pai] !== undefined ? A[p.pai] : 1) * v.a;
    }
    // camadas de render não multiplicam o alpha do personagem
    return { W, A };
  }

  // ---------- geometria ----------
  // prim: { d, fill } | { d, stroke, w } ; extras: op (opacidade fixa), tf (matriz interna),
  // lod (lista de tamanhos em que some: 'p44', 'p28'), v (variante da boca), k (papel especial)
  const PENCIL_TF = tfRot(152, 82, -24);
  function pencilPrims() {
    // eixo local: u de -15 (borracha) a +15 (ponta), largura 5.5, centrado no pivô (152, 82)
    const h = 2.75, X = (u) => 152 + u, Y = (v) => 80.4 + v;
    const rect = (u0, u1) => `M${X(u0)} ${Y(-h)}H${X(u1)}V${Y(h)}H${X(u0)}Z`;
    return [
      { d: `M${X(-12)} ${Y(-h)}H${X(-14)}Q${X(-15.4)} ${Y(-h)} ${X(-15.4)} ${Y(-1.2)}V${Y(1.2)}Q${X(-15.4)} ${Y(h)} ${X(-14)} ${Y(h)}H${X(-12)}Z`, fill: PAL['lapis-borracha'], tf: PENCIL_TF },
      { d: rect(-12.2, -9.4), fill: PAL['lapis-metal'], tf: PENCIL_TF, lod: ['p28'] },
      { d: rect(-9.6, 7.6), fill: PAL['lapis'], tf: PENCIL_TF },
      { d: `M${X(-9.6)} ${Y(-h)}H${X(7.6)}V${Y(-0.9)}H${X(-9.6)}Z`, fill: '#f7d466', tf: PENCIL_TF, lod: ['p28', 'p44'] },
      { d: `M${X(7.4)} ${Y(-h)}L${X(13.2)} ${Y(-0.9)}V${Y(0.9)}L${X(7.4)} ${Y(h)}Z`, fill: PAL['lapis-madeira'], tf: PENCIL_TF, lod: ['p28'] },
      { d: `M${X(12.2)} ${Y(-1.25)}L${X(15)} ${Y(0)}L${X(12.2)} ${Y(1.25)}Z`, fill: PAL['lapis-grafite'], tf: PENCIL_TF, lod: ['p28'] },
    ];
  }
  // versão de 28 px: lápis grosso em duas cores (amarelo e borracha), traço mínimo de 2 px
  function pencilTiny() {
    const h = 3.9, X = (u) => 152 + u, Y = (v) => 80.4 + v;
    return [
      { d: `M${X(-14.5)} ${Y(-h)}H${X(-9)}V${Y(h)}H${X(-14.5)}Z`, fill: PAL['lapis-borracha'], tf: PENCIL_TF, only: 'p28' },
      { d: `M${X(-9)} ${Y(-h)}H${X(10)}L${X(15)} ${Y(0)}L${X(10)} ${Y(h)}H${X(-9)}Z`, fill: PAL['lapis'], tf: PENCIL_TF, only: 'p28' },
    ];
  }

  const EAR_TF = tfRot(152, 80, -20);
  const EARF_TF = tfRot(166, 80, -8);

  const GEO = {
    shadow: [{ d: 'M44 189.5a78 5.2 0 1 0 156 0a78 5.2 0 1 0 -156 0Z', fill: CENA.sombra, op: 0.10 }],

    'leg-back-far': [
      { d: 'M84.4 156C84.4 150 99.6 150 99.6 156L98.88 177.5C102 179.6 104.48 182 104.24 185.4C104 187.8 102.4 188.3 100 188.3H86.72C84.64 188.3 83.84 186.6 84 184Z', fill: PAL['pelo-sombra'] },
    ],
    'leg-front-far': [
      { d: 'M156.88 158C156.88 153 168.48 153 168.48 158L168 180C170.56 181.6 172.16 183.6 171.92 186C171.68 187.9 170.4 188.3 168.48 188.3H158.56C156.8 188.3 156.16 186.8 156.32 184.5Z', fill: PAL['pelo-sombra'] },
    ],

    torso: [
      { d: 'M66 162C52 160.6 43 154 41 143C39 134 38.6 122 40.4 112C41.8 100 48 90.4 60 87.4L70 86.4C96 86.8 120 94 140 103C152 108 161 114 166.4 122C171.8 129.4 173.4 138 171.6 146C169.6 154 163 159.6 152 161.6C126 166.4 94 166 66 162Z', fill: PAL.pelo, k: 'torsoShape' },
      { d: 'M40.4 112C41.8 100 48 90.4 60 87.4L70 86.4C96 86.8 120 94 140 103C120 98.8 97 95.8 77 95.8C63 95.8 50 100 40.4 112Z', fill: PAL['pelo-luz'] },
    ],
    haunch: [
      { d: 'M36 113C50 107 66 111 74.6 122.4C83 133.6 82 148 73 170L34 170Z', fill: PAL['pelo-sombra'], clip: 'torso' },
    ],
    belly: [
      { d: 'M56 180L56 156C64 153.5 72 156 80 153.5C90 150.4 98 153.4 108 151.2C118 149 126 152 136 148C147 143.6 156 136 161 123C163 118 167 114 172 113L184 113L184 182Z', fill: PAL['pelo-claro'], clip: 'torso' },
    ],
    'leg-back-near': [
      { d: 'M67.54 156C67.54 149 83.94 149 83.94 156L83.3 176.6C86.74 178.6 89.7 181.4 89.54 185C89.38 187.6 87.62 188.3 85.22 188.3H70.02C67.94 188.3 66.98 186.6 67.14 184Z', fill: PAL.pelo },
      { d: 'M84.42 188.2L85.06 184.6M87.06 188.2L87.62 185.3', stroke: PAL.linha, w: 1.4, lod: ['p28', 'p44'] },
    ],
    'leg-front-near': [
      { d: 'M142.28 158C142.28 152.6 154.44 152.6 154.44 158L154.12 180.2C156.52 181.6 158.12 183.6 157.96 186C157.8 187.9 156.52 188.3 154.6 188.3H144.04C142.28 188.3 141.64 186.8 141.8 184.5Z', fill: PAL.pelo },
      { d: 'M153.32 188.2L153.8 184.9M155.72 188.2L156.12 185.6', stroke: PAL.linha, w: 1.4, lod: ['p28', 'p44'] },
    ],
    'legs-tucked': [
      { d: 'M57.6 171C58 166.4 80 165 88.6 168C93.4 169.8 94.2 177.6 89.6 178.3H61C57.8 178.3 57.2 174.6 57.6 171Z', fill: PAL.pelo },
      { d: 'M86 178.2L86.8 174.8M89.2 178.2L89.9 175.4', stroke: PAL.linha, w: 1.4, lod: ['p28', 'p44'] },
      { d: 'M144.6 171.4C147.6 167 165.4 166.4 169.6 170.6C172.6 173.6 171.8 178.3 167.4 178.3H147.6C144.2 178.3 143.4 174 144.6 171.4Z', fill: PAL.pelo },
      { d: 'M164.2 178.2L164.9 174.9M167.4 178.2L168 175.5', stroke: PAL.linha, w: 1.4, lod: ['p28', 'p44'] },
    ],

    'ear-far': [
      { d: 'M-3 0C-3.3 -3.4 -1.6 -6 0.6 -6C2.8 -6 3.8 -3.3 3.2 0Z', fill: PAL['pelo-sombra'], tf: mul(EARF_TF, [1, 0, 0, 1, 166, 80]) },
    ],
    head: [
      { d: 'M124 128C122 111 131 89 147 79.6C156 74.6 168 73.4 180 76C189 78 195 83 199 88.5L201 118C196 124 187 127.4 177 128.6C160 130.6 138 136 124 128Z', fill: PAL.pelo, k: 'headShape' },
      { d: 'M136 94C140 85 148 78.4 158 75.6C168 73.2 181 74.6 192 80.6C181 79.2 169 78.8 159 80.6C150 82.4 142 87 136 94Z', fill: PAL['pelo-luz'] },
    ],
    muzzle: [
      { d: 'M172 80C186 81 200 87 216 91Q226.6 93 226.8 104L225.6 114Q225 126 214 131Q207 133.6 196 133C183 132.4 174 130.6 168 127C170 114 168 94 172 80Z', fill: PAL.pelo, k: 'muzzleShape' },
      { d: 'M227 99.6L225.6 114Q225 126 214 131Q207 133.6 196 133C183 132.4 174.6 130.6 169 128.4C165.4 131.6 162 136 159.6 141.4C160 131 164.6 120 172.6 113C179 107 187 103 197 101.2C206 99.8 216 99.4 227 99.6Z', fill: PAL['pelo-claro'] },
    ],
    cheek: [
      { d: 'M170 115a5.2 3.5 0 1 0 10.4 0a5.2 3.5 0 1 0 -10.4 0Z', fill: PAL.bochecha, lod: ['p28', 'p44'] },
    ],
    nose: [
      { d: 'M206.6 88.8C211.6 87 219.6 86.4 224.4 87.4C228 88.4 229 91.6 228.8 95.4C228.7 97.9 227.4 99.6 225 99.6C219.8 99.6 214.6 98.6 211.2 96.4C208.8 94.8 207 92.8 206.1 91C205.6 90 205.8 89.2 206.6 88.8Z', fill: PAL.nariz },
      { d: 'M218.6 90.2L221.8 88.9M222.9 93.2L225.8 91.4', stroke: PAL.linha, w: 1.2, lod: ['p28'] },
      { d: 'M212.4 89.2Q216.6 87.6 220.4 87.8', stroke: PAL.brilho, w: 1.2, op: 0.3, lod: ['p28', 'p44'] },
    ],
    mouth: [
      { v: 'flat', d: 'M207.6 127.8L219.6 127.2', stroke: PAL.linha, w: 2.2 },
      { v: 'smile', d: 'M206.2 125Q212.4 131.6 220 126.4', stroke: PAL.linha, w: 2.2 },
      { v: 'smile-soft', d: 'M206.8 126.4Q212.8 129.8 219.8 126.8', stroke: PAL.linha, w: 2.2 },
      { v: 'open', d: 'M206.4 125.2Q213 124.2 219.8 126Q219.2 133.6 213 133.6Q206.8 133.2 206.4 125.2Z', fill: PAL.linha },
      { v: 'open', d: 'M209.2 131.4Q213.2 128.6 217.4 131.2Q215.6 133 213 133Q210.6 133 209.2 131.4Z', fill: PAL.bochecha },
      { v: 'o', d: 'M210.6 128.4a2.6 3 0 1 0 5.2 0a2.6 3 0 1 0 -5.2 0Z', fill: PAL.linha },
      { v: 'wave', d: 'M206 127.6Q208.6 124.6 211.4 127.2Q214.2 129.8 217 127Q218.6 125.6 220 126.6', stroke: PAL.linha, w: 2 },
    ],
    eye: [
      { d: 'M171.5 94a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0 -9 0Z', fill: PAL.brilho, k: 'white' },
      { d: 'M172.4 94a3.6 3.6 0 1 0 7.2 0a3.6 3.6 0 1 0 -7.2 0Z', fill: PAL.olho, k: 'eyeDisc' },
      { d: 'M170.8 94a5.2 5.2 0 1 0 10.4 0a5.2 5.2 0 1 0 -10.4 0Z', fill: PAL.olho, only: 'p28' },
      { d: 'M176.3 92.6a1.1 1.1 0 1 0 2.2 0a1.1 1.1 0 1 0 -2.2 0Z', fill: PAL.brilho },
    ],
    'eye-happy': [
      { d: 'M171.4 96Q176 90.4 180.6 96', stroke: PAL.olho, w: 2.6 },
    ],
    'eyelid-top': [
      { d: 'M170 89.5H182V97.6Q176 100.6 170 97.6Z', fill: PAL.pelo, k: 'lid' },
      { d: 'M171.6 95Q176 98.8 180.4 95', stroke: PAL.olho, w: 1.9, k: 'lash' },
    ],
    brow: [
      { d: 'M172.6 86L179.4 86', stroke: PAL.linha, w: 2, lod: ['p28'] },
    ],
    ear: [
      { d: 'M-3.5 0C-3.9 -3.8 -2 -6.4 0.4 -6.4C2.9 -6.4 4.2 -3.6 3.5 0Z', fill: PAL.pelo, tf: mul(EAR_TF, [1, 0, 0, 1, 152, 80]) },
      { d: 'M-1.9 -0.6C-2.1 -2.9 -1 -4.4 0.4 -4.4C1.8 -4.4 2.5 -2.8 2 -0.6Z', fill: PAL['orelha-dentro'], tf: mul(EAR_TF, [1, 0, 0, 1, 152, 80]), lod: ['p28'] },
    ],
    pencil: pencilPrims().map((p) => Object.assign(p, { not: 'p28' })).concat(pencilTiny()),

    'prop-book': [
      { d: 'M158.4 184.4L192 189.6L225.6 184.4L225.6 187.4L192 192.4L158.4 187.4Z', fill: CENA.capa },
      { d: 'M160 179.2Q176 176.6 192 182.4L192 189.2Q176 183.6 160 185.4Z', fill: CENA.pagina },
      { d: 'M192 182.4Q208 176.6 224 179.2L224 185.4Q208 183.6 192 189.2Z', fill: CENA.pagina2 },
      { d: 'M165 181Q175 179.6 186 182.6M165.4 183.2Q175 182 185.6 184.8M198 182.6Q209 179.6 219 181M198.4 184.8Q209 182 218.6 183.2', stroke: CENA.linhaPagina, w: 1 },
    ],
    'prop-stack': [
      { d: 'M70 90Q70 86 74 86H126Q130 86 130 90V94Q130 98.6 126 98.6H74Q70 98.6 70 94Z', fill: CENA.livro1 },
      { d: 'M76 78Q76 74.4 79.6 74.4H122.4Q126 74.4 126 78V82.6Q126 86.2 122.4 86.2H79.6Q76 86.2 76 82.6Z', fill: CENA.livro2 },
      { d: 'M72.4 66Q72.4 62.6 75.8 62.6H124.6Q128 62.6 128 66V70.8Q128 74.4 124.6 74.4H75.8Q72.4 74.4 72.4 70.8Z', fill: CENA.livro3 },
      { d: 'M79 92.4H121M84 80.4H118M80 68.6H120', stroke: CENA.lombada, w: 1.1, op: 0.55 },
    ],
    'prop-zzz': [
      { d: 'M201 55.4H210L201 64.4H210', stroke: CENA.zzz, w: 2.4 },
      { d: 'M215 41.4H222L215 48.4H222', stroke: CENA.zzz, w: 2.2 },
    ],
    'prop-thought': [
      { d: 'M201 67a3 3 0 1 0 6 0a3 3 0 1 0 -6 0Z', fill: CENA.pensamento },
      { d: 'M209.4 55a4.6 4.6 0 1 0 9.2 0a4.6 4.6 0 1 0 -9.2 0Z', fill: CENA.pensamento },
      { d: 'M221.4 39a6.6 6.6 0 1 0 13.2 0a6.6 6.6 0 1 0 -13.2 0Z', fill: CENA.pensamento },
    ],
    'prop-confetti': (function () {
      const pts = [[66, 52], [98, 34], [132, 46], [168, 30], [196, 44], [86, 70], [150, 20], [226, 30]];
      return pts.map(([x, y], i) => i % 2
        ? { d: `M${x} ${y - 4.2}L${x + 4.2} ${y}L${x} ${y + 4.2}L${x - 4.2} ${y}Z`, fill: CENA.confete[i % 4] }
        : { d: `M${x - 3.2} ${y}a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0 -6.4 0Z`, fill: CENA.confete[i % 4] });
    })(),
    'prop-mark': [
      { v: 'question', d: 'M216.4 45.6C216.4 39.6 227.6 39.4 227.6 45.4C227.6 49.6 222 49.8 222 54.6', stroke: CENA.marca, w: 2.8 },
      { v: 'question', d: 'M220.3 60.2a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0Z', fill: CENA.marca },
      { v: 'exclaim', d: 'M222 40.6V54', stroke: CENA.marca, w: 3 },
      { v: 'exclaim', d: 'M220.3 60.2a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0Z', fill: CENA.marca },
    ],
  };
  // forma de recorte por parte (usada para o recorte da barriga e da coxa, e para amostrar pinceladas)
  const SHAPE = { torso: GEO.torso[0].d, head: GEO.head[0].d, muzzle: GEO.muzzle[0].d };
  const EYE_CLIP = 'M171.8 94a4.2 4.2 0 1 0 8.4 0a4.2 4.2 0 1 0 -8.4 0Z';

  // ---------- expressões (camada rosto) ----------
  // Valores das descrições de plano.json (expressoes[].descricao). head só vale sem trilha de cabeça no clipe.
  const MOUTHS = ['flat', 'smile', 'smile-soft', 'open', 'o', 'wave'];
  const EXPR_BASE = { lid: 0.05, mouth: 'flat', mouthS: [1, 1], happy: 0, white: 0, eyeS: 1, cheek: 0.5, brow: 0, browRot: 0, ear: 0, earFar: 0, head: 0 };
  const EXPR = {
    neutral: {},
    happy: { mouth: 'smile', happy: 1, cheek: 0.7 },
    'happy-open': { mouth: 'open', happy: 1, cheek: 0.7, ear: -12, earFar: -12 },
    'soft-smile': { mouth: 'smile-soft' },
    focused: { lid: 0.35, brow: 0.6, head: 4 },
    surprised: { lid: 0, eyeS: 1.25, white: 1, mouth: 'o', ear: -24, earFar: -24 },
    curious: { eyeS: 1.12, ear: -16, earFar: -16, head: -8 },
    attentive: { ear: -14 },
    gentle: { lid: 0.2, mouth: 'smile-soft', head: 8, ear: 8 },
    sleepy: { lid: 0.45, ear: 14, earFar: 8 },
    yawn: { lid: 1, mouth: 'open', mouthS: [1.2, 1.6], ear: 16 },
    confused: { mouth: 'wave', brow: 1, browRot: -10, ear: 18, earFar: -10, head: -6 },
  };
  for (const k in EXPR) EXPR[k] = Object.assign({}, EXPR_BASE, EXPR[k]);

  // ---------- poses estáticas (base das capas e da folha de poses) ----------
  const POSES = {
    standing: { clip: 'idle-breathe', t: 0 },
    reading: { clip: 'reading', t: 0 },
    studying: { clip: 'studying', t: 300 },
    thinking: { clip: 'thinking', t: 1600 },
    celebrating: { clip: 'celebrate', t: 470 },
    sleeping: { clip: 'sleeping', t: 600 },
    carrying: { clip: 'carrying', t: 400 },
    focus: { clip: 'focus-breathe', t: 0, escala: 0.78, luz: true },
    pointing: { clip: 'deadline-nudge', t: 320 },
    offering: { clip: 'offer-help', t: 900 },
    presenting: { clip: 'present-proposal', t: 520 },
    waiting: { clip: 'offline-wait', t: 0 },
    loaf: { clip: 'reading', t: 0, expr: 'neutral', sem: ['prop-book'] },
    'avatar-bust': { clip: 'idle-breathe', t: 0, busto: true },
  };
  const BUSTO = [135, 66, 100, 100]; // plano: y 58 a 158; desce 8 porque a cabeça em repouso desceu

  G.CapyRig = { PAL, CENA, PARTS, BY, TOPO, DRAW, RENDER_ONLY, GEO, SHAPE, EYE_CLIP, EXPR, EXPR_BASE, MOUTHS, POSES, BUSTO,
    restPose, world, mul, inv, local, apply, I, HEAD_REST };
  if (typeof module !== 'undefined') module.exports = G.CapyRig;
})(typeof window !== 'undefined' ? window : globalThis);
