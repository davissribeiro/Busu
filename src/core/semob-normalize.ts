import {
  DF_GPS_BOUNDS,
  EIXO_MONUMENTAL_CORRIDOR,
  PLANO_PILOTO_BOUNDS,
  TELEMETRY_LIMITS,
} from '../config/semob.ts';
import type {
  NormalizedLiveBus,
  SemobDirectionLabel,
  SemobPosicaoOperatorGroup,
  SemobScheduleDirectionCode,
} from '../types/semob.ts';
import type { CanonicalDirection, ServiceDayType } from '../types/transit.ts';

/** Operators empirically validated (2026-12-29) as reporting `velocidade` in m/s instead of km/h. */
const MS_SPEED_OPERATOR_PATTERNS = ['PIRACICABANA', 'URBI'] as const;

/** Operators empirically validated as reporting binary (0/1) motion flags instead of real speed. */
const BINARY_SPEED_OPERATOR_PATTERNS = [
  'EXPRESSO SÃO JOSÉ',
  'EXPRESSO SAO JOSE',
  'JOÃO OSORIO',
  'JOAO OSORIO',
  'MARCOS AURELIO',
  'WEVERSON MARQUES',
] as const;

const EIXO_MONUMENTAL_ADDR_RE = /\b(S1|N1|EIXO MONUMENTAL|RODOFERROVI[AÁ]RIA|MEMORIAL JK)\b/i;

export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, ' ')
    .trim();
}

export function parseLocaleNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const normalized = value.trim().replace(',', '.');
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeDirection(
  raw: SemobDirectionLabel | SemobScheduleDirectionCode | null | undefined,
): CanonicalDirection | null {
  if (!raw) return null;
  const upper = raw.trim().toUpperCase();
  if (upper === 'I' || upper === 'IDA') return 'IDA';
  if (upper === 'V' || upper === 'VOLTA') return 'VOLTA';
  if (upper === 'C' || upper === 'CIRCULAR') return 'CIRCULAR';
  return null;
}

export function parseTimeToMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * Classifies a SEMOB schedule entry (`dias_semana` 7-char mask `[Seg..Dom]` + fallback `dia_label`)
 * into one or more `ServiceDayType` buckets (`weekday`, `saturday`, `sunday`).
 */
export function classifyScheduleDayTypes(
  diasSemana: string | null | undefined,
  diaLabel?: string | null,
): ServiceDayType[] {
  const mask = (diasSemana ?? '').trim().toUpperCase();
  if (mask.length === 7 && /^[SN]+$/.test(mask)) {
    const types: ServiceDayType[] = [];
    if (mask.slice(0, 5).includes('S')) types.push('weekday');
    if (mask[5] === 'S') types.push('saturday');
    if (mask[6] === 'S') types.push('sunday');
    return types;
  }

  const label = normalizeSearchText(diaLabel ?? '');
  const types: ServiceDayType[] = [];
  if (
    label.includes('segunda') ||
    label.includes('terca') ||
    label.includes('quarta') ||
    label.includes('quinta') ||
    label.includes('sexta') ||
    label.includes('util') ||
    label.includes('uteis')
  ) {
    types.push('weekday');
  }
  if (label.includes('sabado')) types.push('saturday');
  if (label.includes('domingo')) types.push('sunday');
  return types;
}

/**
 * Normalizes speed across SEMOB-DF operators:
 * - Piracicabana & Urbi report m/s -> multiply by 3.6
 * - Expresso São José & small operators report 0/1 flag -> return null
 * - Pioneira, Marechal, Coobrataete report km/h -> keep as-is
 */
export function normalizeOperatorSpeedKmh(
  operatorName: string,
  rawSpeed: string | number | null | undefined,
): number | null {
  const num = parseLocaleNumber(rawSpeed);
  if (num === null || num < 0) return null;

  const upperOp = operatorName.toUpperCase();
  if (BINARY_SPEED_OPERATOR_PATTERNS.some((pattern) => upperOp.includes(pattern))) {
    return null;
  }

  const speedKmh = MS_SPEED_OPERATOR_PATTERNS.some((pattern) => upperOp.includes(pattern))
    ? num * 3.6
    : num;

  // Discard physically impossible bus telemetry spikes (> 120 km/h)
  if (speedKmh > 120) return null;
  return Math.round(speedKmh * 10) / 10;
}

