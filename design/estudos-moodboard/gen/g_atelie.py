from lib import *
import html
W=1360
P=PAL
IMG={'nevoa':'/_blob/2e1e29744927c2734166e76f6eac458a','jardim':'/_blob/ce835c30d5f7bb5a5a204b7f3fb9bb6c',
     'entardecer':'/_blob/041fe23998d785cf1c7fb2a8ff646a89','lago':'/_blob/01b01bd24bee0f39822aa19bc507ffcd',
     'retrato':'/_blob/4077ab8b4ec9bd6eb7409b2e5f2b3693'}
HF="font-family:Fraunces,Georgia,serif"
BF="font-family:'Hanken Grotesk',system-ui,sans-serif"
def img(k,w,h,alt,extra=''):
    return f'<img src="{IMG[k]}" alt="{alt}" style="display:block;width:{w}px;height:{h}px;object-fit:cover;{extra}">'
def cap(t,s=''):
    s2=f'<div style="font-size:14px;line-height:21px;color:#3b3b38;margin-top:2px">{s}</div>' if s else ''
    return f'<div style="margin-top:10px"><div style="{HEAD};font-weight:700;font-size:16px;line-height:22px">{t}</div>{s2}</div>'
def sec(inner): return f'<div style="display:flex;flex-direction:column;gap:16px">{inner}</div>'
def lk(u,t): return f'<a href="{u}" style="font-size:14px;line-height:21px">{t}</a>'

# ============ ATELIÊ ============
hero = (f'<div style="display:flex;flex-direction:column;gap:10px">'
  f'<div style="border-radius:18px;overflow:hidden;line-height:0">{img("entardecer",1248,600,"Estudo de pintura: sol baixo sobre a água, céu de roxo a dourado, feito de traços curvos","")}</div>'
  f'<div style="font-size:13px;line-height:19px;color:#5a5a55">Estudo original, gerado por código a partir de uma cena simples (céu, água e sol). Não copia nenhuma obra.</div></div>')

antes = scene(612,339,'entardecer','at1',seed=7,horizon=.56,n=1000,sunx=.66)
ad = (f'<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px">'
  f'<div><div style="border-radius:14px;overflow:hidden;line-height:0;width:612px;height:339px">{antes}</div>'
  + cap('Antes: pinceladas curtas soltas','Cada marca é um segmento reto de ponta redonda, sem direção. Em escala, vira grade de quadradinhos.') + '</div>'
  f'<div><div style="border-radius:14px;overflow:hidden;line-height:0;width:612px;height:339px">{img("entardecer",612,339,"Mesma cena pintada com traços curvos que seguem a água e o céu")}</div>'
  + cap('Agora: traços curvos em camadas','Do pincel grande ao pequeno. Cada traço segue a água, o céu ou o contorno da folhagem, e as pontas afinam.') + '</div></div>')

def serie_item(k,nome,txt):
    return (f'<div><div style="border-radius:14px;overflow:hidden;line-height:0;width:400px;height:221px">{img(k,400,221,"Estudo de pintura: "+nome)}</div>{cap(nome,txt)}</div>')
serie = (f'<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px">'
  + serie_item('nevoa','Névoa da manhã','Lilás e azul-claro com uma faixa de ouro. É a luz mais calma, boa para o início do dia.')
  + serie_item('jardim','Jardim em julho','Verdes e rosas com vitórias-régias. A folhagem entra como massa pintada, não como forma pronta.')
  + serie_item('lago','Lago à noite','Azul-noite com luar. É a versão escura, para estudar à noite, e o brilho segue a água.')
  + '</div>')

pe=P['entardecer']
def lin(t,st):
    return (f'<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;border-top:1px solid {mix(pe["papel"],pe["tinta"],.14)};padding:10px 0">'
            f'<span style="font-size:15px;line-height:21px">{t}</span>'
            f'<span style="font-size:13px;line-height:18px;font-weight:600;color:{pe["tinta"]};background:{mix(pe["papel"],pe["p2"],.35)};border-radius:999px;padding:3px 10px;white-space:nowrap">{st}</span></div>')
