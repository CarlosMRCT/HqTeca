import type { Progress } from './progress';

/** Progress by Drive file id. */
export type ProgressMap = Record<string, Progress>;

const FORMAT_VERSION = 1;

function isNewer(a: Progress, b: Progress): boolean {
  if (a.readAt !== b.readAt) return a.readAt > b.readAt;
  if (a.page !== b.page) return a.page > b.page;
  if (a.finished !== b.finished) return a.finished;
  return !a.cleared && !!b.cleared;
}

/**
 * The most recent reading wins, even on an earlier page, because the owner may be rereading.
 * The result does not depend on the order of the arguments.
 */
export function mergeProgress(a: ProgressMap, b: ProgressMap): ProgressMap {
  const merged: ProgressMap = { ...a };
  for (const [id, progress] of Object.entries(b)) {
    const current = merged[id];
    if (!current || isNewer(progress, current)) merged[id] = progress;
  }
  return merged;
}

export function isSameProgress(a: ProgressMap, b: ProgressMap): boolean {
  const ids = Object.keys(a);
  return (
    ids.length === Object.keys(b).length &&
    ids.every((id) => {
      const other = b[id];
      return !!other && !isNewer(a[id]!, other) && !isNewer(other, a[id]!);
    })
  );
}

export function serializeProgress(comics: ProgressMap): string {
  return JSON.stringify({ version: FORMAT_VERSION, comics });
}

function toProgress(value: unknown): Progress | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { page, total, finished, readAt, cleared } = value as Record<string, unknown>;
  const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;
  if (!isCount(page) || !isCount(total) || !isCount(readAt)) return undefined;
  return { page, total, finished: finished === true, readAt, ...(cleared === true && { cleared: true }) };
}

/**
 * Reads the remote file. Invalid content counts as empty, so the local progress replaces it.
 * Returns 'newer' for a format of a later version, which must not be overwritten.
 */
export function parseProgress(text: string): ProgressMap | 'newer' {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return {};
  }
  if (typeof data !== 'object' || data === null) return {};
  const { version, comics } = data as Record<string, unknown>;
  if (typeof version === 'number' && version > FORMAT_VERSION) return 'newer';
  if (typeof comics !== 'object' || comics === null) return {};

  const result: ProgressMap = {};
  for (const [id, value] of Object.entries(comics)) {
    const progress = toProgress(value);
    if (progress) result[id] = progress;
  }
  return result;
}

/** Progress made on another device after the one known here, when it is worth offering. */
export function newerElsewhere(
  known: Progress | undefined,
  remote: Progress | undefined,
  currentPage: number,
): Progress | undefined {
  if (!remote || remote.cleared || remote.finished || remote.page === currentPage) return undefined;
  return !known || remote.readAt > known.readAt ? remote : undefined;
}
