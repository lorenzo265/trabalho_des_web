from lib import *
P=PAL['papel']
FF={ # nome: (css family, extra style)
 'Fraunces':"font-family:Fraunces,Georgia,serif;font-variation-settings:'SOFT' 100,'WONK' 1,'opsz' 144",
 'Instrument Serif':"font-family:'Instrument Serif',Georgia,serif",
 'Cormorant Garamond':"font-family:'Cormorant Garamond',Georgia,serif",
 'Bricolage Grotesque':"font-family:'Bricolage Grotesque',system-ui,sans-serif",
 'Funnel Display':"font-family:'Funnel Display',system-ui,sans-serif",
 'Syne':"font-family:Syne,system-ui,sans-serif",
 'Unbounded':"font-family:Unbounded,system-ui,sans-serif",
 'Caveat':"font-family:Caveat,cursive",
 'Geist Mono':"font-family:'Geist Mono',ui-monospace,monospace",
 'Hanken Grotesk':"font-family:'Hanken Grotesk',system-ui,sans-serif",
 'Onest':"font-family:Onest,system-ui,sans-serif",
 'Figtree':"font-family:Figtree,system-ui,sans-serif",
 'Newsreader':"font-family:Newsreader,Georgia,serif",
 'Funnel Sans':"font-family:'Funnel Sans',system-ui,sans-serif",
 'Geist':"font-family:Geist,system-ui,sans-serif",
}
# (nome, papel, tamanho A, peso A, estilo extra A, nota)
SPEC=[
 ('Fraunces','Serifa variável · SOFT e WONK',40,500,'', 'Dois eixos raros: SOFT arredonda as pontas, WONK solta letras irregulares. Aqui os dois no máximo. Para títulos; pouca dose.'),
 ('Instrument Serif','Serifa editorial · normal e itálico',46,400,'', 'Só regular e itálico. Elegante em títulos, sem peso para texto longo.'),
 ('Cormorant Garamond','Serifa delicada · variável',46,300,'font-style:italic;', 'Muito fina: só em títulos acima de 28px. Em corpo pequeno perde contraste.'),
 ('Bricolage Grotesque','Grotesca variável · largura e tamanho óptico',38,800,"font-variation-settings:'wdth' 75;", 'Aqui na largura mais estreita (wdth 75). Com personalidade, boa para números grandes.'),
 ('Funnel Display','Grotesca de título · variável',40,700,'', 'Apertada e limpa. Combina com a família irmã Funnel Sans para texto.'),
 ('Syne','Grotesca larga e ousada',28,800,'', 'Extralarga no peso máximo. Forte, mas gasta espaço: só para títulos curtos.'),
 ('Unbounded','Geométrica larga e arredondada',24,600,'', 'Lúdica e larga. Rótulos longos em português estouram a linha.'),
 ('Caveat','Escrita à mão',44,600,'', 'Para anotações e recados do tutor, nunca para informação importante.'),
 ('Geist Mono','Monoespaçada · números e dados',30,500,'', 'Alinha colunas de notas e datas. Boa para o clima de painel.'),
 ('Hanken Grotesk','Texto · humanista limpa',36,600,'', 'Neutra e calorosa. Funciona do rótulo ao parágrafo.'),
 ('Onest','Texto · geométrica suave',36,600,'', 'Formas redondas e abertas, leitura fácil em tela pequena.'),
 ('Figtree','Texto · amigável',36,700,'', 'Simpática, com números claros. Um pouco mais jovem.'),
]
def spec(nome,papel,sz,wt,ex,nota):
    fam=FF[nome]
    extra_line=''
    if nome=='Instrument Serif':
        extra_line=f'<div style="{fam};font-style:italic;font-size:{sz}px;line-height:{sz+6}px;color:#1b1b1b">Hoje, três prazos</div>'
    if nome=='Bricolage Grotesque':
        extra_line=f'<div style="{fam};font-weight:800;font-size:{sz}px;line-height:{sz+6}px;color:#1b1b1b;font-variation-settings:\'wdth\' 100">Hoje, três prazos</div>'
    return (f'<div style="background:#ffffff;border-radius:14px;padding:20px;display:flex;flex-direction:column;gap:8px;min-width:0">'
      f'<div style="display:flex;justify-content:space-between;gap:10px;align-items:baseline"><span style="font-size:14px;line-height:20px;font-weight:600">{nome}</span><span style="font-size:12px;line-height:16px;color:#5a5a55;text-align:right">{papel}</span></div>'
      f'<div style="{fam};{ex}font-weight:{wt};font-size:{sz}px;line-height:{sz+6}px;color:#1b1b1b;overflow-wrap:anywhere">Hoje, três prazos</div>{extra_line}'
      f'<div style="{fam};font-weight:500;font-size:24px;line-height:30px;color:#1b1b1b">8,5 · 1 dia · 10/12</div>'
      f'<div style="{fam};font-weight:400;font-size:16px;line-height:24px;color:#2c2c29">Redação, ação, coração, órgãos, até amanhã.</div>'
      f'<div style="font-size:13px;line-height:19px;color:#3b3b38;margin-top:4px">{nota}</div></div>')

