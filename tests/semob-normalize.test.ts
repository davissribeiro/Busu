import { describe, expect, it } from 'vitest';
import {
  cleanSemobTelemetry,
  estimateStopOffsetsMin,
  isStopInPlanoPiloto,
  normalizeDirection,
  normalizeHeadingDeg,
  normalizeOperatorSpeedKmh,
  parseLocaleNumber,
  parseSemobLocalTimestampMs,
} from '../src/core/semob-normalize';
import type { SemobPosicaoOperatorGroup } from '../src/types/semob';
import fixture from './fixtures/semob-reference-sample.json';

describe('SEMOB-DF real payload normalization', () => {
  it('parses both comma and dot decimal strings', () => {
    expect(parseLocaleNumber('150,53')).toBeCloseTo(150.53);
    expect(parseLocaleNumber('23.1063268')).toBeCloseTo(23.1063268);
    expect(parseLocaleNumber('')).toBeNull();
    expect(parseLocaleNumber(null)).toBeNull();
  });

  it('normalizes direction codes across /numeros, /horario, and /posicao', () => {
    expect(normalizeDirection('I')).toBe('IDA');
    expect(normalizeDirection('IDA')).toBe('IDA');
    expect(normalizeDirection('V')).toBe('VOLTA');
    expect(normalizeDirection('VOLTA')).toBe('VOLTA');
    expect(normalizeDirection('C')).toBe('CIRCULAR');
    expect(normalizeDirection('CIRCULAR')).toBe('CIRCULAR');
    expect(normalizeDirection(null)).toBeNull();
  });

  it('converts speed units accurately per operator', () => {
    // Piracicabana & Urbi send m/s
    expect(normalizeOperatorSpeedKmh('VIAÇÃO PIRACICABANA - BACIA 01', '15.56')).toBe(56);
    expect(normalizeOperatorSpeedKmh('URBI - MOBILID. URBANA - BACIA 03', '10')).toBe(36);
    // Pioneira & Marechal send km/h
    expect(normalizeOperatorSpeedKmh('VIAÇÃO PIONEIRA BACIA - 02', '44')).toBe(44);
    expect(normalizeOperatorSpeedKmh('AUTO VIAÇÃO MARECHAL - BACIA 04', '55')).toBe(55);
    // Expresso São José sends binary 0/1 flag -> null (unknown speed)
    expect(normalizeOperatorSpeedKmh('EXPRESSO SÃO JOSÉ BACIA - 05', '1')).toBeNull();
    expect(normalizeOperatorSpeedKmh('EXPRESSO SÃO JOSÉ BACIA - 05', '0')).toBeNull();
  });

  it('normalizes compass heading with Brazilian comma decimals', () => {
    expect(normalizeHeadingDeg('150,53')).toBe(150.5);
    expect(normalizeHeadingDeg('360')).toBe(0);
    expect(normalizeHeadingDeg('-5')).toBeNull();
  });

  it('parses SEMOB BRT datalocal timestamps accurately', () => {
    // 14:41:04 BRT (UTC-3) == 17:41:04Z
    const ms = parseSemobLocalTimestampMs('2026-12-29 14:41:04');
    expect(ms).toBe(Date.parse('2026-12-29T17:41:04Z'));
  });

  it('cleans real /posicao snapshot: discards empty lines and stale (>5min) vehicles', () => {
    const captureMs = Date.parse(fixture.capturedAtIso);
    const groups = fixture.posicoes as unknown as SemobPosicaoOperatorGroup[];
    const result = cleanSemobTelemetry(groups, { nowMs: captureMs });

    // Empty-line vehicle must be dropped
    expect(result.stats.droppedEmptyLine).toBeGreaterThanOrEqual(1);
    // Real stale vehicle 124036 on line 0.032 (from 2026-12-26) must be dropped
    expect(result.stats.droppedStaleOrInvalidTime).toBeGreaterThanOrEqual(1);
    expect(result.vehicles.find((v) => v.vehiclePrefix === '124036')).toBeUndefined();

    // Fresh Piracicabana 116.1 vehicle 123536 must be kept with m/s -> km/h conversion (11.67 m/s = 42.0 km/h)
    const bus116 = result.vehicles.find((v) => v.vehiclePrefix === '123536');
    expect(bus116).toBeDefined();
    expect(bus116?.lineNumber).toBe('116.1');
    expect(bus116?.speedKmh).toBe(42);
    expect(bus116?.ageSeconds).toBeLessThanOrEqual(300);

    // Fresh Pioneira 0.011 vehicle 231461 keeps km/h (6 km/h) and parses comma heading (150,53 -> 150.5)
    const bus011 = result.vehicles.find((v) => v.vehiclePrefix === '231461');
    expect(bus011).toBeDefined();
    expect(bus011?.speedKmh).toBe(6);
    expect(bus011?.headingDeg).toBe(150.5);

    // Line filter restricts output cleanly
    const filtered = cleanSemobTelemetry(groups, {
      nowMs: captureMs,
      lineFilter: new Set(['116.1', '104.1']),
    });
    expect(filtered.vehicles.length).toBeGreaterThan(0);
    expect(filtered.vehicles.every((v) => v.lineNumber === '116.1' || v.lineNumber === '104.1')).toBe(
      true,
    );
  });

  it('classifies all 5 key landmark stops as inside Plano Piloto', () => {
    for (const feature of fixture.paradasGeojson.features) {
      const [lon, lat] = feature.geometry.coordinates;
      expect(typeof lat).toBe('number');
      expect(typeof lon).toBe('number');
      expect(isStopInPlanoPiloto(lat!, lon!, feature.properties.regiaoAdministrativa)).toBe(true);
    }
    // Taguatinga / Ceilândia outside Plano Piloto must return false
    expect(isStopInPlanoPiloto(-15.833, -48.11, 'CEILÂNDIA')).toBe(false);
  });

  it('estimates monotonic stop offsets proportional to distance and tempo_percurso', () => {
    // Line 116.1: ~19.92 km, tempo_percurso = 65 min
    const offsets = estimateStopOffsetsMin([0, 4980, 9960, 14940, 19920], 19920, 65);
    expect(offsets).toEqual([0, 16, 33, 49, 65]);

    // Clamps anomalous 0-minute duration using realistic urban bus velocity
    const fallbackOffsets = estimateStopOffsetsMin([0, 10000, 20000], 20000, 0);
    expect(fallbackOffsets[0]).toBe(0);
    expect(fallbackOffsets[2]).toBeGreaterThan(25);
    expect(fallbackOffsets[2]).toBeLessThan(100);
  });
});
