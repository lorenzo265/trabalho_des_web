# Candidato 2 · Plano de estudos como módulo profundo e puro (a IA ajusta, não inventa)

| | |
|---|---|
| Veredito | Fazer agora (motor, ajustes e formulário na tela). A proposta feita pela IA fica para depois dos candidatos 3 e 4 |
| Viabilidade técnica | Alta |
| Esforço estimado | M (estimativa: 2 a 3 dias para guardar os ajustes, criar as rotas, o formulário e a lista de ajustes ativos; supõe o spike aplicado e não inclui a ferramenta da IA) |
| Risco | Baixo: o motor é puro e tem 33 testes sem banco; o risco que sobra é a IA errar a data da prova, e a confirmação na tela cobre isso |
| Depende de | nenhum para o motor e o formulário; candidatos 3 e 4 para a IA propor ajustes; o candidato 1 muda onde mora o tipo `StudentSituation` |
| Spike | 4 tipos de ajuste no contrato e no motor + 3 bugs corrigidos · API 327 passaram, 1 pulado · web 259 passaram · typecheck ok |

## Resumo

O plano de estudos já existe no commit `d275458` e é um módulo profundo de verdade: uma chamada (`buildPlan`) devolve a semana inteira, e as regras moram num arquivo só. A revisão achou três bugs com efeito real: o plano passa das horas que o aluno informou (350 min numa semana de 180), um tópico com prazo vencido some do plano, e o plano diz "vale 100% da média" quando o aluno nunca informou pesos. Também achou que a sobrecarga (dias com mais tarefas do que tempo) não é tratada: com três trabalhos para amanhã, o plano de hoje chega a 1.200 min. A metade que faltava, "a IA ajusta, não inventa", virou uma lista fechada de 4 ajustes que o motor confere contra os dados do aluno antes de aplicar. Recomendo aplicar o spike agora, guardar os ajustes numa tabela e oferecer um formulário (funciona sem chave de IA); a IA entra depois, só propondo ajustes desta lista.

## O que existe hoje

Termos usados: **módulo** é um pedaço de código com uma porta de entrada; **interface** é tudo o que quem chama precisa saber (tipos, regras, erros); **profundo** quer dizer interface pequena com muito comportamento atrás; **função pura** devolve sempre o mesmo resultado para a mesma entrada e não lê banco nem relógio.

**O módulo é profundo.** As citações abaixo são do `d275458`.
- `buildPlan(s, profile, personalized, horizon)` em `apps/api/src/modules/plan/engine.ts:132-137` recebe a Situação do aluno e o perfil e devolve o plano. Atrás dele há cerca de 400 linhas de regras: prioridade (`:50-116`), etapas de trabalho (`:248-320`), revisões espaçadas (`:374-395`), revisão de aula (`:397-426`) e tempo livre (`:497-525`).
- É pura: não importa banco nem relógio (`engine.ts:1-13`), e o teste `plan-engine.test.ts:133-139` confere que duas chamadas dão o mesmo resultado.
- Três chamadores passam por ela: `GET /study-plan` (`routes.ts:48`), "levar para as metas" (`routes.ts:60`) e o contexto do Tutor (`repo.ts:58`). Isso é **alavancagem**: o que quem chama ganha. As regras num arquivo só são a **localidade**: o que quem mantém ganha.

