#!/usr/bin/env python3
"""Gera docs/entrega/RelatorioFinal_EduMind.docx (relatório final do Projeto G2).

Entradas: diagramas em docs/entrega/diagramas/*.png (fontes .mmd ao lado) e capturas em docs/entrega/telas/*.png
(01–22 por `npm run e2e:shots`; 23–25 por `node docs/entrega/capturas_final.mjs`).
Uso: python3 docs/entrega/build_relatorio_final.py
PDF (com LibreOffice): soffice --headless --convert-to pdf --outdir docs/entrega docs/entrega/RelatorioFinal_EduMind.docx

Os números do texto (testes, passos de ponta a ponta, rotas, tabelas, PRs) foram conferidos em 03/12/2026 no código e
nos comandos `npm test`, `npm run e2e`, `npm run e2e:pwa` e `npm run e2e:google`. Ao atualizar o código, confira de novo.
Marcadores entre colchetes ([endereço público], [link do vídeo]...) são o que a equipe ainda precisa preencher.
"""
from pathlib import Path

from docx import Document
from docx.enum.section import WD_ORIENT, WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

BASE = Path(__file__).parent
TELAS = BASE / "telas"
DIAG = BASE / "diagramas"
OUT = BASE / "RelatorioFinal_EduMind.docx"

NAVY = RGBColor(0x1B, 0x3A, 0x5F)
MUTED = RGBColor(0x5B, 0x6B, 0x82)

# Papéis conforme a proposta de 26/10/2026 (docs/proposta/proposta.html, seção 3).
TEAM = [
    ("Gustavo Peixoto Siriacov", "202411977", "Aulas e sincronização com a faculdade (LEX); envio da entrega no LEX"),
    ("Tales Ivaniski Galina", "202510926", "Telas, experiência de uso e app instalável (PWA); vídeo de demonstração"),
    ("Lorenzo Ruggini Lindemann", "202511046", "Acessos (login e Google), segurança e hospedagem online"),
    ("Eduardo Cassel da Costa", "202513138", "Professor Tutor IA, testes e documentação (relatório final)"),
]

# ------------------------------------------------------------------ formatação (mesmas funções do build_docx.py)


def img(path: Path) -> Path:
    if not path.exists():
        raise SystemExit(f"Imagem ausente: {path} (rode `npm run e2e:shots`, capturas_final.mjs e o mermaid antes)")
    return path


def shade(cell, hex_fill: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_fill)
    tc_pr.append(shd)


def para(doc, text="", bold=False, size=None, color=None, align=None, space_after=6, italic=False):
    p = doc.add_paragraph()
    run = p.add_run(text)
    run.bold = bold
    run.italic = italic
    if size:
        run.font.size = Pt(size)
    if color:
        run.font.color.rgb = color
    if align:
        p.alignment = align
    p.paragraph_format.space_after = Pt(space_after)
    return p


def bullet(doc, label, text=""):
    p = doc.add_paragraph(style="List Bullet")
    if text:
        r = p.add_run(label)
        r.bold = True
        p.add_run(text)
    else:
        p.add_run(label)
    p.paragraph_format.space_after = Pt(2)
    return p


def numbered(doc, text):
    p = doc.add_paragraph(style="List Number")
    p.add_run(text)
    p.paragraph_format.space_after = Pt(2)
    return p


