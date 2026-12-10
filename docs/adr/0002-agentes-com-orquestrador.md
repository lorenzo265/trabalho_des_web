# Grupo de agentes com o Tutor como orquestrador

O EduMind deixa de ter um único modelo com duas ferramentas de proposta e passa a ter agentes especialistas (Organizador, Professor por disciplina, Coach de foco) coordenados pelo Tutor, que é o orquestrador e a única cara da conversa. O diferencial do projeto é um agente que ajuda de verdade (organiza, prepara e age), e não um chat. Separar as responsabilidades deixa cada agente com contexto e ferramentas pequenos, e permite usar um modelo mais barato nos especialistas. A sincronização com o LEX continua sendo uma ferramenta determinística, não um agente.

**Consequências:** o custo por aluno cresce com o número de agentes. Por isso há um teto diário de uso, e o Quadro do dia volta à versão básica, sem IA, quando o teto acaba. O modo demonstração (sem chave de API) precisa continuar funcionando.
