import { describe, expect, it } from 'vitest';
import type { Progress } from '../../src/core/progress';
import {
  isSameProgress,
  mergeProgress,
  newerElsewhere,
  parseProgress,
  serializeProgress,
} from '../../src/core/sync';

const at = (page: number, readAt: number, extra: Partial<Progress> = {}): Progress => ({
  page,
  total: 20,
  finished: false,
  readAt,
  ...extra,
});

describe('mergeProgress', () => {
  it('keeps the most recent reading, even on an earlier page', () => {
    expect(mergeProgress({ a: at(15, 1) }, { a: at(2, 2) })).toEqual({ a: at(2, 2) });
  });

  it('keeps comics that only one device knows', () => {
    expect(mergeProgress({ a: at(1, 1) }, { b: at(2, 1) })).toEqual({ a: at(1, 1), b: at(2, 1) });
  });

  it('gives the same result in any order, including ties', () => {
    const versions = [at(3, 5), at(4, 5), at(4, 5, { finished: true }), at(0, 5, { cleared: true }), at(1, 4)];
    for (const x of versions) {
      for (const y of versions) {
        expect(mergeProgress({ a: x }, { a: y })).toEqual(mergeProgress({ a: y }, { a: x }));
      }
    }
  });

  it('does not bring back a comic marked as unread', () => {
    const cleared = at(0, 9, { cleared: true });
    expect(mergeProgress({ a: cleared }, { a: at(10, 5) })).toEqual({ a: cleared });
  });
});

describe('isSameProgress', () => {
  it('notices changed and missing comics', () => {
    expect(isSameProgress({ a: at(1, 1) }, { a: at(1, 1) })).toBe(true);
    expect(isSameProgress({ a: at(1, 1) }, { a: at(2, 2) })).toBe(false);
    expect(isSameProgress({ a: at(1, 1) }, { b: at(1, 1) })).toBe(false);
  });
});

describe('parseProgress', () => {
  it('reads back what was written', () => {
    const progress = { a: at(3, 7), b: at(0, 8, { cleared: true }) };
    expect(parseProgress(serializeProgress(progress))).toEqual(progress);
  });

  it('treats broken content as empty and skips broken entries', () => {
    expect(parseProgress('{"version":1')).toEqual({});
    expect(parseProgress('null')).toEqual({});
    expect(parseProgress('{"version":1,"comics":{"a":{"page":"x"},"b":{"page":1,"total":2,"readAt":3}}}')).toEqual({
      b: { page: 1, total: 2, finished: false, readAt: 3 },
    });
  });

  it('refuses a later format', () => {
    expect(parseProgress('{"version":2,"comics":{}}')).toBe('newer');
  });
});

describe('newerElsewhere', () => {
  it('offers only a later reading on another page', () => {
    expect(newerElsewhere(at(2, 1), at(9, 5), 2)).toEqual(at(9, 5));
    expect(newerElsewhere(undefined, at(9, 5), 0)).toEqual(at(9, 5));
    expect(newerElsewhere(at(2, 6), at(9, 5), 2)).toBeUndefined();
    expect(newerElsewhere(at(2, 1), at(2, 5), 2)).toBeUndefined();
    expect(newerElsewhere(at(2, 1), at(19, 5, { finished: true }), 2)).toBeUndefined();
  });
});
