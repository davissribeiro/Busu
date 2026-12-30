import { PLANO_PILOTO_BOUNDS } from '../config/semob.ts';
import type { SavedPlace } from '../types/user.ts';
import { searchOfflineIndex } from './offline-search.ts';
import { findAccessStops, type RoutePoint, type TransitGraphIndex } from './router.ts';
import { isWithinPlanoPilotoBbox, normalizeSearchText } from './semob-normalize.ts';
import { haversineMeters } from '../pipeline/build-plano-piloto.ts';

export type GeocodeSource = 'saved' | 'offline' | 'photon' | 'nominatim' | 'map';

export interface GeocodedPlace extends RoutePoint {
  id: string;
  subtitle: string;
  source: GeocodeSource;
  kind: 'saved' | 'place' | 'quadra' | 'stop' | 'address' | 'map';
  savedKind?: SavedPlace['kind'];
  withinPlanoPiloto: boolean;
  nearestStopMeters: number | null;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface PlaceSearchOptions {
  limit?: number;
  /** When true, queries Photon (and Nominatim fallback) if offline results are scarce or query looks like a specific street/address. */
  allowOnline?: boolean;
  maxWalkMeters?: number;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    name?: string;
    street?: string;
    housenumber?: string;
    district?: string;
    city?: string;
    postcode?: string;
  };
}

interface PhotonResponse {
  features?: PhotonFeature[];
}

interface NominatimItem {
  place_id?: number;
  display_name?: string;
  name?: string;
  lat?: string;
  lon?: string;
  address?: {
    road?: string;
    suburb?: string;
    neighbourhood?: string;
    city?: string;
  };
}

const PHOTON_BASE = 'https://photon.komoot.io';
const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';

function buildPhotonSearchUrl(query: string, limit: number): string {
  const { minLon, minLat, maxLon, maxLat } = PLANO_PILOTO_BOUNDS;
  const params = new URLSearchParams({
    q: `${query}, Brasília`,
    lat: '-15.7938',
    lon: '-47.8825',
    bbox: `${minLon},${minLat},${maxLon},${maxLat}`,
    limit: String(limit),
    lang: 'pt',
  });
  return `${PHOTON_BASE}/api/?${params.toString()}`;
}

function buildNominatimSearchUrl(query: string, limit: number): string {
  const { minLon, minLat, maxLon, maxLat } = PLANO_PILOTO_BOUNDS;
  const params = new URLSearchParams({
    q: `${query}, Brasília, DF`,
    format: 'jsonv2',
    addressdetails: '1',
    bounded: '1',
    viewbox: `${minLon},${maxLat},${maxLon},${minLat}`,
    limit: String(limit),
    'accept-language': 'pt-BR',
  });
  return `${NOMINATIM_BASE}/search?${params.toString()}`;
}

function attachAccessMetadata(
  index: TransitGraphIndex,
  base: Omit<GeocodedPlace, 'stopIds' | 'withinPlanoPiloto' | 'nearestStopMeters'> & {
    stopIds?: readonly number[];
  },
  maxWalkMeters: number,
): GeocodedPlace {
  const access = findAccessStops(
    index,
    { label: base.label, lat: base.lat, lon: base.lon, stopIds: base.stopIds },
    maxWalkMeters,
  );
  const stopIds = access.candidates.slice(0, 4).map((c) => c.stop.id);
  const nearestStopMeters = access.candidates[0]?.walkMeters ?? null;

  return {
    ...base,
    stopIds,
    withinPlanoPiloto: isWithinPlanoPilotoBbox(base.lat, base.lon),
    nearestStopMeters,
  };
}

const SAVED_KIND_ORDER: Record<SavedPlace['kind'], number> = {
  home: 0,
  work: 1,
  favorite: 2,
};

const SAVED_KIND_ALIASES: Record<SavedPlace['kind'], readonly string[]> = {
  home: ['casa', 'home', 'residencia', 'minha casa'],
  work: ['trabalho', 'work', 'escritorio', 'servico', 'meu trabalho'],
  favorite: ['favorito', 'salvo', 'lugar salvo'],
};

/**
 * Matches user saved places (Casa, Trabalho, and custom nicknames) synchronously.
 * When `rawQuery` is empty, returns all saved places ordered by Home, Work, then favorites.
 */
