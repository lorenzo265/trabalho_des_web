# Relatório do Opus: Régia v3, máquina de estados e animações

Executor: Opus. Data: 11 de dezembro de 2026. Especificação: `agentes/03_plano_fable.md` e `agentes/plano.json`. Tudo está em `/home/claude/moodboard/capivara/`. Nada foi publicado; `gen/`, `project/` e o repositório do app não foram alterados (de `gen/` só importei `chars.py` e `painterly.py` para leitura e desenho, com `sys.dont_write_bytecode`).

**O crítico independente não foi chamado em nenhum dos três portões.** Esta sessão não tem a ferramenta Agent. Fiz as revisões como observador de fora e escrevi isso no topo de `out/critica-1.md`, `critica-2.md` e `critica-3.md`. Os critérios que dependem do crítico (A02, A17 a A20) estão marcados como **não testados**.

## 1. O que foi feito, por tarefa

| Tarefa | Situação | Entrega e conferência |
|---|---|---|
| T00 | Feita | `data/plano.json` (validado com `json.tool`), `MARCA.md` (seção 2 do plano, literal), `README.md`. |
| T01 | Feita | `src/rig.js` (35 partes, pivôs do JSON, caminhos da v3), `src/render-svg.js`, `regia-v3.svg`. Folhas `out/sheets/v2-v3.png`, `ficha.png` (12 expressões), `poses.png` (14 poses), `silhueta.png`, `avatar.png`, todas olhadas. A01 passou. |
| T02 | Feita sem crítico | `out/critica-1.md`: duas rodadas de correção (focinho, pernas, coxa, nariz, mandíbula, lápis; depois a silhueta). |
| T03 | Feita | `src/machine.js`; `tools/test_machine.mjs` com 14 testes (curvas, interpolação, step, trilha constante, fim de clipe, ponto de corte, fila, estado base, sono, movimento reduzido, mundo, determinismo, mistura). 14 de 14 passam. |
| T04 | Feita | `index.html?fatia=1`, `src/capy.js`, `src/director.js`, `src/bubble.js`, `src/panel.js`. Folhas de contato de `studying`, `celebrate-small`, `nod`. A05, A07, A08, A14 e A15 passaram nos três clipes (números em `out/critica-2.md`). |
| T05 | Feita sem crítico | `out/critica-2.md`. Sem ajuste de tempo ou curva; o risco "lápis sem mãos" não se confirmou (a pata erguida lê como segurando o lápis). |
| T06 | Feita | `src/render-paint.js`: 896 pinceladas (limite 900) geradas uma vez com semente 7, sprites por parte e por camada, até 95 `drawImage` por quadro, 7,6 MB de sprites (limite 16 MB), construção em 108 a 193 ms. A06 passou com folga. **Decisão: fica a hipótese do plano (pinceladas presas ao corpo); R1 e R2 não foram necessários.** |
| T07 | Feita | `tools/fundos.py` com `painterly.py` (sementes 21 e 31), `assets/bg/estudo.jpg` 85,2 KB e `foco.jpg` 78,8 KB; `src/scene-gl.js` (1 passe, 1 textura por cena) e reserva R3 testada com WebGL negado (`out/sheets/reserva-r3.png`). A09 e A10 passaram; tremor do cenário 0,087. |
| T08 | Feita | `to-painted` e `to-flat` ligados a `isPainted`; folhas de 12 quadros (`contato-to-painted.png`, `contato-to-flat.png`) e vídeos; nenhum quadro com a capivara sumida ou duplicada (corrigi um quadro translúcido em 382 ms). |
| T09 | Feita | 31 clipes (8 loops, 16 de execução única, 2 de mundo, 5 micros); 31 folhas de contato, todas olhadas em grupos de quatro; 24 GIFs dos clipes de corpo. Corrigi o bocejo (boca já aberta no quadro 0). |
| T10 | Feita | Diretor com os 44 eventos, intervalos, orçamento, janela de 300 ms, fila, modo silencioso e resumo; `tools/roteiros/sossego.json`, `sossego_silencio.json`, `prioridade.json`. A12 e A13 passaram. |
| T11 | Feita | Balão com `role="status"`, `aria-live="polite"`, fecha com toque e Esc, sem roubar foco, no máximo 8 s. A03, A04 e A16 passaram. |
| T12 | Feita | Painel: 47 botões de evento (44 eventos; os de valor têm ligar e desligar), 33 controles de entrada, mundo, tema, movimento reduzido, semente, velocidade, tamanho (260, 112, 72, 44, 28), registro ao vivo e "Exportar quadros". A11 e A04 passaram. |
| T13 | Feita | `tools/measure.py` rodado do zero: A01 e A03 a A16 passaram (`out/report.json`). |
| T14 | Feita sem crítico | `out/critica-3.md`, com a lista de comportamentos proibidos item por item. |
| T15 | Feita | `dist/capivara.html` (163,1 KB sem imagens), README com resultados e tabela de tradução para o Rive. O `dist` abre por `file://` sem erro no console. |

