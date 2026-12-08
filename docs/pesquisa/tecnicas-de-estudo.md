# Técnicas de estudo com evidência: base do Plano de estudos

Pesquisa feita em dezembro de 2026 para o recurso **Diagnóstico + Plano de estudos** do EduMind. As referências foram conferidas nos registros de DOI (Crossref e OpenAlex) e, quando possível, nas páginas das editoras ou no PubMed. Os números vêm dos resumos oficiais. Quando um número só foi encontrado em fonte secundária, isso está indicado.

O código que aplica cada regra fica em `apps/api/src/modules/plan/`. O motor está em `engine.ts` e o diagnóstico em `profile.ts`. O catálogo de técnicas que o aluno vê fica em `packages/contracts/src/plan.ts` (`TECHNIQUES`).

## 1. Resumo para quem tem pressa

| Técnica | Evidência | O que o plano faz |
|---|---|---|
| Prática de recuperação (testar-se) | Alta: várias meta-análises | Toda revisão e toda prática pedem para responder **sem consultar** e só depois conferir. |
| Revisão espaçada | Alta | Revisões curtas 1, 3, 7, 14 e 30 dias depois de concluir um tópico, e revisão da aula no dia seguinte. |
| Prática intercalada | Moderada | Quando há 2 ou mais tópicos concluídos, a prática mistura tópicos da disciplina. O tempo livre alterna disciplinas. |
| Autoexplicação | Moderada | Estudar um tópico novo é explicar com as próprias palavras o porquê de cada parte. |
| Exemplos resolvidos | Moderada (matemática) | Ao estudar um tópico: estude um exemplo resolvido e resolva outro parecido sem olhar. |
| Planejamento de trás para frente e intenções de implementação | Alta | Trabalhos viram 4 etapas com **prazo interno** antes da entrega. Quem deixa para a última hora ganha mais folga. |
| Autoavaliação com critérios | Moderada | A última etapa de cada trabalho é conferir item por item o enunciado e os critérios. |
| Blocos de foco com pausas combinadas | Inicial (só humor e cansaço) | O tamanho do bloco vem do diagnóstico. O app **não** promete nota melhor por causa disso. |

O que **não** fazemos: adaptar o ensino a "estilos de aprendizagem" (visual, auditivo, cinestésico). Isso não tem evidência (seção 4).

## 2. As técnicas, uma a uma

### 2.1 Prática de recuperação

Puxar a matéria da memória (responder, escrever o que lembra, explicar sem olhar) ensina mais do que reler.

- **Dunlosky et al. (2013)** avaliaram 10 técnicas. Testar-se e espaçar receberam utilidade **alta**. Reler, grifar e resumir receberam utilidade **baixa**.
- **Donoghue & Hattie (2021)** fizeram a meta-análise dessas 10 técnicas (242 estudos, efeito médio 0,56). Espaçar e testar-se continuam no topo.
- **Yang et al. (2021):** 222 estudos com 48.478 estudantes. Quizzes em sala de aula elevam o desempenho (g = 0,50).
- **Roediger & Karpicke (2006):** quem releu foi melhor no teste após 5 minutos. Depois de 2 dias e de 1 semana, quem se testou lembrou muito mais, mesmo se sentindo menos confiante. É a "ilusão de fluência": parecer familiar não é saber.
- **Agarwal, Nunes & Blunt (2021):** em 50 experimentos em salas de aula reais, 57% dos efeitos foram médios ou grandes. Só 6% vieram de fora de países ocidentais ricos, o que limita a generalização para o Brasil.
- **Ansiedade:** **Yang et al. (2023)**, com 24 estudos, mostram que testes práticos **reduzem** a ansiedade de prova (g = −0,52), sobretudo quizzes fáceis. Por isso o diagnóstico liga "muito ansioso" à prática de recuperação.

**No app:** revisões ("Revisar sem consultar"), práticas e a preparação do tópico na véspera do prazo usam esta técnica. O pedido pronto para o Tutor IA diz "uma pergunta de cada vez, e só corrija depois que eu responder". A regra 4 do prompt do tutor diz o mesmo.

### 2.2 Revisão espaçada

O mesmo tempo de estudo, dividido em dias diferentes, fixa mais do que tudo de uma vez.

