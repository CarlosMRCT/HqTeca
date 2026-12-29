import { CbzError } from '../core/cbz';
import { clampPage, recordPage, type Progress } from '../core/progress';
import { newerElsewhere } from '../core/sync';
import {
  clampView,
  fitPage,
  initialView,
  panLimits,
  tapZone,
  zoomAt,
  type FitMode,
  type Size,
  type View,
} from '../core/view';
import { openCbz, type Comic } from '../data/cbz-reader';
import { getComic, saveProgress } from '../data/library';
import { syncProgress } from '../data/progress-sync';
import { el, icon, setThemeColor } from './dom';
import { createDownloadPanel } from './download-panel';
import type { Screen } from './library-screen';

const FIT_KEY = 'hqteca.fit';
const TAP_DISTANCE = 8;
const DOUBLE_TAP_MS = 260;
const DOUBLE_TAP_SCALE = 2.5;
const INTRO_MS = 3000;
const SYNC_MS = 30_000;

interface Slide {
  element: HTMLElement;
  image: HTMLImageElement;
  natural: Size;
  view: View;
  url?: string;
}

type Gesture =
  | { kind: 'press'; startX: number; startY: number }
  | { kind: 'swipe'; startX: number; dx: number; startTime: number }
  | { kind: 'pan'; lastX: number; lastY: number; lastTime: number; speedX: number; speedY: number }
  | { kind: 'pinch'; distance: number; midX: number; midY: number; view: View }
  | { kind: 'ignored' };

function readFit(): FitMode {
  try {
    return localStorage.getItem(FIT_KEY) === 'width' ? 'width' : 'page';
  } catch {
    return 'page';
  }
}

