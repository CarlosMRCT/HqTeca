# HQteca

Leitor pessoal de HQs em CBZ. PWA para um único usuário (o dono), usado no Android (Chrome) e no PC. As HQs ficam em uma pasta do Google Drive do dono. Também é projeto de portfólio de QA: testes e documentação de testes contam tanto quanto o código.

## Stack
- TypeScript em modo strict e Vite, sem framework de interface. Node em versão LTS.
- vite-plugin-pwa (instalação e service worker), @zip.js/zip.js (ler CBZ, inclusive por partes), idb (IndexedDB).
- Vitest para as regras. Não use Playwright no projeto: decisão do dono.
- O dono não instala nem roda nada no computador dele: o app é usado pelo link publicado.
- Sem backend. Login do Google por redirecionamento na mesma aba (sem pop-up) e Drive API v3 por fetch, sem SDK.
- Hospedagem estática na Vercel, plano Hobby.
- Use a versão estável atual de cada pacote e confira a compatibilidade entre eles antes de instalar. Não adicione outras dependências sem justificar.

## Escopo do MVP
- Abrir CBZ do aparelho e do Google Drive.
- Biblioteca com capas.
- Leitor de uma página por vez, com zoom, toque e teclado.
- Progresso sincronizado entre aparelhos.
- HQ baixada disponível offline.
- Fora do MVP (não implementar sem pedido): CBR, PDF, coleções, ordem de leitura, listas, estatísticas, página dupla, leitura da direita para a esquerda.

## Arquitetura
- src/core/: regras puras, sem DOM, rede ou IndexedDB (ordenação de páginas, validação do CBZ, navegação, mesclagem de progresso). Tudo aqui tem teste unitário.
- src/data/: IndexedDB, leitura do zip, autenticação e cliente do Drive, atrás de interfaces que os testes possam substituir.
- src/ui/: telas e componentes.
- docs/test-cases/: test cases documentados. docs/decisions.md: decisões técnicas, com data e motivo.

## Visual
- Biblioteca: banca de jornal. Letreiro amarelo sobre estante azul, com as capas presas por um arame que também mostra o quanto foi lido. As cores ficam em `:root`, em `src/ui/styles.css`.
- Leitor: preto, sem nada competindo com a página.
- Fontes: Bowlby One só no nome do app, Sofia Sans Semi Condensed no resto.

## Regras
- Uma HQ já baixada sempre abre sem internet e sem login. Falha do Google nunca bloqueia a leitura.
- O app nunca altera nem apaga arquivos do Drive do dono. A única escrita permitida é o progresso, na appDataFolder.
- Token do Google nunca vai para log, IndexedDB ou repositório. Ele chega pelo endereço na volta do login e é apagado dali na hora. O client secret não é usado e não pode ser commitado.
- O service worker guarda só os arquivos do app, nunca respostas do Google.
- HQs têm centenas de MB: não carregue todas as páginas na memória. Mantenha a atual e as vizinhas, e libere as object URLs das demais.
- Nenhuma HQ de terceiros no repositório. Os testes usam CBZ gerados por script.

## Convenções
- Interface em português brasileiro. Código, nomes de arquivos e commits em inglês. Documentação em português.
- Responda em português brasileiro, sem travessão.
- Alvos de toque com pelo menos 44 px, foco visível no teclado e botões com nome acessível.
- Antes de cada commit: npm run typecheck, npm test e npm run build. Mudanças de fluxo são conferidas no navegador por quem as fez.
- Não crie workflows do GitHub Actions sem pedido.
- Commits pequenos e descritivos. Ao final, diga em poucas linhas o que devo testar.
