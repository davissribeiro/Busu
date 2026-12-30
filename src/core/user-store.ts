import { APP_IDENTITY } from '../config/semob.ts';
import type {
  FrequentTrip,
  MapStylePreference,
  SavedPlace,
  ThemePreference,
  UserBackupEnvelope,
  UserPreferences,
  UserStoreData,
} from '../types/user.ts';

export const USER_STORAGE_KEY = 'busu:user-data';
export const CURRENT_USER_SCHEMA_VERSION = APP_IDENTITY.userSchemaVersion;

export const DEFAULT_USER_PREFERENCES: Readonly<UserPreferences> = {
  minTransferGainMin: 5,
  maxWalkMeters: 600,
  theme: 'system',
  mapStyle: 'minimal',
};

export const USER_PREFERENCE_LIMITS = {
  minTransferGainMin: { min: 1, max: 30 },
  maxWalkMeters: { min: 100, max: 2000 },
} as const;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type BackupImportMode = 'replace' | 'merge';

export interface MigrationResult {
  ok: true;
  data: UserStoreData;
  migratedFromVersion: number | null;
  warnings: string[];
}

export interface MigrationError {
  ok: false;
  error: string;
}

export type ParseUserDataResult = MigrationResult | MigrationError;

export interface LoadUserDataResult {
  data: UserStoreData;
  source: 'storage' | 'default' | 'recovered';
  migratedFromVersion: number | null;
  warnings: string[];
}

export function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function getDefaultStorage(): StorageLike {
  if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
    return globalThis.localStorage;
  }
  return createMemoryStorage();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidCoord(lat: unknown, lon: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function normalizeTheme(value: unknown): ThemePreference {
  if (value === 'light' || value === 'dark' || value === 'system') return value;
  return DEFAULT_USER_PREFERENCES.theme;
}

function normalizeMapStyle(value: unknown): MapStylePreference {
  if (value === 'minimal' || value === 'voyager') return 'minimal';
  if (value === 'detailed' || value === 'osm') return 'detailed';
  return DEFAULT_USER_PREFERENCES.mapStyle;
}

function safeIsoString(value: unknown, fallbackIso: string): string {
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  return fallbackIso;
}

function makeId(prefix: string, nowIso: string): string {
  const rand =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  const stamp = Date.parse(nowIso).toString(36);
  return `${prefix}_${stamp}_${rand}`;
}

export function createDefaultUserData(nowIso = new Date().toISOString()): UserStoreData {
  return {
    schemaVersion: CURRENT_USER_SCHEMA_VERSION,
    updatedAtIso: safeIsoString(nowIso, new Date().toISOString()),
    savedPlaces: [],
    frequentTrips: [],
    favoriteLines: [],
    favoriteStopIds: [],
    preferences: { ...DEFAULT_USER_PREFERENCES },
  };
}

function sanitizePlaceKind(value: unknown): SavedPlace['kind'] {
  if (value === 'home' || value === 'work' || value === 'favorite') return value;
  if (value === 'casa') return 'home';
  if (value === 'trabalho') return 'work';
  return 'favorite';
}

function sanitizeSavedPlaces(raw: unknown, nowIso: string, warnings: string[]): SavedPlace[] {
  if (!Array.isArray(raw)) return [];
  const result: SavedPlace[] = [];
  const seenIds = new Set<string>();
  let hasHome = false;
  let hasWork = false;

  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!isRecord(item)) {
      warnings.push(`savedPlaces[${i}] ignorado (formato inválido).`);
      continue;
    }
    const label = typeof item.label === 'string' ? item.label.trim() : '';
    const lat = typeof item.lat === 'number' ? item.lat : Number(item.lat);
    const lon = typeof item.lon === 'number' ? item.lon : Number(item.lon);
    if (!label || !isValidCoord(lat, lon)) {
      warnings.push(`savedPlaces[${i}] ignorado (nome ou coordenadas inválidas).`);
      continue;
    }

    let kind = sanitizePlaceKind(item.kind);
    if (kind === 'home') {
      if (hasHome) {
        kind = 'favorite';
        warnings.push(`Lugar duplicado "Casa" (${label}) convertido para favorito.`);
      } else {
        hasHome = true;
      }
    } else if (kind === 'work') {
      if (hasWork) {
        kind = 'favorite';
        warnings.push(`Lugar duplicado "Trabalho" (${label}) convertido para favorito.`);
      } else {
        hasWork = true;
      }
    }

    const rawId = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
    const id = rawId && !seenIds.has(rawId) ? rawId : makeId('place', nowIso);
    seenIds.add(id);

    const place: SavedPlace = {
      id,
      label,
      kind,
      lat: Math.round(lat * 1_000_000) / 1_000_000,
      lon: Math.round(lon * 1_000_000) / 1_000_000,
      createdAtIso: safeIsoString(item.createdAtIso, nowIso),
    };
    if (typeof item.address === 'string' && item.address.trim()) {
      place.address = item.address.trim();
    }
    result.push(place);
  }
  return result;
}

