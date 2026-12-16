import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import '@fontsource-variable/archivo/wdth.css';
import './estilo.css';
import { ler, aplicar } from './ajustes/ajustes.js';

aplicar(ler());

createRoot(document.getElementById('raiz')).render(<App />);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
