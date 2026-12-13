# Régia, a capivara do EduMind (v3): protótipo

Execução do plano `agentes/03_plano_fable.md` e `agentes/plano.json`. Relatório completo, critério por critério: `relatorio_opus.md`.

## Como abrir

- `index.html`: protótipo com painel de testes. Abre por `file://`, sem servidor e sem rede.
  Parâmetros: `?semente=1&relogio=manual&mundo=pintado&reduzido=1&tema=escuro&tamanho=44&cena=estudo`. `?fatia=1` mostra só a fatia vertical (3 eventos).
- `dist/capivara.html`: o mesmo protótipo num arquivo só (CSS, JS, dados e fundos embutidos).
- `regia-v3.svg`: a v3 parada, mundo plano, uma `<g id="capy-PARTE" data-pivot="x,y">` por parte.

API no console: `capy.send('goal.done')`, `capy.set('isStudying', true)`, `capy.fire('greet')`, `capy.on('*', console.log)`, `capy.state()`, `capy.clock('manual'); capy.tick(16.667)`, `capy.seek('celebrate', 460)`, `capy.freeze(true)`, `capy.debug.pose()`, `capy.debug.manifest()`.

## Pastas

```
index.html, dist/capivara.html, regia-v3.svg, MARCA.md (seção 2 do plano, literal), relatorio_opus.md
data/plano.json          cópia do plano (fonte dos clipes, eventos e regras)
src/data.js              plano.json compactado (gerado)          src/fundos.js   fundos em data URI (gerado)
src/rig.js               partes, pivôs, caminhos, expressões     src/machine.js  relógio, curvas, camadas, misturas, fila
src/director.js          mapa de eventos e regras de sossego     src/capy.js     API, palco, laço de quadros
src/render-svg.js        mundo plano                             src/render-paint.js  mundo pintado (pinceladas presas)
src/scene-gl.js          cenário WebGL nível 1 e reserva R3      src/bubble.js, src/panel.js, src/capy.css
assets/bg/               estudo.jpg (85 KB) e foco.jpg (79 KB), pintados com gen/painterly.py
tools/                   build.mjs, test_machine.mjs, folhas.py, silhouette.py, shots.py, tremor.py, pintado.py, fundos.py, measure.py, roteiros/
out/sheets/              v2-v3, ficha, poses, silhueta, avatar, pintado, reserva-r3, contato-<clipe> (31)
out/video/               24 GIFs (clipes de corpo), pintado-studying.mp4, to-painted-transicao.mp4, to-flat-transicao.mp4
out/frames/<clipe>/      quadros PNG de cada folha de contato
out/report.json          aceite automático; out/tremor.json; out/silhouette.json; out/critica-1..3.md
```

## Como rodar

```
node tools/build.mjs              # src/data.js, src/fundos.js e dist/capivara.html
node tools/test_machine.mjs       # 14 testes do motor
python3 tools/folhas.py           # folhas da T01
python3 tools/shots.py contato    # folhas de contato de todos os clipes;  shots.py gif  -> GIFs
python3 tools/tremor.py           # A06 (e o vídeo de 4 s do pintado)
python3 tools/measure.py          # A01 e A03 a A16 -> out/report.json
python3 tools/fundos.py estudo    # repinta um fundo (cerca de 40 s)
```

## Resultado do aceite automático (rodada do zero)

Todos passaram: A01, A03, A04, A05, A06, A07, A08, A09, A10, A11, A12, A13, A14, A15, A16. Os números estão em `relatorio_opus.md` e `out/report.json`. A02 e A17 a A20 dependem do crítico independente, que **não foi chamado** (sem ferramenta Agent nesta sessão).

## Tradução para o Rive

O diretor continua em JavaScript no app; a máquina vira uma state machine do Rive com as mesmas entradas.

| Camada no protótipo | No Rive | Estados |
|---|---|---|
| `mundo` | Layer "mundo" (só as camadas de render e a máscara do cenário) | `world-flat`, `world-to-painted`, `world-painted`, `world-to-flat` |
| `corpo` | Layer "corpo", estados de animação com mistura (blend) por transição | 8 loops (`idle`, `studying`, `reading`, `thinking`, `sleeping`, `focus`, `carrying`, `offline`) e 16 `act-<clipe>` |
| `rosto` | Layer "rosto"; expressões como estados de uma animação de pose com crossfade de 120 ms | `face-<expressão>` (12) |
| `aderecos` | Visibilidade por clipe (keys de opacidade dentro de cada animação) | `prop-none`, `prop-book`, `prop-stack`, `prop-zzz`, `prop-thought`, `prop-confetti`, `prop-mark` |
| `micro` | Layer aditiva "micro" (blend aditivo) | `micro-off`, `micro-blink`, `micro-ear-flick`, `micro-look-around`, `micro-sniff`, `micro-pencil-tuck` |

| Tipo | Entradas (mesmos nomes) |
|---|---|
| Booleano | `isPainted`, `isStudying`, `isFocus`, `isThinking`, `isAsleep`, `isOffline`, `isReading`, `isCarrying`, `isQuiet`, `isNight`, `reducedMotion` |
| Número | `energy`, `urgency`, `streakDays`, `celebrateLevel`, `idleVariant`, `lookX` |
| Gatilho | `greet`, `startle`, `celebrate`, `confuse`, `nod`, `shrug`, `perk`, `nudge`, `offer`, `present`, `yawn`, `sleep`, `wake`, `tap`, `carryIn`, `idleTick` |

Notas para o Rive: o estado base é o primeiro verdadeiro de `focus, studying, thinking, sleeping, offline, reading, carrying, idle` (condições em cascata). O ponto de corte de cada clipe (`ponto_de_corte_ms`) vira "exit time" da transição de interrupção. A mistura mínima que evita saltos (ver relatório) deve virar duração de transição por par de estados. A pálpebra usa `esc_y` como fração de fechamento: no Rive, um bone com escala vertical e uma máscara no disco do olho. As pinceladas do mundo pintado não têm equivalente direto no Rive; ficam como imagens por parte (o mesmo esquema de sprites do `render-paint.js`). Nenhum `.riv` foi gerado.

## Pendências principais

1. Crítico independente para A02, A17, A18, A19 e A20 (e para os portões T02, T05 e T14).
2. Kuwahara (nível 2 do cenário), reflexo da capivara na água e luz da cena por fundo: não feitos.
3. Teste em aparelho real (o sandbox não tem GPU).
4. Decisões do usuário listadas na seção 11.3 do plano (nome, Rive, ilustrador, limites de inatividade).