**Onde a interface vaza.**
- O parâmetro `horizon` não tem nenhum chamador (busca por `buildPlan(` com 4 argumentos: 0 resultados). Ele também depende de um detalhe escondido: `snapshot.ts:86` só carrega aulas até `today + 14`, então um horizonte maior perderia revisões de aula sem aviso.
- `subjectPriorities` e `assignmentBuffer` são exportadas só para teste (`engine.ts:50`, `:244`). O resultado de `subjectPriorities` já sai no plano (`plan.priorities`), então dá para testar pela interface.
- As rotas guardam regra de negócio: a rota filtra as disciplinas "difíceis" com SQL próprio (`routes.ts:39-40`) e repete a janela de 7 dias (`routes.ts:57-59`). "Levar para as metas" faz a deduplicação e a gravação dentro da rota (`routes.ts:62-76`). Esse é o terreno do candidato 3.
- `plan/repo.ts:3` importa o tipo `StudyPlanContext` do módulo do chat: o plano conhece o formato do Tutor. É um acoplamento pequeno, mas na direção errada.
- `snapshot.ts:64-145` faz 7 consultas próprias (users, subjects, topics, assignments, lessons, study_sessions, materials). É a "7ª cópia" de SQL que o candidato 1 aponta.

**Testes.** Antes do spike, `plan-engine.test.ts` tinha 20 testes: 4 do perfil, 13 pelo `buildPlan` e 3 que passam por fora da interface (`subjectPriorities` em `:106-123` e `assignmentBuffer` em `:125-130`). `plan.test.ts` tinha 10 testes de rota. Baseline do arquivo: 30 passaram.

**Bugs encontrados** (cada um tem teste que falhou antes da correção):

| # | O que acontece | Evidência | Corrigido? |
|---|---|---|---|
| 1 | O tempo livre passa das horas informadas. A capacidade do dia é `round(horas ÷ dias ÷ bloco)` com mínimo de 1 bloco (`engine.ts:148`). | 3 h/semana, 7 dias, blocos de 50 min: plano com 350 min. 1 h e 7 dias: 140 min. 10 h e 5 dias: 625 min. Isso contradiz a promessa de `docs/pesquisa/tecnicas-de-estudo.md:102` ("o tempo livre do plano cabe na carga semanal") | Sim |
| 2 | Um tópico aberto com prazo vencido some do plano. O tempo livre só aceita tópicos sem prazo ou com prazo depois do plano (`engine.ts:445`), e a véspera só vale para prazos de hoje em diante (`:165`). | Teste com tópico "estudando" vencido em 20/10: nenhuma tarefa dele. No seed de demonstração, os prazos são relativos ao dia do seed (`seed/demo.ts:204`), então a partir do 4º dia depois do seed "Aprendizado supervisionado" some | Sim |
| 3 | O plano inventa o peso do trabalho. O peso padrão é 1 (`db/003-grades.sql:6`), e com um trabalho só na disciplina a fatia vira 100% (`grades/calc.ts:80`). | Com os dados do portal de teste, a rota devolve "Trabalho "Projeto G2" vence hoje (100% da média)" | Sim (texto) |

O bug 3 importa para este candidato: quem inventava um número era o próprio motor, não a IA. O spike só cita a % quando algum peso da disciplina foi mudado pelo aluno. É uma heurística (`snapshot.ts:118`). O certo é uma coluna que diga "peso informado". As contas continuam supondo pesos iguais, como diz o comentário da migração.

Casos verificados sem bug: sem disciplinas, o plano sai vazio (`plan-engine.test.ts:256-263`). Com horizonte 0, a função devolve 0 dias e não quebra. O fuso tem um detalhe menor: `snapshot.ts:129` converte a data de conclusão sempre no fuso de São Paulo, enquanto `today` vem do navegador (`routes.ts:46`). Fora desse fuso, perto da meia-noite, a revisão pode cair um dia antes ou depois.

