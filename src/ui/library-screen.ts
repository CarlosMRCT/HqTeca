import { CbzError } from '../core/cbz';
import { findContinue, readFraction, recordPage } from '../core/progress';
import { DriveError, OfflineError, listComics, type DriveFolder } from '../data/drive';
import {
  AuthExpiredError,
  ConnectError,
  authStatus,
  connect,
  disconnect,
  onAuthChange,
  prepareSignIn,
} from '../data/google-auth';
import {
  addComic,
  clearProgress,
  fetchDriveCover,
  getFolder,
  listLibrary,
  removeComic,
  removeDownload,
  replaceDriveComics,
  saveProgress,
  setFolder,
  type LibraryItem,
} from '../data/library';
import { syncProgress } from '../data/progress-sync';
import { el, icon, setThemeColor } from './dom';
import { pickFolder } from './folder-picker';
import { formatSize } from './format';
import { readerHash } from './routes';

const GUIDE_URL = '/como-ler.cbz';
const GUIDE_NAME = 'Como ler na HQteca.cbz';
const OLD_ADDRESS = 'minha-gibiteca.vercel.app';
const NEW_ADDRESS = 'https://hqteca.vercel.app';
/** The folder is listed again by itself only after this long. */
const REFRESH_MS = 5 * 60_000;
const COVERS_AT_ONCE = 2;
const FILTERS_FROM = 8;

let lastRefresh = 0;
/** Comics whose cover could not be read from the Drive. Tried again when the app is reopened. */
const failedCovers = new Set<string>();

export interface Screen {
  element: HTMLElement;
  destroy(): void;
}

function statusOf({ progress, pageCount, size }: LibraryItem): string {
  if (progress?.finished) return 'Lida';
  if (progress) return `Página ${progress.page + 1} de ${progress.total}`;
  if (pageCount === 0) return formatSize(size);
  return pageCount === 1 ? '1 página' : `${pageCount} páginas`;
}

function describeError(error: unknown): string {
  if (error instanceof CbzError) return error.message;
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return 'Não há espaço livre neste aparelho. Remova uma HQ da biblioteca e tente de novo.';
  }
  if (error instanceof OfflineError || error instanceof DriveError || error instanceof ConnectError) return error.message;
  if (error instanceof AuthExpiredError) return 'A conexão com o Google Drive expirou. Conecte de novo.';
  return 'Não foi possível guardar o arquivo neste aparelho. Tente de novo.';
}

function hasNewVersion(item: LibraryItem): boolean {
  return item.saved && !!item.drive && !!item.savedVersion && item.savedVersion !== item.drive.version;
}

