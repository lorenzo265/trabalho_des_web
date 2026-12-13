from lib import *
from g_serie import shape
P=PAL
BF="font-family:'Hanken Grotesk',system-ui,sans-serif"

DESC={'nevoa':'Fria, pálida, de cabeça leve. Boa para a manhã e para telas de leitura.',
 'jardim':'Verdes, rosa e violeta em luz plena. A mais alegre das seis.',
 'entardecer':'Coral, âmbar e ameixa. Quente; pede cuidado perto de prazos.',
 'lago':'A versão escura: azul-lago, lavanda e um dourado de lua.',
 'papel':'Neutros quentes e três pigmentos de tinta. A mais contida.',
 'verao':'Açaí, bananeira e sol de tarde. Uma cara brasileira.'}
ORDER=['nevoa','jardim','entardecer','lago','papel','verao']
def br(r): return f'{r:.1f}'.replace('.',',')

def swatch(nome,hexv):
    return (f'<div style="display:flex;flex-direction:column;gap:6px;min-width:0"><div style="height:52px;border-radius:8px;background:{hexv};box-shadow:inset 0 0 0 1px rgba(0,0,0,.12)"></div>'
            f'<div style="font-size:12px;line-height:16px;color:#2c2c29;font-weight:600">{nome}</div><div style="font-size:12px;line-height:16px;color:#5a5a55">{hexv}</div></div>')

def card(i,key):
    p=P[key]; chip=mix(p['papel'],p['p1'],.22)
    sw=''.join(swatch(n,p[k]) for n,k in [('Fundo','fundo'),('Papel','papel'),('Tinta','tinta'),('Tinta suave','tinta2'),(p['n1'],'p1'),(p['n2'],'p2'),(p['n3'],'p3'),('Ação','acao')])
    c1=br(cr(p['tinta'],p['papel'])); c2=br(cr(p['tinta2'],p['papel'])); c3=br(cr(p['acaoTxt'],p['acao']))
    snip=(f'<div style="background:{p["fundo"]};border-radius:14px;padding:16px;display:flex;gap:16px;align-items:stretch;{BF}">'
      f'<div style="flex:1 1 0;min-width:0;background:{p["papel"]};color:{p["tinta"]};border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:6px;box-shadow:0 12px 18px -12px {mix(p["tinta"],p["p1"],.4)}">'
        f'<div style="font-size:16px;line-height:22px;font-weight:600">Trabalho 2 · Redes</div>'
        f'<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span style="font-size:13px;line-height:18px;color:{p["tinta2"]}">amanhã</span>'
        f'<span style="display:inline-flex;align-items:center;gap:6px;background:{chip};font-size:12px;line-height:16px;font-weight:600;padding:4px 10px;border-radius:999px">{shape("todo",p["tinta"])}A fazer</span></div>'
        f'<button style="align-self:flex-start;margin-top:4px;min-height:44px;padding:0 18px;border:0;border-radius:12px;background:{p["acao"]};color:{p["acaoTxt"]};font-size:14px;font-weight:600">Começar</button></div>'
      f'<div style="flex:0 0 190px;display:flex;flex-direction:column;justify-content:center;gap:8px;color:{p["tinta"]};font-size:13px;line-height:18px">'
        f'<div style="color:{p["tinta2"]};font-weight:600">Contraste medido</div>'
        f'<div>Tinta no papel <strong>{c1}:1</strong></div><div>Tinta suave no papel <strong>{c2}:1</strong></div><div>Texto do botão <strong>{c3}:1</strong></div></div></div>')
    return (f'<div style="background:#ffffff;border-radius:16px;padding:20px;display:flex;flex-direction:column;gap:14px">'
      f'<div style="border-radius:12px;overflow:hidden;line-height:0">{scene(572,150,key,"c"+key[:3],seed=10+i,horizon=.58,n=380,sunx=.3+.08*i)}</div>'
      f'<div><div style="{HEAD};font-weight:700;font-size:20px;line-height:26px">{p["nome"]}</div><div style="font-size:14px;line-height:20px;color:#3b3b38">{DESC[key]}</div></div>'
      f'<div style="display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:6px">{sw}</div>{snip}</div>')

for k in ORDER:
    bad,_=check(None,k); assert not bad,(k,bad)

def regra(t,txt):
    return (f'<div style="background:#ffffff;border-radius:14px;padding:18px"><div style="{HEAD};font-weight:700;font-size:17px;line-height:23px">{t}</div>'
            f'<div style="font-size:14px;line-height:21px;color:#3b3b38;margin-top:6px">{txt}</div></div>')
regras=(f'<div style="display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:20px">'
  + regra('Papel para o texto','Texto sempre em superfície sólida. Pigmento não carrega texto pequeno.')
  + regra('Status em palavra e forma','A fazer, Aguardando nota, Corrigido, Atrasado: sempre com palavra e símbolo, nunca só cor.')
  + regra('Três pigmentos por tela','Um dominante, um de apoio, um toque. Mais que isso vira confete.')
  + regra('Escuro é outra luz','O modo noite não é a inversão do claro: tem papel escuro próprio e acentos mais claros.')
  + regra('Cor vem da luz real','Tirar pigmentos de fotos de água ao amanhecer, névoa ou jardim, e medir o contraste antes de usar.')
  + '</div>')

W=1360
body=(f'<div style="{FRAME.format(w=W)}">'
  + head('Moodboard · Cor','Seis luzes para escolher','Seis paletas feitas de luz: um fundo para a pintura, um papel para o texto e três pigmentos. Todas passam de 4,5:1 nos pares de texto; os números abaixo foram medidos, não estimados.')
  + '<div style="display:flex;flex-direction:column;gap:16px">' + h2('Paletas','As quatro primeiras formam a série do dia (manhã, tarde, fim de tarde, noite). As duas últimas são alternativas.')
  + '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px">' + ''.join(card(i,k) for i,k in enumerate(ORDER)) + '</div></div>'
  + '<div style="display:flex;flex-direction:column;gap:16px">' + h2('Regras de cor') + regras + '</div>'
  + '</div>')
H=2380
FONTS=F_BASE+["Hanken+Grotesk:wght@400;500;600;700"]
open('/home/claude/moodboard/project/Cores.dc.html','w').write(page('Moodboard: cores',W,H,body,FONTS))
print('ok',len(body))
