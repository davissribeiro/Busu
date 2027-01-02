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

  it('includes the 6 central RAs + Granja do Torto while excluding outer RAs and rural Brasília', () => {
    // Asa Norte & Granja do Torto (RA=BRASÍLIA inside expanded bounds)
    expect(isStopInPlanoPiloto(-15.7525, -47.8825, 'BRASÍLIA', 'L2 Norte, SQN 411')).toBe(true);
    expect(isStopInPlanoPiloto(-15.7065, -47.9118, 'BRASÍLIA', 'PQEAT, Granja do Torto')).toBe(true);
    // 5 newly included immediate RAs (v0.3.0)
    expect(isStopInPlanoPiloto(-15.8004, -47.9376, 'CRUZEIRO', 'Via HCE Dois')).toBe(true);
    expect(isStopInPlanoPiloto(-15.796, -47.931, 'SUDOESTE/OCTOGONAL', 'CLSW 504')).toBe(true);
    expect(isStopInPlanoPiloto(-15.762, -47.934, 'SIA', 'SAAN Quadra 1')).toBe(true);
    expect(isStopInPlanoPiloto(-15.721, -47.883, 'LAGO NORTE', 'CA 01')).toBe(true);
    expect(isStopInPlanoPiloto(-15.8699, -47.9218, 'LAGO SUL', 'Aeroporto de Brasília')).toBe(true);
    // Eixo Monumental (S1) border stop preserved
    expect(isStopInPlanoPiloto(-15.7848, -47.9154, 'SUDOESTE/OCTOGONAL', 'S1, CEP: 70390-150')).toBe(
      true,
    );
    // Outer RAs and distant rural Brasília outside expanded scope must be excluded
    expect(isStopInPlanoPiloto(-15.825, -47.978, 'GUARÁ', 'QE 15')).toBe(false);
    expect(isStopInPlanoPiloto(-15.838, -48.025, 'ÁGUAS CLARAS', 'Av. Castanheiras')).toBe(false);
    expect(isStopInPlanoPiloto(-15.854, -47.951, 'CANDANGOLÂNDIA', 'Rua dos Transportes')).toBe(false);
    expect(isStopInPlanoPiloto(-15.871, -47.968, 'NÚCLEO BANDEIRANTE', 'Av. Central')).toBe(false);
    expect(isStopInPlanoPiloto(-15.712, -47.878, 'VARJÃO', 'Quadra 4')).toBe(false);
    expect(isStopInPlanoPiloto(-15.869, -47.937, 'PARK WAY', 'SMPW')).toBe(false);
    expect(isStopInPlanoPiloto(-15.653, -48.082, 'BRASÍLIA', 'DF-001 Rural')).toBe(false);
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

  it('Etapa 10: recovers Esplanada N1/S1 shelters, deduplicates overlapping pins, and fixes repeated quadra names on 0.011 and 0.032', async () => {
    const { resolvePlanoPilotoStopName } = await import('../src/core/stop-naming');

    // 1. Unit check: right-hand carriageway orphan recovery vs opposite-side rejection + <22m deduplication
    const eastboundPoly: Array<[number, number]> = [
      [-47.875, -15.798],
      [-47.865, -15.798],
    ];
    const coordsMap = new Map<number, { lat: number; lon: number }>([
      [501, { lat: -15.79806, lon: -47.872 }], // Explicitly linked (~7m right)
      [502, { lat: -15.79806, lon: -47.87197 }], // Duplicate pin 3m from 501 -> must deduplicate
      [601, { lat: -15.79807, lon: -47.869 }], // Orphan on right curb (~8m right) -> must recover
      [602, { lat: -15.7979, lon: -47.869 }], // Orphan on LEFT/opposite curb (~11m left) -> must reject
    ]);
    const snapped = orderStopsAlongPolyline(eastboundPoly, [501, 502], coordsMap, {
      orphanStopIds: [601, 602],
    });
    expect(snapped.placed.map((p) => p.stopId)).toEqual([501, 601]);

    // 2. Unit check: coordinate-aware quadra naming fixes SEMOB's 6x "SQN 408" and 8x "SQS 212"
    expect(resolvePlanoPilotoStopName(7368, -15.74896, -47.88165, 'L2 Norte, SQN 411')).toBe(
      'L2 Norte, SQN 412',
    );
    expect(resolvePlanoPilotoStopName(7372, -15.76122, -47.8778, 'Ciclovia L2 Norte, SQN 408')).toBe(
      'L2 Norte, SQN 408',
    );
    expect(resolvePlanoPilotoStopName(7373, -15.76408, -47.87673, 'L2 Norte, SQN 408')).toBe(
      'L2 Norte, SQN 407',
    );
    expect(resolvePlanoPilotoStopName(7375, -15.77115, -47.87508, 'L2 Norte, SQN 408')).toBe(
      'L2 Norte, SQN 405 (HUB)',
    );
    expect(resolvePlanoPilotoStopName(7376, -15.77466, -47.87457, 'L2 Norte, SQN 408')).toBe(
      'L2 Norte, SQN 404',
    );
    expect(resolvePlanoPilotoStopName(7377, -15.77795, -47.87426, 'L2 Norte, SQN 408')).toBe(
      'L2 Norte, SQN 403',
    );

    // 3. Real bundle verification on 0.011:CIRCULAR & 0.032:CIRCULAR
    const stopById = new Map(bundle.stops.map((s) => [s.id, s]));
    const p011 = bundle.patterns.find((p) => p.id === '0.011:CIRCULAR')!;
    const p032 = bundle.patterns.find((p) => p.id === '0.032:CIRCULAR')!;

    // All 6 Via S1 + all 6 Via N1 Esplanada shelters are present on 0.011 (visited twice on circular loop) and 0.032
    const esplanadaS1 = [8022, 90004, 90005, 8025, 8026, 8027];
    const esplanadaN1 = [8977, 8978, 8979, 8980, 8981, 8982];
    for (const sid of [...esplanadaS1, ...esplanadaN1]) {
      expect(p011.stops.filter((s) => s.stopId === sid).length).toBe(2);
      expect(p032.stops.some((s) => s.stopId === sid)).toBe(true);
    }

    // Overlapping duplicate pins (<5m apart) on 0.011 are eliminated
    expect(p011.stops.some((s) => s.stopId === 7374)).toBe(false);
    expect(p011.stops.some((s) => s.stopId === 7381)).toBe(false);

    // Zero consecutive stops with identical names on 0.011 and 0.032
    for (const pat of [p011, p032]) {
      for (let i = 1; i < pat.stops.length; i += 1) {
        const prevName = stopById.get(pat.stops[i - 1]!.stopId)?.name;
        const currName = stopById.get(pat.stops[i]!.stopId)?.name;
        expect(currName).not.toBe(prevName);
      }
    }
  });

  it('Etapa 15: covers all 6 RAs + Granja do Torto, synthesizes Terminal do Cruzeiro (#90006) and Aeroporto (#90007), and recovers new-RA orphans', () => {
    const byRa = new Map<string, number>();
    for (const s of bundle.stops) {
      byRa.set(s.ra, (byRa.get(s.ra) ?? 0) + 1);
    }

    expect(byRa.get('BRASÍLIA') ?? 0).toBeGreaterThanOrEqual(370);
    expect(byRa.get('CRUZEIRO') ?? 0).toBeGreaterThanOrEqual(25);
    expect(byRa.get('SUDOESTE/OCTOGONAL') ?? 0).toBeGreaterThanOrEqual(45);
    expect(byRa.get('SIA') ?? 0).toBeGreaterThanOrEqual(120);
    expect(byRa.get('LAGO NORTE') ?? 0).toBeGreaterThanOrEqual(70);
    expect(byRa.get('LAGO SUL') ?? 0).toBeGreaterThanOrEqual(90);

    const stopById = new Map(bundle.stops.map((s) => [s.id, s]));

    // Granja do Torto / PQEAT stops inside BRASÍLIA
    expect(stopById.has(6816)).toBe(true);
    expect(stopById.has(6818)).toBe(true);
    expect(stopById.has(6820)).toBe(true);

    // Synthesized Terminal do Cruzeiro (#90006) anchors Cruzeiro lines
    expect(stopById.get(90006)?.isTerminal).toBe(true);
    const p168 = bundle.patterns.find((p) => p.id === '0.168:CIRCULAR');
    expect(p168?.stops[0]?.stopId).toBe(90006);
    expect(p168?.stops[p168.stops.length - 1]?.stopId).toBe(90006);

    // Synthesized Aeroporto de Brasília Terminal (#90007) served by main Airport lines
    expect(stopById.has(90007)).toBe(true);
    for (const ln of ['0.102', '0.011', '0.030', '102.1', '102.6']) {
      const pat = bundle.patterns.find((p) => p.lineNumber === ln);
      expect(pat?.stops.some((s) => s.stopId === 90007)).toBe(true);
    }

    // Recovered orphan stops (0 links in /parada) in Lago Norte (Hospital Sarah & CA) and SIA
    expect(stopById.has(8946)).toBe(true);
    expect(stopById.has(8947)).toBe(true);
    expect(stopById.has(2284)).toBe(true);
    expect(stopById.has(2285)).toBe(true);
    expect(stopById.has(6612)).toBe(true);
  });

  it('Etapa 16: eliminates unnamed/mislabeled stops across all 6 RAs and resolves all expanded regions offline', () => {
    const stopById = new Map(bundle.stops.map((s) => [s.id, s]));

    // 1. Zero unnamed ("Parada XXXX"), CEP-only, or overly cryptic (<= 5 chars) stops across the entire graph
    const unnamedOrCryptic = bundle.stops.filter(
      (s) => /^Parada \d+$/.test(s.name) || s.name.length <= 5 || /^CEP/i.test(s.name),
    );
    expect(unnamedOrCryptic).toEqual([]);

    // 2. Known SEMOB mislabels fixed and kept clean in search tokens
    expect(stopById.get(6994)?.name).toContain('UnB');
    expect(stopById.get(6994)?.name).not.toMatch(/\bSHIN\b/i);
    const entry6994 = bundle.searchIndex.find((e) => e.id === 'stop:6994');
    expect(entry6994?.tokens).not.toContain('shin');

    expect(stopById.get(6831)?.name).toContain('SAAN');
    expect(stopById.get(6831)?.name).not.toMatch(/SOF\s*SUL/i);

    const siaNamedGuara = bundle.stops.filter(
      (s) => s.ra === 'SIA' && /\bguar[áa]\b/i.test(s.name),
    );
    expect(siaNamedGuara).toEqual([]);

    const epiaNorteSouthOfEixo = bundle.stops.filter(
      (s) => /EPIA Norte/i.test(s.name) && s.lat < -15.785,
    );
    expect(epiaNorteSouthOfEixo).toEqual([]);

    // 3. Immediate offline search hits for all expanded regions and key landmarks
    const expectedQueries: Array<[string, string]> = [
      ['Cruzeiro Novo', 'place:cruzeiro-novo'],
      ['Cruzeiro Velho', 'place:cruzeiro-velho'],
      ['Terminal do Cruzeiro', 'place:terminal-cruzeiro'],
      ['Sudoeste', 'place:sudoeste-primeira-avenida'],
      ['CLSW 504', 'place:sudoeste-economico'],
      ['Octogonal', 'place:octogonal-aos'],
      ['Terraco Shopping', 'place:terraco-shopping'],
      ['SIG', 'place:sig-industrias-graficas'],
      ['SIA', 'place:sia-trechos'],
      ['Feira dos Importados', 'place:feira-dos-importados'],
      ['SAAN', 'place:saan-quadras'],
      ['SOF Sul', 'place:sof-sul-sia'],
      ['STRC', 'place:strc-cargas'],
      ['Lago Norte', 'place:lago-norte-peninsula'],
      ['Iguatemi', 'place:shopping-iguatemi-lago-norte'],
      ['Hospital Sarah Lago Norte', 'place:hospital-sarah-lago-norte'],
      ['Lago Sul', 'place:lago-sul-ponte-jk'],
      ['Aeroporto', 'place:aeroporto-brasilia'],
      ['Pontao do Lago Sul', 'place:pontao-lago-sul'],
      ['Gilberto Salomao', 'place:shopping-gilberto-salomao'],
      ['Granja do Torto', 'place:granja-do-torto'],
      ['PQEAT', 'place:parque-exposicoes-granja-torto'],
    ];

    for (const [query, expectedId] of expectedQueries) {
      const hits = searchOfflineIndex(bundle.searchIndex, query, { limit: 3 });
      expect(hits[0]?.id, `Query "${query}" should rank ${expectedId} first`).toBe(expectedId);
      expect(hits[0]?.stopIds?.length ?? 0).toBeGreaterThan(0);
    }

    // Searching SHIN QI 8 resolves to real Lago Norte stops (not mislabeled #6994 at UnB)
    const shin8 = searchOfflineIndex(bundle.searchIndex, 'SHIN QI 8', { limit: 3 });
    expect(shin8.length).toBeGreaterThan(0);
    expect(shin8[0]?.stopIds).not.toContain(6994);
  });
});
