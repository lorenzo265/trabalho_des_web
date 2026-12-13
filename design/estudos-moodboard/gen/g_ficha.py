from lib import *
import chars as C
import scene_char as SC
W=1360
HF="font-family:Fraunces,Georgia,serif"; BF="font-family:'Hanken Grotesk',system-ui,sans-serif"
def sec(inner): return f'<div style="display:flex;flex-direction:column;gap:16px">{inner}</div>'
def grid(cols,items,gap=20): return f'<div style="display:grid;grid-template-columns:repeat({cols},minmax(0,1fr));gap:{gap}px">{"".join(items)}</div>'
def card(t,body):
    return (f'<div style="background:#ffffff;border-radius:14px;padding:18px;display:flex;flex-direction:column;gap:8px">'
            f'<div style="{HEAD};font-weight:700;font-size:17px;line-height:23px">{t}</div>'
            f'<div style="font-size:14px;line-height:21px;color:#2c2c29">{body}</div></div>')
def S(pr,dx=30,dy=10): return SC.shift(pr,dx,dy)
def scale(prims,k,cx=130,cy=105):
    o=[]
    for pr in prims:
        t=pr[0]
        if t=='e':
            _,x,y,rx,ry,rot,col,a=pr; o.append(('e',cx+(x-cx)*k,cy+(y-cy)*k,rx*k,ry*k,rot,col,a))
        elif t=='p':
            _,pts,col,a=pr; o.append(('p',[(cx+(x-cx)*k,cy+(y-cy)*k) for x,y in pts],col,a))
        else:
            _,pts,wd,col,a=pr; o.append(('l',[(cx+(x-cx)*k,cy+(y-cy)*k) for x,y in pts],wd*k,col,a))
    return o
def vb(svgs,x,y,w,h,W0,H0): return svgs.replace(f'viewBox="0 0 {W0} {H0}"',f'viewBox="{x} {y} {w} {h}"')
def tile(inner,bg,h=220): return f'<div style="height:{h}px;border-radius:10px;background:{bg};overflow:hidden">{inner}</div>'
def zz(x,y,s=1.0,col='#6a7fd1'): return [C.l([(x,y),(x+9*s,y),(x,y+9*s),(x+9*s,y+9*s)],2.4,col)]
def conf(): 
    cols=['#f2c340','#e8836f','#6a7fd1','#6dbd8d']
    pts=[(70,40),(110,22),(160,30),(205,44),(228,70),(52,78),(190,16),(236,36)]
    o=[]
    for i,(x,y) in enumerate(pts):
        c=cols[i%4]
        o.append(C.p([(x,y-4),(x+4,y),(x,y+4),(x-4,y)],c) if i%2 else C.e(x,y,3.2,3.2,c))
    return o
def tcard(nome,uso,svg_inner,bg,h=220):
    return (f'<div style="background:#ffffff;border-radius:14px;padding:18px;display:flex;flex-direction:column;gap:8px">{tile(svg_inner,bg,h)}'
            f'<div style="{HF};font-weight:600;font-size:22px;line-height:28px">{nome}</div>'
            f'<div style="font-size:14px;line-height:21px;color:#2c2c29">{uso}</div></div>')

# ---- expressões (busto)
def busto(look,eye,mouth,extra=[],label=''):
    pr=C.corpo_capi()+C.cabeca_capi(look,eye,mouth,True)+extra
    return vb(C.svg(pr,260,210,label=label),70,36,140,130,260,210)
exps=[('Neutra','Listas, cartões e estados parados.',busto('fwd','open','flat',label='Capivara com expressão neutra'),'#e8dfd0'),
      ('Feliz','Tarefa concluída, meta batida.',busto('fwd','happy','smile',label='Capivara feliz'),'#f6e9c8'),
      ('Concentrada','Lendo e no modo foco. Olhos baixos e boca reta.',busto('down','half','flat',label='Capivara concentrada, olhos baixos'),'#dde5f3'),
      ('Surpresa','Novidade, nota nova, cartão novo.',busto('up','wide','o',label='Capivara surpresa'),'#f6dfd1'),
      ('Sonolenta','Fim do foco e hora de descansar.',busto('down','closed','flat',zz(190,52,1.0),label='Capivara sonolenta'),'#e3e0f0'),
      ('Confusa','Erro ou assunto difícil. Sem culpa, só dúvida.',busto('up','open','wave',label='Capivara confusa'),'#e1eeda')]
