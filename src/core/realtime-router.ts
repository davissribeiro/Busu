import { TELEMETRY_LIMITS } from '../config/semob.ts';
import type { LiveGpsSnapshot, SemobGpsClient } from './gps-client.ts';
import {
  planRoute,
  type RouteComparison,
  type RouteQuery,
  type TransitGraphIndex,
} from './router.ts';
import type { NormalizedLiveBus } from '../types/semob.ts';
import type { TransitPattern } from '../types/transit.ts';

const REF_LAT_RAD = (-15.79 * Math.PI) / 180;
const METERS_PER_DEG_LAT = 110_540;
const METERS_PER_DEG_LON = 111_320 * Math.cos(REF_LAT_RAD);

/** Maximum perpendicular distance (m) from a pattern shape to treat a bus as actively on-route. */
const MAX_BUS_SNAP_DISTANCE_METERS = 220;

export interface SnappedLiveBus {
  bus: NormalizedLiveBus;
  patternId: string;
  lineNumber: string;
  /** Distance from pattern origin along `pattern.shape` (scaled to `pattern.lengthMeters`). */
  arcMeters: number;
  /** Perpendicular distance (m) from bus GPS point to the pattern polyline. */
  perpMeters: number;
  /** Progress fraction along pattern [0, 1]. */
  progressRatio: number;
  /** Blended corridor speed (km/h) used for stable ETA estimation. */
  effectiveSpeedKmh: number;
  /** Next upcoming Plano Piloto stop ID along the pattern, if any. */
  nextStopId: number | null;
}

export interface LiveStopEta {
  bus: SnappedLiveBus;
  remainingMeters: number;
  /** Estimated minutes from `nowMin` until arrival at the target stop. */
  etaMinutes: number;
  /** Estimated arrival time in minutes since midnight. */
  arrivalMin: number;
}

export interface RealtimeRouteComparison extends RouteComparison {
  baseline: RouteComparison;
  gps: LiveGpsSnapshot;
  snappedBuses: SnappedLiveBus[];
  /** Pattern IDs / route option IDs whose boarding wait time was adjusted by live GPS. */
  realtimeAdjustedOptionIds: string[];
  /** True when at least one route option reflects live GPS bus positions. */
  hasRealtimeAdjustments: boolean;
}

function segmentBearingDeg(dx: number, dy: number): number {
  // Compass bearing: 0° = North (+y), 90° = East (+x)
  const rad = Math.atan2(dx, dy);
  return ((rad * 180) / Math.PI + 360) % 360;
}

