# Plano: a capivara do EduMind (v3), a marca dela e as animações

Planejador: Fable 5.2. Data: 11 de dezembro de 2026. Executor: uma sessão do Opus, sem acesso a esta conversa.

Este documento se basta. Os dados que o código usa estão em `/home/claude/moodboard/agentes/plano.json`, com os mesmos ids. Quando o texto e o JSON divergirem em um número, vale o JSON e a divergência deve ser anotada no README da entrega.

Como ler:

- Unidades de desenho: tela de 260 por 210, a mesma de `chars.py`. Origem no canto de cima à esquerda, y para baixo. A capivara olha para a direita. O chão fica em y = 188.
- Rotação em graus, positiva no sentido horário (cabeça com rotação positiva olha para baixo). Tempo em milissegundos.
- `x`, `y`, `rot`, `esc_x`, `esc_y` e `alpha` dos quadros-chave são relativos à pose de repouso da parte e aplicados no pivô da parte.
- "Suposição" marca o que não existe no código do app hoje.
- Nenhum arquivo lido trazia texto dirigido ao planejador. Nada foi ignorado por esse motivo.

Decisões que estavam em aberto e ficam tomadas aqui (justificativas na seção 2):

| Questão | Decisão |
|---|---|
| Nome | Régia |
| Ela fala? | Sim, só por texto: balão de até 2 linhas de 60 caracteres. Sem áudio. |
| Voz | Calma, factual, com o vocabulário do app. Fato primeiro, convite depois. |
| Onde vive | Em todo o app, em três intensidades: corpo inteiro (universo de estudo, modo foco, capas, estados vazios), busto (Início, lembretes, novidades, Proposta) e avatar de 28 px (Tutor). Não entra em notificações do sistema, que o PoC não tem. |
| Caminho técnico | Caminho A da pesquisa, com um ajuste: a capivara pintada é desenhada em Canvas 2D com sprites por parte, e não em SVG, para caber em 60 quadros por segundo. |

---

## 1. Diagnóstico da capivara v2

Fontes: `chars.py` (funções `cabeca_capi`, `corpo_capi`), `capi_v2.png`, `poses_prev.png`, `exp_prev.png` e as cenas em `mascote/v2/`.

| # | Onde | O que se vê na v2 | Por que parece esboço | O que muda na v3 |
|---|---|---|---|---|
| 1 | Silhueta | O lápis mede 46 unidades e a cabeça 64. Em preto, o lápis vira um chifre. | O traço mais forte do contorno não é do animal. | Lápis com 30 por 5,5, a −24 graus, nunca maior que o focinho (48). |
| 2 | Silhueta | Tronco é uma elipse de 132 por 70; a garupa é redonda. | Capivara tem garupa reta e alta e dorso que desce até o ombro. A elipse lê como urso ou hamster. | Tronco em um caminho único de curvas: garupa reta de x 42 a 70, ponto mais alto em y 96, ombro em y 102, peito cheio. |
| 3 | Junção | Cabeça é um retângulo arredondado encostado no tronco, com degrau visível no ombro. | Parece peça colada. Ao girar a cabeça, a costura abre. | Massa de pescoço que funde crânio e ombro; a cabeça gira em um pivô (150, 118) coberto pelo tronco. |
| 4 | Focinho | Quadrado claro de 38 por 38 sobreposto ao crânio, com borda dura em todos os lados. | Lê como adesivo, não como volume. | Caixa do focinho de 48 por 46 que avança para fora do crânio, frente quase vertical, cantos de raio 12 em cima e 15 embaixo. A cor clara se liga à barriga pela garganta. |
| 5 | Nariz | Elipse de 15 por 11 no canto. | Nariz redondo no canto é de urso ou de boi. | Faixa escura que dobra o canto de cima (x 206 a 228, y 86 a 99), com duas narinas em fenda. |
| 6 | Olho | Disco de raio 4,2 sem pálpebra; as expressões trocam o desenho do olho. | Não há estados intermediários, então não dá para animar. | Olho de raio 3,6 mais uma pálpebra superior animável (0 a 1) e uma sobrancelha curta opcional. |
| 7 | Boca | Traço de 11 unidades no meio do focinho. | Longe da borda, parece cicatriz. | Boca junto à base do focinho, com cinco variantes (flat, smile, open, o, wave). |
| 8 | Pernas | Quatro elipses iguais (9 a 11 por 17 a 19). | Parecem pinos; não há pé nem diferença entre frente e trás. | Traseira mais grossa (20 por 28), dianteira mais fina (15 por 26), três dedos marcados por dois traços de 1,4. Pose de pão com patas recolhidas. |
| 9 | Coxa | Círculo escuro de raio 24 com alpha 0,9. | Mancha solta sobre o tronco. | Forma de sombra aberta, ligada ao contorno do tronco por um arco. |
| 10 | Barriga | Elipse clara de 92 por 26 com borda dura. | Flutua dentro do corpo. | Faixa que acompanha a linha de baixo do tronco, com borda superior em três ondas. |
| 11 | Volume | Três tons chapados sem lógica de luz. | Tudo tem o mesmo peso visual. | Uma faixa de luz chapada no dorso e no topo do crânio (`#cf9263`), uma cor de linha (`#5e3b27`) só para detalhes internos. |
| 12 | Expressão | Só o rosto muda; orelha e corpo ficam parados. | A emoção não chega à silhueta, e em 28 px some. | Orelha com pivô, cabeça que inclina, tronco com squash e stretch. Cada emoção muda o contorno. |
| 13 | Proporção | Cabeça com 48% do comprimento do tronco, colada no alto. | Sem hierarquia entre cabeça e focinho. | Cabeça (crânio mais focinho) de x 140 a 226: 86 unidades para um tronco de 126. O focinho ocupa 62% da largura da cabeça do recorte de avatar. |
| 14 | Mundo pintado | Em `estudo.jpg` e `foco.jpg` ela vira uma mancha marrom; olho e boca somem. | As pinceladas são sorteadas sobre a imagem inteira e apagam os detalhes pequenos. | Pinceladas por parte, com camada de detalhe reservada para olho, nariz, lápis e borda (seção 7). |

O que fica da v2: a paleta de base, o lápis amarelo atrás da orelha, a vista de perfil, a tela de 260 por 210 e os quatro sinais da espécie (focinho quadrado e largo, narinas no alto, olho pequeno e alto, orelha pequena e recuada).

Teste de melhoria: a folha `v2-v3.png` (tarefa T01) põe as duas lado a lado em cor, em silhueta preta e em 28 px. O crítico precisa preferir a v3 nos três.

---

## 2. Branding da capivara

### 2.1 Nome

| Opção | Por quê | Contra |
|---|---|---|
| **Régia** (escolhida) | Vem da vitória-régia, planta aquática brasileira cuja folha flutua e aguenta peso, que é o papel de um tutor. Liga o Brasil ao mundo de lagos e reflexos da direção visual sem citar obra alguma. Duas sílabas, fácil de falar ("a Régia avisou"). Guarda uma "vitória" para as comemorações. | "Régia" também quer dizer "real", o oposto da humildade dela; usar como humor leve, nunca com coroa. |
| Taboa | Planta das margens onde a capivara vive; soa como tabuada. Sem acento. | Pode ser lida como "tábua". Menos calorosa. |
| Garoa | Chuva fina, clima de estudar perto da janela. | Regional (São Paulo) e sem ligação com o animal. |
| Aguapé | Planta flutuante de nome tupi, com "água" dentro. | "A Aguapé" trava a fala. |
| Tuca | Apelido brasileiro curto e afetuoso. | Genérico, sem história. |

Não foi feita busca de marca registrada nem de mascotes com o mesmo nome. Ver seção 11.

### 2.2 Personalidade

1. Calma. Nada a apressa, e isso baixa a ansiedade de quem estuda.
2. Atenta. Percebe o que mudou e aponta, sem comentar o que o aluno deixou de fazer.
3. Companheira. Estuda junto em vez de vigiar.
4. Bem-humorada na medida. O humor vem da situação (uma capivara medindo o lago com régua), nunca de piada com o aluno.
5. Honesta. Diz o que sabe com os números do app e admite quando algo falhou.

Relação com o Tutor: a Régia é o rosto do Tutor. As respostas longas continuam sendo do Tutor no chat, com o avatar dela ao lado. O balão dela só resume um fato ou faz um convite.

### 2.3 Tom de voz dos textos

- Até 2 linhas, até 60 caracteres por linha.
- Vocabulário do app (`CONTEXT.md`): "a fazer", "aguardando nota", "venceu há 2 dias", "Proposta", "Plano de estudos", "Entregue fora do LEX". Nunca "pendente", "vencido" sem os dias, "sugestão".
- Fato primeiro, convite depois. Trata por "você". Primeira pessoa só quando ela age.
- No máximo um ponto de exclamação, e só em comemoração grande. Sem emoji, sem gíria forçada, sem bordão.

| Situação | Ela diz | Ela não diz |
|---|---|---|
| Trabalho que venceu há 2 dias | "Venceu há 2 dias. Quer encaixar no plano?" | "Você perdeu o prazo." |
| Nota lançada | "Saiu nota de Cálculo." | "Que pena" ou "Arrasou". |
| Proposta recusada | (nenhum texto, só o gesto) | "Tem certeza?" |
| Madrugada | "Já é tarde. Eu fico aqui se você continuar." | "Vá dormir." |
| Todas as metas feitas | "Metas de hoje: todas feitas." | "Você é incrível!!!" |
| Erro de rede | "Não consegui salvar. Sua conexão caiu?" | "Erro 500." |

