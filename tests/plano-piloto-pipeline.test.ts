import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REFERENCE_LINES, REFERENCE_TRIPS } from '../src/config/semob';
import { searchOfflineIndex } from '../src/core/offline-search';
import {
  classifyScheduleDayTypes,
  estimateStopOffsetsMin,
  isStopInPlanoPiloto,
  parseTimeToMinutes,
} from '../src/core/semob-normalize';
import {
  orderStopsAlongPolyline,
  simplifyShapeAdaptive,
  validatePlanoPilotoBundle,
} from '../src/pipeline/build-plano-piloto';
import type { TransitBundle } from '../src/types/transit';

const bundlePath = resolve(process.cwd(), 'public/data/plano-piloto.json');
const bundle = JSON.parse(readFileSync(bundlePath, 'utf-8')) as TransitBundle;

describe('Plano Piloto pipeline unit primitives', () => {
  it('classifies SEMOB 7-char dias_semana masks and fallback labels accurately', () => {
    expect(classifyScheduleDayTypes('SSSSSNN', 'Segunda a Sexta')).toEqual(['weekday']);
    expect(classifyScheduleDayTypes('NNNNNSN', 'Sábado')).toEqual(['saturday']);
    expect(classifyScheduleDayTypes('NNNNNNS', 'Domingo')).toEqual(['sunday']);
    expect(classifyScheduleDayTypes('SSSSSSN', 'Segunda a Sabado')).toEqual([
      'weekday',
      'saturday',
    ]);
    expect(classifyScheduleDayTypes('SSSSSSS', 'Segunda a Domingo')).toEqual([
      'weekday',
      'saturday',
      'sunday',
    ]);
    expect(classifyScheduleDayTypes('NNNNNSS', 'Sábado e Domingo')).toEqual([
      'saturday',
      'sunday',
    ]);
    expect(classifyScheduleDayTypes('NNSSNNN', null)).toEqual(['weekday']);
    expect(parseTimeToMinutes('05:45')).toBe(345);
    expect(parseTimeToMinutes('23:50')).toBe(1430);
    expect(parseTimeToMinutes('25:00')).toBeNull();
  });

  it('excludes non-Brasília neighboring RAs while preserving Eixo Monumental border stops', () => {
    // Asa Norte RA=BRASÍLIA
    expect(isStopInPlanoPiloto(-15.7525, -47.8825, 'BRASÍLIA', 'L2 Norte, SQN 411')).toBe(true);
    // Granja do Torto (RA=BRASÍLIA but outside Plano Piloto north limit)
    expect(isStopInPlanoPiloto(-15.705, -47.911, 'BRASÍLIA', 'Granja do Torto')).toBe(false);
    // Neighboring RAs inside outer bounding rectangle must be excluded
    expect(isStopInPlanoPiloto(-15.843, -47.889, 'LAGO SUL', 'Estrada Parque Dom Bosco')).toBe(
      false,
    );
    expect(isStopInPlanoPiloto(-15.762, -47.934, 'SIA', 'SAAN Quadra 1')).toBe(false);
    expect(isStopInPlanoPiloto(-15.796, -47.931, 'SUDOESTE/OCTOGONAL', 'CLSW 504')).toBe(false);
    // Eixo Monumental (S1) border stop tagged as SUDOESTE/OCTOGONAL or CRUZEIRO is preserved
    expect(isStopInPlanoPiloto(-15.7848, -47.9154, 'SUDOESTE/OCTOGONAL', 'S1, CEP: 70390-150')).toBe(
      true,
    );
  });

  it('preserves non-zero arrival offset for incoming lines clipped to Plano Piloto', () => {
    // Line departing Planaltina (0m) entering Asa Norte at 43km out of 63km (140 min total)
    const offsets = estimateStopOffsetsMin([43000, 50500, 63100], 63100, 140);
    expect(offsets[0]).toBeGreaterThanOrEqual(90);
    expect(offsets[1]).toBeGreaterThan(offsets[0]!);
    expect(offsets[2]).toBe(140);
  });

  it('orders stops, drops >120m ghost stops, and resolves circular double-passes', () => {
    // Synthetic circular loop: West -> East along y=-15.795, loop around, then West -> East AGAIN along y=-15.795
    const poly: Array<[number, number]> = [
      [-47.8825, -15.79385], // Rodoviária terminal (90001)
      [-47.88, -15.795],
      [-47.87, -15.795], // Pass 1 eastbound (~1.4 km)
      [-47.86, -15.795],
      [-47.86, -15.805],
      [-47.88, -15.805], // Return westbound 1.1km south
      [-47.88, -15.795],
      [-47.87, -15.795], // Pass 2 eastbound (~6.7 km)
      [-47.8825, -15.79385], // Back to Rodoviária terminal (90001)
    ];

    const stopCoords = new Map<number, { lat: number; lon: number }>([
      [101, { lat: -15.79505, lon: -47.872 }], // On eastbound corridor (~6m away, visited twice!)
      [102, { lat: -15.80505, lon: -47.87 }], // Visited once on southern leg
      [999, { lat: -15.78, lon: -47.87 }], // Ghost stop >1.6 km away -> must be dropped
    ]);

    const { placed } = orderStopsAlongPolyline(poly, [101, 102, 999], stopCoords);
    const ids = placed.map((p) => p.stopId);

    // Starts at synthesized Rodoviária (90001), hits 101 (pass 1), 102, 101 (pass 2), ends at 90001
    expect(ids).toEqual([90001, 101, 102, 101, 90001]);
    expect(ids).not.toContain(999);
  });

  it('simplifies polylines adaptively while preserving endpoints', () => {
    const dense: Array<[number, number]> = [];
    for (let i = 0; i <= 50; i += 1) {
      dense.push([-47.89 + i * 0.0002, -15.79 + Math.sin(i) * 0.00001]);
    }
    const simplified = simplifyShapeAdaptive(dense, 10, 55);
    expect(simplified.length).toBeLessThan(dense.length / 3);
    expect(simplified[0]).toEqual([-47.89, -15.79]);
  });
});

