"""Personagens originais feitos de formas simples. Mesmas formas -> SVG (modo limpo) e raster (para pintar)."""
import math, numpy as np, cv2

def e(cx,cy,rx,ry,col,rot=0,a=1): return ('e',cx,cy,rx,ry,rot,col,a)
def p(pts,col,a=1): return ('p',pts,col,a)
def l(pts,w,col,a=1): return ('l',pts,w,col,a)

def rect_rot(cx,cy,L,W,ang):
    c,s=math.cos(math.radians(ang)),math.sin(math.radians(ang)); hl,hw=L/2,W/2
    pts=[(-hl,-hw),(hl,-hw),(hl,hw),(-hl,hw)]
    return [(cx+x*c-y*s,cy+x*s+y*c) for x,y in pts]
def xf(cx,cy,ang,x,y):
    c,s=math.cos(math.radians(ang)),math.sin(math.radians(ang)); return (cx+x*c-y*s,cy+x*s+y*c)

def pencil(cx,cy,ang,L=46,W=7):
    out=[]; hl=L/2
    out.append(p(rect_rot(*xf(cx,cy,ang,-2,0),L-12,W,ang),'#f2c340'))
    out.append(p([xf(cx,cy,ang,hl-10,-W/2),xf(cx,cy,ang,hl+4,0),xf(cx,cy,ang,hl-10,W/2)],'#ecd2ab'))
    out.append(p([xf(cx,cy,ang,hl-1,-1.6),xf(cx,cy,ang,hl+4,0),xf(cx,cy,ang,hl-1,1.6)],'#33302e'))
    out.append(p(rect_rot(*xf(cx,cy,ang,-hl+4,0),5,W,ang),'#c9c9d2'))
    out.append(p(rect_rot(*xf(cx,cy,ang,-hl+0,0),5,W,ang),'#ec7f8a'))
    return out

def rrect(x,y,w,h,r,col,a=1,rot=0,cx=None,cy=None):
    pts=[]
    for (ox,oy,a0) in [(x+w-r,y+r,-90),(x+w-r,y+h-r,0),(x+r,y+h-r,90),(x+r,y+r,180)]:
        for t in range(0,91,10):
            ang=math.radians(a0+t); pts.append((ox+r*math.cos(ang),oy+r*math.sin(ang)))
    if rot:
        ccx,ccy=(cx if cx is not None else x+w/2),(cy if cy is not None else y+h/2)
        pts=[xf(ccx,ccy,rot,px-ccx,py-ccy) for px,py in pts]
    return p(pts,col,a)