- **Carpenter, Pan & Butler (2022)**, revisão na *Nature Reviews Psychology*. Destacam o **reaprendizado sucessivo**: recuperar com feedback até acertar e repetir em sessões espaçadas.
- **Latimier, Peyre & Ramus (2021)**, 29 estudos. Espaçar a recuperação supera concentrá-la (g = 0,74). Intervalos crescentes e intervalos iguais **não diferiram** (g = 0,03). O que importa é espaçar, não a fórmula exata.
- **Cepeda et al. (2008):** o melhor intervalo cresce com o tempo até a prova, mas cai como proporção dele. Fica em cerca de 20–40% para uma prova em 1 semana e em cerca de 5–10% para uma prova em 1 ano. (A regra "10–20%", que circula muito, **não** está no artigo.)
- **Martinengo et al. (2024)**, 23 ensaios em cursos da saúde. O ensino online espaçado superou o concentrado em conhecimento (SMD 0,32) e em mudança de comportamento (SMD 0,67).

**No app:** um tópico marcado como concluído gera revisões curtas (metade de um bloco, no mínimo 10 min) 1, 3, 7, 14 e 30 dias depois. Se a revisão cai num dia sem estudo, vai para o próximo dia disponível. São no máximo 3 revisões por dia. Cada aula ganha uma revisão de 5 a 10 minutos no dia seguinte. Pela Latimier (2021), usar 1-3-7-14-30 é uma escolha prática, não uma exigência da evidência.

### 2.3 Prática intercalada

Misturar exercícios de tópicos parecidos ensina a escolher o método certo, como na prova.

- **Brunmair & Richter (2019)**, 59 estudos. Efeito global moderado (g = 0,42), menor em matemática (0,34). Funciona melhor com categorias parecidas e material complexo. Com listas de palavras, estudar em bloco foi melhor (−0,39).
- **Samani & Pan (2021)**, 8 semanas de física na universidade. Listas intercaladas deram ganhos medianos de 50% e 125% em testes com problemas novos, embora os alunos achassem que tinham aprendido **menos**.
- **Abel et al. (2024):** os alunos preferem estudar em bloco. Passam a intercalar quando entendem o valor de distinguir categorias.

**No app:** com 2 ou mais tópicos concluídos, a prática da disciplina vira "Prática misturada" de 2 a 3 tópicos. O texto explica o porquê ("treina escolher o método certo, como na prova"). No mesmo dia, o tempo livre alterna disciplinas.

### 2.4 Autoexplicação e elaboração

- **Bisra et al. (2018)**, 64 relatórios com quase 6.000 participantes, a maioria universitários. Induzir a autoexplicação melhora a aprendizagem (g = 0,55).
- **Fiorella & Mayer (2016)** e **Brod (2021)** revisam estratégias generativas (explicar, mapear, desenhar, testar-se). Em universitários, todas se mostraram eficazes.

**No app:** "Estudar: \<tópico\>" pede para parar a cada parte e explicar o porquê com as próprias palavras, e terminar escrevendo de memória o que aprendeu. As formas de praticar do diagnóstico (questões, cartões, explicar em voz alta, desenhar esquemas de memória) são todas variações de recuperação e geração.

### 2.5 Exemplos resolvidos

- **Barbieri et al. (2023)**, 55 estudos. Exemplos resolvidos melhoram o desempenho em matemática (g = 0,48). Exemplos só corretos rendem mais. Acrescentar instruções de autoexplicação **aos exemplos** teve efeito negativo.

**No app:** o texto do estudo diz "se houver exemplo resolvido, estude um e resolva outro parecido sem olhar". É uma sugestão, não uma etapa obrigatória.

### 2.6 Planejamento de trás para frente e intenções de implementação

- **Buehler, Griffin & Ross (1994):** subestimamos o tempo das **nossas** tarefas (falácia do planejamento). Ligar a estimativa a experiências passadas reduziu o viés.
- **Gollwitzer & Sheeran (2006)**, 94 testes. Planos "se for a situação Y, então faço X" aumentam o alcance de metas (d = 0,65).
- **Procrastinação:** **van Eerde & Klingsieck (2018)**, 24 estudos, acharam grande redução da procrastinação com intervenções, maior com terapia cognitivo-comportamental. O resumo não traz o número. **Rozental et al. (2018)** acharam g = 0,34.