## 2. Critérios de aceite

| id | Resultado | Medida |
|---|---|---|
| A01 | Passou | 28 px, tema claro e escuro: nariz 13 e 17 px², olho 3 e 4 px² (limite 3; no tema claro está no limite), lápis 8 e 7 px², focinho 0,677 e 0,640 da cabeça. Definição da medida no item 3.14. |
| A02 | **Não testado** | Exige crítico cego com `out/sheets/silhueta.png`. Minha leitura (não cega): "capivara ou roedor grande"; risco de "hipopótamo". |
| A03 | Passou | Contraste do texto do balão: 13,27 para 1 (claro) e 12,32 para 1 (escuro), nos dois mundos; menor valor nas 5 amostras do fundo real igual ao computado. |
| A04 | Passou | 97 alvos com `data-touch` em 390 por 844; o menor tem 44 por 44 px (botão de fechar o balão). |
| A05 | Passou | 44 eventos com `prefers-reduced-motion: reduce` emulado, amostras a cada 50 ms: maior deslocamento fora das trocas de pose 1,60 unidade (limite 2); 16 eventos fazem troca de pose com crossfade de 200 ms; nenhum loop (pose idêntica depois de 1 s); transições de mundo em 200 ms; todos mostram a reação final. |
| A06 | Passou | IT: `idle-breathe` 0,099 (limite 2,0), `focus-breathe` 0,150 (2,0), `studying` 0,251 (6,0). Controle ressorteado: 19,7, 20,0 e 21,2, isto é, 198, 134 e 84 vezes pior (mínimo 5). Pose congelada: diferença média 0,0 (limite 0,5). Cenário sem personagem com shader rodando: 0,087 (limite 3,0). |
| A07 | Passou | 31 clipes no relógio manual: maior diferença 13,3 ms (tolerância 17). Relógio real: `greet` 1410,5, `startle` 893,2, `celebrate` 1808, `celebrate-small` 907,5, `confused` 1506,9, `nod` 689,8, `perk-up` 788,8 ms (maior diferença 11,2; tolerância 50). Loops medidos pelo intervalo entre eventos de ciclo. |
| A08 | Passou | 10 s de `idle-breathe` com `celebrate` a cada 2 s, 390 por 844: 601 quadros, percentil 95 de 16,7 ms, 0% acima de 33 ms, 60 qps. |
| A09 | Passou | Mundo pintado com `studying` e cenário nível 1 (WebGL por software): 60 qps (p95 16,8 ms, 0% acima de 33 ms) na rodada final; numa rodada anterior, com os GIFs sendo gerados ao mesmo tempo, 55,6 qps (p95 33,3 ms, 7,9% acima de 33 ms). |
| A10 | Passou | `dist/capivara.html` 163,1 KB sem imagens (limite 300), 381,9 KB no total; fundos 85,2 e 78,8 KB (limite 150); nenhuma requisição externa; nenhum erro de console no `dist` e no `index.html`. |
| A11 | Passou | 35 partes, 31 clipes, 33 entradas, 44 eventos e 53 estados, sem faltas nem sobras; as 35 partes têm `<g id="capy-...">` no SVG. |
| A12 | Passou | 40 eventos proativos em 60 s: 7 reações, 3 balões, menor intervalo entre inícios 8,98 s. Com `isQuiet`: 0 reações, 0 balões, 0 clipes de corpo. |
| A13 | Passou | `goal.done` durante `greet`: `greet` em 300 ms, `celebrate-small` em 933 ms (ponto de corte 620 mais um quadro). `deadline.soon` durante `celebrate`: ficou na fila e tocou no fim, em 10.800 ms. `study.enter` durante `perk-up`: esperou o ponto de corte e começou em 20.533 ms. |
| A14 | Passou | 25.868 amostras (todos os clipes, misturas de cada loop para cada clipe e volta, trocas entre loops, sono e despertar): 0 violações; no pior caso 4,93 unidades e 10,1 graus por quadro. |
| A15 | Passou | Mesmas 25.868 amostras: `esc_x × esc_y` de `body` e `torso` sempre entre 0,95 e 1,05. |
| A16 | Passou | `role="status"`, `aria-live="polite"`; texto de 32 caracteres sumiu em 5920 ms (esperado 5920); fecha com toque e com Esc; `document.activeElement` não muda. |
| A17 | **Não testado** | Exige crítico. Minha nota (não independente): 7 de 10, sem pendência alta; ver `out/critica-3.md`. |
| A18 | **Não testado** | Exige crítico cego. Minha leitura aponta risco nos clipes de baixa amplitude (`nod`, `shrug-ok`, `perk-up`, `offline-wait`) e nos de lápis (`offer-help`, `present-proposal`). |
| A19 | **Não testado** | Exige crítico com `pintado.png` e `pintado-studying.mp4`. Minha leitura: lê como pintura, sem costura visível nas três poses extremas. |
| A20 | **Não testado** pelo crítico | Os 12 itens da lista 9.3 conferidos por teste ou por código (tabela em `out/critica-3.md`); nenhum encontrado. |

