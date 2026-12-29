import { CbzError } from '../core/cbz';
import { DriveError, OfflineError, createDownload } from '../data/drive';
import { AuthExpiredError, ConnectError, authStatus, connect, prepareSignIn } from '../data/google-auth';
import { saveDownload, type ComicRecord } from '../data/library';
import { el } from './dom';
import { formatSize } from './format';

function isQuotaError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'QuotaExceededError';
}

function describe(error: unknown): string {
  if (error instanceof AuthExpiredError) return 'Para baixar, conecte de novo ao Google Drive.';
  if (error instanceof CbzError || error instanceof OfflineError || error instanceof DriveError || error instanceof ConnectError) {
    return error.message;
  }
  if (isQuotaError(error)) return 'Não há espaço livre neste aparelho. Remova uma HQ baixada e tente de novo.';
  return 'O download não terminou. Tente de novo.';
}

/** Downloads a Drive comic and calls onDone when it is saved on the device. */
export function createDownloadPanel(
  record: ComicRecord,
  onDone: () => void,
  onCancel: () => void,
): { element: HTMLElement; destroy(): void } {
  const controller = new AbortController();
  const download = createDownload(record.drive!.fileId, record.size);

  const bar = el('progress', { class: 'download-bar', max: String(record.size), value: '0', 'aria-label': 'Download' });
  const message = el('p', { role: 'status' });
  const actions = el('div', { class: 'panel-actions' });
  const element = el('div', { class: 'reader-panel' }, message, bar, actions);

  const cancelButton = () => el('button', { class: 'button-plain', type: 'button', onclick: onCancel }, 'Cancelar');

  function showError(error: unknown): void {
    message.textContent = describe(error);
    const needsSignIn = error instanceof AuthExpiredError || error instanceof ConnectError;
    if (needsSignIn) void prepareSignIn().catch(() => undefined);
    const retry = async () => {
      try {
        if (authStatus() !== 'connected') await connect();
      } catch (reason) {
        if (!controller.signal.aborted) showError(reason);
        return;
      }
      if (!controller.signal.aborted) void start();
    };
    actions.replaceChildren(
      cancelButton(),
      el('button', { class: 'button', type: 'button', onclick: () => void retry() }, needsSignIn ? 'Reconectar' : 'Tentar de novo'),
    );
  }

  async function start(): Promise<void> {
    actions.replaceChildren(cancelButton());
    message.textContent = `Baixando ${formatSize(record.size)}`;
    try {
      const { quota, usage } = (await navigator.storage?.estimate?.()) ?? {};
      if (quota !== undefined && usage !== undefined && quota - usage < record.size) {
        throw new DOMException('No space', 'QuotaExceededError');
      }
      const file = await download.run(controller.signal, (received) => {
        bar.value = received;
        message.textContent = `Baixando ${formatSize(received)} de ${formatSize(record.size)}`;
      });
      message.textContent = 'Guardando neste aparelho';
      await saveDownload(record, file);
      void navigator.storage?.persist?.().catch(() => undefined);
      if (!controller.signal.aborted) onDone();
    } catch (error) {
      if (!controller.signal.aborted) showError(error);
    }
  }

  void start();
  return { element, destroy: () => controller.abort() };
}
