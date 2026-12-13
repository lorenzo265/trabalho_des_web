# Pesquisa: branding e animação com IA e código (benchmark)

Data da pesquisa: 11 de dezembro de 2026. Versão completa, com links, no documento "Branding e animação com IA e código: benchmark" (https://claude.ai/artifact/Jvb5wDL6ZBSsQxBt8DTpWU). Esta cópia é para os agentes lerem.

Alvo assumido: app web (EduMind, React, PWA). Se o alvo for mobile nativo, a Rive cobre Flutter e React Native, mas cada runtime precisa de verificação.

## Conclusão em uma frase

O caminho com melhor encaixe é híbrido: capivara em SVG escrito por código, com partes nomeadas; animação por máquina de estados ligada aos eventos do app (Rive no produto, SVG animado no protótipo); estilo Monet aplicado por shader sobre o cenário e por textura de pinceladas presa ao corpo da capivara (hipótese a testar); modelos de imagem só para explorar poses; vídeo gerado só para divulgação.

## Escolha por camada

| Camada | Usar | Reserva |
|---|---|---|
| Descoberta de poses | Modelo de imagem com referência (Nano Banana Pro, FLUX.2) | Midjourney V7 com Omni Reference |
| Arte final | SVG por código, paleta fixa | Recraft V4 Vector / Styles SVG |
| Animação ligada ao app | Rive (state machine + data binding); protótipo em SVG animado | dotLottie com state machines |
| Monet em movimento | Kuwahara anisotrópico em WebGL no cenário; textura de pinceladas presa ao corpo na capivara | Quadros pré-pintados com `painterly.py` |
| Vídeo IA | Só divulgação e estudo de tempo de movimento | Wan 2.2 local (exige GPU) |
| Orquestração | Planejador, construtor, crítico em contexto limpo, correção | Rive CLI, Lottie Creator MCP, ComfyUI MCP |

## Imagem e consistência do personagem

| Tecnologia | Forte | Fraco | Encaixe |
|---|---|---|---|
| Nano Banana Pro e 2 | Até 14 referências, até 5 personagens | Consistência razoável para 1 ou 2 personagens principais; testar com as nossas referências | Forte para explorar poses |
| Midjourney V7 Omni Reference | `--oref` com peso `--ow`; combina com estilo e moodboard | Dobro de GPU; sem inpainting e outpainting | Médio |
| FLUX.2 | Até 10 referências; pesos abertos no [dev]; API | Uso comercial do [dev] pede licença da BFL | Forte para pipeline automatizado |
| Ideogram Character | Uma imagem de referência basta; 4.5 usa de 1 a 5 | Pode não igualar LoRA bem treinado | Médio |
| LoRA / Firefly Custom Models | Fidelidade máxima; Firefly treina com 10 a 30 imagens, privado, uso comercial | Preparar e treinar; Firefly em beta (500 créditos para treinar, 20 por imagem) | Fraco agora; depois de congelar o desenho |
| GPT Image (†) | Edição por conversa, texto na imagem | Personagem recorrente é difícil; identidade deriva a cada edição | Fraco para consistência |

(†) veio de busca anterior, sem link guardado.

Fluxo que as fontes repetem: aprovar uma imagem-mestra, montar uma ficha de referência, reaproveitar o mesmo parágrafo de identidade, conferir cada saída, testar nos tamanhos reais, usar uma ferramenta por personagem.

## Vetor e SVG

| Tecnologia | Forte | Fraco | Encaixe |
|---|---|---|---|
| Recraft V4 / V4.1 Vector | SVG nativo, cores RGB definidas no pedido | Partes nem sempre vêm separadas como o rig precisa (não verificado) | Médio |
| Recraft V4 Styles SVG | Estilo reutilizável a partir de 1 a 10 imagens; cita mascotes | Depende da ficha-mestra | Forte para séries e adesivos |
| OmniSVG (pesquisa) | SVG de ícones a personagens, com personagem de referência | Benchmark dos próprios autores; não testado | Fraco agora |
| Lovart | Agente com Brand Kit, exporta SVG | Fechado; fontes em parte patrocinadas | Fraco para animação |
| Ideogram Vector, Illustrator Text to Vector (†) | Vetor nativo | Menos controle de marca | Fraco |
| Image Trace, Vectorizer.AI (†) | Converte PNG em curvas | Caminhos soltos, ruins para animar por partes | Fraco |
| SVG escrito por agente | Controle total das partes, nomes e paleta; confere por renderização | Primitivas dão desenho simples; a capivara v2 parece esboço | Forte para rig e animação |

## Animação 2D interativa

| Tecnologia | Forte | Fraco | Encaixe |
|---|---|---|---|
| Rive | State machine com entradas e gatilhos, data binding, ossos e restrições; um arquivo para web, apps e engines | Rig no editor ou no CLI; fonte com interesse próprio | Forte, alvo de produção |
| Rive CLI (agentes) | Linguagem de texto que agentes escrevem; sem conta para começar | Formato novo; validar no runtime web | Forte para o sandbox |
| Rive MCP oficial | Cria view models e máquinas grandes | Só no editor desktop Windows e macOS | Médio |
| MCPs de terceiros para Rive | Geram `.riv` do zero; um promete rig a partir de PNG | Projetos pequenos; Polymation exige licença comercial | Fraco como dependência |
| dotLottie / Lottie Creator 2.0 | Motion Copilot, state machines, Motion Tokens, MCP para Claude; dotLottie cerca de 80% menor que JSON | Pensado para camadas; sem ossos e malhas entre os recursos listados | Médio, plano B |
| Spine, DragonBones | Ossos, malhas, pesos, IK; foco em jogos | Sem editor de state machine; integração web pede código | Médio |
| SVG animado por código | Qualquer navegador; agente escreve e testa | CSS e SMIL só fazem transformação rígida; deformação orgânica exige mexer nos caminhos | Forte para o protótipo |
| Pesquisas (Keyframer, Decomate, Vector Prism, VAnim) | Animação sai melhor com SVG dividido em grupos semânticos | Keyframer pede SVG bem estruturado; código longo estoura tokens | Confirma nomear cada parte |
| Meta Animated Drawings | Rig automático de desenhos; extensão para quadrúpedes | Nasceu para figuras humanas de crianças | Fraco |
| Sprite sheets por IA | Ciclos de caminhada em minutos | Pixel art e jogos; consistência entre quadros é o ponto crítico | Fraco |

## Vídeo com IA

| Tecnologia | Forte | Fraco | Encaixe |
|---|---|---|---|
| Veo 3.1 | 4, 6 ou 8 s por passada; referência por imagens; áudio nativo | Clipes curtos; custo por segundo | Médio, trailer |
| Kling 3.0 | Até 15 s, até 6 tomadas; Motion Control copia movimento de vídeo de referência | Varia por plano | Médio, estudo de movimento |
| Runway Gen-4.5 | Direção de câmera e ação por prompt | 2 a 10 s, 720p | Fraco para o app |
| Seedance 2.0 | Narrativa com personagem consistente por referência | Fonte é agregador que vende vídeo | Médio |
| Wan 2.2 | Apache 2.0, ComfyUI, LoRA | 14B em 720p sem quantização pede GPU de 48 GB; o sandbox não tem GPU | Médio com GPU |
| Sora | Era a referência de realismo | Encerrado: a OpenAI anunciou em 24/03/2026 o fim do app e da API | Fora |
| Runway Aleph | Reestilizava vídeo | Aposentado em 30/07/2026 | Fora |

Fundo transparente: MP4 não tem canal alfa; WebM (VP8/VP9) tem. Um serviço de recorte afirma que o WebM transparente aparece no Chrome, Edge e Firefox e que o Safari mostra fundo preto; precisa de teste nosso. Por isso vídeo não serve como a capivara dentro do app.

## Estilo Monet em movimento

Filtros pictóricos como o Kuwahara tremem quando algo se mexe. O `painterly.py` pinta quadro a quadro e teria o mesmo problema.

| Técnica | Coerência entre quadros | Custo | Encaixe |
|---|---|---|---|
| Kuwahara anisotrópico em GPU (Kyprianidis, Kang, Döllner 2009) | Coerência temporal excelente sem estimar movimento, em tempo real | Passe mais pesado | Forte para o cenário |
| Kuwahara com reprojeção temporal (Codrops, dez. 2026) | Cerca de 85% da cor vem do quadro anterior; movimento fica numa camada de pinceladas à parte | Só cena estática: objeto em movimento deixa rastro; exige profundidade; 14 fps em GPU integrada a 720p; celular com Adreno 610 perdeu o contexto WebGL; níveis de qualidade que não voltam a subir; pinceladas paradas com movimento reduzido | Forte para o cenário; fraco para a capivara andando |
| Kuwahara como único pós-processamento (Susurrus, Maxime Heckel) | Cena 3D pintada ao vivo | Exige cena 3D | Médio, abre a porta de uma capivara 3D |
| Pinceladas por partículas (Meier 1996, brush-renderer) | Pinceladas são partículas presas aos objetos | Código próprio | Médio, pista para a capivara |
| Quadros pré-pintados com `painterly.py` | Controle total | Tremem se a semente mudar; arquivos grandes; sem reagir a eventos | Bom para fundos e capas |
| Vídeo para vídeo (Luma Modify via Krea) | Repinta um clipe com "óleo" mantendo movimento | Plano pago; 5 s em 720p custa cerca de 1.296 unidades | Fraco para o app |

Estratégia de duas camadas: o cenário do universo de estudo recebe o filtro em tempo real (câmera quase parada). A capivara leva uma textura de pinceladas presa ao próprio corpo, que acompanha cada osso, em vez de um filtro de tela. A segunda parte é hipótese e precisa de teste.

## Agentes e orquestração

| Ferramenta | O que faz | Limite | Encaixe |
|---|---|---|---|
| Rive CLI | Escreve, confere e exporta arquivos Rive em texto | Formato novo | Forte |
| Lottie Creator MCP | Cria e itera animações por linguagem natural | Dentro do editor web | Médio |
| Comfy MCP, comfyui-mcp | Monta e roda fluxos ComfyUI, lote e varredura | Exige ComfyUI e GPU | Médio |
| Lovart | Agente de design com Brand Kit | Fechado | Fraco |
| Figma MCP | Lê componentes e escreve no canvas | Indisponível nesta sessão | Fora |
| Revisão por vários agentes (Adobe Research) (†) | Agente crítico avalia o desenho de outro | Pesquisa | Padrão a copiar |

Padrão de trabalho: planejador define e não implementa; construtor gera SVG, rig e animações e renderiza quadros; crítico em contexto limpo avalia contra os critérios; construtor corrige e repete. O ambiente tem o agente `estudio-design-ia:critico-independente` (avalia peças contra um MARCA.md, com nota e prioridades).

## Comparação cruzada (notas de julgamento, sem teste)

| Caminho | Desenho consistente | Reage ao app | Monet em movimento | Controle por agente | Peso e custo | Risco |
|---|---|---|---|---|---|---|
| A. SVG por código, Rive e shader no cenário | Forte | Forte | Médio | Forte | Forte | Desenho ainda simples; textura presa ao corpo é hipótese |
| B. Modelo de imagem e sprites | Médio | Fraco | Médio | Médio | Fraco | Deriva entre quadros |
| C. Vídeo IA | Médio | Fraco | Médio | Fraco | Fraco | Sem alfa nativo, sem estados |
| D. Lottie Creator com Motion Copilot | Forte | Forte | Médio | Médio | Forte | Rig mais fraco; uma plataforma só |
| E. Capivara 3D com Kuwahara e reprojeção | Forte | Forte | Forte | Médio | Médio | Não pesquisado a fundo; exige modelagem 3D |

## O que ficou de fora

- Capivara 3D (Blender, Three.js, geradores de modelo 3D): a pintura em tempo real que li funciona melhor com profundidade. Vale uma segunda rodada e um teste curto.
- Live2D e rigs de malha a partir de camadas.
- Editores 2D de mercado (Animate, Moho, Toon Boom, Cavalry).
- Runtimes gráficos próprios (PixiJS, Phaser, Godot Web).
- Pipelines de difusão animada (AnimateDiff, ControlNet, IP-Adapter): exigem GPU.
- Pika, Hailuo, Vidu, LTX-2, HunyuanVideo: listados nas fontes, não comparados.
- Voz e som da mascote.
- Direitos autorais e termos de uso comercial de cada ferramenta: ler antes de registrar a marca.
- App nativo.

## Limites

Li trechos de resultados de busca; abri a página inteira só do artigo do Codrops. Preços e limites mudam. Muitas fontes pertencem a quem vende o que compara. Nenhuma ferramenta foi testada. Notas Forte, Médio e Fraco são julgamento.