## 3. Divergências em relação ao plano

Números e ids seguem o JSON; quando mudei algo, foi para cumprir um critério ou a intenção do `.md`.

1. **Repouso da cabeça.** Com a geometria do plano, a cabeça ficava 22 unidades acima do dorso e a silhueta lia como urso ou hipopótamo. A cabeça ganhou uma matriz fixa de repouso: 10 unidades mais baixa e 4 graus inclinada (`rig.js`, `HEAD_REST`). As medidas da seção 2.6 continuam valendo no espaço da cabeça; os quadros-chave continuam relativos ao repouso. Consequências: recorte do busto em x 135 a 235, y 66 a 166 (plano: 132 a 232, 58 a 158); lápis de `studying` 19 unidades mais baixo em todas as chaves, para tocar a página.
2. **Ordem de desenho.** Lápis com z 11,9 (JSON 13), para ficar atrás da orelha. Pernas próximas e patas recolhidas com z 5,5 e 5,6 (JSON 7), por baixo da barriga, para o topo delas não aparecer como pino.
3. **`present-proposal`.** Com x 30, y 20, rot 60 o lápis atravessava o olho. Agora ele desliza pelo alto da cabeça e pousa na ponte do focinho apontando para a frente (x 44 a 46, y 3,2 a 3,5, rot 26 a 28), com os mesmos tempos. **`offer-help`**: y do lápis estendido de 4 para 1,5, para não encostar no olho.
4. **`to-flat`.** O `.md` pede uma piscada e um toque de cabeça em 680 ms que não estão no JSON; acrescentei as duas trilhas.
5. **Misturas.** O relógio do clipe de destino começa na transição e a pose sai de um instantâneo da atual (sobreposição). A duração é a do JSON ou, se maior, a mínima que respeita A14; isso estica, por exemplo, a saída de `studying` (o lápis volta da página para a orelha).
6. **`carry-in`.** O JSON pede corte seco para x −120, onde ela ainda aparece pela metade. Agora ela some em 160 ms onde está e entra pela esquerda com opacidade de 0 a 1 nos primeiros 260 ms. A duração medida do clipe continua 2000 ms.
7. **Expressões.** Os parâmetros de rosto foram tirados das descrições do JSON. "Sorriso leve" usa uma sexta variante de boca (`smile-soft`, metade da curvatura); o plano lista cinco. `focused` inclina a cabeça 4 graus ("cabeça baixa") só quando o clipe não tem trilha de cabeça. No bocejo, a boca abre conforme a escala da boca no clipe.
8. **Movimento reduzido.** As reações paradas seguem os textos de `eventos[].movimento_reduzido` (tabela `RM_REACT` no motor): troca de expressão e, quando o texto pede ("pata erguida parada", "lápis já estendido"), troca de pose com crossfade de 200 ms. Orelha limitada a 12 graus. Na medida de A05, os quadros dessas trocas ficam fora do limite de 2 unidades.
9. **Arquitetura.** Scripts clássicos com espaço de nomes em `window` em vez de módulos ES, para o `index.html` abrir por `file://`. Arquivos a mais: `src/capy.js` (API), `src/capy.css`, `src/fundos.js` (os fundos em data URI, porque o Chrome não aceita textura WebGL de imagem aberta por `file://`), `tools/test_machine.mjs`, `folhas.py`, `tremor.py`, `pintado.py`, `fundos.py`. Canais de evento a mais em `capy.on`: `corpo-fim`, `ciclo`, `troca`, `rosto-reacao`, `fila`, `diretor`, `entrada`.
10. **Diretor.** A janela de 300 ms vale para eventos proativos; uma resposta direta dispara na hora e descarta os proativos pendentes da janela. Entre duas respostas diretas, a mais nova passa pelas regras de ponto de corte e fila da máquina, onde substitui a anterior quando tem prioridade igual ou maior.
11. **Mundo pintado.** Pálpebra desenhada em vetor (escala de fechamento e recorte no olho). Olho, nariz, lápis e boca mantêm a base nítida sob as pinceladas, sem pincelada larga. Traços finos (boca, dedos, narinas, sobrancelha) viram pinceladas de detalhe ao longo do traço. A camada de luz usa a direção do sol da cena `estudo` também no foco.
12. **Cenário.** Acrescentei uma folha de vitória-régia na água, onde ela pisa, nas duas cenas (objeto de cena). Horizonte em 0,52 e 0,56 da altura (retrato), em vez de 0,56 e 0,60 do `scene_char.py` (paisagem).
13. **Balão.** Duração limitada a 8 s, porque 4 s mais 60 ms por caractere passa de 8 s com mais de 66 caracteres e a regra 9.3 proíbe isso.
14. **Medida do focinho (A01).** Com os números do plano, o focinho (48) dividido pela cabeça (x 140 a 226) dá 0,56, não os 62% do texto. Medi o trecho claro contínuo na linha y 122 da cabeça, da frente para trás, sobre 89 unidades (nuca x 140 até a frente do nariz x 229).
15. **Divergência entre `.md` e JSON.** Em `greet`, o `.md` fala em 380 ms e o JSON tem a chave de `body` em 360; usei o JSON.
16. **Avatar.** Em tamanhos menores que 260 px os clipes de corpo não rodam; só rosto e orelhas reagem (seção 2.7).

