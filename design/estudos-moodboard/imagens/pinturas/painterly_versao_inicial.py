"""Pintura por código: pinceladas curvas em camadas (método de Hertzmann, 1998),
sobre uma cena de referência gerada aqui mesmo, com paleta do EduMind.
Uso:  python3 painterly.py nevoa saida.jpg 1600 900 [seed]
Chaves de paleta: nevoa, jardim, entardecer, lago, papel, verao (ver lib.PAL)."""
import sys, math, numpy as np, cv2
# --- paletas do EduMind (cores de fundo e pigmentos) ---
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
SOL = dict(nevoa="#f6dd97", jardim="#f7e8a4", entardecer="#f9c46b", lago="#f6e7b4", papel="#e6c167", verao="#fbd36b")
# --- fim das paletas ---

def rgb(h):
    h=h.lstrip('#'); return np.array([int(h[i:i+2],16)/255 for i in (0,2,4)],np.float32)
def lerp(a,b,t): return a+(b-a)*t
def smooth(e0,e1,x):
    t=np.clip((x-e0)/(e1-e0+1e-9),0,1); return t*t*(3-2*t)

def fbm(w,h,seed,octaves=5,base=3):
    rng=np.random.default_rng(seed); out=np.zeros((h,w),np.float32); amp=1.0; tot=0
    for o in range(octaves):
        gw=max(2,int(base*2**o)); gh=max(2,int(gw*h/w))
        g=rng.random((gh,gw)).astype(np.float32)
        out+=amp*cv2.resize(g,(w,h),interpolation=cv2.INTER_CUBIC); tot+=amp; amp*=.55
    out/=tot; out=(out-out.min())/(out.max()-out.min()+1e-6); return out

STOPS={ # (céu: topo -> horizonte, água: horizonte -> fundo)
 'nevoa':(['#7f98d2','#aeaee0','#e3cfdc','#f6dd97'],['#efdcb4','#a9bde0','#7189c4','#46599a']),
 'jardim':(['#6fb0d6','#a9d3d2','#e9e8b8','#f7e8a4'],['#ece6a6','#93c8a2','#4f9a7a','#2c6a58']),
 'entardecer':(['#4e3272','#a8528a','#ee8466','#f9c46b'],['#f7b36a','#d96f8a','#85478a','#3f2458']),
 'lago':(['#0b1030','#1b2658','#3a468a','#8a7cc0'],['#7d80bc','#38457f','#1c2552','#0d1332']),
 'papel':(['#6e9fb8','#b4c4c0','#e8d9b4','#e6c167'],['#e9cf90','#9fb5b4','#4f7f94','#2c5468']),
 'verao':(['#58b4e8','#a8d7c6','#f4e6a0','#fbd36b'],['#f2dc86','#7fcf9a','#3f9a6a','#2c5f52'])}
def ramp(stops,t):
    c=[rgb(x) for x in stops]; n=len(c)-1; x=np.clip(t,0,1)*n; i=np.minimum(x.astype(int),n-1); f=(x-i)[...,None]
    c=np.array(c); return c[i]*(1-f)+c[i+1]*f