**Sobrecarga (dias acima da capacidade): não está bem tratada.** Medido com 3 trabalhos de 33% para amanhã: hoje fica com 480, 600 e 1.200 min para blocos de 20, 25 e 50 min, com capacidade de 100 a 120 min. Com 4 trabalhos para daqui a 7 dias e blocos de 50 min, a terça fica com 600 min para 100. As causas:
- As etapas são medidas em blocos (`engine.ts:258`, `:281`). O mesmo trabalho "custa" 160 min para quem tem foco curto e 400 min para quem tem foco longo. O tamanho do foco não deveria dobrar o trabalho.
- Com menos de 4 dias até o prazo interno, as etapas ignoram a capacidade (`engine.ts:262`). O espalhamento por custo (`:297-320`) só entra com 4 dias ou mais, e mesmo assim é guloso: o próprio teste aceita 1 bloco além do dia (`plan-engine.test.ts:173`).
- A única defesa é o aviso na tela (`StudyPlan.tsx:101-107`), que manda "aumentar as horas no diagnóstico". Isso muda o perfil de vez, para resolver um problema de uma semana.

**O relatório.** As colunas "Depois" do candidato 2 batem com o código: prioridade por risco, etapas com folga, revisões espaçadas, intercalação (alternar tópicos), técnica citada em cada tarefa (`contracts/src/plan.ts:221`) e funcionamento no modo demonstração. O "Antes" está desatualizado: o plano não existe "só no texto do prompt". A regra 8 já manda usar o plano de hoje (`chat/prompt.ts:38`), e o tutor de demonstração mostra as tarefas (`chat/demo.ts:30-31`). A promessa "IA → ajuste estruturado (schema zod) → o motor aplica" não existia no `d275458`; o spike a constrói. "A IA não inventa prazos nem notas" valia para a IA (ela não tinha como escrever nada), mas o motor inventava a % da média (bug 3).

## Proposta

**O ajuste.** Um ajuste é um fato ou uma preferência que o aluno declarou e que o motor sabe aplicar. A lista é fechada: não existe ajuste que mude nota, peso ou prazo de trabalho, porque esses dados vêm do LEX. A rota `lessons/routes.ts:47` já diz isso: "Só o PESO é do aluno; título, prazo, situação e nota vêm da faculdade".

```ts
// packages/contracts/src/plan.ts (feito no spike)
export const planAdjustmentSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('prova'), subjectId: z.number().int(), date: dateOnly, title: z.string().trim().min(1).max(80) }),
  z.object({ kind: z.literal('tempo'), weeklyMinutes: z.number().int().min(0).max(3600), from: dateOnly, until: dateOnly }),
  z.object({ kind: z.literal('trabalho_pronto'), assignmentId: z.number().int() }),
  z.object({ kind: z.literal('foco'), subjectId: z.number().int(), until: dateOnly }),
]);

// apps/api/src/modules/plan/engine.ts (feito no spike)
export interface PlanOptions { adjustments?: readonly PlanAdjustment[]; horizon?: number }
export function buildPlan(s: StudentSituation, profile: StudyProfile, personalized: boolean, opts?: PlanOptions): StudyPlan;
export function checkAdjustment(s: StudentSituation, a: PlanAdjustment): { ok: true } | { ok: false; reason: string };
```

| O aluno diz | Ajuste | O que o motor faz | Até quando vale |
|---|---|---|---|
| "tenho prova de Redes na sexta" | `prova` | sessões de recuperação 6, 3 e 1 dia antes (a do meio é simulado com tempo, 2 blocos); mais prioridade; razão "(você informou)", sem % | até a data da prova |
| "essa semana trabalho, só tenho 3 h" | `tempo` | troca as horas da semana nas datas pedidas; prazos continuam | `until` (no máximo 14 dias) |
| "já terminei o trabalho de BD" | `trabalho_pronto` | tira as etapas e o aviso de atraso; a situação no LEX não muda | até o LEX marcar como entregue, ou prazo + 7 dias |
| "quero focar em IA" | `foco` | +2 de prioridade, então mais tempo livre | `until` (no máximo 14 dias) |

**Por que a IA não consegue inventar.** O ajuste passa por três filtros:
1. O esquema zod recusa tipos fora da lista (`nota`, `prazo`) e campos fora do formato.
2. `checkAdjustment` exige ids que existem na Situação do aluno, datas reais (a regex aceita 31/02, a função recusa) e janelas limitadas (prova em até 60 dias).
3. O `buildPlan` confere de novo a cada leitura e ignora o ajuste que deixou de valer, por exemplo quando o LEX marca o trabalho como entregue.