export function normalizeHeadingDeg(rawHeading: string | number | null | undefined): number | null {
  const num = parseLocaleNumber(rawHeading);
  if (num === null || num < 0 || num > 360) return null;
  return Math.round((num % 360) * 10) / 10;
}

/**
 * Parses SEMOB-DF `datalocal` string ("YYYY-MM-DD HH:MM:SS" in America/Sao_Paulo, UTC-3)
 * into Unix epoch milliseconds.
 */
export function parseSemobLocalTimestampMs(datalocal: string | null | undefined): number | null {
  if (!datalocal) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(datalocal.trim());
  if (!match) return null;
  const [, y, m, d, hh, mm, ss] = match;
  // Brasília uses fixed UTC-03:00 (no DST in Brazil since 2019).
  const iso = `${y}-${m}-${d}T${hh}:${mm}:${ss}-03:00`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

export function isWithinDfBounds(lat: number, lon: number): boolean {
  return (
    lat >= DF_GPS_BOUNDS.minLat &&
    lat <= DF_GPS_BOUNDS.maxLat &&
    lon >= DF_GPS_BOUNDS.minLon &&
    lon <= DF_GPS_BOUNDS.maxLon
  );
}

export function isWithinPlanoPilotoBbox(lat: number, lon: number): boolean {
  return (
    lat >= PLANO_PILOTO_BOUNDS.minLat &&
    lat <= PLANO_PILOTO_BOUNDS.maxLat &&
    lon >= PLANO_PILOTO_BOUNDS.minLon &&
    lon <= PLANO_PILOTO_BOUNDS.maxLon
  );
}

/**
 * Determines whether a SEMOB stop belongs to the Busu coverage cut (Plano Piloto + immediate RAs):
 * - Must lie inside `PLANO_PILOTO_BOUNDS` (lat [-15.885, -15.685], lon [-47.995, -47.785]).
 * - Must carry one of `PLANO_PILOTO_BOUNDS.officialRAs` (`BRASÍLIA` incl. Granja do Torto/PQEAT,
 *   `CRUZEIRO`, `SUDOESTE/OCTOGONAL`, `SIA`, `LAGO NORTE`, `LAGO SUL`) — or omitted RA for raw
 *   coordinates — or sit on the Eixo Monumental (N1/S1) border corridor.
 */
export function isStopInPlanoPiloto(
  lat: number,
  lon: number,
  regiaoAdministrativa: string | null | undefined,
  address?: string | null,
): boolean {
  if (!isWithinPlanoPilotoBbox(lat, lon)) {
    return false;
  }

  const raUpper = (regiaoAdministrativa ?? '').trim().toUpperCase();
  if (!raUpper || (PLANO_PILOTO_BOUNDS.officialRAs as readonly string[]).includes(raUpper)) {
    return true;
  }

  const inEixoBox =
    lat >= EIXO_MONUMENTAL_CORRIDOR.minLat &&
    lat <= EIXO_MONUMENTAL_CORRIDOR.maxLat &&
    lon >= EIXO_MONUMENTAL_CORRIDOR.minLon &&
    lon <= EIXO_MONUMENTAL_CORRIDOR.maxLon;

  if (inEixoBox && address && EIXO_MONUMENTAL_ADDR_RE.test(address)) {
    return true;
  }

  return false;
}

export interface CleanTelemetryOptions {
  nowMs: number;
  lineFilter?: ReadonlySet<string>;
  maxAgeSeconds?: number;
}

export interface CleanTelemetryResult {
  vehicles: NormalizedLiveBus[];
  stats: {
    rawTotal: number;
    droppedEmptyLine: number;
    droppedStaleOrInvalidTime: number;
    droppedBadCoords: number;
    droppedByLineFilter: number;
    kept: number;
  };
}

/**
 * Cleans and normalizes raw `/posicao` operator FeatureCollections.
 * Discards out-of-service vehicles (empty/zero line), signals older than 5 min,
 * and corrupted coordinates outside the DF.
 */
export function cleanSemobTelemetry(
  groups: readonly SemobPosicaoOperatorGroup[],
  options: CleanTelemetryOptions,
): CleanTelemetryResult {
  const maxAge = options.maxAgeSeconds ?? TELEMETRY_LIMITS.maxAgeSeconds;
  const vehicles: NormalizedLiveBus[] = [];
  const stats = {
    rawTotal: 0,
    droppedEmptyLine: 0,
    droppedStaleOrInvalidTime: 0,
    droppedBadCoords: 0,
    droppedByLineFilter: 0,
    kept: 0,
  };

  for (const group of groups) {
    const operatorName = (group.NomeOperadora ?? '').trim();
    for (const feature of group.features ?? []) {
      stats.rawTotal += 1;

      const veiculo = feature.properties?.veiculo;
      const rawLine = (veiculo?.numero ?? '').trim().replace(',', '.');
      if (
        !rawLine ||
        rawLine === '0' ||
        rawLine.toUpperCase() === 'ESP' ||
        rawLine.toUpperCase() === 'ESPECIAL'
      ) {
        stats.droppedEmptyLine += 1;
        continue;
      }

      if (options.lineFilter && !options.lineFilter.has(rawLine)) {
        stats.droppedByLineFilter += 1;
        continue;
      }

      const coords = feature.geometry?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) {
        stats.droppedBadCoords += 1;
        continue;
      }
      const [lon, lat] = coords;
      if (typeof lat !== 'number' || typeof lon !== 'number' || !isWithinDfBounds(lat, lon)) {
        stats.droppedBadCoords += 1;
        continue;
      }

      const datalocal = feature.properties?.datalocal;
      const recordedAtMs = parseSemobLocalTimestampMs(datalocal);
      if (recordedAtMs === null) {
        stats.droppedStaleOrInvalidTime += 1;
        continue;
      }

      const ageSeconds = Math.round((options.nowMs - recordedAtMs) / 1000);
      if (ageSeconds > maxAge || ageSeconds < -TELEMETRY_LIMITS.maxFutureSkewSeconds) {
        stats.droppedStaleOrInvalidTime += 1;
        continue;
      }

      vehicles.push({
        operatorName,
        vehiclePrefix: (veiculo?.prefixo ?? '').trim(),
        lineNumber: rawLine,
        reportedDirection: normalizeDirection(veiculo?.sentido),
        lat,
        lon,
        speedKmh: normalizeOperatorSpeedKmh(operatorName, feature.properties?.velocidade),
        headingDeg: normalizeHeadingDeg(feature.properties?.direcao),
        recordedAtLocal: datalocal ?? '',
        recordedAtMs,
        ageSeconds: Math.max(0, ageSeconds),
      });
      stats.kept += 1;
    }
  }

  return { vehicles, stats };
}

