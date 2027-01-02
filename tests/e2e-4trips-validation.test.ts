import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_IDENTITY, REFERENCE_LINES, REFERENCE_TRIPS } from '../src/config/semob.ts';
import { searchPlacesOffline } from '../src/core/geocoder.ts';
import { SemobGpsClient } from '../src/core/gps-client.ts';
import { computeBounds, slicePatternShape } from '../src/core/map-geometry.ts';
import { planRouteWithRealtime } from '../src/core/realtime-router.ts';
import { createTransitGraphIndex, planRoute, type RouteOption } from '../src/core/router.ts';
import type { SemobPosicaoOperatorGroup } from '../src/types/semob.ts';
import type { TransitBundle } from '../src/types/transit.ts';

const bundle = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/plano-piloto.json'), 'utf-8'),
) as TransitBundle;
const graph = createTransitGraphIndex(bundle);

function assertDrawableMapRoute(opt: RouteOption): void {
  for (const leg of opt.legs) {
    const pattern = graph.patternById.get(leg.patternId);
    expect(pattern).toBeDefined();
    const s = pattern!.stops[leg.boardStopIndex];
    const e = pattern!.stops[leg.alightStopIndex];
    expect(s).toBeDefined();
    expect(e).toBeDefined();
    const coords = slicePatternShape(pattern!, s!.distMeters, e!.distMeters, graph.stopById);
    expect(coords.length).toBeGreaterThanOrEqual(2);
    expect(computeBounds(coords)).not.toBeNull();
  }
}