exp_html=grid(3,[tcard(n,u,s,bg) for n,u,s,bg in exps])

# ---- poses
ground=[C.e(150,198,96,6,'#1b1b1b',0,.08)]
book=S(C.book(150,160,1.0))
lendo=ground+S(C.capivara('down','open'))+book
dots=[C.e(212,56,3,3,'#b9b0dc'),C.e(224,42,4.6,4.6,'#b9b0dc'),C.e(240,24,6.6,6.6,'#b9b0dc')]
pensando=ground+S(C.capivara('up','open',mouth='wave'))+dots
comem=[C.e(150,198,80,5,'#1b1b1b',0,.06)]+S(C.capivara('fwd','happy',mouth='open'),30,-14)+conf()
dorm=ground+[C.e(94,190,12,8,'#a96d45'),C.e(160,192,12,8,'#a96d45')]+S(C.corpo_capi(dy=16,legs=False)+C.cabeca_capi('down','closed','flat',False,ox=-4,oy=14))+zz(214,58,1.1)+zz(232,40,0.8)
stack=[C.rrect(50,92,64,14,4,'#4a6fb5'),C.rrect(56,78,54,14,4,'#e8a23a'),C.rrect(52,64,58,14,4,'#6dbd8d'),
       C.l([(60,99),(104,99)],1.6,'#ffffff',.5),C.l([(64,85),(100,85)],1.6,'#ffffff',.5),C.l([(60,71),(102,71)],1.6,'#ffffff',.5)]
carr=ground+S(C.corpo_capi()+stack+C.cabeca_capi('fwd','open','flat',True))
foc_glow=[C.e(176,168,60,34,'#f6d98a',0,.14),C.e(176,168,36,21,'#f6d98a',0,.22)]
fire=[C.e(x,y,2.4,2.4,'#f6d98a') for x,y in [(40,40),(90,70),(210,46),(236,100),(30,120),(120,30)]]
foco=fire+foc_glow+scale(S(C.capivara('down','half')),0.78,150,130)+scale(book,0.78,150,130)
def pose(pr,label): return C.svg(pr,260,210,label=label)
poses=[('Lendo','Tela de estudo e leitura de matéria.',pose(lendo,'Capivara lendo um livro'),'#e8dfd0'),
       ('Pensando','Quando o estudante pergunta ou revisa.',pose(pensando,'Capivara pensando, com balões de pensamento'),'#e3e0f0'),
       ('Comemorando','Conquista, nota boa, fim de semana de estudo.',pose(comem,'Capivara pulando de alegria, com confete'),'#f6e9c8'),
       ('Dormindo','Pausa longa ou fim do dia.',pose(dorm,'Capivara dormindo'),'#dde5f3'),
       ('Carregando livros','Início de semestre e lista de matérias.',pose(carr,'Capivara carregando três livros nas costas'),'#e1eeda'),
       ('Modo foco','Menor, de olhos baixos, na luz de um livro.',pose(foco,'Capivara pequena lendo no escuro, à luz do livro'),'#232650')]
pose_html=grid(3,[tcard(n,u,s,bg) for n,u,s,bg in poses])

# ---- hero + cores
hero_svg=vb(C.svg(ground+S(C.capivara('fwd','open')),260,210,label='Capivara, versão principal, de lado'),20,30,230,180,260,210)
hero=f'<div style="width:612px;flex:none;height:440px;border-radius:16px;background:#e8dfd0;overflow:hidden">{hero_svg}</div>'
def sw(n,h): return (f'<div style="display:flex;flex-direction:column;gap:4px"><div style="height:44px;border-radius:8px;background:{h};border:1px solid #d9d4c8"></div>'
                     f'<div style="font-size:13px;line-height:18px;font-weight:600">{n}</div><div style="font-size:13px;line-height:18px;color:#5a5a55">{h}</div></div>')
cores=card('Cores do mundo limpo','<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:4px">'
  +sw('Pelo','#b8794d')+sw('Focinho e barriga','#dcaa7a')+sw('Sombra','#a96d45')+sw('Nariz','#3b2a22')+sw('Bochecha','#e8836f')+sw('Lápis','#f2c340')+'</div>')
