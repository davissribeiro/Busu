import { formatSignalAgeLabel } from './gps-client.ts';
import type { SnappedLiveBus } from './realtime-router.ts';
import type { NormalizedLiveBus } from '../types/semob.ts';
import type { TransitPattern, TransitStop } from '../types/transit.ts';

export type LatLngTuple = [number, number];

const REF_LAT_RAD = (-15.79 * Math.PI) / 180;
const METERS_PER_DEG_LAT = 110_540;
const METERS_PER_DEG_LON = 111_320 * Math.cos(REF_LAT_RAD);

/**
 * Computes planar Euclidean distance (m) at Plano Piloto latitude between two `[lon, lat]` points.
 */
function distLonLatMeters(a: readonly [number, number], b: readonly [number, number]): number {
  const dx = (b[0] - a[0]) * METERS_PER_DEG_LON;
  const dy = (b[1] - a[1]) * METERS_PER_DEG_LAT;
  return Math.hypot(dx, dy);
}

/**
 * Converts a pattern's `[lon, lat]` polyline into Leaflet `[lat, lon]` tuples.
 */
export function patternShapeToLatLngs(pattern: TransitPattern): LatLngTuple[] {
  const out: LatLngTuple[] = [];
  for (const pt of pattern.shape) {
    out.push([pt[1], pt[0]]);
  }
  return out;
}

/**
 * Computes compass bearing in degrees (0° = North, 90° = East, 180° = South, 270° = West)
 * from `(lat1, lon1)` to `(lat2, lon2)`.
 */
export function computeSegmentBearingDeg(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dx = (lon2 - lon1) * METERS_PER_DEG_LON;
  const dy = (lat2 - lat1) * METERS_PER_DEG_LAT;
  if (Math.hypot(dx, dy) < 1e-4) return 0;
  const rad = Math.atan2(dx, dy);
  return Math.round((((rad * 180) / Math.PI + 360) % 360) * 10) / 10;
}

function buildCumulativeDistances(shape: ReadonlyArray<readonly [number, number]>): number[] {
  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < shape.length; i += 1) {
    total += distLonLatMeters(shape[i - 1]!, shape[i]!);
    cum.push(total);
  }
  return cum;
}

function sliceRangeLinear(
  shape: ReadonlyArray<readonly [number, number]>,
  cumDist: readonly number[],
  startScaled: number,
  endScaled: number,
): LatLngTuple[] {
  const totalLen = cumDist[cumDist.length - 1] ?? 0;
  if (shape.length < 2 || totalLen <= 0) return [];

  const s = Math.max(0, Math.min(totalLen, startScaled));
  const e = Math.max(s, Math.min(totalLen, endScaled));
  const out: LatLngTuple[] = [];

  for (let i = 0; i < shape.length - 1; i += 1) {
    const d0 = cumDist[i]!;
    const d1 = cumDist[i + 1]!;
    if (d1 < s) continue;
    if (d0 > e) break;

    const p0 = shape[i]!;
    const p1 = shape[i + 1]!;
    const segLen = d1 - d0;

    if (out.length === 0) {
      if (segLen > 1e-4 && s > d0 && s < d1) {
        const t = (s - d0) / segLen;
        out.push([p0[1] + (p1[1] - p0[1]) * t, p0[0] + (p1[0] - p0[0]) * t]);
      } else {
        out.push([p0[1], p0[0]]);
      }
    }

    if (segLen > 1e-4 && e > d0 && e < d1) {
      const t = (e - d0) / segLen;
      out.push([p0[1] + (p1[1] - p0[1]) * t, p0[0] + (p1[0] - p0[0]) * t]);
      break;
    }

    out.push([p1[1], p1[0]]);
  }

  return out;
}

/**
 * Slices `pattern.shape` between `startDistMeters` and `endDistMeters` (in `pattern.lengthMeters` scale)
 * and returns Leaflet `[lat, lon]` coordinates with linear interpolation at endpoints.
 * Falls back to stop coordinates if the shape is unavailable.
 */
