import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  resolveMapPoint,
  searchPlaces,
  searchPlacesOffline,
  type FetchLike,
} from '../src/core/geocoder';
import {
  createTransitGraphIndex,
  formatMinutesAsTime,
  planRoute,
  type RouteOption,
} from '../src/core/router';
import type { TransitBundle } from '../src/types/transit';

const bundle = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/plano-piloto.json'), 'utf-8'),
) as TransitBundle;
const graph = createTransitGraphIndex(bundle);

function assertRouteOptionInvariants(opt: RouteOption, minTransferBufferMin: number): void {
  expect(opt.arrivalMin).toBeGreaterThan(opt.departureMin);
  expect(opt.totalDurationMin).toBe(opt.arrivalMin - opt.departureMin);
  expect(opt.totalWalkMeters).toBeGreaterThanOrEqual(0);
  expect(opt.totalWaitMin).toBeGreaterThanOrEqual(0);
  expect(opt.totalRideMin).toBeGreaterThan(0);

  const leg1 = opt.legs[0];
  expect(leg1.boardMin).toBeGreaterThanOrEqual(opt.departureMin + opt.originWalkMin);
  expect(leg1.alightMin).toBeGreaterThan(leg1.boardMin);
  expect(leg1.stopsCount).toBeGreaterThan(0);

  if (opt.kind === 'direct') {
    expect(opt.legs).toHaveLength(1);
    expect(opt.transfer).toBeUndefined();
    expect(opt.arrivalMin).toBe(leg1.alightMin + opt.destWalkMin);
  } else {
    expect(opt.legs).toHaveLength(2);
    expect(opt.transfer).toBeDefined();
    const leg2 = opt.legs[1]!;
    const tx = opt.transfer!;
    expect(leg2.lineNumber).not.toBe(leg1.lineNumber);
    expect(leg2.boardMin).toBeGreaterThanOrEqual(
      leg1.alightMin + tx.walkMin + minTransferBufferMin,
    );
    expect(leg2.alightMin).toBeGreaterThan(leg2.boardMin);
    expect(opt.arrivalMin).toBe(leg2.alightMin + opt.destWalkMin);
    expect(opt.totalWalkMeters).toBe(opt.originWalkMeters + tx.walkMeters + opt.destWalkMeters);
  }
}

