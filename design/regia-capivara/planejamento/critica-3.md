# Crítica 3: revisão final (T14)

**O crítico independente (`estudio-design-ia:critico-independente`) NÃO foi chamado.** Esta sessão não tem a ferramenta Agent. O que segue é a revisão do construtor, como observador de fora. Como eu sei o que cada clipe pretende, a leitura das folhas não é cega: **A17, A18, A19 e A20 ficam como "não testado pelo crítico"**. O orquestrador deve rodar o crítico em contexto limpo com o material listado em cada item.

## A17: originalidade e marca

Material: `out/sheets/v2-v3.png`, `ficha.png`, `poses.png`, `avatar.png`, `MARCA.md`.

- v3 contra v2, nos três quadros: em cor, a v3 tem volume (faixa de luz no dorso e no crânio, coxa ligada ao contorno, barriga que sobe pelo peito até a garganta); em silhueta, a v2 lia como touro com chifre e a v3 como animal comprido de garupa alta e focinho rombudo; em 28 px, a v3 separa olho, nariz e lápis, e a v2 vira mancha com risca amarela.
- Semelhança com mascotes conhecidos: não vejo. Perfil sempre de lado, olho pequeno, sem verde, sem corpo de gota.
- Pendências que eu apontaria: (média) barriga com borda em ondas ainda é o traço mais recortado; (média) em `pointing` e `deadline-nudge` a pata erguida aparece pouco, porque a perna próxima é desenhada por baixo da barriga; (baixa) `curious` e `attentive` parados diferem pouco.
- Nota que eu daria: 7 de 10. Não é uma nota independente.

## A18: emoção de cada folha de contato

Material: `out/sheets/contato-<clipe>.png` (8 quadros, sem legenda), 24 clipes de corpo.

Minha leitura, sabendo a intenção: os clipes de emoção forte leem sem esforço (`celebrate`, `celebrate-small`, `startle`, `confused`, `sleeping`, `fall-asleep`, `yawn`, `greet`, `thinking`, `studying`, `reading`, `carrying`, `carry-in`). Os de baixa amplitude dependem do movimento e podem falhar numa folha parada: `nod`, `shrug-ok`, `perk-up`, `offline-wait`, `idle-breathe`, `focus-breathe`, `tap-react`. Os de adereço dependem do lápis: `offer-help` e `present-proposal` leem como "mostra o lápis", não necessariamente como "oferece ajuda" e "apresenta a Proposta". Risco real de ficar abaixo de 9 em 10 numa leitura cega.

## A19: o mundo pintado convence?

Material: `out/sheets/pintado.png`, `out/video/pintado-studying.mp4` (4 s), `out/video/to-painted-transicao.mp4`.

- Lê como pintura e não como adesivo sobre foto: as pinceladas passam da borda e desfazem o contorno, a cor é quebrada, há luz quente de um lado e sombra lilás do outro, e o fundo usa a mesma linguagem.
- Juntas em `celebrate` no alto, `sleeping` e `studying`: não vi costura nos quadros de `pintado.png`. As pernas próximas ficam sob a barriga e as pinceladas da barriga cobrem o topo delas.
- Risco que só o movimento mostra: como as pinceladas são rígidas por parte, uma rotação grande (pata a −30 graus) faz a textura da perna girar inteira. Nos vídeos de 4 s não me pareceu "adesivo deslizando", mas é o primeiro ponto para o crítico olhar.

## A20: comportamentos proibidos (lista 9.3)

| # | Proibido | Como verifiquei | Situação |
|---|---|---|---|
| 1 | Reação proativa com `isQuiet` | A12 com `isQuiet`: 0 reações, 0 balões | Ausente |
| 2 | Clipe de corpo além de `focus-breathe` e `blink` no foco | Diretor ignora prioridade até 4 no foco; micro só `blink`; teste manual com `goal.done` no foco | Ausente |
| 3 | Duas comemorações grandes em menos de 10 min | Diretor rebaixa a segunda para `celebrate-small` | Ausente (por código; sem roteiro dedicado) |
| 4 | Reação que dependa do valor da nota | `grade.posted` sempre `perk-up`; o diretor não lê nota | Ausente |
| 5 | Tristeza, raiva ou reprovação | Nenhuma das 12 expressões tem sobrancelha para dentro e para baixo | Ausente |
| 6 | Balão que cobre controle, rouba foco ou passa de 8 s | A16: foco mantido; duração limitada a 8 s; balão no céu do palco, sem controles embaixo | Ausente |
| 7 | Loop de corpo com movimento reduzido | A05: pose idêntica depois de 1 s, nos 44 eventos | Ausente |
| 8 | Mudança de pose em um quadro (salto) | A14: 0 violações em 25.868 amostras; no movimento reduzido as trocas de pose têm crossfade de 200 ms | Ausente |
| 9 | Pinceladas sorteadas de novo entre quadros | A06: diferença 0 com pose congelada; sorteio único com semente 7 | Ausente |
| 10 | Lápis maior que o focinho ou adereço de vestir | Lápis 30 unidades, focinho 48; nenhum adereço de vestir | Ausente |
| 11 | Requisição externa | A10: nenhuma | Ausente |
| 12 | Corte de pulo antes do pouso | Pontos de corte no pouso; A13 confere a espera | Ausente |

## Correções feitas nesta rodada

- Balão: largura pelo conteúdo (quebrava em três linhas curtas) e duração limitada a 8 s.
- `carry-in`: a capivara some em 160 ms e entra pela esquerda com opacidade crescente, em vez de pular para x −120 ainda visível.
- Bocejo: a boca abre junto com a escala da boca, em vez de começar aberta.
- Movimento reduzido: orelha gira no máximo 12 graus (antes a ponta andava 2,1 unidades no susto).
