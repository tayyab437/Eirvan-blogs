import { createRoot, hydrateRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { loadArticleView } from './utils/articleViewLoader';
import { loadToolsPage } from './utils/toolsPageLoader';
import { loadProductsView } from './utils/productsViewLoader';
import { loadProductDetailView } from './utils/productDetailViewLoader';

async function mountApp() {
  if (typeof window !== 'undefined') {
    if (/^\/articles?(?:\/|$)/i.test(window.location.pathname)) {
      try {
        await loadArticleView();
      } catch {
        // App handles retry/fallback if dynamic chunk load fails transiently
      }
    } else if (/^\/tools(?:\/|$)/i.test(window.location.pathname)) {
      try {
        await loadToolsPage();
      } catch {
        // App handles retry/fallback if dynamic chunk load fails transiently
      }
    } else if (/^\/(?:store|products)\/?$/i.test(window.location.pathname)) {
      try {
        await loadProductsView();
      } catch {
        // App handles retry/fallback if dynamic chunk load fails transiently
      }
    } else if (/^\/(?:store|product)\/(?!affiliate\/)([^/]+)\/?$/i.test(window.location.pathname)) {
      try {
        await loadProductDetailView();
      } catch {
        // App handles retry/fallback if dynamic chunk load fails transiently
      }
    }
  }

  // Mount React application - use hydrateRoot when prerendered DOM exists to prevent wiping out LCP element
  const rootEl = document.getElementById('root');
  if (rootEl) {
    if (rootEl.hasAttribute('data-react-ssr') && rootEl.hasChildNodes() && rootEl.querySelector('header, main')) {
      hydrateRoot(rootEl, <App />);
    } else {
      createRoot(rootEl).render(<App />);
    }
  }
}

void mountApp();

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
