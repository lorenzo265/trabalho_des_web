import sys, math, numpy as np, cv2
import painterly as PT
from painterly import lerp, rgb, fbm, smooth
from lib import PAL, SOL
import chars as C

def shift(prims,dx,dy):
    out=[]
    for pr in prims:
        t=pr[0]
        if t=='e': out.append(('e',pr[1]+dx,pr[2]+dy)+pr[3:])
        elif t=='p': out.append(('p',[(x+dx,y+dy) for x,y in pr[1]],pr[2],pr[3]))
        else: out.append(('l',[(x+dx,y+dy) for x,y in pr[1]],pr[2],pr[3],pr[4]))
    return out

def place(ref,region,prims,cw,ch,x,ybase,height,key,sunx,horizon,reflect=True,seed=1,night=False):
    h,w=region.shape; k=height/ch
    crgb,ca=C.raster(prims,cw,ch,k)
    ph,pw=ca.shape
    x0=int(x-pw/2); y0=int(ybase-ph*0.97)   # pés um pouco acima da borda do canvas do personagem
    # luz: lado voltado ao sol mais claro, lado oposto mais frio; tom do ambiente
    sol=rgb(SOL[key]); P=PAL[key]; cool=lerp(rgb(P['p1']),rgb(P['tinta']),.35)
    xs=np.linspace(-1,1,pw,dtype=np.float32)[None,:,None]
    sd=1.0 if sunx*w>x else -1.0
    lit=np.clip(xs*sd,-1,1)
    tinted=crgb*(1+.10*lit)
    tinted=lerp(tinted,sol[None,None,:],np.clip(.10*(lit+1)/2,0,1))
    tinted=lerp(tinted,cool[None,None,:],np.clip(.16*(1-lit)/2,0,1))
    if night: tinted=lerp(tinted*.78,rgb(P['p1'])[None,None,:],.18)
    tinted=np.clip(tinted,0,1)
    def blit(dst,src,a,xx,yy):
        H,W=dst.shape[:2]; sx0=max(0,-xx); sy0=max(0,-yy); sx1=min(src.shape[1],W-xx); sy1=min(src.shape[0],H-yy)
        if sx1<=sx0 or sy1<=sy0: return None
        reg=dst[yy+sy0:yy+sy1,xx+sx0:xx+sx1]; aa=a[sy0:sy1,sx0:sx1,None]
        dst[yy+sy0:yy+sy1,xx+sx0:xx+sx1]=reg*(1-aa)+src[sy0:sy1,sx0:sx1]*aa
        return (yy+sy0,yy+sy1,xx+sx0,xx+sx1,sy0,sy1,sx0,sx1)
    # reflexo
    if reflect:
        fl=tinted[::-1]; fa=ca[::-1]
        rh=fa.shape[0]; yy=np.arange(rh,dtype=np.float32)[:,None]
        off=(np.sin(yy*.35+seed)*3.5*(1+yy/rh)).astype(np.float32)
        mx=(np.arange(pw,dtype=np.float32)[None,:]+off).astype(np.float32); my=np.repeat(yy,pw,1).astype(np.float32)
        fl=cv2.remap(fl,mx,my,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE); fa=cv2.remap(fa,mx,my,cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT)
        fa=cv2.GaussianBlur(fa,(0,0),1.6)*np.linspace(.78,.12,rh,dtype=np.float32)[:,None]
        fl=lerp(fl,rgb(P['tinta'])[None,None,:],.25)
        ry0=int(ybase-ph*0.97+ph*0.97)+int(ph*.0)
        blit(ref,fl,fa,x0,int(ybase-ph*.03)+0)
    r=blit(ref,tinted,ca,x0,y0)
    if r:
        a0,a1,b0,b1,s0,s1,t0,t1=r
        m=ca[s0:s1,t0:t1]>.5
        region[a0:a1,b0:b1][m]=3
    return ref,region

def glow(ref,cx,cy,rad,col,strength=.8):
    h,w=ref.shape[:2]; yy,xx=np.mgrid[0:h,0:w].astype(np.float32)
    g=np.exp(-(((xx-cx)**2+(yy-cy)**2)/(2*rad*rad)))[...,None]*strength
    return lerp(ref,col[None,None,:],np.clip(g,0,1))

