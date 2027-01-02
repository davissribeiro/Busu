import { PIPELINE_LIMITS } from '../config/semob.ts';
import { haversineMeters } from '../pipeline/build-plano-piloto.ts';
import type {
  CanonicalDirection,
  FootpathTransfer,
  PatternStop,
  ServiceDayType,
  TransitBundle,
  TransitLine,
  TransitPattern,
  TransitStop,
} from '../types/transit.ts';

export interface RoutePoint {
  label: string;
  lat: number;
  lon: number;
  /** Optional explicit stop IDs (e.g., from offline search entry or selected stop). */
  stopIds?: readonly number[];
}

export interface RouteQuery {
  origin: RoutePoint;
  destination: RoutePoint;
  /** Requested departure time in minutes since midnight (0..1439). */
  departureMin: number;
  dayType: ServiceDayType;
  /** Maximum walking distance (m) from origin/destination to boarding/alighting stops. Default: 600. */
  maxWalkMeters?: number;
  /** Minimum safety margin (minutes) required to transfer between buses. Default: 3. */
  minTransferBufferMin?: number;
  /** Minimum total time saved (minutes) to recommend 1-transfer over direct. Default: 5. */
  minTransferGainMin?: number;
  /** Maximum wait time (minutes) at a stop. Default: 90. */
  maxWaitMin?: number;
  /** Maximum number of distinct options returned per category (direct / transfer). Default: 5. */
  maxResultsPerCategory?: number;
  /**
   * Optional real-time override hook (Etapa 5): given a pattern and scheduled departure at board stop,
   * returns adjusted boarding time in minutes since midnight (or null to keep scheduled).
   */
  adjustBoardTimeMin?: (params: {
    patternId: string;
    lineNumber: string;
    boardStopId: number;
    boardStopIndex: number;
    scheduledBoardMin: number;
    readyAtStopMin: number;
  }) => number | null;
}

export interface TransitLeg {
  patternId: string;
  lineNumber: string;
  lineName: string;
  direction: CanonicalDirection;
  fareBrl: number;
  boardStop: TransitStop;
  alightStop: TransitStop;
  boardStopIndex: number;
  alightStopIndex: number;
  stopsCount: number;
  scheduledDepartureMin: number;
  boardMin: number;
  alightMin: number;
  waitMin: number;
  rideMin: number;
  distanceMeters: number;
  /** True when `boardMin` was adjusted by real-time GPS (Etapa 5). */
  isRealtimeAdjusted: boolean;
}

export interface TransferStep {
  fromStop: TransitStop;
  toStop: TransitStop;
  walkMeters: number;
  walkMin: number;
  waitMin: number;
  bufferMin: number;
}

export interface RouteOption {
  id: string;
  kind: 'direct' | 'transfer';
  originLabel: string;
  destinationLabel: string;
  departureMin: number;
  arrivalMin: number;
  totalDurationMin: number;
  originWalkMeters: number;
  originWalkMin: number;
  destWalkMeters: number;
  destWalkMin: number;
  totalWalkMeters: number;
  totalWalkMin: number;
  totalWaitMin: number;
  totalRideMin: number;
  /** Estimated DF Bilhete Único integrated fare (highest single fare across legs). */
  estimatedFareBrl: number;
  legs: [TransitLeg] | [TransitLeg, TransitLeg];
  transfer?: TransferStep;
}

export type RouteRecommendation = 'direct' | 'transfer_faster' | 'transfer_only' | 'none';

export interface RouteComparison {
  query: {
    originLabel: string;
    destinationLabel: string;
    departureMin: number;
    dayType: ServiceDayType;
    minTransferGainMin: number;
    minTransferBufferMin: number;
    maxWalkMetersUsed: number;
  };
  directOptions: RouteOption[];
  transferOptions: RouteOption[];
  bestDirect: RouteOption | null;
  bestTransfer: RouteOption | null;
  /**
   * Positive means `bestTransfer` arrives earlier than `bestDirect` by N minutes.
   * Negative means `bestDirect` is faster. `null` when either category has no options.
   */
  timeSavedWithTransferMin: number | null;
  recommendation: RouteRecommendation;
  recommendationReason: string;
}

