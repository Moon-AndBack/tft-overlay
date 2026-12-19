import { createRoot } from 'react-dom/client';
import App from './App';
import { PeekWindow, isPeekQuery } from './shell/PeekWindow';
import { TrayMenu, isTrayMenuQuery } from './shell/TrayMenu';
import './styles/index.css';

const peekEntry = isPeekQuery(window.location.search);
const trayMenuEntry = !peekEntry && isTrayMenuQuery(window.location.search);
if (peekEntry) document.documentElement.classList.add('is-peek-window');
if (trayMenuEntry) document.documentElement.classList.add('is-tray-menu');

createRoot(document.getElementById('root')!).render(
  peekEntry ? <PeekWindow /> : trayMenuEntry ? <TrayMenu /> : <App />,
);