def dots(ref,pts,r,col):
    for (x,y) in pts: cv2.circle(ref,(int(x),int(y)),int(r),tuple(float(c) for c in col),-1,cv2.LINE_AA)
    return ref

def render(key,w,h,seed,horizon,sunx,foliage,items,out,pre=None,post_dots=None,night=False):
    ref,region=PT.reference(key,w,h,seed,horizon,sunx,foliage)
    if pre: ref=pre(ref)
    for it in items: ref,region=place(ref,region,night=night,key=key,sunx=sunx,horizon=horizon,seed=seed,**it)
    if post_dots: ref=post_dots(ref)
    cv=PT.paint(ref,region,key,seed,verbose=False)
    img=PT.finish(cv,key,seed)
    cv2.imwrite(out,(img[...,::-1]*255).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,86] if out.endswith('.jpg') else [])

def book_xy(w,h,x,ybase,height,ch,cw,bx,by,dx=0,dy=0):
    k=height/ch; ph=ch*k; pw=cw*k; x0=x-pw/2; y0=ybase-ph*0.97
    return x0+(bx+dx)*k, y0+(by+dy)*k

if __name__=='__main__':
    which=sys.argv[1]; out=sys.argv[2]; w=int(sys.argv[3]); h=int(sys.argv[4])
    ANI=sys.argv[5] if len(sys.argv)>5 else 'capivara'
    if ANI!='capivara':
        _fn=getattr(C,ANI)
        C.capivara=lambda look='fwd',eye='open',pen=True: _fn()
    if which=='estudo':
        cap=shift(C.capivara('down'),30,10)+shift(C.book(150,160,1.0),30,10)
        render('entardecer',w,h,21,.56,.74,True,[dict(prims=cap,cw=260,ch=210,x=w*.42,ybase=h*.90,height=h*.60)],out)
    elif which=='foco':
        cap=shift(C.capivara('down'),30,10)+shift(C.book(150,160,1.0),30,10)
        cfg=dict(prims=cap,cw=260,ch=210,x=w*.34,ybase=h*.88,height=h*.46)
        bx,by=book_xy(w,h,cfg['x'],cfg['ybase'],cfg['height'],210,260,150,160,30,10)
        warm=rgb('#f6d98a')
        def pre(ref): return glow(ref,bx,by,h*.13,warm,.55)
        def post(ref):
            ref=glow(ref,bx,by,h*.10,warm,.30)
            rng=np.random.default_rng(5); pts=[(rng.uniform(.05,.95)*w,rng.uniform(.18,.52)*h) for _ in range(26)]
            return dots(ref,pts,max(2,int(h*.004)),warm*.95)
        render('lago',w,h,31,.60,.80,False,[cfg],out,pre=pre,post_dots=post,night=True)
    elif which=='estatistica':
        cap=shift(C.capivara('fwd'),30,10)+shift(C.ruler(40,190,215,186,10),0,10)
        render('papel',w,h,41,.58,.28,False,[dict(prims=cap,cw=260,ch=210,x=w*.50,ybase=h*.90,height=h*.58)],out)
    elif which=='programacao':
        cap=shift(C.capivara("down"),30,10)
        extra=[C.e(212,196,30,8,'#4aa079'),C.e(212,194,26,6,'#6dbd8d')]+C.joaninha(212,189,1.0)+C.lupa(212,178,15,38)+C.joaninha(212,178,1.5)
        cap=cap+shift(extra,30,10)
        render('jardim',w,h,51,.58,.70,True,[dict(prims=cap,cw=270,ch=210,x=w*.46,ybase=h*.90,height=h*.58)],out)
    elif which=='fisica':
        cap=shift(C.capivara('fwd'),30,44)
        extra=C.laranja(205,40,10)+[C.l([(205,6),(205,22)],2.4,'#fff4d6',.55),C.l([(212,10),(212,24)],2,'#fff4d6',.4)]
        cap=cap+extra
        render('nevoa',w,h,61,.58,.66,True,[dict(prims=cap,cw=260,ch=254,x=w*.50,ybase=h*.90,height=h*.70)],out)