interface StopPatternOccurrence {
  patternIndex: number;
  stopIndex: number;
}

export interface TransitGraphIndex {
  readonly bundle: TransitBundle;
  readonly stopById: ReadonlyMap<number, TransitStop>;
  readonly lineByNumber: ReadonlyMap<string, TransitLine>;
  readonly patternById: ReadonlyMap<string, TransitPattern>;
  readonly occurrencesByStopId: ReadonlyMap<number, readonly StopPatternOccurrence[]>;
  readonly transfersFromStopId: ReadonlyMap<number, readonly FootpathTransfer[]>;
}

const MINUTES_PER_DAY = 1440;
const FALLBACK_MAX_WALK_METERS = 950;

/**
 * Builds an in-memory adjacency & inverted pattern index for sub-millisecond RAPTOR routing.
 */
export function createTransitGraphIndex(bundle: TransitBundle): TransitGraphIndex {
  const stopById = new Map<number, TransitStop>(bundle.stops.map((s) => [s.id, s]));
  const lineByNumber = new Map<string, TransitLine>(bundle.lines.map((l) => [l.number, l]));
  const patternById = new Map<string, TransitPattern>(bundle.patterns.map((p) => [p.id, p]));

  const occMap = new Map<number, StopPatternOccurrence[]>();
  for (let pIdx = 0; pIdx < bundle.patterns.length; pIdx += 1) {
    const pat = bundle.patterns[pIdx]!;
    for (let sIdx = 0; sIdx < pat.stops.length; sIdx += 1) {
      const stopId = pat.stops[sIdx]!.stopId;
      const list = occMap.get(stopId);
      if (list) list.push({ patternIndex: pIdx, stopIndex: sIdx });
      else occMap.set(stopId, [{ patternIndex: pIdx, stopIndex: sIdx }]);
    }
  }

  const txMap = new Map<number, FootpathTransfer[]>();
  for (const tx of bundle.transfers) {
    const list = txMap.get(tx.fromStopId);
    if (list) list.push(tx);
    else txMap.set(tx.fromStopId, [tx]);
  }

  return {
    bundle,
    stopById,
    lineByNumber,
    patternById,
    occurrencesByStopId: occMap,
    transfersFromStopId: txMap,
  };
}

interface CandidateStopAccess {
  stop: TransitStop;
  walkMeters: number;
  walkMin: number;
}

function walkMinutesForMeters(meters: number): number {
  if (meters <= 20) return 0;
  return Math.max(1, Math.ceil(meters / PIPELINE_LIMITS.walkMetersPerMin));
}

/**
 * Finds candidate Plano Piloto stops near a `RoutePoint` within `maxWalkMeters`.
 * Respects explicit `point.stopIds` (e.g., from offline search) plus nearby physical stops.
 */
export function findAccessStops(
  index: TransitGraphIndex,
  point: RoutePoint,
  maxWalkMeters: number,
): { candidates: CandidateStopAccess[]; effectiveRadiusMeters: number } {
  const collectWithin = (radiusM: number): CandidateStopAccess[] => {
    const byId = new Map<number, CandidateStopAccess>();

    if (point.stopIds) {
      for (const sid of point.stopIds) {
        const stop = index.stopById.get(sid);
        if (!stop) continue;
        const dist = Math.round(haversineMeters(point.lat, point.lon, stop.lat, stop.lon));
        if (dist <= Math.max(radiusM, 900)) {
          byId.set(sid, { stop, walkMeters: dist, walkMin: walkMinutesForMeters(dist) });
        }
      }
    }

    const latDelta = radiusM / 110_000 + 0.001;
    const lonDelta = radiusM / 105_000 + 0.001;
    for (const stop of index.bundle.stops) {
      if (byId.has(stop.id)) continue;
      if (Math.abs(stop.lat - point.lat) > latDelta || Math.abs(stop.lon - point.lon) > lonDelta) {
        continue;
      }
      const dist = Math.round(haversineMeters(point.lat, point.lon, stop.lat, stop.lon));
      if (dist <= radiusM) {
        byId.set(stop.id, { stop, walkMeters: dist, walkMin: walkMinutesForMeters(dist) });
      }
    }

    return [...byId.values()].sort((a, b) => a.walkMeters - b.walkMeters || a.stop.id - b.stop.id);
  };

  const primary = collectWithin(maxWalkMeters);
  if (primary.length > 0) {
    return { candidates: primary, effectiveRadiusMeters: maxWalkMeters };
  }

  if (maxWalkMeters < FALLBACK_MAX_WALK_METERS) {
    const expanded = collectWithin(FALLBACK_MAX_WALK_METERS);
    if (expanded.length > 0) {
      return { candidates: expanded, effectiveRadiusMeters: FALLBACK_MAX_WALK_METERS };
    }
  }

  return { candidates: [], effectiveRadiusMeters: maxWalkMeters };
}

