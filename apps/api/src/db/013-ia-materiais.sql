-- Trechos dos materiais no Tutor (migração 13, fase 5, ADR 0003). Só acrescenta uma coluna.

-- `ai_share_materials`: 1 = os trechos dos materiais do aluno que a busca acha para a pergunta vão ao serviço de IA junto do
-- pedido (o padrão, que é o que o app sempre fez); 0 = o aluno desligou, e o Tutor responde sem ler os materiais.
alter table users add column ai_share_materials integer not null default 1 check (ai_share_materials in (0, 1));
