import random, math

def _lin(c):
    c = c/255
    return c/12.92 if c <= 0.03928 else ((c+0.055)/1.055)**2.4
def lum(h):
    h = h.lstrip('#'); r,g,b = (int(h[i:i+2],16) for i in (0,2,4))
    return 0.2126*_lin(r)+0.7152*_lin(g)+0.0722*_lin(b)
def cr(a,b):
    la,lb = lum(a),lum(b)
    if la<lb: la,lb = lb,la
    return (la+0.05)/(lb+0.05)
def mix(a,b,t):
    a=a.lstrip('#'); b=b.lstrip('#')
    ca=[int(a[i:i+2],16) for i in (0,2,4)]; cb=[int(b[i:i+2],16) for i in (0,2,4)]
    return '#%02x%02x%02x' % tuple(round(x*(1-t)+y*t) for x,y in zip(ca,cb))

# name, fundo, papel, tinta, tinta2, pig1, pig2, pig3, acao, acaoTxt
PAL = {
 "nevoa": dict(nome="Névoa da manhã", fundo="#dde5f3", papel="#fbfaf6", tinta="#232a4f", tinta2="#4b5379",
               p1="#a99bd8", p2="#8dbbe3", p3="#f2d78f", acao="#3a4796", acaoTxt="#ffffff",
               n1="Lilás", n2="Céu", n3="Ouro pálido"),
 "jardim": dict(nome="Jardim em julho", fundo="#e1eeda", papel="#fdfcf7", tinta="#1d3a2c", tinta2="#456352",
               p1="#6bb07b", p2="#e68aa8", p3="#8f7cc6", acao="#2d6a49", acaoTxt="#ffffff",
               n1="Folha", n2="Rosa", n3="Violeta"),
 "entardecer": dict(nome="Entardecer", fundo="#f6dfd1", papel="#fffaf4", tinta="#3b1f35", tinta2="#6a4561",
               p1="#ef8a6b", p2="#f2b75f", p3="#9b76b9", acao="#b0402d", acaoTxt="#ffffff",
               n1="Coral", n2="Âmbar", n3="Ameixa clara"),
 "lago": dict(nome="Lago à noite", fundo="#131937", papel="#1d2650", tinta="#ecebf8", tinta2="#b3b9de",
               p1="#7ea5e6", p2="#c29af0", p3="#f3cf7a", acao="#f3cf7a", acaoTxt="#1a1530",
               n1="Azul-lago", n2="Lavanda", n3="Lua"),
 "papel": dict(nome="Papel e pigmento", fundo="#ece5d9", papel="#fffdf9", tinta="#2a2622", tinta2="#5b544b",
               p1="#2f6f8f", p2="#c4573c", p3="#d9a93a", acao="#2a6684", acaoTxt="#ffffff",
               n1="Azul-ciano", n2="Vermelhão", n3="Ocre"),
 "verao": dict(nome="Verão tropical", fundo="#d3ebdc", papel="#fffdf6", tinta="#17382c", tinta2="#41594d",
               p1="#69398b", p2="#4f9d5b", p3="#f4b73f", acao="#5f3380", acaoTxt="#ffffff",
               n1="Açaí", n2="Bananeira", n3="Sol de tarde"),
}

def check(p, key, verbose=False):
    P = PAL[key]
    chip = mix(P['papel'], P['p1'], .22)
    pairs = [("tinta/papel",P['tinta'],P['papel']),("tinta2/papel",P['tinta2'],P['papel']),
             ("tinta/fundo",P['tinta'],P['fundo']),("tinta2/fundo",P['tinta2'],P['fundo']),
             ("acaoTxt/acao",P['acaoTxt'],P['acao']),("tinta/chip",P['tinta'],chip),
             ("tinta2/chip",P['tinta2'],chip),
             ("acao/papel (botão 3:1)",P['acao'],P['papel'])]
    bad=[]
    for n,a,b in pairs:
        r=cr(a,b); need = 3.0 if '3:1' in n else 4.5
        if verbose: print(f"  {key:11s} {n:24s} {a} on {b} {r:5.2f} {'ok' if r>=need else 'FAIL'}")
        if r<need: bad.append((n,round(r,2)))
    return bad, chip