**No app:**
- Cada trabalho pendente (até 30 dias à frente) vira 4 etapas: entender o pedido, pesquisar e esboçar, produzir a primeira versão, revisar com os critérios e entregar.
- As etapas se espalham pelos dias de estudo até um **prazo interno**. A folga antes da entrega real é de 2 dias para prazos de 7 dias ou mais e de 1 dia para prazos de 3 a 6 dias.
- Quem respondeu "começo perto do prazo" ganha mais 1 dia de folga, quando houver tempo.
- O tamanho das etapas é em minutos (30, 60, 90 e 60 para trabalho que vale 30% ou mais da média; 30, 30, 60 e 30 para os demais), e não em blocos: o tamanho do foco do aluno não muda o tamanho do trabalho. Cada etapa vai para o dia com mais folga antes do prazo interno; com menos de 4 dias, etapas seguidas dividem o dia. Se nada cabe, o dia passa da capacidade e a tela avisa.
- O plano só cita "vale X% da média" quando o aluno informou os pesos da disciplina.
- A primeira etapa pede para decidir "o dia e a hora da próxima etapa".
- No diagnóstico, "não sei por onde começar" vira a sugestão: "quando eu sentar para estudar, começo pela primeira tarefa do plano".
- Trabalho atrasado há até 7 dias vira tarefa de hoje.

### 2.7 Autoavaliação com critérios e feedback

- **Panadero, Jonsson & Botella (2017)**, 19 estudos. A autoavaliação melhora a aprendizagem autorregulada (efeitos de 0,23 a 0,65) e a autoeficácia (0,73). Esses números vêm de trechos do resumo em índices.
- **Wisniewski, Zierer & Hattie (2020)**, 435 estudos. O feedback tem efeito médio (d = 0,48), maior quanto mais informação ele traz.

**No app:** a última etapa do trabalho é conferir item por item contra o enunciado e os critérios. O Tutor IA ajuda a montar a lista de conferência e **não** escreve o trabalho (regra 4 do prompt).

### 2.8 Blocos de foco com pausas

- **Biwer et al. (2023)**, 87 estudantes em um dia de estudo. Quem fez pausas combinadas (24/6 ou 12/3 minutos) terminou menos cansado, menos distraído e mais motivado do que quem parava quando queria. **Não** houve diferença no esforço nem na quantidade de tarefas concluídas. O estudo não mede aprendizagem.

**No app:** o tamanho do bloco vem da pergunta sobre foco (20/5, 25/5, 45/10 ou 50/10 minutos). O catálogo marca a evidência como **inicial**, e o app não promete nota melhor por causa disso.

### 2.9 Celular e sono

- **Celular:** a ideia de que a mera presença do celular "drena" a atenção (Ward et al., 2017) **não replicou** (Ruiz Pardo & Minda, 2022). Duas meta-análises acharam efeito nulo (Hartanto et al., 2024, d = −0,02) ou restrito à memória de trabalho (Parry, 2024). Por isso o app **não** manda deixar o celular em outro cômodo. Ele recomenda desligar as notificações e só pegar o celular na pausa: o que atrapalha é **usar** o celular no meio do estudo.
- **Sono:** em estudos observacionais com universitários, dormir mais e com regularidade acompanha notas melhores. A noite anterior à prova pesa menos do que as semanas anteriores (Okano et al., 2019). Cada hora a mais de sono previu +0,07 no GPA, e menos de 6 h foi prejudicial (Creswell et al., 2023). O tempo livre do plano cabe na carga semanal que o aluno informou, e o plano não marca estudo em dia livre. As exceções são prazos: trabalho atrasado, ou trabalho e tópico cujo prazo não deixa nenhum dia de estudo antes da entrega.

## 3. Como o plano escolhe o que entra (motor)

O motor é uma função pura: Situação do aluno + perfil → plano dos próximos 7 dias. Ele funciona assim:

1. **Prioridade de cada disciplina:**
   - risco na nota: precisa de nota alta nos trabalhos que faltam, ou a meta já não fecha (pesa 1,5× para quem quer passar ou subir a média);
   - prazos em até 14 dias, pesados pelo valor do trabalho na média;
   - tópicos em aberto;
   - disciplina marcada como difícil;
   - pouco estudo nas últimas 2 semanas.

   Disciplina em dia fica com peso baixo, só para revisões. A prioridade vira a parte do tempo livre de cada disciplina na semana.