# pares
PAIRS=[
 ('Fraunces + Hanken Grotesk','Quente, com mãos humanas','Combina com a luz impressionista. Cuidado: WONK em excesso cansa; só em títulos.',
   "font-family:Fraunces,Georgia,serif;font-variation-settings:'SOFT' 100,'WONK' 1,'opsz' 144;font-weight:600",'font-family:\'Hanken Grotesk\',system-ui,sans-serif;font-weight:400','font-family:\'Hanken Grotesk\',system-ui,sans-serif;font-weight:600'),
 ('Instrument Serif + Geist','Revista calma','Elegante e silenciosa. Cuidado: serifa de contraste alto não aguenta tamanho pequeno.',
   "font-family:'Instrument Serif',Georgia,serif;font-style:italic;font-weight:400",'font-family:Geist,system-ui,sans-serif;font-weight:400','font-family:Geist,system-ui,sans-serif;font-weight:600'),
 ('Cormorant Garamond + Figtree','Poético e delicado','Bonita para boas-vindas e diagnóstico. Cuidado: título só acima de 28px.',
   "font-family:'Cormorant Garamond',Georgia,serif;font-style:italic;font-weight:500",'font-family:Figtree,system-ui,sans-serif;font-weight:400','font-family:Figtree,system-ui,sans-serif;font-weight:700'),
 ('Bricolage Grotesque + Newsreader','Jovem, com texto de livro','Energia no título, conforto na leitura. Cuidado: duas personalidades fortes disputam a hierarquia.',
   "font-family:'Bricolage Grotesque',system-ui,sans-serif;font-variation-settings:'wdth' 75;font-weight:800",'font-family:Newsreader,Georgia,serif;font-weight:400','font-family:\'Bricolage Grotesque\',system-ui,sans-serif;font-weight:700'),
 ('Funnel Display + Funnel Sans','Uma família só, limpa','Contemporânea e coesa. Cuidado: menos caráter, precisa de cor e ritmo para brilhar.',
   "font-family:'Funnel Display',system-ui,sans-serif;font-weight:700",'font-family:\'Funnel Sans\',system-ui,sans-serif;font-weight:400','font-family:\'Funnel Sans\',system-ui,sans-serif;font-weight:700'),
 ('Unbounded + Onest','Arrojado, quase jogo','Combina com o lado de recompensa. Cuidado: largo demais para rótulos longos em português.',
   "font-family:Unbounded,system-ui,sans-serif;font-weight:600",'font-family:Onest,system-ui,sans-serif;font-weight:400','font-family:Onest,system-ui,sans-serif;font-weight:600'),
]
def pair(nome,mood,risco,fh,fb,fbtn):
    titsz = 34 if 'Cormorant' in nome or 'Instrument' in nome else 28
    return (f'<div style="background:#ffffff;border-radius:16px;padding:20px;display:flex;flex-direction:column;gap:12px;min-width:0">'
      f'<div><div style="{HEAD};font-weight:700;font-size:18px;line-height:24px">{nome}</div><div style="font-size:14px;line-height:20px;color:#5a5a55">{mood}</div></div>'
      f'<div style="background:{P["papel"]};color:{P["tinta"]};border-radius:12px;padding:18px;display:flex;flex-direction:column;gap:8px;box-shadow:inset 0 0 0 1px {mix(P["papel"],P["tinta"],.14)}">'
        f'<div style="{fh};font-size:{titsz}px;line-height:{titsz+6}px;overflow-wrap:anywhere">Plano de hoje</div>'
        f'<div style="{fb};font-size:15px;line-height:22px;color:{P["tinta2"]}">Faltam Normalização e Revisão de Redes. Você já fez 2 de 4 tarefas.</div>'
        f'<div style="display:flex;align-items:center;gap:14px;margin-top:6px"><button style="min-height:44px;padding:0 18px;border:0;border-radius:12px;background:{P["acao"]};color:{P["acaoTxt"]};{fbtn};font-size:14px">Continuar</button>'
        f'<span style="{fb};font-size:14px;line-height:20px;color:{P["tinta2"]}">nota 8,5 · prazo 10/12</span></div></div>'
      f'<div style="font-size:13px;line-height:19px;color:#3b3b38">{risco}</div></div>')

def nota(t,txt):
    return (f'<div style="background:#ffffff;border-radius:14px;padding:18px"><div style="{HEAD};font-weight:700;font-size:17px;line-height:23px">{t}</div>'
            f'<div style="font-size:14px;line-height:21px;color:#3b3b38;margin-top:6px">{txt}</div></div>')
