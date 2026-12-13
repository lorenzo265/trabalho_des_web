"""Folha out/sheets/pintado.png (A19): a Régia pintada no palco real (390 x 520) em poses extremas."""
import os, numpy as np, cv2
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
URL = 'file://' + os.path.join(ROOT, 'index.html') + '?mundo=pintado&relogio=manual&semente=1'
CASOS = [  # (rótulo interno, preparo JS)
    ('em pe', "capy.machine.seek('idle-breathe', 0)"),
    ('estudando', "capy.set('isStudying', true); capy.tick(600); capy.seek('studying', 300)"),
    ('comemorando no alto', "capy.seek('celebrate', 470)"),
    ('dormindo', "capy.set('isAsleep', true); capy.tick(400); capy.seek('sleeping', 600)"),
    ('modo foco', "capy.send('focus.enter'); capy.tick(1200); capy.seek('focus-breathe', 2600)"),
    ('transicao 700 ms', "capy.send('study.exit'); capy.tick(1000); capy.machine.seek('idle-breathe',0); capy.seek('to-painted', 700)"),
]
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ims = []
    for nome, js in CASOS:
        pg = b.new_page(viewport={'width': 1200, 'height': 900}, device_scale_factor=1)
        pg.goto(URL); pg.wait_for_timeout(500)
        pg.evaluate("()=>{capy.director.microOn=false; capy.director.autoIdle=false; capy.box.style.transition='none'; if(capy.scene) capy.scene.freezeAt=1000;}")
        pg.evaluate('()=>{' + js + '; capy.render();}')
        pg.wait_for_timeout(120)
        ims.append(cv2.imdecode(np.frombuffer(pg.locator('.capy-stage').screenshot(), np.uint8), cv2.IMREAD_COLOR))
        pg.close()
    b.close()
pad = 8; h, w = ims[0].shape[:2]
sheet = np.full((2 * h + 3 * pad, 3 * w + 4 * pad, 3), 236, np.uint8)
for i, im in enumerate(ims):
    r, c = divmod(i, 3); sheet[pad + r * (h + pad):pad + r * (h + pad) + h, pad + c * (w + pad):pad + c * (w + pad) + w] = im
cv2.imwrite(os.path.join(ROOT, 'out', 'sheets', 'pintado.png'), sheet)
print('ok', sheet.shape)