2. **Tarefas com data certa:**
   - etapas dos trabalhos;
   - sessões de prova e demais ajustes que o aluno declarou (prova, tempo, trabalho pronto, foco): ver README;
   - estudo na véspera do prazo de um tópico;
   - revisões espaçadas;
   - revisão de aula.
3. **Tempo livre:**
   - Cada dia de estudo tem uma capacidade: os blocos inteiros que cabem nas horas por semana, espalhados pelos dias de estudo a partir da segunda. A soma nunca passa das horas informadas, e o mesmo dia da semana tem sempre o mesmo tempo.
   - Os blocos que sobram vão para a disciplina mais "atrasada" em relação à sua parte, sem repetir a mesma disciplina em sequência no mesmo dia.
   - Cada disciplina alterna estudar o próximo tópico (os "estudando" primeiro) e praticar de memória.

Cada tarefa traz a técnica usada, o "por quê" (a regra que a colocou ali) e, quando faz sentido, um pedido pronto para o Tutor IA.

## 4. Por que não há "estilo de aprendizagem"

- **Pashler et al. (2008):** para valer, o ensino por estilos precisaria mostrar que o aluno "visual" aprende mais com o método visual **e** o "auditivo" com o auditivo. Os autores acharam virtualmente nenhuma evidência disso.
- **Husmann & O'Loughlin (2019):** em 426 estudantes de anatomia, estudar alinhado ao próprio perfil VARK não se relacionou com a nota.
- **Clinton-Lisell & Litzinger (2024)**, meta-análise com 21 estudos. Houve benefício pequeno (g = 0,31), mas só 26% das medidas mostraram o padrão que a hipótese exige, e a qualidade dos estudos era baixa.
- **Hattie & O'Leary (2025)**, síntese de 17 meta-análises. Quando a correspondência é testada de fato, o efeito é desprezível (d = 0,04). Os autores recomendam ensinar estratégias eficazes.

O diagnóstico pergunta a **preferência de forma de praticar** (questões, cartões, explicar, desenhar), mas todas as opções são formas de recuperação e geração. A preferência muda a forma, não a técnica de base.

## 5. Limitações

- Quase toda a evidência vem de países ocidentais ricos (Agarwal et al., 2021). Nesta lista não há estudos com universitários brasileiros.
- Vários números de efeito vêm de resumos reproduzidos em índices, porque a editora exige login: Latimier (2021), Panadero (2017) e Theobald (2021). Os efeitos da procrastinação (van Eerde & Klingsieck, 2018) não foram confirmados.
- Gestão do tempo tem só **correlação** com notas (Aeon, Faber & Panaccio, 2021: r = 0,26 com desempenho acadêmico e r = 0,01 com testes padronizados). Não há prova de que organizar o tempo, por si só, aumente a nota.
- Treinar estratégias de estudo funciona no ensino superior (Theobald, 2021, g = 0,38; Jansen et al., 2019). O plano é uma forma de treinar essas estratégias, mas o efeito do app em si ainda não foi medido.

## 6. Referências (APA 7)

