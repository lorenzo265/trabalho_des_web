# EduMind — Apresentação Final — roteiro do apresentador

Gerado de `docs/apresentacao/slides/*.html` (as notas de cada slide) por `node docs/apresentacao/build_pdf.mjs`.
O PDF com os slides está em [`Apresentacao_EduMind.pdf`](Apresentacao_EduMind.pdf).

## 1. EduMind

Abertura (quem abre: Lorenzo). Apresentar o grupo e o nome: Edu de educação, Mind de mente — um parceiro que organiza a cabeça do estudante antes da prova. Lema: “Estudar com plano, não no improviso.” Mostrar que o que está no celular ao lado é o app de verdade, com dados de demonstração.

## 2. Prazos, aulas, notas e materiais ficam espalhados — e o estudo acaba sem plano.

O problema é nosso, dos próprios integrantes: a informação acadêmica fica em vários lugares (portal da faculdade, agenda, anotações, planilha de notas) e a gente só descobre o prazo quando ele está perto. O EduMind nasceu para responder, todo dia, “o que eu estudo agora?”.

## 3. Tudo da vida acadêmica num só lugar

Quatro pilares. Organizar: o aluno cadastra disciplinas, tópicos e metas. Sincronizar: com o favorito "EduMind ← LEX", o app lê o LEX (Blackboard da La Salle), mostra as novidades e baixa os materiais de cada disciplina num .zip. Acompanhar: lembretes, calendário e projeção de notas. Tutor IA: um professor virtual por disciplina que conhece a situação do aluno. Reforçar a integridade acadêmica: o tutor orienta, não entrega trabalho pronto.

## 4. Quatro frentes, um produto

Cada um apresenta rapidamente a própria frente. A divisão segue a proposta de 26/10. O grupo inteiro responde por todas as partes; as frentes só definem quem lidera.

## 5. Requisitos e onde estão no EduMind

Quem apresenta: Lorenzo. Este slide responde ao enunciado do Projeto G2 (aula de 23/10), item por item. Categoria escolhida: web app que roda na nuvem, por isso precisa ser responsivo e abrir por um ícone, o que o PWA resolve. Autenticação com cadastro e login por senha; o Google é um extra. O log guarda nome, data, hora de login e de logout. Persistência: os dados ficam no servidor e cada aparelho tem a própria sessão. A área do administrador fica dentro do próprio app, no mesmo endereço, e só aparece para quem é administrador. Na demonstração mostramos cada linha desta tabela funcionando.

## 6. Arquitetura do sistema

Três aplicações em TypeScript num monorepo: o app web (React), a API (Express com SQLite) e o scraper que lê a faculdade. Elas só conversam por contratos (schemas zod em packages/contracts), então cada frente pôde trabalhar em paralelo sem quebrar as outras. O LEX é lido só por GET: pelo favorito, no navegador do próprio aluno, ou pela API com a sessão dele cifrada. A OpenRouter atende o tutor. Em produção tudo vira uma imagem Docker só, com HTTPS pelo Caddy.

## 7. Acesso e log, em qualquer dispositivo

Quem apresenta: Lorenzo. O modelo do acesso tem três tabelas (SQLite no servidor). users guarda a conta; a senha nunca é guardada, só o hash scrypt. sessions tem uma linha por dispositivo conectado: o cookie do navegador leva um token aleatório e o banco guarda só o sha256 dele, então dá para encerrar a sessão de um aparelho a qualquer hora. access_logs é o histórico pedido no enunciado: nome do usuário, data e hora de login e de logout, com dispositivo e método. Nome e e-mail são copiados no log, para o histórico continuar legível mesmo se a conta for apagada. O motivo do logout pode ser saída manual, sessão vencida (7 dias), aparelho desconectado pelo próprio aluno ou encerrada pelo administrador. O DER completo, com disciplinas, notas e tutor, está no relatório final.

## 8. Acesso e registro do log

