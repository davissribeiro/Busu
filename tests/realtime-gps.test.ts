import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { searchPlacesOffline } from '../src/core/geocoder';
import {
  buildGeoserverCqlUrl,
  formatSignalAgeLabel,
  resolveGpsRequestTarget,
  SemobGpsClient,
} from '../src/core/gps-client';
import {
  applyRealtimeToRoute,
  estimateLiveBusArrivalAtStop,
  getLiveEtasForPatternStop,
  planRouteWithRealtime,
  snapLiveBusesToGraph,
} from '../src/core/realtime-router';
import { createTransitGraphIndex, planRoute } from '../src/core/router';
import type { SemobPosicaoOperatorGroup } from '../src/types/semob';
import type { TransitBundle } from '../src/types/transit';
import fixture from './fixtures/semob-reference-sample.json';

const bundle = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/plano-piloto.json'), 'utf-8'),
) as TransitBundle;
const graph = createTransitGraphIndex(bundle);
const captureMs = Date.parse(fixture.capturedAtIso);
const rawPosicoes = fixture.posicoes as unknown as SemobPosicaoOperatorGroup[];

describe('SemobGpsClient transport, caching, telemetry cleaning, and fallback badges', () => {
  it('selects native CapacitorHttp, Web proxy, Vite dev proxy, or scheduled-only fallback properly', () => {
    expect(
      resolveGpsRequestTarget(['116.1', '0.032'], {
        isNative: true,
        webProxyUrl: 'https://proxy.example/gps',
        isDev: false,
      }),
    ).toEqual({
      transport: 'capacitor-native',
      url: 'https://dados.semob.df.gov.br/posicao',
    });

    const webProxy = resolveGpsRequestTarget(['116.1', '0.032'], {
      isNative: false,
      webProxyUrl: 'https://busu-proxy.workers.dev/posicao',
      isDev: false,
    });
    expect(webProxy.transport).toBe('web-proxy');
    expect(webProxy.url).toContain('linhas=116.1%2C0.032');

    expect(
      resolveGpsRequestTarget(['116.1'], { isNative: false, webProxyUrl: '', isDev: true }),
    ).toEqual({
      transport: 'vite-dev-proxy',
      url: '/api/semob/posicao',
    });

    expect(
      resolveGpsRequestTarget(['116.1'], { isNative: false, webProxyUrl: '', isDev: false }),
    ).toEqual({
      transport: 'none',
      url: null,
    });
  });

  it('sanitizes CQL filter URLs for optional BR-only GeoServer fallback and formats signal ages', () => {
    const url = buildGeoserverCqlUrl(['116.1', '0.032', "'; DROP TABLE --"]);
    expect(url).toContain('semob%3Aultima_posicao');
    expect(url).toContain("cd_linha+IN+%28%27116.1%27%2C%270.032%27%29");
    expect(url).not.toContain('DROP');

    expect(formatSignalAgeLabel(null)).toBe('sem sinal');
    expect(formatSignalAgeLabel(8)).toBe('agora');
    expect(formatSignalAgeLabel(42)).toBe('há 42s');
    expect(formatSignalAgeLabel(65)).toBe('há 1 min');
    expect(formatSignalAgeLabel(180)).toBe('há 3 min');
  });

  it('fetches and cleans real SEMOB payloads via native CapacitorHttp with 12s cache', async () => {
    let now = captureMs;
    const nativeGet = vi.fn(async () => rawPosicoes);
    const client = new SemobGpsClient({
      isNative: true,
      nowMs: () => now,
      nativeGetImpl: nativeGet,
      cacheTtlMs: 12_000,
    });

    const snap1 = await client.fetchLivePositions(['116.1', '0.032']);
    expect(snap1.status).toBe('online');
    expect(snap1.transport).toBe('capacitor-native');
    expect(snap1.fromCache).toBe(false);
    expect(snap1.badgeLabel).toMatch(/^GPS ao vivo · há /);
    expect(snap1.freshestAgeSeconds).not.toBeNull();
    expect(snap1.freshestAgeSeconds!).toBeLessThan(300);
    // Stale 0.032 bus 124036 (>3 days old) must be discarded!
    expect(snap1.vehicles.some((v) => v.vehiclePrefix === '124036')).toBe(false);
    expect(snap1.vehicles.some((v) => v.lineNumber === '116.1')).toBe(true);
    expect(snap1.vehicles.every((v) => v.lineNumber === '116.1' || v.lineNumber === '0.032')).toBe(
      true,
    );

    // Second call within 12s reuses full-fleet cache even for a different line subset!
    now += 5_000;
    const snap2 = await client.fetchLivePositions(['0.011', '104.1']);
    expect(snap2.fromCache).toBe(true);
    expect(nativeGet).toHaveBeenCalledTimes(1);
    expect(snap2.vehicles.some((v) => v.lineNumber === '0.011')).toBe(true);
    expect(snap2.vehicles.some((v) => v.lineNumber === '104.1')).toBe(true);

    // After TTL expires, refetches live
    now += 15_000;
    await client.fetchLivePositions(['116.1']);
    expect(nativeGet).toHaveBeenCalledTimes(2);
  });

  it('returns clear offline, scheduled_only, stale, and network-error fallback badges without throwing', async () => {
    const offlineClient = new SemobGpsClient({
      isNative: true,
      isOnline: () => false,
      nowMs: () => captureMs,
    });
    const offSnap = await offlineClient.fetchLivePositions(['116.1']);
    expect(offSnap.status).toBe('offline');
    expect(offSnap.badgeLabel).toContain('Offline');
    expect(offSnap.vehicles).toEqual([]);

    const noProxyWeb = new SemobGpsClient({
      isNative: false,
      isDev: false,
      webProxyUrl: '',
      nowMs: () => captureMs,
    });
    const schedSnap = await noProxyWeb.fetchLivePositions(['116.1']);
    expect(schedSnap.status).toBe('scheduled_only');
    expect(schedSnap.badgeLabel).toContain('Horário programado');

    const failingWeb = new SemobGpsClient({
      isNative: false,
      webProxyUrl: 'https://proxy.example/posicao',
      nowMs: () => captureMs,
      fetchImpl: vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      }),
    });
    const errSnap = await failingWeb.fetchLivePositions(['116.1']);
    expect(errSnap.status).toBe('offline');
    expect(errSnap.badgeLabel).toContain('horário programado');
    expect(errSnap.detailMessage).toContain('ECONNREFUSED');

    // Stale-only payload (>5 min) returns explicit stale badge
    const staleOnlyClient = new SemobGpsClient({
      isNative: true,
      nowMs: () => captureMs + 10 * 60 * 1000, // 10 minutes after capture
      nativeGetImpl: async () => rawPosicoes,
    });
    const staleSnap = await staleOnlyClient.fetchLivePositions(['116.1', '0.032']);
    expect(staleSnap.status).toBe('stale');
    expect(staleSnap.badgeLabel).toContain('>5 min');
    expect(staleSnap.vehicles).toEqual([]);
  });
});

