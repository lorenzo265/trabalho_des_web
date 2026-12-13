"""Folhas estáticas da T01: v2-v3.png, ficha.png, poses.png, silhueta.png, avatar.png (em out/sheets/).
Usa gen/chars.py só para ler e desenhar a v2 (sem escrever em gen/)."""
import sys, os, json, base64
sys.dont_write_bytecode = True
sys.path.insert(0, '/home/claude/moodboard/gen')
import numpy as np, cv2
import chars as C
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = os.path.join(ROOT, 'out', 'sheets'); TMP = os.path.join(ROOT, 'out', 'tmp')
os.makedirs(OUT, exist_ok=True); os.makedirs(TMP, exist_ok=True)
BG = (0xfb, 0xfa, 0xf6)
PAGE = 'file://' + os.path.join(ROOT, 'tools', 'pages', 'folhas.html')

def v2_images():
    pr = C.capivara()
    k = 2
    rgb, a = C.raster(pr, 260, 210, k)          # v2 desenhada na mesma tela de 260 x 210
    bg = np.array(BG[::-1], np.float32) / 255
    col = bg * (1 - a[..., None]) + rgb[..., ::-1] * a[..., None]
    cv2.imwrite(f'{TMP}/v2_cor.png', (col * 255).astype(np.uint8))
    sil = bg * (1 - a[..., None])
    cv2.imwrite(f'{TMP}/v2_sil.png', (sil * 255).astype(np.uint8))
    # busto de 28 px: recorte de 100 x 100 em torno da cabeça da v2 (x 100 a 200, y 50 a 150)
    big = (col * 255).astype(np.uint8)[50 * k:150 * k, 100 * k:200 * k]
    small = cv2.resize(big, (28, 28), interpolation=cv2.INTER_AREA)
    cv2.imwrite(f'{TMP}/v2_28.png', small)
    cv2.imwrite(f'{TMP}/v2_28x4.png', cv2.resize(small, (112, 112), interpolation=cv2.INTER_NEAREST))
    bigs = (sil * 255).astype(np.uint8)[50 * k:150 * k, 100 * k:200 * k]
    smalls = cv2.resize(bigs, (28, 28), interpolation=cv2.INTER_AREA)
    cv2.imwrite(f'{TMP}/v2_sil28x4.png', cv2.resize(smalls, (112, 112), interpolation=cv2.INTER_NEAREST))

def dataurl_to_png(u, path):
    open(path, 'wb').write(base64.b64decode(u.split(',', 1)[1]))

EXPR_PT = [('neutral', 'Neutra'), ('happy', 'Feliz'), ('happy-open', 'Feliz de boca aberta'), ('soft-smile', 'Sorriso leve'),
           ('focused', 'Concentrada'), ('surprised', 'Surpresa'), ('curious', 'Curiosa'), ('attentive', 'Atenta'),
           ('gentle', 'Acolhedora'), ('sleepy', 'Sonolenta'), ('yawn', 'Bocejo'), ('confused', 'Confusa')]
POSES_PT = [('standing', 'Em pé'), ('reading', 'Lendo'), ('studying', 'Estudando'), ('thinking', 'Pensando'),
            ('celebrating', 'Comemorando'), ('sleeping', 'Dormindo'), ('carrying', 'Carregando livros'), ('focus', 'Modo foco'),
            ('pointing', 'Apontando'), ('offering', 'Oferecendo o lápis'), ('presenting', 'Apresentando'), ('waiting', 'Esperando'),
            ('loaf', 'Pão'), ('avatar-bust', 'Busto')]
BUST = [135, 66, 100, 100]

