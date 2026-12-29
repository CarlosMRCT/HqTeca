const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** Compares folder by folder, so pages of one folder are never mixed with another's. */
function comparePagePaths(a: string, b: string): number {
  const aParts = a.split('/');
  const bParts = b.split('/');
  const sharedLength = Math.min(aParts.length, bParts.length);

  for (let i = 0; i < sharedLength; i++) {
    const result = collator.compare(aParts[i]!, bParts[i]!);
    if (result !== 0) return result;
  }
  if (aParts.length !== bParts.length) return aParts.length - bParts.length;

  // Names equal to the collator ("1.jpg" and "01.jpg") still need a stable order.
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Returns a new array of zip entry paths in reading order ("2.jpg" before "10.jpg"). */
export function sortPages(paths: readonly string[]): string[] {
  return [...paths].sort(comparePagePaths);
}
