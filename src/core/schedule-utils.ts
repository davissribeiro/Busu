import { formatMinutesAsTime } from './router.ts';
import type { ServiceDayType, TransitPattern } from '../types/transit.ts';

export interface NextDepartureInfo {
  departureMin: number;
  timeLabel: string;
  /** Minutes until departure from `nowMin` (>= 0). */
  inMinutes: number;
  countdownLabel: string;
  isTomorrow: boolean;
}

/**
 * Returns the current Brasília (America/Sao_Paulo, UTC-3) minutes since midnight and ServiceDayType.
 */
export function getBrasiliaNow(date = new Date()): {
  minutesSinceMidnight: number;
  dayType: ServiceDayType;
  timeLabel: string;
  dayLabel: string;
} {
  // Brasília is fixed UTC-03:00 (no DST since 2019).
  const brtMs = date.getTime() - 3 * 60 * 60 * 1000;
  const brt = new Date(brtMs);
  const hours = brt.getUTCHours();
  const minutes = brt.getUTCMinutes();
  const dow = brt.getUTCDay(); // 0=Sun, 6=Sat

  const dayType: ServiceDayType =
    dow === 0 ? 'sunday' : dow === 6 ? 'saturday' : 'weekday';
  const dayLabel =
    dayType === 'sunday' ? 'Domingo' : dayType === 'saturday' ? 'Sábado' : 'Dia útil';

  const minutesSinceMidnight = hours * 60 + minutes;
  return {
    minutesSinceMidnight,
    dayType,
    timeLabel: formatMinutesAsTime(minutesSinceMidnight),
    dayLabel,
  };
}

export function formatCountdownLabel(inMinutes: number, isTomorrow: boolean): string {
  if (isTomorrow) {
    const hours = Math.floor(inMinutes / 60);
    const mins = inMinutes % 60;
    if (hours >= 1) return `amanhã (em ${hours}h${mins > 0 ? String(mins).padStart(2, '0') : ''})`;
    return `em ${inMinutes} min`;
  }
  if (inMinutes <= 0) return 'saindo agora';
  if (inMinutes === 1) return 'em 1 min';
  if (inMinutes < 60) return `em ${inMinutes} min`;
  const hours = Math.floor(inMinutes / 60);
  const mins = inMinutes % 60;
  return mins > 0 ? `em ${hours}h${String(mins).padStart(2, '0')}` : `em ${hours}h`;
}

/**
 * Finds the next scheduled departure for a pattern on `dayType` starting at `nowMin`.
 * Wraps to the first departure of the next day if no departures remain today.
 */
export function getNextDeparture(
  pattern: TransitPattern,
  dayType: ServiceDayType,
  nowMin: number,
): NextDepartureInfo | null {
  const deps = pattern.departures[dayType];
  if (deps.length === 0) return null;

  for (const dep of deps) {
    if (dep >= nowMin) {
      const inMinutes = dep - nowMin;
      return {
        departureMin: dep,
        timeLabel: formatMinutesAsTime(dep),
        inMinutes,
        countdownLabel: formatCountdownLabel(inMinutes, false),
        isTomorrow: false,
      };
    }
  }

  const first = deps[0]!;
  const inMinutes = 1440 - nowMin + first;
  return {
    departureMin: first,
    timeLabel: formatMinutesAsTime(first),
    inMinutes,
    countdownLabel: formatCountdownLabel(inMinutes, true),
    isTomorrow: true,
  };
}

export function formatFareBrl(fareBrl: number): string {
  if (!Number.isFinite(fareBrl) || fareBrl <= 0) return 'Tarifa SEMOB';
  return `R$ ${fareBrl.toFixed(2).replace('.', ',')}`;
}

export function formatDistanceLabel(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  const kmRounded = Math.round(meters / 100) / 10;
  return `${kmRounded.toFixed(1).replace('.', ',')} km`;
}

export function formatDayTypeLabel(dayType: ServiceDayType): string {
  if (dayType === 'saturday') return 'Sáb';
  if (dayType === 'sunday') return 'Dom';
  return 'Útil';
}

export interface StopPredictedTime {
  stopId: number;
  distMeters: number;
  offsetMin: number;
  predictedMin: number;
  timeLabel: string;
}

/**
 * Computes actual predicted clock times (`HH:MM`) for every stop on a pattern given a terminal departure minute.
 */
export function computeStopPredictedTimes(
  pattern: TransitPattern,
  departureMin: number,
): StopPredictedTime[] {
  return pattern.stops.map((ps) => {
    const predictedMin = ((departureMin + ps.offsetMin) % 1440 + 1440) % 1440;
    return {
      stopId: ps.stopId,
      distMeters: ps.distMeters,
      offsetMin: ps.offsetMin,
      predictedMin,
      timeLabel: formatMinutesAsTime(predictedMin),
    };
  });
}

