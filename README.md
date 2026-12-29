# HQteca

Leitor pessoal de HQs em CBZ, para celular e PC. Funciona no navegador, pelo link, sem instalar nada.

**Endereço:** [hqteca.vercel.app](https://hqteca.vercel.app)

## O que faz

- Mostra os CBZ de uma pasta do Google Drive, com capas, e baixa cada HQ na primeira leitura.
- Também aceita arquivos do aparelho. Nenhuma HQ é enviada a um servidor.
- Continua no celular a página em que você parou no PC, e vice-versa (HQs do Drive).
- HQs baixadas abrem sem internet e sem login.
- Celular: toque nas laterais ou deslize para virar a página, toque no meio para ver os controles, pinça ou dois toques para dar zoom.
- PC: setas, espaço, Home e End navegam; `+`, `-` e `0` controlam o zoom; `F` abre a tela cheia; `Esc` volta.
- Avisa com clareza quando o arquivo é RAR, está danificado, tem senha ou não tem imagens.

## Desenvolvimento

Requer Node 24 (ou 22.12 em diante).

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Abre o app em modo de desenvolvimento |
| `npm run typecheck` | Verifica os tipos |
| `npm test` | Testes unitários (Vitest) |
| `npm run build` | Gera o build em `dist/` |

A conexão com o Drive exige `VITE_GOOGLE_CLIENT_ID` (veja `.env.example`). Na Vercel, a variável é lida no build.

Decisões técnicas em [docs/decisions.md](docs/decisions.md).