### 2.4 Sempre e Nunca

Sempre:

- Focinho em caixa, nariz escuro no canto de cima, olho pequeno e alto, orelha pequena e recuada.
- Lápis amarelo atrás da orelha, com até 30 unidades.
- No mundo plano: cor chapada da paleta fixa, sem degradê e sem contorno preto.
- No mundo pintado: pinceladas presas ao corpo, sombra fria, luz da cena.
- Reage ao que o aluno fez, volta ao repouso e se cala.
- Aceita "Agora não" com a mesma simpatia de um "Confirmar".
- Tem versão parada de cada reação, para movimento reduzido.

Nunca:

- Olhar de reprovação, sobrancelha brava, braços cruzados, choro ou tristeza por causa do aluno.
- Cobrar sequência quebrada, contar dias perdidos, mostrar decepção.
- Comentar uma nota como boa ou ruim. Ela informa e mostra a conta.
- Interromper cronômetro, modo foco, digitação ou diálogo aberto.
- Tremer, piscar em vermelho ou pular em looping para chamar atenção.
- Falar por áudio, mandar dormir, dar ordem.
- Usar roupa, óculos, capelo, cachecol ou qualquer adereço além do lápis e dos objetos de cena.

### 2.5 Paleta

| id | Hex | Uso |
|---|---|---|
| `pelo` | `#b8794d` | Tronco, crânio, pernas próximas |
| `pelo-claro` | `#dcaa7a` | Focinho e barriga |
| `pelo-sombra` | `#a96d45` | Coxa, pernas distantes, orelha distante |
| `pelo-luz` | `#cf9263` | Faixa de luz no dorso e no topo do crânio (nova) |
| `linha` | `#5e3b27` | Boca, dedos, sobrancelha, narinas; nunca contorno geral (nova) |
| `nariz` | `#3b2a22` | Faixa do nariz |
| `olho` | `#2a1d1a` | Olho e arco do olho feliz |
| `brilho` | `#fffdf7` | Brilho do olho, branco do olho surpreso |
| `bochecha` | `#e8836f` | Bochecha com alpha 0,5; interior da boca |
| `orelha-dentro` | `#c98b6a` | Interior da orelha |
| `lapis` | `#f2c340` | Corpo do lápis; único amarelo vivo do personagem |
| `lapis-madeira`, `lapis-grafite`, `lapis-metal`, `lapis-borracha` | `#ecd2ab`, `#33302e`, `#c9c9d2`, `#ec7f8a` | Partes do lápis |
| `pintado-sombra-fria` | `#6f5f9e` | Só no pintado: 35% de mistura nas pinceladas do lado oposto ao sol |
| `pintado-luz-quente` | `#f6d98a` | Só no pintado: luz do lado do sol e do livro no foco |
| `balao-fundo`, `balao-texto` | `#fbfaf6`, `#232a4f` | Balão no tema claro; contraste medido 13,27 para 1 |
| `balao-fundo-noite`, `balao-texto-noite` | `#1d2650`, `#ecebf8` | Balão no tema escuro e no foco; contraste medido 12,32 para 1 |

As seis primeiras cores de base são as da v2. As cores do balão vêm das paletas do moodboard (`lib.py`, chaves `nevoa` e `lago`). Contrastes medidos nesta sessão: olho sobre pelo 4,56; nariz sobre pelo-claro 6,54; pelo sobre o fundo de avatar antigo `#e8dfd0` 2,70 (insuficiente); pelo sobre `#fbfaf6` 3,42; pelo sobre `#131937` 4,81. Por isso o fundo do avatar passa a ser `#fbfaf6` no tema claro e `#131937` no escuro.

### 2.6 Construção da silhueta

| Sinal | Medida |
|---|---|
| Focinho em caixa | 48 por 46, de x 178 a 226 e y 88 a 134; frente quase vertical |
| Nariz | Faixa de x 206 a 228, y 86 a 99, dobrando o canto de cima |
| Olho | Raio 3,6, centro em (176, 94): terço de cima da cabeça, recuado |
| Orelha | 7 por 6, base em (152, 80), inclinada −20 graus |
| Dorso | Ponto mais alto na garupa (y 96 em x 70), descendo 6 unidades até o ombro |
| Garupa | Reta de x 42 a 70, sem rabo |
| Pernas | 28 de altura para um corpo de 84: um terço |
| Lápis | 30 por 5,5, a −24 graus, apoiado em (152, 82) |

Regras: nenhuma parte do corpo é círculo perfeito; cantos com raio de 8 a 16; o contorno externo tem no máximo 3 pontas agudas (duas orelhas e a ponta do lápis); espelhar para a esquerda é permitido, e o lápis troca de lado junto.

### 2.7 Tamanhos pequenos

| Tamanho | Recorte | Simplificações |
|---|---|---|
| 112 e 72 px | Busto: x 132 a 232, y 58 a 158 | Nenhuma |
| 44 px | Mesmo busto | Sem bochecha e sem brilho do nariz; boca com traço de 2,6 |
| 28 px | Mesmo busto | Sem bochecha, sem sobrancelha, sem narinas; olho com raio 4,6; lápis com traço mínimo de 2 px em duas cores (amarelo e borracha); boca com traço de 3 |
| Abaixo de 28 px | Só o focinho de frente: caixa clara, faixa do nariz, um ponto de olho | Uso em selos e favicon |

No avatar ela expressa só com rosto e orelha (expressões da seção 3). Clipes de corpo não rodam em 28 px.

### 2.8 O que evitar

- Olhos grandes e redondos vistos de frente, corpo em forma de gota, verde vivo, asas: lembram mascotes de aplicativos de idiomas e de bem-estar.
- Capivara com laranja na cabeça ou dentro de ofurô: é imagem de meme, não é dela. A laranja de `fisica.jpg` pode aparecer como objeto de cena, nunca como marca.
- Contorno preto grosso, degradê, sombra projetada dura, brilho de vidro.
- Boca aberta de frente com dentes; os incisivos não aparecem.
- Texto dentro do desenho, letras no lápis.
- Qualquer obra específica de Monet nas cenas: só pincelada, luz, reflexo e paleta.

---

## 3. Catálogo de poses e expressões

### 3.1 Expressões (camada `rosto`)

| id | Nome | Descrição visual | Quando usar |
|---|---|---|---|
| `neutral` | Neutra | Pálpebra 0,05, boca flat, orelha a 0 | Listas, cartões, avatar do Tutor |
| `happy` | Feliz | Olho em arco, boca smile, bochecha com alpha 0,7 | Meta ou tópico concluído, cumprimento |
| `happy-open` | Feliz de boca aberta | Olho em arco, boca open, orelhas a −12 | Só na comemoração grande |
| `soft-smile` | Sorriso leve | Olho aberto, boca smile com metade da curvatura | Confirmações; Proposta confirmada ou recusada |
| `focused` | Concentrada | Pálpebra 0,35, boca flat, sobrancelha reta com alpha 0,6 | Lendo, estudando, modo foco |
| `surprised` | Surpresa | Olho em escala 1,25 com branco visível, boca o, orelhas a −24 | Susto |
| `curious` | Curiosa | Olho em escala 1,12, orelhas a −16, cabeça a −8 | Novidades, pensando, Proposta aparecendo |
| `attentive` | Atenta | Olho aberto, boca flat, uma orelha a −14 | Prazo chegando; é atenção, não preocupação |
| `gentle` | Acolhedora | Pálpebra 0,2, smile leve, cabeça inclinada 8 | Prazo vencido, erro do aluno |
| `sleepy` | Sonolenta | Pálpebra 1 dormindo ou 0,45 acordada, orelha caída a 14 | Dormindo, madrugada |
| `yawn` | Bocejo | Pálpebra 1, boca open em escala 1,2 por 1,6 | Só dentro do clipe `yawn` |
| `confused` | Confusa | Boca wave, sobrancelha a −10, orelhas assimétricas | Erro de rede, ação inválida |

As seis da ficha v2 são `neutral`, `happy`, `focused`, `surprised`, `sleepy` e `confused`. Troca de expressão: crossfade de 120 ms.

### 3.2 Poses (base estática de cada estado e das capas)

| id | Nome | Descrição visual | Quando usar |
|---|---|---|---|
| `standing` | Em pé | Perfil para a direita, quatro patas no chão | Repouso, capas |
| `reading` | Lendo | Deitada em pão, cabeça a 13 graus, livro aberto à frente | Tela de estudo, leitura de material |
| `studying` | Estudando | Em pé, pata dianteira sobre o livro, lápis na página | Cronômetro ligado |
| `thinking` | Pensando | Cabeça a −8, olhar para cima, três pontos | Tutor preparando a resposta |
| `celebrating` | Comemorando | No ar, 26 unidades acima do chão, confete | Todas as metas, meta semanal |
| `sleeping` | Dormindo | Deitada, cabeça apoiada a 16 graus, dois Z | Sem uso por 8 minutos |
| `carrying` | Carregando livros | Andando com 3 livros no dorso | Envio de materiais, lista de disciplinas |
| `focus` | Modo foco | Deitada, 78% da escala na cena, luz quente do livro | Modo foco |
| `pointing` | Apontando | Pata dianteira a −30, cabeça voltada ao cartão | Lembretes de prazo |
| `offering` | Oferecendo o lápis | Corpo 2 unidades mais baixo, lápis 26 unidades à frente | Prazo vencido |
| `presenting` | Apresentando | Lápis apontado a 60 graus para o cartão | Proposta pendente |
| `waiting` | Esperando | Deitada, orelha caída | Sem conexão |
| `loaf` | Pão | Deitada, olho aberto, sem adereço | Estados vazios |
| `avatar-bust` | Busto | Recorte da cabeça | Avatar de 28 a 112 px |

