# Gibiteca

Leitor pessoal de HQs em CBZ, para celular e PC. Funciona no navegador, pelo link, sem instalar nada.

**Estado atual:** abre CBZ do aparelho, com biblioteca, capas, zoom, ponto de leitura e uso sem internet. A conexão com o Google Drive é a próxima etapa.

## O que faz

- Guarda as HQs escolhidas no próprio aparelho. Nenhum arquivo é enviado a um servidor.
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

Decisões técnicas em [docs/decisions.md](docs/decisions.md).