phone = (f'<div style="position:relative;width:390px;height:456px;border-radius:28px;overflow:hidden;background:{pe["fundo"]};{BF}">'
  f'<div style="position:absolute;left:0;top:0;line-height:0">{img("retrato",390,300,"Pintura de fim de tarde usada como capa da tela Hoje","object-position:50% 68%")}</div>'
  f'<div style="position:absolute;left:16px;right:16px;top:196px;background:{pe["papel"]};color:{pe["tinta"]};border-radius:16px;padding:18px 18px 8px;box-shadow:0 14px 22px -10px rgba(120,50,70,.45)">'
  f'<div style="{HF};font-weight:600;font-size:30px;line-height:34px">Boa tarde.</div>'
  f'<div style="font-size:15px;line-height:22px;color:{pe["tinta2"]};margin:2px 0 12px">Duas tarefas para hoje. Dados de exemplo.</div>'
  + lin('Lista de exercícios 4','A fazer') + lin('Relatório de laboratório','Aguardando nota') + '</div></div>')
def nota(t,s):
    return (f'<div style="background:#ffffff;border-radius:14px;padding:18px"><div style="{HEAD};font-weight:700;font-size:17px;line-height:23px">{t}</div>'
            f'<div style="font-size:14px;line-height:21px;color:#3b3b38;margin-top:4px">{s}</div></div>')
emuso = (f'<div style="display:flex;gap:40px;align-items:flex-start">{phone}'
  f'<div style="flex:1;display:flex;flex-direction:column;gap:16px">'
  + nota('A pintura fica atrás, o texto fica em papel','Título, status e lista moram numa superfície sólida. O estado nunca depende só da cor: o texto diz "A fazer" ou "Aguardando nota".')
  + nota('Uma imagem leve, sem custo no celular','A pintura é feita uma vez, no computador, e vai para o app como imagem (cerca de 250 KB em JPEG neste teste). O celular não repinta nada.')
  + nota('Limites desta versão','A cena ainda é simples: céu, água, sol, folhagem e vitórias-régias. Para outros motivos, troca-se a cena de referência. Ver as outras técnicas no quadro Técnicas.')
  + '</div></div>')

body1 = (f'<div style="{FRAME.format(w=W)}">'
  + head('Moodboard · Ateliê','Pintura por código, sem quadrados','Teste de uma técnica para criar arte de estilo impressionista: traços curvos, em camadas, que seguem a luz e a água. A paleta é a do EduMind. O script gera quantas variações você quiser.')
  + hero
  + sec(h2('Antes e depois','Mesma cena e mesma paleta. Só muda o jeito de pintar.') + ad)
  + sec(h2('A série','Três outras luzes, com a mesma técnica. O Entardecer está no topo.') + serie)
  + sec(h2('Em uso','Uma tela Hoje com a pintura de capa e o texto em papel. Exemplo, não é uma proposta final.') + emuso)
  + '</div>')
H1=2540
FONTS=F_BASE+["Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,400..700","Hanken+Grotesk:wght@400;500;600;700"]
open('/home/claude/moodboard/project/Atelie.dc.html','w').write(page('Ateliê: pintura por código',W,H1,body1,FONTS))
print('Atelie',H1,len(body1))