function sanitizeTripEndpoint(
  raw: unknown,
): { label: string; lat: number; lon: number } | null {
  if (!isRecord(raw)) return null;
  const label = typeof raw.label === 'string' ? raw.label.trim() : '';
  const lat = typeof raw.lat === 'number' ? raw.lat : Number(raw.lat);
  const lon = typeof raw.lon === 'number' ? raw.lon : Number(raw.lon);
  if (!label || !isValidCoord(lat, lon)) return null;
  return {
    label,
    lat: Math.round(lat * 1_000_000) / 1_000_000,
    lon: Math.round(lon * 1_000_000) / 1_000_000,
  };
}

function sanitizeFrequentTrips(raw: unknown, nowIso: string, warnings: string[]): FrequentTrip[] {
  if (!Array.isArray(raw)) return [];
  const result: FrequentTrip[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!isRecord(item)) {
      warnings.push(`frequentTrips[${i}] ignorado (formato inválido).`);
      continue;
    }
    const origin = sanitizeTripEndpoint(item.origin);
    const destination = sanitizeTripEndpoint(item.destination);
    if (!origin || !destination) {
      warnings.push(`frequentTrips[${i}] ignorado (origem ou destino inválido).`);
      continue;
    }
    const rawLabel = typeof item.label === 'string' ? item.label.trim() : '';
    const label = rawLabel || `${origin.label} → ${destination.label}`;
    const rawId = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
    const id = rawId && !seenIds.has(rawId) ? rawId : makeId('trip', nowIso);
    seenIds.add(id);

    result.push({
      id,
      label,
      origin,
      destination,
      createdAtIso: safeIsoString(item.createdAtIso, nowIso),
    });
  }
  return result;
}

function sanitizeFavoriteLines(raw: unknown, warnings: string[]): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    const line =
      typeof item === 'string'
        ? item.trim().replace(',', '.')
        : typeof item === 'number' && Number.isFinite(item)
          ? String(item)
          : '';
    if (!line) {
      warnings.push(`favoriteLines[${i}] ignorado (valor vazio ou inválido).`);
      continue;
    }
    if (!seen.has(line)) {
      seen.add(line);
      result.push(line);
    }
  }
  return result;
}

function sanitizeFavoriteStopIds(raw: unknown, warnings: string[]): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const result: number[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    const num = typeof item === 'number' ? item : typeof item === 'string' ? Number(item.trim()) : NaN;
    if (!Number.isInteger(num) || num <= 0) {
      warnings.push(`favoriteStopIds[${i}] ignorado (código de parada inválido).`);
      continue;
    }
    if (!seen.has(num)) {
      seen.add(num);
      result.push(num);
    }
  }
  return result;
}

function sanitizePreferences(raw: unknown): UserPreferences {
  if (!isRecord(raw)) {
    return { ...DEFAULT_USER_PREFERENCES };
  }
  return {
    minTransferGainMin: clampInt(
      raw.minTransferGainMin ?? raw.minGainMin,
      USER_PREFERENCE_LIMITS.minTransferGainMin.min,
      USER_PREFERENCE_LIMITS.minTransferGainMin.max,
      DEFAULT_USER_PREFERENCES.minTransferGainMin,
    ),
    maxWalkMeters: clampInt(
      raw.maxWalkMeters,
      USER_PREFERENCE_LIMITS.maxWalkMeters.min,
      USER_PREFERENCE_LIMITS.maxWalkMeters.max,
      DEFAULT_USER_PREFERENCES.maxWalkMeters,
    ),
    theme: normalizeTheme(raw.theme),
    mapStyle: normalizeMapStyle(raw.mapStyle),
  };
}