sinais=card('Sinais que fazem reconhecer','Focinho largo e quadrado. Nariz escuro no alto do focinho. Olho pequeno e alto. Orelha pequena e recuada. Corpo de barril, sem pescoço e sem rabo. Lápis amarelo atrás da orelha, que é a nossa marca.')
quem=f'<div style="display:flex;gap:24px;align-items:stretch">{hero}<div style="display:flex;flex-direction:column;gap:16px;flex:1">{sinais}{cores}</div></div>'

# ---- tamanhos pequenos
def av(px):
    s=vb(C.svg(C.corpo_capi()+C.cabeca_capi('fwd','open','flat',True),260,210,label='Capivara em avatar de '+str(px)+' pixels'),84,44,118,118,260,210)
    return (f'<div style="display:flex;flex-direction:column;align-items:center;gap:6px"><div style="width:{px}px;height:{px}px;border-radius:50%;overflow:hidden;background:#e8dfd0">{s}</div>'
            f'<div style="font-size:13px;line-height:18px;color:#5a5a55">{px} px</div></div>')
avs=f'<div style="background:#ffffff;border-radius:14px;padding:18px;display:flex;align-items:flex-end;justify-content:space-around;gap:16px;flex:1">{av(112)}{av(72)}{av(44)}{av(28)}</div>'
av_txt=card('Teste de tamanho','O avatar mostra só o busto: focinho, nariz, olho e lápis. Em 28 px o lápis vira um traço amarelo e o olho um ponto, e ainda se reconhece o bicho pela cor e pelo focinho. Abaixo disso, vale um ícone só do focinho.')
tam=f'<div style="display:flex;gap:20px;align-items:stretch">{avs}<div style="width:480px;flex:none;display:flex">{av_txt}</div></div>'

regras=grid(3,[card('Sempre','Focinho quadrado, olho pequeno e alto, lápis atrás da orelha. No mundo limpo, cores chapadas e fixas, sem degradê.'),
  card('Nunca','Olhar de reprovação, sobrancelha brava ou gesto de cobrança. Nada que lembre culpa. A dúvida e o cansaço são permitidos.'),
  card('Em aberto','O nome, a voz, se ela fala, onde ela vive (só no foco e nas capas ou também nos avisos) e o desenho final, que um ilustrador deve refinar.')])

body=(f'<div style="{FRAME.format(w=W)}">'
  + head('Moodboard · Mascote','A capivara: ficha do personagem','Primeira versão do desenho, para decidir forma, expressões e poses antes de pintar. O rosto foi refeito em relação aos esboços anteriores, com focinho quadrado e nariz no alto, para ler como capivara e não como ursinho.')
  + sec(h2('Quem ela é','Versão principal, de lado, no estilo limpo do app.')+quem)
  + sec(h2('Seis expressões','Cada uma tem um uso, e nenhuma cobra o estudante.')+exp_html)
  + sec(h2('Seis poses','Para telas, estados vazios e capas. As cenas pintadas partem destas poses.')+pose_html)
  + sec(h2('Tamanhos pequenos','Como ela se comporta em avatar e em ícone.')+tam)
  + sec(h2('Regras do personagem')+regras)
  + '</div>')
H=3200
FONTS=F_BASE+["Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,400..700","Hanken+Grotesk:wght@400;500;600;700"]
open('/home/claude/moodboard/project/MascoteFicha.dc.html','w').write(page('Mascote: a capivara',W,H,body,FONTS))
from html.parser import HTMLParser
class Ck(HTMLParser):
    V={'meta','img','br','link','input','hr','rect','ellipse','polygon','polyline'}
    def __init__(s): super().__init__(); s.st=[]; s.err=[]
    def handle_startendtag(s,t,a): pass
    def handle_starttag(s,t,a):
        if t not in s.V: s.st.append(t)
    def handle_endtag(s,t):
        if t in s.V: return
        if not s.st or s.st[-1]!=t: s.err.append((t,s.st[-3:]))
        else: s.st.pop()
t=open('/home/claude/moodboard/project/MascoteFicha.dc.html').read(); c=Ck(); c.feed(t); print('erros',c.err[:3],'abertas',c.st,'{{',t.count('{{'),len(t))
