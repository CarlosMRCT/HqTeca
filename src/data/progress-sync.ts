import { isSameProgress, mergeProgress, parseProgress, serializeProgress, type ProgressMap } from '../core/sync';
import { createAppFile, deleteAppFile, listAppFiles, readAppFile, updateAppFile } from './drive';
import { authStatus } from './google-auth';
import { mergeDriveProgress, readDriveProgress } from './library';

const FILE_NAME = 'progress.json';

let running: Promise<ProgressMap | undefined> | undefined;

/**
 * Exchanges the progress with the Drive and returns what the Drive had. Every run compares
 * everything, so what was read offline goes in the next one. Failures are left for later.
 */
export function syncProgress(): Promise<ProgressMap | undefined> {
  if (authStatus() !== 'connected' || !navigator.onLine) return Promise.resolve(undefined);
  running ??= exchange()
    .catch(() => undefined)
    .finally(() => {
      running = undefined;
    });
  return running;
}

async function exchange(): Promise<ProgressMap | undefined> {
  const ids = await listAppFiles(FILE_NAME);
  let remote: ProgressMap = {};
  for (const id of ids) {
    const content = parseProgress(await readAppFile(id));
    // Written by a later version of the app: this one must not touch it.
    if (content === 'newer') return undefined;
    remote = mergeProgress(remote, content);
  }

  await mergeDriveProgress(remote);
  const merged = await readDriveProgress();

  const [main, ...duplicates] = ids;
  if (!main) {
    if (Object.keys(merged).length > 0) await createAppFile(FILE_NAME, serializeProgress(merged));
  } else if (duplicates.length > 0 || !isSameProgress(merged, remote)) {
    await updateAppFile(main, serializeProgress(merged));
    // Two devices created the file at the same time. Their content is already in the main one.
    for (const id of duplicates) await deleteAppFile(id);
  }
  return remote;
}
