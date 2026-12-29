/** Offline-first transit bundle contract produced in Etapa 2 and consumed by Router/UI (Etapas 3–7). */

export type CanonicalDirection = 'IDA' | 'VOLTA' | 'CIRCULAR';
export type ServiceDayType = 'weekday' | 'saturday' | 'sunday';
export type SearchEntryKind = 'place' | 'quadra' | 'stop' | 'line';

export interface TransitStop {
  /** Official SEMOB stop code (codParada) or synthesized Plano Piloto terminal ID (90001..90003). */
  id: number;
  name: string;
  ra: string;
  lat: number;
  lon: number;
  shelter?: string;
  isTerminal?: boolean;
}

export interface PatternStop {
  stopId: number;
  /** Cumulative distance along the full line geometry in meters (from origin terminal). */
  distMeters: number;
  /** Estimated scheduled offset in minutes from terminal departure. */
  offsetMin: number;
}

export interface TransitPattern {
  /** Unique pattern key: `${lineNumber}:${direction}` */
  id: string;
  lineNumber: string;
  direction: CanonicalDirection;
  durationMin: number;
  lengthMeters: number;
  stops: PatternStop[];
  /** Departure times in minutes since midnight (0..1439) per day type. */
  departures: Record<ServiceDayType, number[]>;
  /** Simplified polyline `[lon, lat]` coordinates for lightweight map rendering and GPS projection. */
  shape: Array<[number, number]>;
}

export interface TransitLine {
  number: string;
  name: string;
  fareBrl: number;
  operators: string[];
  directions: CanonicalDirection[];
}

export interface FootpathTransfer {
  fromStopId: number;
  toStopId: number;
  walkMeters: number;
  walkMin: number;
}

export interface OfflineSearchEntry {
  /** Unique entry ID (e.g. "place:min-comunicacoes", "quadra:sqn-411", "stop:7369", "line:116.1"). */
  id: string;
  kind: SearchEntryKind;
  label: string;
  subtitle: string;
  /** Normalized lowercase ASCII tokens for fast accent-insensitive offline matching. */
  tokens: string;
  lat?: number;
  lon?: number;
  /** Precomputed closest Plano Piloto stop IDs for instant route lookup. */
  stopIds?: number[];
  /** Populated when `kind === 'line'`. */
  lineNumber?: string;
}

export interface TransitBundleStats {
  totalStops: number;
  totalLines: number;
  totalPatterns: number;
  totalTransfers: number;
  totalSearchEntries: number;
}

export interface TransitBundle {
  schemaVersion: 1;
  generatedAtIso: string;
  source: string;
  region: 'plano-piloto';
  stats: TransitBundleStats;
  stops: TransitStop[];
  lines: TransitLine[];
  patterns: TransitPattern[];
  transfers: FootpathTransfer[];
  searchIndex: OfflineSearchEntry[];
}
