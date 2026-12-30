import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { searchSavedPlaces } from '../src/core/geocoder.ts';
import {
  computeMinutesUntilArrival,
  formatLiveArrivalLabel,
} from '../src/core/realtime-router.ts';
import { createTransitGraphIndex } from '../src/core/router.ts';
import { computeStopPredictedTimes } from '../src/core/schedule-utils.ts';
import type { TransitBundle } from '../src/types/transit.ts';
import type { SavedPlace } from '../src/types/user.ts';

const bundlePath = resolve(process.cwd(), 'public/data/plano-piloto.json');
const bundle = JSON.parse(readFileSync(bundlePath, 'utf8')) as TransitBundle;
const graph = createTransitGraphIndex(bundle);

const SAMPLE_PLACES: SavedPlace[] = [
  {
    id: 'p_gym',
    label: 'Academia Smart',
    kind: 'favorite',
    lat: -15.75504,
    lon: -47.86923,
    address: 'CLN 410 / APCEF',
    createdAtIso: '2026-12-30T10:00:00.000Z',
  },
  {
    id: 'p_work',
    label: 'Ministério',
    kind: 'work',
    lat: -15.7975,
    lon: -47.873,
    address: 'Esplanada dos Ministérios',
    createdAtIso: '2026-12-30T10:00:00.000Z',
  },
  {
    id: 'p_home',
    label: 'Meu Apê',
    kind: 'home',
    lat: -15.74896,
    lon: -47.88165,
    address: 'SQN 411 Norte',
    createdAtIso: '2026-12-30T10:00:00.000Z',
  },
];

describe('Etapa 13 — Apelidos salvos, horários previstos nas paradas e ETA ao vivo', () => {
  it('retorna Casa, Trabalho e apelidos livres ordenados ao focar campo vazio e encontra por apelido ou categoria', () => {
    const allOnFocus = searchSavedPlaces(graph, SAMPLE_PLACES, '', { maxWalkMeters: 700 });
    expect(allOnFocus.map((p) => p.savedKind)).toEqual(['home', 'work', 'favorite']);
    expect(allOnFocus[0]?.label).toBe('Meu Apê');
    expect(allOnFocus[0]?.source).toBe('saved');
    expect(allOnFocus[0]?.nearestStopMeters).not.toBeNull();

    // Searching "casa" matches Home even when user gave it a custom nickname ("Meu Apê")
    const casaHits = searchSavedPlaces(graph, SAMPLE_PLACES, 'casa', { maxWalkMeters: 700 });
    expect(casaHits).toHaveLength(1);
    expect(casaHits[0]?.id).toBe('saved:p_home');

    // Searching "trabalho" matches Work
    const workHits = searchSavedPlaces(graph, SAMPLE_PLACES, 'trabalho', { maxWalkMeters: 700 });
    expect(workHits).toHaveLength(1);
    expect(workHits[0]?.id).toBe('saved:p_work');

    // Searching custom free-text nickname matches favorite place
    const gymHits = searchSavedPlaces(graph, SAMPLE_PLACES, 'academia', { maxWalkMeters: 700 });
    expect(gymHits).toHaveLength(1);
    expect(gymHits[0]?.label).toBe('Academia Smart');
  });

  it('calcula horários reais previstos (HH:MM) nas paradas para qualquer partida clicada na grade, incluindo virada de meia-noite', () => {
    const pat011 = bundle.patterns.find((p) => p.id === '0.011:CIRCULAR');
    expect(pat011).toBeDefined();

    const at0800 = computeStopPredictedTimes(pat011!, 8 * 60);
    expect(at0800).toHaveLength(pat011!.stops.length);
    expect(at0800[0]?.timeLabel).toBe('08:00');
    for (let i = 1; i < at0800.length; i += 1) {
      expect(at0800[i]!.predictedMin).toBe((8 * 60 + pat011!.stops[i]!.offsetMin) % 1440);
    }

    // Recalculate when user clicks another departure time on the timetable grid (e.g. 14:30)
    const at1430 = computeStopPredictedTimes(pat011!, 14 * 60 + 30);
    expect(at1430[0]?.timeLabel).toBe('14:30');
    const lastIdx = at1430.length - 1;
    expect(at1430[lastIdx]!.predictedMin).toBe((14 * 60 + 30 + pat011!.stops[lastIdx]!.offsetMin) % 1440);

    // Midnight wrap-around check (23:50 + offset)
    const at2350 = computeStopPredictedTimes(pat011!, 23 * 60 + 50);
    const wrappedStop = at2350.find((s) => s.offsetMin >= 15);
    expect(wrappedStop).toBeDefined();
    expect(wrappedStop!.timeLabel.startsWith('00:')).toBe(true);
  });

  it('formata contadores de chegada ao vivo estilo Moovit e trata virada de meia-noite', () => {
    expect(formatLiveArrivalLabel(0)).toBe('Chegando agora');
    expect(formatLiveArrivalLabel(1)).toBe('Chega em 1 min');
    expect(formatLiveArrivalLabel(6)).toBe('Chega em 6 min');

    expect(computeMinutesUntilArrival(8 * 60 + 14, 8 * 60 + 10)).toBe(4);
    expect(computeMinutesUntilArrival(8 * 60 + 9, 8 * 60 + 10)).toBe(0);
    // 23:58 -> 00:03 = 5 min
    expect(computeMinutesUntilArrival(3, 23 * 60 + 58)).toBe(5);
  });
});
