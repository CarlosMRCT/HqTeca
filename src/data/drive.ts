import { isCbz, isUnsupportedComic } from '../core/cbz';
import type { ByteSource } from './cbz-reader';
import { AuthExpiredError, accessToken, dropToken } from './google-auth';

const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER_TYPE = 'application/vnd.google-apps.folder';
const RETRIES = 3;
const DOWNLOAD_PART = 4 * 1024 * 1024;
const READ_AHEAD = 1024 * 1024;
/** The index of a zip is at the end of the file. */
const TAIL = 128 * 1024;

export class OfflineError extends Error {
  constructor() {
    super('Sem internet. Conecte o aparelho e tente de novo.');
    this.name = 'OfflineError';
  }
}

export class DriveError extends Error {
  readonly status: number;

  constructor(status: number, message = 'O Google Drive não respondeu como esperado. Tente de novo em alguns minutos.') {
    super(status === 404 ? 'O arquivo ou a pasta não está mais no Google Drive.' : message);
    this.name = 'DriveError';
    this.status = status;
  }
}

/** The server ignored the request for a part of the file. */
class RangeIgnoredError extends Error {}

export interface DriveFolder {
  id: string;
  name: string;
}

export interface DriveComic {
  fileId: string;
  name: string;
  size: number;
  /** Changes when the content of the file changes. */
  version: string;
}

interface FileResource {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  md5Checksum?: string;
  modifiedTime?: string;
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason as Error);
    });
  });
}

/** Google also answers 403 when there are too many requests, which only needs a pause. */
async function shouldRetry(response: Response): Promise<boolean> {
  if (response.status === 429 || response.status >= 500) return true;
  return response.status === 403 && /rateLimit/i.test(await response.clone().text());
}

