import './ui/styles.css';
import { createLibraryScreen } from './ui/library-screen';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('Missing #app element');

app.replaceChildren(createLibraryScreen());