function headingDeltaDeg(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

function computePatternScheduledSpeedKmh(pattern: TransitPattern): number {
  const km = pattern.lengthMeters / 1000;
  const hours = Math.max(pattern.durationMin, 5) / 60;
  const raw = km / hours;
  return Math.min(
    TELEMETRY_LIMITS.maxEstimatedSpeedKmh,
    Math.max(TELEMETRY_LIMITS.minEstimatedSpeedKmh, raw),
  );
}

/**
 * Projects a live bus onto a specific `TransitPattern`'s simplified shape.
 * Uses a heading-alignment penalty so buses on divided avenues or loops snap to the matching carriageway.
 */
export function snapBusToPattern(
  bus: NormalizedLiveBus,
  pattern: TransitPattern,
): SnappedLiveBus | null {
  const coords = pattern.shape;
  if (coords.length < 2) return null;

  const px = bus.lon * METERS_PER_DEG_LON;
  const py = bus.lat * METERS_PER_DEG_LAT;

  let shapeTotalMeters = 0;
  let bestScore = Infinity;
  let bestArc = 0;
  let bestPerp = Infinity;

  for (let i = 0; i < coords.length - 1; i += 1) {
    const p1 = coords[i]!;
    const p2 = coords[i + 1]!;
    const x1 = p1[0] * METERS_PER_DEG_LON;
    const y1 = p1[1] * METERS_PER_DEG_LAT;
    const x2 = p2[0] * METERS_PER_DEG_LON;
    const y2 = p2[1] * METERS_PER_DEG_LAT;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 1e-4) continue;

    let t = ((px - x1) * dx + (py - y1) * dy) / (segLen * segLen);
    if (t < 0) t = 0;
    else if (t > 1) t = 1;

    const perp = Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    if (perp <= MAX_BUS_SNAP_DISTANCE_METERS) {
      let headingPenalty = 0;
      if (bus.headingDeg !== null && (bus.speedKmh === null || bus.speedKmh >= 3)) {
        const segBearing = segmentBearingDeg(dx, dy);
        const delta = headingDeltaDeg(bus.headingDeg, segBearing);
        // Penalize opposite-direction segments (~60m equivalent) so divided lanes disambiguate cleanly
        headingPenalty = (delta / 180) * 60;
      }
      const score = perp + headingPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestPerp = perp;
        bestArc = shapeTotalMeters + t * segLen;
      }
    }

    shapeTotalMeters += segLen;
  }

  if (bestPerp > MAX_BUS_SNAP_DISTANCE_METERS || shapeTotalMeters < 50) {
    return null;
  }

  // Scale shape arc onto the full pattern length (minor simplification drift compensation)
  const scale = pattern.lengthMeters > 0 ? pattern.lengthMeters / shapeTotalMeters : 1;
  const arcMeters = Math.min(pattern.lengthMeters, Math.max(0, Math.round(bestArc * scale)));
  const progressRatio =
    pattern.lengthMeters > 0 ? Math.min(1, Math.max(0, arcMeters / pattern.lengthMeters)) : 0;

  // Blend instantaneous speed with scheduled corridor average so red-light stops don't explode ETA
  const scheduledKmh = computePatternScheduledSpeedKmh(pattern);
  const effectiveSpeedKmh =
    bus.speedKmh !== null && bus.speedKmh >= 6
      ? Math.round((0.35 * Math.min(bus.speedKmh, 50) + 0.65 * scheduledKmh) * 10) / 10
      : Math.round(scheduledKmh * 10) / 10;

  const nextStop = pattern.stops.find((s) => s.distMeters >= arcMeters - 30);

  return {
    bus,
    patternId: pattern.id,
    lineNumber: pattern.lineNumber,
    arcMeters,
    perpMeters: Math.round(bestPerp * 10) / 10,
    progressRatio: Math.round(progressRatio * 1000) / 1000,
    effectiveSpeedKmh,
    nextStopId: nextStop?.stopId ?? null,
  };
}

/**
 * Snaps a list of cleaned live buses onto their matching `TransitPattern`s in the graph.
 * Respects the Etapa 1 finding that `CIRCULAR` lines report `IDA`/`VOLTA` in `/posicao`.
 */
export function snapLiveBusesToGraph(
  index: TransitGraphIndex,
  vehicles: readonly NormalizedLiveBus[],
): SnappedLiveBus[] {
  const patternsByLine = new Map<string, TransitPattern[]>();
  for (const pat of index.bundle.patterns) {
    const list = patternsByLine.get(pat.lineNumber);
    if (list) list.push(pat);
    else patternsByLine.set(pat.lineNumber, [pat]);
  }

  const snapped: SnappedLiveBus[] = [];

  for (const bus of vehicles) {
    const candidates = patternsByLine.get(bus.lineNumber);
    if (!candidates || candidates.length === 0) continue;

    let narrowed = candidates;
    if (candidates.length > 1 && bus.reportedDirection && bus.reportedDirection !== 'CIRCULAR') {
      const dirMatched = candidates.filter((p) => p.direction === bus.reportedDirection);
      if (dirMatched.length > 0) narrowed = dirMatched;
    }

    let bestSnap: SnappedLiveBus | null = null;
    for (const pat of narrowed) {
      const candidate = snapBusToPattern(bus, pat);
      if (!candidate) continue;
      if (!bestSnap || candidate.perpMeters < bestSnap.perpMeters) {
        bestSnap = candidate;
      }
    }

    if (bestSnap) {
      snapped.push(bestSnap);
    }
  }

  return snapped;
}