def cabeca_capi(look='fwd',eye='open',mouth='flat',pen=True,ox=0,oy=0):
    """Cabeça da capivara (v2): focinho quadrado e largo, narinas no alto, olho pequeno e alto, orelha pequena e recuada."""
    body,body2,dark,ear,nose,eyec='#b8794d','#dcaa7a','#7a4a31','#8a5a3a','#3b2a22','#2a1d1a'
    rot={'down':14,'up':-10}.get(look,0)
    hx,hy=(118,96) if look=='down' else ((118,84) if look=='up' else (118,90))
    hx+=ox; hy+=oy
    cx,cy=hx+32,hy+23
    P=[]
    P.append(rrect(hx,hy,64,46,16,body,1,rot,cx,cy))                 # crânio largo
    P.append(rrect(hx+28,hy+8,38,38,13,body2,1,rot,cx,cy))           # focinho quadrado
    nx,ny=xf(cx,cy,rot,30,-11); P+=[e(nx,ny,7.4,5.4,nose,rot),e(nx-1.5,ny-1.6,2.2,1.4,'#6a564c',rot)]   # nariz grande no alto
    ax,ay=xf(cx,cy,rot,-18,-18); P+=[e(ax,ay,6,5.2,ear,rot-12),e(ax,ay+.8,3,2.6,'#c98b6a',rot-12)]
    ex,ey=xf(cx,cy,rot,1,-7)
    if eye=='closed': P.append(l([(ex-4.5,ey+1),(ex,ey+3.8),(ex+4.5,ey+1)],2.4,eyec))
    elif eye=='happy': P.append(l([(ex-4.8,ey+3),(ex,ey-1.2),(ex+4.8,ey+3)],2.6,eyec))
    elif eye=='half': P+=[e(ex,ey+.8,4.2,3.2,eyec),p(rect_rot(ex,ey-2.2,11.4,3.8,rot),body2)]
    elif eye=='wide': P+=[e(ex,ey,5.4,5.4,'#fffdf7'),e(ex,ey,5.4,5.4,eyec,0,0),e(ex+.4,ey,3.4,3.4,eyec),e(ex+1.6,ey-1.2,1.2,1.2,'#ffffff')]
    else: P+=[e(ex,ey,4.2,4.2,eyec),e(ex+1.5,ey-1.5,1.4,1.4,'#ffffff')]
    bx,by=xf(cx,cy,rot,6,9); P.append(e(bx,by,6,4,'#e8836f',0,.5))
    m1=xf(cx,cy,rot,17,13); m2=xf(cx,cy,rot,28,12)
    if mouth=='smile': P.append(l([xf(cx,cy,rot,15,10),xf(cx,cy,rot,21,15),xf(cx,cy,rot,29,11)],2.2,dark))
    elif mouth=='open': P+=[e(*xf(cx,cy,rot,22,14),6,4.6,'#6a2f2a',rot),e(*xf(cx,cy,rot,22,16),3.4,2,'#e8836f',rot)]
    elif mouth=='o': P.append(e(*xf(cx,cy,rot,22,14),3.2,3.6,'#6a2f2a',rot))
    elif mouth=='wave': P.append(l([xf(cx,cy,rot,15,13),xf(cx,cy,rot,20,10.5),xf(cx,cy,rot,25,14),xf(cx,cy,rot,30,11)],2,dark))
    else: P.append(l([m1,m2],2,dark))
    if pen:
        px_,py_=xf(cx,cy,rot,-10,-26); P+=pencil(px_+6,py_-6,-28)
    return P

def corpo_capi(dy=0,legs=True):
    P=[]
    if legs: P+=[e(80,162+dy,9,17,'#9a6540'),e(150,162+dy,9,17,'#9a6540'),e(58,160+dy,11,19,'#a96d45'),e(128,160+dy,11,19,'#a96d45')]
    P+=[e(96,134+dy,66,35,'#b8794d',-2),e(104,152+dy,46,13,'#dcaa7a'),e(62,130+dy,24,25,'#a9693f',0,.9)]
    return P

def capivara(look='fwd',eye='open',pen=True,mouth='flat'):
    return corpo_capi()+cabeca_capi(look,eye,mouth,pen)

def garca():
    w,g='#f1f2f7','#c3cae0'
    return [l([(104,134),(104,192)],4,'#8a7660'),l([(114,134),(124,192)],4,'#8a7660'),
            l([(104,192),(96,194)],3,'#8a7660'),l([(124,192),(116,194)],3,'#8a7660'),
            p([(66,118),(36,140),(72,132)],g),e(100,110,42,27,w,-18),e(92,112,30,15,g,-18),
            l([(122,98),(142,70),(130,48),(144,34)],9,w),e(150,30,12,9,w,-8),
            p([(159,28),(200,38),(159,36)],'#f2b04a'),e(152,28,2.8,2.8,'#2a1d1a'),
            l([(140,27),(122,20)],3,'#2b2f4a')]
def bemtevi():
    return [l([(92,146),(92,172)],3,'#5a4a3c'),l([(108,146),(108,172)],3,'#5a4a3c'),
            p([(58,118),(18,142),(62,134)],'#6b4f38'),e(100,112,48,38,'#8a6a4a',-10),
            e(110,128,38,26,'#f3c53c',-10),e(92,108,28,22,'#765a3f',-20),e(132,80,26,24,'#6b4f38'),
            e(134,68,22,12,'#2a2523'),l([(116,74),(150,70)],4,'#ffffff'),
            p([(154,80),(180,87),(154,91)],'#2a2523'),e(139,80,4,4,'#1d1715'),e(140.4,78.6,1.4,1.4,'#fff')]
