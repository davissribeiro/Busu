import {
  APP_IDENTITY,
  ESPLANADA_S1_SYNTHESIZED_STOPS,
  PIPELINE_LIMITS,
  PLANO_PILOTO_TERMINALS,
  REFERENCE_LINES,
  REFERENCE_TRIPS,
  SEMOB_API,
  SEMOB_STOP_COORD_FIXES,
} from '../config/semob.ts';
import { searchOfflineIndex } from '../core/offline-search.ts';
import {
  classifyScheduleDayTypes,
  estimateStopOffsetsMin,
  isStopInPlanoPiloto,
  isWithinDfBounds,
  isWithinPlanoPilotoBbox,
  normalizeDirection,
  normalizeSearchText,
  parseLocaleNumber,
  parseTimeToMinutes,
} from '../core/semob-normalize.ts';
import { isMislabeledSemobStop, resolvePlanoPilotoStopName } from '../core/stop-naming.ts';
import {
  buildPlanoPilotoQuadraSeeds,
  CURATED_PLANO_PILOTO_PLACES,
} from '../data/plano-piloto-places.ts';
import type {
  SemobEspacialItem,
  SemobHorarioGroup,
  SemobNumeroItem,
  SemobParadaGeoCollection,
  SemobParadaGeoFeature,
  SemobParadaLinhasItem,
} from '../types/semob.ts';
import type {
  CanonicalDirection,
  FootpathTransfer,
  OfflineSearchEntry,
  PatternStop,
  ServiceDayType,
  TransitBundle,
  TransitLine,
  TransitPattern,
  TransitStop,
} from '../types/transit.ts';

export interface RawSemobDatasets {
  numeros: readonly SemobNumeroItem[];
  horarios: readonly SemobHorarioGroup[];
  paradasLinhas: readonly SemobParadaLinhasItem[];
  paradasGeojson: SemobParadaGeoCollection;
  espaciais: readonly SemobEspacialItem[];
}

export interface BuildBundleOptions {
  generatedAtIso?: string;
  source?: string;
}

const REF_LAT_RAD = (-15.79 * Math.PI) / 180;
const METERS_PER_DEG_LAT = 110_540;
const METERS_PER_DEG_LON = 111_320 * Math.cos(REF_LAT_RAD);

const TERMINAL_STOP_IDS = new Set<number>(PLANO_PILOTO_TERMINALS.map((t) => t.id));

const PROTECTED_STOP_IDS = new Set<number>([
  ...PLANO_PILOTO_TERMINALS.map((t) => t.id),
  ...ESPLANADA_S1_SYNTHESIZED_STOPS.map((s) => s.id),
  ...REFERENCE_TRIPS.flatMap((t) => [...t.originStopCodes, ...t.destinationStopCodes]),
  ...CURATED_PLANO_PILOTO_PLACES.flatMap((p) => [...(p.preferredStopIds ?? [])]),
]);

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function roundCoord(value: number): number {
  return Math.round(value * 100_000) / 100_000;
}

function flattenLineCoordinates(geoLinhas: SemobEspacialItem['GeoLinhas']): Array<[number, number]> {
  if (!geoLinhas) return [];
  if (geoLinhas.type === 'LineString') {
    return geoLinhas.coordinates;
  }
  if (geoLinhas.type === 'MultiLineString') {
    const flat: Array<[number, number]> = [];
    for (const part of geoLinhas.coordinates) {
      for (const pt of part) {
        const prev = flat[flat.length - 1];
        if (!prev || prev[0] !== pt[0] || prev[1] !== pt[1]) {
          flat.push(pt);
        }
      }
    }
    return flat;
  }
  return [];
}

interface PlanarSegment {
  x1: number;
  y1: number;
  dx: number;
  dy: number;
  lenSq: number;
  len: number;
  cumStart: number;
}

function buildPlanarSegments(coords: ReadonlyArray<[number, number]>): {
  segments: PlanarSegment[];
  totalLengthMeters: number;
} {
  const segments: PlanarSegment[] = [];
  let cum = 0;
  for (let i = 0; i < coords.length - 1; i += 1) {
    const p1 = coords[i]!;
    const p2 = coords[i + 1]!;
    const x1 = p1[0] * METERS_PER_DEG_LON;
    const y1 = p1[1] * METERS_PER_DEG_LAT;
    const x2 = p2[0] * METERS_PER_DEG_LON;
    const y2 = p2[1] * METERS_PER_DEG_LAT;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) continue;
    segments.push({
      x1,
      y1,
      dx,
      dy,
      lenSq: len * len,
      len,
      cumStart: cum,
    });
    cum += len;
  }
  return { segments, totalLengthMeters: cum };
}

function matchSynthesizedTerminal(lat: number, lon: number): number | null {
  let bestId: number | null = null;
  let bestDist = Infinity;
  for (const term of PLANO_PILOTO_TERMINALS) {
    const d = haversineMeters(lat, lon, term.lat, term.lon);
    if (d <= term.captureRadiusMeters && d < bestDist) {
      bestDist = d;
      bestId = term.id;
    }
  }
  return bestId;
}

interface PlacedArcStop {
  arcMeters: number;
  stopId: number;
}

interface InternalPlacedStop extends PlacedArcStop {
  perpMeters: number;
  isExplicitlyLinked: boolean;
}

export interface OrderStopsOptions {
  /**
   * Plano Piloto stops omitted from `/parada` (0 associations) or synthesized Esplanada shelters.
   * Snapped strictly when within `maxOrphanStopSnapMeters` (18m) and on the right-hand side of travel.
   */
  orphanStopIds?: readonly number[];
  maxOrphanSnapMeters?: number;
  minOrphanRightMeters?: number;
  duplicateMaxGapMeters?: number;
}

