from lib import *
import chars as C
W=1360; P=PAL
A={'estudo':'/_blob/07cbd3011263cbb11e6df9187fce6fea','foco':'/_blob/de341fa49a39e68d1c1240e5c607c08b',
   'estat':'/_blob/bde1e6f39c93104c9ebfcbc7dcb29ce8','prog':'/_blob/88af770642f4099ebc9fd4cb5771e262','fis':'/_blob/46fcbf6c11302a08abe748d6f9ee41b8'}
HF="font-family:Fraunces,Georgia,serif"; BF="font-family:'Hanken Grotesk',system-ui,sans-serif"
def sec(inner): return f'<div style="display:flex;flex-direction:column;gap:16px">{inner}</div>'
def lk(u,t): return f'<a href="{u}" style="font-size:14px;line-height:21px">{t}</a>'
def grid(cols,items,gap=20): return f'<div style="display:grid;grid-template-columns:repeat({cols},minmax(0,1fr));gap:{gap}px">{"".join(items)}</div>'
def card(t,body,links=''):
    lks=f'<div style="display:flex;flex-direction:column;gap:4px;margin-top:2px">{links}</div>' if links else ''
    return (f'<div style="background:#ffffff;border-radius:14px;padding:18px;display:flex;flex-direction:column;gap:8px">'
            f'<div style="{HEAD};font-weight:700;font-size:17px;line-height:23px">{t}</div>'
            f'<div style="font-size:14px;line-height:21px;color:#2c2c29">{body}</div>{lks}</div>')

# ======== QUADRO 1: CANDIDATOS ========
pesq=[
 card('Mascote bom trabalha, não só enfeita','Guias de design pedem um personagem memorável, original, consistente e flexível para várias tarefas. Um texto sobre eficácia de mascotes aponta como falha mais comum o personagem que só é fofo.',
      lk('https://uxplanet.org/the-power-of-mascots-in-branding-and-ui-design-5973d12be955','UX Planet: mascotes em marca e interface')+lk('https://dmccreary.github.io/book-mascots/mascot-effectivness/','Pesquisa sobre eficácia de mascotes')),
 card('Personagem que ensina: evidência mista','O "efeito persona" (1997) mostra que a presença de um personagem melhora a percepção do aluno. Estudos posteriores são mistos: alguns não acham ganho de aprendizado, e o personagem pode dividir a atenção. Por isso, no modo foco, ele recua.',
      lk('https://chi1997.acm.org/proceedings/paper/jl.html','Lester et al.: o efeito persona')+lk('https://en.wikipedia.org/wiki/Pedagogical_agent','Agente pedagógico (Wikipedia)')),
 card('O tom importa: o caso Duo','O Duo ganhou personalidade e virou meme pelas notificações vistas como passivo-agressivas. Um estudo de Oxford lista quatro táticas que irritam: culpar, pressionar, "maternar" e ser passivo-agressivo. Nossa regra: humor sim, culpa não.',
      lk('https://design.duolingo.com/writing/duo','Duolingo: guia de voz do Duo')+lk('https://arxiv.org/html/2302.04720v3','arXiv: notificações que agem como pessoas')),
 card('Companheiros que crescem com você','O Finch é um bichinho que evolui com as metas diárias. O Forest faz crescer uma árvore durante o foco, e ela morre se você sair. Mostra que o personagem pode refletir progresso, mas punir pesa, e há quem ache esses bichinhos infantis.',
      lk('https://tms-outsource.com/blog/posts/apps-like-finch/','Apps como o Finch')+lk('https://habi.app/insights/finch-alternatives/','Alternativas ao Finch (blog de concorrente)')),
 card('O lado brasileiro','A capivara é querida no país (o nome vem do tupi, "comedora de capim"), aparece em campi como UFMS e UFRRJ, e alunos da UFRRJ citaram a palavra ao falar da universidade. Outro exemplo de mascote de campus: o cão Silveira, da UFSM.',
      lk('https://canaltech.com.br/meio-ambiente/por-que-a-capivara-virou-um-bicho-tao-querido-e-popular-no-mundo-todo/','Canaltech: por que a capivara é popular')+lk('https://revistas.fucamp.edu.br/index.php/cadernos/article/view/4004/2525','Estudo com alunos da UFRRJ')+lk('https://www.folhape.com.br/colunistas/folha-pet/conheca-silveira-cachorro-reitor-da-ufsm-que-viralizou-nas-redes/50814/','Folha PE: o cão Silveira')),
 card('O que isso pede do nosso mascote','1) Silhueta simples, que sobrevive à pintura. 2) Combina com água e jardim. 3) Fica calmo no foco. 4) Humor sem culpa. 5) Brasileiro. 6) Diferente dos mascotes conhecidos, como a coruja do Duo ou o passarinho do Finch.')]

