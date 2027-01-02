import './style.css';
import { Capacitor } from '@capacitor/core';
import {
  cleanupLegacyTransitCaches,
  loadTransitBundle,
} from './core/transit-loader.ts';
import { BusuApp } from './ui/app.ts';
import { renderIcon } from './ui/icons.ts';

async function prepareRuntimeForFreshData(isNative: boolean): Promise<void> {
  if (!isNative) return;

  if ('serviceWorker' in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.unregister().catch(() => false)));
    } catch {
      // Non-fatal in restricted WebView environments
    }
  }

  if (typeof caches !== 'undefined') {
    await cleanupLegacyTransitCaches(caches, {
      deleteAllShellCaches: true,
      deleteCurrentTransitCache: true,
    });
  }
}

const isNative = Capacitor.isNativePlatform();
const root = document.querySelector<HTMLDivElement>('#app');

if (root) {
  root.innerHTML = `
    <main class="main-content" style="max-width:440px;margin:3rem auto;text-align:center;">
      <section class="card" style="display:flex;flex-direction:column;align-items:center;gap:0.45rem;padding:1.5rem 1.25rem;">
        <span class="brand-logo" aria-hidden="true">${renderIcon('brandMark', 36)}</span>
        <h1 class="brand">Busu</h1>
        <p class="small muted" style="margin:0;">Carregando catálogo e grafo do Plano Piloto…</p>
      </section>
    </main>
  `;

  prepareRuntimeForFreshData(isNative)
    .then(() => loadTransitBundle({ isNative }))
    .then(({ graph, loadedFromCache }) => {
      new BusuApp({ root, graph, loadedFromCache });
    })
    .catch((err) => {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido';
      root.innerHTML = `
        <main class="main-content" style="max-width:440px;margin:3rem auto;">
          <section class="card">
            <h1 class="brand">Busu</h1>
            <div class="alert error" style="margin-top:0.75rem;">${renderIcon('alert', 16)}<span>${msg}</span></div>
          </section>
        </main>
      `;
    });
}

// Register relative-path offline Service Worker on Web only (never inside Capacitor Android APK)
if (!isNative && 'serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {
        // Non-fatal in restricted or dev environments
      });
  });
}