As seis poses da ficha v2 são `reading`, `thinking`, `celebrating`, `sleeping`, `carrying` e `focus`.

---

## 4. Mapa evento para reação

Origem dos eventos: `Progress.tsx` (cronômetro, toasts "Sessão registrada"), `study.ts` (`goalsToday`, `goalsTodayDone`, `weeklyGoalMinutes`), `actions.ts` (`goal.update`, `topic.update`), `subjects.ts` (status `concluido`), `deadlines.ts` (`soon`, `tomorrow`, `today`, `overdue`, `stale`), `changes.ts` (tipos de novidade), `grades.ts` (status da projeção), `proposals.ts` (`pending`, `applied`, `rejected`, `expired`, `failed`), `PwaStatus.tsx` (faixa "Sem conexão", versão nova), `MaterialsTab.tsx`, `StudyPlan.tsx`, `StudyDiagnostic.tsx`, `Tutor.tsx` (teto diário).

Prioridade: 5 mundo e acordar; 4 resposta direta a uma ação do aluno; 3 novidade do sistema; 2 ambiente; 1 micro de repouso. "Int." diz se o evento pode interromper o clipe em curso. "Mín." é o intervalo mínimo entre duas reações ao mesmo evento. Tipos de entrada: G gatilho, B booleano, N número. Mundo: P plano, M pintado (Monet), A ambos. (S) marca suposição.

| Evento (`id`) | No app | Reação | Clipe | Entrada | Pri. | Int. | ms | Mundo | Mín. |
|---|---|---|---|---|---|---|---|---|---|
| `app.open` | Primeira carga do Início no dia | Cumprimenta uma vez | `greet` | G `greet` | 3 | não | 1400 | P | 6 h |
| `auth.login` | Login concluído | Mesmo cumprimento | `greet` | G `greet` | 3 | não | 1400 | P | 6 h |
| `timer.start` | Iniciar o cronômetro | Pega o lápis e estuda junto | `studying` | B `isStudying` | 4 | sim | loop 2400 | A | 0 |
| `timer.stop` | Parar e salvar | Guarda o lápis, acena | `nod` | B `isStudying`, G `nod` | 4 | sim | 700 | A | 0 |
| `timer.overlimit` | Cronômetro passou de 12 h | Estranha, sem culpar | `confused` | G `confuse` | 4 | não | 1500 | P | 60 s |
| `goal.done` | Meta do dia feita | Pulo pequeno | `celebrate-small` | N `celebrateLevel`=1, G `celebrate` | 4 | sim | 900 | A | 4 s |
| `goals.allDone` | Todas as metas de hoje feitas | Comemoração grande | `celebrate` | N `celebrateLevel`=2, G `celebrate` | 4 | sim | 1800 | A | 10 min |
| `topic.done` | Tópico concluído | Pulo pequeno | `celebrate-small` | N, G `celebrate` | 4 | sim | 900 | A | 4 s |
| `weekgoal.reached` | Meta semanal atingida | Comemoração grande | `celebrate` | N, G `celebrate` | 4 | sim | 1800 | A | 24 h |
| `streak.days` (S) | 3, 7, 14 ou 30 dias seguidos com Sessão de estudo | Comemoração só nos marcos | `celebrate` | N `streakDays`, G `celebrate` | 3 | não | 1800 | P | 24 h |
| `deadline.soon` | Lembrete: em breve ou amanhã | Aponta o cartão | `deadline-nudge` | N `urgency`=1 ou 2, G `nudge` | 3 | não | 1200 | P | 4 h |
| `deadline.today` | Lembrete: vence hoje | Aponta, sem intensificar | `deadline-nudge` | N `urgency`=3, G `nudge` | 3 | não | 1200 | P | 3 h |
| `deadline.overdue` | Trabalho a fazer que venceu há 1 a 7 dias | Oferece o lápis | `offer-help` | N `urgency`=4, G `offer` | 3 | não | 1600 | P | 24 h |
| `grade.posted` | Novidade `grade_posted` ou `grade_changed` | Ergue a cabeça, curiosa | `perk-up` | G `perk` | 3 | não | 800 | P | 30 s |
| `grade.goalReached` | Projeção virou `achieved` ou `final_ok` | Pulo pequeno | `celebrate-small` | N, G `celebrate` | 3 | não | 900 | P | 10 min |
| `changes.new` | Novidades após sincronizar (trabalho novo, aula remarcada, sala alterada e outras) | Uma reação para o lote | `perk-up` | G `perk` | 3 | não | 800 | P | 30 s |
| `changes.dueEarlier` | Prazo alterado para antes | Susto curto | `startle` | G `startle` | 3 | sim | 900 | P | 10 min |
| `sync.error` | Sincronização falhou | Dúvida | `confused` | G `confuse` | 3 | não | 1500 | P | 60 s |
| `proposal.pending` | Proposta do Tutor aparece | Aponta o lápis para o cartão | `present-proposal` | G `present` | 4 | não | 1100 | A | 8 s |
| `proposal.applied` | "Confirmar" | Aceno | `nod` | G `nod` | 4 | sim | 700 | A | 0 |
| `proposal.rejected` | "Agora não" | Tudo bem | `shrug-ok` | G `shrug` | 4 | sim | 900 | A | 0 |
| `proposal.failed` | Proposta `failed` ou `expired` ao confirmar | Dúvida | `confused` | G `confuse` | 4 | não | 1500 | A | 10 s |
| `tutor.thinking` | Pergunta enviada, resposta em stream | Pensa até a primeira palavra | `thinking` | B `isThinking` | 4 | sim | loop 3200 | A | 0 |
| `tutor.quotaExhausted` | Teto diário de IA atingido | Tudo bem | `shrug-ok` | G `shrug` | 3 | não | 900 | P | 24 h |
| `user.idle` (S) | 5 min sem interação | Boceja uma vez | `yawn` | G `yawn` | 2 | não | 1800 | P | 5 min |
| `user.idleLong` (S) | 8 min sem interação, sem cronômetro e sem foco | Adormece | `fall-asleep`, depois `sleeping` | G `sleep` | 2 | não | 2200 | P | 0 |
| `user.active` (S) | Primeira interação depois de dormir | Acorda sem susto | `wake` | G `wake` | 5 | sim | 1100 | A | 0 |
| `action.error` | Ação recusada (toast de erro, 4xx) | Dúvida curta | `confused` | G `confuse` | 4 | não | 1500 | A | 10 s |
| `network.error` | Falha de rede numa ação | Dúvida curta | `confused` | G `confuse` | 4 | não | 1500 | A | 10 s |
| `pwa.offline` | Faixa "Sem conexão" | Deita e espera | `offline-wait` | B `isOffline` | 2 | não | loop 4800 | A | 0 |
| `pwa.online` | Conexão voltou | Ergue a cabeça | `perk-up` | B `isOffline`, G `perk` | 2 | não | 800 | A | 30 s |
| `pwa.updateReady` | "Há uma versão nova do EduMind" | Ergue a cabeça uma vez | `perk-up` | G `perk` | 2 | não | 800 | P | 24 h |
| `study.enter` (S) | Entrar no universo de estudo | O mundo ganha tinta | `to-painted` | B `isPainted` | 5 | sim | 1400 | A | 0 |
| `study.exit` (S) | Sair do universo de estudo | A tinta recolhe | `to-flat` | B `isPainted` | 5 | sim | 900 | A | 0 |
| `focus.enter` (S) | Entrar no modo foco | Deita e só respira | `focus-breathe` | B `isPainted`, `isFocus`, `isQuiet` | 5 | sim | loop 6000 | M | 0 |
| `focus.exit` (S) | Sair do modo foco | Aceno e resumo do que esperou | `nod` | B `isFocus`, `isQuiet`, G `nod` | 5 | sim | 700 | M | 0 |
| `time.lateNight` (S) | Hora local entre 0h30 e 5h (2h a 5h para quem estuda à noite) | Boceja uma vez por noite | `yawn` | B `isNight`, N `energy`=30, G `yawn` | 2 | não | 1800 | A | 12 h |
| `materials.uploaded` | Envio de materiais concluído | Entra com os livros | `carry-in` | G `carryIn` | 4 | não | 2000 | P | 30 s |
| `plan.dayApplied` | "Levar para as metas do dia" | Aceno | `nod` | G `nod` | 4 | sim | 700 | P | 0 |
| `plan.adjusted` | Ajuste do plano adicionado | Aceno | `nod` | G `nod` | 4 | sim | 700 | P | 0 |
| `diagnostic.done` | Diagnóstico concluído | Pulo pequeno | `celebrate-small` | N, G `celebrate` | 4 | sim | 900 | P | 0 |
| `reading.start` (S) | Abrir um material sem cronômetro | Deita e lê junto | `reading` | B `isReading` | 2 | não | loop 4000 | A | 0 |
| `subjects.list` (S) | Lista de disciplinas, capas de semestre | Anda com os livros | `carrying` | B `isCarrying` | 1 | não | loop 1600 | A | 0 |
| `capy.tap` | Toque nela | Reage; dormindo, acorda | `tap-react` | G `tap` | 4 | sim | 600 | A | 0,8 s |

