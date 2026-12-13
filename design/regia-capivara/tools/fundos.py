"""T07: fundos pré-pintados (nível 1) com gen/painterly.py, sem alterar gen/.
Cena 'estudo' (paleta entardecer, semente 21) e 'foco' (paleta lago, semente 31), em retrato 3:4.
Uma folha de vitória-régia na água marca onde a Régia pisa (y = 0,894 da altura).
  python3 tools/fundos.py estudo|foco [largura]"""
import sys, os, time
sys.dont_write_bytecode = True
sys.path.insert(0, '/home/claude/moodboard/gen')
import numpy as np, cv2
import painterly as PT
from painterly import rgb, lerp

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = os.path.join(ROOT, 'assets', 'bg')

def folha(ref, region, w, h, cx, cy, rx, ry, night=False):
    """vitória-régia: disco verde com borda virada, avermelhada"""
    m = np.zeros((h, w), np.float32); rim = np.zeros((h, w), np.float32)
    cv2.ellipse(m, (int(cx), int(cy)), (int(rx), int(ry)), 0, 0, 360, 1.0, -1, cv2.LINE_AA)
    cv2.ellipse(rim, (int(cx), int(cy - ry * 0.12)), (int(rx * 1.01), int(ry * 1.02)), 0, 180, 360, 1.0, max(2, int(ry * 0.28)), cv2.LINE_AA)
    cv2.ellipse(rim, (int(cx), int(cy)), (int(rx), int(ry)), 0, 0, 360, 0.6, max(2, int(ry * 0.22)), cv2.LINE_AA)
    m = cv2.GaussianBlur(m, (0, 0), 1.0); rim = cv2.GaussianBlur(rim, (0, 0), 1.0)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    veio = (np.sin(np.arctan2(yy - cy, (xx - cx) * ry / rx) * 14) > 0.85).astype(np.float32) * m * 0.35
    verde = lerp(rgb('#3f8a62'), rgb('#7cb87a'), np.clip((xx - (cx - rx)) / (2 * rx), 0, 1)[..., None])
    if night: verde = lerp(verde, rgb('#24365c'), 0.68)
    borda = rgb('#b4553f') if not night else rgb('#7a4a62')
    ref = lerp(ref, verde, m[..., None] * 0.92)
    ref = lerp(ref, lerp(verde, rgb('#d9e7a0'), 0.4), veio[..., None])
    ref = lerp(ref, borda, np.clip(rim, 0, 1)[..., None] * 0.85)
    region[(m > 0.5) | (rim > 0.5)] = 2
    return ref, region

def glow(ref, cx, cy, rad, col, strength):
    h, w = ref.shape[:2]; yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    g = np.exp(-(((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * rad * rad)))[..., None] * strength
    return lerp(ref, col[None, None, :], np.clip(g, 0, 1))

def render(cena, w):
    h = int(round(w * 4 / 3))
    t0 = time.time()
    if cena == 'estudo':
        key, seed, hz, sx, fol = 'entardecer', 21, .52, .74, True
        ref, region = PT.reference(key, w, h, seed, hz, sx, fol)
        ref, region = folha(ref, region, w, h, w * .5, h * .905, w * .40, h * .045)
    else:
        key, seed, hz, sx, fol = 'lago', 31, .56, .80, False
        ref, region = PT.reference(key, w, h, seed, hz, sx, fol)
        warm = rgb('#f6d98a')
        ref = glow(ref, w * .62, h * .87, h * .12, warm, .42)
        ref, region = folha(ref, region, w, h, w * .5, h * .905, w * .38, h * .042, night=True)
        rng = np.random.default_rng(5)
        for _ in range(30):
            x, y = rng.uniform(.05, .95) * w, rng.uniform(.06, .48) * h
            cv2.circle(ref, (int(x), int(y)), max(1, int(h * .003)), tuple(float(c) for c in warm * .95), -1, cv2.LINE_AA)
    cv = PT.paint(ref, region, key, seed, verbose=False)
    img = PT.finish(cv, key, seed)
    bgr = (img[..., ::-1] * 255).astype(np.uint8)
    os.makedirs(OUT, exist_ok=True)
    for q in (84, 80, 76, 72, 68, 64, 60):
        ok, buf = cv2.imencode('.jpg', bgr, [cv2.IMWRITE_JPEG_QUALITY, q, cv2.IMWRITE_JPEG_OPTIMIZE, 1, cv2.IMWRITE_JPEG_PROGRESSIVE, 1])
        if len(buf) <= 150 * 1024: break
    open(os.path.join(OUT, f'{cena}.jpg'), 'wb').write(buf.tobytes())
    print(cena, w, 'x', h, 'qualidade', q, len(buf) // 1024, 'KB', f'{time.time() - t0:.0f} s')

if __name__ == '__main__':
    render(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 585)