export function slicePatternShape(
  pattern: TransitPattern,
  startDistMeters: number,
  endDistMeters: number,
  stopById?: ReadonlyMap<number, TransitStop>,
): LatLngTuple[] {
  const shape = pattern.shape;
  if (shape.length < 2) {
    if (!stopById) return [];
    const fallback: LatLngTuple[] = [];
    for (const ps of pattern.stops) {
      if (ps.distMeters >= startDistMeters - 20 && ps.distMeters <= endDistMeters + 20) {
        const st = stopById.get(ps.stopId);
        if (st) fallback.push([st.lat, st.lon]);
      }
    }
    return fallback;
  }

  const cum = buildCumulativeDistances(shape);
  const shapeTotal = cum[cum.length - 1] ?? 0;
  if (shapeTotal < 1) return patternShapeToLatLngs(pattern);

  const scaleToShape = pattern.lengthMeters > 0 ? shapeTotal / pattern.lengthMeters : 1;

  // Handle circular wrap-around when endDistMeters < startDistMeters
  if (endDistMeters < startDistMeters && pattern.direction === 'CIRCULAR') {
    const partA = sliceRangeLinear(shape, cum, startDistMeters * scaleToShape, shapeTotal);
    const partB = sliceRangeLinear(shape, cum, 0, endDistMeters * scaleToShape);
    return [...partA, ...partB];
  }

  const lo = Math.min(startDistMeters, endDistMeters) * scaleToShape;
  const hi = Math.max(startDistMeters, endDistMeters) * scaleToShape;
  const sliced = sliceRangeLinear(shape, cum, lo, hi);
  if (sliced.length >= 2) return sliced;

  // Degenerate very short segment: interpolate single midpoint or return closest vertex pair
  if (stopById) {
    const pts: LatLngTuple[] = [];
    for (const ps of pattern.stops) {
      if (ps.distMeters >= startDistMeters && ps.distMeters <= endDistMeters) {
        const st = stopById.get(ps.stopId);
        if (st) pts.push([st.lat, st.lon]);
      }
    }
    if (pts.length >= 2) return pts;
  }

  return patternShapeToLatLngs(pattern);
}

/**
 * Estimates the forward heading (degrees, 0° = North) of a pattern at a given `arcMeters`.
 */
export function estimateHeadingAlongPattern(
  pattern: TransitPattern,
  arcMeters: number,
): number | null {
  const shape = pattern.shape;
  if (shape.length < 2) return null;

  const cum = buildCumulativeDistances(shape);
  const shapeTotal = cum[cum.length - 1] ?? 0;
  if (shapeTotal < 1) return null;

  const scaleToShape = pattern.lengthMeters > 0 ? shapeTotal / pattern.lengthMeters : 1;
  const target = Math.max(0, Math.min(shapeTotal, arcMeters * scaleToShape));

  for (let i = 0; i < shape.length - 1; i += 1) {
    const d1 = cum[i + 1]!;
    if (target <= d1 || i === shape.length - 2) {
      const p0 = shape[i]!;
      const p1 = shape[i + 1]!;
      if (distLonLatMeters(p0, p1) < 1) continue;
      return computeSegmentBearingDeg(p0[1], p0[0], p1[1], p1[0]);
    }
  }
  return null;
}

/**
 * Resolves the best display heading for a live bus marker:
 * prefers valid GPS telemetry heading and falls back to the snapped pattern tangent.
 */
export function resolveBusHeadingDeg(
  bus: NormalizedLiveBus,
  pattern?: TransitPattern | null,
  arcMeters?: number | null,
): number | null {
  if (bus.headingDeg !== null && Number.isFinite(bus.headingDeg)) {
    return ((bus.headingDeg % 360) + 360) % 360;
  }
  if (pattern && typeof arcMeters === 'number' && Number.isFinite(arcMeters)) {
    return estimateHeadingAlongPattern(pattern, arcMeters);
  }
  return null;
}

export interface BusTelemetryDisplay {
  title: string;
  directionLabel: string;
  speedLabel: string;
  signalAgeLabel: string;
  operatorLabel: string;
  vehiclePrefix: string;
  nextStopLabel: string | null;
}

/**
 * Formats clean, consistent live-bus popup strings (direction, speed, signal age, next stop).
 */
export function formatBusTelemetrySummary(
  bus: NormalizedLiveBus,
  options: {
    snapped?: SnappedLiveBus | null;
    nextStopName?: string | null;
    directionFallback?: string | null;
  } = {},
): BusTelemetryDisplay {
  const dir = bus.reportedDirection ?? options.directionFallback ?? null;
  const directionLabel =
    dir === 'IDA'
      ? 'Sentido Ida'
      : dir === 'VOLTA'
        ? 'Sentido Volta'
        : dir === 'CIRCULAR'
          ? 'Circular'
          : 'Sentido não informado';

  const speedLabel =
    bus.speedKmh !== null && Number.isFinite(bus.speedKmh)
      ? bus.speedKmh < 2
        ? 'Parado (0 km/h)'
        : `${Math.round(bus.speedKmh)} km/h`
      : 'Velocidade indisponível';

  const signalAgeLabel = formatSignalAgeLabel(bus.ageSeconds);
  const nextStopLabel = options.nextStopName ? `Próxima parada: ${options.nextStopName}` : null;

  return {
    title: `Linha ${bus.lineNumber}`,
    directionLabel,
    speedLabel,
    signalAgeLabel,
    operatorLabel: bus.operatorName || 'Operadora SEMOB-DF',
    vehiclePrefix: bus.vehiclePrefix,
    nextStopLabel,
  };
}

