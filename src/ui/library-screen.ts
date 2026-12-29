import { CbzError } from '../core/cbz';
import { findContinue, readFraction, recordPage } from '../core/progress';
import {
  addComic,
  clearProgress,
  listLibrary,
  removeComic,
  saveProgress,
  type LibraryItem,
} from '../data/library';
import { el, icon, setThemeColor } from './dom';
import { readerHash } from './routes';

const GUIDE_URL = '/como-ler.cbz';
const GUIDE_NAME = 'Como ler na Gibiteca.cbz';

export interface Screen {
  element: HTMLElement;
  destroy(): void;
}

function statusOf({ progress, pageCount }: LibraryItem): string {
  if (progress?.finished) return 'Lida';
  if (progress) return `Página ${progress.page + 1} de ${progress.total}`;
  return pageCount === 1 ? '1 página' : `${pageCount} páginas`;
}

function describeError(error: unknown): string {
  if (error instanceof CbzError) return error.message;
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return 'Não há espaço livre neste aparelho. Remova uma HQ da biblioteca e tente de novo.';
  }
  return 'Não foi possível guardar o arquivo neste aparelho. Tente de novo.';
}

export function createLibraryScreen(): Screen {
  setThemeColor('#ffd21f');
  document.title = 'Gibiteca';

  let coverUrls: string[] = [];
  let destroyed = false;

  const fileInput = el('input', {
    type: 'file',
    multiple: true,
    hidden: true,
    // No "accept": Android does not know the .cbz type and would block the files.
    onchange: () => {
      void addFiles([...(fileInput.files ?? [])]);
      fileInput.value = '';
    },
  });
  const pickFiles = () => fileInput.click();

  const addButton = el('button', { class: 'button', type: 'button', onclick: pickFiles }, 'Adicionar HQs');
  const status = el('div', { class: 'notices', role: 'status' });
  const content = el('main', { class: 'library' });
  const element = el(
    'div',
    { class: 'library-screen' },
    el('header', { class: 'masthead' }, el('h1', { class: 'wordmark' }, 'Gibiteca'), addButton),
    status,
    content,
    fileInput,
  );

  async function addFiles(files: File[]): Promise<void> {
    if (files.length === 0) return;
    addButton.disabled = true;
    const problems: HTMLElement[] = [];
    for (const [index, file] of files.entries()) {
      status.replaceChildren(
        el('p', { class: 'notice' }, `Guardando ${file.name} (${index + 1} de ${files.length})`),
      );
      try {
        const added = await addComic(file);
        if (!added) {
          problems.push(el('li', {}, el('strong', {}, file.name), ' já está na biblioteca.'));
        }
      } catch (error) {
        problems.push(el('li', {}, el('strong', {}, file.name), ` ${describeError(error)}`));
      }
    }
    addButton.disabled = false;
    status.replaceChildren();
    if (problems.length > 0) {
      const notice = el(
        'div',
        { class: 'notice notice-problem' },
        el('ul', {}, ...problems),
        el('button', { class: 'button-plain', type: 'button', onclick: () => notice.remove() }, 'Fechar'),
      );
      status.append(notice);
    }
    // Asks the browser not to clear the comics when the device runs low on space.
    void navigator.storage?.persist?.().catch(() => undefined);
    await render();
  }

  async function addGuide(): Promise<void> {
    try {
      const response = await fetch(GUIDE_URL);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await addFiles([new File([await response.blob()], GUIDE_NAME)]);
    } catch {
      status.replaceChildren(
        el('p', { class: 'notice notice-problem' }, 'O gibi de exemplo não carregou. Confira a internet e tente de novo.'),
      );
    }
  }

  function createCover(item: LibraryItem): HTMLElement {
    if (!item.cover) return el('span', { class: 'cover cover-missing' }, item.title);
    const url = URL.createObjectURL(item.cover);
    coverUrls.push(url);
    return el('img', { class: 'cover', src: url, alt: '', loading: 'lazy', draggable: 'false' });
  }

  function openOptions(item: LibraryItem): void {
    const act = (action: () => Promise<void>) => () => {
      dialog.close();
      void action().then(render);
    };
    const option = (label: string, onclick: () => void) =>
      el('button', { class: 'option', type: 'button', onclick }, label);

    const confirmRemoval = () => {
      dialog.replaceChildren(
        el('h2', {}, `Remover ${item.title}?`),
        el('p', {}, 'A cópia da Gibiteca e o ponto de leitura saem deste aparelho. O arquivo original continua onde está.'),
        el(
          'div',
          { class: 'dialog-actions' },
          el('button', { class: 'button-plain', type: 'button', onclick: () => dialog.close() }, 'Cancelar'),
          el('button', { class: 'button', type: 'button', onclick: act(() => removeComic(item.id)) }, 'Remover'),
        ),
      );
    };

    const finish = () =>
      saveProgress(item.id, recordPage(item.progress, item.pageCount - 1, item.pageCount, Date.now()));

    const dialog = el(
      'dialog',
      { class: 'dialog', onclose: () => dialog.remove() },
      el('h2', {}, item.title),
      el('p', {}, `${statusOf(item)}, ${(item.size / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`),
      el(
        'div',
        { class: 'options' },
        item.progress?.finished ? null : option('Marcar como lida', act(finish)),
        item.progress ? option('Marcar como não lida', act(() => clearProgress(item.id))) : null,
        option('Remover deste aparelho', confirmRemoval),
        option('Fechar', () => dialog.close()),
      ),
    );
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    element.append(dialog);
    dialog.showModal();
  }

  function createCard(item: LibraryItem): HTMLElement {
    const card = el(
      'li',
      { class: 'card' },
      el(
        'a',
        { class: 'card-link', href: readerHash(item.id) },
        el('span', { class: 'slot' }, createCover(item), el('span', { class: 'wire' })),
        el('span', { class: 'card-title' }, item.title),
        el('span', { class: 'card-status' }, statusOf(item)),
      ),
      el(
        'button',
        {
          class: 'icon-button card-more',
          type: 'button',
          'aria-label': `Opções de ${item.title}`,
          onclick: () => openOptions(item),
        },
        icon('more'),
      ),
    );
    card.style.setProperty('--read', String(readFraction(item.progress)));
    return card;
  }

  function createEmptyRack(): HTMLElement {
    const slots = Array.from({ length: 6 }, () =>
      el('li', { class: 'card', 'aria-hidden': 'true' }, el('span', { class: 'slot' }, el('span', { class: 'cover cover-empty' }), el('span', { class: 'wire' }))),
    );
    return el(
      'section',
      { class: 'empty' },
      el('ul', { class: 'rack rack-empty' }, ...slots),
      el(
        'div',
        { class: 'empty-text' },
        el('h2', {}, 'A banca está vazia'),
        el('p', {}, 'Escolha arquivos CBZ do celular ou do computador. Eles ficam guardados neste aparelho e abrem sem internet.'),
        el(
          'div',
          { class: 'empty-actions' },
          el('button', { class: 'button', type: 'button', onclick: pickFiles }, 'Escolher arquivos'),
          el('button', { class: 'button-plain', type: 'button', onclick: () => void addGuide() }, 'Pegar o gibi de exemplo'),
        ),
      ),
    );
  }

  function createContinue(item: LibraryItem): HTMLElement {
    const link = el(
      'a',
      { class: 'continue', href: readerHash(item.id) },
      createCover(item),
      el(
        'span',
        { class: 'continue-text' },
        el('span', { class: 'continue-title' }, item.title),
        el('span', { class: 'card-status' }, statusOf(item)),
        el('span', { class: 'button continue-button' }, 'Continuar lendo'),
      ),
    );
    return link;
  }

  async function render(): Promise<void> {
    let items: LibraryItem[];
    try {
      items = await listLibrary();
    } catch {
      content.replaceChildren(
        el('p', { class: 'notice notice-problem' }, 'O navegador bloqueou o armazenamento. Abra a Gibiteca fora da janela anônima.'),
      );
      return;
    }
    if (destroyed) return;

    const oldUrls = coverUrls;
    coverUrls = [];
    const current = findContinue(items);
    content.replaceChildren(
      ...(items.length === 0
        ? [createEmptyRack()]
        : [
            ...(current ? [createContinue(current)] : []),
            el('ul', { class: 'rack', 'aria-label': 'Suas HQs' }, ...items.map(createCard)),
          ]),
    );
    oldUrls.forEach((url) => URL.revokeObjectURL(url));
  }

  const listeners = new AbortController();
  const { signal } = listeners;
  const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
  window.addEventListener(
    'dragover',
    (event) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      element.classList.add('is-dropping');
    },
    { signal },
  );
  window.addEventListener(
    'dragleave',
    (event) => {
      if (!event.relatedTarget) element.classList.remove('is-dropping');
    },
    { signal },
  );
  window.addEventListener(
    'drop',
    (event) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      element.classList.remove('is-dropping');
      void addFiles([...(event.dataTransfer?.files ?? [])]);
    },
    { signal },
  );

  void render();

  return {
    element,
    destroy() {
      destroyed = true;
      listeners.abort();
      coverUrls.forEach((url) => URL.revokeObjectURL(url));
    },
  };
}
