/** Offline-first transit bundle contract produced in Etapa 2 and consumed by Router/UI (Etapas 3–7). */

export type CanonicalDirection = 'IDA' | 'VOLTA' | 'CIRCULAR';
export type ServiceDayType = 'weekday' | 'saturday' | 'sunday';

export interface TransitStop {
  /** Official SEMOB stop code (codParada). */
  id: number;
  name: string;
  ra: string;
  lat: number;
  lon: number;
  shelter?: string;
}

export interface PatternStop {
  stopId: number;
  /** Cumulative distance along the line geometry in meters. */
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
  /** Simplified polyline `[lon, lat]` coordinates for lightweight map rendering. */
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

export interface TransitBundle {
  schemaVersion: 1;
  generatedAtIso: string;
  source: string;
  region: 'plano-piloto';
  stops: TransitStop[];
  lines: TransitLine[];
  patterns: TransitPattern[];
  transfers: FootpathTransfer[];
}
