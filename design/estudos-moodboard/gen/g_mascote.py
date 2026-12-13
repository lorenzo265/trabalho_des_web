from lib import *
import chars as C
W=1360; P=PAL
A={'estudo':'/_blob/d206f423e304f3186523ad727b37624c','foco':'/_blob/8e7d3a8d5dea39b2fc0947ef2c8adbbc',
   'estat':'/_blob/0450be11339bc9fbba5c0288c30f3029','prog':'/_blob/a88a50cf94d51b27dffd11aef09f5a2e','fis':'/_blob/6f79100eb7b70d905d81e38e3285b64f'}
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
 card('Bichos brasileiros que já são mascotes','O tatu-bola Fuleco foi o mascote da Copa de 2014, ideia de uma ONG da Caatinga. O bicho continua ameaçado, e a ONG criticou a Fifa por fazer pouco por ele. O vira-lata caramelo virou símbolo não oficial do país, com memes, filme da Netflix e reconhecimento até do Banco Central. A capivara é querida em campi como o da UFRRJ.',
      lk('https://agenciabrasil.ebc.com.br/fr/node/1696970','Agência Brasil: o tatu-bola segue ameaçado')+lk('https://www.bloomberglinea.com.br/estilo-de-vida/da-publicidade-a-netflix-como-o-vira-lata-caramelo-se-tornou-estrela-comercial/','Bloomberg Línea: o caramelo como astro')+lk('https://canaltech.com.br/meio-ambiente/por-que-a-capivara-virou-um-bicho-tao-querido-e-popular-no-mundo-todo/','Canaltech: por que a capivara é popular')),
 card('O que isso pede do nosso mascote','Regra: ser animal nativo do Brasil. Depois: 1) silhueta simples, que sobrevive à pintura. 2) Combina com água e jardim. 3) Fica calmo no foco. 4) Humor sem culpa. 5) Reconhecível de longe. 6) Diferente dos mascotes conhecidos, como a coruja do Duo ou o passarinho do Finch.')]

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
 cand('Vira-lata caramelo','O amigo de qualquer turma',C.caramelo(),'#f3e3c8','Virou símbolo não oficial do país, entre memes, filme e campanhas de adoção. Não tem raça definida, então qualquer estudante se vê nele. O dourado combina com a nossa paleta quente.','No teste de pintura foi o que melhor pegou a luz do entardecer. O peito branco vira um ponto de luz.','Cachorro é o mascote mais comum que existe, e o caramelo já está saturado de memes. Sem marca própria, vira só mais um cachorrinho. No foco ele é inquieto, então precisa deitar.'),
 cand('Tamanduá-bandeira','O leitor solitário de focinho comprido',C.tamandua(),'#e4e2da','Vive sozinho e não é ágil nem agressivo. O rabo que parece uma bandeira dá nome e silhueta. Está entre os animais mais emblemáticos da fauna brasileira. Não vi nenhum nas pesquisas de apps de estudo.','O rabo longo vira um pincel de pinceladas. Mas o cinza fica frio contra o pôr do sol e pede uma paleta própria.','É ameaçado de extinção, o que pede cuidado com o tom. A forma tem mais partes e é mais difícil de simplificar. Vive em campo aberto, não na água, então o mundo Monet precisaria de um campo.'),
 cand('Tatu-bola','Quando precisa, se fecha e estuda',C.tatu_bola(),'#ece5d9','Só existe no Brasil e se enrola em bola para se proteger. Esse gesto é o modo foco: ele se enrola e a tela fica calma. É uma história de produto já pronta.','Enrolado, vira uma bola cinza que na pintura se confunde com a lua. Aberto, precisa de focinho, orelha e rabo bem marcados para não virar jabuti.','Já foi mascote da Copa de 2014 (o Fuleco), cujo nome foi muito criticado. Precisa de desenho e nome bem diferentes para não parecer cópia.'),
 cand('João-de-barro','O construtor que faz a própria casa',C.joao_de_barro(),'#f6dfd1','O casal constrói junto uma casa de barro em forma de forno, e a crença popular diz que ela traz prosperidade. A casa pode virar a pasta de cada disciplina. É comum em todo o Brasil e fácil de reconhecer no quintal.','A casa de barro é uma forma simples e quente. Mas laranja sobre laranja: no teste, o bicho sumiu no pôr do sol.','Ave pequena, com poucas expressões, e pássaro é o que o Duo e o Finch já são. Menos "abraçável".')]
