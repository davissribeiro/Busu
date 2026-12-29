import { createTransitGraphIndex, type TransitGraphIndex } from './router.ts';
import type { TransitBundle } from '../types/transit.ts';

const BUNDLE_RELATIVE_URL = './data/plano-piloto.json';
const CACHE_NAME = 'busu-transit-v1';

export interface LoadedTransitData {
  bundle: TransitBundle;
  graph: TransitGraphIndex;
  loadedFromCache: boolean;
}

/**
 * Loads `./data/plano-piloto.json` using relative paths (GitHub Pages + Capacitor compatible)
 * with Cache API fallback so the app opens reliably offline after the first load.
 */
export async function loadTransitBundle(): Promise<LoadedTransitData> {
  let bundle: TransitBundle | null = null;
  let loadedFromCache = false;

  try {
    const res = await fetch(BUNDLE_RELATIVE_URL, { cache: 'default' });
    if (res.ok) {
      const cloned = res.clone();
      bundle = (await res.json()) as TransitBundle;
      if (typeof caches !== 'undefined') {
        caches
          .open(CACHE_NAME)
          .then((cache) => cache.put(BUNDLE_RELATIVE_URL, cloned))
          .catch(() => {});
      }
    }
  } catch {
    // Fall back to Cache API below
  }

  if (!bundle && typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(BUNDLE_RELATIVE_URL);
      if (cached) {
        bundle = (await cached.json()) as TransitBundle;
        loadedFromCache = true;
      }
    } catch {
      // Ignore cache read failure
    }
  }

  if (!bundle || bundle.schemaVersion !== 1 || !Array.isArray(bundle.patterns)) {
    throw new Error('Não foi possível carregar o pacote offline de dados do Plano Piloto.');
  }

  return {
    bundle,
    graph: createTransitGraphIndex(bundle),
    loadedFromCache,
  };
}