describe('Local RAPTOR router on the 4 typical Plano Piloto trips', () => {
  it('1) SQN 411 Norte → Ministério das Comunicações (weekday 07:30)', () => {
    const origin = searchPlacesOffline(graph, 'SQN 411')[0]!;
    const dest = searchPlacesOffline(graph, 'Ministerio das Comunicacoes')[0]!;

    const res = planRoute(graph, {
      origin,
      destination: dest,
      departureMin: 7 * 60 + 30,
      dayType: 'weekday',
    });

    expect(res.bestDirect).not.toBeNull();
    expect(res.directOptions.length).toBeGreaterThanOrEqual(3);
    expect(res.bestDirect!.totalDurationMin).toBeLessThanOrEqual(45);
    for (const opt of [...res.directOptions, ...res.transferOptions]) {
      assertRouteOptionInvariants(opt, 3);
    }
  });

  it('2) Ministério das Comunicações → APCEF Asa Norte (weekday 17:15)', () => {
    const origin = searchPlacesOffline(graph, 'Ministerio das Comunicacoes')[0]!;
    const dest = searchPlacesOffline(graph, 'APCEF')[0]!;

    const res = planRoute(graph, {
      origin,
      destination: dest,
      departureMin: 17 * 60 + 15,
      dayType: 'weekday',
    });

    expect(res.bestDirect).not.toBeNull();
    expect(res.bestTransfer).not.toBeNull();
    expect(res.recommendation).not.toBe('none');
    for (const opt of [...res.directOptions, ...res.transferOptions]) {
      assertRouteOptionInvariants(opt, 3);
    }
  });

  it('3) SQN 411 Norte → Hospital Santa Lúcia Sul (weekday 08:00) compares direct vs. faster 1-transfer', () => {
    const origin = searchPlacesOffline(graph, 'SQN 411')[0]!;
    const dest = searchPlacesOffline(graph, 'Hospital Santa Lucia Sul')[0]!;

    const res = planRoute(graph, {
      origin,
      destination: dest,
      departureMin: 8 * 60,
      dayType: 'weekday',
      minTransferGainMin: 5,
    });

    expect(res.bestDirect).not.toBeNull();
    expect(res.bestTransfer).not.toBeNull();
    expect(res.timeSavedWithTransferMin).not.toBeNull();
    expect(res.timeSavedWithTransferMin!).toBeGreaterThanOrEqual(5);
    expect(res.recommendation).toBe('transfer_faster');
    expect(res.recommendationReason).toContain('economiza');

    // Changing user preference to require >= 20 min savings flips recommendation back to direct
    const conservative = planRoute(graph, {
      origin,
      destination: dest,
      departureMin: 8 * 60,
      dayType: 'weekday',
      minTransferGainMin: 20,
    });
    expect(conservative.recommendation).toBe('direct');
  });

  it('4) Clube da Aeronáutica → SQN 411 Norte (weekday 17:30) highlights major savings via integration', () => {
    const origin = searchPlacesOffline(graph, 'Clube da Aeronautica')[0]!;
    const dest = searchPlacesOffline(graph, 'SQN 411')[0]!;

    const res = planRoute(graph, {
      origin,
      destination: dest,
      departureMin: 17 * 60 + 30,
      dayType: 'weekday',
    });

    expect(res.bestDirect).not.toBeNull();
    expect(res.bestTransfer).not.toBeNull();
    expect(res.recommendation).toBe('transfer_faster');
    expect(res.timeSavedWithTransferMin!).toBeGreaterThanOrEqual(20);

    for (const opt of [...res.directOptions, ...res.transferOptions]) {
      assertRouteOptionInvariants(opt, 3);
    }
  });

  it('prunes dominated pointless transfers when one leg alone already arrives equally fast directly', () => {
    const origin = searchPlacesOffline(graph, 'Clube da Aeronautica')[0]!;
    const dest = searchPlacesOffline(graph, 'SQN 411')[0]!;

    const res = planRoute(graph, {
      origin,
      destination: dest,
      departureMin: 14 * 60,
      dayType: 'saturday',
    });

    expect(res.bestDirect).not.toBeNull();
    const bestDirectLine = res.bestDirect!.legs[0].lineNumber;
    // Must not suggest taking another bus only to catch the exact same direct trip arriving at the same minute
    for (const tx of res.transferOptions) {
      if (tx.legs[0].lineNumber === bestDirectLine || tx.legs[1]!.lineNumber === bestDirectLine) {
        expect(tx.arrivalMin).toBeLessThan(res.bestDirect!.arrivalMin);
      }
    }
  });

  it('supports real-time boarding override hook (Etapa 5 readiness) and time formatting', () => {
    expect(formatMinutesAsTime(450)).toBe('07:30');
    expect(formatMinutesAsTime(1445)).toBe('00:05');

    const origin = searchPlacesOffline(graph, 'SQN 411')[0]!;
    const dest = searchPlacesOffline(graph, 'Ministerio das Comunicacoes')[0]!;

    const baseline = planRoute(graph, {
      origin,
      destination: dest,
      departureMin: 7 * 60 + 30,
      dayType: 'weekday',
    });
    const target = baseline.bestDirect!;
    const targetLeg = target.legs[0];

    // Simulate GPS showing the bus 4 minutes earlier than scheduled (still after user reaches stop)
    const earlierMin = Math.max(
      baseline.query.departureMin + target.originWalkMin,
      targetLeg.boardMin - 4,
    );
    const adjusted = planRoute(graph, {
      origin,
      destination: dest,
      departureMin: 7 * 60 + 30,
      dayType: 'weekday',
      adjustBoardTimeMin: ({ patternId }) =>
        patternId === targetLeg.patternId ? earlierMin : null,
    });

    const adjustedMatch = adjusted.directOptions.find(
      (o) => o.legs[0].patternId === targetLeg.patternId,
    );
    expect(adjustedMatch).toBeDefined();
    expect(adjustedMatch!.legs[0].isRealtimeAdjusted).toBe(true);
    expect(adjustedMatch!.legs[0].boardMin).toBe(earlierMin);
  });
});

