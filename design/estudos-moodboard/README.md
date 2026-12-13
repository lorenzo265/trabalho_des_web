# Estudos de design do EduMind (mood board)

Tudo o que foi estudado antes da Régia: referências de outros apps de estudo, o estilo impressionista (Monet), cor, fonte, movimento, pintura por código e a escolha do mascote. A Régia em si, com plano e protótipo, está em `../regia-capivara/`.

O canvas completo, com todos os boards no lugar, está no Design do Claude: https://claude.ai/artifact/LYeBbuYGFUCbcehetKBiz6 (link privado do autor).

## Boards (`boards/`)

São os arquivos-fonte do canvas "EduMind mood board" (tipo Design do Claude). Abrem só dentro do canvas; aqui servem como fonte e histórico. `canvas.json` guarda a posição e o título de cada board.

| Board | O que estuda |
|---|---|
| `Main`, `Research` | Briefing e o que outros apps de estudo fazem bem (em inglês) |
| `Impressionismo` | Princípios do estilo impressionista aplicados a um app de estudo |
| `Serie` | "Hoje em quatro luzes": a mesma tela Hoje em quatro horas do dia, com texto sempre acima de 4,5:1 |
| `Atelie` | Pintura por código: cenas pintadas com pinceladas curvas, sem imitar obra |
| `Tecnicas` | Onze jeitos de pintar sem quadrados, no estilo Monet: o que cada um faz bem e onde falha. O primeiro (pinceladas curvas) foi testado no `Atelie` |
| `Mascote` | Candidatos a mascote de fauna brasileira |
| `MascoteMundos` | O conceito dos dois mundos: limpo no app, pintado no universo de estudo |
| `MascoteFicha` | A capivara: expressões, poses e variações |
| `Cores`, `Fontes`, `Movimento` | Paletas, pares de fontes e animação (o de movimento é interativo) |
| `Caderno`, `Companheiro`, `Painel`, `Campus` | Quatro direções de interface (em inglês, ainda com a arte antiga) |
| `Ideas` | Ideias para misturar (em inglês) |

As imagens pintadas dentro dos boards eram servidas pelo armazenamento do canvas (endereços `/_blob/...`), que não é exportável. As versões originais estão em `imagens/`.

## Scripts (`gen/`)

Geram os boards e as imagens. Python com NumPy e OpenCV.

| Script | Faz |
|---|---|
| `painterly.py` | Pinceladas curvas em camadas (método de Hertzmann) sobre uma cena de referência |
| `scene_char.py`, `chars.py` | Personagens originais em formas simples, em SVG limpo e em raster para pintar |
| `lib.py` | Paletas do EduMind e cenas de referência |
| `g_impress.py`, `g_serie.py`, `g_atelie.py`, `g_cores.py`, `g_fontes.py`, `g_mov.py` | Um gerador por board |
| `g_mascote.py`, `g_ficha.py` | Boards do mascote (`g_mascote_v1.py` é a versão anterior) |
| `g_canvas.py`, `canvas_base.json`, `heights.json` | Montagem do `canvas.json` |

Os scripts escrevem em caminhos absolutos do ambiente em que foram feitos (`/home/claude/moodboard/...`). Para rodar em outra máquina, ajuste esses caminhos primeiro.

## Imagens (`imagens/`)

- `pinturas/`: as cenas pintadas por código (nevoa, jardim, entardecer, lago, retrato), as versões do ateliê e a cena de referência. `painterly_versao_inicial.py` é a primeira versão do pintor.
- `mascote/`: imagens de teste dos candidatos a mascote (capas de disciplina, modo foco, folhas de prévia). A pasta `v2/` tem as da segunda versão.

## Limites

- As imagens são estudos de direção, não arte final. Nenhuma obra de Monet foi reproduzida; as pinturas são geradas por código com paleta própria.
- Os boards de interface (`Caderno` a `Campus`) e `Ideas`, `Main` e `Research` ainda estão em inglês e com a arte anterior ao mascote.
- O design system do EduMind que existe no Claude é só um esqueleto e não parte da direção escolhida; deve ser refeito depois.
