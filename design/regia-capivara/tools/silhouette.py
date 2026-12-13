"""A01: reconhecimento do avatar em 28, 44, 72 e 112 px (deviceScaleFactor 1).
Conta pixels por cor (tolerância 24 em RGB) e mede a largura do focinho em relação à cabeça.
Saída: out/silhouette.json e impressão no terminal."""
import os, json, base64, sys
import numpy as np, cv2
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
PAGE = 'file://' + os.path.join(ROOT, 'tools', 'pages', 'folhas.html')
TOL = 24
HEX = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.int32)
COR = {'nariz': '#3b2a22', 'olho': '#2a1d1a', 'lapis': '#f2c340', 'pelo-claro': '#dcaa7a'}

def near(img, hexc, tol=TOL):
    return (np.abs(img.astype(np.int32) - HEX(hexc)) <= tol).all(-1)

def medir(img, bust, sz, bg, HR):
    k = sz / bust[2]
    X = lambda wx: (wx - bust[0]) * k          # mundo -> pixel
    Y = lambda wy: (wy - bust[1]) * k
    escuro = near(img, COR['nariz']) | near(img, COR['olho'])
    cols = np.arange(sz)[None, :].repeat(sz, 0)
    corte = X(196)                              # entre o olho (x ~178) e o nariz (x ~208..231) no repouso
    nariz = int((escuro & (cols >= corte)).sum())
    olho = int((escuro & (cols < corte)).sum())
    lapis = int(near(img, COR['lapis']).sum())
    # largura do focinho no espaço da cabeça: amostra a linha y 122 da cabeça (entre a boca e o olho),
    # levada ao mundo pela matriz de repouso da cabeça, e mede o trecho claro contínuo que termina na frente.
    import math
    dy, rot = HR
    co, si = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    def H(xl, yl):
        rx, ry = xl - 150, yl - 118
        return 150 + rx * co - ry * si, 118 + dy + rx * si + ry * co
    claro = near(img, COR['pelo-claro'], 30)
    run, best, xs_ = 0, 0, np.arange(240, 130, -0.25)
    inside = False; front = None; back = None
    for xl in xs_:
        wx, wy = H(xl, 122)
        px_, py_ = int(X(wx)), int(Y(wy))
        if not (0 <= px_ < sz and 0 <= py_ < sz): continue
        if claro[py_, px_]:
            if front is None: front = xl
            back = xl
        elif front is not None and xl < back - 3 / k: break
    foc = (front - back) if front is not None else 0
    cab = 229 - 140                              # cabeça do plano: da nuca (x 140) à frente do nariz (x 229)
    return {'px': sz, 'nariz_px2': nariz, 'olho_px2': olho, 'lapis_px2': lapis,
            'focinho_u': round(foc, 1), 'cabeca_u': cab, 'focinho_sobre_cabeca': round(foc / cab, 3) if cab else 0}

def main():
    out = {}
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(device_scale_factor=1)
        pg.goto(PAGE)
        bust = pg.evaluate('()=>CapyRig.BUSTO')
        hr = pg.evaluate('()=>CapyRig.HEAD_REST'); HR = (hr['dy'], hr['rot'])
        for bg in ['#fbfaf6', '#131937']:
            for sz in [28, 44, 72, 112]:
                lod = 'p28' if sz <= 28 else 'p44' if sz <= 44 else 'full'
                u = pg.evaluate('o=>rasterize(o)', {'w': sz, 'h': sz, 'viewBox': bust, 'lod': lod, 'bg': bg})
                arr = np.frombuffer(base64.b64decode(u.split(',', 1)[1]), np.uint8)
                img = cv2.imdecode(arr, cv2.IMREAD_COLOR)[..., ::-1]
                out[f'{sz}_{bg[1:]}'] = medir(img, bust, sz, bg, HR)
        b.close()
    r28 = [out['28_fbfaf6'], out['28_131937']]
    ok = all(r['nariz_px2'] >= 6 and r['olho_px2'] >= 3 and r['lapis_px2'] >= 5 and 0.55 <= r['focinho_sobre_cabeca'] <= 0.70 for r in r28)
    res = {'A01': 'passou' if ok else 'falhou', 'medidas': out, 'busto': bust,
           'nota': 'focinho = trecho claro contínuo na linha y 122 da cabeça (espaço da cabeça), da frente para trás; cabeça = 89 unidades (nuca x 140 à frente do nariz x 229), como na seção 2.6'}
    os.makedirs(os.path.join(ROOT, 'out'), exist_ok=True)
    json.dump(res, open(os.path.join(ROOT, 'out', 'silhouette.json'), 'w'), indent=1, ensure_ascii=False)
    for k, v in out.items(): print(k, v)
    print('A01:', res['A01'])

if __name__ == '__main__':
    main()
