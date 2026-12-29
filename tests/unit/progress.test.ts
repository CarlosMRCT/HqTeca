import { describe, expect, it } from 'vitest';
import { clampPage, findContinue, readFraction, recordPage } from '../../src/core/progress';

describe('recordPage', () => {
  it('finishes the comic on its last page', () => {
    expect(recordPage(undefined, 3, 5, 1).finished).toBe(false);
    expect(recordPage(undefined, 4, 5, 1).finished).toBe(true);
  });

  it('keeps a finished comic finished when going back', () => {
    const finished = recordPage(undefined, 4, 5, 1);
    expect(recordPage(finished, 2, 5, 2)).toEqual({ page: 2, total: 5, finished: true, readAt: 2 });
  });
});

describe('clampPage', () => {
  it('stays inside the comic', () => {
    expect([clampPage(-1, 5), clampPage(9, 5), clampPage(Number.NaN, 5)]).toEqual([0, 4, 0]);
  });
});

describe('readFraction', () => {
  it('goes from nothing to complete', () => {
    expect(readFraction(undefined)).toBe(0);
    expect(readFraction(recordPage(undefined, 1, 4, 1))).toBe(0.5);
    expect(readFraction(recordPage(undefined, 3, 4, 1))).toBe(1);
  });
});

describe('findContinue', () => {
  it('picks the most recent comic that is not finished', () => {
    const items = [
      { id: 'old', progress: recordPage(undefined, 1, 5, 10) },
      { id: 'recent', progress: recordPage(undefined, 1, 5, 20) },
      { id: 'finished', progress: recordPage(undefined, 4, 5, 30) },
      { id: 'unread' },
    ];
    expect(findContinue(items)).toMatchObject({ id: 'recent' });
    expect(findContinue([])).toBeUndefined();
  });
});
