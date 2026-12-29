import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { titleFromFileName } from '../core/cbz';
import type { Progress } from '../core/progress';
import { openCbz } from './cbz-reader';
import { createCover } from './cover';

export interface ComicRecord {
  id: string;
  title: string;
  size: number;
  pageCount: number;
  cover: Blob | null;
  addedAt: number;
}

export interface LibraryItem extends ComicRecord {
  progress?: Progress | undefined;
}

interface GibitecaDB extends DBSchema {
  comics: { key: string; value: ComicRecord };
  /** Kept apart so that listing the library never touches the large files. */
  files: { key: string; value: Blob };
  progress: { key: string; value: Progress };
}

let connection: Promise<IDBPDatabase<GibitecaDB>> | undefined;

function database(): Promise<IDBPDatabase<GibitecaDB>> {
  connection ??= openDB<GibitecaDB>('gibiteca', 1, {
    upgrade(db) {
      db.createObjectStore('comics');
      db.createObjectStore('files');
      db.createObjectStore('progress');
    },
    terminated() {
      connection = undefined;
    },
  }).catch((error: unknown) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

const titleOrder = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

export async function listLibrary(): Promise<LibraryItem[]> {
  const db = await database();
  const comics = await db.getAll('comics');
  const items = await Promise.all(
    comics.map(async (comic) => ({ ...comic, progress: await db.get('progress', comic.id) })),
  );
  return items.sort((a, b) => titleOrder.compare(a.title, b.title));
}

/** Validates the file before saving. Returns false when the comic was already in the library. */
export async function addComic(file: File): Promise<boolean> {
  const db = await database();
  const id = `local:${file.name}:${file.size}`;
  if (await db.getKey('comics', id)) return false;

  const comic = await openCbz(file);
  let cover: Blob | null = null;
  try {
    cover = await createCover(await comic.readPage(0));
  } catch {
    // A broken first page only costs the cover.
  } finally {
    await comic.close();
  }

  const record: ComicRecord = {
    id,
    title: titleFromFileName(file.name),
    size: file.size,
    pageCount: comic.pageCount,
    cover,
    addedAt: Date.now(),
  };
  const tx = db.transaction(['comics', 'files'], 'readwrite');
  await Promise.all([
    tx.objectStore('comics').put(record, id),
    tx.objectStore('files').put(file, id),
    tx.done,
  ]);
  return true;
}

export async function getComic(
  id: string,
): Promise<{ record: ComicRecord; file: Blob; progress: Progress | undefined } | undefined> {
  const db = await database();
  const [record, file, progress] = await Promise.all([
    db.get('comics', id),
    db.get('files', id),
    db.get('progress', id),
  ]);
  return record && file ? { record, file, progress } : undefined;
}

export async function saveProgress(id: string, progress: Progress): Promise<void> {
  await (await database()).put('progress', progress, id);
}

export async function clearProgress(id: string): Promise<void> {
  await (await database()).delete('progress', id);
}

/** Removes the copy kept by the app. The original file is untouched. */
export async function removeComic(id: string): Promise<void> {
  const db = await database();
  const tx = db.transaction(['comics', 'files', 'progress'], 'readwrite');
  await Promise.all([
    tx.objectStore('comics').delete(id),
    tx.objectStore('files').delete(id),
    tx.objectStore('progress').delete(id),
    tx.done,
  ]);
}
