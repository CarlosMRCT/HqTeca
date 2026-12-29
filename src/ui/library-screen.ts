export function createLibraryScreen(): DocumentFragment {
  const header = document.createElement('header');
  const title = document.createElement('h1');
  title.textContent = 'Gibiteca';
  header.append(title);

  const main = document.createElement('main');
  const emptyTitle = document.createElement('h2');
  emptyTitle.textContent = 'Sua biblioteca está vazia';
  const emptyText = document.createElement('p');
  emptyText.textContent = 'A abertura de arquivos CBZ ainda não está disponível nesta versão.';
  // No action yet: opening files comes with the reader.
  const openButton = document.createElement('button');
  openButton.type = 'button';
  openButton.textContent = 'Abrir arquivo';
  main.append(emptyTitle, emptyText, openButton);

  const screen = document.createDocumentFragment();
  screen.append(header, main);
  return screen;
}
