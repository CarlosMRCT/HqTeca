import { listFolders, type DriveFolder } from '../data/drive';
import { el } from './dom';

const ROOT: DriveFolder = { id: 'root', name: 'Meu Drive' };

/** Lets the owner walk through the Drive folders. Resolves to undefined when canceled. */
export function pickFolder(parent: HTMLElement): Promise<DriveFolder | undefined> {
  return new Promise((resolve) => {
    let chosen: DriveFolder | undefined;
    const path = [ROOT];
    const heading = el('h2');
    const list = el('div', { class: 'options folder-list' });
    const useButton = el(
      'button',
      {
        class: 'button',
        type: 'button',
        onclick: () => {
          chosen = path.at(-1);
          dialog.close();
        },
      },
      'Usar esta pasta',
    );
    const dialog = el(
      'dialog',
      {
        class: 'dialog',
        onclose: () => {
          dialog.remove();
          resolve(chosen);
        },
      },
      heading,
      el('p', {}, 'A HQteca mostra os CBZ desta pasta e das pastas dentro dela.'),
      list,
      el(
        'div',
        { class: 'dialog-actions' },
        el('button', { class: 'button-plain', type: 'button', onclick: () => dialog.close() }, 'Cancelar'),
        useButton,
      ),
    );

    async function show(): Promise<void> {
      const folder = path.at(-1)!;
      heading.textContent = folder.name;
      // The whole Drive is a slow and unlikely choice.
      useButton.disabled = folder.id === ROOT.id;
      list.replaceChildren(el('p', { class: 'folder-note', role: 'status' }, 'Carregando pastas'));

      let rows: HTMLElement[];
      try {
        const folders = await listFolders(folder.id);
        rows = folders.map((child) =>
          el(
            'button',
            {
              class: 'option',
              type: 'button',
              onclick: () => {
                path.push(child);
                void show();
              },
            },
            child.name,
          ),
        );
        if (rows.length === 0) rows = [el('p', { class: 'folder-note' }, 'Não há pastas aqui dentro.')];
      } catch (error) {
        rows = [
          el('p', { class: 'folder-note', role: 'alert' }, error instanceof Error ? error.message : 'As pastas não carregaram.'),
          el('button', { class: 'option', type: 'button', onclick: () => void show() }, 'Tentar de novo'),
        ];
      }
      if (path.at(-1) !== folder) return;
      if (path.length > 1) {
        const up = path.at(-2)!;
        rows.unshift(
          el(
            'button',
            {
              class: 'option option-up',
              type: 'button',
              onclick: () => {
                path.pop();
                void show();
              },
            },
            `Voltar para ${up.name}`,
          ),
        );
      }
      list.replaceChildren(...rows);
    }

    parent.append(dialog);
    dialog.showModal();
    void show();
  });
}