Movimento reduzido: cada clipe tem a versão parada no campo `movimento_reduzido` do JSON. A regra geral é trocar a expressão por 500 a 1500 ms, sem deslocamento maior que 2 unidades, sem loops e sem confete em queda. As transições de mundo viram crossfade de 200 ms.

Decisões de conduta embutidas no mapa:

- Nota: ela nunca reage ao valor. `grade.posted` é sempre `perk-up`. Só comemora quando a projeção passa a `achieved` ou `final_ok`. Em `impossible` e `final_fail` não há reação.
- Prazo: `deadline.today` usa o mesmo clipe de `deadline.soon`. A urgência muda o texto, não a agitação. `stale` (mais de 7 dias) não gera reação.
- Sequência: comemora marcos e não avisa quando quebra.
- Proposta `expired` sem ação do aluno: nenhuma reação.

### 4.1 Regras para não irritar

| Regra | Valor |
|---|---|
| Intervalo global entre reações proativas (prioridade 3 ou menor) | 8 s |
| Orçamento de reações proativas por sessão | 12 |
| Orçamento de balões proativos por sessão | 3 |
| Fim da sessão | 30 min sem interação |
| Comemoração grande | No máximo 1 a cada 10 min; a segunda vira `celebrate-small` |
| Janela de eventos simultâneos | 300 ms: vence a maior prioridade; em empate, a ação mais recente do aluno |
| Novidades em lote | Uma reação e um balão com a contagem ("3 novidades da faculdade.") |
| Fila | 1 item, validade de 1500 ms; depois disso o evento é descartado |
| Balão | 4 s mais 60 ms por caractere; fecha com toque ou Esc; `aria-live="polite"`; nunca rouba o foco |
| Posição | Nunca cobre botão, campo ou cartão; `pointer-events: none` fora do alvo de 44 px dela |

Modo silencioso (`isQuiet`): ligado enquanto `isStudying` ou `isFocus` estiverem ligados, por 4 s depois de cada tecla em um campo de texto, e enquanto houver diálogo aberto. Nele:

- Reações de prioridade 3 ou menor não tocam. Ficam em um resumo.
- Respostas diretas (prioridade 4) tocam só no rosto, sem pulo e sem balão.
- No modo foco, nem isso: só `focus-breathe` e `blink`.
- Ao sair (`timer.stop` ou `focus.exit`), um único balão resume: "Enquanto você estudava: 2 novidades."

Preferência do aluno (suposição, no Perfil): animada (padrão), calma (sem pulos e sem balões proativos), só o rosto, desligada.

---

## 5. Especificação da máquina de estados

### 5.1 Camadas

| Camada | O que controla | Estados |
|---|---|---|
| `mundo` | Plano ou pintado | `world-flat`, `world-to-painted`, `world-painted`, `world-to-flat` |
| `corpo` | Transformações das partes do corpo | 8 de loop (`idle`, `studying`, `reading`, `thinking`, `sleeping`, `focus`, `carrying`, `offline`) e 16 de execução única (`act-<clipe>`) |
| `rosto` | Pálpebra, boca, olho, sobrancelha, bochecha | `face-<expressão>` (12) |
| `aderecos` | Objetos de cena | `prop-none`, `prop-book`, `prop-stack`, `prop-zzz`, `prop-thought`, `prop-confetti`, `prop-mark` |
| `micro` | Vida de repouso, somada por cima do corpo | `micro-off`, `micro-blink`, `micro-ear-flick`, `micro-look-around`, `micro-sniff`, `micro-pencil-tuck` |

Composição: o corpo define a pose; o micro soma seus deltas às mesmas partes; o rosto aplica a expressão do clipe de corpo ativo (campo `expressao`), a menos que o clipe traga quadros-chave de rosto, que têm precedência; os adereços seguem o campo `adereco`.

### 5.2 Entradas (mesmos nomes no JavaScript e no Rive)

| Tipo | Entradas |
|---|---|
| Booleano | `isPainted`, `isStudying`, `isFocus`, `isThinking`, `isAsleep`, `isOffline`, `isReading`, `isCarrying`, `isQuiet`, `isNight`, `reducedMotion` |
| Número | `energy` (0 a 100), `urgency` (0 a 4), `streakDays`, `celebrateLevel` (1 ou 2), `idleVariant` (0 a 4), `lookX` (−1 a 1) |
| Gatilho | `greet`, `startle`, `celebrate`, `confuse`, `nod`, `shrug`, `perk`, `nudge`, `offer`, `present`, `yawn`, `sleep`, `wake`, `tap`, `carryIn`, `idleTick` |

### 5.3 Estado base e transições

O estado base do corpo é o primeiro verdadeiro desta lista: `focus` (`isFocus`), `studying` (`isStudying`), `thinking` (`isThinking`), `sleeping` (`isAsleep`), `offline` (`isOffline`), `reading` (`isReading`), `carrying` (`isCarrying`), `idle`. Consequência: com o cronômetro ligado ela nunca dorme.

| De | Para | Condição | Mistura (ms) |
|---|---|---|---|
| qualquer loop | outro loop | O estado base mudou | 240 a 400 (por destino, no JSON) |
| qualquer | `act-<clipe>` | Gatilho correspondente, aceito pelas regras de 5.4 | 60 a 160 |
| `act-<clipe>` | estado base | Fim do clipe | 220 |
| `idle` ou `offline` | `act-fall-asleep` | Gatilho `sleep` | 200 |
| `act-fall-asleep` | `sleeping` | Fim do clipe; o diretor liga `isAsleep` | 0 (as poses coincidem) |
| `sleeping` | `act-wake` | Gatilho `wake` | 0 |
| `world-flat` | `world-to-painted` | `isPainted` ligou | 0 |
| `world-painted` | `world-to-flat` | `isPainted` desligou | 0 |

A mistura interpola, para cada parte, do valor atual até o valor do quadro em t = 0 do clipe de destino, com curva `ease-in-out`. Trilha com um único quadro-chave vale como constante durante todo o clipe.

### 5.4 Prioridade e interrupção

1. Um gatilho só entra se a prioridade dele for maior ou igual à do clipe em curso e o evento tiver `interrompe = true`, ou se o corpo estiver em um loop.
2. Mesmo podendo interromper, espera o ponto de corte do clipe em curso (`ponto_de_corte_ms`, em geral o pouso ou o fim da antecipação). Assim ninguém é cortado no ar.
3. Se não entra, vai para a fila de 1 item por 1500 ms. Um evento de prioridade maior substitui o que estava na fila.
4. Transições de mundo (prioridade 5) rodam na camada `mundo` e não cortam o corpo; se o corpo estiver em execução única, a transição começa no ponto de corte.
5. `wake` interrompe qualquer coisa na camada do corpo, porque parte de `sleeping`.
6. Entradas booleanas nunca se perdem: mudam o estado base, que assume quando o clipe em curso terminar.

### 5.5 Repouso com variação controlada

O diretor sorteia e a máquina executa, o que mantém a máquina determinística e traduzível para o Rive (onde o sorteio continua no código do app).

| Micro | Intervalo | Peso |
|---|---|---|
| `blink` | 2,8 a 6,2 s; 15% de chance de piscada dupla (segunda após 220 ms) | sempre |
| `ear-flick` | sorteio a cada 9 a 22 s | 4 |
| `look-around` | mesmo sorteio | 2 |
| `sniff` | mesmo sorteio | 2 |
| `pencil-tuck` | mesmo sorteio | 1 |

Regras: gerador com semente (para testes repetíveis); nunca o mesmo micro duas vezes seguidas; micros só em estados de loop; em `focus` e `sleeping` só `blink` (e em `sleeping` nem ele); com `reducedMotion` tudo desligado; com `energy` abaixo de 40 a pálpebra de repouso sobe para 0,3 e os ciclos de respiração ficam 20% mais lentos.

### 5.6 Diretor e API

O diretor é a camada entre o app e a máquina: recebe `capy.send(evento)`, aplica o mapa da seção 4 e as regras 4.1, e escreve entradas. No Rive, o diretor continua em JavaScript e as entradas viram `inputs` da state machine com os mesmos nomes.

```js
capy.mount(el, { mundo: 'plano', tamanho: 260, semente: 1 })
capy.send('goal.done', { texto: '...' })   // evento do app
capy.set('isStudying', true)               // booleano ou número
capy.fire('greet')                         // gatilho
capy.on('act-celebrate', fn)               // fn({camada, de, para, clipe, t}); '*' escuta tudo
capy.get('urgency'); capy.state('corpo')
// testes determinísticos
capy.clock('manual'); capy.tick(16.667); capy.seek('celebrate', 460); capy.freeze(true)
capy.debug.pose()      // {parte: {x, y, rot, esc_x, esc_y, alpha}}
capy.debug.manifest()  // ids de partes, clipes, entradas, eventos
```

Parâmetros de URL do protótipo: `?semente=1&relogio=manual&mundo=pintado&reduzido=1`.

---

## 6. Especificação de cada animação

Os quadros-chave completos (744, por parte) estão em `plano.json`, campo `clipes`. Aqui fica o resumo que explica cada clipe. Notação: `parte t→valor`. `lid` é `eyelid-top` (fração de fechamento). `sq` é squash ou stretch em `esc_x` por `esc_y`.