def tile(prims,bg,label):
    return (f'<div style="height:190px;border-radius:12px;background:{bg};display:flex;align-items:center;justify-content:center;overflow:hidden">'
            f'<div style="width:210px;height:190px">{C.svg(prims,220,200,label=label)}</div></div>')
def cand(nome,frase,prims,bg,por,monet,risco):
    def row(l,x): return f'<div style="font-size:14px;line-height:21px;color:#2c2c29"><span style="font-weight:700">{l}</span> {x}</div>'
    return (f'<div style="background:#ffffff;border-radius:14px;padding:18px;display:flex;flex-direction:column;gap:8px">{tile(prims,bg,"Esboço do candidato "+nome)}'
            f'<div><div style="{HF};font-weight:600;font-size:26px;line-height:30px">{nome}</div><div style="font-size:14px;line-height:21px;color:#5a5a55">{frase}</div></div>'
            + row('Por que faz sentido:',por)+row('No mundo Monet:',monet)+row('Risco:',risco)+'</div>')
cands=[
 cand('Capivara','O tutor sereno do lago',C.capivara('fwd'),'#e8dfd0','Já é símbolo de calma e de campus no Brasil. O corpo é simples de desenhar e de pintar, e ela vive na beira d\'água, como o mundo Monet.','Fica no lago com vitórias-régias. O pelo vira pinceladas e o lápis amarelo atrás da orelha segue como marca.','Muito popular em memes. Para ser nossa, precisa de marca própria: o lápis e a postura.'),
 cand('Garça','A paciência em pé na água',C.garca(),'#dde5f3','Fica imóvel na água, que é a própria imagem de foco. É elegante e combina com junco e reflexo.','Uma silhueta vertical sobre o lago, que vira um traço longo e claro.','O corpo fino cabe mal em ícone pequeno e faz poucas expressões. É menos "abraçável".'),
 cand('Bem-te-vi','O avisador do jardim',C.bemtevi(),'#e1eeda','Ave brasileira conhecida, com o peito amarelo da nossa paleta. O nome já é uma fala: "bem te vi". Dá humor.','O amarelo vira uma mancha de luz entre as folhas.','O nome soa como vigilância e a ave fica perto da coruja e do passarinho de outros apps. Cobra mais do que acalma.'),
 cand('Jabuti','Devagar e sempre, com o caderno nas costas',C.jabuti(),'#ece5d9','O casco redondo é uma forma fácil e pode virar caderno. Passa a ideia de constância.','O casco vira um mosaico de pinceladas, pousado na margem.','A lentidão pode ler como atraso. O nome lembra o prêmio Jabuti, dos livros, o que pode ajudar ou confundir.'),
 cand('Sapo','Pula de matéria em matéria',C.sapo(),'#f6dfd1','Mora na vitória-régia, o motivo mais ligado a Monet. O humor vem fácil.','Verde sobre verde, bem integrado à água.','Lembra personagens famosos e é inquieto, o que atrapalha o modo foco.')]
