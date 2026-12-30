import { describe, expect, it } from 'vitest';
import {
  computeBounds,
  computeSegmentBearingDeg,
  computeStopDotStyle,
  estimateHeadingAlongPattern,
  formatBusTelemetrySummary,
  getMapTileConfig,
  MINIMAL_TILE_URL,
  OSM_TILE_URL,
  patternShapeToLatLngs,
  resolveBusHeadingDeg,
  slicePatternShape,
} from '../src/core/map-geometry.ts';
import type { NormalizedLiveBus } from '../src/types/semob.ts';
import type { TransitPattern, TransitStop } from '../src/types/transit.ts';

const SAMPLE_PATTERN: TransitPattern = {
  id: '116.1:IDA',
  lineNumber: '116.1',
  direction: 'IDA',
  durationMin: 20,
  lengthMeters: 2000,
  stops: [
    { stopId: 1, distMeters: 0, offsetMin: 0 },
    { stopId: 2, distMeters: 1000, offsetMin: 10 },
    { stopId: 3, distMeters: 2000, offsetMin: 20 },
  ],
  departures: { weekday: [480], saturday: [], sunday: [] },
  // Straight line heading East -> North: [lon, lat]
  shape: [
    [-47.89, -15.79],
    [-47.88, -15.79],
    [-47.88, -15.78],
  ],
};

const SAMPLE_BUS: NormalizedLiveBus = {
  vehiclePrefix: '32410',
  lineNumber: '116.1',
  operatorName: 'PIRACICABANA',
  lat: -15.79,
  lon: -47.885,
  speedKmh: 31.4,
  headingDeg: 90,
  reportedDirection: 'IDA',
  recordedAtLocal: '2026-12-29 08:00:00',
  recordedAtMs: Date.now() - 25_000,
  ageSeconds: 25,
};