/**
 * Estimates when a snapped live bus will reach a stop at `targetDistMeters` along `pattern`.
 * Returns `null` if the bus has already passed the stop (beyond 80m) and is not a circular wrap.
 */
export function estimateLiveBusArrivalAtStop(
  snapped: SnappedLiveBus,
  pattern: TransitPattern,
  targetDistMeters: number,
  nowMin: number,
): LiveStopEta | null {
  let remainingMeters = targetDistMeters - snapped.arcMeters;

  if (remainingMeters < -80) {
    // On circular loops, allow wrap-around only when the bus is close to finishing its current loop
    const distToLoopEnd = pattern.lengthMeters - snapped.arcMeters;
    if (pattern.direction === 'CIRCULAR' && distToLoopEnd <= 4000 && targetDistMeters <= 6000) {
      remainingMeters = distToLoopEnd + targetDistMeters;
    } else {
      return null;
    }
  }

  if (remainingMeters < 0) remainingMeters = 0;

  const speedMps = (snapped.effectiveSpeedKmh * 1000) / 3600;
  const rawTravelSeconds = remainingMeters / Math.max(speedMps, 2.5);

  // Discount a conservative portion of signal age since the bus moved since its last ping
  const ageAdvanceSeconds = snapped.bus.speedKmh !== null && snapped.bus.speedKmh < 3
    ? 0
    : Math.min(snapped.bus.ageSeconds * 0.65, rawTravelSeconds);
  const netSeconds = Math.max(0, rawTravelSeconds - ageAdvanceSeconds);

  const etaMinutes = Math.round(netSeconds / 60);
  if (etaMinutes > 90) return null;

  return {
    bus: snapped,
    remainingMeters: Math.round(remainingMeters),
    etaMinutes,
    arrivalMin: nowMin + etaMinutes,
  };
}

/**
 * Computes real-time arrivals for a specific `(patternId, stopIndex)` sorted earliest-first.
 */
export function getLiveEtasForPatternStop(
  index: TransitGraphIndex,
  snappedBuses: readonly SnappedLiveBus[],
  patternId: string,
  stopIndex: number,
  nowMin: number,
): LiveStopEta[] {
  const pattern = index.patternById.get(patternId);
  const targetStop = pattern?.stops[stopIndex];
  if (!pattern || !targetStop) return [];

  const etas: LiveStopEta[] = [];
  for (const sb of snappedBuses) {
    if (sb.patternId !== patternId) continue;
    const eta = estimateLiveBusArrivalAtStop(sb, pattern, targetStop.distMeters, nowMin);
    if (eta) etas.push(eta);
  }
  etas.sort((a, b) => a.arrivalMin - b.arrivalMin || a.bus.bus.ageSeconds - b.bus.bus.ageSeconds);
  return etas;
}

/**
 * Collects the set of relevant bus line numbers from a baseline `RouteComparison`
 * so live GPS queries filter strictly to the routes on screen.
 */
export function collectRouteLineNumbers(comparison: RouteComparison): string[] {
  const lines = new Set<string>();
  for (const opt of [...comparison.directOptions, ...comparison.transferOptions]) {
    for (const leg of opt.legs) {
      lines.add(leg.lineNumber);
    }
  }
  return [...lines].sort();
}

/**
 * Applies live GPS positions to adjust wait times, transfer feasibility, and direct vs. 1-transfer
 * comparison on top of the offline RAPTOR baseline.
 */