export function searchSavedPlaces(
  index: TransitGraphIndex,
  savedPlaces: readonly SavedPlace[],
  rawQuery: string,
  options: { limit?: number; maxWalkMeters?: number } = {},
): GeocodedPlace[] {
  if (savedPlaces.length === 0) return [];
  const limit = options.limit ?? 6;
  const maxWalkMeters = options.maxWalkMeters ?? 600;
  const normQuery = normalizeSearchText(rawQuery);
  const tokens = normQuery ? normQuery.split(' ').filter(Boolean) : [];

  const scored: Array<{ place: SavedPlace; score: number }> = [];

  for (const place of savedPlaces) {
    const normLabel = normalizeSearchText(place.label);
    const normAddress = normalizeSearchText(place.address ?? '');
    const kindAliases = SAVED_KIND_ALIASES[place.kind];

    if (tokens.length === 0) {
      scored.push({ place, score: 100 - SAVED_KIND_ORDER[place.kind] * 10 });
      continue;
    }

    const haystack = `${normLabel} ${normAddress} ${kindAliases.join(' ')}`;
    const allTokensMatch = tokens.every((tok) => haystack.includes(tok));
    if (!allTokensMatch) continue;

    let score = 50;
    if (normLabel === normQuery || kindAliases.includes(normQuery)) {
      score = 200;
    } else if (normLabel.startsWith(normQuery) || kindAliases.some((a) => a.startsWith(normQuery))) {
      score = 150;
    } else if (normLabel.includes(normQuery)) {
      score = 120;
    } else if (normAddress.includes(normQuery)) {
      score = 90;
    }
    score -= SAVED_KIND_ORDER[place.kind] * 2;
    scored.push({ place, score });
  }

  scored.sort((a, b) => b.score - a.score || SAVED_KIND_ORDER[a.place.kind] - SAVED_KIND_ORDER[b.place.kind]);

  return scored.slice(0, limit).map(({ place }) => {
    const kindTag = place.kind === 'home' ? 'Casa' : place.kind === 'work' ? 'Trabalho' : 'Lugar salvo';
    const subtitle = place.address ? `${kindTag} · ${place.address}` : kindTag;
    return attachAccessMetadata(
      index,
      {
        id: `saved:${place.id}`,
        label: place.label,
        subtitle,
        lat: place.lat,
        lon: place.lon,
        source: 'saved',
        kind: 'saved',
        savedKind: place.kind,
      },
      maxWalkMeters,
    );
  });
}

/**
 * Synchronous, zero-network search over Plano Piloto landmarks, quadras, and stops.
 */
export function searchPlacesOffline(
  index: TransitGraphIndex,
  rawQuery: string,
  options: { limit?: number; maxWalkMeters?: number } = {},
): GeocodedPlace[] {
  const limit = options.limit ?? 8;
  const maxWalkMeters = options.maxWalkMeters ?? 600;

  const entries = searchOfflineIndex(index.bundle.searchIndex, rawQuery, {
    kinds: ['place', 'quadra', 'stop'],
    limit,
  });

  const results: GeocodedPlace[] = [];
  for (const entry of entries) {
    if (typeof entry.lat !== 'number' || typeof entry.lon !== 'number') continue;
    results.push(
      attachAccessMetadata(
        index,
        {
          id: entry.id,
          label: entry.label,
          subtitle: entry.subtitle,
          lat: entry.lat,
          lon: entry.lon,
          stopIds: entry.stopIds,
          source: 'offline',
          kind: entry.kind === 'line' ? 'place' : entry.kind,
        },
        maxWalkMeters,
      ),
    );
  }
  return results;
}