Curvas (`cubic-bezier`): `linear` (0, 0, 1, 1); `ease-in` (0.42, 0, 1, 1); `ease-out` (0, 0, 0.58, 1); `ease-in-out` (0.42, 0, 0.58, 1); `sine` (0.37, 0, 0.63, 1); `back-out` (0.34, 1.56, 0.64, 1), que passa do alvo e volta; `step` troca de uma vez. A curva de um quadro-chave vale para o trecho que chega nele.

Princípios válidos para todos:

- Antecipação de 60 a 180 ms no sentido contrário antes de todo movimento maior que 6 unidades ou 8 graus.
- Movimento secundário: orelha atrasa 20 a 40 ms em relação à cabeça; lápis atrasa 40 a 80 ms e passa do ponto; a sombra encolhe com a altura do pulo.
- Volume: em `body` e `torso`, `esc_x × esc_y` fica entre 0,95 e 1,05.
- Acomodação: todo clipe de execução única termina com 200 a 500 ms de assentamento na pose de repouso.

### 6.1 Loops

**`idle-breathe`**, 3600 ms. Presença calma.
- `torso` 0→1 por 1; 1700→0,992 por 1,025 (`sine`); 3600→1 por 1.
- Secundário: `belly` 1780→1,03 em y; `head` 1800→y −0,8; `pencil` 1880→rot −0,8. Cada um atrasado em relação ao tronco.

**`studying`**, 2400 ms. Companhia ativa: ela anota.
- Pose: `head` x 2, y 4, rot 12; `leg-front-near` rot −28 (pata no livro); `pencil` sai da orelha para a página (x 30, y 82, rot 96); `lid` 0,35; livro visível.
- Ciclo: a cabeça acompanha a linha de 0 a 1500 (x 2→5, rot 12→14, `linear`) e volta em 250 ms (`ease-out`). O lápis escreve com 5 oscilações de rot 92 a 102, avançando x 30→37, e salta de volta em 1750.
- Secundário: `ear` rot −6 em 1750 (no retorno da linha); `torso` respira em 1200.
- Entrada pela mistura de 260 ms: o lápis descreve o arco da orelha à página.

**`reading`**, 4000 ms. Leitura tranquila, deitada.
- Pose: `body` y 9; pernas com alpha 0 e `legs-tucked` 1; `head` x 1, y 8, rot 13; `lid` 0,3.
- Ciclo: cabeça x 1→4 até 2900 (`linear`), retorno em 3300. Vira a página: `prop-book` esc_x 1→0,9 em 3250 e volta com `back-out` em 3450.
- Secundário: `ear` rot −8 em 3300; respiração do `torso` em 1900.

**`thinking`**, 3200 ms. A pergunta está sendo considerada.
- Pose: `head` rot −8, y −2; `eye` x 0,8, y −1 (olha para cima); `ear` rot −10.
- Ciclo: `head` rot −8→−10 em 1600 (`sine`); `body` x 0→−1→0 (troca de peso); `prop-thought` alpha 0,25→0,6→1 em 800 e 1600, some em 3200.
- Secundário: a orelha dá um toque a −20 em 1000.

**`sleeping`**, 5000 ms. Descanso sem culpa.
- Pose: `body` y 10; patas recolhidas; `head` x −4, y 13, rot 16; `lid` 1; `ear` rot 14.
- Ciclo: `torso` 0,985 por 1,05 em 2400 (`sine`); a cabeça sobe 1 unidade com a inspiração. `prop-zzz` nasce em 0, sobe 22 unidades e some em 4600.
- Secundário: a orelha dá um toque a 4 graus em 4000.

**`focus-breathe`**, 6000 ms. Só respira, devagar.
- Pose de `reading`, com `lid` 0,4.
- Ciclo: `torso` 0,99 por 1,03 em 2600 (`sine`), volta em 6000 (inspira em 2,6 s, expira em 3,4 s). `belly` 1,035 em 2700. `head` y 8→7,2→8.
- Nenhum outro movimento. Amplitude máxima de qualquer ponto: 2,5 unidades.

**`carrying`**, 1600 ms. Caminhada no lugar com os livros.
- Pernas em diagonais opostas: `leg-front-near` rot 14→−14→14; `leg-back-near` −12→12→−12; as distantes no sentido inverso.
- `body` y 0→−1,5 duas vezes por ciclo (`sine`).
- Secundário: `prop-stack` rot −1,5→1,5 com 80 ms de atraso em relação ao corpo; `head` y −1 e rot −1,5, também atrasada.

**`offline-wait`**, 4800 ms. Espera junto.
- Pose: deitada; `head` y 6, rot 6; `ear` rot 12; `lid` 0,3.
- Ciclo: de 1800 a 2400 ergue a cabeça (rot −4, y 4) e a orelha (−4), como quem escuta; segura até 3600; volta em 4400.

### 6.2 Execução única

**`greet`**, 1400 ms. Boas-vindas curtas. Ponto de corte: 620.
- Antecipação 0→140: `body` sq 1,03 por 0,94; `head` rot 5.
- Ação 140→380: `body` y −4 (`back-out`); `head` rot −10, y −2.
- Aceno: `head` rot 4 em 700, −2 em 900.
- Secundário: `ear` −18, 6, −12, 3 de 420 a 860; `pencil` rot −8 em 460 e 4 em 760.
- Acomodação: 900→1400.

**`startle`**, 900 ms. Surpresa honesta, que termina curiosa. Corte: 420.
- Antecipação 0→70: sq 1,05 por 0,93.
- Pulo 70→200: `body` y −14, sq 0,94 por 1,08 (`ease-out`). `ear` rot −24 em 120. `eye` escala 1,25 em 120; `lid` 0.
- Queda e pouso em 420: sq 1,07 por 0,9. Volta com `back-out` em 620.
- Secundário: `pencil` salta (rot 18, y −5 em 240), cai (−6 em 520) e assenta em 760. `shadow` encolhe a 0,8 em 200.
- Fim: `head` rot −3 e orelhas a −6, olho em 1,1: atenta, não assustada.

**`celebrate`**, 1800 ms. Alegria grande e rara. Corte: 760.
- Antecipação 0→180: sq 1,08 por 0,88; `head` rot 6.
- Primeiro pulo: y −26 em 460 (`ease-out`), sq 0,93 por 1,1; patas abrem (`leg-front-near` −24, `leg-back-near` 20); `head` rot −14.
- Pouso em 760: sq 1,08 por 0,9.
- Segundo pulo, menor: y −12 em 1040; pouso em 1260 (1,05 por 0,94); `back-out` até 1480.
- Secundário: orelhas −20, 10, −14, 6; `pencil` 14, −6, 8, −2; `shadow` 0,65 e 0,82.
- Confete: aparece em 400, sobe até y −14 em 560, cai até y 22 em 1300 e some em 1600.
- Acomodação: 1480→1800.

**`celebrate-small`**, 900 ms. Reconhecimento leve. Corte: 470.
- Antecipação 0→110 (1,04 por 0,94); pulo y −8 em 300; pouso em 470 (1,04 por 0,95); `back-out` até 660.
- `head` rot −8 em 320; `ear` −16 em 340 e 6 em 540; `pencil` 8 em 380.

**`confused`**, 1500 ms. Dúvida sem culpa. Corte: 300.
- Antecipação 0→90: `head` rot 3.
- Inclina: `head` rot −14 em 300 (`back-out`), segura até 780; troca de lado, rot 6 em 980; volta em 1500.
- Orelhas assimétricas: `ear` 18 e `ear-far` −10; invertem em 980.
- `brow` aparece em 260 (rot −10). `prop-mark` (interrogação) salta em 350 com escala 1,1 e some em 1500.

**`nod`**, 700 ms. Confirmação discreta. Corte: 380.
- `head` rot −2 em 60 (antecipação), 10 em 180, −3 em 380, 6 em 520, 0 em 700.
- Secundário: `ear` −8, 4, −4; `pencil` −5, 3.

**`shrug-ok`**, 900 ms. Tudo bem recusar. Corte: 600.
- Inspira: `torso` 0,985 por 1,04 em 250; `head` rot −5, y −1,5.
- Solta: `torso` 1,005 por 0,99 em 600; `head` rot 3.
- Uma piscada lenta em 600 (`lid` 1) e abre em 720. Orelha −10 e 5.

**`perk-up`**, 800 ms. Chegou algo que vale olhar. Corte: 220.
- Antecipação 0→60: `head` rot 3, y 1.
- `head` rot −8, y −5 em 220 (`back-out`); segura até 520.
- `ear` −18 em 180 e `ear-far` −14 em 210 (uma depois da outra); `eye` escala 1,12; `torso` 0,99 por 1,025.

**`deadline-nudge`**, 1200 ms. Lembrete gentil. Corte: 480.
- `head` vira para o cartão: rot −4, x 4 em 260.
- `leg-front-near`: antecipação rot 5 em 90; ergue a −30 em 300 (`back-out`); dois toques leves (−24 e −30) em 480 a 880; baixa em 1200.
- `body` inclina x 1,5; `ear` −14.
- Sem tremor, sem repetição, sem vermelho.

**`offer-help`**, 1600 ms. Acolhimento depois do prazo vencido. Corte: 700.
- `body` y 2 em 400 (fica mais baixa, mais próxima); `head` rot 8; `ear` 8; `lid` 0,2.
- `pencil`: antecipação (rot −10, y −3 em 300), depois desliza para a frente (x 26, y 4, rot 30 em 700, `back-out`) e fica estendido até 1150.
- Volta tudo em 1600.

**`present-proposal`**, 1100 ms. Apresenta a Proposta e espera. Corte: 400.
- `pencil`: antecipação em 120; aponta (x 30, y 20, rot 60) em 400 (`back-out`); segura até 800.
- `head` rot −4, x 2; `ear` −12; `torso` 0,992 por 1,02.