def reference(key,w,h,seed,horizon=.56,sunx=.68,foliage=False):
    P=PAL[key]; sol=rgb(SOL[key]); fundo=rgb(P['fundo']); tinta=rgb(P['tinta'])
    p1,p2,p3=rgb(P['p1']),rgb(P['p2']),rgb(P['p3']); dark=P['fundo']<'#400000' or sum(fundo)<.6
    yy,xx=np.mgrid[0:h,0:w].astype(np.float32); yn=yy/h; xn=xx/w; hz=horizon
    # céu
    sk,wt_=STOPS[key]
    t=np.clip(yn/hz,0,1)
    sky=ramp(sk,t).astype(np.float32)
    n1=fbm(w,h,seed,5,3)[...,None]; n2=fbm(w,h,seed+1,4,5)[...,None]
    cloud=lerp(sky, lerp(p1,p3,n2)*(.55 if dark else 1), .26*smooth(.38,.78,n1))
    sky=np.where(yn[...,None]<hz, cloud, sky)
    d2=((xn-sunx)*w)**2+((yn-hz*.97)*h)**2
    glow=np.exp(-d2/(2*(h*.24)**2))[...,None]; disc=smooth(h*.065,h*.055,np.sqrt(d2))[...,None]
    sunc=lerp(sol,np.array([1,.97,.82],np.float32),.55); sky=lerp(sky,sol,glow*.75); sky=lerp(sky,sunc,disc)
    # folhagem opcional
    fol=np.zeros((h,w),np.float32); pads=np.zeros((h,w),np.float32)
    if foliage:
        rg=np.random.default_rng(seed+21); blob=np.zeros((h,w),np.float32)
        for side in (0,1):
            for _ in range(9):
                cx=(rg.uniform(-.02,.2) if side==0 else rg.uniform(.80,1.02))*w
                cy=(hz-rg.uniform(.02,.30))*h; r=rg.uniform(.05,.12)*h
                blob+=np.exp(-(((xx-cx)**2+(yy-cy)**2)/(2*r*r)))
        m=fbm(w,h,seed+9,5,6)
        fol=((blob+.9*(m-.5)>.62)&(yn<hz+.012)).astype(np.float32)
        fol=cv2.GaussianBlur(fol,(0,0),2.0)
        # vitórias-régias: elipses soltas na água, mais densas perto de quem olha
        for _ in range(70):
            py=rg.uniform(hz+.06,.98); px=rg.uniform(.05,.95)
            rx=rg.uniform(.012,.035)*w*(.5+py); ry=rx*rg.uniform(.22,.34)
            cv2.ellipse(pads,(int(px*w),int(py*h)),(int(rx),max(1,int(ry))),0,0,360,1.0,-1,cv2.LINE_AA)
        pads=cv2.GaussianBlur(pads,(0,0),1.2)
    # água
    ym=2*hz-yn; ym=np.clip(ym,0,hz); rip=np.sin(yn*h*.09+fbm(w,h,seed+3,3,6)*8)*(yn-hz)*w*.03
    srcx=np.clip(xx+rip,0,w-1).astype(np.float32); srcy=(ym*h).astype(np.float32)
    refl=cv2.remap(sky.astype(np.float32),srcx,srcy,cv2.INTER_LINEAR)
    wt=np.clip((yn-hz)/(1-hz),0,1)[...,None]
    wbase=ramp(wt_,wt[...,0]).astype(np.float32)
    water=lerp(wbase,refl,.45)
    # reflexo do sol
    sh=fbm(w,h,seed+5,2,60)
    wid=(h*.02+ (yn-hz)*w*.09)
    col=np.exp(-((xx-sunx*w)**2)/(2*wid**2))*smooth(.35,.7,sh)*np.exp(-(yn-hz)*2.2)
    water=lerp(water,sol,np.clip(col,0,1)[...,None]*.85)
    if foliage:
        padc=lerp(lerp(p1,tinta,.2),p3,fbm(w,h,seed+13,3,12)[...,None]*.6)
        water=lerp(water,padc,pads[...,None]*.75)
    img=np.where(yn[...,None]<hz,sky,water)
    # folhagem sobre tudo (e reflexo escuro)
    if foliage:
        leaf=lerp(lerp(p1,tinta,.30),lerp(rgb('#2c6a58'),p3,.25),fbm(w,h,seed+11,4,10)[...,None])
        img=lerp(img,leaf,fol[...,None]*.92)
        rf=cv2.remap(fol,srcx,srcy,cv2.INTER_LINEAR)*smooth(hz,hz+.12,yn)*.45
        img=lerp(img,lerp(p1,tinta,.5),rf[...,None])
    region=np.zeros((h,w),np.uint8); region[yn>=hz]=1; region[fol>.5]=2
    return np.clip(img,0,1).astype(np.float32),region

def direction(ref,region,seed):
    h,w=region.shape
    g=cv2.cvtColor((ref*255).astype(np.uint8),cv2.COLOR_RGB2GRAY).astype(np.float32)/255
    gb=cv2.GaussianBlur(g,(0,0),3.0)
    gx=cv2.Sobel(gb,cv2.CV_32F,1,0,ksize=3); gy=cv2.Sobel(gb,cv2.CV_32F,0,1,ksize=3)
    mag=np.sqrt(gx*gx+gy*gy); thn=np.arctan2(gx,-gy)   # normal rodada 90°: segue a borda
    base=(fbm(w,h,seed+7,3,2)-.5)*1.1
    base=np.where(region==1,base*.10,base); base=np.where(region==2,(fbm(w,h,seed+8,3,14)-.5)*6.2,base)
    wgt=np.clip(mag/.035,0,1); wgt=np.where(region==1,wgt*.25,wgt)
    vx=wgt*np.cos(2*thn)+(1-wgt)*np.cos(2*base); vy=wgt*np.sin(2*thn)+(1-wgt)*np.sin(2*base)
    th=.5*np.arctan2(vy,vx)
    return np.cos(th).astype(np.float32),np.sin(th).astype(np.float32)

