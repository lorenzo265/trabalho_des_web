# Critica independente da Regia v3

Fonte: agente critico-independente (contexto limpo, so leitura). Recebeu MARCA.md e as folhas de out/sheets. Nao leu as criticas do construtor nem o relatorio. O MARCA.md traz a especie no texto, entao esta critica NAO testa a especie. A especie foi testada a parte, com a silhueta sem nome (ver README).

Notas por eixo (1 a 5): Primeira impressao 4, Estrategia 3, Marca 4, Hierarquia e composicao 3, Tipografia 4, Usabilidade e acessibilidade 2, Coerencia de serie 4, Anti-padroes 3.

## O que funciona

- A v3 supera claramente a v2: some o corpo de ovo, entram corpo em barril, focinho em caixa e nariz no canto.
- Mesma anatomia, paleta e linguagem em bustos, poses e clipes, sem deriva.
- Dormindo, Carregando livros e Lendo se leem so pela postura e pelo objeto.
- Startle, quadro 3: antecipacao, salto com sombra menor e pouso. E o melhor movimento do conjunto.
- No mundo pintado as pinceladas ficam presas ao corpo e o nariz, o olho e a boca continuam legiveis. A folha verde liga ao nome (vitoria-regia).
- A transicao to-painted tem boa ideia: a personagem vira pintura primeiro e o mundo floresce em manchas.

## Problemas, do que mais pesa ao que menos pesa

| Severidade | Onde | Problema | Correcao proposta |
|---|---|---|---|
| Critico | avatar.png, fileira escura; v2-v3.png em 28 px | Nariz #3b2a22 sobre #131937 = 1,26:1 (calculado). A marca principal da silhueta some no tema escuro. | Usar o chip claro #fbfaf6 tambem no tema escuro, ou filete de pelo-luz no topo e na frente do nariz. Registrar o contraste do nariz em 2.5. |
| Moderado | ficha.png; avatar 44 e 28 px | Vocabulario de expressao quase indistinto: Feliz, Sorriso leve e Acolhedora usam a mesma curva; Neutra, Atenta e Curiosa diferem 1 a 2 px. A orelha esta quase sempre sob o lapis. | Reduzir a 6 expressoes que sobrevivam em 28 px. Diferenciar por angulo de orelha (25 graus ou mais) e altura do olho (3 unidades). Soltar a orelha do lapis. |
| Moderado | poses.png, pintado.png, contato-sleeping, silhueta | O lapis deitado sobre o cranio le-se como presilha ou tiara (2.1 proibe coroa) e some da silhueta. | Subir a base do lapis, abrir o angulo (cerca de -32 graus), tirar a faixa de luz onde ele cruza, conferir que a ponta aparece na silhueta preta. |
| Moderado | poses.png (6 das 14) | Em pe, Apontando, Apresentando, Esperando, Pao e Oferecendo sao a mesma silhueta. | 4 silhuetas distintas (cabeca alta, baixa, sentada, deitada) e um objeto de cena por gesto. |
| Moderado | contato-startle, quadros 5 a 8 | O olho arregalado e a boca "o" ficam ate o fim, sem voltar ao repouso. | Segurar o olho arregalado ate cerca de 250 ms, relaxar em cerca de 300 ms com ease-out, trocar a boca por barra. |
| Moderado | contato-studying | O lapis bate na vertical como carimbo e nao escreve. Faixa branca encostada ao lapis. Sobrancelha reta sobre palpebra baixa le-se como carranca. | Mover a ponta 10 unidades na horizontal, acumular 2 a 3 riscos de grafite, corrigir a faixa branca, sobrancelha nivelada. |
| Moderado | contato-thinking | O rosto nao muda em relacao a Neutra. As bolhas lilas tem cerca de 2:1. | Olho 1,2 unidade acima, cabeca 4 unidades acima e 6 graus para tras, bolhas com 3:1 ou mais nascendo acima da testa. |
| Moderado | contato-sleeping, pintado tile 4 | Os "Z" sao letras desenhadas (2.8 manda evitar texto no desenho). | Bolha de respiracao presa a narina que infla e encolhe, sem letras. |
| Moderado | contato-celebrate | Confete em bloco rigido de 8 a 9 pecas, verde e azul genericos. Dois saltos seguidos. | 14 a 20 pecas com velocidade e rotacao diferentes, petalas de vitoria-regia sem verde, um salto so. |
| Moderado | to-painted, quadros 11 e 12 | O nariz perde a borda limpa; sombra fria cai solta no focinho. | Mascarar nariz, olho e boca das pinceladas. Limitar a sombra fria a barriga e ao lado oposto ao sol. |
| Moderado | pintado.png | Figura e fundo fracos (mesma faixa de valor). Sem reflexo na agua nem sombra de contato. Pernas finas no salto. | Esfriar e escurecer a agua atras dela, borda de luz quente no dorso, reflexo sob a folha. |
| Moderado | avatar.png | So testado em quadrado. Nariz e ponta do lapis ficam nos cantos do recorte. | Testar com mascara circular; recentrar o busto se cortar. |
| Menor | ficha.png Concentrada e Confusa | Concentrada le-se como cetica; Confusa como mal-estar. | Sobrancelha nivelada e olho a 60%; boca reta curta e sobrancelha inclinada de um lado so. |
| Menor | poses.png Modo foco | O brilho do livro e um cone com borda macia (degrade). | 2 a 3 faixas chapadas com alpha 20, 35 e 50%. |
| Menor | folhas de contato | Sem titulo, sem tempo por quadro, tile 6 do pintado com mascara branca. | Legendar ou tirar o tile. |

## Tres prioridades do critico

1. Garantir o avatar em tamanho pequeno (nariz no tema escuro, 6 expressoes que sobrevivam em 28 px, mascara circular).
2. Recolocar o lapis como assinatura (base mais alta, angulo aberto, ponta na silhueta) e separar as poses duplicadas.
3. Refazer a atuacao dos clipes: startle e celebrate voltam ao repouso, studying escreve, thinking muda o rosto, os "Z" saem. No mundo pintado, mascarar o rosto das pinceladas e dar reflexo e sombra de contato.