reco=(f'<div style="background:#2b2550;color:#ffffff;border-radius:14px;padding:22px;display:flex;flex-direction:column;gap:10px;{BF}">'
  f'<div style="{HEAD};font-weight:700;font-size:13px;line-height:18px;letter-spacing:0.08em;text-transform:uppercase;color:#d9d3f5">Decisão</div>'
  f'<div style="{HF};font-weight:600;font-size:28px;line-height:32px">A capivara é o nosso mascote</div>'
  f'<div style="font-size:15px;line-height:23px;color:#f1eefc">Escolhida. Ela cumpre a regra de ser brasileira, pontua mais na tabela (cinco Fortes e um Médio) e se pinta bem. Os outros quatro ficam como elenco possível, a decidir depois: tatu-bola no modo foco, joão-de-barro nos trabalhos em grupo e caramelo nos avisos de conquista. Essa divisão é só sugestão.</div>'
  f'<a href="https://blog.duolingo.com/building-character/" style="font-size:14px;line-height:21px;color:#d9d3f5">Duolingo: como montaram o elenco</a></div>')

def cell(txt):
    sty={'Forte':('#dcefe0','#17382c'),'Médio':('#f6ecc9','#4a3a0a'),'Fraco':('#f6d9d2','#5a1f14')}[txt]
    return f'<td style="padding:8px 10px;border-bottom:1px solid #e3e0d8;text-align:center"><div style="display:inline-block;min-width:64px;background:{sty[0]};color:{sty[1]};border-radius:999px;padding:4px 10px;font-size:14px;line-height:20px;font-weight:600">{txt}</div></td>'
rows=[('Silhueta simples e pintável',['Forte','Forte','Médio','Médio','Forte']),
      ('Combina com água e jardim',['Forte','Médio','Fraco','Fraco','Forte']),
      ('Calmo no modo foco',['Forte','Médio','Forte','Forte','Médio']),
      ('Humor sem culpa',['Forte','Forte','Médio','Forte','Médio']),
      ('Reconhecível de longe',['Forte','Forte','Forte','Médio','Médio']),
      ('Diferente dos mascotes conhecidos',['Médio','Fraco','Forte','Médio','Médio'])]
names=['Capivara','Caramelo','Tamanduá','Tatu-bola','João-de-barro']
th0='padding:10px 12px;text-align:left;font-size:14px;line-height:20px;font-weight:700;border-bottom:2px solid #1b1b1b;background:#ffffff'
thead=('<thead><tr><th scope="col" style="width:25%;'+th0+'">Critério</th>'
       +''.join(f'<th scope="col" style="width:15%;{th0};text-align:center">{n}</th>' for n in names)+'</tr></thead>')
tb=''.join(f'<tr><th scope="row" style="padding:8px 12px;text-align:left;font-size:14px;line-height:20px;font-weight:600;border-bottom:1px solid #e3e0d8;background:#ffffff">{r}</th>'+''.join(cell(v) for v in vs)+'</tr>' for r,vs in rows)
table=f'<table class="tbl" style="width:100%;background:#ffffff">{thead}<tbody>{tb}</tbody></table>'
tbl_note='<div style="font-size:13px;line-height:19px;color:#5a5a55">Avaliação minha, a partir da pesquisa e do desenho dos esboços. Não é resultado de teste com estudantes. Todos são animais do Brasil, então "brasileiro" virou regra e saiu da tabela. A água pesa porque o mundo Monet é lago e jardim, mas Monet também pintou campos, então o mundo pode crescer.</div>'
CSS='.tbl{border-collapse:separate;border-spacing:0;overflow:clip;border-radius:12px}\n.tbl tbody tr:last-child td,.tbl tbody tr:last-child th{border-bottom:0}'