**`yawn`**, 1800 ms. Cansaço sem drama. Corte: 1400.
- `head` rot 4 em 200 (antecipação), −12 em 600, segura até 1100.
- `mouth` escala 1,2 por 1,6 de 500 a 1100; `lid` 1 de 500 a 1150; `torso` 0,98 por 1,06 (inspira) e 1,01 por 0,98 em 1400 (solta).
- `ear` 16. Termina com `lid` 0,45.

**`fall-asleep`**, 2200 ms. Passagem suave para o sono.
- Cabeceia: `head` rot 8 em 500, volta a 0 em 800 (`back-out`, o susto de quem cochila), cai a 12 em 1400.
- De 1400 a 1900 as pernas somem e `legs-tucked` aparece; `body` y 10 em 2000; `head` chega à pose de `sleeping` (x −4, y 13, rot 16).
- `lid` 0,9 em 500, 0,35 em 800, 1 em 1600.

**`wake`**, 1100 ms. Volta sem sobressalto. Corte: 800.
- `lid` 1→0,5 em 250, 0,8 em 380 (uma hesitação), 0,05 em 500.
- `head` da pose de sono a rot −4 em 600; `body` y 10→0 em 800; pernas trocam de 400 a 800.
- Espreguiça: `torso` 1,05 por 0,97 em 800. `ear` −14 em 500.

**`tap-react`**, 600 ms. Resposta ao toque. Corte: 300.
- `body` sq 1,04 por 0,95 em 90 (o toque afunda), `back-out` em 300.
- `head` rot −5; `ear` −16, 6, −6; `pencil` 6, −2. Olho feliz.

**`carry-in`**, 2000 ms. Chega com os materiais. Corte: 1300.
- `root` x −120→0 em 1300 (`ease-out`), com três passos do ciclo de `carrying`.
- Freia em 1420: `body` x 2, sq 1,02 por 0,98; volta em 1700.
- Secundário: a pilha continua (`prop-stack` rot 4, x 2 em 1440), volta a −2 e assenta em 2000. `head` rot 4 e −3.

### 6.3 Transições de mundo

**`to-painted`**, 1400 ms. O mundo ganha tinta a partir dos pés dela.
- 0→200: antecipação. `head` rot −8; `nose` y −1,2 (fareja).
- 200→1000: `scene-wipe` 0→1 (máscara do cenário).
- `layer-strokes-large` alpha 0→1 de 300 a 700; `layer-strokes-medium` de 500 a 900; `layer-strokes-detail` de 700 a 1100.
- `layer-flat-outline` alpha 1→0 de 500 a 1000. O preenchimento chapado fica por baixo como subpintura.
- 1000→1400: `layer-light` 0→1; `torso` 0,99 por 1,03 e volta (uma expiração).

**`to-flat`**, 900 ms. A tinta recolhe.
- `layer-light` some em 200; detalhe em 300; médias em 500; largas em 700.
- `layer-flat-outline` volta de 200 a 600; `scene-wipe` 1→0 de 100 a 700.
- Em 680 ela pisca e a cabeça dá um toque (rot 4).

### 6.4 Micros de repouso

| id | ms | Quadros principais |
|---|---|---|
| `blink` | 160 | `lid` 0,05→1 em 60 (`ease-in`)→0,05 em 160 |
| `ear-flick` | 320 | `ear` rot −16 em 80, 6 em 200, 0 em 320 |
| `look-around` | 2200 | `eye` x 1,2 em 320, depois `head` rot −5 em 400 (o olho vai antes); outro lado em 1320 e 1400; volta em 2200 |
| `sniff` | 700 | `nose` y −1,2 em 120 e 380; `muzzle` esc_y 1,03; `head` rot −3 |
| `pencil-tuck` | 900 | `head` rot 6 em 250; `ear` −12, 4, −8; `pencil` rot −6, 4, −2 |

---

## 7. Interpretação Monet

Linguagem usada: pincelada curta e visível, cor quebrada (várias cores vizinhas em vez de uma), sombra colorida e fria em vez de preta, luz que muda com a hora, reflexo na água, borda que se desfaz. Nenhuma obra é reproduzida ou citada nas cenas.

### 7.1 Cenário (camada 1)

A pesquisa indica filtro em tempo real no cenário. O sandbox não tem GPU, então o plano tem dois níveis, e o nível 1 é o padrão.

| Nível | Como | Custo | Quando |
|---|---|---|---|
| 1 (padrão) | Fundo pré-pintado com `painterly.py`, semente fixa por cena (estudo 21, foco 31, estatística 41, programação 51, física 61), um JPEG de até 150 KB. Esse JPEG é a textura de um único fragment shader em WebGL que anima o que em pintura pode se mexer: ondulação do reflexo abaixo do horizonte (deslocamento de até 1,5 px, período de 5,5 s), respiração da luz (±4%, período de 9 s) e 40 brilhos que cintilam. | 1 passe, 1 textura | Sempre |
| 2 (experimento) | Kuwahara anisotrópico em 3 passes (tensor de estrutura, suavização, filtro com 8 setores e raio 6) a 50% da resolução, sobre uma cena procedural desenhada em Canvas. | 3 passes | Só se o nível 1 já passou no aceite e sobrar tempo; medir e relatar |

O fundo pré-pintado não treme porque é uma imagem só. O shader não repinta: só desloca e clareia.

Parâmetros: canvas de 390 por 520 px CSS, escala interna de 0,75, alvo de 60 quadros por segundo e mínimo de 30 no sandbox (WebGL por software).

### 7.2 Capivara (camada 2): pinceladas presas ao corpo

Hipótese: se cada pincelada pertence a uma parte do rig e se move com ela, não há tremor entre quadros, e o conjunto ainda lê como pintura.

Construção:

1. Para cada parte, gerar uma única vez as pinceladas no espaço local da parte, com gerador de semente fixa (7).
2. Três camadas por parte: `large` (raio 5 a 7, densidade 1,1 por 100 unidades quadradas), `medium` (2,5 a 4; 3,2) e `detail` (1 a 1,8; 6,0, só em olho, nariz, lápis, boca e a 3 unidades da borda). Comprimento de 2,5 a 5 raios.
3. Direção: tangente ao contorno perto da borda; ao longo do dorso no tronco; radial na coxa; ao longo do eixo no lápis e nas pernas.
4. Cor: a cor chapada da parte com variação de ±6 graus de matiz e ±8% de valor; 12% das pinceladas puxam uma cor da cena.
5. Borda: as pinceladas podem passar 1,5 unidade para fora do contorno. Não há recorte duro, e é isso que desfaz a borda.
6. Camada `light`: pinceladas com `pintado-luz-quente` no lado do sol e mistura de 35% de `pintado-sombra-fria` no lado oposto. A luz muda por opacidade da camada, nunca por novo sorteio.
7. Pré-renderizar cada parte e camada em um canvas próprio com escala 2. A cada quadro, desenhar os sprites em Canvas 2D com a mesma matriz que o rig calcula para o SVG: cerca de 25 partes por 4 camadas, até 100 chamadas de `drawImage`.
8. Juntas: o tronco é desenhado por cima do topo das pernas e do pescoço, com as próprias pinceladas cobrindo a costura.
9. Limite: 900 pinceladas no total.

Por que Canvas 2D e não SVG no pintado: 900 caminhos com transformações por quadro pesam no DOM; 100 sprites não. O mundo plano continua em SVG, com partes nomeadas. Os dois renderizadores leem a mesma pose (`capy.debug.pose()`).

Reflexo na água (opcional, depois do aceite): redesenhar os sprites espelhados no chão, com alpha 0,35 e deslocamento horizontal por faixa de 4 px.

### 7.3 Transição entre os mundos

Passos de `to-painted` e `to-flat` na seção 6.3. A máscara `scene-wipe` é formada por cerca de 40 manchas largas (elipses irregulares de 40 a 90 px) posicionadas por semente, que crescem em ordem de distância aos pés dela. Com movimento reduzido: crossfade de 200 ms.

### 7.4 Como medir o tremor

Exportar 60 quadros consecutivos a 60 quadros por segundo com relógio manual (`capy.tick`), em PNG, com o shader do cenário congelado.

- Índice de tremor (IT): média, nos pixels da máscara do personagem e nos quadros, de |L(t−1) − 2·L(t) + L(t+1)|, com L sendo a luminância de 0 a 255. Movimento suave dá segunda diferença pequena; cintilação dá grande.
- Limites: IT de até 2,0 em `focus-breathe` e `idle-breathe`; até 6,0 em `studying`; com a pose congelada, diferença média absoluta entre quadros de até 0,5; cenário sem personagem e com o shader rodando, IT de até 3,0.
- Controle obrigatório: a mesma cena com as pinceladas sorteadas de novo a cada quadro (o que o `painterly.py` faria) precisa dar IT pelo menos 5 vezes maior. Se não der, a métrica não discrimina e deve ser revista antes de qualquer conclusão.
- Os limites são estimativas. A tarefa T06 registra os valores medidos e pode apertar o limite para 25% do valor do controle.

### 7.5 Plano reserva

