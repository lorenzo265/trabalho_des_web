# Revisao final da Regia (depois do Opus)

Esta nota complementa relatorio_opus.md. Registra o que foi conferido por avaliadores de contexto limpo e o que mudou no desenho depois do relatorio do Opus.

## Resultado dos criterios que o Opus nao pode testar

| Criterio | Resultado | Como foi medido |
|---|---|---|
| A02, silhueta preta sem dica | NAO PASSOU | Tres rodadas com avaliador de contexto limpo. A v3 do Opus: hipopotamo 62%, capivara 25%. Depois dos ajustes, uma silhueta isolada: hipopotamo 88%. Em comparacao de tres versoes lado a lado, as tres foram lidas como hipopotamo (50%, 70% e 55%). A silhueta preta continua lendo como hipopotamo. |
| Reconhecimento em cor (teste extra, nao previsto no plano) | passou | Um avaliador de contexto limpo viu so a figura colorida, sem nome: capivara 75%, urso 13%, marmota ou castor 12%. Descreveu o lapis amarelo com borracha rosa na cabeca. |
| A17, A18, A19, A20 | critica independente feita | Ver out/critica-independente.md. Notas por eixo de 2 a 4 de 5. Nao ha pontuacao unica de 7 em 10; a nota de Usabilidade e acessibilidade foi 2 de 5 por causa do contraste do nariz no tema escuro. |

Limites do que isso prova: o avaliador do A02 viu so uma imagem, sem repeticao; o avaliador critico recebeu o MARCA.md (que cita a especie), entao nao testa especie; nenhum teste foi feito com pessoas.

## Ajustes de desenho feitos depois do relatorio do Opus

Para atacar o hipopotamo: garupa mais alta e dorso em declive para o ombro; barriga 11 unidades mais alta e pernas 20% mais finas; cabeca em escala 0,9 e 2 unidades mais baixa; focinho com topo em declive continuo e queixo mais curto. Para o criterio A01, o olho em 28 px ganhou um disco escuro maior (so nesse tamanho), porque a cabeca menor deixou o olho abaixo de 3 px2.

Depois disso foram rodados de novo: build (dist/capivara.html), 14 de 14 testes do motor, medicoes A01 e A03 a A16 (todos passaram) e a medicao de tremor (0,10 a 0,25 contra cerca de 20 no controle). As folhas de contato, avatar, poses e pintado foram regeneradas. As folhas out/sheets/v2-v3.png, ficha.png e poses.png refletem o desenho novo.

## Pendencias, em ordem de peso (da critica independente)

1. Avatar no tema escuro: o nariz tem contraste de 1,26:1 sobre #131937. Regra a adotar: o avatar sempre sobre chip claro #fbfaf6, ou filete claro no topo do nariz. Nao implementado.
2. Silhueta: ainda lida como hipopotamo. Opcoes: aceitar que o reconhecimento da especie vem da cor e do contexto (e trocar o criterio A02 por um teste em cor), ou redesenhar a silhueta com ajuda de ilustrador.
3. Lapis: deitado sobre o cranio, le-se como presilha e some da silhueta.
4. Poses repetidas: 6 das 14 poses sao quase a mesma silhueta.
5. Expressoes: 12 e pouco distintas em 28 px; reduzir a 6.
6. Clipes: startle termina com olho arregalado (1,1 de escala, palpebra aberta); studying bate o lapis na vertical sem riscar; thinking nao muda o rosto; "Z" como letras no sono; confete em bloco; no mundo pintado, falta reflexo e sombra de contato, e o rosto perde a borda na transicao.

Nada disso foi testado em aparelho real, em GPU ou no Safari.
