import { sortPages } from './page-order';

const IMAGE_EXTENSION = /\.(jpe?g|png|webp|gif|avif)$/i;

/** Returns the page paths of a CBZ in reading order, ignoring everything that is not a page. */
export function selectPages(entryPaths: readonly string[]): string[] {
  return sortPages(
    entryPaths.filter((path) => {
      const parts = path.split('/');
      const isHidden = parts.some((part) => part.startsWith('.') || part === '__MACOSX');
      return !isHidden && IMAGE_EXTENSION.test(path);
    }),
  );
}

export type CbzErrorKind = 'rar' | 'not-zip' | 'corrupted' | 'no-pages' | 'encrypted';

const MESSAGES: Record<CbzErrorKind, string> = {
  rar: 'É um arquivo RAR (CBR). A HQteca só abre CBZ: converta o arquivo e adicione de novo.',
  'not-zip': 'Não é um CBZ. Escolha um arquivo .cbz ou .zip com as páginas em imagem.',
  corrupted: 'O arquivo está incompleto ou danificado. Baixe ou copie de novo e tente outra vez.',
  'no-pages': 'O arquivo abriu, mas não tem nenhuma imagem dentro.',
  encrypted: 'O arquivo tem senha. Remova a senha e adicione de novo.',
};

export class CbzError extends Error {
  readonly kind: CbzErrorKind;

  constructor(kind: CbzErrorKind) {
    super(MESSAGES[kind]);
    this.name = 'CbzError';
    this.kind = kind;
  }
}

/** Comics that exist in the Drive folder but cannot be opened. */
export function isUnsupportedComic(fileName: string): boolean {
  return /\.(cbr|rar)$/i.test(fileName);
}

export function isCbz(fileName: string): boolean {
  return /\.cbz$/i.test(fileName);
}

/** Looks at the first bytes, because the extension of a comic file is often wrong. */
export function detectFormat(head: Uint8Array): 'zip' | 'rar' | 'unknown' {
  const startsWith = (...bytes: number[]) => bytes.every((byte, i) => head[i] === byte);
  if (startsWith(0x50, 0x4b)) return 'zip';
  if (startsWith(0x52, 0x61, 0x72, 0x21)) return 'rar';
  return 'unknown';
}

/** "Turma_do_Bairro_012.cbz" becomes "Turma do Bairro 012". */
export function titleFromFileName(fileName: string): string {
  const title = fileName
    .replace(/\.(cbz|zip)$/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return title || fileName;
}
