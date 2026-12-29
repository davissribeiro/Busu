import './style.css';
import { APP_IDENTITY, REFERENCE_LINES, REFERENCE_TRIPS } from './config/semob';
import type { TransitBundleStats } from './types/transit';

const app = document.querySelector<HTMLDivElement>('#app');

interface BundleMetaPreview {
  generatedAtIso: string;
  gzipBytes: number;
  stats: TransitBundleStats;
}

function renderShell(meta?: BundleMetaPreview): void {
  if (!app) return;

  const statsSummary = meta
    ? `${meta.stats.totalLines} linhas · ${meta.stats.totalStops} paradas · ${meta.stats.totalSearchEntries} locais offline (${Math.round(meta.gzipBytes / 1024)} KB gzip)`
    : 'Catálogo, grafo local e índice de busca offline do Plano Piloto prontos.';

  app.innerHTML = `
    <main class="shell">
      <header class="header">
        <h1 class="brand">${APP_IDENTITY.appName}</h1>
        <span class="badge">Etapa 2 · Grafo Plano Piloto</span>
      </header>

      <section class="card">
        <h2>Ônibus no Plano Piloto (DF)</h2>
        <p class="muted">${statsSummary}</p>
        <div class="chips" aria-label="Linhas-referência validadas">
          ${REFERENCE_LINES.map((line) => `<span class="chip">${line}</span>`).join('')}
        </div>
      </section>

      <section class="card">
        <h2>Trajetos-referência validados no grafo</h2>
        <ul class="muted" style="margin: 0.5rem 0 0; padding-left: 1.15rem;">
          ${REFERENCE_TRIPS.map((trip) => `<li>${trip.label}</li>`).join('')}
        </ul>
      </section>
    </main>
  `;
}

renderShell();

fetch('./data/plano-piloto-meta.json')
  .then((res) => (res.ok ? (res.json() as Promise<BundleMetaPreview>) : undefined))
  .then((meta) => {
    if (meta?.stats) renderShell(meta);
  })
  .catch(() => {
    // Graceful silent fallback when rendered without static server
  });
