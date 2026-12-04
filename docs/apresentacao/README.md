# Apresentação final do EduMind

- **[Apresentacao_EduMind.pdf](Apresentacao_EduMind.pdf)**: os 21 slides, prontos para projetar ou enviar.
- **[ROTEIRO.md](ROTEIRO.md)**: o roteiro do apresentador, com as notas de cada slide (quem apresenta e o que falar).
- `slides/*.html`, `deck.css`, `deck.json` e `img/`: as fontes dos slides, iguais às da versão online (editor de slides do Claude).

## Ordem

Abertura (capa, problema, solução, equipe) → requisitos do Projeto G2, arquitetura, modelo de dados e fluxograma de acesso →
demonstração (tela inicial, sincronização, notas, calendário, Tutor IA, celular, admin) → LEX, qualidade e situação → aprendizados.

## Gerar de novo

Depois de mudar um slide em `slides/`, da raiz do repositório:

```bash
node docs/apresentacao/build_pdf.mjs
```

Gera o PDF e o roteiro. Usa o Chromium do Playwright (`CHROMIUM_PATH` muda o navegador) e baixa as fontes Inter e Space Grotesk do
Google Fonts; sem internet, usa Arial. Os ícones dos slides são desenhados com os equivalentes do `lucide-react`, o mesmo pacote do app.