function stopDedupePriority(item: InternalPlacedStop): number {
  if (TERMINAL_STOP_IDS.has(item.stopId)) return 4;
  if (PROTECTED_STOP_IDS.has(item.stopId)) return 3;
  if (item.isExplicitlyLinked) return 2;
  return 1;
}

/**
 * Projects all stops of a `(line, direction)` onto its `GeoLinhas` polyline:
 * - Filters out outdated/ghost stop associations (`> 120m` from the polyline).
 * - Recovers unlinked `/parada/geojson` stops (such as Esplanada N1 `#8977..#8982`, `#8027`,
 *   W3 Norte `#8961..#8976`, and L2 Sul `#8992..#9012`) when close (`<= 18m`) and on the
 *   right-hand carriageway of the travel vector (`rightMeters >= -2.5m`).
 * - Resolves multi-pass circular loops using arc-gap clustering (`> 600m`) and
 *   travel-direction tangent dot-product (`dot > 0.5`).
 * - Deduplicates overlapping duplicate pins (`<= 22m` apart on the same carriageway, e.g. 7373/7374, 7380/7381).
 * - Synthesizes Plano Piloto terminal origin/destination stops when `GeoLinhas`
 *   starts or ends inside Rodoviária, Terminal Asa Sul, or Terminal Asa Norte.
 */