def code(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.left_indent = Cm(0.5)
    for i, line in enumerate(text.strip("\n").split("\n")):
        if i:
            p.add_run().add_break()
        r = p.add_run(line)
        r.font.name = "Consolas"
        r.font.size = Pt(9)
    return p


def caption(doc, text):
    return para(doc, text, size=9, color=MUTED, align=WD_ALIGN_PARAGRAPH.CENTER, italic=True, space_after=10)


def figure(doc, path, text, width=None, height=None):
    kw = {"width": Cm(width)} if width else {"height": Cm(height)}
    doc.add_picture(str(img(path)), **kw)
    doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
    caption(doc, text)


def shots_row(doc, items, width_cm):
    """Linha de capturas lado a lado: items = [(arquivo, legenda), ...]."""
    t = doc.add_table(rows=2, cols=len(items))
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, (name, cap) in enumerate(items):
        cell = t.cell(0, i)
        cell.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER
        cell.paragraphs[0].add_run().add_picture(str(img(TELAS / name)), width=Cm(width_cm))
        c = t.cell(1, i).paragraphs[0]
        c.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = c.add_run(cap)
        r.font.size = Pt(9)
        r.italic = True
        r.font.color.rgb = MUTED
    doc.add_paragraph().paragraph_format.space_after = Pt(4)


def table(doc, header, rows, widths=None):
    t = doc.add_table(rows=1, cols=len(header))
    t.style = "Table Grid"
    for i, h in enumerate(header):
        c = t.rows[0].cells[i]
        shade(c, "1B3A5F")
        run = c.paragraphs[0].add_run(h)
        run.bold = True
        run.font.size = Pt(9.5)
        run.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    for row in rows:
        cells = t.add_row().cells
        for i, v in enumerate(row):
            run = cells[i].paragraphs[0].add_run(v)
            run.font.size = Pt(9.5)
    if widths:
        # Largura fixa na grade e em cada célula: o LibreOffice ignora a largura só das células.
        t.autofit = False
        for col, w in zip(t._tbl.tblGrid.findall(qn("w:gridCol")), widths):
            col.set(qn("w:w"), str(int(Cm(w).twips)))
        for row in t.rows:
            for i, w in enumerate(widths):
                row.cells[i].width = Cm(w)
    doc.add_paragraph().paragraph_format.space_after = Pt(4)
    return t


def new_section(doc, landscape):
    """Nova seção (nova página) em retrato ou paisagem, com as mesmas margens."""
    s = doc.add_section(WD_SECTION.NEW_PAGE)
    s.orientation = WD_ORIENT.LANDSCAPE if landscape else WD_ORIENT.PORTRAIT
    s.page_width, s.page_height = (Cm(29.7), Cm(21)) if landscape else (Cm(21), Cm(29.7))
    s.left_margin = s.right_margin = Cm(2.2)
    s.top_margin = s.bottom_margin = Cm(2)
    return s


# ------------------------------------------------------------------ documento
doc = Document()
sec = doc.sections[0]
sec.page_width, sec.page_height = Cm(21), Cm(29.7)
sec.left_margin = sec.right_margin = Cm(2.2)
sec.top_margin = sec.bottom_margin = Cm(2)

normal = doc.styles["Normal"]
normal.font.name = "Calibri"
normal.font.size = Pt(11)
for name, size in (("Heading 1", 16), ("Heading 2", 13)):
    st = doc.styles[name]
    st.font.name = "Calibri"
    st.font.size = Pt(size)
    st.font.bold = True
    st.font.color.rgb = NAVY

# ------------------------------------------------------------------ capa
for _ in range(5):
    para(doc, "", space_after=12)
para(doc, "EduMind", bold=True, size=34, color=NAVY, align=WD_ALIGN_PARAGRAPH.CENTER, space_after=2)
para(doc, "Organizador de Estudos com IA Integrada", size=16, color=NAVY, align=WD_ALIGN_PARAGRAPH.CENTER, space_after=18)
para(doc, "Relatório final do Projeto G2", bold=True, size=14, align=WD_ALIGN_PARAGRAPH.CENTER, space_after=2)
para(doc, "Desenvolvimento de Dispositivos Móveis · Universidade La Salle", size=11, color=MUTED, align=WD_ALIGN_PARAGRAPH.CENTER, space_after=2)
para(doc, "Situação do código em 03/12/2026 · Apresentação: [data da apresentação]", size=11, color=MUTED, align=WD_ALIGN_PARAGRAPH.CENTER, space_after=36)
para(doc, "Equipe", bold=True, size=12, color=NAVY, space_after=4)
table(doc, ["Integrante", "Matrícula", "Parte que lidera (proposta de 26/10)"], [list(m) for m in TEAM], widths=[5.2, 2.6, 8.8])
para(
    doc,
    "Cada integrante lidera uma parte e revisa as outras por pull request; o grupo responde pelo trabalho inteiro. "
    "Código: github.com/lorenzo265/trabalho_des_web. App no ar: [endereço público]. Vídeo de demonstração: [link do vídeo].",
    size=10, color=MUTED,
)

# ------------------------------------------------------------------ 1. problema e objetivo
doc.add_page_break()
doc.add_heading("1. Problema e objetivo", level=1)
para(
    doc,
    "O EduMind responde, todo dia, à pergunta “o que eu estudo agora?”. O problema é dos próprios integrantes: prazos, "
    "aulas, notas e materiais ficam em lugares diferentes (o LEX da faculdade, agendas, anotações, planilhas) e o prazo "
    "costuma ser descoberto quando já está perto.",
)
para(
    doc,
    "A proposta de 26/10/2026 fixou o objetivo geral: entregar a versão final do EduMind como um aplicativo que um "
    "estudante use no dia a dia, instalado no celular, acessível de qualquer dispositivo e com um tutor de IA por "
    "disciplina. Ela partiu do protótipo entregue em 23/10 (documento ProjetoG2_261023, sobre acessos e log) e "
    "prometeu cinco entregas: tutor com IA real, login com Google, app instalável e online, leitura das aulas reais da "
    "faculdade (condicionada aos termos de uso) e o fechamento com relatório, vídeo e apresentação.",
)
para(
    doc,
    "O app é um web app mobile-first escrito em TypeScript: a mesma interface atende o celular (navegação inferior) e o "
    "computador (barra lateral), e os dados ficam no servidor, ligados à conta e não ao aparelho. Fora do escopo, também "
    "por decisão da proposta: notificações push, geração de trabalhos pela IA e operação para muitos usuários.",
)

# ------------------------------------------------------------------ 2. proposto x entregue
doc.add_heading("2. O que foi proposto e o que foi entregue", level=1)
para(
    doc,
    "Das cinco entregas, três estão prontas e testadas, duas dependem de configuração que a equipe ainda precisa fazer "
    "(credenciais do Google Cloud e o servidor com domínio) e uma está em andamento (este relatório, o vídeo e a "
    "apresentação). A tabela compara cada entrega com o que existe no repositório em 03/12/2026.",
)
table(
    doc,
    ["Entrega da proposta", "Situação", "O que existe no código e o que falta"],
    [
        [
            "1. Professor Tutor com IA real",
            "Pronto no código",
            "Cliente OpenRouter com respostas em streaming, histórico por conversa (cada conversa ligada a uma disciplina "
            "ou geral) e contexto do aluno (tópicos pendentes, próximas aulas e prazos). Limite de 20 perguntas por "
            "minuto por aluno, uma resposta por vez e até 700 tokens por resposta. Testes e capturas usam o modo "
            "demonstração (sem chave); com OPENROUTER_API_KEY a resposta vem do modelo real. Não há teto de gasto por "
            "aluno no app nem o aviso fixo de integridade acadêmica previsto na proposta (a regra está no prompt).",
        ],
        [
            "2. Login com Google",
            "Pronto no código; falta ligar",
            "OAuth 2.0 com OpenID Connect e PKCE, todo no servidor, registrado no log com o método google (PR #7, "
            "integrado em 03/12). Testado contra um Google de teste (9 de 9 passos). "
            "Com as credenciais reais: [estado do login com Google com as credenciais do Google Cloud e o domínio HTTPS].",
        ],
        [
            "3. App instalável e online",
            "PWA pronto; publicação pendente",
            "Manifesto, ícones, service worker, uso sem conexão e aviso de versão nova (PR #6, integrado em 03/12). "
            "Imagem Docker única validada na CI; deploy documentado para uma VPS (Docker Compose com Caddy) e para o Railway "
            "(endereço .up.railway.app já com HTTPS). "
            "Endereço público: [endereço público].",
        ],
        [
            "4. Aulas da faculdade reais (condicional)",
            "Pronto, com limites",
            "Adaptador do LEX (Blackboard Learn Ultra) que lê, só por GET, disciplinas do semestre, professor e trabalhos "
            "com prazo, situação e nota. O login é assistido (o aluno entra com senha e MFA no próprio navegador). O LEX "
            "não publica horário nem sala, então as aulas continuam cadastradas no app ou vêm do portal de demonstração.",
        ],
        [
            "5. Fechamento",
            "Em andamento",
            "Este relatório com diagramas atualizados; apresentação em slides. Vídeo: [link do vídeo]. "
            "Apresentação à turma: [data da apresentação].",
        ],
    ],
    widths=[3.6, 2.8, 10.2],
)
para(
    doc,
    "Além do prometido, entraram quatro funções que nasceram do uso do protótipo: novidades da faculdade a cada "
    "sincronização, lembretes de prazo, calendário com exportação .ics e notas com projeção de média (seção 4).",
)
para(doc, "Critérios de aceite da proposta", bold=True, space_after=2).paragraph_format.keep_with_next = True
table(
    doc,
    ["Critério (proposta, seção 4)", "Como está em 03/12/2026"],
    [
        ["O tutor responde com IA real e guarda o histórico por disciplina",
         "Histórico por disciplina coberto pelo e2e (“histórico de conversas lista e reabre a conversa”). Resposta da IA real depende da chave da OpenRouter no servidor; não foi demonstrada nos testes."],
        ["Entrar com Google funciona e aparece no log de acesso do administrador",
         "Coberto pelo e2e:google com um Google de teste (“admin vê o login pelo Google no log de acessos”). Falta a demonstração com o Google real."],
        ["O app abre por uma URL pública (HTTPS) e pode ser instalado no celular",
         "Manifesto, service worker e uso sem conexão cobertos pelo e2e:pwa no build de produção. A instalação num Android real fica para a apresentação. URL pública: [endereço público]."],
        ["Os testes passam e nada quebra ao sincronizar duas vezes seguidas",
         "583 testes unitários e de integração e 48 passos de ponta a ponta passam (seção 7). A sincronização é idempotente: o e2e sincroniza de novo e confere as novidades."],
        ["Documentação e vídeo entregues no prazo", "Relatório: este documento. Vídeo: [link do vídeo]."],
    ],
    widths=[6.6, 10.0],
)

# ------------------------------------------------------------------ 3. arquitetura
new_section(doc, landscape=True)
doc.add_heading("3. Arquitetura e tecnologias", level=1)
para(
    doc,
    "O sistema é um monorepo TypeScript com três aplicações e um pacote de contratos. Em produção, uma imagem Docker "
    "contém a API e o front já compilado; o Caddy fica na frente e obtém o certificado HTTPS. O LEX é lido por HTTP, sem "
    "navegador no servidor: o Playwright só roda na máquina do aluno, no login assistido, e no portal de demonstração.",
)
figure(doc, DIAG / "arquitetura-final.png", "Figura 1. Arquitetura da versão final (fonte: diagramas/arquitetura-final.mmd).", width=25.3)

new_section(doc, landscape=False)
table(
    doc,
    ["Parte", "Pasta", "Tecnologia", "Responsabilidade"],
    [
        ["Telas", "apps/web", "React 19, Vite 7, React Router; service worker próprio", "Interface mobile-first, PWA, uso sem conexão"],
        ["API", "apps/api", "Node 22, Express 5, better-sqlite3 (SQLite)", "52 rotas HTTP: acessos, admin, disciplinas, metas, estudo, tutor, sync, notas, calendário, LEX, Google"],
        ["Aulas", "apps/scraper", "Playwright (portal mock e login assistido); fetch (LEX)", "Lê disciplinas, aulas e trabalhos e devolve um resultado normalizado"],
        ["Contratos", "packages/contracts", "zod 4", "Schemas compartilhados entre web, API e scraper"],
        ["Testes", "todas", "Vitest 5, Playwright", "Unitários, integração e ponta a ponta"],
        ["Implantação", "raiz", "Docker, Docker Compose, Caddy 2, GitHub Actions", "Imagem única, HTTPS automático, CI a cada pull request"],
        ["Serviços externos", "", "OpenRouter (modelo padrão anthropic/claude-haiku-4.5), Google OAuth", "Tutor de IA e login com Google; os dois são opcionais"],
    ],
    widths=[2.4, 3.0, 5.4, 5.8],
)
para(
    doc,
    "A divisão em frentes do protótipo continua: telas, acessos e aulas conversam só pelos schemas de packages/contracts. "
    "Isso deixou cada frente mudar por dentro sem quebrar as outras; quando um contrato muda (por exemplo, o usuário "
    "ganhou os campos google e hasPassword no PR #7), o typecheck aponta todos os pontos a ajustar.",
)
para(
    doc,
    "Os serviços externos têm alternativa local, por decisão da proposta: sem chave da OpenRouter o tutor roda em modo "
    "demonstração; sem credenciais do Google o botão aparece como “em breve”; sem LEX, o portal de demonstração "
    "(SCRAPER_SOURCE=mock) fornece disciplinas, aulas e trabalhos. Assim a apresentação não depende de rede nem de crédito.",
)

# ------------------------------------------------------------------ 4. funcionalidades
doc.add_heading("4. Funcionalidades e telas", level=1)
para(
    doc,
    "As capturas vêm do app rodando com os dados de demonstração (npm run seed): celular em 390×844 e computador em "
    "1280×800. As telas de acesso, disciplinas, progresso, tutor e administração já estavam no documento de 23/10 e "
    "seguem iguais; aqui entram as que mudaram ou surgiram depois.",
)

doc.add_heading("4.1 Acesso: senha ou conta Google", level=2)
para(
    doc,
    "O login aceita e-mail e senha ou a conta Google. O botão do Google só fica ativo quando o servidor tem as "
    "credenciais; a captura foi feita com credenciais de teste, sem falar com o Google. O primeiro acesso pelo Google "
    "cria a conta sem senha. Se o e-mail já tem conta com senha, o Google não é ligado automaticamente: o dono entra com "
    "a senha e conecta em Perfil → Conta Google (seção 6 explica por quê). No Perfil também fica o cartão “App na tela "
    "inicial”, que mostra o botão Instalar app quando o navegador oferece a instalação ou o caminho pelo menu.",
)
shots_row(
    doc,
    [("23-login-google.png", "Login com o botão do Google"), ("24-perfil-google-instalar.png", "Perfil: Conta Google e App na tela inicial"), ("25-sem-conexao.png", "Início aberto sem conexão")],
    width_cm=5.0,
)

doc.add_heading("4.2 App instalável e uso sem conexão", level=2)
para(
    doc,
    "No Android o app se instala pelo botão do Perfil ou pelo menu do Chrome; no iPhone, pelo Safari (Compartilhar → "
    "Adicionar à Tela de Início). O service worker guarda os arquivos do app e, com conexão, a última resposta de cada "
    "consulta da conta. Sem internet o app abre com esses dados e mostra a faixa “Sem conexão”; alterações pedem conexão. "
    "A área do administrador, a sessão do LEX, o estado da sincronização e os arquivos .ics e .csv nunca são guardados. "
    "Depois de um deploy, aparece o aviso “Há uma versão nova do EduMind” com o botão Atualizar.",
)

doc.add_heading("4.3 Sincronização, novidades e lembretes", level=2)
para(
    doc,
    "O botão Sincronizar, na tela Aulas, lê a faculdade e grava disciplinas, aulas e trabalhos sem duplicar (cada item "
    "tem um identificador externo). A partir da segunda sincronização o app compara com a anterior e lista as novidades: "
    "trabalho novo, prazo alterado, nota lançada, aula remarcada e sala alterada. Elas aparecem num cartão em Aulas, num "
    "aviso no Início e num selo no menu. No Início, os lembretes mostram o que vence hoje, amanhã, em até 3 dias ou venceu "
    "há até 7 dias; o aluno pode dispensar um lembrete, que volta se a urgência aumentar.",
)
shots_row(doc, [("19-novidades.png", "Novidades depois de sincronizar (computador)"), ("20-lembretes.png", "Lembretes de prazo no Início")], width_cm=8.0)

doc.add_heading("4.4 Calendário e notas", level=2)
para(
    doc,
    "O calendário mostra aulas e prazos por mês ou semana, nas cores das disciplinas, e exporta um arquivo .ics para "
    "Google Agenda, Outlook ou Calendário da Apple. É um download autenticado, não um feed assinável. Na aba Trabalhos de "
    "cada disciplina, o aluno define a média desejada e o peso de cada trabalho; o app calcula a média atual, a faixa "
    "possível e quanto falta tirar nos trabalhos restantes. Meta e pesos são do aluno e a sincronização não os sobrescreve; "
    "nota, prazo e situação vêm da faculdade.",
)
shots_row(doc, [("21-calendario.png", "Calendário do mês"), ("22-notas.png", "Notas e projeção da média")], width_cm=8.0)

doc.add_heading("4.5 Professor Tutor IA", level=2)
para(
    doc,
    "O tutor responde em streaming, guarda cada conversa e pode ser aberto a partir de uma disciplina, que vira o contexto "
    "da conversa. Junto com a pergunta ele recebe as últimas 12 mensagens da conversa e um bloco com os tópicos pendentes, "
    "as próximas aulas e os prazos do aluno. O prompt de sistema manda tratar esse bloco como dado, nunca como ordem, e "
    "orientar o caminho em exercícios de avaliação em vez de entregar a resposta pronta.",
)
shots_row(doc, [("14-tutor.png", "Tutor com histórico de conversas (computador)"), ("13-aulas.png", "Aulas sincronizadas")], width_cm=8.0)

doc.add_heading("4.6 Conta do LEX", level=2)
para(
    doc,
    "O LEX exige senha e MFA, e o EduMind não automatiza nem guarda nenhum dos dois. O aluno roda npm run lex:login no "
    "próprio computador, entra normalmente no navegador que abre, e só a sessão (os cookies) é gravada em arquivo. Na tela "
    "Aulas → Conta do LEX ele envia esse arquivo; a partir daí Sincronizar lê o LEX pelo servidor. Quando o LEX recusa a "
    "sessão, ela é marcada como vencida e a tela pede para reconectar. A tela só aparece com SCRAPER_SOURCE=portal, por "
    "isso não há captura dela com os dados de demonstração.",
)

# ------------------------------------------------------------------ 5. dados
new_section(doc, landscape=True)
doc.add_heading("5. Modelo de dados", level=1)
para(
    doc,
    "O banco SQLite tem 14 tabelas, criadas pelo esquema inicial e por quatro migrações numeradas (o pragma user_version "
    "chega a 5). A Figura 2 mostra as tabelas e as colunas que importam para o relatório; o esquema completo está em "
    "apps/api/src/db/schema.sql e nos arquivos 002 a 005 da mesma pasta.",
)
figure(doc, DIAG / "der-final.png", "Figura 2. Diagrama entidade-relacionamento da versão final (fonte: diagramas/der-final.mmd).", width=25.3)

new_section(doc, landscape=False)
table(
    doc,
    ["Migração", "O que acrescenta", "Por quê"],
    [
        ["schema.sql (1)", "users, sessions, access_logs, disciplinas, tópicos, metas, estudo, conversas do tutor, aulas, trabalhos e execuções do sync", "Protótipo de 23/10"],
        ["002-change-events", "change_events", "Novidades da faculdade entre uma sincronização e a anterior; seen_at nulo = ainda não vista"],
        ["003-grades", "subjects.target_average e assignments.weight", "Meta de média e peso dos trabalhos; colunas locais que o sync não sobrescreve"],
        ["004-lex-sessions", "lex_sessions", "Sessão do LEX de cada aluno, cifrada com AES-256-GCM, com situação ok ou expired"],
        ["005-google", "users.google_sub (índice único)", "Liga a conta Google pelo identificador estável sub, não pelo e-mail; conta só do Google fica com password_hash vazio"],
    ],
    widths=[3.4, 6.6, 6.6],
)
para(
    doc,
    "O log de acesso segue a regra do documento de 23/10: todo login bem-sucedido cria uma sessão e uma linha de log na "
    "mesma transação, e o logout é gravado uma única vez com o motivo (saiu, expirou, desconectado em outro aparelho ou "
    "encerrado pelo administrador). A versão final acrescenta o método: password ou google.",
)

doc.add_heading("Fluxo de acesso com o login pelo Google", level=2)
figure(doc, DIAG / "fluxo-acesso-google.png", "Figura 3. Do login (senha ou Google) à sessão do dispositivo e ao registro no log (fonte: diagramas/fluxo-acesso-google.mmd).", height=19.5)

# ------------------------------------------------------------------ 6. segurança
doc.add_heading("6. Segurança e privacidade", level=1)
para(
    doc,
    "As decisões abaixo estão no código e, quase todas, cobertas por testes. A regra geral foi guardar o mínimo e "
    "nunca guardar segredo em texto claro.",
)
table(
    doc,
    ["Tema", "Como o EduMind trata"],
    [
        ["Senha", "Guardada só como hash scrypt com sal. O login gasta o tempo de um scrypt mesmo quando a conta não existe, e a mensagem de erro não diz qual campo está errado."],
        ["Sessão", "Token aleatório num cookie HttpOnly, SameSite=Strict e Secure atrás de HTTPS; o banco guarda só o sha256 do token. Validade de 7 dias; o servidor encerra a sessão no logout, ao desconectar um aparelho ou por ação do administrador. Métodos que alteram dados também conferem a origem da requisição."],
        ["Limites", "10 tentativas de login e 10 cadastros a cada 10 minutos; 20 perguntas por minuto ao tutor por aluno e uma resposta por vez."],
        ["Cabeçalhos", "A API responde com CSP default-src 'none', X-Frame-Options DENY, nosniff e Cache-Control no-store. As páginas do front usam CSP que só aceita scripts, estilos e dados da própria origem, e HSTS em produção."],
        ["Sessão do LEX", "Equivale a uma senha enquanto vale. O servidor guarda só os cookies do domínio do LEX, cifrados com AES-256-GCM pela chave LEX_SESSION_KEY; a API não sobe em modo LEX sem essa chave ou com endereço sem https. O aluno apaga a sessão em Desconectar."],
        ["Google (OAuth)", "Fluxo de código com PKCE (RFC 7636) todo no servidor: o navegador não vê o segredo nem o token. O state e o verificador ficam no servidor por 10 minutos; um cookie de uso único liga o retorno ao navegador que começou, contra login CSRF. O id_token é conferido (emissor, audiência, validade e e-mail verificado). A ligação usa o sub do Google. Um e-mail já cadastrado com senha não é ligado sozinho, porque o cadastro por senha não confirma o e-mail e quem o criou pode não ser o dono (pre-account hijacking)."],
        ["Dados offline", "O service worker não guarda área do admin, sessão do LEX, estado do sync nem arquivos .ics e .csv, e não intercepta /api/auth. Os dados guardados no aparelho são apagados no login, no logout, ao sair para o Google e quando a sessão expira."],
        ["Tutor", "Os dados do aluno entram no prompt delimitados e marcados como dado, para reduzir injeção de instruções. Sem chave, nada sai do servidor."],
        ["LGPD (Lei 13.709/2018)", "O app guarda o necessário para funcionar: conta, log de acesso, dados de estudo e a sessão do LEX cifrada. O aluno vê os próprios acessos e aparelhos e pode desconectar o LEX. Antes de abrir para alunos, o guia de deploy pede informar o que é guardado, confirmar com a faculdade que ler a própria conta do aluno é permitido e trocar as senhas de demonstração."],
    ],
    widths=[3.2, 13.4],
)

# ------------------------------------------------------------------ 7. qualidade
doc.add_heading("7. Qualidade: testes e integração contínua", level=1)
para(
    doc,
    "Os números abaixo foram medidos em 03/12/2026 no main, já com o login com Google (PR #7) e o preparo do deploy "
    "no Railway, com npm ci, npm run typecheck e npm test; o typecheck passou sem erros. Dos 583 testes, um (o erro "
    "claro quando a pasta do banco não aceita escrita) é pulado quando a suíte roda como root, como na máquina da "
    "medição; na CI ele roda.",
)
table(
    doc,
    ["Suíte", "Ferramenta", "Arquivos", "Testes ou passos", "Resultado"],
    [
        ["API", "Vitest", "16", "238", "237 passam, 1 pulado como root"],
        ["Scraper (inclui integração com o portal mock no Chromium)", "Vitest", "11", "123", "todos passam"],
        ["Web", "Vitest + Testing Library", "27", "222", "todos passam"],
        ["Ponta a ponta (npm run e2e)", "Playwright", "1", "30 passos", "30/30"],
        ["App instalável (npm run e2e:pwa)", "Playwright, build de produção", "1", "9 passos", "9/9"],
        ["Login com Google (npm run e2e:google)", "Playwright + Google de teste", "1", "9 passos", "9/9"],
        ["Total", "", "", "583 testes e 48 passos", ""],
    ],
    widths=[5.4, 3.8, 1.8, 3.2, 2.4],
)
para(
    doc,
    "O teste de ponta a ponta sobe a API, o front e o portal de demonstração e percorre, no navegador, cadastro, "
    "disciplinas, tópicos, metas, cronômetro, logout, outro dispositivo, sincronização, novidades, lembretes, calendário "
    "com download do .ics, notas, tutor e área do administrador. O e2e:pwa roda no build de produção e confere o manifesto e os "
    "ícones, a abertura sem internet e que sair apaga os dados guardados. O e2e:google sobe um Google de teste que confere PKCE, "
    "segredo, endereço de retorno e código de uso único.",
)
para(
    doc,
    "Cada pull request passa por três jobs no GitHub Actions: typecheck, testes, build, e2e:pwa e e2e:google; o teste "
    "de ponta a ponta com a pilha no ar; e a imagem Docker, que é construída e iniciada para conferir /api/health, o front, "
    "a CSP e que a API recusa subir sem LEX_SESSION_KEY. Sete pull requests foram integrados ao main entre 23/10 e "
    "03/12/2026; o último, o login com Google, em 03/12.",
)
para(
    doc,
    "Uso de IA no desenvolvimento: parte do código e da documentação foi escrita com o Claude Code, assistente de "
    "programação da Anthropic, e revisada pela equipe por pull request. No main, 17 dos 22 commits que não são de merge "
    "têm o Claude como autor.",
)

# ------------------------------------------------------------------ 8. deploy
doc.add_heading("8. Como rodar e como publicar", level=1)
para(doc, "Em desenvolvimento (Node 22), na raiz do repositório:", space_after=2)
code(
    doc,
    """
npm install
npm run seed      # contas aluno@edumind.local e admin@edumind.local
npm run dev       # API em 3001, web em 5173, portal mock em 4010
""",
)
para(
    doc,
    "O service worker só existe no build de produção. Para testar o PWA localmente: npm run build e depois a API "
    "servindo o front (WEB_DIST=$PWD/apps/web/dist npm run start -w @edumind/api), em http://localhost:3001.",
)
para(
    doc,
    "Em produção, o caminho documentado em docs/deploy.md é uma VPS com Docker Compose: um domínio apontando para o "
    "servidor, as portas 80 e 443 abertas e o arquivo .env preenchido. O Caddy obtém o certificado HTTPS sozinho. A "
    "alternativa é um PaaS que construa o Dockerfile, com volume persistente em /data e uma instância só. O guia traz "
    "o passo a passo do Railway, que dá um endereço .up.railway.app já com HTTPS: volume em /data, healthcheck em "
    "/api/health, PUBLIC_URL com o endereço gerado e RAILWAY_RUN_UID=0 para a API conseguir gravar no volume.",
)
code(
    doc,
    """
cp .env.example .env    # DOMAIN, LEX_SESSION_KEY, ADMIN_EMAIL, ADMIN_PASSWORD,
                        # GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET e OPENROUTER_API_KEY (opcionais)
docker compose up -d --build
""",
)
para(
    doc,
    "Para o login com Google, o endereço de retorno cadastrado no Google Cloud é https://<domínio>/api/auth/google/callback. "
    "Endereço público da versão final: [endereço público].",
)

# ------------------------------------------------------------------ 9. limitações
doc.add_heading("9. Limitações e próximos passos", level=1)
table(
    doc,
    ["Limitação", "Próximo passo"],
    [
        ["O app ainda não está publicado e o login com Google não foi testado com o Google real.", "Criar as credenciais no Google Cloud, publicar com HTTPS e repetir na apresentação o roteiro do e2e:google com uma conta real."],
        ["O tutor só foi exercitado em modo demonstração; não há teto de gasto por aluno no app nem aviso fixo de integridade acadêmica na tela.", "Testar com a chave da OpenRouter, definir um limite diário por aluno e pôr o aviso na tela do Tutor."],
        ["A sessão do LEX vence (o guia registra mais de 45 minutos de uso medidos; o limite real é do LEX) e reconectar é manual.", "Avisar antes de vencer e simplificar o envio do arquivo de sessão."],
        ["O LEX não publica horário nem sala.", "Manter o cadastro manual de aulas; avaliar outra fonte oficial de horários."],
        ["Uma instância só: SQLite em arquivo e limite de tentativas em memória.", "Suficiente para a turma; para escalar, trocar por um banco em servidor e um limite compartilhado."],
        ["Cadastro aberto a quem tiver o endereço.", "Limitar por convite ou domínio de e-mail da faculdade antes de divulgar."],
        ["Sem notificações push e calendário só por download.", "Fora do escopo da proposta; seria o passo seguinte para os lembretes."],
    ],
    widths=[8.3, 8.3],
)

# ------------------------------------------------------------------ 10. aprendizados
doc.add_heading("10. Aprendizados da equipe", level=1)
para(
    doc,
    "Integrar com um sistema real é negociar limites técnicos e de termos de uso. O LEX tem MFA, e a equipe decidiu "
    "respeitá-lo: login assistido no navegador do aluno, leitura só por GET, identificação própria no User-Agent e "
    "espera entre requisições. O custo dessa escolha é a reconexão manual quando a sessão vence.",
)
para(
    doc,
    "IA dentro de um produto precisa de contexto, de freios e de plano B. O tutor ficou útil quando passou a receber "
    "os prazos e tópicos do aluno, e esse contexto teve de ser tratado como dado para não virar instrução. O limite por "
    "minuto e o modo demonstração protegem o custo e a apresentação.",
)
para(
    doc,
    "Contratos e testes deixam quatro frentes andarem em paralelo. Os schemas em packages/contracts e a CI em cada pull "
    "request permitiram mudar a API, o front e o scraper sem quebrar uns aos outros. O app instalável também mostrou que "
    "uso sem conexão é uma questão de privacidade: decidir o que fica no aparelho e apagar tudo ao sair.",
)

# ------------------------------------------------------------------ 11. referências
doc.add_heading("11. Referências", level=1)
refs = [
    "Repositório do projeto: github.com/lorenzo265/trabalho_des_web (README.md, docs/deploy.md e docs/superpowers/specs/2026-10-23-poc-estrutura-stack.md).",
    "EduMind. Proposta do Trabalho Final, 26/10/2026 (docs/proposta/PropostaTrabalhoFinal_EduMind.pdf).",
    "EduMind. ProjetoG2_261023: entrega da aula de 23/10/2026 (docs/entrega/ProjetoG2_261023.docx).",
    "Pull requests #6 (app instalável) e #7 (login com Google) em github.com/lorenzo265/trabalho_des_web/pulls.",
    "IETF. RFC 6749: The OAuth 2.0 Authorization Framework, 2012.",
    "IETF. RFC 7636: Proof Key for Code Exchange by OAuth Public Clients, 2015.",
    "OpenID Foundation. OpenID Connect Core 1.0.",
    "W3C. Web Application Manifest e Service Workers.",
    "Brasil. Lei nº 13.709, de 14 de agosto de 2018 (Lei Geral de Proteção de Dados Pessoais).",
]
for r in refs:
    numbered(doc, r)

# O parágrafo exigido após o último bloco não pode abrir uma página em branco.
tail = doc.add_paragraph()
tail.paragraph_format.space_before = Pt(0)
tail.paragraph_format.space_after = Pt(0)
tail.paragraph_format.line_spacing_rule = WD_LINE_SPACING.EXACTLY
tail.paragraph_format.line_spacing = Pt(1)

doc.save(OUT)
print(f"Gerado: {OUT}")