## 4. v2 e v3 lado a lado (`out/sheets/v2-v3.png`)

- Silhueta: a v2 era uma elipse com um lápis de 46 unidades em pé (lia como chifre). A v3 tem garupa reta e alta, dorso que desce até o ombro, peito cheio, cabeça levada para a frente em linha com o dorso e lápis de 30 unidades deitado sobre a cabeça, atrás da orelha.
- Cabeça: na v2, retângulo encostado no tronco com um quadrado claro colado. Na v3, crânio fundido ao ombro por uma massa de pescoço; caixa do focinho que avança, marrom em cima (ponte do nariz) e clara embaixo, com a parte clara descendo pela garganta até o peito; nariz em faixa que dobra o canto de cima, com narinas em fenda.
- Rosto: olho de raio 3,6 com pálpebra animável e cílio quando fecha, sobrancelha curta, boca junto à base do focinho com seis variantes; 12 expressões.
- Corpo: pernas traseiras mais grossas que as dianteiras, pé com três dedos, patas recolhidas para as poses deitadas; coxa como massa aberta ligada ao contorno; faixa de luz no dorso e no crânio.
- 28 px: a v2 vira mancha com risca amarela; a v3 mostra olho, nariz e lápis em duas cores.

## 5. O que ficou por fazer

1. Crítico independente nos três portões: A02, A17, A18, A19, A20.
2. Nível 2 do cenário (Kuwahara anisotrópico) e reflexo da capivara na água: não feitos.
3. Luz da camada pintada por cena (hoje a do entardecer vale também à noite).
4. Na passagem para deitada (`fall-asleep`) e de volta (`wake`), as pernas somem e aparecem por opacidade e ficam translúcidas por cerca de 400 ms.
5. Em `deadline-nudge` a pata erguida aparece pouco.
6. Teste de desempenho em aparelho real e no Safari; nenhum `.riv` gerado; Rive CLI não testado.
7. As decisões da seção 11.3 do plano continuam com o usuário.