describe('map-geometry', () => {
  it('converts pattern [lon, lat] shape to Leaflet [lat, lon] tuples', () => {
    const latLngs = patternShapeToLatLngs(SAMPLE_PATTERN);
    expect(latLngs).toEqual([
      [-15.79, -47.89],
      [-15.79, -47.88],
      [-15.78, -47.88],
    ]);
  });

  it('slices pattern shape linearly with endpoint interpolation', () => {
    const sliced = slicePatternShape(SAMPLE_PATTERN, 500, 1500);
    expect(sliced.length).toBe(3);
    // Start should be midway along first eastbound segment (~lon -47.885, lat -15.79)
    expect(sliced[0]![0]).toBeCloseTo(-15.79, 4);
    expect(sliced[0]![1]).toBeGreaterThan(-47.887);
    expect(sliced[0]![1]).toBeLessThan(-47.883);
    // Corner vertex preserved
    expect(sliced[1]).toEqual([-15.79, -47.88]);
    // End should be midway along second northbound segment (~lat -15.785, lon -47.88)
    expect(sliced[2]![1]).toBeCloseTo(-47.88, 4);
    expect(sliced[2]![0]).toBeGreaterThan(-15.787);
    expect(sliced[2]![0]).toBeLessThan(-15.783);
  });

  it('handles circular wrap-around slicing when endDist < startDist', () => {
    const circular: TransitPattern = {
      ...SAMPLE_PATTERN,
      id: '0.032:CIRCULAR',
      lineNumber: '0.032',
      direction: 'CIRCULAR',
    };
    const wrapped = slicePatternShape(circular, 1500, 500);
    expect(wrapped.length).toBeGreaterThanOrEqual(4);
    expect(wrapped[0]![0]).toBeGreaterThan(-15.787);
    expect(wrapped[wrapped.length - 1]![1]).toBeLessThan(-47.883);
  });

  it('falls back to stop coordinates when pattern shape is empty', () => {
    const noShape: TransitPattern = { ...SAMPLE_PATTERN, shape: [] };
    const stopMap = new Map<number, TransitStop>([
      [1, { id: 1, name: 'A', ra: 'Plano Piloto', lat: -15.79, lon: -47.89 }],
      [2, { id: 2, name: 'B', ra: 'Plano Piloto', lat: -15.79, lon: -47.88 }],
    ]);
    const coords = slicePatternShape(noShape, 0, 1000, stopMap);
    expect(coords).toEqual([
      [-15.79, -47.89],
      [-15.79, -47.88],
    ]);
  });

  it('computes compass bearings correctly (North=0, East=90, South=180, West=270)', () => {
    expect(computeSegmentBearingDeg(-15.79, -47.88, -15.78, -47.88)).toBeCloseTo(0, 1);
    expect(computeSegmentBearingDeg(-15.79, -47.89, -15.79, -47.88)).toBeCloseTo(90, 1);
    expect(computeSegmentBearingDeg(-15.78, -47.88, -15.79, -47.88)).toBeCloseTo(180, 1);
    expect(computeSegmentBearingDeg(-15.79, -47.88, -15.79, -47.89)).toBeCloseTo(270, 1);
  });

  it('estimates heading from pattern tangent when GPS heading is null', () => {
    const noHeadingBus: NormalizedLiveBus = { ...SAMPLE_BUS, headingDeg: null };
    expect(estimateHeadingAlongPattern(SAMPLE_PATTERN, 300)).toBeCloseTo(90, 1);
    expect(estimateHeadingAlongPattern(SAMPLE_PATTERN, 1600)).toBeCloseTo(0, 1);
    expect(resolveBusHeadingDeg(noHeadingBus, SAMPLE_PATTERN, 1600)).toBeCloseTo(0, 1);
    expect(resolveBusHeadingDeg(SAMPLE_BUS, SAMPLE_PATTERN, 1600)).toBe(90);
  });

  it('formats live bus popup telemetry cleanly including missing speed fallback', () => {
    const full = formatBusTelemetrySummary(SAMPLE_BUS, { nextStopName: 'Rodoviária do Plano Piloto' });
    expect(full.title).toBe('Linha 116.1');
    expect(full.directionLabel).toBe('Sentido Ida');
    expect(full.speedLabel).toBe('31 km/h');
    expect(full.signalAgeLabel).toBe('há 25s');
    expect(full.nextStopLabel).toBe('Próxima parada: Rodoviária do Plano Piloto');

    const missingSpeed = formatBusTelemetrySummary({
      ...SAMPLE_BUS,
      speedKmh: null,
      reportedDirection: null,
    });
    expect(missingSpeed.speedLabel).toBe('Velocidade indisponível');
    expect(missingSpeed.directionLabel).toBe('Sentido não informado');
  });

  it('computes safe non-degenerate bounds even for a single point', () => {
    const b = computeBounds([[-15.79, -47.88]]);
    expect(b).not.toBeNull();
    expect(b![1][0] - b![0][0]).toBeGreaterThanOrEqual(0.0029);
    expect(b![1][1] - b![0][1]).toBeGreaterThanOrEqual(0.0029);
    expect(computeBounds([])).toBeNull();
  });

  it('returns keyless minimalist tile style by default and OpenStreetMap as detailed style', () => {
    const minimal = getMapTileConfig('minimal');
    expect(minimal.url).toBe(MINIMAL_TILE_URL);
    expect(minimal.url).toContain('World_Topo_Map');
    expect(minimal.attribution).toContain('Esri');

    const detailed = getMapTileConfig('detailed');
    expect(detailed.url).toBe(OSM_TILE_URL);
    expect(detailed.attribution).toContain('OpenStreetMap');
  });

  it('scales stop circle radii smoothly by zoom so zoomed-out dots never cover the polyline', () => {
    const z11 = computeStopDotStyle(11, 'intermediate');
    const z12 = computeStopDotStyle(12, 'intermediate');
    const z13 = computeStopDotStyle(13, 'intermediate');
    const z14 = computeStopDotStyle(14, 'intermediate');
    const z15 = computeStopDotStyle(15, 'intermediate');
    const z16 = computeStopDotStyle(16, 'intermediate');

    expect(z11.radius).toBeLessThan(z12.radius);
    expect(z12.radius).toBeLessThan(z13.radius);
    expect(z13.radius).toBeLessThan(z14.radius);
    expect(z14.radius).toBeLessThan(z15.radius);
    expect(z15.radius).toBeLessThan(z16.radius);
    // Compact on zoom-out (never larger than half the polyline stroke)
    expect(z12.radius).toBeLessThanOrEqual(2);
    expect(z13.radius).toBeLessThanOrEqual(2.2);

    // Favorite stops remain subtly larger than regular stops and carry an outer halo
    const fav14 = computeStopDotStyle(14, 'favorite');
    expect(fav14.radius).toBeGreaterThan(z14.radius);
    expect(fav14.haloRadius).toBeGreaterThan(fav14.radius);
  });
});