O motivo da recusa volta em português ("Não achei essa disciplina entre as suas."). Assim a IA pode perguntar ao aluno em vez de chutar. A prova **não** vira trabalho: um trabalho manual com peso padrão 1 mudaria a "nota necessária" da Projeção.

**Onde guardar (proposto, não construído).**

```sql
-- 008-plan-adjustments.sql
create table plan_adjustments (
  id integer primary key,
  user_id integer not null references users(id) on delete cascade,
  payload text not null,          -- JSON validado por planAdjustmentSchema
  source text not null check (source in ('aluno', 'tutor')),
  status text not null check (status in ('proposto', 'ativo')),
  ends_on text not null,          -- AAAA-MM-DD; depois disso o ajuste não é lido
  created_at text not null,
  confirmed_at text
);
```

Funções do repositório: `activeAdjustments(db, userId, today)`, `addAdjustment(db, userId, input, source, today)` (faz parse, roda `checkAdjustment` e grava), `confirmAdjustment` e `removeAdjustment`. `planFor` passa os ativos para o `buildPlan`. A limpeza acontece na leitura, apagando o que venceu há mais de 30 dias. Não precisa de tarefa agendada, porque é uma instância só (`docs/deploy.md`). Limite sugerido: 20 ajustes ativos por aluno.

**Confirmação.** Um ajuste vindo do formulário (`source = 'aluno'`) já entra ativo. Um vindo do Tutor entra como `proposto`. O servidor monta o texto do cartão a partir dos ids ("Prova 1 de Redes, sexta, 30/10"), e não a partir do texto da IA. O aluno toca em Confirmar ou Descartar. Uma proposta sem resposta vence em 24 h. Esse fluxo de proposta e confirmação é o mesmo do candidato 3.

**Modo demonstração.** A tela do Plano ganha "Ajustar a semana", um formulário com os 4 tipos. As listas de disciplinas e trabalhos vêm dos dados do aluno, então não dá para inventar nada nem pela tela. Isso funciona sem `OPENROUTER_API_KEY`. O tutor de demonstração só aponta para o botão.

**Seam e adapters.** O seam (o lugar onde a interface mora) é `PlanAdjustment` + `checkAdjustment` + `buildPlan(..., { adjustments })`. Há dois produtores: o formulário e a ferramenta do Tutor. Com dois adapters, o seam é real, não hipotético. **Teste da deleção:** sem `checkAdjustment`, a validação reapareceria em três lugares (rota do formulário, ferramenta do Tutor e leitura do plano). A função se paga.

**Sobrecarga: o que corrigir.**
- No motor, sem IA:
  - medir as etapas em minutos (por exemplo 200 min para trabalho pesado), arredondando para blocos;
  - quando o prazo não deixa dias, gerar uma etapa única "versão mínima";
  - devolver por dia `overMinutes` e a ordem em que cortaria as tarefas (primeiro o tempo livre, depois os trabalhos de menor peso).
- Ajustes que resolvem: `tempo` (mais horas só nesta semana, em vez de mudar o diagnóstico), `trabalho_pronto` (o teste de sobrecarga do spike mostra hoje com 200 min a menos), e dois tipos novos:
  - `versao_minima {assignmentId}`: o aluno aceita entregar o básico de um trabalho de pouco peso;
  - `dias {days, from, until}`: "esse fim de semana eu posso".
- Nenhum desses ajustes move prazo nem muda nota.