def jabuti():
    dome=[(100+64*math.cos(math.radians(a)),150-62*math.sin(math.radians(a))) for a in range(0,181,6)]
    P=[e(70,166,14,10,'#c7b68a'),e(132,166,14,10,'#c7b68a'),p(dome,'#7b8f5e'),
       e(100,150,64,12,'#d7c79f'),e(172,136,16,12,'#c7b68a'),e(176,133,3.6,3.6,'#2a1d1a'),
       e(177,131.8,1.2,1.2,'#fff'),e(164,142,10,8,'#c7b68a')]
    for (x,y,r) in [(100,110,16),(68,124,11),(132,124,11),(100,138,9)]: P.append(e(x,y,r,r*.8,'#a6b886'))
    return P
def sapo():
    g,g2='#6fae55','#a5d28a'
    return [e(100,170,84,15,'#3f8f6a'),e(100,168,76,11,'#4aa079'),
            e(70,160,13,9,g),e(132,160,13,9,g),e(100,134,56,38,g),e(100,148,38,22,g2),
            e(76,96,17,17,g),e(124,96,17,17,g),e(76,95,10,10,'#fff'),e(124,95,10,10,'#fff'),
            e(77,96,5,5,'#2a1d1a'),e(125,96,5,5,'#2a1d1a'),
            l([(66,132),(100,144),(134,132)],3,'#2f5a30'),e(58,140,6,4,'#e8836f',0,.5),e(142,140,6,4,'#e8836f',0,.5)]

def tamandua(pen=True,eye='open'):
    body,dark,tail,tl='#8a8174','#5d564c','#7a7266','#a39a8a'
    P=[e(84,160,11,20,'#4f4840'),e(150,160,10,20,'#4f4840'),
       e(38,132,32,15,tail,-34),e(32,142,24,9,'#948b7d',-34),
       l([(54,124),(32,124),(14,138)],2.4,tl),l([(56,134),(34,140),(16,152)],2.4,tl),l([(52,114),(32,106),(16,106)],2.4,tl),
       e(100,128,56,30,body,-6),e(130,116,26,24,body),
       p([(104,106),(118,101),(148,130),(150,150),(138,152)],'#f3efe6'),p([(110,108),(118,105),(142,132),(142,146),(136,147)],'#27231f'),
       e(74,160,11,20,dark),e(128,160,10,20,'#e8e2d3'),e(128,182,9,4,'#2b2622'),e(74,182,10,4,'#2b2622'),
       e(158,104,17,14,body,10),
       p([(150,98),(208,118),(210,125),(150,115)],'#9b9285'),e(209,121,4.2,3.6,'#3b342d'),
       e(147,92,6,6,dark)]
    if eye=='closed': P.append(l([(156,102),(160,104.5),(164,102)],2.2,'#1d1715'))
    else: P+=[e(160,100,3.6,3.6,'#1d1715'),e(161.2,98.8,1.2,1.2,'#ffffff')]
    P.append(e(162,111,5,3.2,'#d98b78',0,.45))
    if pen: P+=pencil(154,78,-34,L=40,W=6.5)
    return P

