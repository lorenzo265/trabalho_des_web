"""Quadros e folhas de contato de cada clipe (seção 8.5 do plano).
  python3 tools/shots.py contato [clipe ...]   -> out/sheets/contato-<clipe>.png (8 tempos; 12 nas transições de mundo)
  python3 tools/shots.py gif [clipe ...]       -> out/video/<clipe>.gif (30 qps, 260 x 210)
Relógio manual e semente 1; captura 520 x 420 px por quadro."""
import os, sys, json, subprocess, shutil
import numpy as np, cv2
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
PAGE = 'file://' + os.path.join(ROOT, 'tools', 'pages', 'clipe.html')
DATA = json.load(open(os.path.join(ROOT, 'data', 'plano.json')))
CLIPS = {c['id']: c for c in DATA['clipes']}
BODY = [c['id'] for c in DATA['clipes'] if c['camada'] == 'corpo']
WORLD = [c['id'] for c in DATA['clipes'] if c['camada'] == 'mundo']
MICRO = [c['id'] for c in DATA['clipes'] if c['camada'] == 'micro']

def page(p, query=''):
    b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    vp = {'width': 390, 'height': 520} if 'palco=retrato' in query else {'width': 520, 'height': 420}
    pg = b.new_page(viewport=vp, device_scale_factor=1)
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(PAGE + query); pg.wait_for_timeout(300)
    return b, pg, errs

def grab(pg):
    return cv2.imdecode(np.frombuffer(pg.locator('.capy-stage').screenshot(), np.uint8), cv2.IMREAD_COLOR)

def seek(pg, clip, t):
    c = CLIPS[clip]
    if c['camada'] == 'micro':
        pg.evaluate('([c,t])=>{capy.machine.seek("idle-breathe",0); capy.seek(c,t);}', [clip, t])
    elif c['camada'] == 'mundo':
        pg.evaluate('([c,t])=>{capy.machine.seek("idle-breathe",0); capy.seek(c,t);}', [clip, t])
    else:
        pg.evaluate('([c,t])=>capy.seek(c,t)', [clip, t])

def contato(clips, query='', suffix=''):
    os.makedirs(os.path.join(ROOT, 'out', 'sheets'), exist_ok=True)
    with sync_playwright() as p:
        b, pg, errs = page(p, query)
        for clip in clips:
            c = CLIPS[clip]; n = 12 if c['camada'] == 'mundo' else 8
            ts = [round(c['duracao_ms'] * i / (n - 1)) for i in range(n)]
            ts[-1] = c['duracao_ms'] - 1 if not c['loop'] else ts[-1]
            frames = []
            fdir = os.path.join(ROOT, 'out', 'frames', clip + suffix); os.makedirs(fdir, exist_ok=True)
            for t in ts:
                seek(pg, clip, t); img = grab(pg); frames.append(img)
                cv2.imwrite(os.path.join(fdir, f'{t:05d}.png'), img)
            cols = 4; rows = n // cols
            h, w = frames[0].shape[:2]; pad = 6
            sheet = np.full((rows * h + (rows + 1) * pad, cols * w + (cols + 1) * pad, 3), 235, np.uint8)
            for i, im in enumerate(frames):
                r, cidx = divmod(i, cols); y = pad + r * (h + pad); x = pad + cidx * (w + pad)
                sheet[y:y + h, x:x + w] = im
            out = os.path.join(ROOT, 'out', 'sheets', f'contato-{clip}{suffix}.png')
            cv2.imwrite(out, sheet)
            print(out, ts)
        print('erros:', errs[:5]); b.close()

def gif(clips, fps=30, query='', suffix='', size='260:210', fmt='gif'):
    os.makedirs(os.path.join(ROOT, 'out', 'video'), exist_ok=True)
    with sync_playwright() as p:
        b, pg, errs = page(p, query)
        for clip in clips:
            c = CLIPS[clip]; dur = c['duracao_ms'] + (600 if not c['loop'] else 0)
            tmp = os.path.join(ROOT, 'out', 'tmp', 'gif_' + clip); shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
            n = int(dur / 1000 * fps)
            for i in range(n):
                t = i * 1000 / fps
                if t < c['duracao_ms'] or c['loop']: seek(pg, clip, t % c['duracao_ms'])
                else:
                    if i == 0 or (i - 1) * 1000 / fps < c['duracao_ms']:
                        seek(pg, clip, c['duracao_ms'] - 1)
                    pg.evaluate('ms=>capy.tick(ms)', 1000 / fps)
                cv2.imwrite(os.path.join(tmp, f'{i:04d}.png'), grab(pg))
            out = os.path.join(ROOT, 'out', 'video', f'{clip}{suffix}.{fmt}')
            if fmt == 'gif':
                cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(fps), '-i', f'{tmp}/%04d.png', '-vf',
                       f'scale={size}:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4', '-loop', '0', out]
            else:
                cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(fps), '-i', f'{tmp}/%04d.png', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-crf', '20', out]
            subprocess.run(cmd, check=True)
            shutil.rmtree(tmp, ignore_errors=True)
            print(out, n, 'quadros')
        print('erros:', errs[:5]); b.close()

if __name__ == '__main__':
    mode = sys.argv[1]; args = sys.argv[2:]
    q = ''
    if args and args[0].startswith('?'): q = args.pop(0)
    sfx = ''
    if args and args[0].startswith('+'): sfx = args.pop(0)[1:]
    clips = args or (BODY + WORLD + MICRO if mode == 'contato' else BODY)
    if mode == 'contato': contato(clips, q, sfx)
    elif mode == 'gif': gif(clips, query=q, suffix=sfx)
    elif mode == 'mp4': gif(clips, fps=60, query=q, suffix=sfx, fmt='mp4')