describe('Etapa 9: Validação ponta a ponta dos 4 trajetos típicos (offline, online e mapa)', () => {
  const typicalTimesMin = [
    7 * 60 + 30,  // 1) SQN 411 -> Min. Comunicações
    17 * 60 + 15, // 2) Min. Comunicações -> APCEF
    8 * 60 + 0,   // 3) SQN 411 -> Hospital Santa Lúcia Sul
    17 * 60 + 30, // 4) Clube da Aeronáutica -> SQN 411
  ];

  it('valida todos os 4 trajetos em modo offline (programado) com traçados desenháveis no mapa', () => {
    REFERENCE_TRIPS.forEach((trip, idx) => {
      const origStop = graph.stopById.get(trip.originStopCodes[0]!)!;
      const destStop = graph.stopById.get(trip.destinationStopCodes[0]!)!;
      expect(origStop).toBeDefined();
      expect(destStop).toBeDefined();

      const res = planRoute(graph, {
        origin: {
          label: trip.originName,
          lat: origStop.lat,
          lon: origStop.lon,
          stopIds: trip.originStopCodes,
        },
        destination: {
          label: trip.destinationName,
          lat: destStop.lat,
          lon: destStop.lon,
          stopIds: trip.destinationStopCodes,
        },
        departureMin: typicalTimesMin[idx]!,
        dayType: 'weekday',
      });

      expect(res.recommendation).not.toBe('none');
      expect(res.bestDirect ?? res.bestTransfer).not.toBeNull();
      if (res.bestDirect) assertDrawableMapRoute(res.bestDirect);
      if (res.bestTransfer) {
        assertDrawableMapRoute(res.bestTransfer);
        expect(res.bestTransfer.transfer).toBeDefined();
      }
    });
  });

  it('valida fallback transparente quando Web está sem proxy configurado e quando rede falha', async () => {
    const trip = REFERENCE_TRIPS[2]!;
    const origStop = graph.stopById.get(trip.originStopCodes[0]!)!;
    const destStop = graph.stopById.get(trip.destinationStopCodes[0]!)!;

    // Web sem VITE_GPS_PROXY_URL em produção -> retorna scheduled_only sem travar
    const webNoProxy = new SemobGpsClient({
      isNative: false,
      isDev: false,
      webProxyUrl: '',
      isOnline: () => true,
    });
    const webRes = await planRouteWithRealtime(
      graph,
      {
        origin: { label: trip.originName, lat: origStop.lat, lon: origStop.lon, stopIds: trip.originStopCodes },
        destination: { label: trip.destinationName, lat: destStop.lat, lon: destStop.lon, stopIds: trip.destinationStopCodes },
        departureMin: 8 * 60,
        dayType: 'weekday',
      },
      webNoProxy,
    );
    expect(webRes.gps.status).toBe('scheduled_only');
    expect(webRes.bestTransfer).not.toBeNull();

    // Android com CapacitorHttp simulando offline/erro de rede -> fallback seguro para programado
    const androidOffline = new SemobGpsClient({
      isNative: true,
      isOnline: () => true,
      nativeGetImpl: async () => {
        throw new Error('Network unreachable');
      },
    });
    const androidRes = await planRouteWithRealtime(
      graph,
      {
        origin: { label: trip.originName, lat: origStop.lat, lon: origStop.lon, stopIds: trip.originStopCodes },
        destination: { label: trip.destinationName, lat: destStop.lat, lon: destStop.lon, stopIds: trip.destinationStopCodes },
        departureMin: 8 * 60,
        dayType: 'weekday',
      },
      androidOffline,
    );
    expect(androidRes.gps.status).toBe('offline');
    expect(androidRes.bestTransfer).not.toBeNull();
  });

  it('valida ajuste em tempo real via CapacitorHttp (Android online) nos 4 trajetos típicos', async () => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    // Format BRT UTC-3 timestamp 20 seconds ago
    const brt = new Date(now.getTime() - 3 * 3600_000 - 20_000);
    const datalocal = `${brt.getUTCFullYear()}-${pad(brt.getUTCMonth() + 1)}-${pad(brt.getUTCDate())} ${pad(brt.getUTCHours())}:${pad(brt.getUTCMinutes())}:${pad(brt.getUTCSeconds())}`;

    // Pick one active bus for each reference line positioned at its 1st stop
    const features = REFERENCE_LINES.map((ln, idx) => {
      const pat = bundle.patterns.find((p) => p.lineNumber === ln && p.stops.length > 0)!;
      const st = graph.stopById.get(pat.stops[0]!.stopId)!;
      return {
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [st.lon, st.lat] as [number, number] },
        properties: {
          veiculo: {
            prefixo: `3000${idx}`,
            numero: ln,
            sentido: pat.direction === 'CIRCULAR' ? 'IDA' : pat.direction,
          },
          direcao: '90',
          velocidade: '28',
          datalocal,
        },
      };
    });

    const payload: SemobPosicaoOperatorGroup[] = [
      {
        type: 'FeatureCollection',
        NomeOperadora: 'PIRACICABANA',
        features,
      },
    ];

    const androidOnline = new SemobGpsClient({
      isNative: true,
      isOnline: () => true,
      nativeGetImpl: async () => payload,
    });

    for (let idx = 0; idx < REFERENCE_TRIPS.length; idx += 1) {
      const trip = REFERENCE_TRIPS[idx]!;
      const origStop = graph.stopById.get(trip.originStopCodes[0]!)!;
      const destStop = graph.stopById.get(trip.destinationStopCodes[0]!)!;

      const res = await planRouteWithRealtime(
        graph,
        {
          origin: { label: trip.originName, lat: origStop.lat, lon: origStop.lon, stopIds: trip.originStopCodes },
          destination: { label: trip.destinationName, lat: destStop.lat, lon: destStop.lon, stopIds: trip.destinationStopCodes },
          departureMin: typicalTimesMin[idx]!,
          dayType: 'weekday',
        },
        androidOnline,
        { forceRefresh: true },
      );

      expect(res.gps.status).toBe('online');
      expect(res.gps.transport).toBe('capacitor-native');
      expect(res.recommendation).not.toBe('none');
    }
  });

  it('valida integridade de empacotamento Android, ícone 512x512 e metadados do app', () => {
    expect(existsSync(resolve(process.cwd(), 'public/icon-512.png'))).toBe(true);
    const pngHeader = readFileSync(resolve(process.cwd(), 'public/icon-512.png')).subarray(0, 24);
    expect(pngHeader.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    // PNG IHDR width/height (bytes 16..23) == 512 x 512
    expect(pngHeader.readUInt32BE(16)).toBe(512);
    expect(pngHeader.readUInt32BE(20)).toBe(512);

    const manifest = readFileSync(
      resolve(process.cwd(), 'android/app/src/main/AndroidManifest.xml'),
      'utf-8',
    );
    expect(manifest).toContain('android:exported="true"');
    expect(manifest).toContain('android.intent.action.MAIN');
    expect(manifest).toContain('android.intent.category.LAUNCHER');
    expect(manifest).toContain('android.permission.ACCESS_FINE_LOCATION');

    const gradle = readFileSync(resolve(process.cwd(), 'android/app/build.gradle'), 'utf-8');
    expect(gradle).toContain(`applicationId "${APP_IDENTITY.appId}"`);
    expect(gradle).toContain('ANDROID_KEYSTORE_PATH');
  });
});