/**
 * Migrates a legacy unversioned / v0 payload into the v1 shape.
 * Supports early field aliases (`places`, `trips`, `favorites.lines`, `favorites.stops`, `minGainMin`).
 */
function migrateV0ToV1(raw: Record<string, unknown>, nowIso: string): Record<string, unknown> {
  const favoritesObj = isRecord(raw.favorites) ? raw.favorites : null;
  const prefsObj = isRecord(raw.preferences) ? raw.preferences : {};

  return {
    schemaVersion: 1,
    updatedAtIso: raw.updatedAtIso ?? raw.updatedAt ?? nowIso,
    savedPlaces: raw.savedPlaces ?? raw.places ?? [],
    frequentTrips: raw.frequentTrips ?? raw.trips ?? [],
    favoriteLines: raw.favoriteLines ?? favoritesObj?.lines ?? [],
    favoriteStopIds: raw.favoriteStopIds ?? favoritesObj?.stops ?? [],
    preferences: {
      minTransferGainMin:
        prefsObj.minTransferGainMin ?? prefsObj.minGainMin ?? raw.minTransferGainMin ?? raw.minGainMin,
      maxWalkMeters: prefsObj.maxWalkMeters ?? raw.maxWalkMeters,
      theme: prefsObj.theme ?? raw.theme,
      mapStyle: prefsObj.mapStyle ?? raw.mapStyle,
    },
  };
}

/**
 * Validates and migrates any supported user-data object (`v0` legacy or `v1`) into strict `UserStoreData`.
 * Rejects payloads with `schemaVersion > CURRENT_USER_SCHEMA_VERSION` to prevent silent data loss.
 */