**Alternativas consideradas.**
- (a) A IA gerar o plano inteiro em JSON: não dá para testar, inventa prazos, não funciona na demonstração e custa por chamada.
- (b) Ajuste como edição do diagnóstico ("só 3 h" muda `weeklyHours`): o efeito ficaria para sempre e a prova não tem lugar no perfil. O `foco` permanente já existe como "disciplina difícil".
- (c) A prova como trabalho manual: muda a Projeção de notas e briga com o LEX, que é a fonte dos trabalhos.
- (d) Notas livres que só a IA lê: nada é validado.

## O que o spike provou

Commit local `bd31736` em `spike/candidato-2`; patch em `spikes/candidato-2.patch` (8 arquivos, +446 −50).
- `packages/contracts/src/plan.ts:276-310`: esquema dos 4 ajustes, limites (60 e 14 dias) e `capacityMinutes` por dia (`:241`).
- `apps/api/src/modules/plan/engine.ts`:
  - `checkAdjustment` (`:78`) e `adjusted` (`:120`);
  - `weekdayCapacity` (`:243`): os blocos da semana espalhados pelos dias a partir da segunda. A soma nunca passa das horas informadas, e o mesmo dia da semana tem sempre o mesmo tempo, porque o plano anda um dia por vez;
  - sessões de prova (`:494-546`);
  - tópico vencido de volta ao plano;
  - `citeShare` (`:221`).
- `snapshot.ts:118,148`: marca os pesos que ainda estão no padrão.
- Web: o aviso usa a capacidade do dia (`StudyPlan.tsx:101-110`) e a fixture ganhou um campo (`test/utils.tsx:186`). A regra de capacidade foi atualizada em `docs/pesquisa/tecnicas-de-estudo.md:122`.
- Testes novos: 3 de casos de borda e 10 de ajustes em `plan-engine.test.ts:286-415`, todos pelo `buildPlan` ou pelo `checkAdjustment`, mais 1 de rota em `plan.test.ts` (peso padrão). Um teste antigo mudou: `plan-engine.test.ts:141-150` fixava 125 min/dia. Agora a sexta tem 100 e o teste confere cada dia contra a capacidade dele.

Comandos e resultados:
- `cd apps/api && npx vitest run`: 22 arquivos, **327 passaram, 1 pulado** (baseline 313 + 14 novos).
- `cd apps/web && npx vitest run`: 35 arquivos, **259 passaram**.
- `npm run typecheck`: **saída 0**.
- `z.toJSONSchema(planAdjustmentSchema)` gera um JSON Schema com `oneOf` de 4 variantes (1.282 caracteres). Ou seja, o mesmo esquema pode virar a definição da ferramenta da IA.

**O que o spike NÃO provou:** a tabela, as rotas, o formulário, a lista de ajustes ativos na tela e a ferramenta do Tutor (nenhum modelo foi chamado). Também não provou que um provedor aceite `oneOf` no topo do esquema da ferramenta; o mais seguro é embrulhar num objeto `{ ajuste }`. Nem provou que a IA resolve "sexta" para a data certa. Os tipos `versao_minima` e `dias` e a correção das etapas em minutos ficaram só no desenho.

## Custos e riscos

- **Produção:** uma migração nova (008). A lista de migrações é por posição (`db/db.ts:8`), então ela conflita com outros candidatos que também criem a 008: combinar a ordem antes. SQLite numa instância só basta. Não há variável de ambiente nova.
- **Dados:** nada a migrar. A nova capacidade muda o plano de todos um pouco (10 h em 5 dias: de 625 para 600 min na semana; a sexta fica com 4 blocos). Disciplinas com peso padrão deixam de mostrar "% da média" no plano. No portal de teste, isso vale para todas.
- **Contrato:** `PlanDay.capacityMinutes` passou a ser obrigatório. Um app antigo no cache do PWA continua funcionando, porque o zod descarta campos a mais por padrão. `plan.capacityMinutes` agora é a maior capacidade de um dia.
- **Riscos:**
  - O título da prova é texto livre (até 80 caracteres) que volta para o prompt do Tutor: precisa passar pelo `clean` de `study-context.ts` como os outros dados.
  - `subjectPriorities` continua exportada e agora recebe um tipo interno; o passo 2 do plano resolve.