async function request(url: string, init: RequestInit = {}): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${accessToken()}`);
    let response: Response;
    try {
      response = await fetch(url, { ...init, headers });
    } catch (error) {
      if (init.signal?.aborted) throw error;
      if (attempt >= RETRIES || !navigator.onLine) throw new OfflineError();
      await wait(500 * 2 ** attempt, init.signal ?? undefined);
      continue;
    }
    if (response.ok) return response;
    if (response.status === 401) {
      dropToken();
      throw new AuthExpiredError();
    }
    if (attempt < RETRIES && (await shouldRetry(response))) {
      await wait(500 * 2 ** attempt, init.signal ?? undefined);
      continue;
    }
    if (response.status === 403) {
      throw new DriveError(403, 'O Google recusou o acesso. Confira se a Google Drive API está ativada no projeto.');
    }
    throw new DriveError(response.status);
  }
}

async function listFiles(query: string, extra: Record<string, string> = {}): Promise<FileResource[]> {
  const files: FileResource[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      q: query,
      pageSize: '1000',
      fields: 'nextPageToken,files(id,name,mimeType,size,md5Checksum,modifiedTime)',
      ...extra,
      ...(pageToken && { pageToken }),
    });
    const page = (await (await request(`${API}?${params}`)).json()) as {
      files?: FileResource[];
      nextPageToken?: string;
    };
    files.push(...(page.files ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return files;
}

const nameOrder = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

export async function listFolders(parentId: string): Promise<DriveFolder[]> {
  const folders = await listFiles(`'${parentId}' in parents and mimeType = '${FOLDER_TYPE}' and trashed = false`);
  return folders.map(({ id, name }) => ({ id, name })).sort((a, b) => nameOrder.compare(a.name, b.name));
}

/** Lists the CBZ files of a folder and its subfolders, and counts the RAR ones left out. */
export async function listComics(folderId: string): Promise<{ comics: DriveComic[]; unsupported: number }> {
  const comics = new Map<string, DriveComic>();
  const visited = new Set([folderId]);
  let unsupported = 0;
  let pending = [folderId];
  while (pending.length > 0) {
    const batch = pending.slice(0, 30);
    pending = pending.slice(30);
    const parents = batch.map((id) => `'${id}' in parents`).join(' or ');
    for (const file of await listFiles(`(${parents}) and trashed = false`)) {
      if (file.mimeType === FOLDER_TYPE) {
        if (!visited.has(file.id)) {
          visited.add(file.id);
          pending.push(file.id);
        }
      } else if (isUnsupportedComic(file.name)) {
        unsupported++;
      } else if (isCbz(file.name)) {
        comics.set(file.id, {
          fileId: file.id,
          name: file.name,
          size: Number(file.size ?? 0),
          version: file.md5Checksum ?? file.modifiedTime ?? '',
        });
      }
    }
  }
  return { comics: [...comics.values()], unsupported };
}

async function readPart(fileId: string, start: number, end: number, signal?: AbortSignal): Promise<Blob> {
  const response = await request(`${API}/${fileId}?alt=media`, {
    headers: { Range: `bytes=${start}-${end - 1}` },
    ...(signal && { signal }),
  });
  if (response.status !== 206) {
    await response.body?.cancel();
    throw new RangeIgnoredError();
  }
  return response.blob();
}

/** Reads parts of a comic without downloading it, keeping the last parts to avoid repeated requests. */
export function driveSource(fileId: string, size: number): ByteSource {
  const parts: { start: number; bytes: Uint8Array }[] = [];
  return {
    size,
    async read(offset, length) {
      const end = Math.min(offset + length, size);
      const known = parts.find((part) => offset >= part.start && end <= part.start + part.bytes.length);
      if (known) return known.bytes.slice(offset - known.start, end - known.start);

      const start = offset >= size - TAIL ? Math.max(size - TAIL, 0) : offset;
      const stop = offset < 1024 && length < 1024 ? Math.min(size, 1024) : Math.min(size, Math.max(end, start + READ_AHEAD));
      const bytes = new Uint8Array(await (await readPart(fileId, start, stop)).arrayBuffer());
      parts.push({ start, bytes });
      if (parts.length > 4) parts.splice(1, 1);
      return bytes.slice(offset - start, end - start);
    },
  };
}

/**
 * Downloads a comic in parts. When a part fails, calling run again goes on from there, so a lost
 * connection or an expired sign-in does not throw away what was already downloaded.
 */
export function createDownload(fileId: string, size: number) {
  let parts: Blob[] = [];
  let received = 0;

  return {
    async run(signal: AbortSignal, onProgress: (received: number) => void): Promise<Blob> {
      onProgress(received);
      while (received < size) {
        const end = Math.min(received + DOWNLOAD_PART, size);
        let part: Blob;
        try {
          part = await readPart(fileId, received, end, signal);
        } catch (error) {
          if (!(error instanceof RangeIgnoredError)) throw error;
          parts = [];
          received = 0;
          part = await (await request(`${API}/${fileId}?alt=media`, { signal })).blob();
          if (part.size !== size) throw new DriveError(0);
        }
        if (part.size === 0) throw new DriveError(0);
        parts.push(part);
        received += part.size;
        onProgress(received);
      }
      return new Blob(parts, { type: 'application/zip' });
    },
  };
}

// Files of the app itself, in the hidden appDataFolder. Nothing else in the Drive is ever written.

export async function listAppFiles(name: string): Promise<string[]> {
  const files = await listFiles(`name = '${name}'`, { spaces: 'appDataFolder', orderBy: 'createdTime' });
  return files.map((file) => file.id);
}

export async function readAppFile(id: string): Promise<string> {
  return (await request(`${API}/${id}?alt=media`, { cache: 'no-store' })).text();
}

export async function createAppFile(name: string, content: string): Promise<void> {
  const boundary = 'hqteca-part';
  const metadata = JSON.stringify({ name, parents: ['appDataFolder'], mimeType: 'application/json' });
  const type = 'Content-Type: application/json; charset=UTF-8';
  await request(`${UPLOAD_API}?uploadType=multipart&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: `--${boundary}\r\n${type}\r\n\r\n${metadata}\r\n--${boundary}\r\n${type}\r\n\r\n${content}\r\n--${boundary}--`,
  });
}

export async function updateAppFile(id: string, content: string): Promise<void> {
  await request(`${UPLOAD_API}/${id}?uploadType=media&fields=id`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: content,
  });
}

/** Only for the duplicates of a file returned by listAppFiles. */
export async function deleteAppFile(id: string): Promise<void> {
  await request(`${API}/${id}`, { method: 'DELETE' });
}
