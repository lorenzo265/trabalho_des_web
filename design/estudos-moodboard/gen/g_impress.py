from lib import *

W=1360
P=PAL
def papel_card(inner, key, extra=''):
    p=P[key]
    return f'<div style="background:{p["papel"]};color:{p["tinta"]};border-radius:14px;{extra}">{inner}</div>'

# ---- hero
hero = (f'<div style="border-radius:18px;overflow:hidden;line-height:0">'
        + scene(1248,340,'entardecer','h1',seed=7,horizon=.56,n=1000,sunx=.66) + '</div>')

# ---- cinco princípios
def sketch_wrap(inner, bg='#ffffff'):
    return f'<div style="height:112px;border-radius:10px;overflow:hidden;background:{bg};display:flex;align-items:center;justify-content:center;gap:10px;position:relative">{inner}</div>'

pj=P['jardim']
sk1 = sketch_wrap(
    f'<div style="width:84px;height:84px;border-radius:8px;background:{pj["p1"]}"></div>'
    f'<div style="width:84px;height:84px;border-radius:8px;overflow:hidden;line-height:0">{field(84,84,[pj["p1"],pj["p2"],pj["p3"]],42,"k1",seed=11,lmin=8,lmax=22,wmin=4,wmax=8)}</div>',
    '#f0eee8')
pe=P['entardecer']
sk2 = sketch_wrap(
    f'<div style="width:78px;height:60px;border-radius:10px;background:#ffffff;box-shadow:0 14px 16px -4px rgba(30,30,30,.45)"></div>'
    f'<div style="width:78px;height:60px;border-radius:10px;background:#ffffff;box-shadow:0 14px 16px -4px rgba(176,64,45,.55)"></div>',
    pe['fundo'])
pn=P['nevoa']
sk3 = sketch_wrap(
    f'<div style="width:190px;display:flex;flex-direction:column;gap:14px">'
    f'<div style="height:14px;border-radius:7px;background:{mix(pn["papel"],pn["tinta"],.12)};position:relative;overflow:hidden"><div style="position:absolute;left:0;top:0;bottom:0;width:62%;background:linear-gradient(90deg,{pn["p1"]},{pn["p2"]});-webkit-mask-image:linear-gradient(90deg,#000 70%,transparent);mask-image:linear-gradient(90deg,#000 70%,transparent)"></div></div>'
    f'<div style="height:14px;border-radius:2px;background:{mix(pn["papel"],pn["tinta"],.12)};position:relative;overflow:hidden"><div style="position:absolute;left:0;top:0;bottom:0;width:62%;background:{pn["p1"]}"></div></div>'
    f'</div>', pn['papel'])
mini=''.join(f'<div style="width:40px;height:84px;border-radius:6px;overflow:hidden;line-height:0">{scene(40,84,k,"m"+k[:3],seed=5,horizon=.6,n=34)}</div>' for k in ['nevoa','jardim','entardecer','lago'])
sk4 = sketch_wrap(mini,'#f0eee8')
pp=P['papel']
sk5 = sketch_wrap(
    f'<div style="position:absolute;inset:0;line-height:0">{field(233,112,[pp["p1"],pp["p3"],pp["p2"]],90,"k5",seed=21,lmin=10,lmax=30,wmin=5,wmax=10)}</div>'
    f'<div style="position:relative;background:{pp["papel"]};color:{pp["tinta"]};border-radius:10px;padding:10px 16px;display:flex;flex-direction:column;gap:4px"><span style="font-size:22px;line-height:24px;font-weight:600">Aa</span><span style="font-size:12px;line-height:16px;color:{pp["tinta2"]}">texto em papel</span></div>',
    '#f0eee8')

def pcard(sk,t,txt):
    return (f'<div style="background:#ffffff;border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:12px">{sk}'
            f'<div><div style="{HEAD};font-weight:700;font-size:17px;line-height:23px">{t}</div>'
            f'<div style="font-size:14px;line-height:21px;color:#3b3b38;margin-top:4px">{txt}</div></div></div>')