def caramelo(pen=True,eye='open'):
    c,d,lt,wh,nose='#d9a05b','#b9803f','#f0d5a8','#f6ead4','#2b2320'
    P=[l([(50,124),(30,112),(24,88)],9,c),
       e(84,164,9,19,'#c58c47'),e(146,164,9,19,'#c58c47'),e(62,164,10,19,c),e(130,164,10,19,c),
       e(62,182,9,5,wh),e(130,182,9,5,wh),
       e(98,128,56,30,c,-2),e(140,134,18,22,wh),
       e(150,92,26,23,c),e(172,101,15,11,lt),e(184,97,5.2,4.4,nose),
       l([(172,108),(182,108)],2,d),e(180,114,4.5,5.5,'#e87d86'),
       e(139,86,9,17,d,14)]
    if eye=='closed': P.append(l([(156,88),(161,90.5),(166,88)],2.4,'#241a16'))
    else: P+=[e(161,86,3.9,3.9,'#241a16'),e(162.3,84.7,1.3,1.3,'#ffffff')]
    P.append(e(158,98,5,3.2,'#e8836f',0,.4))
    if pen: P+=pencil(141,66,-30,L=40,W=6.5)
    return P

def forno(cx=60,cy=180,r=46):
    dome=[(cx+r*math.cos(math.radians(a)),cy-r*.82*math.sin(math.radians(a))) for a in range(0,181,6)]
    return [p(dome,'#b86a3c'),e(cx,cy+2,r,7,'#a45c33'),e(cx+r*.1,cy-r*.28,r*.26,r*.30,'#3d251b'),
            l([(cx-r*.7,cy-r*.3),(cx-r*.1,cy-r*.62)],2.2,'#d08653'),l([(cx+r*.2,cy-r*.62),(cx+r*.7,cy-r*.3)],2.2,'#d08653'),
            l([(cx-r*.55,cy-r*.08),(cx-r*.15,cy-r*.3)],2,'#d08653')]
def joao_de_barro(pen=True,eye='open'):
    b,bl,w='#c4753f','#e6b78a','#a85f31'
    P=forno(58,184,48)+[l([(122,152),(122,178)],3,'#8a6a55'),l([(134,152),(136,178)],3,'#8a6a55'),
       p([(84,122),(60,140),(88,134)],w),e(122,122,38,31,b,-8),e(130,136,28,17,bl,-8),e(116,118,25,17,w,-14),
       e(156,96,19,17,b),e(162,102,13,9,bl),p([(172,94),(194,99),(172,105)],'#6a4a37')]
    if eye=='closed': P.append(l([(158,92),(162,94.5),(166,92)],2.2,'#1d1715'))
    else: P+=[e(162,93,3.5,3.5,'#1d1715'),e(163.1,91.9,1.1,1.1,'#ffffff')]
    if pen: P+=pencil(152,74,-30,L=36,W=6)
    return P

def tatu_bola(pen=True):
    sh,bd,sk='#8d8176','#6f655b','#a39789'
    dome=[(96+62*math.cos(math.radians(a)),152-38*math.sin(math.radians(a))) for a in range(0,181,6)]
    P=[l([(40,150),(20,156),(8,170)],5,sk),
       e(76,160,12,15,sk),e(120,160,12,15,sk),p(dome,sh),e(96,152,62,9,'#7a6f65'),
       e(152,138,18,14,sk,-8),p([(160,134),(198,148),(160,152)],sk),e(197,148,4,3.4,'#3b342d'),
       e(143,114,7,15,'#9b8e80',-8),e(143,116,3.4,9,'#d9a6a0',-8),
       e(158,138,3.4,3.4,'#1d1715'),e(159,137,1.1,1.1,'#fff'),e(160,146,5,3,'#d9a6a0',0,.5),
       p([(120,116),(150,126),(150,152),(124,152)],'#7f7468')]
    for k in (-40,-22,-4,14,32): P.append(l([(96+k*.95,118+abs(k)*.1),(96+k*1.05,152)],2.4,bd))
    if pen: P+=pencil(140,96,-30,L=34,W=6)
    return P