T={'capivara': '/_blob/e24e781f603d1a14908916b8ad327f18', 'caramelo': '/_blob/dee9945ff807af92e51d86073f919c00', 'tamandua': '/_blob/44acf4c3d38b7b2cb710daf5d90f08c8', 'tatu': '/_blob/dd88657d4c5f0e3f1828414ad7dccf3f', 'joao': '/_blob/0ba8a0bb048c22b0d0478d1c4b112015'}
def tcard(k,nome,txt,alt):
    return (f'<div style="background:#ffffff;border-radius:14px;padding:18px;display:flex;flex-direction:column;gap:8px">'
            f'<div style="border-radius:10px;overflow:hidden;line-height:0"><img src="{T[k]}" alt="{alt}" style="display:block;width:100%;aspect-ratio:3 / 2;object-fit:cover"></div>'
            f'<div style="{HF};font-weight:600;font-size:22px;line-height:28px">{nome}</div>'
            f'<div style="font-size:14px;line-height:21px;color:#2c2c29">{txt}</div></div>')
teste=grid(3,[
  tcard('capivara','Capivara','Com o rosto novo (focinho quadrado, nariz no alto, olho pequeno e alto), lê como capivara e não mais como ursinho. O lápis amarelo aparece bem contra o lago.','Capivara pintada em pinceladas, lendo um livro à beira do lago'),
  tcard('caramelo','Vira-lata caramelo','O que melhor pegou a luz. O peito branco vira um ponto de luz e o dourado conversa com o pôr do sol.','Vira-lata caramelo pintado em pinceladas, lendo um livro à beira do lago'),
  tcard('tamandua','Tamanduá-bandeira','A faixa preta e o focinho comprido dão leitura imediata. O cinza fica frio contra o céu quente.','Tamanduá-bandeira pintado em pinceladas, lendo um livro à beira do lago'),
  tcard('tatu','Tatu-bola','Lê como tatu pelas faixas do casco e pela orelha. É pequeno e baixo na cena.','Tatu-bola pintado em pinceladas, lendo um livro à beira do lago'),
  tcard('joao','João-de-barro','Laranja sobre laranja: o bicho se perde no pôr do sol. A casa de barro, ao lado, aparece bem.','João-de-barro pintado em pinceladas, ao lado de sua casa de barro, perto de um livro'),
  card('O que o teste mostra','São esboços feitos por código, não arte final. Servem para ver se a silhueta sobrevive à pincelada e se a cor se destaca. Caramelo e tamanduá se destacam mais. A capivara é a que mais combina com o conjunto. O joão-de-barro pede um fundo mais frio ao redor.')])
body1=(f'<div style="{FRAME.format(w=W)}">'
  + head('Moodboard · Mascote','Quem vai ser o tutor?','Candidatos originais, todos animais do Brasil, para o personagem que acompanha o estudante. No app ele tem estilo limpo; no estudo ele vira pintura estilo Monet. Os esboços servem para escolher o bicho, não são o desenho final.')
  + sec(h2('O que a pesquisa diz','Resumos em palavras minhas, com a fonte de cada um.')+grid(3,pesq))
  + sec(h2('Cinco candidatos brasileiros','Todos originais, desenhados com as mesmas formas simples que depois entram na pintura.')+grid(3,cands+[reco]))
  + sec(h2('Teste de pintura','O mesmo lago ao entardecer, cada bicho com o mesmo livro e o lápis amarelo.')+teste)
  + sec(h2('Como cada um se sai nos seis critérios')+table+tbl_note)
  + '</div>')
H1=3900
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
             card('Em aberto','O nome. O desenho final, que um ilustrador deve refinar. Se o personagem fala, e com que voz. Se ele vive só no foco e nas capas ou também nos avisos.')])

body2=(f'<div style="{FRAME.format(w=W)}">'
  + head('Moodboard · Mascote','Um personagem, dois mundos','O mesmo personagem vive no app limpo e, ao entrar no estudo, vira pintura. No modo foco, a paisagem e ele ficam calmos juntos. As capas de disciplina ganham contexto e humor. Aqui a capivara, o mascote escolhido, aparece com o rosto refeito: focinho quadrado e nariz no alto.')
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
