# Régia, a capivara do EduMind

Mascote e tutora do app, desenhada do zero para o redesign. Esta pasta reune o planejamento, o protótipo interativo e as folhas de revisão. Não altera nada em `apps/` nem em `packages/`.

## Por onde começar

1. `REVISAO_FINAL.md`: o que foi testado depois da construção, o que não passou e as pendências em ordem de peso.
2. `prototipo/regia.html`: o protótipo em um arquivo só. Abre direto no navegador (duplo clique). Cada botão do painel dispara um evento do app e a Régia reage; há botões para o mundo plano e o mundo pintado.
3. `folhas/`: expressões, poses, silhueta, avatar, mundo pintado, folhas de contato de alguns clipes e o vídeo dela estudando no mundo pintado.

## Estrutura

| Pasta ou arquivo | Conteúdo |
|---|---|
| `MARCA.md` | Seção da marca da personagem (nome, paleta, regras de uso, o que evitar) |
| `README.md` | README do pacote técnico (como rodar build, testes e medições) |
| `relatorio_opus.md` | Relatório de quem construiu o protótipo, com os critérios A01 a A20 |
| `planejamento/` | Pesquisa condensada, pedido ao Fable, plano do Fable (`03_plano_fable.md` e `plano.json`), pedido ao Opus e as críticas |
| `src/`, `index.html`, `data/` | Código do protótipo: máquina de estados, rig em SVG, mundo pintado, balões e painel |
| `tools/` | Build, testes do motor, medições de aceite, geração das folhas |
| `prototipo/regia.html` | Resultado do build (a pasta `dist/` é ignorada pelo `.gitignore` do repositório, por isso o arquivo fica aqui) |

## Como rodar

Veja `README.md` desta pasta. Resumo, a partir de `design/regia-capivara`:

```
node tools/build.mjs          # gera src/data.js, src/fundos.js e dist/capivara.html
node tools/test_machine.mjs   # 14 testes do motor
python3 tools/measure.py      # critérios automáticos A01 e A03 a A16 (precisa de Playwright)
```

As medições e as folhas gravam em `out/`, que não é versionada.

## Estado

- Os 15 critérios automáticos passaram. A silhueta preta ainda lê como hipopótamo em teste cego (critério A02 não passou); em cor, um avaliador de contexto limpo leu capivara.
- Nada foi testado em aparelho real, em GPU ou no Safari.
- O nome Régia ainda precisa de busca de marca no INPI.
- O relatório completo de pesquisa e benchmark de tecnologias está publicado como documento do Claude (link privado do autor) e não foi copiado para cá.
