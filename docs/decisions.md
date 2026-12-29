# Decisões técnicas

## 2026-12-29: Node 24, com suporte ao 22
O `.nvmrc` aponta para o Node 24 (LTS). O campo `engines` também aceita o 22.12 ou superior da linha 22, mínimo exigido pelo Vite e pelo Vitest.

## 2026-12-29: atualização do app sem recarregar a página
O service worker usa `registerType: 'prompt'`. O modo `autoUpdate` recarrega as janelas abertas quando há versão nova, o que interromperia a leitura. Enquanto não houver um aviso na interface, a versão nova entra em uso depois que todas as janelas do app forem fechadas.

## 2026-12-29: service worker só com arquivos do app
O precache inclui apenas o resultado do build, e não há `runtimeCaching`. Assim, respostas do Google nunca são guardadas pelo service worker.

## 2026-12-29: `src/core` verificado sem DOM
O `tsconfig.core.json` compila `src/core` sem os tipos do DOM e do Node. Usar `document`, `fetch` ou `indexedDB` ali quebra o `npm run typecheck`.

## 2026-12-29: sem Playwright e sem instalação
O dono não quer instalar ferramentas para usar ou acompanhar o projeto. O Playwright e os testes de fluxo saíram do repositório. O app é usado pelo link publicado na Vercel, que também gera o build. As regras continuam cobertas por testes unitários.

## 2026-12-29: HQs do aparelho ficam guardadas no app
O arquivo escolhido é copiado para o IndexedDB, para abrir pela biblioteca sem escolher de novo e sem internet. O custo é ocupar espaço em dobro enquanto o original existir. A HQ é identificada por nome e tamanho.

## 2026-12-29: seletor de arquivos sem filtro
O Android não conhece o tipo `.cbz` e poderia deixar os arquivos bloqueados no seletor. O app aceita qualquer arquivo e confere os primeiros bytes.

## 2026-12-29: gibi de exemplo
`public/como-ler.cbz` é uma HQ original de 5 páginas que ensina os gestos. Serve também para testar o app sem ter um CBZ à mão.

## 2026-12-29: ordenação natural das páginas
As páginas são ordenadas pasta por pasta, comparando números pelo valor (`2.jpg` antes de `10.jpg`) e sem diferenciar maiúsculas de minúsculas.

## 2026-12-29: alertas do `npm audit` aceitos
Há 4 alertas moderados em `glob` e `minimatch`, trazidos por `vite-plugin-pwa` via `workbox-build`. Esses pacotes rodam só no build e não vão para o app. A correção sugerida pelo npm é voltar o `vite-plugin-pwa` para a 1.1.0, e por isso não foi aplicada. Reavaliar quando o Workbox for atualizado.

## 2026-12-29: nome HQteca
O app se chamava Gibiteca. O banco local continua com o nome interno `gibiteca`, porque renomeá-lo esconderia as HQs já guardadas. O endereço antigo segue no ar com um aviso, já que os dados do navegador ficam presos ao endereço.

## 2026-12-29: permissões do Google Drive
O app pede `drive.readonly` e `drive.appdata`. A opção mais restrita, `drive.file`, não dá acesso aos arquivos dentro de uma pasta escolhida. A única escrita é o `progress.json` na appDataFolder, que é oculta e exclusiva do app.

## 2026-12-29: login do Google
Sem servidor não há renovação automática: o acesso dura cerca de 1 hora e volta com um toque em "Reconectar". O token fica na sessão da aba. HQs baixadas nunca dependem dele. Ainda não verificado com uma conta real: se o modo Personal do Google aceita `drive.readonly`, e o comportamento no Android.

## 2026-12-29: leitura e download por partes
A capa usa só o índice do zip e o começo do arquivo. O download vem em blocos de 4 MB e continua de onde parou após uma queda ou login expirado. Se o servidor ignorar o pedido de partes, o arquivo é baixado inteiro.

## 2026-12-29: conflito de progresso
Vale a leitura mais recente, mesmo em uma página anterior. Abrir uma HQ não conta como leitura, só virar a página. "Não lida" fica registrada, para outro aparelho não trazer o progresso de volta. A regra depende do relógio dos aparelhos: um relógio muito errado pode fazer a página errada vencer.

## 2026-12-29: login por redirecionamento, sem pop-up
A janela da biblioteca do Google não abriu no navegador do dono, mesmo com pop-ups permitidos. O login passou a usar a própria aba: o app vai ao Google e volta com o token no fragmento do endereço, que é conferido com `state` e apagado na hora. O Google desaconselha chamar esse endpoint diretamente e recomenda o fluxo com código, que exige um servidor para guardar o segredo. Para um app de um usuário só e sem backend, a troca foi aceita. Se um dia houver uma função na Vercel, o fluxo com código também acaba com a reconexão a cada hora.