notas=(f'<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:20px">'
  + nota('Acentos do português','Toda amostra acima tem ã, õ, ç, é, ê, ô. Teste sempre com texto real: algumas fontes decorativas falham nos acentos.')
  + nota('Funciona offline','O EduMind é um PWA que funciona sem internet. Em produção, hospedar os arquivos woff2 no próprio app em vez de depender do Google Fonts.')
  + nota('Um arquivo, vários pesos','Fontes variáveis cobrem todos os pesos (e eixos extras) num arquivo só. Menos peso de download que várias fontes estáticas.')
  + nota('Corpo legível','Texto corrido a partir de 16px e entrelinha de 1,4 ou mais. Display fino e largo fica restrito a títulos.')
  + '</div>')

def lk(u,t): return f'<a href="{u}" style="font-size:14px;line-height:21px">{t}</a>'
fontes=(f'<div style="background:#ffffff;border-radius:14px;padding:20px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px">'
  f'<div><div style="{HEAD};font-weight:700;font-size:17px;line-height:23px">De onde vêm as escolhas</div>'
  f'<p style="margin:6px 0 10px;font-size:14px;line-height:21px;color:#3b3b38">Eixos e licenças conferidos nos metadados do repositório oficial do Google Fonts: todas as famílias acima são abertas (OFL). As listas de tendência abaixo são de terceiros.</p>'
  f'<div style="display:flex;flex-direction:column;gap:6px">{lk("https://github.com/google/fonts","Repositório google/fonts (metadados de eixos e licença)")}{lk("https://madegooddesigns.com/best-new-google-fonts-2026/","Best New Google Fonts of 2026 (lista de terceiros)")}{lk("https://www.whatfontis.com/blog/google-fonts-hits-1800-typefaces-what-this-milestone-means-for-designers-in-2026/","Google Fonts chega a 1.800 famílias (terceiros)")}</div></div>'
  f'<div><div style="{HEAD};font-weight:700;font-size:17px;line-height:23px">Para testar depois</div>'
  f'<p style="margin:6px 0 10px;font-size:14px;line-height:21px;color:#3b3b38">O Google abriu a Google Sans Flex, uma variável pensada para ser expressiva, com vários eixos e ampla cobertura de idiomas. Não está nesta prancha porque ainda não conferi o carregamento dela aqui.</p>'
  f'<div style="display:flex;flex-direction:column;gap:6px">{lk("https://design.google/library/google-sans-flex-font","Making Google Sans Flex (Google Design)")}</div></div></div>')

for k in ['nevoa']:
    pass
W=1360
body=(f'<div style="{FRAME.format(w=W)}">'
  + head('Moodboard · Tipografia','Fontes novas e diferentes','Doze amostras e seis pares para testar. Todas do Google Fonts, com a mesma frase, os mesmos números e os mesmos acentos, para comparar no olho.')
  + '<div style="display:flex;flex-direction:column;gap:16px">' + h2('Amostras','Cada cartão mostra um título, números de nota e data, e uma linha com acentos.')
  + '<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px">' + ''.join(spec(*s) for s in SPEC) + '</div></div>'
  + '<div style="display:flex;flex-direction:column;gap:16px">' + h2('Seis pares na mesma tela','O mesmo cartão Plano de hoje, com cada dupla. A paleta é a Papel e pigmento, só para isolar o efeito da fonte.')
  + '<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px">' + ''.join(pair(*p) for p in PAIRS) + '</div></div>'
  + '<div style="display:flex;flex-direction:column;gap:16px">' + h2('O que checar antes de escolher') + notas + fontes + '</div>'
  + '</div>')
H=3000
LINKS=F_BASE+[
 "Fraunces:ital,opsz,wght,SOFT,WONK@0,9..144,100..900,0..100,0..1;1,9..144,100..900,0..100,0..1",
 "Instrument+Serif:ital@0;1",
 "Cormorant+Garamond:ital,wght@0,300..700;1,300..700",
 "Bricolage+Grotesque:opsz,wdth,wght@12..96,75..100,200..800",
 "Funnel+Display:wght@300..800","Funnel+Sans:wght@300..800",
 "Syne:wght@400..800","Unbounded:wght@200..900","Caveat:wght@400..700",
 "Geist:wght@100..900","Geist+Mono:wght@100..900",
 "Hanken+Grotesk:wght@100..900","Onest:wght@100..900","Figtree:wght@300..900",
 "Newsreader:ital,opsz,wght@0,6..72,200..800;1,6..72,200..800"]
open('/home/claude/moodboard/project/Fontes.dc.html','w').write(page('Moodboard: fontes',W,H,body,LINKS))
print('ok',len(body))