export function applyRealtimeToRoute(
  index: TransitGraphIndex,
  query: RouteQuery,
  baseline: RouteComparison,
  gps: LiveGpsSnapshot,
): RealtimeRouteComparison {
  if (gps.status !== 'online' || gps.vehicles.length === 0) {
    return {
      ...baseline,
      baseline,
      gps,
      snappedBuses: [],
      realtimeAdjustedOptionIds: [],
      hasRealtimeAdjustments: false,
    };
  }

  const snappedBuses = snapLiveBusesToGraph(index, gps.vehicles);
  if (snappedBuses.length === 0) {
    return {
      ...baseline,
      baseline,
      gps,
      snappedBuses: [],
      realtimeAdjustedOptionIds: [],
      hasRealtimeAdjustments: false,
    };
  }

  const busesByPattern = new Map<string, SnappedLiveBus[]>();
  for (const sb of snappedBuses) {
    const list = busesByPattern.get(sb.patternId);
    if (list) list.push(sb);
    else busesByPattern.set(sb.patternId, [sb]);
  }

  const nowMin = query.departureMin;

  const adjusted = planRoute(index, {
    ...query,
    adjustBoardTimeMin: ({ patternId, boardStopIndex, scheduledBoardMin, readyAtStopMin }) => {
      const pattern = index.patternById.get(patternId);
      const candidates = busesByPattern.get(patternId);
      if (!pattern || !candidates || candidates.length === 0) return null;

      const targetStop = pattern.stops[boardStopIndex];
      if (!targetStop) return null;

      let bestLiveBoardMin: number | null = null;
      for (const sb of candidates) {
        const eta = estimateLiveBusArrivalAtStop(sb, pattern, targetStop.distMeters, nowMin);
        if (!eta) continue;
        // Must still be catchable once the user arrives at the stop
        if (eta.arrivalMin < readyAtStopMin) continue;
        // Only adjust when live bus is reasonably near the requested window (within 35 min of scheduled, or earlier!)
        const deltaFromScheduled = eta.arrivalMin - scheduledBoardMin;
        if (deltaFromScheduled > 35) continue;

        if (bestLiveBoardMin === null || eta.arrivalMin < bestLiveBoardMin) {
          bestLiveBoardMin = eta.arrivalMin;
        }
      }

      return bestLiveBoardMin;
    },
  });

  const realtimeAdjustedOptionIds: string[] = [];
  for (const opt of [...adjusted.directOptions, ...adjusted.transferOptions]) {
    if (opt.legs.some((leg) => leg.isRealtimeAdjusted)) {
      realtimeAdjustedOptionIds.push(opt.id);
    }
  }

  return {
    ...adjusted,
    baseline,
    gps,
    snappedBuses,
    realtimeAdjustedOptionIds,
    hasRealtimeAdjustments: realtimeAdjustedOptionIds.length > 0,
  };
}

/**
 * Full end-to-end helper: calculates offline RAPTOR baseline, fetches live GPS strictly for
 * the relevant lines, and returns the real-time adjusted comparison with clear fallback status.
 */
export async function planRouteWithRealtime(
  index: TransitGraphIndex,
  query: RouteQuery,
  gpsClient: SemobGpsClient,
  options: { extraLines?: readonly string[]; forceRefresh?: boolean } = {},
): Promise<RealtimeRouteComparison> {
  const baseline = planRoute(index, query);
  const routeLines = collectRouteLineNumbers(baseline);
  const requestedLines = [...new Set([...routeLines, ...(options.extraLines ?? [])])];

  const gps = await gpsClient.fetchLivePositions(requestedLines, {
    forceRefresh: options.forceRefresh,
  });

  return applyRealtimeToRoute(index, query, baseline, gps);
}

/**
 * Computes non-negative remaining minutes until `targetArrivalMin` from `nowMin` (handles midnight wrap).
 */
export function computeMinutesUntilArrival(targetArrivalMin: number, nowMin: number): number {
  let diff = Math.round(targetArrivalMin - nowMin);
  if (diff < -720) diff += 1440;
  return Math.max(0, diff);
}

/**
 * Formats unmistakable Moovit-style green live bus ETA text for a boarding stop.
 */
export function formatLiveArrivalLabel(remainingMinutes: number): string {
  const mins = Math.max(0, Math.round(remainingMinutes));
  if (mins <= 0) return 'Chegando agora';
  if (mins === 1) return 'Chega em 1 min';
  return `Chega em ${mins} min`;
}