reco=(f'<div style="background:#2b2550;color:#ffffff;border-radius:14px;padding:22px;display:flex;flex-direction:column;gap:10px;{BF}">'
  f'<div style="{HEAD};font-weight:700;font-size:13px;line-height:18px;letter-spacing:0.08em;text-transform:uppercase;color:#d9d3f5">Minha recomendação</div>'
  f'<div style="{HF};font-weight:600;font-size:28px;line-height:32px">Capivara como mascote principal</div>'
  f'<div style="font-size:15px;line-height:23px;color:#f1eefc">É a que mais pontua nos seis critérios (cinco Fortes e um Médio), e a imagem dela à beira do lago funciona nos dois mundos. Garça, sapo e bem-te-vi podem virar o elenco do lago: a garça no foco, o sapo nas revisões, o bem-te-vi nos avisos. É assim que outros apps montam elencos, com personagens que repetem as mesmas formas. A escolha é sua.</div>'
  f'<a href="https://blog.duolingo.com/building-character/" style="font-size:14px;line-height:21px;color:#d9d3f5">Duolingo: como montaram o elenco</a></div>')

def cell(txt):
    sty={'Forte':('#dcefe0','#17382c'),'Médio':('#f6ecc9','#4a3a0a'),'Fraco':('#f6d9d2','#5a1f14')}[txt]
    return f'<td style="padding:8px 10px;border-bottom:1px solid #e3e0d8;text-align:center"><div style="display:inline-block;min-width:64px;background:{sty[0]};color:{sty[1]};border-radius:999px;padding:4px 10px;font-size:14px;line-height:20px;font-weight:600">{txt}</div></td>'
rows=[('Silhueta simples e pintável',['Forte','Médio','Forte','Forte','Forte']),
      ('Combina com água e jardim',['Forte','Forte','Médio','Médio','Forte']),
      ('Calmo no modo foco',['Forte','Forte','Fraco','Forte','Médio']),
      ('Humor sem culpa',['Forte','Médio','Forte','Médio','Forte']),
      ('Identidade brasileira',['Forte','Médio','Forte','Forte','Médio']),
      ('Diferente dos mascotes conhecidos',['Médio','Forte','Médio','Médio','Médio'])]
names=['Capivara','Garça','Bem-te-vi','Jabuti','Sapo']
th0='padding:10px 12px;text-align:left;font-size:14px;line-height:20px;font-weight:700;border-bottom:2px solid #1b1b1b;background:#ffffff'
thead=('<thead><tr><th scope="col" style="width:25%;'+th0+'">Critério</th>'
       +''.join(f'<th scope="col" style="width:15%;{th0};text-align:center">{n}</th>' for n in names)+'</tr></thead>')
tb=''.join(f'<tr><th scope="row" style="padding:8px 12px;text-align:left;font-size:14px;line-height:20px;font-weight:600;border-bottom:1px solid #e3e0d8;background:#ffffff">{r}</th>'+''.join(cell(v) for v in vs)+'</tr>' for r,vs in rows)
table=f'<table class="tbl" style="width:100%;background:#ffffff">{thead}<tbody>{tb}</tbody></table>'
tbl_note='<div style="font-size:13px;line-height:19px;color:#5a5a55">Avaliação minha, a partir da pesquisa e do desenho dos esboços. Não é resultado de teste com estudantes.</div>'
CSS='.tbl{border-collapse:separate;border-spacing:0;overflow:clip;border-radius:12px}\n.tbl tbody tr:last-child td,.tbl tbody tr:last-child th{border-bottom:0}'