export function orderStopsAlongPolyline(
  coords: ReadonlyArray<[number, number]>,
  candidateStopIds: readonly number[],
  stopCoordsById: ReadonlyMap<number, { lat: number; lon: number }>,
  options: OrderStopsOptions = {},
): { placed: PlacedArcStop[]; totalLengthMeters: number } {
  const { segments, totalLengthMeters } = buildPlanarSegments(coords);
  if (segments.length === 0 || totalLengthMeters < 50) {
    return { placed: [], totalLengthMeters: 0 };
  }

  const maxOrphanSnap = options.maxOrphanSnapMeters ?? PIPELINE_LIMITS.maxOrphanStopSnapMeters;
  const minOrphanRight = options.minOrphanRightMeters ?? PIPELINE_LIMITS.minOrphanStopRightMeters;
  const dupMaxGap = options.duplicateMaxGapMeters ?? PIPELINE_LIMITS.duplicateStopMaxGapMeters;

  const internalPlaced: InternalPlacedStop[] = [];
  const uniqueStopIds = [...new Set(candidateStopIds)];
  const explicitSet = new Set<number>(uniqueStopIds);

  // 1. Project explicitly linked stops from `/parada`
  for (const stopId of uniqueStopIds) {
    const pos = stopCoordsById.get(stopId);
    if (!pos) continue;

    const px = pos.lon * METERS_PER_DEG_LON;
    const py = pos.lat * METERS_PER_DEG_LAT;

    const hits: Array<{ arc: number; perp: number; ux: number; uy: number }> = [];
    for (const seg of segments) {
      let t = ((px - seg.x1) * seg.dx + (py - seg.y1) * seg.dy) / seg.lenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const perp = Math.hypot(px - (seg.x1 + t * seg.dx), py - (seg.y1 + t * seg.dy));
      if (perp <= PIPELINE_LIMITS.maxStopToLineMeters) {
        hits.push({
          arc: seg.cumStart + t * seg.len,
          perp,
          ux: seg.dx / seg.len,
          uy: seg.dy / seg.len,
        });
      }
    }

    if (hits.length === 0) continue;

    const clusters: Array<{
      bestArc: number;
      bestPerp: number;
      ux: number;
      uy: number;
      lastArc: number;
    }> = [];

    for (const h of hits) {
      const last = clusters[clusters.length - 1];
      if (!last || h.arc - last.lastArc > PIPELINE_LIMITS.multiPassMinArcGapMeters) {
        clusters.push({
          bestArc: h.arc,
          bestPerp: h.perp,
          ux: h.ux,
          uy: h.uy,
          lastArc: h.arc,
        });
      } else {
        last.lastArc = h.arc;
        if (h.perp < last.bestPerp) {
          last.bestArc = h.arc;
          last.bestPerp = h.perp;
          last.ux = h.ux;
          last.uy = h.uy;
        }
      }
    }

    let globalBest = clusters[0]!;
    for (let i = 1; i < clusters.length; i += 1) {
      if (clusters[i]!.bestPerp < globalBest.bestPerp) {
        globalBest = clusters[i]!;
      }
    }

    for (const c of clusters) {
      const dot = c.ux * globalBest.ux + c.uy * globalBest.uy;
      const isSameDirectionRepeat =
        c.bestPerp <= Math.min(25, globalBest.bestPerp + 6) && dot > 0.5;
      if (c === globalBest || isSameDirectionRepeat) {
        internalPlaced.push({
          arcMeters: c.bestArc,
          stopId,
          perpMeters: c.bestPerp,
          isExplicitlyLinked: true,
        });
      }
    }
  }

  // 2. Recover orphan `/parada/geojson` stops via strict right-hand carriageway snapping
  if (options.orphanStopIds && options.orphanStopIds.length > 0) {
    let polyMinX = Infinity;
    let polyMaxX = -Infinity;
    let polyMinY = Infinity;
    let polyMaxY = -Infinity;
    for (const seg of segments) {
      const x2 = seg.x1 + seg.dx;
      const y2 = seg.y1 + seg.dy;
      if (seg.x1 < polyMinX) polyMinX = seg.x1;
      if (x2 < polyMinX) polyMinX = x2;
      if (seg.x1 > polyMaxX) polyMaxX = seg.x1;
      if (x2 > polyMaxX) polyMaxX = x2;
      if (seg.y1 < polyMinY) polyMinY = seg.y1;
      if (y2 < polyMinY) polyMinY = y2;
      if (seg.y1 > polyMaxY) polyMaxY = seg.y1;
      if (y2 > polyMaxY) polyMaxY = y2;
    }

    for (const stopId of options.orphanStopIds) {
      if (explicitSet.has(stopId) || TERMINAL_STOP_IDS.has(stopId)) continue;
      const pos = stopCoordsById.get(stopId);
      if (!pos) continue;

      const px = pos.lon * METERS_PER_DEG_LON;
      const py = pos.lat * METERS_PER_DEG_LAT;
      if (
        px < polyMinX - maxOrphanSnap ||
        px > polyMaxX + maxOrphanSnap ||
        py < polyMinY - maxOrphanSnap ||
        py > polyMaxY + maxOrphanSnap
      ) {
        continue;
      }

      const hits: Array<{ arc: number; perp: number; ux: number; uy: number }> = [];
      for (const seg of segments) {
        const x2 = seg.x1 + seg.dx;
        const y2 = seg.y1 + seg.dy;
        if (
          px < Math.min(seg.x1, x2) - maxOrphanSnap ||
          px > Math.max(seg.x1, x2) + maxOrphanSnap ||
          py < Math.min(seg.y1, y2) - maxOrphanSnap ||
          py > Math.max(seg.y1, y2) + maxOrphanSnap
        ) {
          continue;
        }
        let t = ((px - seg.x1) * seg.dx + (py - seg.y1) * seg.dy) / seg.lenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const vx = px - (seg.x1 + t * seg.dx);
        const vy = py - (seg.y1 + t * seg.dy);
        const perp = Math.hypot(vx, vy);
        if (perp > maxOrphanSnap) continue;

        // Signed right-hand offset: positive = right sidewalk of travel direction (dx, dy)
        const rightMeters = (vx * seg.dy - vy * seg.dx) / seg.len;
        if (rightMeters < minOrphanRight) continue;

        hits.push({
          arc: seg.cumStart + t * seg.len,
          perp,
          ux: seg.dx / seg.len,
          uy: seg.dy / seg.len,
        });
      }

      if (hits.length === 0) continue;

      const clusters: Array<{
        bestArc: number;
        bestPerp: number;
        ux: number;
        uy: number;
        lastArc: number;
      }> = [];

      for (const h of hits) {
        const last = clusters[clusters.length - 1];
        if (!last || h.arc - last.lastArc > PIPELINE_LIMITS.multiPassMinArcGapMeters) {
          clusters.push({
            bestArc: h.arc,
            bestPerp: h.perp,
            ux: h.ux,
            uy: h.uy,
            lastArc: h.arc,
          });
        } else {
          last.lastArc = h.arc;
          if (h.perp < last.bestPerp) {
            last.bestArc = h.arc;
            last.bestPerp = h.perp;
            last.ux = h.ux;
            last.uy = h.uy;
          }
        }
      }

      let globalBest = clusters[0]!;
      for (let i = 1; i < clusters.length; i += 1) {
        if (clusters[i]!.bestPerp < globalBest.bestPerp) {
          globalBest = clusters[i]!;
        }
      }

      for (const c of clusters) {
        const dot = c.ux * globalBest.ux + c.uy * globalBest.uy;
        if (c === globalBest || (c.bestPerp <= maxOrphanSnap && dot > 0.35)) {
          internalPlaced.push({
            arcMeters: c.bestArc,
            stopId,
            perpMeters: c.bestPerp,
            isExplicitlyLinked: false,
          });
        }
      }
    }
  }

  internalPlaced.sort((a, b) => a.arcMeters - b.arcMeters || a.stopId - b.stopId);

  const firstPt = coords[0]!;
  const startTermId = matchSynthesizedTerminal(firstPt[1], firstPt[0]);
  if (startTermId !== null && internalPlaced[0]?.stopId !== startTermId) {
    internalPlaced.unshift({
      arcMeters: 0,
      stopId: startTermId,
      perpMeters: 0,
      isExplicitlyLinked: true,
    });
  }

  const lastPt = coords[coords.length - 1]!;
  const endTermId = matchSynthesizedTerminal(lastPt[1], lastPt[0]);
  if (endTermId !== null && internalPlaced[internalPlaced.length - 1]?.stopId !== endTermId) {
    internalPlaced.push({
      arcMeters: totalLengthMeters,
      stopId: endTermId,
      perpMeters: 0,
      isExplicitlyLinked: true,
    });
  }

  // 3. Deduplicate identical consecutive stops and overlapping physical bays (< 22m)
  const deduped: InternalPlacedStop[] = [];
  for (const item of internalPlaced) {
    const prev = deduped[deduped.length - 1];
    if (!prev) {
      deduped.push(item);
      continue;
    }
    if (prev.stopId === item.stopId) {
      continue;
    }

    const arcGap = item.arcMeters - prev.arcMeters;
    if (arcGap <= dupMaxGap + 6 && dupMaxGap > 0) {
      const posPrev = stopCoordsById.get(prev.stopId);
      const posCurr = stopCoordsById.get(item.stopId);
      const euclid =
        posPrev && posCurr
          ? haversineMeters(posPrev.lat, posPrev.lon, posCurr.lat, posCurr.lon)
          : Infinity;

      if (euclid <= dupMaxGap) {
        const prevPrio = stopDedupePriority(prev);
        const currPrio = stopDedupePriority(item);
        const replacePrev =
          currPrio > prevPrio ||
          (currPrio === prevPrio &&
            (item.perpMeters < prev.perpMeters - 1.5 ||
              (Math.abs(item.perpMeters - prev.perpMeters) <= 1.5 && item.stopId < prev.stopId)));
        if (replacePrev) {
          deduped[deduped.length - 1] = item;
        }
        continue;
      }
    }

    deduped.push(item);
  }

  return {
    placed: deduped.map(({ arcMeters, stopId }) => ({ arcMeters, stopId })),
    totalLengthMeters,
  };
}

