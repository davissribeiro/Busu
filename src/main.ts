import './style.css';
import { APP_IDENTITY, REFERENCE_LINES, REFERENCE_TRIPS } from './config/semob';

const app = document.querySelector<HTMLDivElement>('#app');

if (app) {
  app.innerHTML = `
    <main class="shell">
      <header class="header">
        <h1 class="brand">${APP_IDENTITY.appName}</h1>
        <span class="badge">Etapa 1 · Arquitetura base</span>
      </header>

      <section class="card">
        <h2>Ônibus no Plano Piloto (DF)</h2>
        <p class="muted">
          Base offline-first inicializada (Vite + TypeScript + Capacitor). Catálogo, grafo local e GPS ao vivo entram nas próximas etapas.
        </p>
        <div class="chips" aria-label="Linhas-referência validadas">
          ${REFERENCE_LINES.map((line) => `<span class="chip">${line}</span>`).join('')}
        </div>
      </section>

      <section class="card">
        <h2>Trajetos-referência da v1</h2>
        <ul class="muted" style="margin: 0.5rem 0 0; padding-left: 1.15rem;">
          ${REFERENCE_TRIPS.map((trip) => `<li>${trip.label}</li>`).join('')}
        </ul>
      </section>
    </main>
  `;
}