# ============ TÉCNICAS ============
def card(n,t,como,bom,cuidado,fonte='',tag=''):
    tg=(f'<span style="font-size:12px;line-height:16px;font-weight:600;color:#2b2550;background:#e8e4f6;border-radius:999px;padding:3px 10px;white-space:nowrap">{tag}</span>' if tag else '')
    def row(l,x): return (f'<div style="font-size:14px;line-height:21px;color:#2c2c29"><span style="font-weight:700">{l}</span> {x}</div>')
    fo=f'<div style="margin-top:2px">{fonte}</div>' if fonte else ''
    return (f'<div style="background:#ffffff;border-radius:14px;padding:20px;display:flex;flex-direction:column;gap:8px">'
      f'<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px"><div style="{HEAD};font-weight:700;font-size:17px;line-height:23px">{n}. {t}</div>{tg}</div>'
      + row('Como funciona:',como) + row('Bom para:',bom) + row('Cuidado:',cuidado) + fo + '</div>')
def grid(cols,items): return f'<div style="display:grid;grid-template-columns:repeat({cols},minmax(0,1fr));gap:20px">{"".join(items)}</div>'
def grupo(t,s,cols,items):
    return sec(f'<div><div style="{HEAD};font-weight:700;font-size:19px;line-height:25px">{t}</div><div style="font-size:14px;line-height:21px;color:#5a5a55;margin-top:2px">{s}</div></div>'+grid(cols,items))

g1=grupo('Gerar por código','Pintam a imagem inteira a partir de uma referência ou de regras.',2,[
 card(1,'Pinceladas curvas em camadas','Pinta do pincel grande ao pequeno. Cada traço segue o contorno da imagem de referência e só entra onde a tela ainda difere dela (Hertzmann, 1998).',
      'Controle total da paleta. Roda uma vez no computador e vira imagem leve. É o que mais se parece com tinta.',
      'O resultado nasce da cena de referência, que precisa ser boa. Há uma patente americana antiga ligada ao método (US 6.011.536), provavelmente expirada. Vale confirmar antes de uso comercial.',
      lk('https://mrl.cs.nyu.edu/publications/painterly98/','NYU: Painterly Rendering with Curved Brush Strokes'),'Usei neste teste'),
 card(2,'Partículas em campo de ruído','Milhares de partículas seguem um campo de ruído; cada uma deixa um traço curto e o conjunto vira pintura. Pode partir de uma foto.',
      'Efeito orgânico, e dá para animar porque o campo é contínuo.',
      'Sem uma referência forte, vira pelo ou redemoinho, mais perto de Van Gogh do que de Monet. Texto de base: "Generative Impressionism", de Matt DesLauriers (Medium, 2014).'),
 card(3,'Filtro Kuwahara em shader','Um filtro que achata cada região numa cor lisa e mantém as bordas. A versão anisotrópica alinha o traço à direção da imagem e aceita textura de pincel e luz de relevo.',
      'Transformar foto ou vídeo ao vivo em pintura. Permite animação.',
      'Pesa na GPU. Em um relato, rodou a cerca de 14 quadros por segundo numa GPU integrada, e um celular simples perdeu o contexto WebGL. Núcleo quadrado pode parecer bloco.',
      lk('https://tympanus.net/codrops/2026/12/02/what-the-rain-saw/','Codrops: What the Rain Saw')),
 card(4,'Aquarela por polígonos translúcidos','Um polígono é deformado de forma recursiva e empilhado em dezenas de camadas quase transparentes (método de Tyler Hobbs).',
      'Névoa, céu e água. Combina com estados vazios e bordas de campos.',
      'Lê-se como aquarela, não como óleo. Não dá pinceladas visíveis.',
      lk('https://tylerxhobbs.com/essays/2017/a-generative-approach-to-simulating-watercolor-paints','Tyler Hobbs: aquarela generativa'))])

