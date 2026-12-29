import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { titleFromFileName } from '../core/cbz';
import type { Progress } from '../core/progress';
import { mergeProgress, type ProgressMap } from '../core/sync';
import { openCbz } from './cbz-reader';
import { createCover } from './cover';
import { driveSource, type DriveComic, type DriveFolder } from './drive';

const DRIVE_PREFIX = 'drive:';

export interface ComicRecord {
  id: string;
  title: string;
  size: number;
  /** Zero while the comic was never read. */
  pageCount: number;
  cover: Blob | null;
  addedAt: number;
  /** Only for comics of the Drive. */
  drive?: { fileId: string; version: string };
  /** Version of the downloaded copy, to notice when the Drive has another one. */
  savedVersion?: string;
}

export interface LibraryItem extends ComicRecord {
  progress?: Progress | undefined;
  /** The file is on this device. */
  saved: boolean;
}

interface LibraryDB extends DBSchema {
  comics: { key: string; value: ComicRecord };
  /** Kept apart so that listing the library never touches the large files. */
  files: { key: string; value: Blob };
  progress: { key: string; value: Progress };
  settings: { key: string; value: DriveFolder };
}

let connection: Promise<IDBPDatabase<LibraryDB>> | undefined;

function database(): Promise<IDBPDatabase<LibraryDB>> {
  // The first name of the app. Renaming the database would hide the comics already saved.
  connection ??= openDB<LibraryDB>('gibiteca', 2, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('comics');
        db.createObjectStore('files');
        db.createObjectStore('progress');
      }
      db.createObjectStore('settings');
    },
    blocking(_current, _blocked, event) {
      // Another tab has a newer version of the app and needs this one to let go.
      (event.target as IDBDatabase).close();
      connection = undefined;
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

function visible(progress: Progress | undefined): Progress | undefined {
  return progress?.cleared ? undefined : progress;
}

export async function listLibrary(): Promise<LibraryItem[]> {
  const db = await database();
  const [comics, savedIds] = await Promise.all([db.getAll('comics'), db.getAllKeys('files')]);
  const saved = new Set(savedIds);
  const items = await Promise.all(
    comics.map(async (comic) => ({
      ...comic,
      saved: saved.has(comic.id),
      progress: visible(await db.get('progress', comic.id)),
    })),
  );
  return items.sort((a, b) => titleOrder.compare(a.title, b.title));
}

/** Validates the file before saving. Returns false when the comic was already in the library. */
export async function addComic(file: File): Promise<boolean> {
  const db = await database();
  const id = `local:${file.name}:${file.size}`;
  if (await db.getKey('comics', id)) return false;

  const { pageCount, cover } = await inspect(file);
  const record: ComicRecord = {
    id,
    title: titleFromFileName(file.name),
    size: file.size,
    pageCount,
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

async function inspect(...args: Parameters<typeof openCbz>): Promise<{ pageCount: number; cover: Blob | null }> {
  const comic = await openCbz(...args);
  let cover: Blob | null = null;
  try {
    cover = await createCover(await comic.readPage(0));
  } catch {
    // A broken first page only costs the cover.
  } finally {
    await comic.close();
  }
  return { pageCount: comic.pageCount, cover };
}

export async function getComic(
  id: string,
): Promise<{ record: ComicRecord; file: Blob | undefined; progress: Progress | undefined } | undefined> {
  const db = await database();
  const [record, file, progress] = await Promise.all([
    db.get('comics', id),
    db.get('files', id),
    db.get('progress', id),
  ]);
  return record && (file || record.drive) ? { record, file, progress: visible(progress) } : undefined;
}

export async function saveProgress(id: string, progress: Progress): Promise<void> {
  await (await database()).put('progress', progress, id);
}

export async function clearProgress(id: string): Promise<void> {
  await saveProgress(id, { page: 0, total: 0, finished: false, readAt: Date.now(), cleared: true });
}

/** Removes a comic added from this device. The original file is untouched. */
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

// Comics of the Drive

export async function getFolder(): Promise<DriveFolder | undefined> {
  return (await database()).get('settings', 'folder');
}

export async function setFolder(folder: DriveFolder | undefined): Promise<void> {
  const db = await database();
  if (folder) await db.put('settings', folder, 'folder');
  else await db.delete('settings', 'folder');
}

/** Makes the library match the folder. A downloaded comic stays even after leaving the Drive. */
export async function replaceDriveComics(files: readonly DriveComic[]): Promise<void> {
  const db = await database();
  const tx = db.transaction(['comics', 'files'], 'readwrite');
  const comics = tx.objectStore('comics');
  const saved = new Set(await tx.objectStore('files').getAllKeys());
  const listed = new Set(files.map((file) => DRIVE_PREFIX + file.fileId));
  for (const id of await comics.getAllKeys()) {
    if (id.startsWith(DRIVE_PREFIX) && !listed.has(id) && !saved.has(id)) await comics.delete(id);
  }
  for (const file of files) {
    const id = DRIVE_PREFIX + file.fileId;
    const known = await comics.get(id);
    const sameContent = known?.drive?.version === file.version;
    await comics.put(
      {
        ...known,
        id,
        title: titleFromFileName(file.name),
        size: file.size,
        pageCount: known?.pageCount ?? 0,
        cover: sameContent ? known.cover : null,
        addedAt: known?.addedAt ?? Date.now(),
        drive: { fileId: file.fileId, version: file.version },
      },
      id,
    );
  }
  await tx.done;
}

async function updateRecord(id: string, change: Partial<ComicRecord>): Promise<void> {
  const db = await database();
  const tx = db.transaction('comics', 'readwrite');
  const record = await tx.store.get(id);
  if (record) await tx.store.put({ ...record, ...change }, id);
  await tx.done;
}

/** Makes the cover reading only the index and the first page from the Drive. */
export async function fetchDriveCover(record: ComicRecord): Promise<void> {
  const details = await inspect(driveSource(record.drive!.fileId, record.size));
  await updateRecord(record.id, details);
}

/** Checks the downloaded file and only then keeps it. */
export async function saveDownload(record: ComicRecord, file: Blob): Promise<void> {
  const details = await inspect(file);
  const db = await database();
  await db.put('files', file, record.id);
  await updateRecord(record.id, { ...details, savedVersion: record.drive!.version });
}

/** Frees the space of a Drive comic, keeping its cover and progress. */
export async function removeDownload(id: string): Promise<void> {
  await (await database()).delete('files', id);
}

export async function readDriveProgress(): Promise<ProgressMap> {
  const db = await database();
  const tx = db.transaction('progress');
  const range = IDBKeyRange.bound(DRIVE_PREFIX, `${DRIVE_PREFIX}\uffff`);
  const [ids, values] = await Promise.all([tx.store.getAllKeys(range), tx.store.getAll(range)]);
  return Object.fromEntries(ids.map((id, i) => [id.slice(DRIVE_PREFIX.length), values[i]!]));
}

/** Compares again while saving, because a page may have been turned during the sync. */
export async function mergeDriveProgress(incoming: ProgressMap): Promise<void> {
  const db = await database();
  const tx = db.transaction('progress', 'readwrite');
  for (const [fileId, progress] of Object.entries(incoming)) {
    const id = DRIVE_PREFIX + fileId;
    const known = await tx.store.get(id);
    const [winner] = Object.values(mergeProgress(known ? { x: known } : {}, { x: progress }));
    if (winner !== known) await tx.store.put(winner!, id);
  }
  await tx.done;
}