/**
 * Estimates monotonic cumulative stop offsets (in minutes) from terminal departure
 * by projecting cumulative stop arc-lengths onto the official `tempo_percurso`.
 * Supports clipped stop lists where `stopDistancesMeters[0] > 0` (e.g. lines entering Plano Piloto from Planaltina).
 */
export function estimateStopOffsetsMin(
  stopDistancesMeters: readonly number[],
  totalLengthMeters: number,
  scheduledDurationMin: number,
): number[] {
  if (stopDistancesMeters.length === 0) return [];
  const safeLengthMeters = Math.max(
    totalLengthMeters,
    stopDistancesMeters[stopDistancesMeters.length - 1] ?? 0,
    1,
  );
  const lengthKm = safeLengthMeters / 1000;

  // Clamp effective duration to physically sane urban bus speeds (12..45 km/h)
  const minDur = Math.max(1, Math.round((lengthKm / TELEMETRY_LIMITS.maxEstimatedSpeedKmh) * 60));
  const maxDur = Math.max(minDur, Math.round((lengthKm / TELEMETRY_LIMITS.minEstimatedSpeedKmh) * 60));
  const effectiveDurationMin =
    scheduledDurationMin > 0
      ? Math.min(maxDur, Math.max(minDur, scheduledDurationMin))
      : Math.round((lengthKm / 22) * 60);

  const offsets: number[] = [];
  let prev = 0;
  for (let i = 0; i < stopDistancesMeters.length; i += 1) {
    const dist = Math.max(0, Math.min(safeLengthMeters, stopDistancesMeters[i] ?? 0));
    const rawMin = dist === 0 ? 0 : Math.round((dist / safeLengthMeters) * effectiveDurationMin);
    const monotonic = i === 0 ? rawMin : Math.max(prev, rawMin);
    offsets.push(monotonic);
    prev = monotonic;
  }
  return offsets;
}
