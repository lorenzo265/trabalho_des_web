"""A06: índice de tremor (seção 7.4). 60 quadros consecutivos a 60 qps, relógio manual, mundo pintado.
IT = média, nos pixels da máscara do personagem e nos quadros, de |L(t-1) - 2 L(t) + L(t+1)| (L de 0 a 255).
Controle: mesma cena com as pinceladas sorteadas de novo a cada quadro.
Saída: out/tremor.json e out/video/pintado-studying.mp4 (4 s)."""
import os, sys, json, subprocess, shutil
import numpy as np, cv2
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
PAGE = 'file://' + os.path.join(ROOT, 'tools', 'pages', 'clipe.html')
ARGS = ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
LIM = {'focus-breathe': 2.0, 'idle-breathe': 2.0, 'studying': 6.0}
ENTRADA = {'focus-breathe': 'isFocus', 'studying': 'isStudying', 'idle-breathe': None}

def lumin(img):  # BGR -> luminância 0..255
    return img[..., 2] * 0.2126 + img[..., 1] * 0.7152 + img[..., 0] * 0.0722

def it_index(frames, mask):
    L = np.stack([lumin(f.astype(np.float32)) for f in frames])
    d2 = np.abs(L[:-2] - 2 * L[1:-1] + L[2:])
    return float(d2[:, mask].mean())

def mad(frames, mask):
    L = np.stack([lumin(f.astype(np.float32)) for f in frames])
    return float(np.abs(np.diff(L, axis=0))[:, mask].mean())

def grab(pg):
    return cv2.imdecode(np.frombuffer(pg.locator('.capy-char').screenshot(), np.uint8), cv2.IMREAD_COLOR)

def setup(pg, clip, cena_congelada=True):
    pg.evaluate('''([inp, cena])=>{ capy.box.style.transition='none';
        for (const k of ['isFocus','isStudying','isReading','isThinking','isAsleep','isOffline','isCarrying']) capy.set(k, false);
        capy.machine.seek('idle-breathe',0);
        if (inp) capy.set(inp, true); capy.tick(1200);
        if (capy.machine.body.state !== ({isFocus:'focus',isStudying:'studying'}[inp] || 'idle')) throw new Error('estado errado: ' + capy.machine.body.state);
        if (capy.scene && cena) capy.scene.freezeAt = 1000; }''', [ENTRADA[clip], cena_congelada])

def run(clip, pg, n=60, reseed=False, frozen=False):
    setup(pg, clip)
    frames = []
    for i in range(n):
        if reseed: pg.evaluate('i=>capy.paint.reseed(1000+i)', i)
        if frozen: pg.evaluate('()=>capy.render()')
        else: pg.evaluate('()=>capy.tick(1000/60)')
        frames.append(grab(pg))
    return frames

def charmask(frames, bg):
    m = np.zeros(frames[0].shape[:2], bool)
    for f in frames: m |= (np.abs(f.astype(np.int16) - bg).sum(-1) > 18)
    return cv2.dilate(m.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)