describe('Address geocoding & map-tap resolution', () => {
  it('resolves Brasília quadras and landmarks offline with nearest stop IDs', () => {
    const q411 = searchPlacesOffline(graph, 'SQN 411');
    expect(q411[0]?.source).toBe('offline');
    expect(q411[0]?.stopIds?.length).toBeGreaterThan(0);
    expect(q411[0]?.withinPlanoPiloto).toBe(true);
    expect(q411[0]?.nearestStopMeters).toBeLessThan(500);

    const hosp = searchPlacesOffline(graph, 'Santa Lúcia Sul');
    expect(hosp[0]?.id).toBe('place:hospital-santa-lucia-sul');
  });

  it('enriches unknown street/POI queries with Photon and falls back to Nominatim or offline gracefully', async () => {
    const photonFetch: FetchLike = vi.fn(async (url) => {
      if (url.includes('photon.komoot.io')) {
        return new Response(
          JSON.stringify({
            features: [
              {
                geometry: { coordinates: [-47.8878, -15.7912] },
                properties: {
                  osm_id: 12345,
                  name: 'Biblioteca Demonstrativa',
                  district: 'Asa Sul',
                  city: 'Brasília',
                },
              },
              {
                // Out-of-bounds result (Taguatinga) must be filtered out
                geometry: { coordinates: [-48.055, -15.833] },
                properties: { osm_id: 999, name: 'Fora do Plano Piloto' },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('[]', { status: 200 });
    });

    const res = await searchPlaces(graph, 'Biblioteca Demonstrativa 506', {
      allowOnline: true,
      fetchImpl: photonFetch,
    });
    expect(res.some((r) => r.source === 'photon' && r.label === 'Biblioteca Demonstrativa')).toBe(
      true,
    );
    expect(res.every((r) => r.withinPlanoPiloto)).toBe(true);

    // When Photon fails, falls back to Nominatim
    const nominatimFallback: FetchLike = vi.fn(async (url) => {
      if (url.includes('photon.komoot.io')) {
        throw new Error('Network offline');
      }
      return new Response(
        JSON.stringify([
          {
            place_id: 777,
            name: 'Cine Brasília',
            lat: '-15.8152',
            lon: '-47.9022',
            address: { neighbourhood: 'Asa Sul' },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const resNom = await searchPlaces(graph, 'Cine Brasilia EQS 106', {
      allowOnline: true,
      fetchImpl: nominatimFallback,
    });
    expect(resNom.some((r) => r.source === 'nominatim' && r.label === 'Cine Brasília')).toBe(true);

    // When completely offline (both throw), returns offline results without throwing
    const offlineFetch: FetchLike = vi.fn(async () => {
      throw new Error('Offline');
    });
    const resOffline = await searchPlaces(graph, 'SQN 411', {
      allowOnline: true,
      fetchImpl: offlineFetch,
    });
    expect(resOffline.length).toBeGreaterThan(0);
    expect(resOffline[0]?.source).toBe('offline');
  });

  it('resolves tapped map coordinates into routable Plano Piloto points offline and with reverse geocoding', async () => {
    // Tap right on APCEF
    const tappedApcef = await resolveMapPoint(graph, -15.75505, -47.8692);
    expect(tappedApcef.withinPlanoPiloto).toBe(true);
    expect(tappedApcef.label).toContain('APCEF');
    expect(tappedApcef.stopIds).toContain(7439);

    // Tap on a generic street corner far from named landmarks -> uses reverse geocoding when online
    const reverseFetch: FetchLike = vi.fn(async () =>
      new Response(
        JSON.stringify({
          features: [
            {
              properties: { name: 'Comércio Local 205 Norte', district: 'Asa Norte' },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const tappedCorner = await resolveMapPoint(graph, -15.7642, -47.886, {
      allowOnlineReverse: true,
      fetchImpl: reverseFetch,
    });
    expect(tappedCorner.withinPlanoPiloto).toBe(true);
    expect(tappedCorner.stopIds?.length).toBeGreaterThan(0);
    expect(tappedCorner.source).toBe('map');

    // Tap outside expanded coverage area reports withinPlanoPiloto = false
    const tappedOutside = await resolveMapPoint(graph, -15.833, -48.11);
    expect(tappedOutside.withinPlanoPiloto).toBe(false);
    expect(tappedOutside.stopIds).toEqual([]);
  });

  it('Etapa 17: allows tapping from Aeroporto to Granja do Torto and keeps RAPTOR routing fluid on the expanded graph', async () => {
    const expandedPoints: Array<[string, number, number]> = [
      ['Aeroporto de Brasília', -15.8699, -47.92178],
      ['Granja do Torto / PQEAT', -15.7065, -47.9118],
      ['Cruzeiro Novo', -15.7975, -47.9378],
      ['Sudoeste', -15.7995, -47.9235],
      ['Shopping Iguatemi (Lago Norte)', -15.7192, -47.884],
      ['Hospital Sarah Lago Norte', -15.7706, -47.833],
      ['Feira dos Importados (SIA)', -15.8035, -47.9535],
    ];

    for (const [name, lat, lon] of expandedPoints) {
      const pt = await resolveMapPoint(graph, lat, lon, { maxWalkMeters: 600 });
      expect(pt.withinPlanoPiloto, `${name} should be inside expanded bounds`).toBe(true);
      expect(pt.stopIds?.length ?? 0, `${name} should resolve to >= 1 active stop`).toBeGreaterThan(0);
      expect(pt.nearestStopMeters).not.toBeNull();
      expect(pt.nearestStopMeters!).toBeLessThanOrEqual(450);
    }

    // Measure RAPTOR latency across representative expanded-area OD pairs
    const pairs: Array<[string, string]> = [
      ['SQN 411', 'Cruzeiro Novo'],
      ['Rodoviaria', 'Aeroporto'],
      ['Sudoeste', 'Ministerio das Comunicacoes'],
      ['Granja do Torto', 'Rodoviaria'],
      ['Feira dos Importados', 'SQN 411'],
      ['Iguatemi', 'Rodoviaria'],
    ];

    const t0 = performance.now();
    for (const [origQ, destQ] of pairs) {
      const origin = searchPlacesOffline(graph, origQ)[0]!;
      const dest = searchPlacesOffline(graph, destQ)[0]!;
      const res = planRoute(graph, {
        origin,
        destination: dest,
        departureMin: 8 * 60,
        dayType: 'weekday',
      });
      expect(res.recommendation, `${origQ} -> ${destQ} should be routable`).not.toBe('none');
      expect(res.bestDirect ?? res.bestTransfer).not.toBeNull();
    }
    const elapsedMs = performance.now() - t0;
    // All 6 cross-RA queries combined must stay well under 2.5s (average < 400ms even under CI CPU load)
    expect(elapsedMs).toBeLessThan(2500);
  });
});
