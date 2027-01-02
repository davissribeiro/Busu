import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  BUNDLE_CACHE_VERSION,
  BUNDLE_RELATIVE_URL,
  CURRENT_SHELL_CACHE_NAME,
  TRANSIT_CACHE_NAME,
  cleanupLegacyTransitCaches,
  loadTransitBundle,
} from '../src/core/transit-loader.ts';
import type { TransitBundle } from '../src/types/transit.ts';

function makeBundle(totalStops: number): TransitBundle {
  return {
    schemaVersion: 1,
    generatedAtIso: '2026-12-30T14:11:16.437Z',
    source: 'https://dados.semob.df.gov.br',
    region: 'plano-piloto',
    stats: {
      totalStops,
      totalLines: 1,
      totalPatterns: 1,
      totalTransfers: 0,
      totalSearchEntries: 0,
    },
    stops: [
      { id: 8022, name: 'Via S1 — Esplanada', ra: 'Plano Piloto', lat: -15.79805, lon: -47.8733 },
    ],
    lines: [
      {
        number: '0.011',
        name: 'Circular Plano Piloto',
        fareBrl: 5.5,
        operators: ['PIRACICABANA'],
        directions: ['CIRCULAR'],
      },
    ],
    patterns: [
      {
        id: '0.011:CIRCULAR',
        lineNumber: '0.011',
        direction: 'CIRCULAR',
        durationMin: 30,
        lengthMeters: 5000,
        stops: [{ stopId: 8022, distMeters: 0, offsetMin: 0 }],
        departures: { weekday: [360], saturday: [360], sunday: [360] },
        shape: [[-47.8733, -15.79805]],
      },
    ],
    transfers: [],
    searchIndex: [],
  };
}

function createMemoryCacheStorage(initial: Record<string, Record<string, string>> = {}) {
  const stores = new Map<string, Map<string, string>>();
  for (const [cacheName, entries] of Object.entries(initial)) {
    stores.set(cacheName, new Map(Object.entries(entries)));
  }

  const getOrCreate = (name: string) => {
    let store = stores.get(name);
    if (!store) {
      store = new Map<string, string>();
      stores.set(name, store);
    }
    return store;
  };

  const cacheStorage = {
    async keys() {
      return [...stores.keys()];
    },
    async delete(name: string) {
      return stores.delete(name);
    },
    async open(name: string) {
      const store = getOrCreate(name);
      return {
        async match(req: RequestInfo | URL) {
          const key = typeof req === 'string' ? req : req instanceof URL ? req.toString() : req.url;
          const body = store.get(key);
          if (body === undefined) return undefined;
          return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
        },
        async put(req: RequestInfo | URL, res: Response) {
          const key = typeof req === 'string' ? req : req instanceof URL ? req.toString() : req.url;
          store.set(key, await res.text());
        },
      };
    },
  } as unknown as CacheStorage;

  return { cacheStorage, stores };
}