g2=grupo('Ajudam qualquer técnica','Não pintam sozinhas. Melhoram o que a técnica escolhida produz.',3,[
 card(5,'Mistura de pigmentos (Mixbox)','Biblioteca que mistura cores como tinta de verdade: azul com amarelo dá verde, não cinza. Recebe e devolve RGB e tem versões para Python, GLSL e outras linguagens.',
      'Degradês e cor quebrada mais naturais.','Não testei aqui. Conferir a licença antes de uso comercial.',
      lk('https://scrtwpns.com/mixbox','Mixbox')),
 card(6,'Filtros SVG e CSS','feTurbulence com feDisplacementMap e desfoque deixam bordas irregulares e dão textura de papel. feSpecularLighting simula relevo.',
      'Acabamento barato, que escala sem perder qualidade.','Não faz pincelada de verdade. É retoque, não pintura.',
      lk('https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/feTurbulence','MDN: feTurbulence')),
 card(7,'p5.brush','Biblioteca de p5.js com pincéis naturais, campos vetoriais, preenchimento em aquarela e hachura.',
      'Ilustração rápida e animada no navegador.','Fica mais perto de ilustração do que de óleo impressionista, e põe uma biblioteca a mais no app.',
      lk('https://github.com/acamposuribe/p5.brush','p5.brush no GitHub'))])

g3=grupo('Vir de fora do código','Dependem de gente, de foto ou de outra ferramenta. A parte de código entra depois.',2,[
 card(8,'Suas fotos com filtro pictórico','Fotos de jardim, lago e céu passam por um filtro ou app de efeito pintura.',
      'Motivos reais e composição natural.','Filtros costumam deixar tudo uniforme. Use só fotos suas ou com licença clara.'),
 card(9,'Geração por IA','Imagens pedidas por prompt no ChatGPT ou no Gemini.',
      'Muita variedade e riqueza de detalhe, rápido.','Não tenho ferramenta de imagem nesta sessão, então só consigo escrever os prompts. Termos de uso variam, e a paleta e a consistência entre imagens são difíceis de controlar.'),
 card(10,'Obras em domínio público, para estudo','Museus liberam imagens de domínio público (Met, Art Institute of Chicago, National Gallery of Art, Cleveland). Servem para estudar cor, ritmo e pincelada.',
      'Referência real, gratuita e de qualidade.','Eu não reproduzo obras específicas. As imagens ficam com você, como estudo. Confira a licença de cada uma antes de usar em produto.',
      lk('https://www.metmuseum.org/en/hubs/open-access','Met: Open Access')+'<br>'+lk('https://www.artic.edu/collection','Art Institute of Chicago: coleção')),
 card(11,'Pintar à mão ou contratar','Você ou um ilustrador pinta no papel ou no Procreate. O código só recorta em camadas, aplica a paleta e anima.',
      'Autoria própria e a melhor qualidade final.','Mais lento e mais caro. Combina bem com camadas separadas para animar.')])

def passo(n,t,s):
    return (f'<div style="background:#ffffff;border-radius:14px;padding:18px;display:flex;flex-direction:column;gap:6px">'
            f'<div style="{HEAD};font-weight:700;font-size:14px;line-height:19px;color:#5a5a55">Passo {n}</div>'
            f'<div style="{HEAD};font-weight:700;font-size:17px;line-height:23px">{t}</div>'
            f'<div style="font-size:14px;line-height:21px;color:#3b3b38">{s}</div></div>')
pipe = sec(h2('Combinação que eu recomendo','Um fluxo em que cada técnica faz o que faz melhor. Só o passo 2 foi testado até aqui.')
  + grid(5,[passo(1,'Cena','Compor cada tela com formas simples e a paleta do EduMind.'),
            passo(2,'Pintura','Pinceladas curvas em camadas, no computador, com saída em WebP leve.'),
            passo(3,'Cor','Mixbox nos degradês, para as misturas não virarem cinza.'),
            passo(4,'Névoa','Aquarela de polígonos nos estados vazios e nas bordas dos campos.'),
            passo(5,'Movimento','Camadas pré-renderizadas deslizando devagar. Nada é repintado no celular.')])
  + f'<div style="font-size:14px;line-height:21px;color:#3b3b38;max-width:900px">Opcional: uma imagem de abertura feita por IA, com a paleta ajustada depois.</div>')