principios = (f'<div style="display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:20px">'
  + pcard(sk1,'Cor quebrada','Em vez de um preenchimento chapado, pinceladas de cores vizinhas. O olho faz a mistura. Serve para fundos, capas e cabeçalhos.')
  + pcard(sk2,'Sombra com cor','Sombra tingida com a cor da luz, não cinza puro. Dá profundidade sem pesar. À esquerda, cinza; à direita, tingida.')
  + pcard(sk3,'Bordas macias','O progresso termina em névoa, não em quina. Em cima, borda macia; embaixo, corte seco.')
  + pcard(sk4,'A mesma cena, outra hora','A luz acompanha o relógio: manhã, tarde, fim de tarde e noite. A tela é a mesma, o clima muda.')
  + pcard(sk5,'Texto em superfície calma','A pintura fica atrás; o texto mora em papel sólido, com contraste de 4,5:1 ou mais.')
  + '</div>')

# ---- aplicações
HF="font-family:Fraunces,Georgia,serif"
BF="font-family:'Hanken Grotesk',system-ui,sans-serif"
p=P['entardecer']
app_a = (f'<div style="position:relative;height:250px;border-radius:16px;overflow:hidden;background:{p["fundo"]};{BF}">'
         f'<div style="position:absolute;left:0;top:0;line-height:0">{scene(400,150,"entardecer","aa",seed=13,horizon=.6,n=300,sunx=.72)}</div>'
         f'<div style="position:absolute;left:16px;right:16px;top:96px;background:{p["papel"]};color:{p["tinta"]};border-radius:14px;padding:16px;box-shadow:0 14px 22px -10px rgba(120,50,70,.45)">'
         f'<div style="{HF};font-weight:600;font-size:30px;line-height:34px">Boa tarde.</div>'
         f'<div style="font-size:14px;line-height:20px;color:{p["tinta2"]};margin-top:4px">3 prazos esta semana. 2 de 4 tarefas feitas hoje.</div></div></div>')

pj=P['jardim']
def tile(nome,stops,seed,uid):
    return (f'<a href="#" style="position:relative;display:block;height:96px;border-radius:12px;overflow:hidden;line-height:0;text-decoration:none">'
            f'{field(184,96,stops,70,uid,seed=seed,lmin=10,lmax=30,wmin=5,wmax=10)}'
            f'<span style="position:absolute;left:8px;bottom:8px;background:{pj["papel"]};color:{pj["tinta"]};{BF};font-size:14px;line-height:20px;font-weight:600;padding:6px 10px;border-radius:8px;min-height:20px">{nome}</span></a>')
pv=P['verao']; pn2=P['nevoa']; pe2=P['entardecer']
app_b = (f'<div style="height:250px;box-sizing:border-box;border-radius:16px;background:{pj["fundo"]};padding:12px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-content:center">'
  + tile('Redes',[pn2['p2'],pn2['p1'],pn2['p3']],31,'t1')
  + tile('Cálculo',[pe2['p3'],pe2['p1'],pe2['p2']],32,'t2')
  + tile('Banco de dados',[pj['p1'],pj['p3'],pj['p2']],33,'t3')
  + tile('Redação',[pv['p3'],pv['p2'],pv['p1']],34,'t4') + '</div>')

pn=P['nevoa']
dias=['S','T','Q','Q','S','S','D']
def dia(i,l):
    if i<4: cir=f'<span style="width:30px;height:30px;border-radius:15px;background:{pn["p1"]};display:flex;align-items:center;justify-content:center"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="{pn["tinta"]}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>'
    elif i==4: cir=f'<span style="width:26px;height:26px;border-radius:15px;border:2px solid {pn["tinta"]};display:block"></span>'
    else: cir=f'<span style="width:30px;height:30px;border-radius:15px;background:{mix(pn["papel"],pn["tinta"],.1)};display:block"></span>'
    return f'<div style="display:flex;flex-direction:column;align-items:center;gap:6px;font-size:13px;line-height:16px;color:{pn["tinta2"]}"><div style="height:32px;display:flex;align-items:center">{cir}</div>{l}</div>'
