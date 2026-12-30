import { describe, expect, it, vi } from 'vitest';
import {
  createDefaultUserData,
  createMemoryStorage,
  CURRENT_USER_SCHEMA_VERSION,
  DEFAULT_USER_PREFERENCES,
  exportUserBackup,
  mergeUserData,
  migrateUserData,
  parseUserBackupJson,
  USER_STORAGE_KEY,
  UserStore,
} from '../src/core/user-store';

function fixedClock(initialIso = '2026-12-29T18:00:00.000Z') {
  let ms = Date.parse(initialIso);
  return () => {
    const iso = new Date(ms).toISOString();
    ms += 1000;
    return iso;
  };
}

describe('UserStore persistence & CRUD', () => {
  it('initializes with safe defaults when storage is empty', () => {
    const storage = createMemoryStorage();
    const store = new UserStore({ storage, now: fixedClock() });

    expect(store.lastLoad.source).toBe('default');
    expect(store.lastLoad.warnings).toEqual([]);
    const state = store.getState();
    expect(state.schemaVersion).toBe(CURRENT_USER_SCHEMA_VERSION);
    expect(state.savedPlaces).toEqual([]);
    expect(state.frequentTrips).toEqual([]);
    expect(state.favoriteLines).toEqual([]);
    expect(state.favoriteStopIds).toEqual([]);
    expect(state.preferences).toEqual(DEFAULT_USER_PREFERENCES);
  });

  it('persists Home, Work, favorite places, frequent trips, lines, stops, and preferences', () => {
    const storage = createMemoryStorage();
    const store = new UserStore({ storage, now: fixedClock() });

    const home = store.savePlace({
      label: 'Casa (SQN 411)',
      kind: 'home',
      lat: -15.74896,
      lon: -47.88165,
      address: 'SQN 411 Norte',
    });
    const work = store.savePlace({
      label: 'Min. Comunicações',
      kind: 'work',
      lat: -15.7975,
      lon: -47.873,
    });
    const club = store.savePlace({
      label: 'APCEF',
      kind: 'favorite',
      lat: -15.75504,
      lon: -47.86923,
    });

    // Updating Home replaces the previous Home singleton instead of duplicating it
    const updatedHome = store.savePlace({
      label: 'Casa (SQN 409)',
      kind: 'home',
      lat: -15.752,
      lon: -47.881,
    });
    expect(updatedHome.id).toBe(home.id);

    const trip = store.saveFrequentTrip({
      origin: { label: 'SQN 411 Norte', lat: -15.74896, lon: -47.88165 },
      destination: { label: 'Min. Comunicações', lat: -15.7975, lon: -47.873 },
    });

    expect(store.toggleFavoriteLine('116,1')).toBe(true);
    expect(store.toggleFavoriteLine('0.032')).toBe(true);
    expect(store.toggleFavoriteLine('116.1')).toBe(false);
    expect(store.toggleFavoriteStop(7369)).toBe(true);
    expect(store.toggleFavoriteStop(8022)).toBe(true);
    expect(store.toggleFavoriteStop(7369)).toBe(false);

    store.updatePreferences({
      minTransferGainMin: 8,
      maxWalkMeters: 900,
      theme: 'dark',
      mapStyle: 'detailed',
    });

    // Re-open store from same storage to confirm full persistence
    const reloaded = new UserStore({ storage, now: fixedClock('2026-12-29T19:00:00.000Z') });
    expect(reloaded.lastLoad.source).toBe('storage');
    const state = reloaded.getState();

    expect(state.savedPlaces).toHaveLength(3);
    expect(state.savedPlaces.find((p) => p.kind === 'home')?.label).toBe('Casa (SQN 409)');
    expect(state.savedPlaces.find((p) => p.kind === 'work')?.id).toBe(work.id);
    expect(state.savedPlaces.find((p) => p.kind === 'favorite')?.id).toBe(club.id);
    expect(state.frequentTrips).toHaveLength(1);
    expect(state.frequentTrips[0]?.id).toBe(trip.id);
    expect(state.favoriteLines).toEqual(['0.032']);
    expect(state.favoriteStopIds).toEqual([8022]);
    expect(state.preferences).toEqual({
      minTransferGainMin: 8,
      maxWalkMeters: 900,
      theme: 'dark',
      mapStyle: 'detailed',
    });

    // Removals work cleanly
    expect(reloaded.removePlace(club.id)).toBe(true);
    expect(reloaded.removePlace('non-existent')).toBe(false);
    expect(reloaded.removeFrequentTrip(trip.id)).toBe(true);
    expect(reloaded.getState().savedPlaces).toHaveLength(2);
    expect(reloaded.getState().frequentTrips).toHaveLength(0);
  });

  it('clamps out-of-range preferences and rejects invalid place coordinates', () => {
    const store = new UserStore({ storage: createMemoryStorage(), now: fixedClock() });
    const prefs = store.updatePreferences({ minTransferGainMin: 99, maxWalkMeters: 10 });
    expect(prefs.minTransferGainMin).toBe(30);
    expect(prefs.maxWalkMeters).toBe(100);

    expect(() =>
      store.savePlace({ label: '   ', kind: 'favorite', lat: -15.79, lon: -47.88 }),
    ).toThrow();
    expect(() =>
      store.savePlace({ label: 'Inválido', kind: 'favorite', lat: 120, lon: -47.88 }),
    ).toThrow();
  });

  it('notifies subscribers on state changes and supports unsubscribing', () => {
    const store = new UserStore({ storage: createMemoryStorage(), now: fixedClock() });
    const listener = vi.fn();
    const unsub = store.subscribe(listener);

    store.toggleFavoriteLine('104.1');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0]?.[0].favoriteLines).toEqual(['104.1']);

    unsub();
    store.toggleFavoriteLine('0.011');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('recovers gracefully from corrupted JSON in storage without crashing', () => {
    const storage = createMemoryStorage();
    storage.setItem(USER_STORAGE_KEY, '{corrupted-json');

    const store = new UserStore({ storage, now: fixedClock() });
    expect(store.lastLoad.source).toBe('recovered');
    expect(store.lastLoad.warnings.length).toBeGreaterThan(0);
    expect(store.getState().favoriteLines).toEqual([]);
  });
});

