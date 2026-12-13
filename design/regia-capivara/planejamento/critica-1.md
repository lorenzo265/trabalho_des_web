# Crítica 1: portão do desenho (T02)

**O crítico independente (`estudio-design-ia:critico-independente`) NÃO foi chamado.** Esta sessão não tem a ferramenta Agent. O que segue é a revisão do próprio construtor, feita olhando só as folhas e o `MARCA.md`, como pede o pedido. O orquestrador precisa rodar a revisão independente depois, em contexto limpo, com `MARCA.md`, `out/sheets/silhueta.png` (A02, sem dizer que é capivara), `v2-v3.png`, `ficha.png`, `poses.png` e `avatar.png` (A17).

Material olhado: `out/sheets/v2-v3.png`, `ficha.png`, `poses.png`, `silhueta.png`, `avatar.png`.

## Rodada 1 (primeiro desenho da v3)

| Eixo | O que vi | Severidade | Correção feita |
|---|---|---|---|
| Focinho | A área clara formava uma diagonal dura do alto do focinho até a garganta; lia como máscara colada | Alta | A caixa do focinho passou a ser marrom em cima (ponte do nariz) e clara embaixo, com a divisa em curva suave abaixo do olho |
| Pernas | O topo arredondado das pernas próximas aparecia sobre a barriga clara, como pino | Alta | Pernas próximas e patas recolhidas desenhadas por baixo da barriga (ordem de desenho 5,5; o JSON pede 7) |
| Coxa | Crescente fino em `pelo-sombra` lia como alça | Média | Massa aberta ligada ao contorno por um arco, recortada pelo tronco |
| Nariz | As narinas em arco claro pareciam olhos fechados sobre o nariz | Média | Narinas em fenda curta, faixa que afina para trás |
| Mandíbula | Cunha marrom entre o queixo claro e o peito | Média | Base da cabeça sobe atrás do queixo; a mandíbula clara desce pela garganta até o peito |
| Lápis | Em `present-proposal` (x 30, y 20, rot 60 do JSON) o lápis atravessava o olho | Alta | O lápis desliza pelo alto da cabeça e pousa na ponte do focinho (trilha ajustada, tempos mantidos) |

## Rodada 2 (silhueta)

A silhueta preta em 112 px lia como bloco com pescoço erguido, mais perto de urso ou hipopótamo do que de capivara: a cabeça ficava 22 unidades acima do dorso. Testei quatro repousos de cabeça lado a lado (deslocamento e inclinação: 0/0, 10/4, 14/8, 8/10). Com 10/4 a cabeça fica em linha com o dorso e a silhueta passa a mostrar o que é próprio da capivara: corpo comprido, garupa alta, cabeça levada para a frente, focinho rombudo. 14/8 e 8/10 deixam a cabeça caída (triste). Adotei 10/4 como matriz fixa de repouso da cabeça (`rig.js`, `HEAD_REST`); as medidas da seção 2.6 continuam valendo no espaço da cabeça. Consequências tratadas: o recorte do busto desce 8 unidades e anda 3 para a direita; o lápis de `studying` desce 19 unidades para tocar a página.

## Avaliação atual (observador de fora, não independente)

- Espécie: em cor, lê como capivara (focinho em caixa com nariz no canto de cima, olho pequeno e alto, orelha pequena, garupa reta, sem rabo). Em silhueta preta de 112 px, minha leitura é "capivara ou roedor grande"; o risco de "hipopótamo" continua, porque a caixa do focinho com a narina no alto é comum aos dois. **A02 não testado** (exige crítico cego).
- v2 contra v3: a v3 é melhor nos três quadros: o lápis deixou de ser chifre, a coxa deixou de ser mancha, o focinho tem volume, a silhueta tem garupa e peito. Em 28 px a v3 mostra olho, nariz e lápis separados; a v2 vira mancha com uma risca amarela. **A17 não testado** pelo crítico; minha nota seria 7 de 10, com estas pendências:
  1. Média: a barriga clara com borda em três ondas ainda é o traço mais "recortado" do desenho.
  2. Média: em `pointing` a pata erguida aparece pouco, porque a perna próxima fica por baixo da barriga.
  3. Baixa: `curious` e `attentive` diferem pouco no busto parado (só orelha e escala do olho); a diferença vem do movimento.
- Semelhança com mascotes conhecidos: não vejo; olho pequeno de perfil, sem vista frontal, sem verde.

Medidas de A01 (`out/silhouette.json`): em 28 px, nariz 13 e 17 px² (claro e escuro), olho 3 e 4 px², lápis 8 e 7 px², focinho 0,68 e 0,64 da cabeça. Passou, com o olho no limite no tema claro.
