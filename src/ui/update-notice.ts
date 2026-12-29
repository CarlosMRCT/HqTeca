import { registerSW } from 'virtual:pwa-register';
import { el } from './dom';

/** Offers a new version without reloading by itself, which would interrupt the reading. */
export function setUpUpdates(): void {
  const update = registerSW({
    onNeedRefresh() {
      const notice = el(
        'div',
        { class: 'update-notice', role: 'status' },
        el('p', {}, 'Há uma versão nova da Gibiteca.'),
        el('button', { class: 'button-plain', type: 'button', onclick: () => notice.remove() }, 'Depois'),
        el('button', { class: 'button', type: 'button', onclick: () => void update(true) }, 'Atualizar'),
      );
      document.body.append(notice);
    },
  });
}