describe('Service Worker & Cache invalidation (v0.3.0)', () => {
  it('public/sw.js deletes legacy v1/v2 caches, bumps to shell-v5 / transit-v3, and uses network-first for /data/*.json', () => {
    const sw = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf-8');

    expect(CURRENT_SHELL_CACHE_NAME).toBe('busu-shell-v5');
    expect(TRANSIT_CACHE_NAME).toBe('busu-transit-v3');
    expect(BUNDLE_CACHE_VERSION).toBe('3');
    expect(sw).toContain(`const CACHE_NAME = '${CURRENT_SHELL_CACHE_NAME}'`);
    expect(sw).toContain(`const TRANSIT_CACHE_NAME = '${TRANSIT_CACHE_NAME}'`);
    expect(sw).not.toContain('busu-transit-v1');
    expect(sw).not.toContain('busu-transit-v2');
    expect(sw).not.toContain('busu-shell-v3');
    expect(sw).not.toContain('busu-shell-v4');
    expect(sw).toContain("url.pathname.includes('/data/') && url.pathname.endsWith('.json')");
    expect(sw).toContain("fetch(req.url, { cache: 'no-cache' })");
    expect(sw).not.toMatch(/caches\.match\s*\(\s*req\s*\)/);
  });

  it('src/main.ts unregisters Service Workers on native Capacitor and never registers sw.js there', () => {
    const mainSrc = readFileSync(resolve(process.cwd(), 'src/main.ts'), 'utf-8');

    expect(mainSrc).toContain('Capacitor.isNativePlatform()');
    expect(mainSrc).toContain('getRegistrations()');
    expect(mainSrc).toContain('unregister()');
    expect(mainSrc).toContain('!isNative && \'serviceWorker\' in navigator');
    expect(mainSrc).toContain('loadTransitBundle({ isNative })');
  });

  it('cleanupLegacyTransitCaches deletes busu-transit-v1 and busu-transit-v2 and detects pre-v5 shell caches', async () => {
    const { cacheStorage, stores } = createMemoryCacheStorage({
      'busu-transit-v1': { [BUNDLE_RELATIVE_URL]: JSON.stringify(makeBundle(307)) },
      'busu-transit-v2': { [BUNDLE_RELATIVE_URL]: JSON.stringify(makeBundle(365)) },
      'busu-shell-v4': { './': '<html></html>' },
      [TRANSIT_CACHE_NAME]: { [BUNDLE_RELATIVE_URL]: JSON.stringify(makeBundle(758)) },
    });

    const detected = await cleanupLegacyTransitCaches(cacheStorage);
    expect(detected).toBe(true);
    expect(stores.has('busu-transit-v1')).toBe(false);
    expect(stores.has('busu-transit-v2')).toBe(false);
    expect(stores.has(TRANSIT_CACHE_NAME)).toBe(true);
    // On Web, sw.js cleans up old shell caches; loader leaves shell cache deletion to SW unless native
    expect(stores.has('busu-shell-v4')).toBe(true);
  });

  it('on native Android, purges all old caches and fetches with ?v=3 and no-store without re-caching', async () => {
    const { cacheStorage, stores } = createMemoryCacheStorage({
      'busu-transit-v1': { [BUNDLE_RELATIVE_URL]: JSON.stringify(makeBundle(307)) },
      'busu-transit-v2': { [BUNDLE_RELATIVE_URL]: JSON.stringify(makeBundle(365)) },
      'busu-shell-v4': { [BUNDLE_RELATIVE_URL]: JSON.stringify(makeBundle(365)) },
      [TRANSIT_CACHE_NAME]: { [BUNDLE_RELATIVE_URL]: JSON.stringify(makeBundle(365)) },
    });

    const freshBundle = makeBundle(758);
    const fetchFn = vi.fn(async () => new Response(JSON.stringify(freshBundle), { status: 200 }));

    const result = await loadTransitBundle({ isNative: true, fetchFn, cacheStorage });

    expect(stores.size).toBe(0);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledWith(`${BUNDLE_RELATIVE_URL}?v=${BUNDLE_CACHE_VERSION}`, {
      cache: 'no-store',
    });
    expect(result.loadedFromCache).toBe(false);
    expect(result.bundle.stats.totalStops).toBe(758);
  });

  it('on native Android, falls back to plain bundle URL if ?v= query request fails', async () => {
    const freshBundle = makeBundle(758);
    const fetchFn = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes('?v=')) {
        return new Response('Not found', { status: 404 });
      }
      return new Response(JSON.stringify(freshBundle), { status: 200 });
    });

    const result = await loadTransitBundle({ isNative: true, fetchFn });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(result.bundle.stats.totalStops).toBe(758);
  });

  it('on Web upgrade boot with legacy busu-transit-v2, bypasses stale SW with ?v=3 and stores fresh copy in v3 cache', async () => {
    const { cacheStorage, stores } = createMemoryCacheStorage({
      'busu-transit-v2': { [BUNDLE_RELATIVE_URL]: JSON.stringify(makeBundle(365)) },
    });

    const freshBundle = makeBundle(758);
    const fetchFn = vi.fn(async () => new Response(JSON.stringify(freshBundle), { status: 200 }));

    const result = await loadTransitBundle({ isNative: false, fetchFn, cacheStorage });

    expect(stores.has('busu-transit-v2')).toBe(false);
    expect(fetchFn).toHaveBeenCalledWith(`${BUNDLE_RELATIVE_URL}?v=${BUNDLE_CACHE_VERSION}`, {
      cache: 'no-cache',
    });
    expect(result.bundle.stats.totalStops).toBe(758);
    expect(result.loadedFromCache).toBe(false);
    await vi.waitFor(() => {
      expect(stores.get(TRANSIT_CACHE_NAME)?.has(BUNDLE_RELATIVE_URL)).toBe(true);
    });
  });

  it('on Web offline, falls back to busu-transit-v3 and never serves deleted busu-transit-v2', async () => {
    const { cacheStorage, stores } = createMemoryCacheStorage({
      'busu-transit-v2': { [BUNDLE_RELATIVE_URL]: JSON.stringify(makeBundle(365)) },
      [TRANSIT_CACHE_NAME]: { [BUNDLE_RELATIVE_URL]: JSON.stringify(makeBundle(758)) },
    });

    const fetchFn = vi.fn(async () => {
      throw new Error('offline');
    });

    const result = await loadTransitBundle({ isNative: false, fetchFn, cacheStorage });
    expect(stores.has('busu-transit-v2')).toBe(false);
    expect(result.loadedFromCache).toBe(true);
    expect(result.bundle.stats.totalStops).toBe(758);
  });

  it('on Web without legacy caches, fetches canonical URL with no-cache', async () => {
    const { cacheStorage } = createMemoryCacheStorage({});
    const freshBundle = makeBundle(758);
    const fetchFn = vi.fn(async () => new Response(JSON.stringify(freshBundle), { status: 200 }));

    const result = await loadTransitBundle({ isNative: false, fetchFn, cacheStorage });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledWith(BUNDLE_RELATIVE_URL, { cache: 'no-cache' });
    expect(result.bundle.stats.totalStops).toBe(758);
  });
});