describe('Schema migration & safety guards', () => {
  it('migrates legacy unversioned (v0) storage payloads into v1 and persists immediately', () => {
    const storage = createMemoryStorage();
    storage.setItem(
      USER_STORAGE_KEY,
      JSON.stringify({
        places: [
          { label: 'Minha Casa', kind: 'casa', lat: -15.749, lon: -47.882 },
          { label: 'Outra Casa', kind: 'home', lat: -15.75, lon: -47.88 },
          { label: 'Sem Coords', kind: 'favorite', lat: 'oops', lon: -47.88 },
        ],
        favorites: {
          lines: ['116,1', '0.031', '116.1', ''],
          stops: ['7369', 8022, -5, 'abc'],
        },
        minGainMin: 12,
        theme: 'light',
      }),
    );

    const store = new UserStore({ storage, now: fixedClock('2026-12-29T18:30:00.000Z') });
    expect(store.lastLoad.source).toBe('storage');
    expect(store.lastLoad.migratedFromVersion).toBe(0);
    expect(store.lastLoad.warnings.length).toBeGreaterThan(0);

    const state = store.getState();
    expect(state.schemaVersion).toBe(1);
    expect(state.savedPlaces).toHaveLength(2);
    expect(state.savedPlaces[0]?.kind).toBe('home');
    expect(state.savedPlaces[1]?.kind).toBe('favorite'); // duplicate home downgraded safely
    expect(state.favoriteLines).toEqual(['116.1', '0.031']);
    expect(state.favoriteStopIds).toEqual([7369, 8022]);
    expect(state.preferences).toEqual({
      minTransferGainMin: 12,
      maxWalkMeters: 600,
      theme: 'light',
      mapStyle: 'minimal',
    });

    // Migrated payload must be written back as schemaVersion 1
    const rawSaved = JSON.parse(storage.getItem(USER_STORAGE_KEY)!) as { schemaVersion: number };
    expect(rawSaved.schemaVersion).toBe(1);
  });

  it('rejects backups from future incompatible schemaVersion (> 1) without losing local data', () => {
    const storage = createMemoryStorage();
    const store = new UserStore({ storage, now: fixedClock() });
    store.toggleFavoriteLine('116.1');

    const futureBackup = JSON.stringify({
      app: 'busu',
      schemaVersion: 99,
      exportedAtIso: '2030-01-01T00:00:00.000Z',
      data: { schemaVersion: 99, favoriteLines: ['999.9'] },
    });

    const result = store.importBackupJson(futureBackup, 'replace');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('v99');
    }
    expect(store.getState().favoriteLines).toEqual(['116.1']);
  });
});

