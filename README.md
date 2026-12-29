# Gibiteca

Leitor pessoal de HQs em CBZ. É um PWA para um único usuário, com as HQs guardadas no Google Drive do dono. Também é um projeto de portfólio de QA.

**Estado atual:** base do projeto. O app instala e abre offline, mas ainda não lê HQs.

## Requisitos

- Node 24 (veja `.nvmrc`). O Node 22.18 ou superior da linha 22 também funciona.
- Chromium do Playwright, só para os testes de fluxo (`npx playwright install chromium`).

## Como rodar

```bash
npm install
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
| `npm run dev` | Servidor de desenvolvimento |
| `npm run typecheck` | Verifica os tipos do app, de `src/core` (sem DOM) e dos testes |
| `npm run build` | Gera o build de produção em `dist/` |
| `npm run preview` | Serve o build de produção |
| `npm run fixtures` | Gera os CBZ de teste em `tests/fixtures/` |
| `npm test` | Gera os CBZ e roda os testes unitários (Vitest) |
| `npm run test:watch` | Testes unitários em modo contínuo |
| `npm run test:e2e` | Gera os CBZ e o build, e roda os testes de fluxo (Playwright) |

Para usar um Chromium já instalado nos testes de fluxo, defina `PLAYWRIGHT_CHROMIUM_PATH` com o caminho do executável.

## CBZ de teste

A pasta `tests/fixtures/` não é versionada. Os scripts de teste a geram antes de rodar; se chamar `npx vitest` ou `npx playwright test` direto, rode `npm run fixtures` antes.

| Arquivo | Conteúdo |
| --- | --- |
| `valid.cbz` | 12 páginas, com nomes sem zero à esquerda |
| `nested.cbz` | 3 páginas em subpasta, mais `__MACOSX`, `ComicInfo.xml` e um `.txt` |
| `empty.cbz` | Zip válido sem imagens |
| `corrupted.cbz` | Zip truncado |
| `fake.cbz` | Assinatura de RAR com extensão `.cbz` |
| `broken-page.cbz` | 5 páginas, e a página 3 é uma imagem inválida |

## Documentação

- [Test cases](docs/test-cases/)
- [Decisões técnicas](docs/decisions.md)