async function fetchOnlinePhoton(
  query: string,
  limit: number,
  timeoutMs: number,
  fetchImpl: FetchLike,
): Promise<Array<{ id: string; label: string; subtitle: string; lat: number; lon: number }>> {
  const res = await fetchImpl(buildPhotonSearchUrl(query, limit), {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as PhotonResponse;
  const out: Array<{ id: string; label: string; subtitle: string; lat: number; lon: number }> = [];

  for (const feat of data.features ?? []) {
    const coords = feat.geometry?.coordinates;
    if (!coords || coords.length < 2) continue;
    const [lon, lat] = coords;
    if (typeof lat !== 'number' || typeof lon !== 'number') continue;
    if (!isWithinPlanoPilotoBbox(lat, lon)) continue;

    const props = feat.properties ?? {};
    const primary = [props.name, props.street, props.housenumber].filter(Boolean).join(', ').trim();
    if (!primary) continue;
    const subtitleParts = [props.district, props.city ?? 'Brasília'].filter(Boolean);
    out.push({
      id: `photon:${props.osm_id ?? `${lat.toFixed(5)},${lon.toFixed(5)}`}`,
      label: props.name || primary,
      subtitle: subtitleParts.join(' · ') || 'Plano Piloto',
      lat: Math.round(lat * 100_000) / 100_000,
      lon: Math.round(lon * 100_000) / 100_000,
    });
  }
  return out;
}

async function fetchOnlineNominatim(
  query: string,
  limit: number,
  timeoutMs: number,
  fetchImpl: FetchLike,
): Promise<Array<{ id: string; label: string; subtitle: string; lat: number; lon: number }>> {
  const res = await fetchImpl(buildNominatimSearchUrl(query, limit), {
    headers: {
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) return [];
  const items = (await res.json()) as NominatimItem[];
  if (!Array.isArray(items)) return [];

  const out: Array<{ id: string; label: string; subtitle: string; lat: number; lon: number }> = [];
  for (const item of items) {
    const lat = Number(item.lat);
    const lon = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !isWithinPlanoPilotoBbox(lat, lon)) {
      continue;
    }
    const label =
      (item.name ?? '').trim() ||
      (item.address?.road ?? '').trim() ||
      (item.display_name ?? '').split(',')[0]?.trim() ||
      '';
    if (!label) continue;
    const subtitle = [item.address?.neighbourhood ?? item.address?.suburb, 'Brasília']
      .filter(Boolean)
      .join(' · ');
    out.push({
      id: `nominatim:${item.place_id ?? `${lat.toFixed(5)},${lon.toFixed(5)}`}`,
      label,
      subtitle: subtitle || 'Plano Piloto',
      lat: Math.round(lat * 100_000) / 100_000,
      lon: Math.round(lon * 100_000) / 100_000,
    });
  }
  return out;
}

/**
 * Offline-first place & address search with optional Photon -> Nominatim online enrichment.
 * Always returns offline matches immediately when `allowOnline` is false or network is unavailable.
 */
export async function searchPlaces(
  index: TransitGraphIndex,
  rawQuery: string,
  options: PlaceSearchOptions = {},
): Promise<GeocodedPlace[]> {
  const query = rawQuery.trim();
  if (!query) return [];

  const limit = options.limit ?? 8;
  const maxWalkMeters = options.maxWalkMeters ?? 600;
  const offline = searchPlacesOffline(index, query, { limit, maxWalkMeters });

  if (!options.allowOnline || query.length < 3) {
    return offline;
  }

  // Skip network call if offline already found an exact high-confidence landmark/quadra match
  const normQuery = normalizeSearchText(query);
  const hasStrongOfflineMatch = offline.some(
    (item) =>
      (item.kind === 'place' || item.kind === 'quadra') &&
      normalizeSearchText(item.label).includes(normQuery),
  );
  if (hasStrongOfflineMatch && offline.length >= 3) {
    return offline;
  }

  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (!fetchImpl) return offline;
  const timeoutMs = options.timeoutMs ?? 4500;

  let onlineRaw: Array<{
    id: string;
    label: string;
    subtitle: string;
    lat: number;
    lon: number;
    source: 'photon' | 'nominatim';
  }> = [];

  try {
    const photonHits = await fetchOnlinePhoton(query, limit, timeoutMs, fetchImpl);
    onlineRaw = photonHits.map((h) => ({ ...h, source: 'photon' as const }));
  } catch {
    // Fall through to Nominatim
  }

  if (onlineRaw.length === 0) {
    try {
      const nomHits = await fetchOnlineNominatim(query, limit, timeoutMs, fetchImpl);
      onlineRaw = nomHits.map((h) => ({ ...h, source: 'nominatim' as const }));
    } catch {
      // Offline / network error: return offline results gracefully
      return offline;
    }
  }

  const merged: GeocodedPlace[] = [...offline];
  for (const hit of onlineRaw) {
    const isNearDuplicate = merged.some(
      (existing) =>
        haversineMeters(existing.lat, existing.lon, hit.lat, hit.lon) <= 120 &&
        normalizeSearchText(existing.label) === normalizeSearchText(hit.label),
    );
    if (isNearDuplicate) continue;

    merged.push(
      attachAccessMetadata(
        index,
        {
          id: hit.id,
          label: hit.label,
          subtitle: hit.subtitle,
          lat: hit.lat,
          lon: hit.lon,
          source: hit.source,
          kind: 'address',
        },
        maxWalkMeters,
      ),
    );
    if (merged.length >= limit) break;
  }

  return merged.slice(0, limit);
}

export interface ResolveMapPointOptions {
  maxWalkMeters?: number;
  allowOnlineReverse?: boolean;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}

/**
 * Resolves a map tap `(lat, lon)` into a routable `GeocodedPlace`:
 * - Works 100% offline using nearest curated landmark/quadra or nearest stop label.
 * - Optionally refines the display label via Photon reverse geocoding when online.
 */
export async function resolveMapPoint(
  index: TransitGraphIndex,
  lat: number,
  lon: number,
  options: ResolveMapPointOptions = {},
): Promise<GeocodedPlace> {
  const maxWalkMeters = options.maxWalkMeters ?? 600;
  const roundedLat = Math.round(lat * 100_000) / 100_000;
  const roundedLon = Math.round(lon * 100_000) / 100_000;

  // Check if tap is very close to a known offline place or quadra (<= 220m)
  let nearestEntry: { label: string; subtitle: string; dist: number } | null = null;
  for (const entry of index.bundle.searchIndex) {
    if (entry.kind !== 'place' && entry.kind !== 'quadra') continue;
    if (typeof entry.lat !== 'number' || typeof entry.lon !== 'number') continue;
    if (Math.abs(entry.lat - lat) > 0.004 || Math.abs(entry.lon - lon) > 0.004) continue;
    const d = haversineMeters(lat, lon, entry.lat, entry.lon);
    if (d <= 220 && (!nearestEntry || d < nearestEntry.dist)) {
      nearestEntry = { label: entry.label, subtitle: entry.subtitle, dist: d };
    }
  }

  const access = findAccessStops(
    index,
    { label: 'Ponto no mapa', lat: roundedLat, lon: roundedLon },
    maxWalkMeters,
  );
  const nearestStop = access.candidates[0];

  let label =
    nearestEntry?.label ??
    (nearestStop ? `Próximo a ${nearestStop.stop.name}` : `Ponto (${roundedLat}, ${roundedLon})`);
  let subtitle =
    nearestEntry?.subtitle ??
    (nearestStop
      ? `Parada mais próxima a ${nearestStop.walkMeters} m`
      : 'Fora do alcance de caminhada no Plano Piloto');

  if (options.allowOnlineReverse && !nearestEntry) {
    const fetchImpl = options.fetchImpl ?? globalThis.fetch;
    if (fetchImpl) {
      try {
        const res = await fetchImpl(
          `${PHOTON_BASE}/reverse?lat=${roundedLat}&lon=${roundedLon}&lang=pt`,
          {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(options.timeoutMs ?? 3500),
          },
        );
        if (res.ok) {
          const data = (await res.json()) as PhotonResponse;
          const props = data.features?.[0]?.properties;
          const revLabel = (props?.name ?? props?.street ?? '').trim();
          if (revLabel) {
            label = revLabel;
            if (props?.district) subtitle = `${props.district} · Brasília`;
          }
        }
      } catch {
        // Keep instant offline label
      }
    }
  }

  return {
    id: `map:${roundedLat},${roundedLon}`,
    label,
    subtitle,
    lat: roundedLat,
    lon: roundedLon,
    stopIds: access.candidates.slice(0, 4).map((c) => c.stop.id),
    source: 'map',
    kind: 'map',
    withinPlanoPiloto: isWithinPlanoPilotoBbox(roundedLat, roundedLon),
    nearestStopMeters: nearestStop?.walkMeters ?? null,
  };
}
