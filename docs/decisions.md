# Decisões técnicas

## 2026-12-29: Node 24, com suporte ao 22
O `.nvmrc` aponta para o Node 24 (LTS). O campo `engines` também aceita o 22.18 ou superior da linha 22, primeira versão dessa linha que executa TypeScript sem flag, necessária para `npm run fixtures`.

## 2026-12-29: atualização do app sem recarregar a página
O service worker usa `registerType: 'prompt'`. O modo `autoUpdate` recarrega as janelas abertas quando há versão nova, o que interromperia a leitura. Enquanto não houver um aviso na interface, a versão nova entra em uso depois que todas as janelas do app forem fechadas.

## 2026-12-29: service worker só com arquivos do app
O precache inclui apenas o resultado do build, e não há `runtimeCaching`. Assim, respostas do Google nunca são guardadas pelo service worker.

## 2026-12-29: `src/core` verificado sem DOM
O `tsconfig.core.json` compila `src/core` sem os tipos do DOM e do Node. Usar `document`, `fetch` ou `indexedDB` ali quebra o `npm run typecheck`.

## 2026-12-29: testes de fluxo no build de produção
O Playwright roda sobre `vite preview`, porque o service worker só existe no build. Os projetos `desktop` e `android` usam Chromium; `android` é emulação de tela e toque, e não substitui o teste em um aparelho real.

## 2026-12-29: ordenação natural das páginas
As páginas são ordenadas pasta por pasta, comparando números pelo valor (`2.jpg` antes de `10.jpg`) e sem diferenciar maiúsculas de minúsculas.

## 2026-12-29: alertas do `npm audit` aceitos
Há 4 alertas moderados em `glob` e `minimatch`, trazidos por `vite-plugin-pwa` via `workbox-build`. Esses pacotes rodam só no build e não vão para o app. A correção sugerida pelo npm é voltar o `vite-plugin-pwa` para a 1.1.0, e por isso não foi aplicada. Reavaliar quando o Workbox for atualizado.

## 2026-12-29: service worker bloqueado nos testes de fluxo
O Playwright usa `serviceWorkers: 'block'` por padrão, para o service worker não interferir nas respostas simuladas. Os testes de uso offline e de cache o liberam com `test.use({ serviceWorkers: 'allow' })`.

## 2026-12-29: CBZ de teste gerados por script
`scripts/generate-fixtures.ts` desenha as páginas em PNG só com módulos do Node e monta os arquivos com `@zip.js/zip.js`, sem dependência extra de imagem. As páginas são gravadas no zip fora da ordem de leitura (`page1`, `page10`, `page2`), para que a falta de ordenação apareça nos testes.
