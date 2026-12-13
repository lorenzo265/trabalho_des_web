/* scene-gl.js: cenário pintado, nível 1 (seção 7.1). Fundo pré-pintado (JPEG) como textura de um único
   fragment shader: ondulação do reflexo abaixo do horizonte (até 1,5 px, 5,5 s), respiração da luz (±4%, 9 s),
   40 brilhos que cintilam e a máscara scene-wipe (cerca de 40 manchas que crescem a partir dos pés dela).
   Reserva R3: sem WebGL, ou com perda de contexto, o JPEG fica parado com brilhos em CSS e a varredura vira um círculo. */
(function (G) {
  'use strict';
  const BASE = (document.currentScript && /src\/scene-gl\.js/.test(document.currentScript.src || '')) ? document.currentScript.src.replace(/src\/scene-gl\.js.*$/, '') : '';
  const RAW = { estudo: "assets/bg/estudo.jpg", foco: "assets/bg/foco.jpg" };
  const BG = {}; for (const k in RAW) BG[k] = (G.CAPY_FUNDOS && G.CAPY_FUNDOS[k]) || BASE + RAW[k];
  const HZ = { estudo: 0.52, foco: 0.56 };
  const FEET = [0.5, 0.894];
  const NB = 40;

  const VS = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
  const FS = `
precision mediump float;
uniform sampler2D uA; uniform sampler2D uB; uniform float uMix;
uniform vec2 uRes; uniform float uT; uniform float uWipe; uniform float uRm; uniform float uHz;
uniform vec4 uBl[${NB}];
float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec2 uv = gl_FragCoord.xy / uRes; uv.y = 1.0 - uv.y;
  float below = smoothstep(uHz, uHz + 0.03, uv.y);
  float dx = sin(uv.y * 160.0 + uT * 6.2831853 / 5.5) * (1.5 / 390.0) * below;
  vec2 st = vec2(uv.x + dx, uv.y);
  vec3 col = mix(texture2D(uA, st).rgb, texture2D(uB, st).rgb, uMix);
  col *= 1.0 + 0.04 * sin(uT * 6.2831853 / 9.0);
  // 40 brilhos: grade de 5 x 8 células, um brilho por célula
  vec2 g = vec2(5.0, 8.0); vec2 c = floor(uv * g); vec2 f = uv * g - c;
  vec2 sp = vec2(h1(c), h1(c + 7.3)) * 0.8 + 0.1;
  vec2 d = (f - sp) / g * vec2(390.0, 520.0);
  float ph = h1(c + 3.1) * 6.2831853, sp2 = 0.6 + h1(c + 9.7) * 0.9;
  float tw = pow(max(0.0, sin(uT * sp2 + ph)), 6.0);
  col += vec3(1.0, 0.93, 0.72) * exp(-dot(d, d) / 2.2) * tw * 0.55;
  float m = 1.0;
  if (uWipe < 0.999) {
    if (uRm > 0.5) { m = uWipe; }
    else {
      m = 0.0;
      vec2 px = uv * vec2(390.0, 520.0);
      for (int i = 0; i < ${NB}; i++) {
        vec4 b = uBl[i];
        float grow = clamp((uWipe - b.w) / 0.38, 0.0, 1.0);
        if (grow <= 0.0) continue;
        vec2 q = px - b.xy; float ang = atan(q.y, q.x);
        float r = b.z * grow * (1.0 + 0.16 * sin(ang * 3.0 + b.w * 40.0) + 0.08 * sin(ang * 7.0 + b.x));
        m = max(m, smoothstep(r, r - 10.0, length(q)));
      }
    }
  }
  gl_FragColor = vec4(col * m, m);
}`;

  function Scene(stage, opts) {
    opts = opts || {};
    this.stage = stage; this.now = opts.now || (() => performance.now());
    this.cena = opts.cena || 'estudo'; this.mix = 0; this.mixTarget = 0;
    this.freezeAt = null; this.hideForTest = false;
    const cv = this.canvas = document.createElement('canvas');
    cv.className = 'capy-gl'; cv.setAttribute('aria-hidden', 'true'); cv.style.display = 'none';
    stage.insertBefore(cv, stage.children[1] || null);
    this.scale = 0.75;
    cv.width = Math.round(390 * this.scale); cv.height = Math.round(520 * this.scale);
    // manchas da varredura: posição por semente, ordem pela distância aos pés dela
    let s = (opts.semente || 1) * 9301 + 49297; const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const bl = [];
    for (let i = 0; i < NB; i++) {
      const x = rnd() * 390, y = rnd() * 520, r = 40 + rnd() * 50;
      bl.push([x, y, r * 1.55]);
    }
    bl.push([FEET[0] * 390, FEET[1] * 520, 70]);
    bl.sort((a, b) => Math.hypot(a[0] - 195, a[1] - 465) - Math.hypot(b[0] - 195, b[1] - 465));
    bl.length = NB;
    this.blobs = new Float32Array(NB * 4);
    bl.forEach((b, i) => { this.blobs.set([b[0], b[1], b[2], (i / NB) * 0.62], i * 4); });
    this.ok = false;
    this.imgs = {};
    for (const k in BG) { const im = new Image(); im.decoding = 'async'; im.src = BG[k]; this.imgs[k] = im; }
    try { this.initGL(); } catch (e) { console.warn('WebGL indisponível, reserva R3', e); this.fallback(); }
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.fallback('perda de contexto'); });
  }
  const P = Scene.prototype;

  P.initGL = function () {
    if (G.CAPY_SEM_WEBGL) throw new Error('WebGL negado para teste');
    const gl = this.canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('sem contexto webgl');
    const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    gl.useProgram(pr);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = {}; for (const n of ['uA', 'uB', 'uMix', 'uRes', 'uT', 'uWipe', 'uRm', 'uHz', 'uBl']) this.u[n] = gl.getUniformLocation(pr, n);
    gl.uniform1i(this.u.uA, 0); gl.uniform1i(this.u.uB, 1);
    gl.uniform4fv(this.u.uBl, this.blobs);
    this.tex = {};
    for (const k in this.imgs) {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([200, 160, 170, 255]));
      for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
      this.tex[k] = t;
      const up = () => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.imgs[k]); this.loaded = (this.loaded || 0) + 1; };
      if (this.imgs[k].complete && this.imgs[k].naturalWidth) up(); else this.imgs[k].addEventListener('load', up);
    }
    this.gl = gl; this.ok = true; this.mode = 'webgl';
  };

  P.fallback = function (motivo) {
    this.ok = false; this.mode = 'R3'; this.motivo = motivo || 'sem WebGL';
    this.canvas.style.display = 'none';
    if (this.r3) return;
    const wrap = this.r3 = document.createElement('div'); wrap.className = 'capy-r3'; wrap.setAttribute('aria-hidden', 'true');
    wrap.style.cssText = 'position:absolute;inset:0;display:none';
    const im = document.createElement('img'); im.className = 'capy-bgimg'; im.alt = ''; im.src = BG[this.cena];
    const tw = document.createElement('div'); tw.className = 'capy-twinkle';
    tw.style.cssText = 'background:radial-gradient(2px 2px at 20% 30%,#fff4d6,transparent),radial-gradient(2px 2px at 70% 22%,#fff4d6,transparent),radial-gradient(2px 2px at 82% 64%,#fff4d6,transparent),radial-gradient(2px 2px at 35% 70%,#fff4d6,transparent),radial-gradient(2px 2px at 55% 58%,#fff4d6,transparent);animation:capyTw 9s ease-in-out infinite alternate';
    if (!document.getElementById('capy-tw-kf')) { const st = document.createElement('style'); st.id = 'capy-tw-kf'; st.textContent = '@keyframes capyTw{from{opacity:.85}to{opacity:1}}@media (prefers-reduced-motion: reduce){.capy-twinkle{animation:none!important}}'; document.head.appendChild(st); }
    wrap.appendChild(im); wrap.appendChild(tw);
    this.stage.insertBefore(wrap, this.canvas);
    this.r3img = im;
  };

  P.render = function (wipe, rm, isFocus) {
    const want = isFocus ? 'foco' : 'estudo';
    if (this.base == null) this.base = want;
    // troca de cena (estudo <-> foco) com crossfade de 400 ms
    const tnow = this.now();
    if (want !== this.base && this.mixStart == null) { this.mixStart = tnow; this.mixTo = want; }
    let mixv = 0;
    if (this.mixStart != null) { mixv = Math.min(1, (tnow - this.mixStart) / (rm ? 200 : 400)); if (mixv >= 1) { this.base = this.mixTo; this.mixStart = null; mixv = 0; } }
    const show = wipe > 0.0005 && !this.hideForTest;
    if (!this.ok) {
      if (!this.r3) this.fallback();
      this.r3.style.display = show ? '' : 'none';
      if (show) {
        const want2 = this.mixStart != null && mixv > 0.5 ? this.mixTo : this.base;
        if (this.r3img.dataset.cena !== want2) { this.r3img.src = BG[want2]; this.r3img.dataset.cena = want2; }
        const r = wipe >= 0.999 ? 200 : Math.max(0, wipe) * 130;
        this.r3.style.clipPath = rm ? '' : `circle(${r}% at ${FEET[0] * 100}% ${FEET[1] * 100}%)`;
        this.r3.style.opacity = rm ? String(wipe) : '1';
      }
      return;
    }
    this.canvas.style.display = show ? '' : 'none';
    if (!show) return;
    const gl = this.gl;
    const t = (this.freezeAt != null ? this.freezeAt : tnow) / 1000;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex[this.base]);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.tex[this.mixStart != null ? this.mixTo : this.base]);
    gl.uniform1f(this.u.uMix, mixv);
    gl.uniform2f(this.u.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.u.uT, t); gl.uniform1f(this.u.uWipe, wipe); gl.uniform1f(this.u.uRm, rm ? 1 : 0);
    gl.uniform1f(this.u.uHz, HZ[this.base]);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  G.CapyScene = Scene;
})(window);