function searchable(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

export function createLibraryScreen(): Screen {
  setThemeColor('#ffd21f');
  document.title = 'HQteca';

  let coverUrls: string[] = [];
  let destroyed = false;
  let items: LibraryItem[] = [];
  let folder: DriveFolder | undefined;
  let isRefreshing = false;
  let query = '';
  let onlySaved = false;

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
  const driveBar = el('section', { class: 'drive', 'aria-label': 'Google Drive' });
  const content = el('main', { class: 'library' });
  const element = el(
    'div',
    { class: 'library-screen' },
    el('header', { class: 'masthead' }, el('h1', { class: 'wordmark' }, 'HQteca'), addButton),
    location.hostname === OLD_ADDRESS ? createMoveNotice() : null,
    driveBar,
    status,
    content,
    fileInput,
  );

  function createMoveNotice(): HTMLElement {
    return el(
      'p',
      { class: 'notice' },
      'A HQteca mudou de endereço. Este continua abrindo as HQs que você já guardou aqui, mas use ',
      el('a', { class: 'text-link', href: NEW_ADDRESS }, 'hqteca.vercel.app'),
      ' daqui em diante.',
    );
  }

  function showProblem(text: string): void {
    const notice = el(
      'div',
      { class: 'notice notice-problem' },
      el('p', {}, text),
      el('button', { class: 'button-plain', type: 'button', onclick: () => notice.remove() }, 'Fechar'),
    );
    status.replaceChildren(notice);
  }

  // Google Drive

  function renderDrive(): void {
    const auth = authStatus();
    const button = (label: string, onclick: () => void, style = 'button-plain') =>
      el('button', { class: style, type: 'button', onclick }, label);
    if (auth === 'unavailable') {
      driveBar.hidden = true;
      return;
    }
    if (auth !== 'connected') {
      // Loaded now so that the Google window opens right at the tap.
      if (navigator.onLine) void prepareSignIn().catch(() => undefined);
      driveBar.replaceChildren(
        el(
          'p',
          {},
          auth === 'expired'
            ? 'Google Drive pausado. As HQs baixadas continuam abrindo.'
            : 'Suas HQs do Google Drive podem aparecer aqui.',
        ),
        button(auth === 'expired' ? 'Reconectar' : 'Conectar ao Google Drive', () => void connectDrive()),
      );
      return;
    }
    if (!folder) {
      driveBar.replaceChildren(
        el('p', {}, 'Google Drive conectado. Falta escolher a pasta das HQs.'),
        button('Escolher pasta', () => void chooseFolder()),
      );
      return;
    }
    const refresh = button(isRefreshing ? 'Atualizando' : 'Atualizar', () => void refreshDrive());
    refresh.disabled = isRefreshing;
    driveBar.replaceChildren(
      el('p', {}, 'Google Drive: ', el('strong', {}, folder.name)),
      refresh,
      el(
        'button',
        { class: 'icon-button', type: 'button', 'aria-label': 'Opções do Google Drive', onclick: openDriveOptions },
        icon('more'),
      ),
    );
  }

  async function connectDrive(): Promise<void> {
    status.replaceChildren();
    try {
      await connect();
    } catch (error) {
      showProblem(describeError(error));
      return;
    }
    if (folder) await refreshDrive();
    else await chooseFolder();
  }

  async function chooseFolder(): Promise<void> {
    const picked = await pickFolder(element);
    if (!picked) return;
    folder = picked;
    await setFolder(picked);
    await refreshDrive();
  }

  async function refreshDrive(): Promise<void> {
    if (!folder || isRefreshing) return;
    isRefreshing = true;
    renderDrive();
    const target = folder;
    try {
      const [{ comics, unsupported }] = await Promise.all([listComics(target.id), syncProgress()]);
      if (folder?.id !== target.id) return;
      await replaceDriveComics(comics);
      lastRefresh = Date.now();
      failedCovers.clear();
      status.replaceChildren();
      const rar = unsupported === 1 ? '1 arquivo CBR ou RAR ficou' : `${unsupported} arquivos CBR ou RAR ficaram`;
      if (unsupported > 0) showProblem(`${rar} de fora. A HQteca só abre CBZ.`);
      else if (comics.length === 0) showProblem(`A pasta ${target.name} não tem nenhum CBZ.`);
    } catch (error) {
      if (!destroyed) showProblem(describeError(error));
    } finally {
      isRefreshing = false;
      if (!destroyed) renderDrive();
    }
    await render();
  }

  function openDriveOptions(): void {
    const dialog = createDialog(
      'Google Drive',
      `Pasta: ${folder?.name ?? 'nenhuma'}`,
      createOption('Trocar de pasta', () => {
        dialog.close();
        void chooseFolder();
      }),
      createOption('Desconectar deste aparelho', () => {
        dialog.close();
        disconnect();
        folder = undefined;
        void setFolder(undefined)
          .then(() => replaceDriveComics([]))
          .then(render);
      }),
      createOption('Fechar', () => dialog.close()),
    );
  }

  // Covers of the Drive are read as they come into view, a few at a time.

  const waitingCovers: LibraryItem[] = [];
  let runningCovers = 0;
  const coverObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        coverObserver.unobserve(entry.target);
        const item = items.find(({ id }) => id === (entry.target as HTMLElement).dataset['id']);
        if (item && !waitingCovers.some(({ id }) => id === item.id)) waitingCovers.push(item);
      }
      void fetchCovers();
    },
    { rootMargin: '200px' },
  );

  async function fetchCovers(): Promise<void> {
    while (!destroyed && runningCovers < COVERS_AT_ONCE && authStatus() === 'connected') {
      const item = waitingCovers.shift();
      if (!item) return;
      runningCovers++;
      try {
        await fetchDriveCover(item);
        items = await listLibrary();
        if (!destroyed) updateCard(item.id);
      } catch (error) {
        const isTemporary = error instanceof AuthExpiredError || error instanceof OfflineError;
        if (!isTemporary) failedCovers.add(item.id);
      } finally {
        runningCovers--;
      }
    }
  }

  function updateCard(id: string): void {
    const item = items.find((candidate) => candidate.id === id);
    const card = [...content.querySelectorAll<HTMLElement>('.card')].find((node) => node.dataset['id'] === id);
    if (item && card) card.replaceWith(createCard(item));
  }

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

  function createOption(label: string, onclick: () => void): HTMLElement {
    return el('button', { class: 'option', type: 'button', onclick }, label);
  }

  function createDialog(heading: string, text: string, ...options: (HTMLElement | null)[]): HTMLDialogElement {
    const dialog = el(
      'dialog',
      { class: 'dialog', onclose: () => dialog.remove() },
      el('h2', {}, heading),
      el('p', {}, text),
      el('div', { class: 'options' }, ...options),
    );
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    element.append(dialog);
    dialog.showModal();
    return dialog;
  }

  function openOptions(item: LibraryItem): void {
    const act = (action: () => Promise<void>) => () => {
      dialog.close();
      void action().then(render).then(syncProgress);
    };

    const confirmRemoval = () => {
      dialog.replaceChildren(
        el('h2', {}, `Remover ${item.title}?`),
        el('p', {}, 'A cópia da HQteca e o ponto de leitura saem deste aparelho. O arquivo original continua onde está.'),
        el(
          'div',
          { class: 'dialog-actions' },
          el('button', { class: 'button-plain', type: 'button', onclick: () => dialog.close() }, 'Cancelar'),
          el('button', { class: 'button', type: 'button', onclick: act(() => removeComic(item.id)) }, 'Remover'),
        ),
      );
    };

    const downloadAgain = async () => {
      await removeDownload(item.id);
      location.hash = readerHash(item.id);
    };

    const finish = () => {
      const total = Math.max(item.pageCount, item.progress?.total ?? 0);
      return saveProgress(item.id, recordPage(item.progress, total - 1, total, Date.now()));
    };

    const dialog = createDialog(
      item.title,
      hasNewVersion(item) ? 'O arquivo mudou no Google Drive desde o download.' : `${statusOf(item)}, ${formatSize(item.size)}`,
      hasNewVersion(item) ? createOption('Baixar a versão nova', () => void downloadAgain()) : null,
      item.progress?.finished || item.pageCount === 0 ? null : createOption('Marcar como lida', act(finish)),
      item.progress ? createOption('Marcar como não lida', act(() => clearProgress(item.id))) : null,
      item.drive ? null : createOption('Remover deste aparelho', confirmRemoval),
      item.drive && item.saved ? createOption('Apagar o download', act(() => removeDownload(item.id))) : null,
      createOption('Fechar', () => dialog.close()),
    );
  }

  function createCard(item: LibraryItem): HTMLElement {
    const card = el(
      'li',
      { class: 'card' },
      el(
        'a',
        { class: 'card-link', href: readerHash(item.id) },
        el('span', { class: 'slot' }, createCover(item), item.saved ? null : createCloud(), el('span', { class: 'wire' })),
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
    card.dataset['id'] = item.id;
    if (item.drive && !item.cover && !item.saved && !failedCovers.has(item.id)) coverObserver.observe(card);
    return card;
  }

  /** Marks what still needs the internet to open. */
  function createCloud(): HTMLElement {
    return el('span', { class: 'cloud', role: 'img', 'aria-label': 'No Google Drive, ainda não baixada' }, icon('cloud'));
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

  function createShelf(): HTMLElement[] {
    const rack = el('ul', { class: 'rack', 'aria-label': 'Suas HQs' });
    const nothing = el('p', { class: 'nothing', role: 'status' });
    const fill = () => {
      const wanted = searchable(query);
      const shown = items.filter((item) => (!onlySaved || item.saved) && searchable(item.title).includes(wanted));
      rack.replaceChildren(...shown.map(createCard));
      nothing.textContent = shown.length > 0 ? '' : query ? `Nenhuma HQ com "${query}".` : 'Nenhuma HQ baixada.';
    };
    fill();
    if (items.length < FILTERS_FROM && !query && !onlySaved) return [rack];

    const search = el('input', {
      class: 'search',
      type: 'search',
      placeholder: 'Buscar por título',
      'aria-label': 'Buscar por título',
      value: query,
      oninput: () => {
        query = search.value.trim();
        fill();
      },
    });
    const savedOnly = el('input', {
      type: 'checkbox',
      checked: onlySaved,
      onchange: () => {
        onlySaved = savedOnly.checked;
        fill();
      },
    });
    const filters = el(
      'div',
      { class: 'filters' },
      search,
      items.some((item) => item.drive) ? el('label', { class: 'check' }, savedOnly, 'Só as baixadas') : null,
    );
    return [filters, rack, nothing];
  }

  function createStorageNote(): HTMLElement | null {
    const saved = items.filter((item) => item.saved);
    if (saved.length === 0) return null;
    const size = formatSize(saved.reduce((sum, item) => sum + item.size, 0));
    return el('p', { class: 'storage' }, `${saved.length === 1 ? '1 HQ ocupa' : `${saved.length} HQs ocupam`} ${size} neste aparelho.`);
  }

  async function render(): Promise<void> {
    try {
      items = await listLibrary();
    } catch {
      content.replaceChildren(
        el('p', { class: 'notice notice-problem' }, 'O navegador bloqueou o armazenamento. Abra a HQteca fora da janela anônima.'),
      );
      return;
    }
    if (destroyed) return;

    const oldUrls = coverUrls;
    coverUrls = [];
    coverObserver.disconnect();
    const current = findContinue(items);
    const storage = createStorageNote();
    content.replaceChildren(
      ...(items.length === 0
        ? [createEmptyRack()]
        : [...(current ? [createContinue(current)] : []), ...createShelf(), ...(storage ? [storage] : [])]),
    );
    oldUrls.forEach((url) => URL.revokeObjectURL(url));
  }

  async function start(): Promise<void> {
    await render();
    folder = await getFolder().catch(() => undefined);
    if (destroyed) return;
    renderDrive();
    if (authStatus() !== 'connected') return;
    if (folder && Date.now() - lastRefresh > REFRESH_MS) await refreshDrive();
    else if (await syncProgress()) await render();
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

  const stopListening = onAuthChange(() => {
    renderDrive();
    void fetchCovers();
  });
  window.addEventListener('online', () => renderDrive(), { signal });
  void start();

  return {
    element,
    destroy() {
      destroyed = true;
      stopListening();
      coverObserver.disconnect();
      listeners.abort();
      coverUrls.forEach((url) => URL.revokeObjectURL(url));
    },
  };
}