def stroke_poly(P,R,rng):
    P=np.asarray(P,np.float32)
    if len(P)>=2:
        n=len(P)*3; t0=np.linspace(0,1,len(P)); t1=np.linspace(0,1,n)
        P=np.stack([np.interp(t1,t0,P[:,0]),np.interp(t1,t0,P[:,1])],1)
        if n>6:
            k=np.ones(5)/5; P=np.stack([np.convolve(np.pad(P[:,i],2,mode='edge'),k,'valid') for i in (0,1)],1)
    seg=np.gradient(P,axis=0); ln=np.linalg.norm(seg,axis=1,keepdims=True)+1e-6; tan=seg/ln
    nrm=np.hstack([-tan[:,1:2],tan[:,0:1]]); s=np.linspace(0,1,len(P))[:,None]
    prof=np.sin(np.pi*np.clip(s,.02,.98))**.85
    half=R*(.10+1.0*prof)*np.clip(1+.16*rng.standard_normal((len(P),1)),.7,1.3)
    return P,nrm,np.vstack([P+nrm*half,(P-nrm*half)[::-1]])

def paint(ref,region,key,seed=1,layers=None,T=None,verbose=True):
    h,w=region.shape; rng=np.random.default_rng(seed); P=PAL[key]
    pig=[rgb(P['p1']),rgb(P['p2']),rgb(P['p3']),rgb(SOL[key])]
    pm=.35 if sum(rgb(P['fundo']))<.9 else 1.0
    dx,dy=direction(ref,region,seed)
    sc=w/1600.0
    layers=layers or [(18,3,9),(9,4,13),(4.5,5,16),(2.4,6,18)]
    T=T or [0.0,0.06,0.085,0.11]
    base=cv2.GaussianBlur(ref,(0,0),24*sc)
    canvas=np.dstack([ (base[...,::-1]*255).astype(np.uint8), np.full((h,w),60,np.uint8)])  # BGRA
    nstr=0
    for li,(R0,mn,mx) in enumerate(layers):
        R=max(1.2,R0*sc); sig=max(.6,.5*R)
        refR=cv2.GaussianBlur(ref,(0,0),sig)
        cur=canvas[...,:3][...,::-1].astype(np.float32)/255
        diff=np.sqrt(((cur-refR)**2).sum(-1)); grid=max(2,int(R*1.0))
        area=cv2.blur(diff,(grid*2+1,grid*2+1))
        ys=np.arange(grid//2,h,grid); xs=np.arange(grid//2,w,grid)
        cells=[(y,x) for y in ys for x in xs if area[y,x]>T[li]]
        order=rng.permutation(len(cells)); step=max(1.5,R*.85)
        for idx in order:
            y0,x0=cells[idx]; x=float(np.clip(x0+rng.uniform(-grid,grid)*.5,0,w-1)); y=float(np.clip(y0+rng.uniform(-grid,grid)*.5,0,h-1))
            reg=region[int(y),int(x)]
            lenmul=(1.9 if reg==1 else (.55 if reg==2 else 1.3))
            nmax=max(mn,int(mx*lenmul*rng.uniform(.45,1.1))); nmin=max(2,int(mn*lenmul*.8))
            c0=refR[int(y),int(x)].copy()
            pts=[(x,y)]; lx=ly=0.0
            for i in range(nmax):
                ix,iy=int(np.clip(x,0,w-1)),int(np.clip(y,0,h-1))
                ddx,ddy=dx[iy,ix],dy[iy,ix]
                if i==0: lx,ly=ddx,ddy
                if ddx*lx+ddy*ly<0: ddx,ddy=-ddx,-ddy
                fc=.6; nx=fc*ddx+(1-fc)*lx; ny=fc*ddy+(1-fc)*ly; nn=math.hypot(nx,ny)+1e-6; nx/=nn; ny/=nn
                x+=nx*step; y+=ny*step; lx,ly=nx,ny
                if not(0<=x<w and 0<=y<h): break
                pts.append((x,y))
                if i>=nmin and np.abs(refR[int(y),int(x)]-c0).sum()>.18: break
            if len(pts)<2: pts.append((pts[0][0]+step,pts[0][1]))
            col=c0+rng.normal(0,.03,3).astype(np.float32)
            col=lerp(col,pig[rng.integers(4)],rng.uniform(0,.22)*pm); col=np.clip(col,0,1)
            hb=rng.uniform(100,170); Rs=R*rng.uniform(.6,1.25)
            if rng.random()<.25*pm: col=np.clip(lerp(col,pig[rng.integers(3)],rng.uniform(.25,.45)),0,1)
            P2,nrm,poly=stroke_poly(pts,Rs,rng)
            mid=P2[len(P2)//2]; under=canvas[int(np.clip(mid[1],0,h-1)),int(np.clip(mid[0],0,w-1))].astype(np.float32)
            cv2.fillPoly(canvas,[np.round(poly).astype(np.int32)],(float(col[2]*255),float(col[1]*255),float(col[0]*255),hb),cv2.LINE_AA)
            if Rs>=3.2:
                for _ in range(rng.integers(2,5)):   # cerdas: tons um pouco mais claros ou escuros
                    off=rng.uniform(-.7,.7)*Rs; Q=np.round(P2+nrm*off).astype(np.int32).reshape(-1,1,2)
                    v=rng.uniform(-.08,.08); cc=np.clip(col+v+rng.normal(0,.01,3),0,1)
                    cv2.polylines(canvas,[Q],False,(float(cc[2]*255),float(cc[1]*255),float(cc[0]*255),float(np.clip(hb+rng.uniform(-40,40),0,255))),max(1,int(Rs/6)),cv2.LINE_AA)
                if rng.random()<.6:                  # pincel seco: deixa ver a camada de baixo
                    for _ in range(rng.integers(1,3)):
                        off=rng.uniform(-.6,.6)*Rs; Q=np.round(P2+nrm*off).astype(np.int32).reshape(-1,1,2)
                        cv2.polylines(canvas,[Q],False,(float(under[0]),float(under[1]),float(under[2]),max(0.0,hb-55)),max(1,int(Rs/7)),cv2.LINE_AA)
            nstr+=1
        if verbose: print(f'camada {li+1}: raio {R:.1f}, {len(cells)} pontos',flush=True)
    # pontos de luz finais (brilhos na água e no halo do sol)
    lum=ref.mean(-1); cand=np.argwhere((lum>np.percentile(lum,93))&(region==1))
    for k in rng.permutation(len(cand))[:int(260*sc*sc*3)]:
        y,x=cand[k]; L=rng.uniform(10,30)*sc; c=np.clip(lerp(pig[3],np.array([1,.97,.85],np.float32),rng.uniform(.2,.6)),0,1)
        cv2.line(canvas,(int(x),int(y)),(int(x+L),int(y+rng.uniform(-1,1)*sc)),(float(c[2]*255),float(c[1]*255),float(c[0]*255),170.0),max(1,int(2.2*sc)),cv2.LINE_AA)
    return canvas

def finish(canvas,key,seed=1):
    h,w=canvas.shape[:2]; rng=np.random.default_rng(seed+50)
    col=canvas[...,:3][...,::-1].astype(np.float32)/255; hm=canvas[...,3].astype(np.float32)/255
    hb=cv2.GaussianBlur(hm,(0,0),1.3*w/1600+.4)
    gx=cv2.Sobel(hb,cv2.CV_32F,1,0,ksize=3); gy=cv2.Sobel(hb,cv2.CV_32F,0,1,ksize=3)
    sh=(-.62*gx-.78*gy); s=np.std(sh)+1e-6; sh=np.clip(sh/(2.6*s),-1,1)
    out=col*(1+.08*sh[...,None]); out+=np.clip(sh-.7,0,1)[...,None]*.07*rgb(SOL[key])
    yy,xx=np.mgrid[0:h,0:w].astype(np.float32); per=max(3.0,5*w/1600)
    weave=(np.sin(xx*2*np.pi/per)*np.sin(yy*2*np.pi/per))*.5+cv2.GaussianBlur(rng.random((h,w)).astype(np.float32),(0,0),.8)-.5
    out*= (1+.035*weave)[...,None]
    return np.clip(out,0,1)

def render(key,w,h,seed=1,horizon=.56,sunx=.68,foliage=False,out=None,verbose=True):
    ref,region=reference(key,w,h,seed,horizon,sunx,foliage)
    cv=paint(ref,region,key,seed,verbose=verbose)
    img=finish(cv,key,seed)
    bgr=(img[...,::-1]*255).astype(np.uint8)
    if out: cv2.imwrite(out,bgr,[cv2.IMWRITE_JPEG_QUALITY,84] if out.endswith('.jpg') else [])
    return bgr,(ref[...,::-1]*255).astype(np.uint8)

if __name__=='__main__':
    key=sys.argv[1]; out=sys.argv[2]; w=int(sys.argv[3]); h=int(sys.argv[4]); seed=int(sys.argv[5]) if len(sys.argv)>5 else 1
    hz=float(sys.argv[6]) if len(sys.argv)>6 else .56; sx=float(sys.argv[7]) if len(sys.argv)>7 else .68
    render(key,w,h,seed,horizon=hz,sunx=sx,foliage=(key=='jardim'),out=out)
