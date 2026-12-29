import { describe, expect, it } from 'vitest';
import { MAX_SCALE, clampView, fitPage, initialView, tapZone, zoomAt } from '../../src/core/view';

const phone = { width: 400, height: 800 };
const fitted = fitPage({ width: 1000, height: 1500 }, phone);

describe('fitPage', () => {
  it('shows the whole page on tall and wide screens', () => {
    expect(fitted).toEqual({ width: 400, height: 600 });
    expect(fitPage({ width: 1000, height: 1500 }, { width: 1500, height: 750 })).toEqual({
      width: 500,
      height: 750,
    });
  });
});

describe('initialView', () => {
  it('starts at the top when fitting the width', () => {
    const wide = { width: 1500, height: 750 };
    const view = initialView('width', { width: 500, height: 750 }, wide);
    expect(view).toEqual({ scale: 3, x: 0, y: 750 });
  });
});

describe('clampView', () => {
  it('never leaves a gap beside the page', () => {
    expect(clampView({ scale: 2, x: 999, y: -999 }, fitted, phone)).toEqual({
      scale: 2,
      x: 200,
      y: -200,
    });
  });

  it('limits the zoom', () => {
    expect(clampView({ scale: 99, x: 0, y: 0 }, fitted, phone).scale).toBe(MAX_SCALE);
    expect(clampView({ scale: 0.2, x: 0, y: 0 }, fitted, phone).scale).toBe(1);
  });
});

describe('zoomAt', () => {
  it('keeps the touched point in place', () => {
    const view = zoomAt({ scale: 1, x: 0, y: 0 }, 2, 100, -50);
    // The point was at (100, -50) on the page. At scale 2 it is at (200, -100) from the center.
    expect([view.x + 200, view.y - 100]).toEqual([100, -50]);
  });
});

describe('tapZone', () => {
  it('splits the screen in thirds', () => {
    expect([tapZone(10, 300), tapZone(150, 300), tapZone(290, 300)]).toEqual([
      'previous',
      'controls',
      'next',
    ]);
  });
});