describe('JSON backup export & import', () => {
  it('round-trips full backup JSON via envelope export and replace import', () => {
    const srcStore = new UserStore({ storage: createMemoryStorage(), now: fixedClock() });
    srcStore.savePlace({ label: 'Casa', kind: 'home', lat: -15.74896, lon: -47.88165 });
    srcStore.saveFrequentTrip({
      label: 'SQN 411 → Santa Lúcia',
      origin: { label: 'SQN 411 Norte', lat: -15.74896, lon: -47.88165 },
      destination: { label: 'Santa Lúcia Sul', lat: -15.8266, lon: -47.9288 },
    });
    srcStore.toggleFavoriteLine('0.032');
    srcStore.toggleFavoriteStop(7124);
    srcStore.updatePreferences({
      minTransferGainMin: 7,
      maxWalkMeters: 750,
      theme: 'dark',
      mapStyle: 'detailed',
    });

    const json = srcStore.exportBackupJson();
    const envelope = JSON.parse(json) as { app: string; schemaVersion: number };
    expect(envelope.app).toBe('busu');
    expect(envelope.schemaVersion).toBe(1);

    const dstStore = new UserStore({ storage: createMemoryStorage(), now: fixedClock() });
    dstStore.toggleFavoriteLine('999.0');

    const res = dstStore.importBackupJson(json, 'replace');
    expect(res.ok).toBe(true);
    expect(dstStore.getState().favoriteLines).toEqual(['0.032']);
    expect(dstStore.getState().favoriteStopIds).toEqual([7124]);
    expect(dstStore.getState().savedPlaces[0]?.label).toBe('Casa');
    expect(dstStore.getState().frequentTrips[0]?.label).toBe('SQN 411 → Santa Lúcia');
    expect(dstStore.getState().preferences.minTransferGainMin).toBe(7);
    expect(dstStore.getState().preferences.mapStyle).toBe('detailed');

    // Backward compatibility: v1 backup without mapStyle defaults cleanly to 'minimal' (Voyager)
    const legacyV1NoMapStyle = JSON.stringify({
      app: 'busu',
      schemaVersion: 1,
      exportedAtIso: '2026-12-29T18:00:00.000Z',
      data: {
        schemaVersion: 1,
        updatedAtIso: '2026-12-29T18:00:00.000Z',
        savedPlaces: [],
        frequentTrips: [],
        favoriteLines: ['0.011'],
        favoriteStopIds: [8022],
        preferences: { minTransferGainMin: 5, maxWalkMeters: 600, theme: 'light' },
      },
    });
    const legacyRes = dstStore.importBackupJson(legacyV1NoMapStyle, 'replace');
    expect(legacyRes.ok).toBe(true);
    expect(dstStore.getState().preferences.mapStyle).toBe('minimal');
  });

  it('merges backups without duplicating favorite lines, stops, or trips', () => {
    const current = createDefaultUserData('2026-12-29T18:00:00.000Z');
    current.savedPlaces = [
      {
        id: 'p_home_old',
        label: 'Casa Antiga',
        kind: 'home',
        lat: -15.75,
        lon: -47.88,
        createdAtIso: '2026-12-29T18:00:00.000Z',
      },
      {
        id: 'p_apcef',
        label: 'APCEF',
        kind: 'favorite',
        lat: -15.75504,
        lon: -47.86923,
        createdAtIso: '2026-12-29T18:00:00.000Z',
      },
    ];
    current.favoriteLines = ['116.1', '0.011'];
    current.favoriteStopIds = [7369];

    const incoming = createDefaultUserData('2026-12-29T18:10:00.000Z');
    incoming.savedPlaces = [
      {
        id: 'p_home_new',
        label: 'Casa Nova',
        kind: 'home',
        lat: -15.74896,
        lon: -47.88165,
        createdAtIso: '2026-12-29T18:10:00.000Z',
      },
    ];
    incoming.favoriteLines = ['0.011', '104.1'];
    incoming.favoriteStopIds = [7369, 7643];
    incoming.preferences.minTransferGainMin = 10;

    const merged = mergeUserData(current, incoming, '2026-12-29T18:15:00.000Z');
    expect(merged.savedPlaces).toHaveLength(2);
    expect(merged.savedPlaces.find((p) => p.kind === 'home')?.label).toBe('Casa Nova');
    expect(merged.savedPlaces.find((p) => p.id === 'p_apcef')?.label).toBe('APCEF');
    expect(merged.favoriteLines).toEqual(['116.1', '0.011', '104.1']);
    expect(merged.favoriteStopIds).toEqual([7369, 7643]);
    expect(merged.preferences.minTransferGainMin).toBe(10);
  });

  it('rejects malformed JSON, non-Busu backups, and invalid data envelopes', () => {
    expect(parseUserBackupJson('not json').ok).toBe(false);
    expect(parseUserBackupJson('[]').ok).toBe(false);
    expect(parseUserBackupJson(JSON.stringify({ app: 'other-app', data: {} })).ok).toBe(false);
    expect(parseUserBackupJson(JSON.stringify({ app: 'busu', schemaVersion: 1 })).ok).toBe(false);
    expect(migrateUserData(null).ok).toBe(false);

    const envelope = exportUserBackup(createDefaultUserData('2026-12-29T18:00:00.000Z'));
    expect(parseUserBackupJson(JSON.stringify(envelope)).ok).toBe(true);
  });
});