Quem apresenta: Lorenzo. Fluxo pedido no enunciado. 1) O aluno abre o app pelo ícone, em qualquer aparelho. 2) Entra com e-mail e senha (ou Google); a API compara com o hash scrypt. 3) Se deu certo, cria uma sessão só deste aparelho e manda um cookie httpOnly. 4) Na mesma transação abre a linha do log com nome, data, hora de login, aparelho e método. 5) No logout grava a hora de saída e o motivo, uma única vez. Se a senha estiver errada, a mensagem é a mesma para e-mail inexistente e senha errada, e o limite de tentativas protege contra força bruta. O log também é fechado quando a sessão vence ou quando o aluno ou o administrador encerram aquele aparelho.

## 9. O sistema funcionando

Roteiro da demonstração ao vivo. Antes de apresentar: npm run seed e npm run dev (ou o endereço no ar). Logins: aluno@edumind.local / aluno12345 e admin@edumind.local / admin12345. Para mostrar as novidades com o portal de demonstração: sincronize, rode npm run portal:mudar e sincronize de novo (npm run portal:reset desfaz). Se a rede falhar, os próximos slides mostram cada tela.

## 10. O dia do aluno num relance

A tela inicial responde “o que eu estudo agora?”: no topo, as novidades da faculdade; depois os lembretes de prazo (dá para dispensar, e o lembrete volta se ficar mais urgente); as matérias com o progresso dos tópicos; as metas de hoje; o estudo da semana e as próximas aulas.

## 11. O que mudou na faculdade

Quem apresenta: Gustavo. O botão Sincronizar lê a faculdade e grava no EduMind. A primeira sincronização é só a linha de base; da segunda em diante o app compara e mostra as novidades, com selo no menu e aviso na tela inicial. A sincronização é idempotente: rodar duas vezes seguidas não duplica nada (isso está coberto por teste). Na demo com o portal de demonstração: sincronize, rode npm run portal:mudar, sincronize de novo.

## 12. Quanto falta para fechar a média

Na aba Trabalhos de cada disciplina: a média atual é ponderada pelos pesos; o aluno informa a média desejada e o app calcula quanto precisa tirar nos trabalhos restantes, além da média final mínima e máxima possível. A sincronização nunca sobrescreve a meta e os pesos do aluno.

## 13. Aulas e prazos no mesmo mapa

O calendário junta aulas e prazos. Clicando num dia aparece a agenda dele embaixo. O botão Baixar .ics gera um arquivo que o Google Agenda, o Outlook ou o Calendário da Apple importam.

## 14. Um tutor que conhece sua rotina

Quem apresenta: Eduardo. O tutor usa a OpenRouter (modelo Claude Haiku) com respostas em streaming. Além da disciplina, ele recebe os tópicos pendentes, as próximas aulas e os prazos do aluno, tratados como dados e nunca como instruções. Há limite de 20 perguntas por minuto por aluno para controlar o custo. Na captura ele está em modo demonstração (sem chave), que protege a apresentação de falha de rede ou de crédito; com OPENROUTER_API_KEY as respostas vêm da IA real. Integridade acadêmica: ele explica e orienta, não entrega trabalho pronto.

## 15. O mesmo app, no bolso

Quem apresenta: Tales. A interface foi desenhada primeiro para o celular: navegação inferior, botão flutuante do Tutor, cartões que deslizam. No computador, a mesma tela vira barra lateral e colunas. O app é instalável (PWA): no Android, Perfil → Instalar app; no iPhone, Safari → Compartilhar → Adicionar à Tela de Início. Instalado, abre pelo ícone em tela cheia e, sem internet, mostra os últimos dados guardados com o aviso “Sem conexão”. Precisa do endereço com HTTPS. Se der tempo, instalar no celular durante a apresentação e ligar o modo avião.

## 16. Cada acesso fica registrado

