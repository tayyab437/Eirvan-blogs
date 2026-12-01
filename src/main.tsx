import { createRoot, hydrateRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Mount React application - use hydrateRoot when prerendered DOM exists to prevent wiping out LCP element
const rootEl = document.getElementById('root');
if (rootEl) {
  if (rootEl.hasAttribute('data-react-ssr') && rootEl.hasChildNodes() && rootEl.querySelector('header, main')) {
    hydrateRoot(rootEl, <App />);
  } else {
    createRoot(rootEl).render(<App />);
  }
}

// Register Service Worker after initial paint to avoid blocking FCP/LCP
window.addEventListener('load', () => {
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then(registration => {
        registration.update().catch(() => {});
      })
      .catch(() => {});
  }
});
