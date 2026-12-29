export interface Size {
  width: number;
  height: number;
}

/** Position of a page: scale 1 shows the whole page, x and y move its center from the screen's. */
export interface View {
  scale: number;
  x: number;
  y: number;
}

export type FitMode = 'page' | 'width';

export const MAX_SCALE = 6;

/** Size of the whole page inside the screen. */
export function fitPage(image: Size, screen: Size): Size {
  if (!image.width || !image.height) return { width: 0, height: 0 };
  const ratio = Math.min(screen.width / image.width, screen.height / image.height);
  return { width: image.width * ratio, height: image.height * ratio };
}

/** How far the page can move on each axis before leaving a gap. */
export function panLimits(fitted: Size, screen: Size, scale: number): { x: number; y: number } {
  return {
    x: Math.max((fitted.width * scale - screen.width) / 2, 0),
    y: Math.max((fitted.height * scale - screen.height) / 2, 0),
  };
}

export function clampView(view: View, fitted: Size, screen: Size, minScale = 1): View {
  const scale = Math.min(Math.max(view.scale, minScale), MAX_SCALE);
  const limits = panLimits(fitted, screen, scale);
  return {
    scale,
    x: Math.min(Math.max(view.x, -limits.x), limits.x),
    y: Math.min(Math.max(view.y, -limits.y), limits.y),
  };
}

/** Starting view of a page. Fit to width starts at the top of the page. */
export function initialView(mode: FitMode, fitted: Size, screen: Size): View {
  if (mode === 'page' || !fitted.width) return { scale: 1, x: 0, y: 0 };
  const scale = Math.min(Math.max(screen.width / fitted.width, 1), MAX_SCALE);
  return { scale, x: 0, y: panLimits(fitted, screen, scale).y };
}

/** Zooms keeping the point (relative to the screen center) under the finger or cursor. */
export function zoomAt(view: View, scale: number, pointX: number, pointY: number): View {
  const ratio = scale / view.scale;
  return {
    scale,
    x: pointX - (pointX - view.x) * ratio,
    y: pointY - (pointY - view.y) * ratio,
  };
}

/** The left third goes back, the right third goes forward, the middle shows the controls. */
export function tapZone(x: number, width: number): 'previous' | 'controls' | 'next' {
  if (x < width / 3) return 'previous';
  if (x > (width * 2) / 3) return 'next';
  return 'controls';
}