/**
 * Computes `[southWest, northEast]` bounds for a list of `[lat, lon]` points,
 * guaranteeing a minimum span (~300 m) so Leaflet does not over-zoom single points.
 */
export function computeBounds(
  coords: readonly LatLngTuple[],
): [LatLngTuple, LatLngTuple] | null {
  if (coords.length === 0) return null;

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;

  for (const [lat, lon] of coords) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  }

  if (!Number.isFinite(minLat)) return null;

  const minSpan = 0.003;
  if (maxLat - minLat < minSpan) {
    const mid = (minLat + maxLat) / 2;
    minLat = mid - minSpan / 2;
    maxLat = mid + minSpan / 2;
  }
  if (maxLon - minLon < minSpan) {
    const mid = (minLon + maxLon) / 2;
    minLon = mid - minSpan / 2;
    maxLon = mid + minSpan / 2;
  }

  return [
    [minLat, minLon],
    [maxLat, maxLon],
  ];
}

export type MapStyleMode = 'minimal' | 'detailed';

export interface MapTileConfig {
  style: MapStyleMode;
  url: string;
  attribution: string;
  subdomains?: string;
  maxZoom: number;
}

export const MINIMAL_TILE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}';
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/**
 * Returns tile layer configuration for the selected base map style:
 * - 'minimal' (default): Esri World Topo (keyless, minimal labels, soft greenery/streets/buildings)
 * - 'detailed': standard OpenStreetMap
 */
export function getMapTileConfig(style: MapStyleMode = 'minimal'): MapTileConfig {
  if (style === 'detailed') {
    return {
      style: 'detailed',
      url: OSM_TILE_URL,
      attribution: '© OpenStreetMap',
      maxZoom: 19,
    };
  }
  return {
    style: 'minimal',
    url: MINIMAL_TILE_URL,
    attribution: '© Esri · © OpenStreetMap',
    maxZoom: 19,
  };
}

export type StopMarkerRole = 'intermediate' | 'endpoint' | 'terminal' | 'favorite';

export interface StopDotVisualSpec {
  radius: number;
  weight: number;
  haloRadius: number;
}

/**
 * Computes zoom-proportional stop circle radii so stops never cover the route polyline
 * when zoomed out (zoom 11–13) while remaining clear and tappable when zoomed in (15+).
 */
export function computeStopDotStyle(zoom: number, role: StopMarkerRole): StopDotVisualSpec {
  const z = Math.round(Number.isFinite(zoom) ? zoom : 13);

  let radius: number;
  let weight: number;

  if (z <= 11) {
    radius = role === 'intermediate' ? 1.4 : role === 'terminal' ? 2.8 : role === 'endpoint' ? 3.2 : 3.4;
    weight = role === 'intermediate' ? 0.7 : 1.5;
  } else if (z === 12) {
    radius = role === 'intermediate' ? 1.7 : role === 'terminal' ? 3.2 : role === 'endpoint' ? 3.6 : 3.9;
    weight = role === 'intermediate' ? 0.8 : 1.7;
  } else if (z === 13) {
    radius = role === 'intermediate' ? 2.1 : role === 'terminal' ? 3.7 : role === 'endpoint' ? 4.2 : 4.4;
    weight = role === 'intermediate' ? 1.0 : 1.9;
  } else if (z === 14) {
    radius = role === 'intermediate' ? 2.6 : role === 'terminal' ? 4.2 : role === 'endpoint' ? 4.7 : 5.0;
    weight = role === 'intermediate' ? 1.1 : 2.1;
  } else if (z === 15) {
    radius = role === 'intermediate' ? 3.2 : role === 'terminal' ? 4.8 : role === 'endpoint' ? 5.3 : 5.6;
    weight = role === 'intermediate' ? 1.3 : 2.3;
  } else {
    radius = role === 'intermediate' ? 3.8 : role === 'terminal' ? 5.4 : role === 'endpoint' ? 5.9 : 6.2;
    weight = role === 'intermediate' ? 1.4 : 2.4;
  }

  return {
    radius,
    weight,
    haloRadius: Math.round((radius + 3.2) * 10) / 10,
  };
}