if __name__=="__main__":
    for k in PAL:
        bad,chip = check(None,k,True)
        print(k,'chip',chip,'BAD' if bad else 'all ok', bad)

# ---------- pintura em código (original, sem imitar obras) ----------
SOL = dict(nevoa="#f6dd97", jardim="#f7e8a4", entardecer="#f9c46b", lago="#f6e7b4", papel="#e6c167", verao="#fbd36b")

def _clamp(x,a=0,b=1): return max(a,min(b,x))

def rnd_color(stops, t, rng):
    n=len(stops)-1
    x=_clamp(t)*n
    i=min(int(x),n-1); f=x-i
    c=mix(stops[i],stops[i+1],_clamp(f+rng.uniform(-.3,.3)))
    j=rng.uniform(-.14,.14)
    return mix(c,'#ffffff',j) if j>0 else mix(c,'#000000',-j*.5)

def dabs(w,h,stops,n,seed,y0=0,y1=None,lmin=14,lmax=44,wmin=6,wmax=13,amin=.55,amax=.9,tilt=.16,x0=-10,x1=None):
    rng=random.Random(seed); y1=h if y1 is None else y1; x1=w+10 if x1 is None else x1
    out=[]
    for _ in range(n):
        x=rng.uniform(x0,x1); y=rng.uniform(y0,y1)
        t=(y-y0)/max(1,(y1-y0))
        L=rng.uniform(lmin,lmax); a=rng.uniform(-tilt,tilt)
        dx=L*math.cos(a); dy=L*math.sin(a)
        c=rnd_color(stops,t+rng.uniform(-.08,.08),rng)
        sw=rng.uniform(wmin,wmax); o=rng.uniform(amin,amax)
        out.append(f'<path d="M{x:.0f} {y:.0f}l{dx:.0f} {dy:.0f}" stroke="{c}" stroke-width="{sw:.0f}" opacity="{o:.2f}"/>')
    return ''.join(out)

def _grad(uid, stops):
    k=len(stops)-1
    s=''.join(f'<stop offset="{i/k:.2f}" stop-color="{c}"/>' for i,c in enumerate(stops))
    return f'<linearGradient id="{uid}" x1="0" y1="0" x2="0" y2="1">{s}</linearGradient>'

def field(w,h,stops,n,uid,seed=3,**kw):
    """campo de pinceladas sobre degradê vertical"""
    return (f'<svg aria-hidden="true" width="{w}" height="{h}" viewBox="0 0 {w} {h}" style="display:block">'
            f'<defs>{_grad(uid+"g",stops)}</defs><rect width="{w}" height="{h}" fill="url(#{uid}g)"/>'
            f'<g fill="none" stroke-linecap="round">{dabs(w,h,stops,n,seed,**kw)}</g></svg>')

