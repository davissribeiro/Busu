import { Capacitor } from '@capacitor/core';
import { createTransitGraphIndex, type TransitGraphIndex } from './router.ts';
import type { TransitBundle } from '../types/transit.ts';

export const BUNDLE_RELATIVE_URL = './data/plano-piloto.json';
export const BUNDLE_CACHE_VERSION = '2';
export const TRANSIT_CACHE_NAME = 'busu-transit-v2';
export const SHELL_CACHE_PREFIX = 'busu-shell-';
export const TRANSIT_CACHE_PREFIX = 'busu-transit-';
export const CURRENT_SHELL_CACHE_NAME = 'busu-shell-v4';

export interface LoadedTransitData {
  bundle: TransitBundle;
  graph: TransitGraphIndex;
  loadedFromCache: boolean;
}

export interface LoadTransitBundleOptions {
  isNative?: boolean;
  fetchFn?: typeof fetch;
  cacheStorage?: CacheStorage;
}

/**
 * Deletes legacy `busu-transit-*` caches (such as `busu-transit-v1` from v0.1.0/v0.2.0).
 * Returns true if any legacy transit or pre-v4 shell cache was detected.
 */
export async function cleanupLegacyTransitCaches(
  cacheStorage?: CacheStorage,
  options?: { deleteAllShellCaches?: boolean; deleteCurrentTransitCache?: boolean },
): Promise<boolean> {
  if (!cacheStorage) return false;

  let detectedLegacy = false;
  try {
    const keys = await cacheStorage.keys();
    const deletions: Promise<boolean>[] = [];

    for (const key of keys) {
      const isLegacyTransit =
        key.startsWith(TRANSIT_CACHE_PREFIX) &&
        (options?.deleteCurrentTransitCache || key !== TRANSIT_CACHE_NAME);
      const isLegacyShell =
        key.startsWith(SHELL_CACHE_PREFIX) &&
        (options?.deleteAllShellCaches || key !== CURRENT_SHELL_CACHE_NAME);

      if (isLegacyTransit || isLegacyShell) {
        detectedLegacy = true;
      }

      if (isLegacyTransit || (options?.deleteAllShellCaches && isLegacyShell)) {
        deletions.push(cacheStorage.delete(key));
      }
    }

    if (deletions.length > 0) {
      await Promise.all(deletions);
    }
  } catch {
    // Non-fatal in restricted environments
  }

  return detectedLegacy;
}

function getDefaultCacheStorage(): CacheStorage | undefined {
  return typeof caches !== 'undefined' ? caches : undefined;
}

function getCacheBustUrl(): string {
  return `${BUNDLE_RELATIVE_URL}?v=${BUNDLE_CACHE_VERSION}`;
}

/**
 * Loads `./data/plano-piloto.json` using relative paths (GitHub Pages + Capacitor compatible).
 *
 * - Native Android (Capacitor): reads directly from the bundled APK assets using `no-store` and
 *   a `?v=` cache-busting query so a still-controlling v0.1.0/v0.2.0 Service Worker on the first
 *   boot after updating cannot serve stale `busu-transit-v1` stops.
 * - Web: uses network-first (`no-cache`) with `busu-transit-v2` fallback for offline use, and
 *   bypasses any legacy `busu-transit-v1` / pre-v4 shell cache on upgrade boots.
 */
export async function loadTransitBundle(
  options?: LoadTransitBundleOptions,
): Promise<LoadedTransitData> {
  const isNative = options?.isNative ?? Capacitor.isNativePlatform();
  const fetchFn = options?.fetchFn ?? fetch;
  const cacheStorage = options?.cacheStorage ?? getDefaultCacheStorage();

  const hadLegacyCache = await cleanupLegacyTransitCaches(cacheStorage, {
    deleteAllShellCaches: isNative,
    deleteCurrentTransitCache: isNative,
  });

  let bundle: TransitBundle | null = null;
  let loadedFromCache = false;

  const primaryUrl = isNative || hadLegacyCache ? getCacheBustUrl() : BUNDLE_RELATIVE_URL;
  const fetchCacheMode: RequestCache = isNative ? 'no-store' : 'no-cache';

  const tryFetch = async (url: string): Promise<TransitBundle | null> => {
    const res = await fetchFn(url, { cache: fetchCacheMode });
    if (!res.ok) return null;
    const cloned = !isNative && cacheStorage ? res.clone() : null;
    const parsed = (await res.json()) as TransitBundle;
    if (cloned && cacheStorage) {
      cacheStorage
        .open(TRANSIT_CACHE_NAME)
        .then((cache) => cache.put(BUNDLE_RELATIVE_URL, cloned))
        .catch(() => {});
    }
    return parsed;
  };

  try {
    bundle = await tryFetch(primaryUrl);
  } catch {
    // Try fallback URL / cache below
  }

  if (!bundle && primaryUrl !== BUNDLE_RELATIVE_URL) {
    try {
      bundle = await tryFetch(BUNDLE_RELATIVE_URL);
    } catch {
      // Fall back to Cache API below
    }
  }

  if (!bundle && cacheStorage && !isNative) {
    try {
      const cache = await cacheStorage.open(TRANSIT_CACHE_NAME);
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