body1=(f'<div style="{FRAME.format(w=W)}">'
  + head('Moodboard · Mascote','Quem vai ser o tutor?','Candidatos originais para o personagem que acompanha o estudante. No app ele tem estilo limpo; no estudo ele vira pintura estilo Monet. Os esboços servem para escolher o bicho, não são o desenho final.')
  + sec(h2('O que a pesquisa diz','Resumos em palavras minhas, com a fonte de cada um.')+grid(3,pesq))
  + sec(h2('Cinco candidatos','Todos originais, desenhados com as mesmas formas simples que depois entram na pintura.')+grid(3,cands+[reco]))
  + sec(h2('Como cada um se sai nos seis critérios')+table+tbl_note)
  + '</div>')
H1=2700
FONTS=F_BASE+["Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,400..700","Hanken+Grotesk:wght@400;500;600;700"]
open('/home/claude/moodboard/project/Mascote.dc.html','w').write(page('Mascote: candidatos',W,H1,body1,FONTS,extra_css=CSS))

# ======== QUADRO 2: DOIS MUNDOS ========
pc=P['papel']
clean_prims=C.capivara('down')
shifted=[]
import scene_char as SC
cl=SC.shift(clean_prims,30,10)+SC.shift(C.book(150,160,1.0),30,10)
ground=[C.e(150,196,120,9,'#c9d3bd'),C.e(150,194,112,6,'#d7dfcb')]
clean_svg=C.svg(ground+cl,300,230,bg='#fbfaf6',label='Capivara no estilo limpo do app, lendo um livro')
def img(k,w,h,alt,extra=''): return f'<img src="{A[k]}" alt="{alt}" style="display:block;width:{w}px;height:{h}px;object-fit:cover;{extra}">'
mundos=(f'<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px">'
  f'<div><div style="border-radius:16px;overflow:hidden;width:612px;height:408px;background:#fbfaf6;display:flex;align-items:center;justify-content:center"><div style="width:612px;height:408px">{clean_svg}</div></div>'
  f'<div style="margin-top:10px"><div style="{HEAD};font-weight:700;font-size:16px;line-height:22px">Mundo do app: limpo</div><div style="font-size:14px;line-height:21px;color:#3b3b38;margin-top:2px">Formas chapadas, cor fixa e fundo de papel. É como ele aparece nas listas, nos avisos e nos botões.</div></div></div>'
  f'<div><div style="border-radius:16px;overflow:hidden;width:612px;height:408px;line-height:0">{img("estudo",612,408,"A mesma capivara pintada em pinceladas, lendo à beira de um lago ao entardecer")}</div>'
  f'<div style="margin-top:10px"><div style="{HEAD};font-weight:700;font-size:16px;line-height:22px">Mundo de estudo: Monet</div><div style="font-size:14px;line-height:21px;color:#3b3b38;margin-top:2px">Mesmo desenho, agora em pinceladas. Ele pega a luz da hora, tem reflexo na água e continua reconhecível.</div></div></div></div>')
def regra(t,s): return card(t,s)
regras=grid(4,[regra('O que não muda','A silhueta, o focinho largo, a cor do pelo e o lápis amarelo atrás da orelha. São os sinais que fazem reconhecer o personagem nos dois mundos.'),
  regra('O que muda','A superfície vira pincelada, a cor acompanha a luz da hora, e a água devolve um reflexo.'),
  regra('Olhos sempre nítidos','O olho e o brilho ficam como pequenos toques firmes. É por eles que se lê o humor e o estado do personagem.'),
  regra('Texto em papel','Nome da disciplina, avisos e botões ficam em superfícies sólidas por cima da pintura, com contraste de 4,5:1 ou mais.')])

foco_txt=(f'<div style="display:flex;flex-direction:column;gap:16px;flex:1">'
  + card('Pequeno e parado','No foco ele diminui, senta de lado e lê. Quase não se mexe: uma respiração lenta e só.')
  + card('Sem fala, sem cobrança','Não notifica nem comenta. A pesquisa sobre agentes de ensino mostra risco de dividir a atenção, então ele só acompanha.')
  + card('Uma luz quente','O livro é a única luz quente na cena. A tela inteira passa para a paleta noturna, e o resto do app fica calmo.')
  + card('Sair do foco','Ao sair, a cena clareia e ele volta ao mundo limpo, com um gesto curto. O tempo de foco fica registrado como progresso, sem punição.')
  + '</div>')