/**
 * Iterative region-aware Ramer-Douglas-Peucker polyline simplification.
 * Uses fine tolerance (10m) inside Plano Piloto and coarser tolerance (55m) outside.
 */
export function simplifyShapeAdaptive(
  coords: ReadonlyArray<[number, number]>,
  innerToleranceM = PIPELINE_LIMITS.shapeToleranceInnerMeters,
  outerToleranceM = PIPELINE_LIMITS.shapeToleranceOuterMeters,
): Array<[number, number]> {
  if (coords.length <= 2) {
    return coords.map(([lon, lat]) => [roundCoord(lon), roundCoord(lat)]);
  }

  const keep = new Uint8Array(coords.length);
  keep[0] = 1;
  keep[coords.length - 1] = 1;

  const stack: Array<[number, number]> = [[0, coords.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    if (end - start <= 1) continue;

    const pStart = coords[start]!;
    const pEnd = coords[end]!;
    const x1 = pStart[0] * METERS_PER_DEG_LON;
    const y1 = pStart[1] * METERS_PER_DEG_LAT;
    const x2 = pEnd[0] * METERS_PER_DEG_LON;
    const y2 = pEnd[1] * METERS_PER_DEG_LAT;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;

    let maxRatio = -1;
    let splitIdx = -1;

    for (let i = start + 1; i < end; i += 1) {
      const pt = coords[i]!;
      const px = pt[0] * METERS_PER_DEG_LON;
      const py = pt[1] * METERS_PER_DEG_LAT;
      let distM: number;
      if (lenSq < 1e-6) {
        distM = Math.hypot(px - x1, py - y1);
      } else {
        let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        distM = Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
      }
      const tol = isWithinPlanoPilotoBbox(pt[1], pt[0]) ? innerToleranceM : outerToleranceM;
      const ratio = distM / tol;
      if (ratio > maxRatio) {
        maxRatio = ratio;
        splitIdx = i;
      }
    }

    if (maxRatio > 1 && splitIdx !== -1) {
      keep[splitIdx] = 1;
      stack.push([start, splitIdx]);
      stack.push([splitIdx, end]);
    }
  }

  const simplified: Array<[number, number]> = [];
  for (let i = 0; i < coords.length; i += 1) {
    if (keep[i]) {
      const pt = coords[i]!;
      const rounded: [number, number] = [roundCoord(pt[0]), roundCoord(pt[1])];
      const prev = simplified[simplified.length - 1];
      if (!prev || prev[0] !== rounded[0] || prev[1] !== rounded[1]) {
        simplified.push(rounded);
      }
    }
  }
  if (simplified.length === 1 && coords.length >= 2) {
    const last = coords[coords.length - 1]!;
    simplified.push([roundCoord(last[0]), roundCoord(last[1])]);
  }
  return simplified;
}

function buildDeparturesByDayType(
  group: SemobHorarioGroup | undefined,
): Record<ServiceDayType, number[]> {
  const buckets: Record<ServiceDayType, Set<number>> = {
    weekday: new Set<number>(),
    saturday: new Set<number>(),
    sunday: new Set<number>(),
  };

  if (group?.horarios) {
    for (const entry of group.horarios) {
      const min = parseTimeToMinutes(entry.horario);
      if (min === null) continue;
      const dayTypes = classifyScheduleDayTypes(entry.dias_semana, entry.dia_label);
      for (const dt of dayTypes) {
        buckets[dt].add(min);
      }
    }
  }

  return {
    weekday: [...buckets.weekday].sort((a, b) => a - b),
    saturday: [...buckets.saturday].sort((a, b) => a - b),
    sunday: [...buckets.sunday].sort((a, b) => a - b),
  };
}

function findNearestStopIds(
  lat: number,
  lon: number,
  stops: readonly TransitStop[],
  activeStopMap: ReadonlyMap<number, TransitStop>,
  preferredIds: readonly number[] = [],
  maxRadiusMeters = 850,
  maxCount = 4,
): number[] {
  const picked: number[] = [];
  const seen = new Set<number>();

  for (const pid of preferredIds) {
    if (activeStopMap.has(pid) && !seen.has(pid)) {
      picked.push(pid);
      seen.add(pid);
      if (picked.length >= maxCount) return picked;
    }
  }

  const candidates: Array<{ id: number; dist: number }> = [];
  for (const stop of stops) {
    if (seen.has(stop.id)) continue;
    if (Math.abs(stop.lat - lat) > 0.01 || Math.abs(stop.lon - lon) > 0.01) continue;
    const d = haversineMeters(lat, lon, stop.lat, stop.lon);
    if (d <= maxRadiusMeters) {
      candidates.push({ id: stop.id, dist: d });
    }
  }

  candidates.sort((a, b) => a.dist - b.dist || a.id - b.id);
  for (const c of candidates) {
    picked.push(c.id);
    if (picked.length >= maxCount) break;
  }
  return picked;
}

/**
 * Compiles raw SEMOB-DF datasets into a compact, versioned offline-first `TransitBundle`
 * cropped to Plano Piloto (catalog + ordered stops + estimated offsets + transfers + search index).
 */
export function buildPlanoPilotoBundle(
  raw: RawSemobDatasets,
  options: BuildBundleOptions = {},
): TransitBundle {
  // 1. Index unique stop features from /parada/geojson across the whole DF
  const rawGeoById = new Map<number, SemobParadaGeoFeature>();
  const allStopCoordsById = new Map<number, { lat: number; lon: number }>();
  const candidatePpStopIds = new Set<number>();

  for (const term of PLANO_PILOTO_TERMINALS) {
    allStopCoordsById.set(term.id, { lat: term.lat, lon: term.lon });
    candidatePpStopIds.add(term.id);
  }

  for (const synth of ESPLANADA_S1_SYNTHESIZED_STOPS) {
    allStopCoordsById.set(synth.id, { lat: synth.lat, lon: synth.lon });
    candidatePpStopIds.add(synth.id);
  }

  for (const feat of raw.paradasGeojson.features ?? []) {
    const cod = feat.properties?.codParada;
    if (typeof cod !== 'number' || rawGeoById.has(cod)) continue;
    const coords = feat.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const [rawLon, rawLat] = coords;
    if (
      typeof rawLat !== 'number' ||
      typeof rawLon !== 'number' ||
      !isWithinDfBounds(rawLat, rawLon)
    ) {
      continue;
    }

    const fix = SEMOB_STOP_COORD_FIXES[cod];
    const useFix = fix && haversineMeters(rawLat, rawLon, fix.lat, fix.lon) <= 200;
    const lat = useFix ? fix.lat : rawLat;
    const lon = useFix ? fix.lon : rawLon;

    rawGeoById.set(cod, feat);
    allStopCoordsById.set(cod, { lat, lon });

    if (
      isStopInPlanoPiloto(
        lat,
        lon,
        feat.properties.regiaoAdministrativa,
        feat.properties.endereco,
      )
    ) {
      candidatePpStopIds.add(cod);
    }
  }

  // 2. Index /parada associations by `${lineNumber}:${direction}` and identify orphan PP stops
  const stopIdsByPatternKey = new Map<string, number[]>();
  const stopsWithExplicitLinks = new Set<number>();

  for (const item of raw.paradasLinhas) {
    const cod = item.codParada;
    if (!allStopCoordsById.has(cod)) continue;
    const entries = item.linParadaSentido ?? [];
    for (const entry of entries) {
      const sepIdx = entry.indexOf(' - ');
      if (sepIdx === -1) continue;
      const lineNum = entry.slice(0, sepIdx).trim();
      const dir = normalizeDirection(entry.slice(sepIdx + 3));
      if (!lineNum || !dir) continue;
      stopsWithExplicitLinks.add(cod);
      const key = `${lineNum}:${dir}`;
      const list = stopIdsByPatternKey.get(key);
      if (list) list.push(cod);
      else stopIdsByPatternKey.set(key, [cod]);
    }
  }

  const orphanPpStopIds: number[] = [];
  for (const sid of candidatePpStopIds) {
    if (!TERMINAL_STOP_IDS.has(sid) && !stopsWithExplicitLinks.has(sid)) {
      orphanPpStopIds.push(sid);
    }
  }
  orphanPpStopIds.sort((a, b) => a - b);

  // 3. Index /horario by `${lineNumber}:${direction}`
  const horarioByPatternKey = new Map<string, SemobHorarioGroup>();
  for (const h of raw.horarios) {
    const lineNum = (h.numero ?? '').trim();
    const dir = normalizeDirection(h.sentido);
    if (!lineNum || !dir) continue;
    horarioByPatternKey.set(`${lineNum}:${dir}`, h);
  }

  // Pre-resolve clean display names for all candidate Plano Piloto stops so twin bays (<85m, same name) collapse cleanly
  const resolvedNameByStopId = new Map<number, string>();
  for (const term of PLANO_PILOTO_TERMINALS) {
    resolvedNameByStopId.set(term.id, term.name);
  }
  for (const synth of ESPLANADA_S1_SYNTHESIZED_STOPS) {
    resolvedNameByStopId.set(synth.id, synth.name);
  }
  for (const sid of candidatePpStopIds) {
    if (resolvedNameByStopId.has(sid)) continue;
    const feat = rawGeoById.get(sid);
    const coord = allStopCoordsById.get(sid);
    if (!feat || !coord) continue;
    resolvedNameByStopId.set(
      sid,
      resolvePlanoPilotoStopName(
        sid,
        coord.lat,
        coord.lon,
        feat.properties.endereco,
        feat.properties.regiaoAdministrativa,
      ),
    );
  }

  // 4. Build ordered patterns and filter to those serving >= 2 distinct Plano Piloto stops
  const patterns: TransitPattern[] = [];
  const usedPpStopIds = new Set<number>();
  const linesByPatternUsed = new Set<string>();
  const lineCountPerStop = new Map<number, Set<string>>();

  for (const esp of raw.espaciais) {
    const lineNumber = (esp.Numero ?? '').trim();
    const direction = normalizeDirection(esp.Sentido);
    if (!lineNumber || !direction) continue;

    const patternKey = `${lineNumber}:${direction}`;
    const candidateStops = stopIdsByPatternKey.get(patternKey) ?? [];
    const rawCoords = flattenLineCoordinates(esp.GeoLinhas);
    if (rawCoords.length < 2) continue;

    const { placed, totalLengthMeters } = orderStopsAlongPolyline(
      rawCoords,
      candidateStops,
      allStopCoordsById,
      { orphanStopIds: orphanPpStopIds },
    );
    if (placed.length < 2) continue;

    const horarioGroup = horarioByPatternKey.get(patternKey);
    const scheduledDurationMin = horarioGroup?.tempo_percurso ?? 0;
    const allOffsets = estimateStopOffsetsMin(
      placed.map((p) => p.arcMeters),
      totalLengthMeters,
      scheduledDurationMin,
    );
    const effectiveDurationMin =
      allOffsets[allOffsets.length - 1] ?? Math.max(1, scheduledDurationMin);

    const ppStops: PatternStop[] = [];

    for (let i = 0; i < placed.length; i += 1) {
      const p = placed[i]!;
      if (!candidatePpStopIds.has(p.stopId)) continue;
      const offsetMin = allOffsets[i] ?? 0;
      const distMeters = Math.round(p.arcMeters);
      const prev = ppStops[ppStops.length - 1];
      if (prev) {
        if (prev.stopId === p.stopId) continue;
        const prevName = resolvedNameByStopId.get(prev.stopId);
        const currName = resolvedNameByStopId.get(p.stopId);
        if (prevName && currName && prevName === currName && distMeters - prev.distMeters <= 85) {
          // Collapse multi-bay sub-platforms at the exact same stop name (preserving protected IDs)
          if (PROTECTED_STOP_IDS.has(p.stopId) && !PROTECTED_STOP_IDS.has(prev.stopId)) {
            ppStops[ppStops.length - 1] = { stopId: p.stopId, distMeters, offsetMin };
          }
          continue;
        }
      }
      ppStops.push({
        stopId: p.stopId,
        distMeters,
        offsetMin,
      });
    }

    const distinctPpInPattern = new Set<number>(ppStops.map((s) => s.stopId));
    if (ppStops.length < 2 || distinctPpInPattern.size < 2) continue;

    const departures = buildDeparturesByDayType(horarioGroup);
    const shape = simplifyShapeAdaptive(rawCoords);

    patterns.push({
      id: patternKey,
      lineNumber,
      direction,
      durationMin: effectiveDurationMin,
      lengthMeters: Math.round(totalLengthMeters),
      stops: ppStops,
      departures,
      shape,
    });

    linesByPatternUsed.add(lineNumber);
    for (const sid of distinctPpInPattern) {
      usedPpStopIds.add(sid);
      const set = lineCountPerStop.get(sid);
      if (set) set.add(lineNumber);
      else lineCountPerStop.set(sid, new Set([lineNumber]));
    }
  }

  patterns.sort(
    (a, b) =>
      a.lineNumber.localeCompare(b.lineNumber, 'pt-BR', { numeric: true }) ||
      a.direction.localeCompare(b.direction),
  );

  // 5. Materialize active Plano Piloto stops
  const stops: TransitStop[] = [];
  const rawAddressByStopId = new Map<number, string>();

  for (const term of PLANO_PILOTO_TERMINALS) {
    if (!usedPpStopIds.has(term.id)) continue;
    stops.push({
      id: term.id,
      name: term.name,
      ra: term.ra,
      lat: roundCoord(term.lat),
      lon: roundCoord(term.lon),
      shelter: 'Terminal',
      isTerminal: true,
    });
    rawAddressByStopId.set(term.id, `${term.name} ${term.aliases.join(' ')}`);
  }

  for (const synth of ESPLANADA_S1_SYNTHESIZED_STOPS) {
    if (!usedPpStopIds.has(synth.id)) continue;
    stops.push({
      id: synth.id,
      name: synth.name,
      ra: synth.ra,
      lat: roundCoord(synth.lat),
      lon: roundCoord(synth.lon),
      shelter: synth.shelter,
    });
    rawAddressByStopId.set(
      synth.id,
      synth.searchHint ? `${synth.name} ${synth.searchHint}` : synth.name,
    );
  }

  for (const sid of usedPpStopIds) {
    const feat = rawGeoById.get(sid);
    if (!feat) continue;
    const coord = allStopCoordsById.get(sid) ?? {
      lat: feat.geometry.coordinates[1],
      lon: feat.geometry.coordinates[0],
    };
    const rawAddr = feat.properties.endereco ?? '';
    const resolvedName =
      resolvedNameByStopId.get(sid) ??
      resolvePlanoPilotoStopName(
        sid,
        coord.lat,
        coord.lon,
        rawAddr,
        feat.properties.regiaoAdministrativa,
      );
    rawAddressByStopId.set(
      sid,
      isMislabeledSemobStop(sid) ? resolvedName : `${resolvedName} ${rawAddr}`,
    );
    const shelter = (feat.properties.nomeAbrigo ?? '').trim();
    const stop: TransitStop = {
      id: sid,
      name: resolvedName,
      ra: (feat.properties.regiaoAdministrativa ?? 'BRASÍLIA').trim() || 'BRASÍLIA',
      lat: roundCoord(coord.lat),
      lon: roundCoord(coord.lon),
    };
    if (shelter) stop.shelter = shelter;
    stops.push(stop);
  }

  stops.sort((a, b) => a.id - b.id);
  const activeStopById = new Map<number, TransitStop>(stops.map((s) => [s.id, s]));

  // 6. Materialize active TransitLine catalog
  const lineAgg = new Map<
    string,
    {
      name: string;
      fareBrl: number;
      operators: Set<string>;
      directions: Set<CanonicalDirection>;
    }
  >();

  for (const pat of patterns) {
    let agg = lineAgg.get(pat.lineNumber);
    if (!agg) {
      agg = {
        name: `Linha ${pat.lineNumber}`,
        fareBrl: 0,
        operators: new Set<string>(),
        directions: new Set<CanonicalDirection>(),
      };
      lineAgg.set(pat.lineNumber, agg);
    }
    agg.directions.add(pat.direction);
  }

  for (const num of raw.numeros) {
    const ln = (num.numero ?? '').trim();
    const agg = lineAgg.get(ln);
    if (!agg) continue;
    const desc = (num.descricao ?? '').trim().replace(/\s{2,}/g, ' ');
    if (desc && (agg.name.startsWith('Linha ') || desc.length > agg.name.length)) {
      agg.name = desc;
    }
    const fare = parseLocaleNumber(num.tarifa);
    if (fare !== null && fare > 0) {
      agg.fareBrl = fare;
    }
    for (const op of num.operadoras ?? []) {
      const opName = (op.nome ?? '').trim();
      if (opName) agg.operators.add(opName);
    }
    const dir = normalizeDirection(num.sentido);
    if (dir && linesByPatternUsed.has(ln)) {
      agg.directions.add(dir);
    }
  }

  const lines: TransitLine[] = [...lineAgg.entries()]
    .map(([number, agg]) => ({
      number,
      name: agg.name,
      fareBrl: agg.fareBrl,
      operators: [...agg.operators].sort(),
      directions: [...agg.directions].sort() as CanonicalDirection[],
    }))
    .sort((a, b) => a.number.localeCompare(b.number, 'pt-BR', { numeric: true }));

  // 7. Build directed footpath transfer edges (<= 350m walking distance)
  const transfers: FootpathTransfer[] = [];
  for (let i = 0; i < stops.length; i += 1) {
    const s1 = stops[i]!;
    for (let j = i + 1; j < stops.length; j += 1) {
      const s2 = stops[j]!;
      if (Math.abs(s1.lat - s2.lat) > 0.004 || Math.abs(s1.lon - s2.lon) > 0.004) continue;
      const dist = haversineMeters(s1.lat, s1.lon, s2.lat, s2.lon);
      if (dist <= PIPELINE_LIMITS.maxTransferWalkMeters) {
        const walkMeters = Math.round(dist);
        const walkMin = Math.max(1, Math.ceil(dist / PIPELINE_LIMITS.walkMetersPerMin));
        transfers.push(
          { fromStopId: s1.id, toStopId: s2.id, walkMeters, walkMin },
          { fromStopId: s2.id, toStopId: s1.id, walkMeters, walkMin },
        );
      }
    }
  }
  transfers.sort(
    (a, b) =>
      a.fromStopId - b.fromStopId || a.walkMeters - b.walkMeters || a.toStopId - b.toStopId,
  );

  // 8. Build compact offline search index (places + quadras + stops + lines)
  const searchIndex: OfflineSearchEntry[] = [];

  for (const place of CURATED_PLANO_PILOTO_PLACES) {
    const stopIds = findNearestStopIds(
      place.lat,
      place.lon,
      stops,
      activeStopById,
      place.preferredStopIds ?? [],
      850,
      4,
    );
    if (stopIds.length === 0) continue;
    searchIndex.push({
      id: `place:${place.id}`,
      kind: 'place',
      label: place.label,
      subtitle: place.subtitle,
      tokens: normalizeSearchText(`${place.label} ${place.subtitle} ${place.aliases.join(' ')}`),
      lat: roundCoord(place.lat),
      lon: roundCoord(place.lon),
      stopIds,
    });
  }

  const quadraSeeds = buildPlanoPilotoQuadraSeeds(stops);
  for (const q of quadraSeeds) {
    const stopIds = findNearestStopIds(q.lat, q.lon, stops, activeStopById, [], 950, 4);
    if (stopIds.length === 0) continue;
    searchIndex.push({
      id: `quadra:${q.id}`,
      kind: 'quadra',
      label: q.label,
      subtitle: q.subtitle,
      tokens: normalizeSearchText(`${q.label} ${q.subtitle} ${q.aliases.join(' ')}`),
      lat: q.lat,
      lon: q.lon,
      stopIds,
    });
  }

  for (const stop of stops) {
    const lineTotal = lineCountPerStop.get(stop.id)?.size ?? 0;
    const rawAddr = rawAddressByStopId.get(stop.id) ?? stop.name;
    searchIndex.push({
      id: `stop:${stop.id}`,
      kind: 'stop',
      label: stop.isTerminal ? stop.name : `${stop.name} (#${stop.id})`,
      subtitle: stop.isTerminal
        ? `Terminal · ${lineTotal} linhas`
        : `Parada ${stop.id} · ${lineTotal} linhas`,
      tokens: normalizeSearchText(`parada ${stop.id} ${stop.name} ${rawAddr}`),
      lat: stop.lat,
      lon: stop.lon,
      stopIds: [stop.id],
    });
  }

  for (const line of lines) {
    const fareText =
      line.fareBrl > 0 ? `R$ ${line.fareBrl.toFixed(2).replace('.', ',')}` : 'Tarifa SEMOB';
    const noDot = line.number.replace('.', '');
    searchIndex.push({
      id: `line:${line.number}`,
      kind: 'line',
      label: `${line.number} — ${line.name}`,
      subtitle: `${fareText} · ${line.directions.join(' / ')}`,
      tokens: normalizeSearchText(`linha ${line.number} ${noDot} ${line.name}`),
      lineNumber: line.number,
    });
  }

  return {
    schemaVersion: APP_IDENTITY.transitSchemaVersion,
    generatedAtIso: options.generatedAtIso ?? new Date().toISOString(),
    source: options.source ?? SEMOB_API.restBaseUrl,
    region: 'plano-piloto',
    stats: {
      totalStops: stops.length,
      totalLines: lines.length,
      totalPatterns: patterns.length,
      totalTransfers: transfers.length,
      totalSearchEntries: searchIndex.length,
    },
    stops,
    lines,
    patterns,
    transfers,
    searchIndex,
  };
}

export interface BundleValidationReport {
  referenceLinesVerified: string[];
  tripConnectivity: Array<{
    tripId: string;
    directLines: string[];
    oneTransferPairsCount: number;
  }>;
}

/**
 * Validates structural and domain invariants on a generated `TransitBundle`
 * (6 reference lines, 4 reference trips direct + 1-transfer connectivity, and offline search).
 * Throws an Error if any safety threshold or invariant fails.
 */
export function validatePlanoPilotoBundle(bundle: TransitBundle): BundleValidationReport {
  if (bundle.schemaVersion !== 1 || bundle.region !== 'plano-piloto') {
    throw new Error('Invalid TransitBundle header or schemaVersion.');
  }
  if (bundle.stops.length < 200 || bundle.lines.length < 200 || bundle.patterns.length < 300) {
    throw new Error(
      `Bundle suspiciously small: stops=${bundle.stops.length}, lines=${bundle.lines.length}, patterns=${bundle.patterns.length}`,
    );
  }

  const stopIds = new Set(bundle.stops.map((s) => s.id));
  const lineSet = new Set(bundle.lines.map((l) => l.number));

  // Verify all 6 reference lines
  for (const refLine of REFERENCE_LINES) {
    if (!lineSet.has(refLine)) {
      throw new Error(`Missing reference line in catalog: ${refLine}`);
    }
    const pats = bundle.patterns.filter((p) => p.lineNumber === refLine);
    if (pats.length === 0) {
      throw new Error(`Missing patterns for reference line: ${refLine}`);
    }
    for (const pat of pats) {
      if (pat.stops.length < 2) {
        throw new Error(`Pattern ${pat.id} has fewer than 2 Plano Piloto stops`);
      }
      if (pat.departures.weekday.length === 0) {
        throw new Error(`Pattern ${pat.id} has empty weekday departures`);
      }
      if (pat.shape.length < 2) {
        throw new Error(`Pattern ${pat.id} has degenerate shape`);
      }
      for (let i = 1; i < pat.stops.length; i += 1) {
        const prev = pat.stops[i - 1]!;
        const curr = pat.stops[i]!;
        if (curr.distMeters < prev.distMeters || curr.offsetMin < prev.offsetMin) {
          throw new Error(`Non-monotonic stop sequence in ${pat.id} at index ${i}`);
        }
      }
    }
  }

  // Build footpath lookup
  const walkNeighbors = new Map<number, Set<number>>();
  for (const sid of stopIds) {
    walkNeighbors.set(sid, new Set([sid]));
  }
  for (const tx of bundle.transfers) {
    walkNeighbors.get(tx.fromStopId)?.add(tx.toStopId);
  }

  const scheduledPatterns = bundle.patterns.filter(
    (p) =>
      p.departures.weekday.length > 0 ||
      p.departures.saturday.length > 0 ||
      p.departures.sunday.length > 0,
  );

  const tripConnectivity: BundleValidationReport['tripConnectivity'] = [];

  for (const trip of REFERENCE_TRIPS) {
    const origSet = new Set(trip.originStopCodes.filter((id) => stopIds.has(id)));
    const destSet = new Set(trip.destinationStopCodes.filter((id) => stopIds.has(id)));
    if (origSet.size === 0 || destSet.size === 0) {
      throw new Error(`Reference trip ${trip.id} missing origin or destination stops in bundle`);
    }

    const directLines = new Set<string>();
    const reachableAfterLeg1 = new Map<number, Set<string>>();

    for (const pat of scheduledPatterns) {
      for (let i = 0; i < pat.stops.length; i += 1) {
        const sA = pat.stops[i]!;
        if (!origSet.has(sA.stopId)) continue;
        for (let j = i + 1; j < pat.stops.length; j += 1) {
          const sB = pat.stops[j]!;
          if (destSet.has(sB.stopId)) {
            directLines.add(pat.lineNumber);
          }
          let linesAtStop = reachableAfterLeg1.get(sB.stopId);
          if (!linesAtStop) {
            linesAtStop = new Set<string>();
            reachableAfterLeg1.set(sB.stopId, linesAtStop);
          }
          linesAtStop.add(pat.lineNumber);
        }
      }
    }

    const transferPairs = new Set<string>();
    for (const [midStop, leg1Lines] of reachableAfterLeg1.entries()) {
      const candidates = walkNeighbors.get(midStop) ?? new Set([midStop]);
      for (const boardStop of candidates) {
        for (const pat2 of scheduledPatterns) {
          for (let i = 0; i < pat2.stops.length; i += 1) {
            if (pat2.stops[i]!.stopId !== boardStop) continue;
            let hitsDest = false;
            for (let j = i + 1; j < pat2.stops.length; j += 1) {
              if (destSet.has(pat2.stops[j]!.stopId)) {
                hitsDest = true;
                break;
              }
            }
            if (hitsDest) {
              for (const l1 of leg1Lines) {
                if (l1 !== pat2.lineNumber) {
                  transferPairs.add(`${l1}->${pat2.lineNumber}`);
                }
              }
            }
            break;
          }
        }
      }
    }

    if (directLines.size === 0 && transferPairs.size === 0) {
      throw new Error(`Reference trip ${trip.id} is unreachable in Plano Piloto graph`);
    }
    if (transferPairs.size === 0) {
      throw new Error(`Reference trip ${trip.id} has zero 1-transfer options`);
    }

    tripConnectivity.push({
      tripId: trip.id,
      directLines: [...directLines].sort(),
      oneTransferPairsCount: transferPairs.size,
    });
  }

  // Verify offline search index resolves all key queries
  const requiredQueries = [
    'SQN 411',
    'Ministerio das Comunicacoes',
    'APCEF',
    'Hospital Santa Lucia Sul',
    'Clube da Aeronautica',
    'Rodoviaria',
    '116.1',
  ];
  for (const q of requiredQueries) {
    const hits = searchOfflineIndex(bundle.searchIndex, q, { limit: 3 });
    if (hits.length === 0) {
      throw new Error(`Offline search index failed to resolve required query: "${q}"`);
    }
  }

  return {
    referenceLinesVerified: [...REFERENCE_LINES],
    tripConnectivity,
  };
}
