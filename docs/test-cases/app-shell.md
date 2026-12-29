# Test cases: estrutura do app

Automação: `tests/e2e/app-shell.spec.ts`, nos projetos `desktop` e `android`.

| ID | Objetivo | Pré-condição | Passos | Resultado esperado | Execução |
| --- | --- | --- | --- | --- | --- |
| TC-SHELL-01 | Exibir a biblioteca vazia | Nenhuma HQ no app | 1. Abrir o app | Título "Gibiteca" e mensagem "Sua biblioteca está vazia" e botão "Abrir arquivo" (ainda sem ação) | Automatizada |
| TC-SHELL-02 | Atender aos critérios de instalação | Build de produção | 1. Abrir o app 2. Consultar o manifest e os erros de instalação do Chromium | Nenhum erro, exceto o de janela anônima, próprio do ambiente de teste | Automatizada |
| TC-SHELL-03 | Abrir sem internet | App já aberto uma vez com internet | 1. Desligar a rede 2. Recarregar | A biblioteca é exibida | Automatizada |
| TC-SHELL-04 | Guardar no cache só arquivos do app | Service worker ativo | 1. Listar as URLs do cache | O cache não está vazio e todas as URLs são da origem do app | Automatizada |
| TC-SHELL-05 | Instalar no Android | App publicado em HTTPS, Chrome no Android | 1. Abrir o app 2. Menu do Chrome, instalar 3. Abrir pelo ícone em modo avião | O app abre em janela própria, com o ícone correto, sem internet | Manual |
