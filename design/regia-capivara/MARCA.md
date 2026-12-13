# MARCA.md: Régia, a capivara do EduMind

Ficha da personagem para o crítico independente. Transcrição literal da seção 2 do plano
(`agentes/03_plano_fable.md`, "Branding da capivara"), sem acréscimos. Os números estão em unidades
da tela de desenho de 260 por 210, origem no canto de cima à esquerda, y para baixo; a capivara olha
para a direita; o chão fica em y = 188.


## 2.1 Nome

| Opção | Por quê | Contra |
|---|---|---|
| **Régia** (escolhida) | Vem da vitória-régia, planta aquática brasileira cuja folha flutua e aguenta peso, que é o papel de um tutor. Liga o Brasil ao mundo de lagos e reflexos da direção visual sem citar obra alguma. Duas sílabas, fácil de falar ("a Régia avisou"). Guarda uma "vitória" para as comemorações. | "Régia" também quer dizer "real", o oposto da humildade dela; usar como humor leve, nunca com coroa. |
| Taboa | Planta das margens onde a capivara vive; soa como tabuada. Sem acento. | Pode ser lida como "tábua". Menos calorosa. |
| Garoa | Chuva fina, clima de estudar perto da janela. | Regional (São Paulo) e sem ligação com o animal. |
| Aguapé | Planta flutuante de nome tupi, com "água" dentro. | "A Aguapé" trava a fala. |
| Tuca | Apelido brasileiro curto e afetuoso. | Genérico, sem história. |

Não foi feita busca de marca registrada nem de mascotes com o mesmo nome. Ver seção 11.

## 2.2 Personalidade

1. Calma. Nada a apressa, e isso baixa a ansiedade de quem estuda.
2. Atenta. Percebe o que mudou e aponta, sem comentar o que o aluno deixou de fazer.
3. Companheira. Estuda junto em vez de vigiar.
4. Bem-humorada na medida. O humor vem da situação (uma capivara medindo o lago com régua), nunca de piada com o aluno.
5. Honesta. Diz o que sabe com os números do app e admite quando algo falhou.

Relação com o Tutor: a Régia é o rosto do Tutor. As respostas longas continuam sendo do Tutor no chat, com o avatar dela ao lado. O balão dela só resume um fato ou faz um convite.

## 2.3 Tom de voz dos textos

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

## 2.4 Sempre e Nunca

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

## 2.5 Paleta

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

## 2.6 Construção da silhueta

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

## 2.7 Tamanhos pequenos

| Tamanho | Recorte | Simplificações |
|---|---|---|
| 112 e 72 px | Busto: x 132 a 232, y 58 a 158 | Nenhuma |
| 44 px | Mesmo busto | Sem bochecha e sem brilho do nariz; boca com traço de 2,6 |
| 28 px | Mesmo busto | Sem bochecha, sem sobrancelha, sem narinas; olho com raio 4,6; lápis com traço mínimo de 2 px em duas cores (amarelo e borracha); boca com traço de 3 |
| Abaixo de 28 px | Só o focinho de frente: caixa clara, faixa do nariz, um ponto de olho | Uso em selos e favicon |

No avatar ela expressa só com rosto e orelha (expressões da seção 3). Clipes de corpo não rodam em 28 px.

## 2.8 O que evitar

- Olhos grandes e redondos vistos de frente, corpo em forma de gota, verde vivo, asas: lembram mascotes de aplicativos de idiomas e de bem-estar.
- Capivara com laranja na cabeça ou dentro de ofurô: é imagem de meme, não é dela. A laranja de `fisica.jpg` pode aparecer como objeto de cena, nunca como marca.
- Contorno preto grosso, degradê, sombra projetada dura, brilho de vidro.
- Boca aberta de frente com dentes; os incisivos não aparecem.
- Texto dentro do desenho, letras no lápis.
- Qualquer obra específica de Monet nas cenas: só pincelada, luz, reflexo e paleta.
