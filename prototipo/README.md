# Protótipo estático do EduMind

Etapa 0 do redesenho. Uma página só (`index.html`), sem build e sem back-end. GSAP e Three.js vêm da CDN. Os termos seguem o `CONTEXT.md`, e as decisões estão em `docs/adr/`.

Para abrir, basta o `index.html` no navegador. O menu "Protótipo · telas" troca de tela. As rotas ficam no hash: `#boas-vindas`, `#hoje`, `#menu`, `#equipe`, `#perfil` e `#foco`.

O que dá para testar:
- **Hoje:** o Quadro do dia com os blocos. Cada bloco pode ser marcado como feito ou dispensado, com desfazer. Há também o botão "Refazer meu dia" e a conversa com o Tutor: no desktop ela fica numa coluna, no celular numa folha inferior. A conversa mostra a etiqueta do agente, uma Proposta de ação maior (Google Agenda) e o Handoff ao abrir uma conversa nova.
- **Menu:** atalhos com resumos.
- **Equipe:** o modo de autonomia geral e o de cada agente, e o Registro com desfazer.
- **Boas-vindas:** o Tutor conduz a conexão com o LEX, o Diagnóstico em opções e a escolha do modo.
- **Sessão de foco:** girar a Roda define os minutos, e soltar inicia a sessão. Para destravar e sair antes, segure o centro por 3 s. No fim vêm a pergunta "o que você aprendeu?" e um quiz de 3 perguntas. A caixa "Acelerar" troca minutos por segundos na demonstração.

Todos os dados são fictícios. Nada é gravado.