app_c = (f'<div style="height:250px;box-sizing:border-box;border-radius:16px;background:{pn["fundo"]};padding:16px;display:flex;flex-direction:column;justify-content:center;{BF}">'
  f'<div style="background:{pn["papel"]};color:{pn["tinta"]};border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:14px">'
  f'<div style="display:flex;justify-content:space-between;align-items:baseline"><span style="{HF};font-weight:600;font-size:20px;line-height:26px">Semana de estudo</span><span style="font-size:14px;line-height:20px;color:{pn["tinta2"]}">4 de 7 dias</span></div>'
  f'<div style="position:relative;height:26px;border-radius:13px;background:{mix(pn["papel"],pn["tinta"],.1)};overflow:hidden"><div style="position:absolute;left:0;top:0;bottom:0;width:62%;line-height:0;-webkit-mask-image:linear-gradient(90deg,#000 78%,transparent);mask-image:linear-gradient(90deg,#000 78%,transparent)">{field(300,26,[pn["p1"],pn["p2"],pn["p1"]],34,"pw",seed=41,lmin=10,lmax=26,wmin=5,wmax=9)}</div></div>'
  f'<div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px">' + ''.join(dia(i,l) for i,l in enumerate(dias)) + '</div></div></div>')

def cap(t,s): return f'<div style="font-size:14px;line-height:21px;color:#3b3b38;margin-top:10px"><strong style="{HEAD};font-size:16px">{t}</strong><br>{s}</div>'
aplic = (f'<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px">'
  f'<div>{app_a}{cap("Cabeçalho pintado","A cena fica no topo; a saudação vive num cartão de papel.")}</div>'
  f'<div>{app_b}{cap("Capas das disciplinas","Cada disciplina ganha seu campo de cor. O nome fica numa etiqueta de papel.")}</div>'
  f'<div>{app_c}{cap("Progresso como aquarela","Preenchimento em pinceladas, com fim macio. O número e os dias confirmam o estado.")}</div>'
  f'</div>')

def lista(titulo, itens, bg):
    li=''.join(f'<li style="margin:0 0 6px 0">{i}</li>' for i in itens)
    return (f'<div style="background:{bg};border-radius:14px;padding:20px"><div style="{HEAD};font-weight:700;font-size:17px;line-height:23px;margin-bottom:10px">{titulo}</div>'
            f'<ul style="margin:0;padding-left:20px;font-size:14px;line-height:21px;color:#2c2c29">{li}</ul></div>')
dois = (f'<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px">'
  + lista('Pode ter pintura',['Cabeçalho da tela Hoje','Capas de disciplina','Estados vazios e boas-vindas','Diagnóstico e momentos calmos','Progresso da semana'],'#ffffff')
  + lista('Mantém limpo',['Notas, tabelas e gráficos de desempenho','Formulários e campos de texto','A lista de prazos e seus status','Botões e mensagens de erro','Qualquer texto pequeno'],'#ffffff') + '</div>')

# ---- riscos
def risco(t,txt):
    return (f'<div style="background:#ffffff;border-radius:14px;padding:18px"><div style="{HEAD};font-weight:700;font-size:17px;line-height:23px">{t}</div>'
            f'<div style="font-size:14px;line-height:21px;color:#3b3b38;margin-top:6px">{txt}</div></div>')
