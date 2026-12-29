const READER_PREFIX = '#ler/';

export function readerHash(id: string): string {
  return READER_PREFIX + encodeURIComponent(id);
}

/** Returns the comic id of a reader address, or undefined for the library. */
export function comicIdFrom(hash: string): string | undefined {
  if (!hash.startsWith(READER_PREFIX)) return undefined;
  try {
    return decodeURIComponent(hash.slice(READER_PREFIX.length));
  } catch {
    return undefined;
  }
}