| Se | Então |
|---|---|
| R1: o crítico julgar que as pinceladas presas parecem adesivos deslizando, ou o IT passar do limite | Poses-chave pré-pintadas: 6 a 8 por clipe, com `painterly.py`, semente fixa e máscara por parte, trocadas a 12 quadros por segundo com crossfade de 80 ms |
| R2: R1 também falhar | Capivara pintada parada por cena, só com respiração por escala e piscada; as reações acontecem em um avatar plano de 44 px sobre a cena |
| R3: sem WebGL ou com perda de contexto | Fundo em JPEG parado, com camada de brilhos em CSS (opacidade de 0,85 a 1 em 9 s) |

---

## 8. Arquitetura do protótipo

### 8.1 Pastas (tudo em `/home/claude/moodboard/capivara/`)

```
capivara/
  index.html          protótipo e painel de testes (carrega src/ como módulos)
  MARCA.md            ficha da Régia para o crítico (transcrição da seção 2)
  README.md           como rodar, resultados, pendências
  data/plano.json     cópia de agentes/plano.json (fonte dos clipes, eventos e regras)
  src/
    rig.js            partes, pivôs, caminhos da v3
    machine.js        relógio, interpolador, camadas, estados
    director.js       mapa de eventos, intervalos, orçamento, fila, modo silencioso
    render-svg.js     mundo plano
    render-paint.js   mundo pintado (sprites com pinceladas)
    scene-gl.js       cenário em WebGL e reserva R3
    bubble.js         balão de texto
    panel.js          painel de testes
  assets/bg/          fundos pré-pintados (JPEG)
  tools/
    build.mjs         gera dist/capivara.html autocontido
    shots.py          Playwright: quadros e folhas de contato
    measure.py        aceite automático, gera out/report.json
    silhouette.py     teste de 28 px
    roteiros/         sossego.json, prioridade.json
  out/                frames/<clipe>/<t>.png, sheets/*.png, report.json, critica-N.md
  dist/capivara.html
```

O Opus não altera `/home/claude/lorenzo265/trabalho_des_web` nem os arquivos de `gen/`. Para gerar fundos, importa `painterly.py` e `scene_char.py` como estão.

### 8.2 Convenções de nomes

| Coisa | Regra | Exemplo |
|---|---|---|
| Parte no SVG | `id="capy-<parte>"`, um `<g>` por parte, com `data-pivot="x,y"` | `capy-head`, `capy-leg-front-near` |
| Clipe | inglês, minúsculas, hífen | `celebrate-small` |
| Estado | o id do loop, ou `act-<clipe>`, `face-<expressão>`, `prop-<adereço>`, `micro-<clipe>`, `world-<mundo>` | `act-startle` |
| Entrada | camelCase, igual no Rive | `isStudying`, `celebrateLevel` |
| Evento | `<domínio>.<fato>` | `timer.start`, `proposal.applied` |
| Cor | variável CSS `--capy-<id da paleta>` | `--capy-pelo-claro` |
| Balão | classe `capy-bubble`; alvos de toque com `data-touch` | |

Hierarquia e pivôs das 35 partes: `plano.json`, campo `partes`. Resumo: `root` > `shadow`, `body` > (`leg-back-far`, `leg-front-far`, `torso` > (`haunch`, `belly`, `prop-stack`, `head` > (`ear-far`, `muzzle` > (`nose`, `mouth`), `cheek`, `eye`, `eye-happy`, `eyelid-top`, `brow`, `ear`, `pencil`)), `leg-back-near`, `leg-front-near`, `legs-tucked`); adereços de cena e camadas de render em `root`.

### 8.3 Painel de testes

- Um botão por evento do mapa (44), agrupados por domínio.
- Um controle por entrada: chave para booleanos, campo numérico para números, botão para gatilhos.
- Mundo (plano ou pintado), tema (claro ou escuro), movimento reduzido, semente, velocidade (0,25 e 1), tamanho (260, 112, 72, 44, 28 px).
- Registro ao vivo dos estados por camada e do orçamento da sessão.
- Botão "Exportar quadros" do clipe atual.
- Todos os controles com 44 por 44 px ou mais.

### 8.4 Orçamento de peso

| Item | Limite |
|---|---|
| `dist/capivara.html` (HTML, CSS, JS, SVG, clipes), sem imagens | 300 KB |
| Cada fundo pintado | 150 KB |
| Dependências externas e fontes remotas | Nenhuma (balão em `system-ui`) |
| Canvas dos sprites em memória | Até 16 MB |

`plano.json` tem 215 KB com indentação. No build, os clipes entram compactados (arranjos por trilha), com meta de até 60 KB.

### 8.5 Exportar quadros para conferência

`tools/shots.py` abre `index.html?relogio=manual&semente=1` no Chrome via Playwright, e para cada clipe chama `capy.seek(clipe, t)` em 8 tempos iguais (12 nas transições de mundo), captura 520 por 420 px e monta `out/sheets/contato-<clipe>.png` (4 por 2). Para vídeo: 60 quadros por segundo em PNG e `ffmpeg -framerate 60 -i %04d.png`. O Opus deve abrir cada folha com a ferramenta Read e olhar antes de seguir.

---

## 9. Critérios de aceite

### 9.1 Automáticos (Playwright, `tools/measure.py`, saída em `out/report.json`)

| id | Critério | Como testar |
|---|---|---|
| A01 | Em 28 px: nariz com 6 px² ou mais de área escura, olho com 3 px² ou mais, lápis com 5 px² ou mais de amarelo, focinho com 55% a 70% da largura da cabeça | `silhouette.py` renderiza 28, 44, 72 e 112 px e conta pixels por cor (tolerância 24 em RGB) |
| A03 | Contraste do texto do balão de 4,5 para 1 ou mais, nos temas claro e escuro, nos dois mundos | Cores computadas de `.capy-bubble` e 5 amostras do fundo real |
| A04 | Alvos de toque de 44 por 44 px CSS ou mais | `getBoundingClientRect` em `[data-touch]`, viewport de 390 por 844 |
| A05 | Com `prefers-reduced-motion: reduce`: nenhum deslocamento acima de 2 unidades, nenhum loop, transição de mundo em 200 ms, expressão final presente | Emular a mídia, disparar os 44 eventos, amostrar `capy.debug.pose()` a cada 50 ms |
| A06 | Tremor dentro dos limites da seção 7.4, com o controle pelo menos 5 vezes pior | 60 quadros por clipe, relógio manual |
| A07 | Cada clipe na duração de `plano.json`, com tolerância de 17 ms no relógio manual e 50 ms no real | Eventos de início e fim de `capy.on` |
| A08 | Mundo plano a 60 quadros por segundo: 10 s de `idle-breathe` com um `celebrate` a cada 2 s; percentil 95 do intervalo entre quadros de até 18 ms; no máximo 2% dos quadros acima de 33 ms | `requestAnimationFrame` no Chrome headless, viewport de 390 por 844 |
| A09 | Mundo pintado a 30 quadros por segundo ou mais no sandbox, com `studying` e cenário de nível 1; registrar o valor | Mesma coleta de A08 |
| A10 | Peso dentro do orçamento de 8.4; nenhuma requisição fora da pasta | Tamanho dos arquivos e `page.on("request")` |
| A11 | Todos os ids de partes, clipes, entradas e eventos de `plano.json` existem no protótipo, sem sobras | `capy.debug.manifest()` |
| A12 | Sossego: com 40 eventos proativos em 60 s, no máximo 12 reações e 3 balões; nenhum início a menos de 8 s do anterior; com `isQuiet`, zero reações proativas e zero balões | `roteiros/sossego.json` |
| A13 | Prioridade: `goal.done` durante `greet` entra depois do ponto de corte; `deadline.soon` durante `celebrate` espera ou é descartado; `study.enter` nunca é bloqueado | `roteiros/prioridade.json` |
| A14 | Sem saltos: entre quadros a 60 por segundo, nenhuma parte gira mais de 12 graus nem anda mais de 6 unidades (fora de curvas `step`) | Amostrar todos os clipes e misturas |
| A15 | Volume: `esc_x × esc_y` de `body` e `torso` entre 0,95 e 1,05 em todo quadro | Amostras interpoladas |
| A16 | Balão com `role="status"` e `aria-live="polite"`, some em 4 s mais 60 ms por caractere, fecha com toque e Esc, não muda `document.activeElement` | Playwright |

### 9.2 Pelo crítico independente (`estudio-design-ia:critico-independente`, contexto limpo, contra `MARCA.md`)

| id | Critério | Material |
|---|---|---|
| A02 | Vendo só a silhueta preta, sem dica, responde "capivara" em 112 px e "capivara" ou "roedor grande" em 28 px. Reprovado se responder urso, hamster, porquinho-da-índia, cachorro ou hipopótamo | `silhueta.png` |
| A17 | V3 claramente melhor que a v2 nos três quadros da comparação; sem semelhança com mascote conhecido; nota de 7 em 10 ou mais, sem pendência de severidade alta | `v2-v3.png`, `ficha.png`, `poses.png`, `avatar.png` |
| A18 | Nomeia a emoção pretendida em 9 de cada 10 folhas de contato sem legenda | `contato-<clipe>.png` |
| A19 | O mundo pintado parece pintura, não adesivo sobre foto; sem costura nas juntas em `celebrate` no alto, `sleeping` e `studying` | `pintado.png` e vídeo de 4 s |
| A20 | Nenhum comportamento proibido da lista 9.3 | Vídeos dos roteiros e leitura do registro |

### 9.3 Comportamentos proibidos