def scene(w,h,key,uid,seed=1,horizon=.58,n=420,sunx=.7):
    P=PAL[key]; sol=SOL[key]; dark=lum(P['fundo'])<.1
    sky=[mix(P['fundo'],P['p2'],.5), mix(P['fundo'],P['p1'],.42), mix(P['fundo'],sol,.7)]
    water=[mix(P['fundo'],sol,.5), P['p2'], mix(P['p1'],P['tinta'],.2)]
    if dark:
        sky=[P['fundo'], mix(P['fundo'],P['p1'],.4), mix(P['fundo'],P['p2'],.5)]
        water=[mix(P['fundo'],sol,.3), mix(P['fundo'],P['p1'],.45), P['fundo']]
    hy=h*horizon; cx=w*sunx; r=h*.075
    rng=random.Random(seed+99)
    refl=[]
    for k in range(13):
        y=hy+8+k*((h-hy)/14.5); half=6+k*3.2
        x=cx+rng.uniform(-half,half); L=rng.uniform(16,34)-k*.6
        refl.append(f'<path d="M{x:.0f} {y:.0f}l{L:.0f} 0" stroke="{sol}" stroke-width="{max(2,5-k*.2):.0f}" opacity="{max(.25,.85-k*.05):.2f}"/>')
    dots=''.join(f'<circle cx="{rng.uniform(0,w):.0f}" cy="{rng.uniform(0,hy*.8):.0f}" r="{rng.uniform(1.2,2.6):.1f}" fill="{sol}" opacity="{rng.uniform(.4,.85):.2f}"/>' for _ in range(int(w/26)))
    return (f'<svg aria-hidden="true" width="{w}" height="{h}" viewBox="0 0 {w} {h}" style="display:block">'
      f'<defs>{_grad(uid+"s",sky)}{_grad(uid+"w",water)}<filter id="{uid}b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="{h*.05:.0f}"/></filter></defs>'
      f'<rect width="{w}" height="{hy:.0f}" fill="url(#{uid}s)"/><rect y="{hy:.0f}" width="{w}" height="{h-hy:.0f}" fill="url(#{uid}w)"/>'
      f'<circle cx="{cx:.0f}" cy="{hy:.0f}" r="{h*.22:.0f}" fill="{sol}" opacity=".55" filter="url(#{uid}b)"/>'
      f'<g fill="none" stroke-linecap="round">{dabs(w,h,sky,int(n*.5),seed,y0=0,y1=hy,lmin=16,lmax=48,wmin=6,wmax=14)}'
      f'{dabs(w,h,water,int(n*.5),seed+1,y0=hy,y1=h,lmin=22,lmax=60,wmin=4,wmax=10,tilt=.05)}'
      f'{"".join(refl)}</g>'
      f'<circle cx="{cx:.0f}" cy="{hy-h*.02:.0f}" r="{r:.0f}" fill="{sol}" opacity=".95"/>{dots}</svg>')

# ---------- página .dc.html ----------
def font_link(spec):
    return f'<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family={spec}&amp;display=swap">'

def page(title, w, h, body, fonts, extra_css='', script='', lang='pt-BR'):
    links='\n'.join(font_link(f) for f in fonts)
    css=f'body{{margin:0}}\na{{color:#0b4a8f}}a:hover{{color:#06335f}}\nbutton{{font-family:inherit}}\n{extra_css}'
    sc = script or 'class Component extends DCLogic {\n  renderVals() {\n    return {};\n  }\n}'
    return f'''<!doctype html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="preconnect" href="https://fonts.googleapis.com">
{links}
<style>
{css}
</style>
</helmet>
{body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{w},"height":{h}}}}}'>
{sc}
</script>
</body>
</html>
'''

FRAME = "width:{w}px;box-sizing:border-box;padding:56px;background:#f6f5f2;color:#1b1b1b;font-family:Inter,system-ui,sans-serif;display:flex;flex-direction:column;gap:44px"
F_BASE = ["Inter:wght@400;500;600","Space+Grotesk:wght@500;700"]
HEAD = "font-family:'Space Grotesk',Inter,sans-serif"

def head(eyebrow,h1,lede,maxw=860):
    return (f'<div style="display:flex;flex-direction:column;gap:12px">'
      f'<div style="font-size:13px;line-height:18px;letter-spacing:0.08em;text-transform:uppercase;color:#5a5a55;font-weight:600">{eyebrow}</div>'
      f'<h1 style="margin:0;{HEAD};font-weight:700;font-size:44px;line-height:50px;letter-spacing:-0.02em">{h1}</h1>'
      f'<p style="margin:0;max-width:{maxw}px;font-size:17px;line-height:26px;color:#3b3b38;text-wrap:pretty">{lede}</p></div>')

def h2(t,sub=''):
    s=f'<div style="font-size:14px;line-height:21px;color:#5a5a55;margin-top:4px;max-width:820px">{sub}</div>' if sub else ''
    return f'<div><h2 style="margin:0;{HEAD};font-size:24px;line-height:30px">{t}</h2>{s}</div>'