- **Curva de aprendizado:** baixa. O grupo já usa zod e Vitest; `discriminatedUnion` é o único conceito novo.

## Como isso ajuda a IA no app

- O modo "Coach do plano" da seção final do relatório passa a ter um alvo exato: uma ferramenta `propor_ajuste` cuja entrada é o `planAdjustmentSchema`. Se a IA errar, recebe o motivo de `checkAdjustment` e pergunta ao aluno.
- O Tutor passa a receber os ajustes ativos junto com o plano de hoje (`StudyPlanContext`), para não propor de novo o que já está valendo.
- Cada tarefa que vem de um ajuste diz "(você informou)". O aluno vê de onde veio, e o professor pode conferir.
- O coach de trabalhos ganha `trabalho_pronto` e, depois, `versao_minima`, sem tocar no que vem do LEX.
- A ordem do cache sugerida no relatório não muda: os ajustes entram no bloco de dados do aluno.

## Plano em passos pequenos

1. Aplicar o spike (bugs 1 a 3, esquema, motor e testes). Já está verde.
2. Deixar de exportar `subjectPriorities` e `assignmentBuffer` e passar os 3 testes deles pelo `buildPlan`. Juntar `personalized` às opções.
3. Migração 008 e `plan/adjustments.ts` (adicionar, listar ativos, remover), testados com `:memory:`. `planFor` passa a ler os ajustes.
4. Rotas `GET/POST/DELETE /study-plan/adjustments` (origem `aluno`), e o plano devolve `adjustments: { id, label, endsOn }[]`.
5. Web: "Ajustar a semana" e a lista com "remover". Com isso a demonstração já funciona.
6. Motor: etapas em minutos, `overMinutes` por dia e os ajustes `versao_minima` e `dias`.
7. Tutor: ajustes ativos no contexto (texto e demo).
8. Depois dos candidatos 3 e 4: a ferramenta `propor_ajuste`, o status `proposto`, o evento no SSE, o cartão e a confirmação.

## Decisões para o grupo

1. **A prova vira ajuste ou trabalho?** Recomendo ajuste: não mexe na Projeção e não briga com o LEX.
2. **Quanto tempo vale um ajuste?** Recomendo `tempo` e `foco` por no máximo 14 dias, a prova até a data e `trabalho_pronto` até o LEX mudar ou o prazo + 7 dias.
3. **Uma proposta da IA pode valer sem confirmação?** Recomendo que não. Sem resposta, ela vence em 24 h.
4. **Pesos padrão:** o plano não cita %, mas as contas supõem pesos iguais. Recomendo manter assim e pedir os pesos na tela de Notas, com uma coluna "peso informado" no lugar da heurística.
5. **Dia marcado no diagnóstico que fica sem bloco na semana** (poucas horas): ele recebe revisões? Recomendo que não, como o spike faz. As horas declaradas valem mais.
6. **Etapas de trabalho em minutos fixos ou em blocos?** Recomendo minutos: o tamanho do foco não deve mudar o tamanho do trabalho.
7. **Até quantos dias antes dá para informar uma prova?** Recomendo 60 dias. É o valor do spike, uma escolha minha e não um dado da pesquisa.

## Recomendação

Aplicar o spike agora: ele corrige três erros que o aluno vê e entrega a metade que faltava do candidato no ponto mais barato, um esquema fechado mais uma função de conferência pura. Em seguida, guardar os ajustes e oferecer o formulário, o que funciona no modo demonstração. Só depois dos candidatos 3 e 4 deixar a IA propor ajustes, sempre com a confirmação do aluno. Tratar a sobrecarga no mesmo ciclo do passo 6: hoje ela gera dias de 10 a 20 horas, e o aviso na tela não resolve.