riscos = (f'<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:20px">'
  + risco('Legibilidade','Pintura atrás do texto muda o contraste de forma imprevisível. Regra do moodboard: texto só em papel sólido. O guia de estilo impressionista que li não trata de contraste nem de movimento reduzido, então essa conta é nossa.')
  + risco('Desempenho','Camadas borradas e animadas pesam em celular simples. Pré-renderizar o campo como imagem leve ou usar gradientes CSS, e pausar o que está fora da tela.')
  + risco('Pastiche','O perigo é parecer cartão de museu. Pegar o princípio (luz, cor quebrada, hora do dia), sem molduras nem cópia de quadros conhecidos.')
  + risco('Humor perto do prazo','Luz quente de fim de tarde não pode soar como alarme. A urgência vem de palavra e número, nunca só de cor.')
  + '</div>')

def lk(u,t): return f'<a href="{u}" style="font-size:14px;line-height:21px">{t}</a>'
fontes = (f'<div style="background:#ffffff;border-radius:14px;padding:20px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px">'
  f'<div><div style="{HEAD};font-weight:700;font-size:17px;line-height:23px">De onde vem a ideia da hora do dia</div>'
  f'<p style="margin:6px 0 10px;font-size:14px;line-height:21px;color:#3b3b38">Monet voltou ao mesmo motivo em horas e estações diferentes para estudar como a luz muda o que vemos. A tela Hoje pode fazer o mesmo com os dados do aluno.</p>'
  f'<div style="display:flex;flex-direction:column;gap:6px">{lk("https://www.nga.gov/node/856116","National Gallery of Art: as séries de Monet")}{lk("https://artsandculture.google.com/story/8QVBOPK2l5sdrg","Google Arts &amp; Culture: luz e atmosfera nas séries")}</div></div>'
  f'<div><div style="{HEAD};font-weight:700;font-size:17px;line-height:23px">Impressionismo como guia de interface</div>'
  f'<p style="margin:6px 0 10px;font-size:14px;line-height:21px;color:#3b3b38">Guias de estilo feitos por terceiros (não oficiais) propõem luz em primeiro lugar, cor quebrada, fundos em névoa e transições lentas. Servem de ponto de partida, não de regra.</p>'
  f'<div style="display:flex;flex-direction:column;gap:6px">{lk("https://ggprompts.github.io/htmlstyleguides/styles/impressionism.html","Guia de estilo: Impressionismo")}{lk("https://ggprompts.github.io/htmlstyleguides/styles/pointillism.html","Guia de estilo: Pontilhismo")}{lk("https://creativemarket.com/blog/design-trend-report-impressionism","Creative Market: relatório de tendência")}</div></div></div>')

body = (f'<div style="{FRAME.format(w=W)}">'
  + head('Moodboard · Estilo','Luz primeiro, linha depois','Uma ideia para o EduMind: a interface como uma cena iluminada. Cor em pinceladas, sombra com cor, bordas macias e a mesma tela sob a luz de horas diferentes.')
  + '<div style="display:flex;flex-direction:column;gap:12px">' + hero
  + '<div style="font-size:13px;line-height:19px;color:#5a5a55">Estudo original feito em código: pinceladas curtas sobre degradê. Não imita nenhuma obra.</div></div>'
  + '<div style="display:flex;flex-direction:column;gap:16px">' + h2('Cinco princípios, traduzidos para interface','Impressionismo aqui é um jeito de tratar luz e cor, não um quadro para copiar.') + principios + '</div>'
  + '<div style="display:flex;flex-direction:column;gap:16px">' + h2('Onde entra no EduMind','Dados de exemplo. Cada peça usa uma luz diferente, só para mostrar a amplitude.') + aplic + dois + '</div>'
  + '<div style="display:flex;flex-direction:column;gap:16px">' + h2('Cuidados') + riscos + fontes + '</div>'
  + '</div>')

H=2340
FONTS=F_BASE+["Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,400..700","Hanken+Grotesk:wght@400;500;600;700"]
open('/home/claude/moodboard/project/Impressionismo.dc.html','w').write(page('Impressionismo: estilo',W,H,body,FONTS))
print('ok',H,len(body))