export function createReaderScreen(id: string, close: () => void): Screen {
  setThemeColor('#000000');

  let comic: Comic | undefined;
  let progress: Progress | undefined;
  let total = 0;
  let current = 0;
  let fit = readFit();
  let destroyed = false;
  /** Drive file id, for comics whose progress is shared between devices. */
  let sharedId: string | undefined;
  let hasUnsentProgress = false;
  let panel: { destroy(): void } | undefined;
  const slides = new Map<number, Slide>();
  const listeners = new AbortController();
  const { signal } = listeners;

  // Structure

  const track = el('div', { class: 'track' });
  const stage = el('div', { class: 'stage' }, track);
  const title = el('h1', { class: 'reader-title' });
  const pageLabel = el('output', { class: 'page-label', 'aria-live': 'polite' });
  const slider = el('input', { class: 'page-slider', type: 'range', min: '1', value: '1', 'aria-label': 'Página' });
  const fitButton = el('button', { class: 'icon-button', type: 'button', onclick: () => toggleFit() });
  const fullscreenButton = el(
    'button',
    { class: 'icon-button', type: 'button', 'aria-label': 'Tela cheia', onclick: () => toggleFullscreen() },
    icon('fullscreen'),
  );
  fullscreenButton.hidden = !document.fullscreenEnabled;

  const topBar = el(
    'header',
    { class: 'reader-bar reader-top' },
    el('button', { class: 'icon-button', type: 'button', 'aria-label': 'Voltar à biblioteca', onclick: () => close() }, icon('back')),
    title,
    fitButton,
    fullscreenButton,
  );
  const bottomBar = el('footer', { class: 'reader-bar reader-bottom' }, slider, pageLabel);
  const element = el('div', { class: 'reader' }, stage, topBar, bottomBar);

  let intro = 0;

  function showControls(visible: boolean): void {
    clearTimeout(intro);
    element.classList.toggle('controls-hidden', !visible);
    topBar.inert = !visible;
    bottomBar.inert = !visible;
  }

  function updateLabels(page = current): void {
    pageLabel.textContent = `Página ${page + 1} de ${total}`;
    slider.setAttribute('aria-valuetext', `Página ${page + 1} de ${total}`);
    slider.style.setProperty('--filled', String(total > 1 ? page / (total - 1) : 1));
  }

  function updateFitButton(): void {
    fitButton.replaceChildren(icon(fit === 'page' ? 'fitWidth' : 'fitPage'));
    fitButton.setAttribute('aria-label', fit === 'page' ? 'Ajustar à largura' : 'Mostrar a página inteira');
  }

  // Pages

  const screenSize = (): Size => ({ width: stage.clientWidth, height: stage.clientHeight });
  const fittedSize = (slide: Slide): Size => fitPage(slide.natural, screenSize());

  function applyView(slide: Slide): void {
    const fitted = fittedSize(slide);
    slide.image.style.width = `${fitted.width}px`;
    slide.image.style.height = `${fitted.height}px`;
    slide.image.style.transform = `translate(-50%, -50%) translate(${slide.view.x}px, ${slide.view.y}px) scale(${slide.view.scale})`;
  }

  function setView(view: View): void {
    const slide = slides.get(current);
    if (!slide) return;
    slide.view = clampView(view, fittedSize(slide), screenSize());
    applyView(slide);
  }

  function resetView(slide: Slide): void {
    slide.view = initialView(fit, fittedSize(slide), screenSize());
    applyView(slide);
  }

  async function loadSlide(index: number, slide: Slide): Promise<void> {
    try {
      const blob = await comic!.readPage(index);
      if (slides.get(index) !== slide) return;
      slide.url = URL.createObjectURL(blob);
      slide.image.src = slide.url;
      await slide.image.decode();
      if (slides.get(index) !== slide) return;
      slide.natural = { width: slide.image.naturalWidth, height: slide.image.naturalHeight };
      resetView(slide);
      slide.element.classList.add('is-loaded');
    } catch {
      if (slides.get(index) !== slide) return;
      slide.image.remove();
      slide.element.classList.add('is-loaded');
      slide.element.append(
        el('p', { class: 'broken-page' }, `A página ${index + 1} está danificada neste arquivo. As outras continuam disponíveis.`),
      );
    }
  }

  /** Keeps only the current page and its neighbors in memory. */
  function syncSlides(): void {
    for (const [index, slide] of slides) {
      if (Math.abs(index - current) <= 1) continue;
      slides.delete(index);
      slide.element.remove();
      if (slide.url) URL.revokeObjectURL(slide.url);
    }
    for (const index of [current, current + 1, current - 1]) {
      if (index < 0 || index >= total || slides.has(index)) continue;
      const image = el('img', { class: 'page-image', alt: `Página ${index + 1}`, draggable: 'false' });
      const slide: Slide = {
        element: el('div', { class: 'slide' }, image),
        image,
        natural: { width: 0, height: 0 },
        view: { scale: 1, x: 0, y: 0 },
      };
      slide.element.style.left = `${index * 100}%`;
      slides.set(index, slide);
      track.append(slide.element);
      void loadSlide(index, slide);
    }
    for (const [index, slide] of slides) slide.element.inert = index !== current;
  }

  function moveTrack(dx: number, animated: boolean): void {
    track.classList.toggle('is-animated', animated);
    track.style.transform = `translateX(calc(${-current * 100}% + ${dx}px))`;
  }

  function goTo(page: number, animated = true): void {
    stopInertia();
    const target = clampPage(page, total);
    const previous = slides.get(current);
    const isNeighbor = Math.abs(target - current) === 1;
    if (target !== current && previous && previous.natural.width) resetView(previous);
    current = target;
    syncSlides();
    moveTrack(0, animated && isNeighbor);
    slider.value = String(current + 1);
    updateLabels();
  }

  /** Opening a comic is not reading it: only a turned page counts, so it never hides newer progress. */
  function turnTo(page: number, animated = true): void {
    goTo(page, animated);
    element.querySelector('.elsewhere')?.remove();
    progress = recordPage(progress, current, total, Date.now());
    hasUnsentProgress = true;
    void saveProgress(id, progress).catch(() => undefined);
  }

  function next(): void {
    if (current === total - 1) {
      moveTrack(0, true);
      if (!progress?.finished) turnTo(current);
      showEnd();
      return;
    }
    showControls(false);
    turnTo(current + 1);
  }

  function previous(): void {
    if (current === 0) {
      moveTrack(0, true);
      return;
    }
    showControls(false);
    turnTo(current - 1);
  }

  function showEnd(): void {
    if (element.querySelector('dialog')) return;
    const dialog = el(
      'dialog',
      { class: 'dialog', onclose: () => dialog.remove() },
      el('h2', {}, 'Fim'),
      el('p', {}, `Você terminou ${title.textContent}.`),
      el(
        'div',
        { class: 'dialog-actions' },
        el(
          'button',
          {
            class: 'button-plain',
            type: 'button',
            onclick: () => {
              dialog.close();
              turnTo(0, false);
            },
          },
          'Ler de novo',
        ),
        el('button', { class: 'button', type: 'button', autofocus: true, onclick: () => close() }, 'Voltar à biblioteca'),
      ),
    );
    element.append(dialog);
    dialog.showModal();
  }

  // Zoom and fit

  function zoomBy(factor: number, x = 0, y = 0): void {
    const slide = slides.get(current);
    if (!slide?.natural.width) return;
    stopInertia();
    // Clamping the scale first keeps the point in place at the zoom limits.
    const { scale } = clampView({ ...slide.view, scale: slide.view.scale * factor }, fittedSize(slide), screenSize());
    setView(zoomAt(slide.view, scale, x, y));
  }

  function toggleFit(): void {
    fit = fit === 'page' ? 'width' : 'page';
    try {
      localStorage.setItem(FIT_KEY, fit);
    } catch {
      // The choice only lasts until the reader is closed.
    }
    updateFitButton();
    for (const slide of slides.values()) if (slide.natural.width) resetView(slide);
  }

  function toggleFullscreen(): void {
    const change = document.fullscreenElement ? document.exitFullscreen() : element.requestFullscreen();
    void change.catch(() => undefined);
  }

  // Gestures

  const pointers = new Map<number, { x: number; y: number }>();
  let gesture: Gesture = { kind: 'ignored' };
  let pendingTap: { timer: number; x: number; y: number } | undefined;
  let inertia = 0;

  function stopInertia(): void {
    cancelAnimationFrame(inertia);
  }

  /** Lets a long page keep sliding after the finger leaves the screen. */
  function startInertia(speedX: number, speedY: number): void {
    let last = performance.now();
    const step = (now: number) => {
      const slide = slides.get(current);
      const elapsed = Math.min(now - last, 40);
      last = now;
      if (!slide || Math.hypot(speedX, speedY) < 0.02) return;
      setView({ ...slide.view, x: slide.view.x + speedX * elapsed, y: slide.view.y + speedY * elapsed });
      const friction = Math.exp(-elapsed / 260);
      speedX *= friction;
      speedY *= friction;
      inertia = requestAnimationFrame(step);
    };
    inertia = requestAnimationFrame(step);
  }

  function isWiderThanScreen(): boolean {
    const slide = slides.get(current);
    return !!slide && panLimits(fittedSize(slide), screenSize(), slide.view.scale).x > 1;
  }

  function fromCenter(x: number, y: number): { x: number; y: number } {
    const box = stage.getBoundingClientRect();
    return { x: x - box.left - box.width / 2, y: y - box.top - box.height / 2 };
  }

  function startPinch(): void {
    const [a, b] = [...pointers.values()];
    const slide = slides.get(current);
    if (!a || !b || !slide?.natural.width) {
      gesture = { kind: 'ignored' };
      return;
    }
    moveTrack(0, true);
    const middle = fromCenter((a.x + b.x) / 2, (a.y + b.y) / 2);
    gesture = {
      kind: 'pinch',
      distance: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1),
      midX: middle.x,
      midY: middle.y,
      view: slide.view,
    };
  }

  function startPan(x: number, y: number): Gesture {
    return { kind: 'pan', lastX: x, lastY: y, lastTime: performance.now(), speedX: 0, speedY: 0 };
  }

  function onPointerDown(event: PointerEvent): void {
    // Before the pages open, the stage only holds panels with buttons.
    if (total === 0 || (event.pointerType === 'mouse' && event.button !== 0)) return;
    stopInertia();
    stage.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) gesture = { kind: 'press', startX: event.clientX, startY: event.clientY };
    else if (pointers.size === 2) startPinch();
  }

  function onPointerMove(event: PointerEvent): void {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;

    if (gesture.kind === 'press') {
      const dx = event.clientX - gesture.startX;
      const dy = event.clientY - gesture.startY;
      if (Math.hypot(dx, dy) < TAP_DISTANCE) return;
      gesture =
        Math.abs(dx) > Math.abs(dy) && !isWiderThanScreen()
          ? { kind: 'swipe', startX: gesture.startX, dx, startTime: performance.now() }
          : startPan(event.clientX, event.clientY);
    }

    if (gesture.kind === 'swipe') {
      gesture.dx = event.clientX - gesture.startX;
      const atEdge = (current === 0 && gesture.dx > 0) || (current === total - 1 && gesture.dx < 0);
      moveTrack(atEdge ? gesture.dx / 4 : gesture.dx, false);
    } else if (gesture.kind === 'pan') {
      const slide = slides.get(current);
      if (!slide?.natural.width) return;
      const now = performance.now();
      const dx = event.clientX - gesture.lastX;
      const dy = event.clientY - gesture.lastY;
      const elapsed = Math.max(now - gesture.lastTime, 1);
      gesture.speedX = gesture.speedX * 0.6 + (dx / elapsed) * 0.4;
      gesture.speedY = gesture.speedY * 0.6 + (dy / elapsed) * 0.4;
      gesture.lastX = event.clientX;
      gesture.lastY = event.clientY;
      gesture.lastTime = now;
      setView({ ...slide.view, x: slide.view.x + dx, y: slide.view.y + dy });
    } else if (gesture.kind === 'pinch') {
      const [a, b] = [...pointers.values()];
      const slide = slides.get(current);
      if (!a || !b || !slide) return;
      const middle = fromCenter((a.x + b.x) / 2, (a.y + b.y) / 2);
      const wanted = gesture.view.scale * (Math.hypot(a.x - b.x, a.y - b.y) / gesture.distance);
      const { scale } = clampView({ ...gesture.view, scale: wanted }, fittedSize(slide), screenSize());
      const zoomed = zoomAt(gesture.view, scale, gesture.midX, gesture.midY);
      setView({ scale, x: zoomed.x + middle.x - gesture.midX, y: zoomed.y + middle.y - gesture.midY });
    }
  }

  function onPointerEnd(event: PointerEvent): void {
    if (!pointers.delete(event.pointerId)) return;
    const remaining = [...pointers.values()][0];
    if (remaining) {
      gesture = pointers.size === 1 ? startPan(remaining.x, remaining.y) : gesture;
      return;
    }
    const ended = gesture;
    gesture = { kind: 'ignored' };
    if (ended.kind === 'swipe') {
      const speed = Math.abs(ended.dx) / Math.max(performance.now() - ended.startTime, 1);
      const isTurn = event.type === 'pointerup' && (Math.abs(ended.dx) > stage.clientWidth * 0.25 || (speed > 0.4 && Math.abs(ended.dx) > 30));
      if (!isTurn) moveTrack(0, true);
      else if (ended.dx < 0) next();
      else previous();
    } else if (ended.kind === 'pan' && performance.now() - ended.lastTime < 60) {
      startInertia(ended.speedX, ended.speedY);
    } else if (ended.kind === 'press' && event.type === 'pointerup') {
      onTap(event.clientX, event.clientY);
    }
  }

  function onTap(x: number, y: number): void {
    if (pendingTap) {
      clearTimeout(pendingTap.timer);
      const isDouble = Math.hypot(x - pendingTap.x, y - pendingTap.y) < 40;
      pendingTap = undefined;
      if (isDouble) {
        const slide = slides.get(current);
        const point = fromCenter(x, y);
        if (slide && isWiderThanScreen()) resetView(slide);
        else zoomBy(DOUBLE_TAP_SCALE, point.x, point.y);
        return;
      }
    }
    const box = stage.getBoundingClientRect();
    const zone = isWiderThanScreen() ? 'controls' : tapZone(x - box.left, box.width);
    // Page turns answer at once. Only the middle waits for a possible second tap.
    if (zone === 'next') next();
    else if (zone === 'previous') previous();
    else {
      const timer = window.setTimeout(() => {
        pendingTap = undefined;
        showControls(element.classList.contains('controls-hidden'));
      }, DOUBLE_TAP_MS);
      pendingTap = { timer, x, y };
    }
  }

  stage.addEventListener('pointerdown', onPointerDown);
  stage.addEventListener('pointermove', onPointerMove);
  stage.addEventListener('pointerup', onPointerEnd);
  stage.addEventListener('pointercancel', onPointerEnd);
  stage.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      const slide = slides.get(current);
      if (!slide?.natural.width) return;
      stopInertia();
      if (event.ctrlKey) {
        const point = fromCenter(event.clientX, event.clientY);
        zoomBy(Math.exp(-event.deltaY / 200), point.x, point.y);
      } else {
        const unit = event.deltaMode === 1 ? 32 : 1;
        setView({ ...slide.view, x: slide.view.x - event.deltaX * unit, y: slide.view.y - event.deltaY * unit });
      }
    },
    { passive: false },
  );

  for (const bar of [topBar, bottomBar]) bar.addEventListener('pointerdown', () => clearTimeout(intro));
  slider.addEventListener('input', () => updateLabels(Number(slider.value) - 1));
  slider.addEventListener('change', () => turnTo(Number(slider.value) - 1, false));

  // Keyboard

  function scrollPage(direction: 1 | -1): void {
    const slide = slides.get(current);
    if (slide) setView({ ...slide.view, y: slide.view.y - direction * stage.clientHeight * 0.3 });
  }

  const shortcuts: Record<string, () => void> = {
    ArrowRight: next,
    ArrowLeft: previous,
    ArrowDown: () => scrollPage(1),
    ArrowUp: () => scrollPage(-1),
    PageDown: next,
    PageUp: previous,
    ' ': next,
    Home: () => turnTo(0, false),
    End: () => turnTo(total - 1, false),
    '+': () => zoomBy(1.25),
    '=': () => zoomBy(1.25),
    '-': () => zoomBy(0.8),
    '0': () => {
      const slide = slides.get(current);
      if (slide?.natural.width) resetView(slide);
    },
    f: toggleFullscreen,
    F: toggleFullscreen,
  };

  window.addEventListener(
    'keydown',
    (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || element.querySelector('dialog')) return;
      if (event.key === 'Escape') {
        close();
        return;
      }
      const target = event.target;
      const usesKey = target === slider || (target instanceof HTMLButtonElement && event.key === ' ');
      const shortcut = shortcuts[event.key];
      if (total === 0 || usesKey || !shortcut) return;
      event.preventDefault();
      shortcut();
    },
    { signal },
  );

  const resizeObserver = new ResizeObserver(() => {
    moveTrack(0, false);
    for (const slide of slides.values()) if (slide.natural.width) resetView(slide);
  });
  resizeObserver.observe(stage);

  // Opening

  function showProblem(message: string): void {
    stage.replaceChildren(
      el(
        'div',
        { class: 'reader-panel', role: 'alert' },
        el('p', {}, message),
        el(
          'div',
          { class: 'panel-actions' },
          el('button', { class: 'button', type: 'button', onclick: () => close() }, 'Voltar à biblioteca'),
        ),
      ),
    );
    bottomBar.hidden = true;
    fitButton.hidden = true;
  }

  async function sync(): Promise<void> {
    if (!sharedId) return;
    hasUnsentProgress = false;
    const known = progress;
    const remote = await syncProgress();
    const elsewhere = newerElsewhere(known, remote?.[sharedId], current);
    if (!destroyed && total > 0 && elsewhere && elsewhere.page < total) offerPage(elsewhere);
  }

  function offerPage(elsewhere: Progress): void {
    element.querySelector('.elsewhere')?.remove();
    const offer = el(
      'div',
      { class: 'elsewhere', role: 'status' },
      el('p', {}, `Em outro aparelho, você parou na página ${elsewhere.page + 1}.`),
      el('button', { class: 'button-plain', type: 'button', onclick: () => offer.remove() }, 'Ficar aqui'),
      el('button', { class: 'button', type: 'button', onclick: () => turnTo(elsewhere.page, false) }, 'Ir para lá'),
    );
    element.append(offer);
  }

  async function open(): Promise<void> {
    try {
      const saved = await getComic(id);
      if (destroyed) return;
      if (!saved) {
        showProblem('Esta HQ não está mais neste aparelho. Adicione o arquivo de novo pela biblioteca.');
        return;
      }
      title.textContent = saved.record.title;
      document.title = `${saved.record.title} | HQteca`;
      sharedId = saved.record.drive?.fileId;
      if (!saved.file) {
        const download = createDownloadPanel(
          saved.record,
          () => {
            download.element.remove();
            panel = undefined;
            bottomBar.hidden = false;
            fitButton.hidden = false;
            void open();
          },
          close,
        );
        panel = download;
        stage.append(download.element);
        bottomBar.hidden = true;
        fitButton.hidden = true;
        return;
      }
      const opened = await openCbz(saved.file);
      if (destroyed) {
        void opened.close();
        return;
      }
      comic = opened;
      total = opened.pageCount;
      progress = saved.progress;
      slider.max = String(total);
      slider.disabled = total === 1;
      // Opening a finished comic starts it again.
      goTo(progress && !progress.finished ? progress.page : 0, false);
      void sync();
      // The controls introduce themselves and then uncover the page, unless they are in use.
      intro = window.setTimeout(() => {
        if (!topBar.contains(document.activeElement) && !bottomBar.contains(document.activeElement)) showControls(false);
      }, INTRO_MS);
    } catch (error) {
      if (destroyed) return;
      showProblem(error instanceof CbzError ? error.message : 'Não foi possível abrir esta HQ. Volte à biblioteca e tente de novo.');
    }
  }

  const syncTimer = window.setInterval(() => {
    if (hasUnsentProgress) void sync();
  }, SYNC_MS);
  // Leaving the app sends the page, and coming back checks what was read elsewhere.
  document.addEventListener('visibilitychange', () => void sync(), { signal });

  updateFitButton();
  showControls(true);
  void open();

  return {
    element,
    destroy() {
      destroyed = true;
      clearInterval(syncTimer);
      panel?.destroy();
      listeners.abort();
      stopInertia();
      clearTimeout(intro);
      clearTimeout(pendingTap?.timer);
      resizeObserver.disconnect();
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      for (const slide of slides.values()) if (slide.url) URL.revokeObjectURL(slide.url);
      slides.clear();
      void comic?.close();
    },
  };
}
