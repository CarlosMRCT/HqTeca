import { describe, expect, it } from 'vitest';
import { sortPages } from '../../src/core/page-order';

describe('sortPages', () => {
  it('orders numbers by value, not by character', () => {
    expect(sortPages(['10.jpg', '2.jpg', '1.jpg'])).toEqual(['1.jpg', '2.jpg', '10.jpg']);
  });

  it('handles zero-padded and unpadded numbers together', () => {
    expect(sortPages(['page10.jpg', 'page002.jpg', 'page1.jpg'])).toEqual([
      'page1.jpg',
      'page002.jpg',
      'page10.jpg',
    ]);
  });

  it('ignores letter case', () => {
    expect(sortPages(['Page3.jpg', 'page2.JPG', 'PAGE1.jpg'])).toEqual([
      'PAGE1.jpg',
      'page2.JPG',
      'Page3.jpg',
    ]);
  });

  it('keeps the pages of each folder together', () => {
    expect(sortPages(['ch 10/1.jpg', 'ch 1 extra/1.jpg', 'ch 1/2.jpg', 'ch 1/1.jpg'])).toEqual([
      'ch 1/1.jpg',
      'ch 1/2.jpg',
      'ch 1 extra/1.jpg',
      'ch 10/1.jpg',
    ]);
  });

  it('gives the same order for equivalent names regardless of input order', () => {
    expect(sortPages(['1.jpg', '01.jpg'])).toEqual(sortPages(['01.jpg', '1.jpg']));
  });

  it('does not change the input array', () => {
    const input = ['2.jpg', '1.jpg'];
    sortPages(input);
    expect(input).toEqual(['2.jpg', '1.jpg']);
  });

  it('returns an empty list for an empty input', () => {
    expect(sortPages([])).toEqual([]);
  });
});