Quem apresenta: Lorenzo. Cada login e logout gera um registro com navegador e sistema do dispositivo, método de entrada e duração. O administrador filtra por usuário e período e exporta CSV. Segurança: senha com scrypt, limite de 10 tentativas de login a cada 10 minutos, cookie de sessão httpOnly e Content-Security-Policy.

## 17. Conectando ao LEX de verdade

Quem apresenta: Gustavo. O LEX é o Blackboard Learn Ultra da La Salle e exige senha e MFA. Não burlamos nada e não pedimos a senha: o aluno entra no LEX normalmente e clica no favorito "EduMind ← LEX" (arrastado uma vez da tela Aulas para a barra de favoritos). O favorito roda dentro da página do LEX, usa o mesmo leitor do servidor e só faz GET na API do próprio LEX; o resultado vai para a tela de importação do EduMind, onde o aluno confere e importa (importar de novo traz o que mudou como novidade, sem duplicar). No mesmo aviso, "Baixar materiais (.zip)" percorre aulas e pastas de cada disciplina, baixa os anexos e salva um .zip por disciplina no computador do aluno, com as pastas do LEX; documentos de texto viram .html, links vão para uma lista, vídeos ficam de fora e um LEIA-ME explica o que não entrou. Nada disso passa pelo servidor do EduMind. Para quem tem o projeto, existe também a sincronização pelo servidor (npm run lex:login e envio da sessão, guardada cifrada com AES-256-GCM). Horário e sala de aula não existem no LEX.

## 18. Testado a cada mudança

Quem apresenta: Eduardo. Os 617 testes passam (contagem de 04/12: 245 na API, 136 no scraper e 236 no app web). O teste de ponta a ponta sobe a pilha inteira e percorre 30 passos no navegador, inclusive sincronizar duas vezes seguidas sem duplicar. Outros 9 passos testam o app instalável no build de produção (abrir sem internet, aviso de conexão e apagar os dados guardados ao sair), 9 testam o login com Google contra um Google de teste que confere o PKCE e o segredo, e 8 testam o favorito do LEX contra um LEX de teste: importar, baixar os materiais em .zip e conferir que o servidor nunca fala com o LEX. São 12 pull requests integrados; todos passam pelo GitHub Actions, que também constrói e sobe a imagem Docker para conferir.

## 19. Da proposta ao que entregamos

Comparação honesta com a proposta de 26/10. Além do prometido, entregamos novidades do sync, lembretes, calendário com .ics, notas com projeção e o download dos materiais do LEX. O app está no ar no Railway, com HTTPS, em https://edumindapi-production-5cad7b3f.up.railway.app. O PWA ficou pronto em 03/12. O login com Google está no ar e foi testado no app publicado; quem já tem conta com senha conecta o Google no Perfil, e o método aparece no log de acessos do administrador. O LEX entra pelo favorito “EduMind ← LEX”, sem instalar nada, que também baixa os materiais de cada disciplina num .zip. O relatório final está em docs/entrega; falta gravar o vídeo.

## 20. O que levamos deste projeto

Fechar com o que aprendemos, um ponto por integrante se quiserem. 1) Integrar com um sistema real é negociar limites técnicos e de termos de uso. 2) IA em produto precisa de contexto, de controle de custo e de um plano B. 3) Dividir em frentes só funciona com contratos claros e testes automáticos.

## 21. Estudar com plano, não no improviso.

Encerrar com o lema do grupo e abrir para perguntas. Perguntas prováveis: por que não guardar a senha do LEX (resposta: segurança e MFA; o favorito lê o LEX no navegador do próprio aluno, sem senha nem sessão no servidor); os materiais ficam guardados no EduMind? (não: o .zip vai do LEX direto para o computador do aluno, por direito autoral e espaço); quanto custa a IA (pago por uso, com limite por aluno e teto de gasto); funciona sem internet (sim: instalado como PWA, abre com os últimos dados guardados; para salvar alterações precisa de conexão).
