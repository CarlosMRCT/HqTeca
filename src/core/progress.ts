export interface Progress {
  /** Zero-based page index. */
  page: number;
  total: number;
  finished: boolean;
  /** Epoch milliseconds of the last reading. */
  readAt: number;
  /** Marked as unread. Kept as a record, so that another device does not bring the progress back. */
  cleared?: true;
}

export function clampPage(page: number, total: number): number {
  return Math.min(Math.max(Math.trunc(page) || 0, 0), Math.max(total - 1, 0));
}

/** Reaching the last page finishes a comic. Going back does not unfinish it. */
export function recordPage(
  previous: Progress | undefined,
  page: number,
  total: number,
  readAt: number,
): Progress {
  const current = clampPage(page, total);
  const finished = current === total - 1 || (previous?.finished ?? false);
  return { page: current, total, finished, readAt };
}

/** Fraction read, from 0 to 1. A comic that was only opened still counts its first page. */
export function readFraction(progress: Progress | undefined): number {
  if (!progress || progress.total <= 0) return 0;
  if (progress.finished) return 1;
  return (progress.page + 1) / progress.total;
}

/** The unfinished comic read most recently. */
export function findContinue<T extends { progress?: Progress | undefined }>(
  items: readonly T[],
): T | undefined {
  let latest: T | undefined;
  for (const item of items) {
    if (!item.progress || item.progress.finished) continue;
    if (!latest || item.progress.readAt > latest.progress!.readAt) latest = item;
  }
  return latest;
}