def ariranha(pen=True,eye='open'):
    b,bl,cr='#6b4a3a','#8a6a55','#f0e4cf'
    P=[p([(36,148),(4,162),(38,160)],'#5b3d2f'),e(62,166,10,12,'#5b3d2f'),e(126,166,10,12,'#5b3d2f'),
       e(94,142,66,25,b,-6),e(152,112,22,19,b),e(170,120,14,11,bl),e(147,134,17,9,cr,20),
       e(182,116,4.6,3.6,'#241a16'),e(143,96,5,5,'#5b3d2f'),
       l([(176,124),(192,127)],1.4,'#3b2a22'),l([(176,121),(192,120)],1.4,'#3b2a22')]
    if eye=='closed': P.append(l([(154,108),(158,110.5),(162,108)],2.2,'#1d1715'))
    else: P+=[e(158,106,3.8,3.8,'#1d1715'),e(159.2,104.8,1.2,1.2,'#fff')]
    if pen: P+=pencil(150,86,-30,L=38,W=6)
    return P

# adereços
def book(cx,cy,s=1.0,glow=None):
    def q(pts): return [(cx+x*s,cy+y*s) for x,y in pts]
    return [p(q([(-34,-2),(0,4),(0,30),(-34,24)]),'#fbf7ee'),p(q([(0,4),(34,-2),(34,24),(0,30)]),'#f3eddc'),
            p(q([(-36,26),(0,32),(36,26),(36,30),(0,36),(-36,30)]),'#3a4796'),
            l([(cx+(-26)*s,cy+8*s),(cx+(-6)*s,cy+12*s)],1.6*s,'#b9b3a2'),l([(cx+(-26)*s,cy+14*s),(cx+(-6)*s,cy+18*s)],1.6*s,'#b9b3a2'),
            l([(cx+6*s,cy+12*s),(cx+26*s,cy+8*s)],1.6*s,'#b9b3a2'),l([(cx+6*s,cy+18*s),(cx+26*s,cy+14*s)],1.6*s,'#b9b3a2')]