- Abel, R., de Bruin, A. B. H., Onan, E., & Roelle, J. (2024). Why do learners (under)utilize interleaving in learning confusable categories? The role of metastrategic knowledge and utility value of distinguishing. *Educational Psychology Review, 36*(2), 64. https://doi.org/10.1007/s10648-024-09902-0
- Aeon, B., Faber, A., & Panaccio, A. (2021). Does time management work? A meta-analysis. *PLOS ONE, 16*(1), e0245066. https://doi.org/10.1371/journal.pone.0245066
- Agarwal, P. K., Nunes, L. D., & Blunt, J. R. (2021). Retrieval practice consistently benefits student learning: A systematic review of applied research in schools and classrooms. *Educational Psychology Review, 33*(4), 1409–1453. https://doi.org/10.1007/s10648-021-09595-9
- Barbieri, C. A., Miller-Cotto, D., Clerjuste, S. N., & Chawla, K. (2023). A meta-analysis of the worked examples effect on mathematics performance. *Educational Psychology Review, 35*(1), 11. https://doi.org/10.1007/s10648-023-09745-1
- Bisra, K., Liu, Q., Nesbit, J. C., Salimi, F., & Winne, P. H. (2018). Inducing self-explanation: A meta-analysis. *Educational Psychology Review, 30*(3), 703–725. https://doi.org/10.1007/s10648-018-9434-x
- Biwer, F., Wiradhany, W., oude Egbrink, M. G. A., & de Bruin, A. B. H. (2023). Understanding effort regulation: Comparing 'Pomodoro' breaks and self-regulated breaks. *British Journal of Educational Psychology, 93*(Suppl. 2), 353–367. https://doi.org/10.1111/bjep.12593
- Brod, G. (2021). Generative learning: Which strategies for what age? *Educational Psychology Review, 33*(4), 1295–1318. https://doi.org/10.1007/s10648-020-09571-9
- Brunmair, M., & Richter, T. (2019). Similarity matters: A meta-analysis of interleaved learning and its moderators. *Psychological Bulletin, 145*(11), 1029–1052. https://doi.org/10.1037/bul0000209
- Buehler, R., Griffin, D., & Ross, M. (1994). Exploring the "planning fallacy": Why people underestimate their task completion times. *Journal of Personality and Social Psychology, 67*(3), 366–381. https://doi.org/10.1037/0022-3514.67.3.366
- Carpenter, S. K., Pan, S. C., & Butler, A. C. (2022). The science of effective learning with spacing and retrieval practice. *Nature Reviews Psychology, 1*(9), 496–511. https://doi.org/10.1038/s44159-022-00089-1
- Cepeda, N. J., Vul, E., Rohrer, D., Wixted, J. T., & Pashler, H. (2008). Spacing effects in learning: A temporal ridgeline of optimal retention. *Psychological Science, 19*(11), 1095–1102. https://doi.org/10.1111/j.1467-9280.2008.02209.x
- Clinton-Lisell, V., & Litzinger, C. (2024). Is it really a neuromyth? A meta-analysis of the learning styles matching hypothesis. *Frontiers in Psychology, 15*, 1428732. https://doi.org/10.3389/fpsyg.2024.1428732
- Creswell, J. D., Tumminia, M. J., Price, S., et al. (2023). Nightly sleep duration predicts grade point average in the first year of college. *Proceedings of the National Academy of Sciences, 120*(8), e2209123120. https://doi.org/10.1073/pnas.2209123120
- Donoghue, G. M., & Hattie, J. A. C. (2021). A meta-analysis of ten learning techniques. *Frontiers in Education, 6*, 581216. https://doi.org/10.3389/feduc.2021.581216
- Dunlosky, J., Rawson, K. A., Marsh, E. J., Nathan, M. J., & Willingham, D. T. (2013). Improving students' learning with effective learning techniques: Promising directions from cognitive and educational psychology. *Psychological Science in the Public Interest, 14*(1), 4–58. https://doi.org/10.1177/1529100612453266
- Fiorella, L., & Mayer, R. E. (2016). Eight ways to promote generative learning. *Educational Psychology Review, 28*(4), 717–741. https://doi.org/10.1007/s10648-015-9348-9
- Gollwitzer, P. M., & Sheeran, P. (2006). Implementation intentions and goal achievement: A meta-analysis of effects and processes. *Advances in Experimental Social Psychology, 38*, 69–119. https://doi.org/10.1016/S0065-2601(06)38002-1
- Hartanto, A., Lua, V. Y. Q., Kasturiratna, K. T. A. S., et al. (2024). The effect of mere presence of smartphone on cognitive functions: A four-level meta-analysis. *Technology, Mind, and Behavior, 5*(1), 1–14. https://doi.org/10.1037/tmb0000123
- Hattie, J., & O'Leary, T. (2025). Learning styles, preferences, or strategies? An explanation for the resurgence of styles across many meta-analyses. *Educational Psychology Review, 37*(2), 31. https://doi.org/10.1007/s10648-025-10002-w
- Husmann, P. R., & O'Loughlin, V. D. (2019). Another nail in the coffin for learning styles? Disparities among undergraduate anatomy students' study strategies, class performance, and reported VARK learning styles. *Anatomical Sciences Education, 12*(1), 6–19. https://doi.org/10.1002/ase.1777
- Jansen, R. S., van Leeuwen, A., Janssen, J., Jak, S., & Kester, L. (2019). Self-regulated learning partially mediates the effect of self-regulated learning interventions on achievement in higher education: A meta-analysis. *Educational Research Review, 28*, 100292. https://doi.org/10.1016/j.edurev.2019.100292
- Latimier, A., Peyre, H., & Ramus, F. (2021). A meta-analytic review of the benefit of spacing out retrieval practice episodes on retention. *Educational Psychology Review, 33*(3), 959–987. https://doi.org/10.1007/s10648-020-09572-8
- Martinengo, L., Ng, M. S. P., Ng, T. D. R., et al. (2024). Spaced digital education for health professionals: Systematic review and meta-analysis. *Journal of Medical Internet Research, 26*, e57760. https://doi.org/10.2196/57760
- Okano, K., Kaczmarzyk, J., Dave, N., Gabrieli, J. D. E., & Grossman, J. C. (2019). Sleep quality, duration, and consistency are associated with better academic performance in college students. *npj Science of Learning, 4*, 16. https://doi.org/10.1038/s41539-019-0055-z
- Panadero, E., Jonsson, A., & Botella, J. (2017). Effects of self-assessment on self-regulated learning and self-efficacy: Four meta-analyses. *Educational Research Review, 22*, 74–98. https://doi.org/10.1016/j.edurev.2017.08.004
- Parry, D. A. (2024). Does the mere presence of a smartphone impact cognitive performance? A meta-analysis of the "brain drain effect". *Media Psychology, 27*(5), 737–762. https://doi.org/10.1080/15213269.2023.2286647
- Pashler, H., McDaniel, M., Rohrer, D., & Bjork, R. (2008). Learning styles: Concepts and evidence. *Psychological Science in the Public Interest, 9*(3), 105–119. https://doi.org/10.1111/j.1539-6053.2009.01038.x
- Roediger, H. L., III, & Karpicke, J. D. (2006). Test-enhanced learning: Taking memory tests improves long-term retention. *Psychological Science, 17*(3), 249–255. https://doi.org/10.1111/j.1467-9280.2006.01693.x
- Rozental, A., Bennett, S. D., Forsström, D., Ebert, D. D., Shafran, R., Andersson, G., & Carlbring, P. (2018). Targeting procrastination using psychological treatments: A systematic review and meta-analysis. *Frontiers in Psychology, 9*, 1588. https://doi.org/10.3389/fpsyg.2018.01588
- Ruiz Pardo, A. C., & Minda, J. P. (2022). Reexamining the "brain drain" effect: A replication of Ward et al. (2017). *Acta Psychologica, 230*, 103717. https://doi.org/10.1016/j.actpsy.2022.103717
- Samani, J., & Pan, S. C. (2021). Interleaved practice enhances memory and problem-solving ability in undergraduate physics. *npj Science of Learning, 6*, 32. https://doi.org/10.1038/s41539-021-00110-x
- Theobald, M. (2021). Self-regulated learning training programs enhance university students' academic performance, self-regulated learning strategies, and motivation: A meta-analysis. *Contemporary Educational Psychology, 66*, 101976. https://doi.org/10.1016/j.cedpsych.2021.101976
- van Eerde, W., & Klingsieck, K. B. (2018). Overcoming procrastination? A meta-analysis of intervention studies. *Educational Research Review, 25*, 73–85. https://doi.org/10.1016/j.edurev.2018.09.002
- Ward, A. F., Duke, K., Gneezy, A., & Bos, M. W. (2017). Brain drain: The mere presence of one's own smartphone reduces available cognitive capacity. *Journal of the Association for Consumer Research, 2*(2), 140–154. https://doi.org/10.1086/691462
- Wisniewski, B., Zierer, K., & Hattie, J. (2020). The power of feedback revisited: A meta-analysis of educational feedback research. *Frontiers in Psychology, 10*, 3087. https://doi.org/10.3389/fpsyg.2019.03087
- Yang, C., Li, J., Zhao, W., Luo, L., & Shanks, D. R. (2023). Do practice tests (quizzes) reduce or provoke test anxiety? A meta-analytic review. *Educational Psychology Review, 35*(3), 87. https://doi.org/10.1007/s10648-023-09801-w
- Yang, C., Luo, L., Vadillo, M. A., Yu, R., & Shanks, D. R. (2021). Testing (quizzing) boosts classroom learning: A systematic and meta-analytic review. *Psychological Bulletin, 147*(4), 399–435. https://doi.org/10.1037/bul0000309