describe('Generated Plano Piloto transit bundle (real SEMOB-DF data)', () => {
  it('passes full structural and domain invariant validation', () => {
    const report = validatePlanoPilotoBundle(bundle);
    expect(report.referenceLinesVerified).toEqual([...REFERENCE_LINES]);
    expect(report.tripConnectivity).toHaveLength(4);
  });

  it('verifies exact stop sequences and terminals on all 6 reference lines', () => {
    const byId = new Map(bundle.patterns.map((p) => [p.id, p]));

    // 116.1: Rodoviária (90001) -> W3 Norte -> SQN 411 (7369) -> Esplanada (8022) -> Rodoviária (90001)
    const p116 = byId.get('116.1:CIRCULAR');
    expect(p116).toBeDefined();
    expect(p116!.stops[0]?.stopId).toBe(90001);
    expect(p116!.stops[p116!.stops.length - 1]?.stopId).toBe(90001);
    const idx116Sqn411 = p116!.stops.findIndex((s) => s.stopId === 7369);
    const idx116Esplanada = p116!.stops.findIndex((s) => s.stopId === 8022);
    expect(idx116Sqn411).toBeGreaterThan(0);
    expect(idx116Esplanada).toBeGreaterThan(idx116Sqn411);

    // 0.011: Terminal Asa Norte (90003) -> double pass on Esplanada (8022) -> drops ghost stop 7225 -> Terminal Asa Norte (90003)
    const p011 = byId.get('0.011:CIRCULAR');
    expect(p011).toBeDefined();
    expect(p011!.stops[0]?.stopId).toBe(90003);
    expect(p011!.stops[p011!.stops.length - 1]?.stopId).toBe(90003);
    expect(p011!.stops.filter((s) => s.stopId === 8022).length).toBe(2);
    expect(p011!.stops.some((s) => s.stopId === 7225)).toBe(false);

    // 0.032 & 0.031: counter-rotating loops anchored at Terminal Asa Sul (90002)
    const p032 = byId.get('0.032:CIRCULAR');
    const p031 = byId.get('0.031:CIRCULAR');
    expect(p032?.stops[0]?.stopId).toBe(90002);
    expect(p032?.stops[p032.stops.length - 1]?.stopId).toBe(90002);
    expect(p031?.stops[0]?.stopId).toBe(90002);
    expect(p031?.stops[p031.stops.length - 1]?.stopId).toBe(90002);

    // 104.1: Rodoviária (90001) -> Clube da Aeronáutica (7643) -> Rodoviária (90001), running Mon-Sun
    const p104 = byId.get('104.1:CIRCULAR');
    expect(p104).toBeDefined();
    expect(p104!.stops[0]?.stopId).toBe(90001);
    expect(p104!.stops[p104!.stops.length - 1]?.stopId).toBe(90001);
    expect(p104!.stops.some((s) => s.stopId === 7643)).toBe(true);
    expect(p104!.departures.weekday.length).toBeGreaterThan(20);
    expect(p104!.departures.saturday.length).toBeGreaterThan(10);
    expect(p104!.departures.sunday.length).toBeGreaterThan(10);

    // 605.1: IDA enters Plano Piloto with realistic offset >= 85 min and ends at Terminal Asa Sul (90002);
    // VOLTA departs Terminal Asa Sul (90002) at offset 0 min.
    const p605Ida = byId.get('605.1:IDA');
    const p605Volta = byId.get('605.1:VOLTA');
    expect(p605Ida).toBeDefined();
    expect(p605Ida!.stops[0]!.offsetMin).toBeGreaterThanOrEqual(85);
    expect(p605Ida!.stops[p605Ida!.stops.length - 1]?.stopId).toBe(90002);
    expect(p605Volta).toBeDefined();
    expect(p605Volta!.stops[0]).toEqual({ stopId: 90002, distMeters: 0, offsetMin: 0 });
  });

  it('supports direct and 1-transfer routing across all 4 typical Plano Piloto trips', () => {
    const report = validatePlanoPilotoBundle(bundle);
    const byTrip = new Map(report.tripConnectivity.map((t) => [t.tripId, t]));

    for (const trip of REFERENCE_TRIPS) {
      const info = byTrip.get(trip.id);
      expect(info).toBeDefined();
      expect(info!.directLines.length).toBeGreaterThanOrEqual(1);
      expect(info!.oneTransferPairsCount).toBeGreaterThanOrEqual(10);
    }

    // Specifically verify Clube da Aeronáutica (7643) -> 104.1 -> Rodoviária (90001) -> 116.1 -> SQN 411 (7369)
    const p104 = bundle.patterns.find((p) => p.id === '104.1:CIRCULAR')!;
    const p116 = bundle.patterns.find((p) => p.id === '116.1:CIRCULAR')!;
    const clubIdx = p104.stops.findIndex((s) => s.stopId === 7643);
    const rodovArrivalIdx = p104.stops.findIndex((s, i) => i > clubIdx && s.stopId === 90001);
    expect(clubIdx).toBeGreaterThan(0);
    expect(rodovArrivalIdx).toBeGreaterThan(clubIdx);
    expect(p116.stops[0]?.stopId).toBe(90001);
    expect(p116.stops.some((s) => s.stopId === 7369)).toBe(true);
  });

  it('resolves places, quadras, stops, and lines via offline search index', () => {
    const sqn411 = searchOfflineIndex(bundle.searchIndex, '411 norte', { kinds: ['quadra'] });
    expect(sqn411[0]?.id).toBe('quadra:sqn-411');
    expect(sqn411[0]?.stopIds?.length).toBeGreaterThan(0);

    const mcom = searchOfflineIndex(bundle.searchIndex, 'ministerio comunicacoes');
    expect(mcom[0]?.id).toBe('place:ministerio-comunicacoes');
    expect(mcom[0]?.stopIds).toContain(8022);

    const apcef = searchOfflineIndex(bundle.searchIndex, 'apcef');
    expect(apcef[0]?.id).toBe('place:apcef-df');
    expect(apcef[0]?.stopIds).toContain(7439);

    const santaLucia = searchOfflineIndex(bundle.searchIndex, 'hospital santa lucia sul');
    expect(santaLucia[0]?.id).toBe('place:hospital-santa-lucia-sul');
    expect(santaLucia[0]?.stopIds).toContain(7124);

    const aeronautica = searchOfflineIndex(bundle.searchIndex, 'clube da aeronautica');
    expect(aeronautica[0]?.id).toBe('place:clube-aeronautica');
    expect(aeronautica[0]?.stopIds).toContain(7643);

    const line116 = searchOfflineIndex(bundle.searchIndex, '116.1', { kinds: ['line'] });
    expect(line116[0]?.lineNumber).toBe('116.1');
  });
});