/**
 * Binary searches the earliest departure `d` in sorted `departures` such that `d + offsetMin >= readyMin`.
 * Supports overnight wrap (`d + 1440`) when `readyMin` is late at night within `maxWaitMin`.
 */
function findEarliestDeparture(
  departures: readonly number[],
  offsetMin: number,
  readyMin: number,
  maxWaitMin: number,
): { terminalDepMin: number; boardMin: number } | null {
  if (departures.length === 0) return null;

  const target = readyMin - offsetMin;
  let lo = 0;
  let hi = departures.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (departures[mid]! < target) lo = mid + 1;
    else hi = mid;
  }

  if (lo < departures.length) {
    const dep = departures[lo]!;
    const boardMin = dep + offsetMin;
    if (boardMin - readyMin <= maxWaitMin) {
      return { terminalDepMin: dep, boardMin };
    }
    return null;
  }

  // Check next-day early morning departure (overnight wrap near midnight)
  const firstNextDay = departures[0]! + MINUTES_PER_DAY;
  const boardMin = firstNextDay + offsetMin;
  if (boardMin >= readyMin && boardMin - readyMin <= maxWaitMin) {
    return { terminalDepMin: firstNextDay, boardMin };
  }

  return null;
}

function buildLeg(
  index: TransitGraphIndex,
  pattern: TransitPattern,
  boardIdx: number,
  alightIdx: number,
  terminalDepMin: number,
  readyAtStopMin: number,
  adjustBoardTimeMin?: RouteQuery['adjustBoardTimeMin'],
): TransitLeg {
  const boardStopPat = pattern.stops[boardIdx]!;
  const alightStopPat = pattern.stops[alightIdx]!;
  const boardStop = index.stopById.get(boardStopPat.stopId)!;
  const alightStop = index.stopById.get(alightStopPat.stopId)!;
  const line = index.lineByNumber.get(pattern.lineNumber);

  const scheduledBoardMin = terminalDepMin + boardStopPat.offsetMin;
  const overrideBoardMin = adjustBoardTimeMin?.({
    patternId: pattern.id,
    lineNumber: pattern.lineNumber,
    boardStopId: boardStop.id,
    boardStopIndex: boardIdx,
    scheduledBoardMin,
    readyAtStopMin,
  });

  const isRealtimeAdjusted =
    typeof overrideBoardMin === 'number' &&
    Number.isFinite(overrideBoardMin) &&
    overrideBoardMin >= readyAtStopMin;
  const boardMin = isRealtimeAdjusted ? Math.round(overrideBoardMin) : scheduledBoardMin;
  const rideMin = Math.max(1, alightStopPat.offsetMin - boardStopPat.offsetMin);
  const alightMin = boardMin + rideMin;

  return {
    patternId: pattern.id,
    lineNumber: pattern.lineNumber,
    lineName: line?.name ?? `Linha ${pattern.lineNumber}`,
    direction: pattern.direction,
    fareBrl: line?.fareBrl ?? 0,
    boardStop,
    alightStop,
    boardStopIndex: boardIdx,
    alightStopIndex: alightIdx,
    stopsCount: alightIdx - boardIdx,
    scheduledDepartureMin: terminalDepMin,
    boardMin,
    alightMin,
    waitMin: Math.max(0, boardMin - readyAtStopMin),
    rideMin,
    distanceMeters: Math.max(0, alightStopPat.distMeters - boardStopPat.distMeters),
    isRealtimeAdjusted,
  };
}

