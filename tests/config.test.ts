import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  APP_IDENTITY,
  PLANO_PILOTO_BOUNDS,
  REFERENCE_LINES,
  REFERENCE_TRIPS,
  SEMOB_API,
} from '../src/config/semob';
import fixture from './fixtures/semob-reference-sample.json';

describe('Busu Etapa 1 architecture & configuration', () => {
  it('defines fixed Android applicationId and versioned schemas', () => {
    expect(APP_IDENTITY.appId).toBe('io.github.davissribeiro.busu');
    expect(APP_IDENTITY.transitSchemaVersion).toBe(1);
    expect(APP_IDENTITY.userSchemaVersion).toBe(1);
  });

  it('uses HTTPS official SEMOB REST base URL', () => {
    expect(SEMOB_API.restBaseUrl).toBe('https://dados.semob.df.gov.br');
    expect(SEMOB_API.endpoints.posicao).toBe('/posicao');
    expect(SEMOB_API.endpoints.paradaGeojson).toBe('/parada/geojson');
  });

  it('includes all 6 validated reference lines in real captured payloads', () => {
    const numerosSet = new Set(fixture.numeros.map((n) => n.numero));
    const horariosSet = new Set(fixture.horarios.map((h) => h.numero));

    for (const line of REFERENCE_LINES) {
      expect(numerosSet.has(line)).toBe(true);
      expect(horariosSet.has(line)).toBe(true);
    }
  });

  it('covers all 4 typical trips with real Plano Piloto stop codes', () => {
    expect(REFERENCE_TRIPS).toHaveLength(4);
    const fixtureStopIds = new Set(
      fixture.paradasGeojson.features.map((f) => f.properties.codParada),
    );
    for (const trip of REFERENCE_TRIPS) {
      expect(trip.originStopCodes.some((code) => fixtureStopIds.has(code))).toBe(true);
      expect(trip.destinationStopCodes.some((code) => fixtureStopIds.has(code))).toBe(true);
    }
  });

  it('has valid Plano Piloto geographic bounds', () => {
    expect(PLANO_PILOTO_BOUNDS.minLat).toBeLessThan(PLANO_PILOTO_BOUNDS.maxLat);
    expect(PLANO_PILOTO_BOUNDS.minLon).toBeLessThan(PLANO_PILOTO_BOUNDS.maxLon);
  });

  it('protects Android signing artifacts and binaries in .gitignore', () => {
    const gitignore = readFileSync(resolve(process.cwd(), '.gitignore'), 'utf-8');
    for (const rule of ['*.apk', '*.aab', '*.jks', '*.keystore']) {
      expect(gitignore).toContain(rule);
    }
  });
});