def ruler(x0,y0,x1,y1,w=9):
    ang=math.degrees(math.atan2(y1-y0,x1-x0)); L=math.hypot(x1-x0,y1-y0); cx,cy=(x0+x1)/2,(y0+y1)/2
    P=[p(rect_rot(cx,cy,L,w,ang),'#f3d27a')]
    n=int(L//8)
    for i in range(1,n):
        t=-L/2+i*L/n; a=xf(cx,cy,ang,t,-w/2); b=xf(cx,cy,ang,t,-w/2+(4 if i%2 else 6.5)); P.append(l([a,b],1.2,'#6a5a2a'))
    return P
def lupa(cx,cy,r=13,ang=40):
    hx,hy=xf(cx,cy,ang,r+2,0); tx,ty=xf(cx,cy,ang,r+26,0)
    return [l([(hx,hy),(tx,ty)],5,'#5a3b2a'),e(cx,cy,r+2.5,r+2.5,'#c9a24a'),e(cx,cy,r-1,r-1,'#dff1f7',0,.35),e(cx-r*.45,cy-r*.45,r*.22,r*.14,'#ffffff',-35,.7)]
def joaninha(cx,cy,s=1.0):
    return [e(cx,cy,9*s,7*s,'#c9402c'),e(cx+8*s,cy,4.5*s,4*s,'#26211f'),l([(cx,cy-7*s),(cx,cy+7*s)],1.2*s,'#26211f'),
            e(cx-3*s,cy-2.5*s,1.6*s,1.6*s,'#26211f'),e(cx+2*s,cy+3*s,1.6*s,1.6*s,'#26211f'),e(cx-3*s,cy+3*s,1.4*s,1.4*s,'#26211f')]
def laranja(cx,cy,r=9):
    return [e(cx,cy,r,r,'#ef8a2b'),e(cx-r*.3,cy-r*.35,r*.3,r*.22,'#f7b45f',-30,.8),p([(cx-1,cy-r),(cx+7,cy-r-4),(cx+3,cy-r+1)],'#4f9d5b')]

# ---------- renderizadores ----------
def svg(prims,w,h,bg=None,extra='',label=''):
    o=[f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="100%" height="100%" role="img" aria-label="{label}">' if label else f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="100%" height="100%" aria-hidden="true">']
    if bg: o.append(f'<rect width="{w}" height="{h}" fill="{bg}"/>')
    o.append(extra)
    for pr in prims:
        t=pr[0]
        if t=='e':
            _,cx,cy,rx,ry,rot,col,a=pr
            tr=f' transform="rotate({rot} {cx:.1f} {cy:.1f})"' if rot else ''
            op=f' fill-opacity="{a}"' if a<1 else ''
            o.append(f'<ellipse cx="{cx:.1f}" cy="{cy:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" fill="{col}"{op}{tr}/>')
        elif t=='p':
            _,pts,col,a=pr; op=f' fill-opacity="{a}"' if a<1 else ''
            o.append(f'<polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x,y in pts)}" fill="{col}"{op}/>')
        elif t=='l':
            _,pts,wd,col,a=pr; op=f' stroke-opacity="{a}"' if a<1 else ''
            o.append(f'<polyline points="{" ".join(f"{x:.1f},{y:.1f}" for x,y in pts)}" fill="none" stroke="{col}" stroke-width="{wd}" stroke-linecap="round" stroke-linejoin="round"{op}/>')
    o.append('</svg>'); return ''.join(o)

def _bgr(h):
    h=h.lstrip('#')
    if len(h)==3: h=''.join(ch*2 for ch in h)
    return np.array([int(h[4:6],16),int(h[2:4],16),int(h[0:2],16)],np.float32)

def raster(prims,w,h,k=4,ss=3):
    """devolve (rgb float 0-1 [H,W,3], alpha [H,W]) com w*k x h*k pixels"""
    K=k*ss; W,H=int(w*K),int(h*K)
    prem=np.zeros((H,W,3),np.float32); A=np.zeros((H,W),np.float32)
    for pr in prims:
        m=np.zeros((H,W),np.uint8); t=pr[0]
        if t=='e':
            _,cx,cy,rx,ry,rot,col,a=pr
            cv2.ellipse(m,(int(round(cx*K)),int(round(cy*K))),(max(1,int(round(rx*K))),max(1,int(round(ry*K)))),rot,0,360,255,-1,cv2.LINE_AA)
        elif t=='p':
            _,pts,col,a=pr; cv2.fillPoly(m,[np.round(np.array(pts)*K).astype(np.int32)],255,cv2.LINE_AA)
        else:
            _,pts,wd,col,a=pr; q=np.round(np.array(pts)*K).astype(np.int32).reshape(-1,1,2)
            cv2.polylines(m,[q],False,255,max(1,int(round(wd*K))),cv2.LINE_AA)
            for pt in (q[0,0],q[-1,0]): cv2.circle(m,(int(pt[0]),int(pt[1])),max(1,int(round(wd*K/2))),255,-1,cv2.LINE_AA)
        mm=(m.astype(np.float32)/255.0)*a
        c=_bgr(col)[::-1]/255.0
        prem=prem*(1-mm[...,None])+c*mm[...,None]; A=A*(1-mm)+mm
    prem=cv2.resize(prem,(int(w*k),int(h*k)),interpolation=cv2.INTER_AREA); A=cv2.resize(A,(int(w*k),int(h*k)),interpolation=cv2.INTER_AREA)
    rgb=prem/np.maximum(A[...,None],1e-4)
    return np.clip(rgb,0,1).astype(np.float32),A.astype(np.float32)

if __name__=='__main__':
    sheet=[('Capivara',capivara()),('Caramelo',caramelo()),('Tamandua',tamandua()),('Joao',joao_de_barro()),('Tatu',tatu_bola()),('Ariranha',ariranha())]
    k=2; tiles=[]
    for n,pr in sheet:
        rgb,a=raster(pr,220,200,k); bg=np.full_like(rgb,[.93,.91,.87]); out=bg*(1-a[...,None])+rgb*a[...,None]; tiles.append(out)
    img=np.hstack(tiles); cv2.imwrite('/home/claude/moodboard/mascote/sheet.png',(img[...,::-1]*255).astype(np.uint8)); print(img.shape)