export function migrateUserData(raw: unknown, nowIso = new Date().toISOString()): ParseUserDataResult {
  if (!isRecord(raw)) {
    return { ok: false, error: 'Formato inválido: esperado um objeto JSON de dados do usuário.' };
  }

  const rawVersion = raw.schemaVersion;
  let sourceVersion: number;
  if (rawVersion === undefined || rawVersion === null) {
    sourceVersion = 0;
  } else if (typeof rawVersion === 'number' && Number.isInteger(rawVersion) && rawVersion >= 0) {
    sourceVersion = rawVersion;
  } else {
    return { ok: false, error: 'Campo schemaVersion inválido.' };
  }

  if (sourceVersion > CURRENT_USER_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Versão de backup mais recente (v${sourceVersion}) não suportada por este app (v${CURRENT_USER_SCHEMA_VERSION}). Atualize o Busu antes de importar.`,
    };
  }

  let current = raw;
  if (sourceVersion === 0) {
    current = migrateV0ToV1(raw, nowIso);
  }

  const warnings: string[] = [];
  const data: UserStoreData = {
    schemaVersion: CURRENT_USER_SCHEMA_VERSION,
    updatedAtIso: safeIsoString(current.updatedAtIso, nowIso),
    savedPlaces: sanitizeSavedPlaces(current.savedPlaces, nowIso, warnings),
    frequentTrips: sanitizeFrequentTrips(current.frequentTrips, nowIso, warnings),
    favoriteLines: sanitizeFavoriteLines(current.favoriteLines, warnings),
    favoriteStopIds: sanitizeFavoriteStopIds(current.favoriteStopIds, warnings),
    preferences: sanitizePreferences(current.preferences),
  };

  return {
    ok: true,
    data,
    migratedFromVersion: sourceVersion < CURRENT_USER_SCHEMA_VERSION ? sourceVersion : null,
    warnings,
  };
}

export function exportUserBackup(
  data: UserStoreData,
  exportedAtIso = new Date().toISOString(),
): UserBackupEnvelope {
  const safeData = migrateUserData(data, exportedAtIso);
  return {
    app: 'busu',
    schemaVersion: CURRENT_USER_SCHEMA_VERSION,
    exportedAtIso: safeIsoString(exportedAtIso, new Date().toISOString()),
    data: safeData.ok ? safeData.data : createDefaultUserData(exportedAtIso),
  };
}

export function serializeUserBackup(
  data: UserStoreData,
  exportedAtIso = new Date().toISOString(),
): string {
  return `${JSON.stringify(exportUserBackup(data, exportedAtIso), null, 2)}\n`;
}

/**
 * Parses and validates a JSON backup string.
 * Accepts either a `UserBackupEnvelope` (`{ app: 'busu', schemaVersion, exportedAtIso, data }`)
 * or a direct `UserStoreData` / legacy v0 snapshot object.
 */
export function parseUserBackupJson(
  rawJson: string,
  nowIso = new Date().toISOString(),
): ParseUserDataResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'O arquivo informado não é um JSON válido.' };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: 'Backup inválido: esperado um objeto JSON.' };
  }

  // Detect envelope format
  if ('app' in parsed) {
    if (parsed.app !== 'busu') {
      return {
        ok: false,
        error: `Backup incompatível: origem "${String(parsed.app)}" não pertence ao Busu.`,
      };
    }
    const envelopeVersion = parsed.schemaVersion;
    if (
      typeof envelopeVersion === 'number' &&
      Number.isInteger(envelopeVersion) &&
      envelopeVersion > CURRENT_USER_SCHEMA_VERSION
    ) {
      return {
        ok: false,
        error: `Versão de backup mais recente (v${envelopeVersion}) não suportada por este app (v${CURRENT_USER_SCHEMA_VERSION}). Atualize o Busu antes de importar.`,
      };
    }
    if (!isRecord(parsed.data)) {
      return { ok: false, error: 'Backup inválido: campo "data" ausente ou corrompido.' };
    }
    const inner =
      parsed.data.schemaVersion === undefined && envelopeVersion !== undefined
        ? { ...parsed.data, schemaVersion: envelopeVersion }
        : parsed.data;
    return migrateUserData(inner, nowIso);
  }

  return migrateUserData(parsed, nowIso);
}

/**
 * Merges an incoming backup cleanly into existing user data without creating duplicates.
 * Singleton `home` / `work` places from the incoming backup replace existing ones of the same kind.
 */
export function mergeUserData(
  current: UserStoreData,
  incoming: UserStoreData,
  nowIso = new Date().toISOString(),
): UserStoreData {
  const mergedPlaces: SavedPlace[] = [...current.savedPlaces];
  for (const place of incoming.savedPlaces) {
    if (place.kind === 'home' || place.kind === 'work') {
      const existingKindIdx = mergedPlaces.findIndex((p) => p.kind === place.kind);
      if (existingKindIdx >= 0) {
        mergedPlaces[existingKindIdx] = { ...place };
        continue;
      }
    }
    const existingIdIdx = mergedPlaces.findIndex((p) => p.id === place.id);
    if (existingIdIdx >= 0) {
      mergedPlaces[existingIdIdx] = { ...place };
    } else {
      mergedPlaces.push({ ...place });
    }
  }

  const mergedTrips: FrequentTrip[] = [...current.frequentTrips];
  for (const trip of incoming.frequentTrips) {
    const existingIdx = mergedTrips.findIndex(
      (t) =>
        t.id === trip.id ||
        (t.origin.label === trip.origin.label && t.destination.label === trip.destination.label),
    );
    if (existingIdx >= 0) {
      mergedTrips[existingIdx] = { ...trip };
    } else {
      mergedTrips.push({ ...trip });
    }
  }

  const mergedLines = [...new Set([...current.favoriteLines, ...incoming.favoriteLines])];
  const mergedStops = [...new Set([...current.favoriteStopIds, ...incoming.favoriteStopIds])];

  return {
    schemaVersion: CURRENT_USER_SCHEMA_VERSION,
    updatedAtIso: safeIsoString(nowIso, new Date().toISOString()),
    savedPlaces: mergedPlaces,
    frequentTrips: mergedTrips,
    favoriteLines: mergedLines,
    favoriteStopIds: mergedStops,
    preferences: { ...current.preferences, ...incoming.preferences },
  };
}

export interface SavePlaceInput {
  id?: string;
  label: string;
  kind: SavedPlace['kind'];
  lat: number;
  lon: number;
  address?: string;
}

export interface SaveFrequentTripInput {
  id?: string;
  label?: string;
  origin: { label: string; lat: number; lon: number };
  destination: { label: string; lat: number; lon: number };
}

export type UserStoreListener = (data: UserStoreData) => void;

export interface UserStoreOptions {
  storage?: StorageLike;
  storageKey?: string;
  now?: () => string;
}

export class UserStore {
  private readonly storage: StorageLike;
  private readonly storageKey: string;
  private readonly now: () => string;
  private readonly listeners = new Set<UserStoreListener>();
  private state: UserStoreData;
  public readonly lastLoad: LoadUserDataResult;

  constructor(options: UserStoreOptions = {}) {
    this.storage = options.storage ?? getDefaultStorage();
    this.storageKey = options.storageKey ?? USER_STORAGE_KEY;
    this.now = options.now ?? (() => new Date().toISOString());

    const loaded = this.loadFromStorage();
    this.lastLoad = loaded;
    this.state = loaded.data;

    // Persist migrated snapshot immediately when upgrading from an older schema version
    if (loaded.source === 'storage' && loaded.migratedFromVersion !== null) {
      this.persist(this.state);
    }
  }

  private loadFromStorage(): LoadUserDataResult {
    const rawText = this.storage.getItem(this.storageKey);
    const nowIso = this.now();

    if (!rawText) {
      return {
        data: createDefaultUserData(nowIso),
        source: 'default',
        migratedFromVersion: null,
        warnings: [],
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return {
        data: createDefaultUserData(nowIso),
        source: 'recovered',
        migratedFromVersion: null,
        warnings: ['Dados locais corrompidos; usando configuração inicial segura.'],
      };
    }

    const migrated = migrateUserData(parsed, nowIso);
    if (!migrated.ok) {
      return {
        data: createDefaultUserData(nowIso),
        source: 'recovered',
        migratedFromVersion: null,
        warnings: [migrated.error],
      };
    }

    return {
      data: migrated.data,
      source: 'storage',
      migratedFromVersion: migrated.migratedFromVersion,
      warnings: migrated.warnings,
    };
  }

  private persist(next: UserStoreData): void {
    this.storage.setItem(this.storageKey, JSON.stringify(next));
  }

  private commit(next: UserStoreData): UserStoreData {
    const stamped: UserStoreData = {
      ...next,
      schemaVersion: CURRENT_USER_SCHEMA_VERSION,
      updatedAtIso: safeIsoString(this.now(), new Date().toISOString()),
    };
    this.state = stamped;
    this.persist(stamped);
    for (const listener of this.listeners) {
      listener(this.getState());
    }
    return this.getState();
  }

  public getState(): UserStoreData {
    return {
      ...this.state,
      savedPlaces: this.state.savedPlaces.map((p) => ({ ...p })),
      frequentTrips: this.state.frequentTrips.map((t) => ({
        ...t,
        origin: { ...t.origin },
        destination: { ...t.destination },
      })),
      favoriteLines: [...this.state.favoriteLines],
      favoriteStopIds: [...this.state.favoriteStopIds],
      preferences: { ...this.state.preferences },
    };
  }

  public subscribe(listener: UserStoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public savePlace(input: SavePlaceInput): SavedPlace {
    const label = input.label.trim();
    if (!label) throw new Error('Nome do lugar é obrigatório.');
    if (!isValidCoord(input.lat, input.lon)) {
      throw new Error('Coordenadas do lugar inválidas.');
    }

    const nowIso = this.now();
    const existingIdx =
      input.id !== undefined
        ? this.state.savedPlaces.findIndex((p) => p.id === input.id)
        : input.kind === 'home' || input.kind === 'work'
          ? this.state.savedPlaces.findIndex((p) => p.kind === input.kind)
          : -1;

    const place: SavedPlace = {
      id:
        input.id?.trim() ||
        (existingIdx >= 0 ? this.state.savedPlaces[existingIdx]!.id : makeId('place', nowIso)),
      label,
      kind: input.kind,
      lat: Math.round(input.lat * 1_000_000) / 1_000_000,
      lon: Math.round(input.lon * 1_000_000) / 1_000_000,
      createdAtIso:
        existingIdx >= 0 ? this.state.savedPlaces[existingIdx]!.createdAtIso : safeIsoString(nowIso, nowIso),
    };
    if (input.address?.trim()) {
      place.address = input.address.trim();
    }

    const nextPlaces = [...this.state.savedPlaces];
    if (existingIdx >= 0) {
      nextPlaces[existingIdx] = place;
    } else {
      nextPlaces.push(place);
    }

    // If updating kind to home/work by id, ensure no duplicate home/work remains
    const dedupedPlaces =
      place.kind === 'home' || place.kind === 'work'
        ? nextPlaces.filter((p) => p.id === place.id || p.kind !== place.kind)
        : nextPlaces;

    this.commit({ ...this.state, savedPlaces: dedupedPlaces });
    return { ...place };
  }

  public removePlace(id: string): boolean {
    const nextPlaces = this.state.savedPlaces.filter((p) => p.id !== id);
    if (nextPlaces.length === this.state.savedPlaces.length) return false;
    this.commit({ ...this.state, savedPlaces: nextPlaces });
    return true;
  }

  public saveFrequentTrip(input: SaveFrequentTripInput): FrequentTrip {
    const origin = sanitizeTripEndpoint(input.origin);
    const destination = sanitizeTripEndpoint(input.destination);
    if (!origin || !destination) {
      throw new Error('Origem e destino do trajeto são obrigatórios e precisam de coordenadas válidas.');
    }

    const nowIso = this.now();
    const label = input.label?.trim() || `${origin.label} → ${destination.label}`;
    const existingIdx = input.id
      ? this.state.frequentTrips.findIndex((t) => t.id === input.id)
      : this.state.frequentTrips.findIndex(
          (t) => t.origin.label === origin.label && t.destination.label === destination.label,
        );

    const trip: FrequentTrip = {
      id:
        input.id?.trim() ||
        (existingIdx >= 0 ? this.state.frequentTrips[existingIdx]!.id : makeId('trip', nowIso)),
      label,
      origin,
      destination,
      createdAtIso:
        existingIdx >= 0 ? this.state.frequentTrips[existingIdx]!.createdAtIso : safeIsoString(nowIso, nowIso),
    };

    const nextTrips = [...this.state.frequentTrips];
    if (existingIdx >= 0) {
      nextTrips[existingIdx] = trip;
    } else {
      nextTrips.unshift(trip);
    }

    this.commit({ ...this.state, frequentTrips: nextTrips });
    return { ...trip, origin: { ...origin }, destination: { ...destination } };
  }

  public removeFrequentTrip(id: string): boolean {
    const nextTrips = this.state.frequentTrips.filter((t) => t.id !== id);
    if (nextTrips.length === this.state.frequentTrips.length) return false;
    this.commit({ ...this.state, frequentTrips: nextTrips });
    return true;
  }

  public toggleFavoriteLine(lineNumber: string): boolean {
    const normalized = lineNumber.trim().replace(',', '.');
    if (!normalized) return false;
    const exists = this.state.favoriteLines.includes(normalized);
    const nextLines = exists
      ? this.state.favoriteLines.filter((l) => l !== normalized)
      : [...this.state.favoriteLines, normalized];
    this.commit({ ...this.state, favoriteLines: nextLines });
    return !exists;
  }

  public toggleFavoriteStop(stopId: number): boolean {
    if (!Number.isInteger(stopId) || stopId <= 0) return false;
    const exists = this.state.favoriteStopIds.includes(stopId);
    const nextStops = exists
      ? this.state.favoriteStopIds.filter((s) => s !== stopId)
      : [...this.state.favoriteStopIds, stopId];
    this.commit({ ...this.state, favoriteStopIds: nextStops });
    return !exists;
  }

  public updatePreferences(partial: Partial<UserPreferences>): UserPreferences {
    const nextPrefs = sanitizePreferences({ ...this.state.preferences, ...partial });
    this.commit({ ...this.state, preferences: nextPrefs });
    return { ...nextPrefs };
  }

  public exportBackupJson(): string {
    return serializeUserBackup(this.state, this.now());
  }

  public importBackupJson(
    rawJson: string,
    mode: BackupImportMode = 'replace',
  ): ParseUserDataResult {
    const parsed = parseUserBackupJson(rawJson, this.now());
    if (!parsed.ok) return parsed;

    const next =
      mode === 'merge' ? mergeUserData(this.state, parsed.data, this.now()) : parsed.data;
    const committed = this.commit(next);
    return {
      ok: true,
      data: committed,
      migratedFromVersion: parsed.migratedFromVersion,
      warnings: parsed.warnings,
    };
  }

  public reset(): UserStoreData {
    return this.commit(createDefaultUserData(this.now()));
  }
}