describe('Etapa 18: Validação E2E das novas regiões (A + Granja do Torto)', () => {
  const expandedTrips: ReadonlyArray<{
    label: string;
    originQuery: string;
    destQuery: string;
    departureMin: number;
    expectDirect?: boolean;
    expectTransfer?: boolean;
  }> = [
    {
      label: 'SQN 411 Norte → Cruzeiro Novo',
      originQuery: 'SQN 411',
      destQuery: 'Cruzeiro Novo',
      departureMin: 8 * 60,
      expectDirect: true,
      expectTransfer: true,
    },
    {
      label: 'Sudoeste → Ministério das Comunicações',
      originQuery: 'Sudoeste',
      destQuery: 'Ministerio das Comunicacoes',
      departureMin: 8 * 60,
      expectDirect: true,
      expectTransfer: true,
    },
    {
      label: 'Terraço Shopping (Octogonal) → Rodoviária',
      originQuery: 'Terraco Shopping',
      destQuery: 'Rodoviaria',
      departureMin: 8 * 60 + 15,
      expectDirect: true,
      expectTransfer: true,
    },
    {
      label: 'Feira dos Importados (SIA) → SQN 411 Norte',
      originQuery: 'Feira dos Importados',
      destQuery: 'SQN 411',
      departureMin: 12 * 60,
      expectTransfer: true,
    },
    {
      label: 'Shopping Iguatemi (Lago Norte) → Rodoviária',
      originQuery: 'Iguatemi',
      destQuery: 'Rodoviaria',
      departureMin: 8 * 60,
      expectDirect: true,
      expectTransfer: true,
    },
    {
      label: 'Hospital Sarah Lago Norte → Rodoviária',
      originQuery: 'Hospital Sarah Lago Norte',
      destQuery: 'Rodoviaria',
      departureMin: 8 * 60,
      expectDirect: true,
      expectTransfer: true,
    },
    {
      label: 'Rodoviária → Aeroporto Internacional de Brasília (BSB)',
      originQuery: 'Rodoviaria',
      destQuery: 'Aeroporto',
      departureMin: 8 * 60,
      expectDirect: true,
      expectTransfer: true,
    },
    {
      label: 'SQN 411 Norte → Aeroporto Internacional de Brasília (BSB)',
      originQuery: 'SQN 411',
      destQuery: 'Aeroporto',
      departureMin: 8 * 60,
      expectDirect: true,
      expectTransfer: true,
    },
    {
      label: 'Granja do Torto → Rodoviária',
      originQuery: 'Granja do Torto',
      destQuery: 'Rodoviaria',
      departureMin: 8 * 60,
      expectDirect: true,
      expectTransfer: true,
    },
  ];

  it('roteia e desenha no mapa todos os trajetos das novas regiões (direto e 1 integração)', () => {
    for (const tc of expandedTrips) {
      const origin = searchPlacesOffline(graph, tc.originQuery)[0];
      const dest = searchPlacesOffline(graph, tc.destQuery)[0];
      expect(origin, `Origin "${tc.originQuery}" must resolve offline`).toBeDefined();
      expect(dest, `Dest "${tc.destQuery}" must resolve offline`).toBeDefined();

      const res = planRoute(graph, {
        origin: origin!,
        destination: dest!,
        departureMin: tc.departureMin,
        dayType: 'weekday',
      });

      expect(res.recommendation, `${tc.label} must have a valid route`).not.toBe('none');
      if (tc.expectDirect) {
        expect(res.bestDirect, `${tc.label} should have a direct bus option`).not.toBeNull();
        assertDrawableMapRoute(res.bestDirect!);
      }
      if (tc.expectTransfer) {
        expect(res.bestTransfer, `${tc.label} should have a 1-transfer option`).not.toBeNull();
        assertDrawableMapRoute(res.bestTransfer!);
        expect(res.bestTransfer!.transfer).toBeDefined();
      }
    }
  });
});
