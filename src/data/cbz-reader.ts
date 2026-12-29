import { BlobReader, BlobWriter, Reader, ZipReader, configure, type FileEntry } from '@zip.js/zip.js';
import { CbzError, detectFormat, selectPages } from '../core/cbz';

// Pages are extracted one at a time, so workers would add files to the build without a gain.
configure({ useWebWorkers: false });

const MIME_TYPES: Record<string, string> = {
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
};

function mimeTypeOf(path: string): string {
  const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  return MIME_TYPES[extension] ?? 'image/jpeg';
}

export interface Comic {
  readonly pageCount: number;
  readPage(index: number): Promise<Blob>;
  close(): Promise<void>;
}

/** A file that is read in parts, such as one that is still in the Drive. */
export interface ByteSource {
  readonly size: number;
  read(offset: number, length: number): Promise<Uint8Array>;
}

class SourceReader extends Reader<ByteSource> {
  readonly #source: ByteSource;

  constructor(source: ByteSource) {
    super(source);
    this.#source = source;
    this.size = source.size;
  }

  override readUint8Array(offset: number, length: number): Promise<Uint8Array> {
    return this.#source.read(offset, length);
  }
}

/** Opens a CBZ reading only its index. Pages are extracted on demand. */
export async function openCbz(file: Blob | ByteSource): Promise<Comic> {
  const isBlob = file instanceof Blob;
  const head = isBlob ? new Uint8Array(await file.slice(0, 8).arrayBuffer()) : await file.read(0, 8);
  const format = detectFormat(head);
  if (format === 'rar') throw new CbzError('rar');
  if (format === 'unknown') throw new CbzError('not-zip');

  const zip = new ZipReader(isBlob ? new BlobReader(file) : new SourceReader(file));
  const entries = new Map<string, FileEntry>();
  try {
    for (const entry of await zip.getEntries()) {
      if (!entry.directory) entries.set(entry.filename, entry);
    }
  } catch {
    await zip.close().catch(() => undefined);
    throw new CbzError('corrupted');
  }

  const pages = selectPages([...entries.keys()]);
  if (pages.length === 0) {
    await zip.close();
    throw new CbzError('no-pages');
  }
  if (entries.get(pages[0]!)!.encrypted) {
    await zip.close();
    throw new CbzError('encrypted');
  }

  return {
    pageCount: pages.length,
    readPage(index) {
      const path = pages[index];
      if (path === undefined) return Promise.reject(new RangeError(`No page ${index}`));
      return entries.get(path)!.getData(new BlobWriter(mimeTypeOf(path)));
    },
    close: () => zip.close(),
  };
}