def slot(t): return (f'<div data-picture-slot style="width:100%;aspect-ratio:16 / 10;background:#ece9f4;border-radius:14px;color:#3b3b38;font-size:14px;line-height:21px;display:flex;align-items:center;justify-content:center;text-align:center;padding:16px;box-sizing:border-box">{t}</div>')
slots = sec(h2('Suas referências','Solte aqui os designs de estilo Monet de que você gostou. Eles servem para comparar com o que o script gera.')
  + grid(3,[slot('Solte uma referência aqui'),slot('Solte uma referência aqui'),slot('Solte uma referência aqui')]))

cmd = (f'<div style="background:#ffffff;border-radius:14px;padding:20px;display:flex;flex-direction:column;gap:10px">'
  f'<div style="{HEAD};font-weight:700;font-size:17px;line-height:23px">Rodar o script você mesmo</div>'
  f'<div style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:14px;line-height:22px;background:#1d2640;color:#f3f1fa;border-radius:10px;padding:12px 14px;overflow:hidden">python3 painterly.py entardecer saida.jpg 1600 900 12</div>'
  f'<div style="font-size:14px;line-height:21px;color:#3b3b38">Os argumentos são: paleta (nevoa, jardim, entardecer, lago, papel ou verao), arquivo de saída, largura, altura e semente. A semente muda a composição. Precisa de Python 3, numpy e opencv-python. No meu teste, cada imagem levou menos de um minuto.</div></div>')
estudo = (f'<div style="background:#ffffff;border-radius:14px;padding:20px;display:flex;flex-direction:column;gap:8px">'
  f'<div style="{HEAD};font-weight:700;font-size:17px;line-height:23px">Onde estudar pincelada e cor</div>'
  f'<div style="font-size:14px;line-height:21px;color:#3b3b38">Coleções abertas de museus e o texto sobre as séries de Monet. São material de estudo, e as imagens não entram no app sem checar a licença.</div>'
  f'<div style="display:flex;flex-direction:column;gap:6px">{lk("https://www.metmuseum.org/en/hubs/open-access","Met: Open Access")}{lk("https://www.artic.edu/collection","Art Institute of Chicago: coleção")}{lk("https://artsandculture.google.com/story/8QVBOPK2l5sdrg","Google Arts &amp; Culture: as séries de Monet")}{lk("https://www.nga.gov/node/856116","National Gallery of Art: as séries de Monet")}</div></div>')
rodape = f'<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px">{cmd}{estudo}</div>'

body2 = (f'<div style="{FRAME.format(w=W)}">'
  + head('Moodboard · Técnicas','Onze jeitos de pintar sem quadrados','Possibilidades para criar arte de estilo Monet no EduMind, com o que cada uma faz bem e onde falha. A primeira foi testada no quadro Ateliê. As demais ficam como opção.')
  + g1 + g2 + g3 + pipe + slots + rodape + '</div>')
H2=3150
open('/home/claude/moodboard/project/Tecnicas.dc.html','w').write(page('Técnicas: pintura por código',W,H2,body2,F_BASE))
print('Tecnicas',H2,len(body2))

# checagem de tags
from html.parser import HTMLParser
class C(HTMLParser):
    V={'meta','img','br','link','input','hr'}
    def __init__(s): super().__init__(); s.st=[]; s.err=[]
    def handle_starttag(s,t,a):
        if t not in s.V: s.st.append(t)
    def handle_endtag(s,t):
        if t in s.V: return
        if not s.st or s.st[-1]!=t: s.err.append((t,s.st[-3:]))
        else: s.st.pop()
for f in ['Atelie','Tecnicas']:
    c=C(); c.feed(open(f'/home/claude/moodboard/project/{f}.dc.html').read()); print(f,'erros',c.err[:3],'abertas',c.st)
    t=open(f'/home/claude/moodboard/project/{f}.dc.html').read(); print(' {{ count',t.count('{{'))