describe('Bus map-matching & real-time route ETA adjustment', () => {
  it('snaps real captured SEMOB buses onto Plano Piloto patterns including circular lines reporting IDA/VOLTA', async () => {
    const client = new SemobGpsClient({
      isNative: true,
      nowMs: () => captureMs,
      nativeGetImpl: async () => rawPosicoes,
    });
    const snap = await client.fetchLivePositions(['116.1', '0.011', '0.031', '0.032', '104.1', '605.1']);
    const snapped = snapLiveBusesToGraph(graph, snap.vehicles);

    // Must snap vehicles from circular lines even though /posicao reports IDA/VOLTA
    const snappedLines = new Set(snapped.map((s) => s.lineNumber));
    expect(snappedLines.has('116.1')).toBe(true);
    expect(snappedLines.has('0.011')).toBe(true);
    expect(snappedLines.has('0.031')).toBe(true);
    expect(snappedLines.has('0.032')).toBe(true);
    expect(snappedLines.has('104.1')).toBe(true);

    for (const sb of snapped) {
      expect(sb.perpMeters).toBeLessThanOrEqual(220);
      expect(sb.progressRatio).toBeGreaterThanOrEqual(0);
      expect(sb.progressRatio).toBeLessThanOrEqual(1);
      expect(sb.effectiveSpeedKmh).toBeGreaterThanOrEqual(12);
    }

    // Real 116.1 bus 123536 (on W3 Norte / 515 heading toward L2 Norte SQN 411) produces valid ETA to SQN 411 (stop 7369)
    const p116 = graph.patternById.get('116.1:CIRCULAR')!;
    const idxSqn411 = p116.stops.findIndex((s) => s.stopId === 7369);
    const etas = getLiveEtasForPatternStop(graph, snapped, '116.1:CIRCULAR', idxSqn411, 14 * 60 + 42);
    expect(etas.length).toBeGreaterThanOrEqual(1);
    expect(etas[0]!.etaMinutes).toBeGreaterThanOrEqual(0);
    expect(etas[0]!.etaMinutes).toBeLessThanOrEqual(40);
  });

  it('adjusts live wait times on both direct and 1-transfer routes and falls back cleanly when offline', async () => {
    const origin = searchPlacesOffline(graph, 'SQN 411')[0]!;
    const dest = searchPlacesOffline(graph, 'Ministerio das Comunicacoes')[0]!;
    const depMin = 7 * 60 + 30; // 07:30

    const baseline = planRoute(graph, {
      origin,
      destination: dest,
      departureMin: depMin,
      dayType: 'weekday',
    });
    const bestDirect = baseline.bestDirect!;
    const targetPattern = graph.patternById.get(bestDirect.legs[0].patternId)!;
    const boardIdx = bestDirect.legs[0].boardStopIndex;
    const boardDistM = targetPattern.stops[boardIdx]!.distMeters;

    // Place a live bus ~1.2 km upstream of the boarding stop moving at 24 km/h (ETA ~3 min + walk -> earlier than scheduled 10m wait!)
    const upstreamShapePt = targetPattern.shape.find((_, idx) => idx > 0) ?? targetPattern.shape[0]!;
    const syntheticNowMs = Date.parse('2026-12-29T10:30:00Z'); // 07:30:00 BRT
    const busPosDistTarget = Math.max(0, boardDistM - 1500);
    // Find stop or shape coordinate near busPosDistTarget
    const upstreamStop =
      [...targetPattern.stops]
        .reverse()
        .find((s) => s.distMeters <= busPosDistTarget && s.distMeters >= Math.max(0, boardDistM - 3000)) ??
      targetPattern.stops[0]!;
    const upstreamStopObj = graph.stopById.get(upstreamStop.stopId);
    const busLon = upstreamStopObj?.lon ?? upstreamShapePt[0];
    const busLat = upstreamStopObj?.lat ?? upstreamShapePt[1];

    const syntheticLivePayload: SemobPosicaoOperatorGroup[] = [
      {
        type: 'FeatureCollection',
        NomeOperadora: 'VIAÇÃO PIONEIRA BACIA - 02',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [busLon, busLat] },
            properties: {
              veiculo: {
                prefixo: '999001',
                numero: targetPattern.lineNumber,
                sentido: targetPattern.direction,
                imei: null,
              },
              direcao: '180,0',
              velocidade: '30',
              datalocal: '2026-12-29 07:29:45',
            },
          },
        ],
      },
    ];

    const liveClient = new SemobGpsClient({
      isNative: true,
      nowMs: () => syntheticNowMs,
      nativeGetImpl: async () => syntheticLivePayload,
    });

    const rtRes = await planRouteWithRealtime(
      graph,
      { origin, destination: dest, departureMin: depMin, dayType: 'weekday' },
      liveClient,
    );

    expect(rtRes.gps.status).toBe('online');
    expect(rtRes.gps.badgeLabel).toContain('GPS ao vivo');
    expect(rtRes.snappedBuses.length).toBe(1);
    expect(rtRes.hasRealtimeAdjustments).toBe(true);

    const adjustedOption = rtRes.directOptions.find(
      (o) => o.legs[0].patternId === targetPattern.id,
    );
    expect(adjustedOption).toBeDefined();
    expect(adjustedOption!.legs[0].isRealtimeAdjusted).toBe(true);
    expect(adjustedOption!.totalDurationMin).toBeLessThanOrEqual(bestDirect.totalDurationMin);

    // Offline fallback returns baseline intact with clear offline status
    const offlineClient = new SemobGpsClient({
      isNative: true,
      isOnline: () => false,
      nowMs: () => syntheticNowMs,
    });
    const offRes = await planRouteWithRealtime(
      graph,
      { origin, destination: dest, departureMin: depMin, dayType: 'weekday' },
      offlineClient,
    );
    expect(offRes.gps.status).toBe('offline');
    expect(offRes.hasRealtimeAdjustments).toBe(false);
    expect(offRes.bestDirect?.totalDurationMin).toBe(baseline.bestDirect?.totalDurationMin);
  });

  it('handles circular wrap-around ETA cleanly when bus is finishing loop', () => {
    const p104 = graph.patternById.get('104.1:CIRCULAR')!;
    const mockSnapped = {
      bus: {
        operatorName: 'VIAÇÃO PIRACICABANA - BACIA 01',
        vehiclePrefix: '125067',
        lineNumber: '104.1',
        reportedDirection: 'VOLTA' as const,
        lat: -15.79409,
        lon: -47.88179,
        speedKmh: 20,
        headingDeg: 26,
        recordedAtLocal: '2026-12-29 14:41:16',
        recordedAtMs: captureMs - 30_000,
        ageSeconds: 30,
      },
      patternId: p104.id,
      lineNumber: '104.1',
      arcMeters: p104.lengthMeters - 1200,
      perpMeters: 12,
      progressRatio: 0.92,
      effectiveSpeedKmh: 20,
      nextStopId: 90001,
    };

    // Target stop early in the next loop (1060m after terminal) -> remaining ~2260m (~7 min)
    const eta = estimateLiveBusArrivalAtStop(mockSnapped, p104, 1060, 14 * 60 + 42);
    expect(eta).not.toBeNull();
    expect(eta!.remainingMeters).toBeCloseTo(2260, -2);
    expect(eta!.etaMinutes).toBeGreaterThanOrEqual(4);
    expect(eta!.etaMinutes).toBeLessThanOrEqual(12);

    // Direct call to applyRealtimeToRoute with empty online snapshot preserves baseline cleanly
    const origin = searchPlacesOffline(graph, 'Clube da Aeronautica')[0]!;
    const dest = searchPlacesOffline(graph, 'SQN 411')[0]!;
    const query = { origin, destination: dest, departureMin: 17 * 60 + 30, dayType: 'weekday' as const };
    const baseline = planRoute(graph, query);
    const unchanged = applyRealtimeToRoute(graph, query, baseline, {
      status: 'online',
      transport: 'capacitor-native',
      badgeLabel: 'GPS online · nenhum ônibus ativo nas linhas',
      fetchedAtMs: captureMs,
      signalAgeSeconds: null,
      freshestAgeSeconds: null,
      vehicles: [],
      stats: {
        rawTotal: 0,
        droppedEmptyLine: 0,
        droppedStaleOrInvalidTime: 0,
        droppedBadCoords: 0,
        droppedByLineFilter: 0,
        kept: 0,
      },
      fromCache: false,
    });
    expect(unchanged.hasRealtimeAdjustments).toBe(false);
    expect(unchanged.bestTransfer?.id).toBe(baseline.bestTransfer?.id);
  });
});