1. Reação proativa com `isQuiet` ligado.
2. Qualquer clipe de corpo além de `focus-breathe` e `blink` no modo foco.
3. Duas comemorações grandes em menos de 10 minutos.
4. Reação que dependa do valor de uma nota.
5. Expressão de tristeza, raiva ou reprovação em qualquer estado.
6. Balão que cobre um controle, rouba o foco ou fica mais de 8 s.
7. Loop de corpo com movimento reduzido ligado.
8. Mudança de pose em um quadro só (salto), fora de curvas `step`.
9. Pinceladas sorteadas de novo entre quadros no mundo pintado.
10. Lápis maior que o focinho, ou qualquer adereço de vestir.
11. Requisição de rede externa.
12. Corte de um pulo antes do pouso.

---

## 10. Plano de trabalho para o Opus

Regra geral: depois de cada tarefa que produz imagem, renderizar, abrir o PNG com Read e descrever em uma linha o que viu antes de continuar. Não avançar com base só em código.

| id | Tarefa | Depende de | Entrega | Como conferir |
|---|---|---|---|---|
| T00 | Preparar a pasta e a ficha de marca | — | `data/plano.json`, `MARCA.md` (transcrição da seção 2, nada inventado), `README.md` | `python3 -m json.tool`; ler o `MARCA.md` |
| T01 | Desenhar a v3 parada | T00 | `rig.js`, `render-svg.js`; folhas `v2-v3.png`, `ficha.png` (12 expressões), `poses.png` (14 poses), `silhueta.png`, `avatar.png` | Olhar cada folha; A01; conferir os sinais da seção 2.6 um a um (os 7 de `marca.silhueta.sinais` mais a garupa reta) |
| T02 | **Crítico 1: portão do desenho** | T01 | `out/critica-1.md`; correções no rig | A02 e A17. Até 2 rodadas; se não passar, registrar e seguir com a melhor versão |
| T03 | Motor mínimo | T01 | `machine.js` com camadas corpo e rosto; API `send`, `set`, `on`, `seek`, `freeze`, `tick` | Testes em Node para interpolação, curvas e fim de clipe |
| T04 | **Fatia vertical** | T03 | `index.html` com 3 botões: `timer.start`, `timer.stop`, `goal.done`; estados `idle`, `studying`, `act-celebrate-small` (e `act-nod` no stop); movimento reduzido; exportação de quadros | Folhas de contato dos 3 clipes; A05, A07, A08, A14, A15 só para eles |
| T05 | **Crítico 2: movimento da fatia** | T04 | `out/critica-2.md`; ajustes de tempo e curva | A18 nos 3 clipes; antecipação e acomodação visíveis |
| T06 | Experimento Monet: pinceladas presas | T01, T03 | `render-paint.js` com uma pose e os clipes `focus-breathe` e `studying`; `pintado.png`; `out/tremor.json` com IT e controle | A06; olhar a folha e um vídeo de 4 s; decidir entre hipótese, R1 e R2 e anotar |
| T07 | Cenário pintado | T06 | Fundos em `assets/bg/`, `scene-gl.js` nível 1, reserva R3 | A09, A10; IT do cenário; testar com WebGL negado |
| T08 | Transição entre os mundos | T06, T07 | `to-painted` e `to-flat` ligados a `isPainted`; folhas com 12 quadros | A05 e A07; nenhum quadro com a capivara sumida ou duplicada |
| T09 | Catálogo completo de clipes | T05 | Os 31 clipes: loops, depois execução única, depois micros | A07, A14, A15; uma folha por clipe, todas olhadas |
| T10 | Diretor | T09 | `director.js` com os 44 eventos, intervalos, orçamento, fila e modo silencioso | A12 e A13 |
| T11 | Balão e acessibilidade | T10 | `bubble.js`; textos de exemplo do JSON | A03, A04, A16 |
| T12 | Painel de testes completo | T10 | `panel.js` conforme 8.3 | A11; A04 nos controles |
| T13 | Bateria de aceite | T08, T11, T12 | `measure.py` e `out/report.json` com A01 e A03 a A16 | Rodar do zero; cada falha com correção ou justificativa escrita |
| T14 | **Crítico 3: revisão final** | T13 | `out/critica-3.md`; correções | A17 a A20 |
| T15 | Entrega | T14 | `dist/capivara.html`, README com resultados, tabela de tradução para o Rive (camadas, estados, entradas) e pendências | A10; abrir por `file://` sem erro no console |

Notas de execução:

- A fatia vertical (T04) vai do evento ao pixel com três eventos e é o primeiro ponto em que o desenho se mexe. Não começar o catálogo (T09) antes do crítico 2.
- T06 pode correr em paralelo com T04 e T05, porque só depende do rig e do motor. É a tarefa de maior risco; decidir cedo se a hipótese vale.
- Ao chamar o crítico: contexto limpo, só o `MARCA.md`, as imagens e a pergunta. Não contar o que se espera que ele responda. Em A02, não dizer que é uma capivara.
- Se uma tarefa passar de 3 tentativas sem cumprir o critério, registrar no README o que foi tentado e seguir.
- Ordem sugerida se o tempo acabar: T00 a T05, T09, T10, T11, T13 (mundo plano completo) valem mais que o mundo pintado incompleto. O pintado mínimo aceitável é T06 com decisão registrada.

---

## 11. Riscos e pontos em aberto

### 11.1 Suposições

| Suposição | Onde pesa |
|---|---|
| O alvo é o app web; o protótipo roda no Chrome | Tudo |
| "Universo de estudo" e "modo foco" são telas novas do redesenho; não existem no app hoje | `study.enter`, `study.exit`, `focus.enter`, `focus.exit` |
| Iniciar o cronômetro pode acontecer no mundo plano (tela Progresso) ou no pintado | `timer.start` com mundo "ambos" |
| O front consegue calcular sequência de dias a partir das Sessões de estudo | `streak.days` |
| O front detecta inatividade e hora local | `user.idle`, `user.idleLong`, `user.active`, `time.lateNight` |
| A Régia é o rosto do Tutor, e o Tutor continua escrevendo as respostas longas | Seção 2.2 |
| Uma preferência no Perfil pode desligar ou acalmar a Régia | Seção 4.1 |
| O crítico `estudio-design-ia:critico-independente` aceita um `MARCA.md` só da personagem | T02, T05, T14 |

### 11.2 O que pode dar errado

| Risco | Sinal | Resposta |
|---|---|---|
| A v3 por código ainda parecer esboço | Crítico 1 abaixo de 7 | Duas rodadas; depois, registrar e recomendar ilustrador com a ficha como briefing |
| Pinceladas presas parecerem adesivos | A19 reprovado | R1, depois R2 |
| Costura nas juntas no pintado | Visível em `celebrate` | Pinceladas de cobertura no tronco; reduzir a rotação das pernas no pintado para ±10 |
| WebGL por software lento demais | A09 abaixo de 30 | Escala interna de 0,5; depois R3 |
| A métrica de tremor não discriminar | Controle menos de 5 vezes pior | Trocar por diferença com compensação de movimento por parte (o rig conhece as matrizes) |
| Reações demais mesmo com as regras | Crítico 3 aponta distração | Baixar o orçamento para 8 e tirar `greet` de `auth.login` |
| Lápis sobre o livro em `studying` ler mal, porque ela não tem mãos | Folha de contato confusa | Trocar por lápis na boca (rot 0, junto ao focinho) e manter a pata no livro |
| O JSON de clipes estourar o peso | A10 | Compactar trilhas; remover trilhas constantes |
| Semelhança involuntária com outro mascote | A17 | Rever proporção de olho e cabeça; manter perfil, nunca vista frontal |

### 11.3 O que o usuário ainda deve decidir

1. O nome Régia, depois de uma busca de marca (INPI) e de mascotes homônimos.
2. Se ela é mesmo o rosto do Tutor ou uma personagem separada dele.
3. Se ela fala por balão fora do chat, e se o limite de 3 balões proativos por sessão está bom.
4. Onde o cronômetro vive no redesenho: só no universo de estudo (pintado) ou também no Progresso.
5. Se o app vai mostrar sequência de dias. O plano prevê comemorar marcos e nunca avisar a quebra.
6. Os limites de inatividade (5 e 8 min) e de madrugada (0h30).
7. Se o mundo pintado vale o custo depois do resultado de T06, ou se fica só nas capas paradas.
8. Se o produto final vai mesmo para o Rive. Nada de `.riv` é gerado nesta etapa, e o Rive CLI não foi testado.
9. Contratar um ilustrador para refinar a v3. O desenho por código tem teto.
10. Tipografia do balão no produto (o protótipo usa `system-ui`).

### 11.4 Notas sobre o JSON

- Campos além do esquema pedido: `partes[].repouso`, `clipes[].camada`, `clipes[].expressao`, `clipes[].adereco`, `clipes[].ponto_de_corte_ms`, `clipes[].movimento_reduzido`, `eventos[].suposicao`, `eventos[].balao_exemplo`, e os blocos `regras` e `curvas`.
- `eyelid-top` usa `esc_y` como fração de fechamento (0 aberto, 1 fechado), com repouso em 0,05.
- Em `eventos[].entrada`, várias escritas vêm separadas por ponto e vírgula, na ordem em que o diretor as aplica.
- Eventos de estado contínuo (`timer.start`, `tutor.thinking`, `pwa.offline`, `focus.enter`, `reading.start`, `subjects.list`) apontam para clipes de loop; `duracao_ms` é a duração de um ciclo.
- Contagem: 35 partes, 12 expressões, 14 poses, 33 entradas, 53 estados, 44 eventos, 31 clipes, 744 quadros-chave, 20 critérios de aceite, 16 tarefas.
