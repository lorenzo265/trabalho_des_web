# Crítica 2: movimento da fatia vertical (T05)

**O crítico independente (`estudio-design-ia:critico-independente`) NÃO foi chamado.** Esta sessão não tem a ferramenta Agent. Revisão feita pelo construtor, como observador de fora, olhando só as folhas `out/sheets/contato-studying.png`, `contato-celebrate-small.png` e `contato-nod.png` (8 quadros cada, sem legenda) e o `MARCA.md`. O orquestrador deve repetir a leitura cega (A18) em contexto limpo.

## Leitura cega das três folhas (o que eu diria sem saber o nome do clipe)

| Folha | Emoção que leio | Pretendida | Bate? |
|---|---|---|---|
| contato-celebrate-small | Alegria leve: olhos em arco, sorriso, agachamento, pulo curto com a sombra encolhendo, pouso | Reconhecimento leve | Sim |
| contato-studying | Concentração: cabeça baixa sobre o livro, pálpebra a meio, pata no livro, lápis na página acompanhando a linha | Companhia ativa, ela anota | Sim |
| contato-nod | Concordância tranquila: cabeça desce e volta, sorriso leve | Confirmação discreta | Sim, mas sutil |

## Antecipação e acomodação

- `celebrate-small`: antecipação visível no quadro 2 (agacha, 1,04 por 0,94) e acomodação nos quadros 6 a 8 (volta com `back-out`). Ok.
- `nod`: a antecipação (cabeça −2 graus em 60 ms) quase não aparece em 8 quadros; pela regra do plano ela só é obrigatória acima de 8 graus, e o aceno tem 10. Mantive os números do JSON.
- `studying`: o retorno da linha (1500 a 1750 ms) lê como "pular para a linha de baixo". A entrada pela mistura leva o lápis da orelha à página.

## Achados e decisões

1. O risco do plano ("lápis sobre o livro lê mal, porque ela não tem mãos") não se confirmou nas folhas: a pata dianteira erguida fica logo atrás do lápis e lê como a pata segurando o lápis. Não troquei para o lápis na boca.
2. Na saída de `studying` para `nod`, o JSON pede 100 ms de mistura; o lápis teria de voltar da página para a orelha em 6 quadros (82 unidades). A mistura adaptativa estica para a duração mínima que respeita A14 (6 unidades e 12 graus por quadro). Resultado: "guarda o lápis e acena" com sobreposição, sem salto.
3. Ajuste de tempo: nenhum. Ajuste de curva: nenhum.

## Medidas da fatia (`out/report.json`, chaves com sufixo `_fatia`)

- A07, relógio manual: `studying` 2400 ms por ciclo, `nod` 700 ms, `celebrate-small` 900 ms. Relógio real: `nod` 694,8 ms, `celebrate-small` 911 ms (tolerância de 50 ms).
- A14 e A15: nenhuma violação nos três clipes e nas misturas de entrada e saída de cada loop.
- A05: com `prefers-reduced-motion: reduce`, os 10 eventos ligados aos três clipes fazem só troca de expressão (deslocamento 0) ou troca de pose com crossfade de 200 ms (`timer.start`, `timer.stop`); nenhum loop roda.
- A08: 600 quadros em 10 s, percentil 95 de 16,8 ms, 0% acima de 33 ms.