def main():
    res = {}
    with sync_playwright() as p:
        b = p.chromium.launch(args=ARGS)
        pg = b.new_page(viewport={'width': 520, 'height': 420}, device_scale_factor=1)
        pg.goto(PAGE + '?mundo=pintado'); pg.wait_for_timeout(500)
        has_scene = pg.evaluate('()=>!!(capy.scene && capy.scene.ok)')
        # fundo liso para a máscara do personagem: esconde o cenário durante a medida do personagem
        pg.evaluate('()=>{ if (capy.scene) capy.scene.hideForTest = true; }')
        bg = np.array([0xf6, 0xfa, 0xfb], np.int16)
        for clip in ['idle-breathe', 'focus-breathe', 'studying']:
            fr = run(clip, pg)
            mk = charmask(fr, bg)
            it = it_index(fr, mk)
            ctl = run(clip, pg, reseed=True)
            itc = it_index(ctl, charmask(ctl, bg) | mk)
            pg.evaluate('()=>capy.paint.reseed(7)')
            res[clip] = {'IT': round(it, 3), 'IT_controle': round(itc, 3), 'razao': round(itc / max(it, 1e-6), 1), 'limite': LIM[clip],
                         'pixels_mascara': int(mk.sum())}
            if clip == 'studying':
                d = os.path.join(ROOT, 'out', 'frames', 'tremor-studying'); os.makedirs(d, exist_ok=True)
                cv2.imwrite(os.path.join(d, 'quadro-30.png'), fr[30]); cv2.imwrite(os.path.join(d, 'controle-30.png'), ctl[30]); cv2.imwrite(os.path.join(d, 'controle-31.png'), ctl[31])
        # pose congelada
        fz = run('idle-breathe', pg, frozen=True)
        res['pose_congelada'] = {'MAD': round(mad(fz, charmask(fz, bg)), 4), 'limite': 0.5}
        # cenário sem personagem, shader rodando (nível 1)
        if has_scene:
            pg.evaluate('()=>{ capy.scene.hideForTest = false; capy.scene.freezeAt = null; capy.box.style.visibility = "hidden"; }')
            sc = []
            for i in range(60):
                pg.evaluate('()=>capy.tick(1000/60)'); sc.append(cv2.imdecode(np.frombuffer(pg.locator('.capy-stage').screenshot(), np.uint8), cv2.IMREAD_COLOR))
            full = np.ones(sc[0].shape[:2], bool)
            res['cenario_sem_personagem'] = {'IT': round(it_index(sc, full), 3), 'limite': 3.0}
            pg.evaluate('()=>{ capy.box.style.visibility = ""; }')
        # vídeo de 4 s de studying no pintado (com cenário, se houver)
        pg.evaluate('()=>{ if (capy.scene) { capy.scene.hideForTest = false; capy.scene.freezeAt = null; } }')
        setup(pg, 'studying', cena_congelada=False)
        tmp = os.path.join(ROOT, 'out', 'tmp', 'vid'); shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
        for i in range(240):
            pg.evaluate('()=>capy.tick(1000/60)')
            cv2.imwrite(os.path.join(tmp, f'{i:04d}.png'), cv2.imdecode(np.frombuffer(pg.locator('.capy-stage').screenshot(), np.uint8), cv2.IMREAD_COLOR))
        os.makedirs(os.path.join(ROOT, 'out', 'video'), exist_ok=True)
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', '60', '-i', f'{tmp}/%04d.png', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-crf', '20',
                        os.path.join(ROOT, 'out', 'video', 'pintado-studying.mp4')], check=True)
        shutil.rmtree(tmp, ignore_errors=True)
        stats = pg.evaluate('()=>({pinceladas: capy.paint.stats.pinceladas, memoria_bytes: capy.paint.memory(), drawImage_por_quadro: capy.paint.lastCalls, construcao_ms: capy.paint.buildMs})')
        b.close()
    ok = all(res[c]['IT'] <= LIM[c] and res[c]['razao'] >= 5 for c in LIM) and res['pose_congelada']['MAD'] <= 0.5
    if 'cenario_sem_personagem' in res: ok = ok and res['cenario_sem_personagem']['IT'] <= 3.0
    out = {'A06': {'resultado': 'passou' if ok else 'falhou', 'medidas': res, 'render': stats,
                   'metodo': '60 quadros a 60 qps, relógio manual, captura 520 x 420 da caixa do personagem; máscara = pixels que diferem do fundo liso em algum quadro, dilatada 1 px; controle = reseed das pinceladas a cada quadro',
                   'cenario_testado': 'cenario_sem_personagem' in res}}
    json.dump(out, open(os.path.join(ROOT, 'out', 'tremor.json'), 'w'), indent=1, ensure_ascii=False)
    print(json.dumps(out, indent=1, ensure_ascii=False))

if __name__ == '__main__':
    main()
