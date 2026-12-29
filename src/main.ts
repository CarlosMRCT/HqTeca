import '@fontsource/bowlby-one/latin-400.css';
import '@fontsource-variable/sofia-sans-semi-condensed/wght.css';
import './ui/styles.css';
import { finishSignIn } from './data/google-auth';
import { createLibraryScreen, type Screen } from './ui/library-screen';
import { createReaderScreen } from './ui/reader-screen';
import { comicIdFrom } from './ui/routes';
import { setUpUpdates } from './ui/update-notice';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('Missing #app element');

/** Answer of the Google page, shown once by the first library screen. */
let signIn = finishSignIn();
let screen: Screen | undefined;
let cameFromLibrary = false;

/** Leaves the reader the same way as the back button, so the history does not grow. */
function closeReader(): void {
  if (cameFromLibrary) history.back();
  else location.replace('#');
}

function showScreen(): void {
  const id = comicIdFrom(location.hash);
  const wasOpen = screen !== undefined;
  screen?.destroy();
  cameFromLibrary = id !== undefined && wasOpen;
  if (id === undefined) {
    screen = createLibraryScreen(signIn);
    signIn = undefined;
  } else {
    screen = createReaderScreen(id, closeReader);
  }
  app!.replaceChildren(screen.element);
}

window.addEventListener('hashchange', showScreen);
showScreen();
setUpUpdates();