def main():
    v2_images()
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={'width': 1400, 'height': 900}, device_scale_factor=1)
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.goto(PAGE)
        poses = pg.evaluate('()=>CapyRig.POSES')
        # rasters da v3 em 28 px (cor e silhueta) para a comparação
        v3_28 = pg.evaluate('o=>rasterize(o)', {'w': 28, 'h': 28, 'viewBox': BUST, 'lod': 'p28', 'bg': '#fbfaf6'})
        dataurl_to_png(v3_28, f'{TMP}/v3_28.png')
        im = cv2.imread(f'{TMP}/v3_28.png'); cv2.imwrite(f'{TMP}/v3_28x4.png', cv2.resize(im, (112, 112), interpolation=cv2.INTER_NEAREST))

        def shot(items, cols, title, name, width=1400):
            pg.set_viewport_size({'width': width, 'height': 900})
            pg.evaluate('([l,c,t])=>draw(l,c,t)', [items, cols, title])
            pg.wait_for_timeout(150)
            pg.locator('#root').screenshot(path=f'{OUT}/{name}')

        # v2-v3: cor, silhueta, 28 px
        f = lambda n: 'file://' + f'{TMP}/{n}'
        items = [
            {'img': f('v2_cor.png'), 'w': 390, 'h': 315, 'cap': 'v2, cor'},
            {'img': f('v2_sil.png'), 'w': 390, 'h': 315, 'cap': 'v2, silhueta'},
            {'img': f('v2_28x4.png'), 'w': 112, 'h': 112, 'px': True, 'cap': 'v2, 28 px<small>ampliado 4 vezes</small>'},
            {'clip': 'idle-breathe', 't': 0, 'w': 390, 'h': 315, 'cap': 'v3, cor'},
            {'clip': 'idle-breathe', 't': 0, 'w': 390, 'h': 315, 'silhueta': True, 'cap': 'v3, silhueta'},
            {'img': f('v3_28x4.png'), 'w': 112, 'h': 112, 'px': True, 'cap': 'v3, 28 px<small>ampliado 4 vezes</small>'},
        ]
        shot(items, 3, 'v2 (em cima) e v3 (embaixo): cor, silhueta e 28 px', 'v2-v3.png')

        items = [{'expr': e, 'headExpr': True, 'w': 200, 'h': 200, 'viewBox': BUST, 'cap': n} for e, n in EXPR_PT]
        shot(items, 6, 'Régia v3: 12 expressões (busto)', 'ficha.png')

        items = []
        for pid, nome in POSES_PT:
            o = poses[pid]
            it = {'clip': o['clip'], 't': o['t'], 'w': 300, 'h': 243, 'cap': nome}
            if o.get('expr'): it['expr'] = o['expr']
            if o.get('sem'): it['sem'] = o['sem']
            if o.get('busto'): it.update({'viewBox': BUST, 'w': 243, 'h': 243})
            if o.get('escala'): it['escala'] = o['escala']
            if o.get('luz'): it['bg'] = '#1d2650'; it['extra'] = '<div style="position:absolute;left:52%;top:62%;width:150px;height:70px;border-radius:50%;background:radial-gradient(#f6d98a88,transparent 70%)"></div>'
            items.append(it)
        shot(items, 5, 'Régia v3: 14 poses', 'poses.png', 1650)

        # silhueta para o teste cego (sem dica): corpo inteiro e busto, em 112 e 28 px
        sil = {}
        for nome, vb, w, h in [('c112', [30, 60, 210, 140], 168, 112), ('b112', BUST, 112, 112), ('c28', [30, 60, 210, 140], 42, 28), ('b28', BUST, 28, 28)]:
            u = pg.evaluate('o=>rasterize(o)', {'w': w * 4, 'h': h * 4, 'viewBox': vb, 'lod': 'p28' if w <= 42 else 'full', 'bg': '#ffffff', 'silhueta': True})
            dataurl_to_png(u, f'{TMP}/sil_{nome}_big.png')
            im = cv2.imread(f'{TMP}/sil_{nome}_big.png'); g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
            blk = np.where(g < 250, 0, 255).astype(np.uint8)
            small = cv2.resize(blk, (w, h), interpolation=cv2.INTER_AREA)
            sil[nome] = small
        canvas = np.full((300, 560), 255, np.uint8)
        canvas[40:152, 30:198] = sil['c112']; canvas[40:152, 240:352] = sil['b112']
        canvas[200:228, 30:72] = sil['c28']; canvas[200:228, 240:268] = sil['b28']
        cv2.putText(canvas, '112 px', (400, 100), cv2.FONT_HERSHEY_SIMPLEX, 0.6, 120, 1, cv2.LINE_AA)
        cv2.putText(canvas, '28 px', (400, 218), cv2.FONT_HERSHEY_SIMPLEX, 0.6, 120, 1, cv2.LINE_AA)
        cv2.imwrite(f'{OUT}/silhueta.png', canvas)

        # avatar em 112, 72, 44 e 28 px, tema claro e escuro, em tamanho real e ampliado
        rows = []
        for bg in ['#fbfaf6', '#131937']:
            row = []
            for sz in [112, 72, 44, 28]:
                lod = 'p28' if sz <= 28 else 'p44' if sz <= 44 else 'full'
                u = pg.evaluate('o=>rasterize(o)', {'w': sz, 'h': sz, 'viewBox': BUST, 'lod': lod, 'bg': bg})
                dataurl_to_png(u, f'{TMP}/av_{sz}_{bg[1:]}.png')
                row.append((sz, bg))
            rows.append(row)
        items = []
        for row in rows:
            for sz, bg in row:
                items.append({'img': f(f'av_{sz}_{bg[1:]}.png'), 'w': sz, 'h': sz, 'bg': bg, 'cap': f'{sz} px'})
            for sz, bg in row[2:]:
                im = cv2.imread(f'{TMP}/av_{sz}_{bg[1:]}.png'); cv2.imwrite(f'{TMP}/av_{sz}_{bg[1:]}_x4.png', cv2.resize(im, (sz * 4, sz * 4), interpolation=cv2.INTER_NEAREST))
                items.append({'img': f(f'av_{sz}_{bg[1:]}_x4.png'), 'w': sz * 4, 'h': sz * 4, 'px': True, 'cap': f'{sz} px ampliado 4 vezes'})
        shot(items, 6, 'Avatar da Régia: tema claro e escuro', 'avatar.png')
        print('erros:', errs[:5])
        b.close()

if __name__ == '__main__':
    main()