foco=(f'<div style="display:flex;gap:28px;align-items:flex-start">'
  f'<div style="width:800px;flex:none"><div style="border-radius:16px;overflow:hidden;width:800px;height:533px;line-height:0">{img("foco",800,533,"Capivara pintada à noite, lendo à luz do livro, com a lua refletida no lago")}</div>'
  f'<div style="font-size:13px;line-height:19px;color:#5a5a55;margin-top:8px">Esboço de cena, gerado por código. Não é o desenho final do personagem.</div></div>{foco_txt}</div>')

def capa(k,nome,sub,alt,pal='entardecer'):
    p=P[pal]
    return (f'<div><div style="position:relative;border-radius:14px;overflow:hidden;width:402px;height:301px;line-height:0">{img(k,402,301,alt)}'
            f'<div style="position:absolute;left:14px;bottom:14px;background:{p["papel"]};color:{p["tinta"]};border-radius:10px;padding:8px 14px;line-height:1.2;{BF}">'
            f'<div style="{HF};font-weight:600;font-size:22px;line-height:26px">{nome}</div><div style="font-size:14px;line-height:20px;color:{p["tinta2"]}">{sub}</div></div></div></div>')
capas=grid(3,[capa('estat','Estatística','Margem de erro','Capivara sobre uma régua à beira do lago, medindo a margem','papel'),
              capa('prog','Programação','Caçando bug','Capivara olhando uma joaninha com uma lupa, sobre uma vitória-régia','jardim'),
              capa('fis','Física','Queda livre','Capivara olhando uma laranja que cai do céu','nevoa')])
capas_txt=('<div style="font-size:14px;line-height:21px;color:#3b3b38;max-width:900px">A graça vem da cena, não de cobrança. Cada capa brinca com a palavra da disciplina (margem, bug, queda) e deixa o nome em papel sólido. As piadas são exemplos para testar o tom.</div>')

como=grid(2,[card('Como isso é feito','O personagem é montado com formas simples. As mesmas formas viram a versão limpa (SVG, para o app) e entram na cena de referência, que o pintor de pinceladas curvas transforma em quadro. Trocar a paleta troca a hora do dia.'),
             card('Em aberto','Qual bicho (ou elenco). O nome. O desenho final, que um ilustrador deve refinar. Se o personagem fala, e com que voz. Se ele vive só no foco e nas capas ou também nos avisos.')])

body2=(f'<div style="{FRAME.format(w=W)}">'
  + head('Moodboard · Mascote','Um personagem, dois mundos','O mesmo personagem vive no app limpo e, ao entrar no estudo, vira pintura. No modo foco, a paisagem e ele ficam calmos juntos. As capas de disciplina ganham contexto e humor. Aqui a capivara faz o papel do mascote, só como teste.')
  + sec(h2('A ideia','Mesmo personagem, dois jeitos de existir.')+mundos+regras)
  + sec(h2('Modo foco','A pintura vira noite e o personagem entra no foco junto com o estudante.')+foco)
  + sec(h2('Capas com contexto e humor','Três exemplos de capa de disciplina, com o personagem dentro da cena.')+capas+capas_txt)
  + sec(h2('Para fechar')+como)
  + '</div>')
H2=2600
open('/home/claude/moodboard/project/MascoteMundos.dc.html','w').write(page('Mascote: dois mundos',W,H2,body2,FONTS))
print('H1',H1,'H2',H2)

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
for f in ['Mascote','MascoteMundos']:
    t=open(f'/home/claude/moodboard/project/{f}.dc.html').read(); c=Ck(); c.feed(t); print(f,'erros',c.err[:3],'abertas',c.st,'{{',t.count('{{'),len(t))
