# Gibiteca

Leitor pessoal de HQs em CBZ. É um PWA para um único usuário, com as HQs guardadas no Google Drive do dono. Também é um projeto de portfólio de QA.

**Estado atual:** base do projeto. O app instala e abre offline, mas ainda não lê HQs.

## Como rodar

Requer Node 24 (veja `.nvmrc`); o Node 22.12 ou superior da linha 22 também funciona.

```bash
npm install
npx playwright install chromium
npm run dev
```

O service worker só existe no build de produção. Para testar instalação e uso offline:

```bash
npm run build
npm run preview
```

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run typecheck` | Verifica os tipos do app, de `src/core` (sem DOM) e dos testes |
| `npm test` | Testes unitários (Vitest) |
| `npm run build` | Gera o build de produção em `dist/` |
| `npm run test:e2e` | Gera o build e roda os testes de fluxo (Playwright) |

Para usar um Chromium já instalado nos testes de fluxo, defina `PLAYWRIGHT_CHROMIUM_PATH` com o caminho do executável.

## Documentação

- [Test cases](docs/test-cases/)
- [Decisões técnicas](docs/decisions.md)