interface Round1Arrival {
  arrivalMin: number;
  originAccess: CandidateStopAccess;
  patternIndex: number;
  boardStopIndex: number;
  alightStopIndex: number;
  terminalDepMin: number;
  boardMin: number;
  lineNumber: string;
}

function compareRouteOptions(a: RouteOption, b: RouteOption): number {
  return (
    a.arrivalMin - b.arrivalMin ||
    a.totalDurationMin - b.totalDurationMin ||
    a.totalWalkMeters - b.totalWalkMeters ||
    a.legs[0].lineNumber.localeCompare(b.legs[0].lineNumber, 'pt-BR', { numeric: true })
  );
}

/**
 * Formats minutes since midnight (supporting >1440 wrap) as `"HH:MM"`.
 */
export function formatMinutesAsTime(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hh = String(Math.floor(normalized / 60)).padStart(2, '0');
  const mm = String(normalized % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Local RAPTOR-style router (Round 1: direct buses; Round 2: 1 transfer with footpath relaxation).
 * Runs fully offline over the Plano Piloto graph and compares Direct vs. 1 Integration explicitly.
 */
export function planRoute(index: TransitGraphIndex, query: RouteQuery): RouteComparison {
  const maxWalkMeters = query.maxWalkMeters ?? 600;
  const minTransferBufferMin = query.minTransferBufferMin ?? 3;
  const minTransferGainMin = query.minTransferGainMin ?? 5;
  const maxWaitMin = query.maxWaitMin ?? 90;
  const maxResults = query.maxResultsPerCategory ?? 5;

  const originSearch = findAccessStops(index, query.origin, maxWalkMeters);
  const destSearch = findAccessStops(index, query.destination, maxWalkMeters);

  const effectiveMaxWalk = Math.max(
    originSearch.effectiveRadiusMeters,
    destSearch.effectiveRadiusMeters,
  );

  const emptyComparison = (reason: string): RouteComparison => ({
    query: {
      originLabel: query.origin.label,
      destinationLabel: query.destination.label,
      departureMin: query.departureMin,
      dayType: query.dayType,
      minTransferGainMin,
      minTransferBufferMin,
      maxWalkMetersUsed: effectiveMaxWalk,
    },
    directOptions: [],
    transferOptions: [],
    bestDirect: null,
    bestTransfer: null,
    timeSavedWithTransferMin: null,
    recommendation: 'none',
    recommendationReason: reason,
  });

  if (originSearch.candidates.length === 0 || destSearch.candidates.length === 0) {
    return emptyComparison(
      'Nenhuma parada da área coberta encontrada próxima à origem ou ao destino.',
    );
  }

  const originAccessByStopId = new Map<number, CandidateStopAccess>(
    originSearch.candidates.map((c) => [c.stop.id, c]),
  );
  const destAccessByStopId = new Map<number, CandidateStopAccess>(
    destSearch.candidates.map((c) => [c.stop.id, c]),
  );

  // =========================================================================
  // ROUND 1: Direct trips + earliest arrival tracking at intermediate stops
  // =========================================================================
  const bestDirectByLine = new Map<string, RouteOption>();
  // Keep up to 3 best distinct-line arrivals per intermediate stop so Round 2 has rich transfer choices
  const round1BestByStop = new Map<number, Map<string, Round1Arrival>>();

  const candidateRound1Patterns = new Set<number>();
  for (const cand of originSearch.candidates) {
    const occs = index.occurrencesByStopId.get(cand.stop.id);
    if (!occs) continue;
    for (const occ of occs) {
      candidateRound1Patterns.add(occ.patternIndex);
    }
  }

  for (const pIdx of candidateRound1Patterns) {
    const pattern = index.bundle.patterns[pIdx]!;
    const departures = pattern.departures[query.dayType];
    if (departures.length === 0) continue;

    // Scan stops forward along pattern; keep track of best boarding stop encountered so far
    let activeBoard: {
      stopIndex: number;
      originAccess: CandidateStopAccess;
      terminalDepMin: number;
      boardMin: number;
      readyAtStopMin: number;
    } | null = null;

    for (let sIdx = 0; sIdx < pattern.stops.length; sIdx += 1) {
      const pStop: PatternStop = pattern.stops[sIdx]!;

      // 1a. If we are already riding this pattern, record alighting at sIdx
      if (activeBoard && sIdx > activeBoard.stopIndex) {
        const legRideMin = Math.max(
          1,
          pStop.offsetMin - pattern.stops[activeBoard.stopIndex]!.offsetMin,
        );
        const alightMin = activeBoard.boardMin + legRideMin;

        // Direct hit on a destination stop?
        const destAccess = destAccessByStopId.get(pStop.stopId);
        if (destAccess) {
          const arrivalMin = alightMin + destAccess.walkMin;
          const existing = bestDirectByLine.get(pattern.lineNumber);
          if (
            !existing ||
            arrivalMin < existing.arrivalMin ||
            (arrivalMin === existing.arrivalMin &&
              activeBoard.originAccess.walkMeters + destAccess.walkMeters <
                existing.totalWalkMeters)
          ) {
            const leg = buildLeg(
              index,
              pattern,
              activeBoard.stopIndex,
              sIdx,
              activeBoard.terminalDepMin,
              activeBoard.readyAtStopMin,
              query.adjustBoardTimeMin,
            );
            const finalArrival = leg.alightMin + destAccess.walkMin;
            const totalWalkMeters = activeBoard.originAccess.walkMeters + destAccess.walkMeters;
            const totalWalkMin = activeBoard.originAccess.walkMin + destAccess.walkMin;
            bestDirectByLine.set(pattern.lineNumber, {
              id: `direct:${pattern.id}:${leg.boardStop.id}->${leg.alightStop.id}`,
              kind: 'direct',
              originLabel: query.origin.label,
              destinationLabel: query.destination.label,
              departureMin: query.departureMin,
              arrivalMin: finalArrival,
              totalDurationMin: finalArrival - query.departureMin,
              originWalkMeters: activeBoard.originAccess.walkMeters,
              originWalkMin: activeBoard.originAccess.walkMin,
              destWalkMeters: destAccess.walkMeters,
              destWalkMin: destAccess.walkMin,
              totalWalkMeters,
              totalWalkMin,
              totalWaitMin: leg.waitMin,
              totalRideMin: leg.rideMin,
              estimatedFareBrl: leg.fareBrl,
              legs: [leg],
            });
          }
        }

        // Record intermediate arrival for Round 2 transfer exploration
        let byLine = round1BestByStop.get(pStop.stopId);
        if (!byLine) {
          byLine = new Map<string, Round1Arrival>();
          round1BestByStop.set(pStop.stopId, byLine);
        }
        const prevArr = byLine.get(pattern.lineNumber);
        if (!prevArr || alightMin < prevArr.arrivalMin) {
          byLine.set(pattern.lineNumber, {
            arrivalMin: alightMin,
            originAccess: activeBoard.originAccess,
            patternIndex: pIdx,
            boardStopIndex: activeBoard.stopIndex,
            alightStopIndex: sIdx,
            terminalDepMin: activeBoard.terminalDepMin,
            boardMin: activeBoard.boardMin,
            lineNumber: pattern.lineNumber,
          });
        }
      }

      // 1b. Can we board (or re-board earlier trip) at sIdx from origin?
      const origAccess = originAccessByStopId.get(pStop.stopId);
      if (origAccess) {
        const readyAtStopMin = query.departureMin + origAccess.walkMin;
        const found = findEarliestDeparture(departures, pStop.offsetMin, readyAtStopMin, maxWaitMin);
        if (found) {
          const overrideBoardMin = query.adjustBoardTimeMin?.({
            patternId: pattern.id,
            lineNumber: pattern.lineNumber,
            boardStopId: pStop.stopId,
            boardStopIndex: sIdx,
            scheduledBoardMin: found.boardMin,
            readyAtStopMin,
          });
          const effectiveBoardMin =
            typeof overrideBoardMin === 'number' &&
            Number.isFinite(overrideBoardMin) &&
            overrideBoardMin >= readyAtStopMin
              ? Math.round(overrideBoardMin)
              : found.boardMin;

          // Switch active boarding if we aren't riding yet, OR if this stop boards an earlier trip,
          // OR same trip with shorter walk from origin.
          if (
            !activeBoard ||
            found.terminalDepMin < activeBoard.terminalDepMin ||
            (found.terminalDepMin === activeBoard.terminalDepMin &&
              origAccess.walkMeters < activeBoard.originAccess.walkMeters)
          ) {
            activeBoard = {
              stopIndex: sIdx,
              originAccess: origAccess,
              terminalDepMin: found.terminalDepMin,
              boardMin: effectiveBoardMin,
              readyAtStopMin,
            };
          }
        }
      }
    }
  }

  // =========================================================================
  // FOOTPATH RELAXATION + ROUND 2: 1-transfer options
  // =========================================================================
  interface TransferBoardingState {
    leg1: Round1Arrival;
    transferFromStopId: number;
    transferWalkMeters: number;
    transferWalkMin: number;
    readyForLeg2Min: number;
  }

  // For each potential leg-2 boarding stop, keep best few transfer arrivals (distinct leg1 lines)
  const transferReadyByStop = new Map<number, TransferBoardingState[]>();

  const pushTransferCandidate = (targetStopId: number, state: TransferBoardingState) => {
    let list = transferReadyByStop.get(targetStopId);
    if (!list) {
      list = [state];
      transferReadyByStop.set(targetStopId, list);
      return;
    }
    const existingIdx = list.findIndex((item) => item.leg1.lineNumber === state.leg1.lineNumber);
    if (existingIdx >= 0) {
      const existing = list[existingIdx]!;
      if (
        state.readyForLeg2Min < existing.readyForLeg2Min ||
        (state.readyForLeg2Min === existing.readyForLeg2Min &&
          state.transferWalkMeters < existing.transferWalkMeters)
      ) {
        list[existingIdx] = state;
      }
      return;
    }
    list.push(state);
    list.sort(
      (a, b) =>
        a.readyForLeg2Min - b.readyForLeg2Min || a.transferWalkMeters - b.transferWalkMeters,
    );
    if (list.length > 6) {
      list.length = 6;
    }
  };

  for (const [midStopId, byLine] of round1BestByStop.entries()) {
    // Keep top 4 fastest lines arriving at each midStop to bound worst-case branching
    const topArrivals = [...byLine.values()]
      .sort((a, b) => a.arrivalMin - b.arrivalMin)
      .slice(0, 4);

    const footpaths = index.transfersFromStopId.get(midStopId) ?? [];

    for (const arr of topArrivals) {
      // Same-stop transfer (0m walk, still enforces minTransferBufferMin)
      pushTransferCandidate(midStopId, {
        leg1: arr,
        transferFromStopId: midStopId,
        transferWalkMeters: 0,
        transferWalkMin: 0,
        readyForLeg2Min: arr.arrivalMin + minTransferBufferMin,
      });

      // Walking footpath transfers (<= 350m from bundle.transfers)
      for (const fp of footpaths) {
        pushTransferCandidate(fp.toStopId, {
          leg1: arr,
          transferFromStopId: midStopId,
          transferWalkMeters: fp.walkMeters,
          transferWalkMin: fp.walkMin,
          readyForLeg2Min: arr.arrivalMin + fp.walkMin + minTransferBufferMin,
        });
      }
    }
  }

  // Only inspect patterns that actually reach a destination stop
  const destPatternIndices = new Set<number>();
  for (const dCand of destSearch.candidates) {
    const occs = index.occurrencesByStopId.get(dCand.stop.id);
    if (!occs) continue;
    for (const occ of occs) {
      destPatternIndices.add(occ.patternIndex);
    }
  }

  const bestTransferByLinePair = new Map<string, RouteOption>();

  for (const p2Idx of destPatternIndices) {
    const pat2 = index.bundle.patterns[p2Idx]!;
    const departures2 = pat2.departures[query.dayType];
    if (departures2.length === 0) continue;

    // Pre-collect destination stop indices along pat2
    const destStopsOnPat2: Array<{ stopIndex: number; destAccess: CandidateStopAccess }> = [];
    for (let sIdx = 0; sIdx < pat2.stops.length; sIdx += 1) {
      const dAcc = destAccessByStopId.get(pat2.stops[sIdx]!.stopId);
      if (dAcc) destStopsOnPat2.push({ stopIndex: sIdx, destAccess: dAcc });
    }
    if (destStopsOnPat2.length === 0) continue;

    const maxDestStopIndex = destStopsOnPat2[destStopsOnPat2.length - 1]!.stopIndex;

    for (let b2Idx = 0; b2Idx < maxDestStopIndex; b2Idx += 1) {
      const boardStop2 = pat2.stops[b2Idx]!;
      const txStates = transferReadyByStop.get(boardStop2.stopId);
      if (!txStates || txStates.length === 0) continue;

      for (const txState of txStates) {
        if (txState.leg1.lineNumber === pat2.lineNumber) continue;

        const found2 = findEarliestDeparture(
          departures2,
          boardStop2.offsetMin,
          txState.readyForLeg2Min,
          maxWaitMin,
        );
        if (!found2) continue;

        const pairKey = `${txState.leg1.lineNumber}->${pat2.lineNumber}`;

        for (const destEntry of destStopsOnPat2) {
          if (destEntry.stopIndex <= b2Idx) continue;

          const leg2 = buildLeg(
            index,
            pat2,
            b2Idx,
            destEntry.stopIndex,
            found2.terminalDepMin,
            txState.readyForLeg2Min,
            query.adjustBoardTimeMin,
          );

          const finalArrivalMin = leg2.alightMin + destEntry.destAccess.walkMin;
          const totalWalkMeters =
            txState.leg1.originAccess.walkMeters +
            txState.transferWalkMeters +
            destEntry.destAccess.walkMeters;

          const existing = bestTransferByLinePair.get(pairKey);
          if (
            existing &&
            (finalArrivalMin > existing.arrivalMin ||
              (finalArrivalMin === existing.arrivalMin &&
                totalWalkMeters >= existing.totalWalkMeters))
          ) {
            continue;
          }

          const pat1 = index.bundle.patterns[txState.leg1.patternIndex]!;
          const leg1 = buildLeg(
            index,
            pat1,
            txState.leg1.boardStopIndex,
            txState.leg1.alightStopIndex,
            txState.leg1.terminalDepMin,
            query.departureMin + txState.leg1.originAccess.walkMin,
            query.adjustBoardTimeMin,
          );

          // Ensure transfer remains feasible even if leg1 was realtime-adjusted
          const actualTransferReady =
            leg1.alightMin + txState.transferWalkMin + minTransferBufferMin;
          if (leg2.boardMin < actualTransferReady) continue;

          const transferWaitMin = Math.max(
            0,
            leg2.boardMin - (leg1.alightMin + txState.transferWalkMin),
          );
          const totalWalkMin =
            txState.leg1.originAccess.walkMin +
            txState.transferWalkMin +
            destEntry.destAccess.walkMin;

          const fromStop = index.stopById.get(txState.transferFromStopId)!;
          const toStop = index.stopById.get(boardStop2.stopId)!;

          bestTransferByLinePair.set(pairKey, {
            id: `transfer:${pat1.id}:${leg1.boardStop.id}->${fromStop.id}+${pat2.id}:${toStop.id}->${leg2.alightStop.id}`,
            kind: 'transfer',
            originLabel: query.origin.label,
            destinationLabel: query.destination.label,
            departureMin: query.departureMin,
            arrivalMin: finalArrivalMin,
            totalDurationMin: finalArrivalMin - query.departureMin,
            originWalkMeters: txState.leg1.originAccess.walkMeters,
            originWalkMin: txState.leg1.originAccess.walkMin,
            destWalkMeters: destEntry.destAccess.walkMeters,
            destWalkMin: destEntry.destAccess.walkMin,
            totalWalkMeters,
            totalWalkMin,
            totalWaitMin: leg1.waitMin + transferWaitMin,
            totalRideMin: leg1.rideMin + leg2.rideMin,
            // DF Bilhete Único urban integration: single highest fare within integration window
            estimatedFareBrl: Math.max(leg1.fareBrl, leg2.fareBrl),
            legs: [leg1, leg2],
            transfer: {
              fromStop,
              toStop,
              walkMeters: txState.transferWalkMeters,
              walkMin: txState.transferWalkMin,
              waitMin: transferWaitMin,
              bufferMin: minTransferBufferMin,
            },
          });
        }
      }
    }
  }

  const directOptions = [...bestDirectByLine.values()]
    .sort(compareRouteOptions)
    .slice(0, maxResults);
  const transferOptions = [...bestTransferByLinePair.values()]
    .filter((opt) => {
      const [leg1, leg2] = opt.legs;
      const direct1 = bestDirectByLine.get(leg1.lineNumber);
      if (direct1 && direct1.arrivalMin <= opt.arrivalMin) return false;
      const direct2 = leg2 ? bestDirectByLine.get(leg2.lineNumber) : undefined;
      if (direct2 && direct2.arrivalMin <= opt.arrivalMin) return false;
      return true;
    })
    .sort(compareRouteOptions)
    .slice(0, maxResults);

  const bestDirect = directOptions[0] ?? null;
  const bestTransfer = transferOptions[0] ?? null;

  let timeSavedWithTransferMin: number | null = null;
  let recommendation: RouteRecommendation = 'none';
  let recommendationReason = 'Nenhuma opção de ônibus encontrada para este horário.';

  if (bestDirect && bestTransfer) {
    timeSavedWithTransferMin = bestDirect.totalDurationMin - bestTransfer.totalDurationMin;
    if (timeSavedWithTransferMin >= minTransferGainMin) {
      recommendation = 'transfer_faster';
      recommendationReason = `Integração (${bestTransfer.legs[0].lineNumber} + ${bestTransfer.legs[1]!.lineNumber}) economiza ${timeSavedWithTransferMin} min frente ao direto (${bestDirect.legs[0].lineNumber}).`;
    } else if (timeSavedWithTransferMin > 0) {
      recommendation = 'direct';
      recommendationReason = `Ônibus direto (${bestDirect.legs[0].lineNumber}) recomendado: baldeação economizaria apenas ${timeSavedWithTransferMin} min (abaixo do mínimo de ${minTransferGainMin} min).`;
    } else {
      recommendation = 'direct';
      recommendationReason = `Ônibus direto (${bestDirect.legs[0].lineNumber}) é mais rápido e evita baldeação.`;
    }
  } else if (bestDirect) {
    recommendation = 'direct';
    recommendationReason = `Ônibus direto (${bestDirect.legs[0].lineNumber}) disponível em ${bestDirect.totalDurationMin} min.`;
  } else if (bestTransfer) {
    recommendation = 'transfer_only';
    recommendationReason = `Sem ônibus direto neste horário; 1 integração (${bestTransfer.legs[0].lineNumber} + ${bestTransfer.legs[1]!.lineNumber}) leva ${bestTransfer.totalDurationMin} min.`;
  }

  return {
    query: {
      originLabel: query.origin.label,
      destinationLabel: query.destination.label,
      departureMin: query.departureMin,
      dayType: query.dayType,
      minTransferGainMin,
      minTransferBufferMin,
      maxWalkMetersUsed: effectiveMaxWalk,
    },
    directOptions,
    transferOptions,
    bestDirect,
    bestTransfer,
    timeSavedWithTransferMin,
    recommendation,
    recommendationReason,
  };
}
