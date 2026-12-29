import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatCountdownLabel,
  formatDayTypeLabel,
  formatDistanceLabel,
  formatFareBrl,
  getBrasiliaNow,
  getNextDeparture,
} from '../src/core/schedule-utils';
import { escapeHtml, formatShortDateTimeBrt } from '../src/ui/dom';
import type { TransitBundle } from '../src/types/transit';

const bundle = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/plano-piloto.json'), 'utf-8'),
) as TransitBundle;

describe('Schedule countdown & UI formatting utilities', () => {
  it('converts UTC timestamps to Brasília (UTC-3) time and ServiceDayType', () => {
    // 2026-12-29 is Tuesday; 17:30 UTC = 14:30 BRT
    const tue = getBrasiliaNow(new Date('2026-12-29T17:30:00Z'));
    expect(tue.dayType).toBe('weekday');
    expect(tue.timeLabel).toBe('14:30');
    expect(tue.minutesSinceMidnight).toBe(14 * 60 + 30);

    // 2026-12-26 is Saturday; 02:15 UTC = Friday 23:15 BRT!
    const friNight = getBrasiliaNow(new Date('2026-12-26T02:15:00Z'));
    expect(friNight.dayType).toBe('weekday');
    expect(friNight.timeLabel).toBe('23:15');

    // 2026-12-26 15:00 UTC = Saturday 12:00 BRT
    const sat = getBrasiliaNow(new Date('2026-12-26T15:00:00Z'));
    expect(sat.dayType).toBe('saturday');

    // 2026-12-27 15:00 UTC = Sunday 12:00 BRT
    const sun = getBrasiliaNow(new Date('2026-12-27T15:00:00Z'));
    expect(sun.dayType).toBe('sunday');
  });

  it('computes next departure countdowns and overnight rollover on real 104.1 timetable', () => {
    const p104 = bundle.patterns.find((p) => p.id === '104.1:CIRCULAR')!;

    const morning = getNextDeparture(p104, 'weekday', 7 * 60);
    expect(morning).not.toBeNull();
    expect(morning!.isTomorrow).toBe(false);
    expect(morning!.departureMin).toBeGreaterThanOrEqual(7 * 60);

    // Very late at night (23:59) rolls over to first departure tomorrow
    const lateNight = getNextDeparture(p104, 'weekday', 23 * 60 + 59);
    expect(lateNight).not.toBeNull();
    expect(lateNight!.isTomorrow).toBe(true);
    expect(lateNight!.departureMin).toBe(p104.departures.weekday[0]);
  });

  it('formats countdowns, fares, distances, day tabs, and escapes HTML safely', () => {
    expect(formatCountdownLabel(0, false)).toBe('saindo agora');
    expect(formatCountdownLabel(1, false)).toBe('em 1 min');
    expect(formatCountdownLabel(14, false)).toBe('em 14 min');
    expect(formatCountdownLabel(75, false)).toBe('em 1h15');
    expect(formatCountdownLabel(120, true)).toBe('amanhã (em 2h)');

    expect(formatFareBrl(3.8)).toBe('R$ 3,80');
    expect(formatFareBrl(0)).toBe('Tarifa SEMOB');
    expect(formatDistanceLabel(350)).toBe('350 m');
    expect(formatDistanceLabel(1450)).toBe('1,5 km');
    expect(formatDayTypeLabel('weekday')).toBe('Útil');
    expect(formatDayTypeLabel('saturday')).toBe('Sáb');
    expect(formatDayTypeLabel('sunday')).toBe('Dom');

    expect(escapeHtml('<script>"x"</script>')).toBe('&lt;script&gt;&quot;x&quot;&lt;/script&gt;');
    expect(formatShortDateTimeBrt('2026-12-29T18:10:00Z')).toBe('29/12/2026 15:10');
  });
});
