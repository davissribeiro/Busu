import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { SEMOB_API, TELEMETRY_LIMITS } from '../config/semob.ts';
import { cleanSemobTelemetry, type CleanTelemetryResult } from './semob-normalize.ts';
import type { NormalizedLiveBus, SemobPosicaoOperatorGroup } from '../types/semob.ts';

export type GpsConnectionStatus = 'online' | 'stale' | 'offline' | 'scheduled_only';

export type GpsTransportKind = 'capacitor-native' | 'web-proxy' | 'vite-dev-proxy' | 'none';

export interface LiveGpsSnapshot {
  status: GpsConnectionStatus;
  transport: GpsTransportKind;
  /** Clear user-facing PT-BR status badge text (online / offline / signal age). */
  badgeLabel: string;
  /** Secondary explanatory text for fallback or error states. */
  detailMessage?: string;
  fetchedAtMs: number;
  /** Median/best age in seconds of active vehicles returned, or null when none. */
  signalAgeSeconds: number | null;
  /** Freshest signal age in seconds among active vehicles, or null when none. */
  freshestAgeSeconds: number | null;
  vehicles: NormalizedLiveBus[];
  stats: CleanTelemetryResult['stats'];
  fromCache: boolean;
}

export interface GpsClientOptions {
  /** Override Web proxy URL (defaults to `import.meta.env.VITE_GPS_PROXY_URL`). */
  webProxyUrl?: string;
  /** Override native detection for tests. */
  isNative?: boolean;
  /** Override Vite DEV mode detection for tests. */
  isDev?: boolean;
  /** Override online status check for tests. */
  isOnline?: () => boolean;
  /** Override current clock for deterministic tests. */
  nowMs?: () => number;
  /** Injectable fetch for Web/tests. */
  fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>;
  /** Injectable native HTTP getter for Capacitor/tests. */
  nativeGetImpl?: (url: string, timeoutMs: number) => Promise<unknown>;
  /** Cache TTL in milliseconds to avoid hammering SEMOB. Default: 12_000 (12s). */
  cacheTtlMs?: number;
  /** Request timeout in milliseconds. Default: 10_000 (10s). */
  timeoutMs?: number;
  /** Maximum telemetry age in seconds. Default: 300 (5 min). */
  maxAgeSeconds?: number;
}

export function formatSignalAgeLabel(ageSeconds: number | null): string {
  if (ageSeconds === null || !Number.isFinite(ageSeconds)) return 'sem sinal';
  if (ageSeconds < 15) return 'agora';
  if (ageSeconds < 60) return `há ${Math.round(ageSeconds)}s`;
  const mins = Math.round(ageSeconds / 60);
  return mins === 1 ? 'há 1 min' : `há ${mins} min`;
}

/**
 * Builds an optional GeoServer WFS CQL filter URL for BR-only secondary fallback.
 * Sanitizes line numbers strictly to digits and dots before interpolating.
 */
export function buildGeoserverCqlUrl(lineNumbers: readonly string[]): string {
  const safeLines = [...new Set(lineNumbers.map((l) => l.trim()).filter((l) => /^[0-9.]+$/.test(l)))];
  const params = new URLSearchParams({
    service: 'WFS',
    version: '1.0.0',
    request: 'GetFeature',
    typeName: 'semob:ultima_posicao',
    outputFormat: 'application/json',
    srsName: 'EPSG:4326',
  });
  if (safeLines.length > 0) {
    const quoted = safeLines.map((l) => `'${l}'`).join(',');
    params.set('cql_filter', `cd_linha IN (${quoted})`);
  }
  return `${SEMOB_API.geoserverOwsUrl}?${params.toString()}`;
}

function defaultNativeGet(url: string, timeoutMs: number): Promise<unknown> {
  return CapacitorHttp.get({
    url,
    connectTimeout: timeoutMs,
    readTimeout: timeoutMs,
    headers: { Accept: 'application/json' },
  }).then((res) => {
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`HTTP ${res.status} via CapacitorHttp`);
    }
    return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  });
}

function readEnvProxyUrl(): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return (env?.VITE_GPS_PROXY_URL ?? '').trim();
}

function readEnvIsDev(): boolean {
  const env = (import.meta as unknown as { env?: { DEV?: boolean } }).env;
  return Boolean(env?.DEV);
}

function defaultIsOnline(): boolean {
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine;
  }
  return true;
}

function emptyStats(): CleanTelemetryResult['stats'] {
  return {
    rawTotal: 0,
    droppedEmptyLine: 0,
    droppedStaleOrInvalidTime: 0,
    droppedBadCoords: 0,
    droppedByLineFilter: 0,
    kept: 0,
  };
}

function deduplicateByPrefix(vehicles: readonly NormalizedLiveBus[]): NormalizedLiveBus[] {
  const byKey = new Map<string, NormalizedLiveBus>();
  for (const v of vehicles) {
    const key = v.vehiclePrefix
      ? `${v.operatorName}:${v.vehiclePrefix}`
      : `${v.lineNumber}:${v.lat.toFixed(5)},${v.lon.toFixed(5)}`;
    const prev = byKey.get(key);
    if (!prev || v.recordedAtMs > prev.recordedAtMs) {
      byKey.set(key, v);
    }
  }
  return [...byKey.values()].sort(
    (a, b) => a.ageSeconds - b.ageSeconds || a.lineNumber.localeCompare(b.lineNumber),
  );
}

/**
 * Resolves the appropriate live GPS endpoint URL and transport for the current runtime:
 * - Android/iOS (Capacitor): direct native `CapacitorHttp` to `https://dados.semob.df.gov.br/posicao`
 * - Web production: configured Cloudflare Worker proxy (`VITE_GPS_PROXY_URL?linhas=...`)
 * - Web local dev: Vite reverse proxy (`/api/semob/posicao`)
 */
export function resolveGpsRequestTarget(
  lineNumbers: readonly string[],
  config: { isNative: boolean; webProxyUrl: string; isDev: boolean },
): { transport: GpsTransportKind; url: string | null } {
  if (config.isNative) {
    return {
      transport: 'capacitor-native',
      url: `${SEMOB_API.restBaseUrl}${SEMOB_API.endpoints.posicao}`,
    };
  }

  const trimmedProxy = config.webProxyUrl.trim();
  if (trimmedProxy) {
    const cleanLines = [...new Set(lineNumbers.map((l) => l.trim()).filter(Boolean))];
    const sep = trimmedProxy.includes('?') ? '&' : '?';
    const url =
      cleanLines.length > 0
        ? `${trimmedProxy}${sep}linhas=${encodeURIComponent(cleanLines.join(','))}`
        : trimmedProxy;
    return { transport: 'web-proxy', url };
  }

  if (config.isDev) {
    return {
      transport: 'vite-dev-proxy',
      url: `/api/semob${SEMOB_API.endpoints.posicao}`,
    };
  }

  return { transport: 'none', url: null };
}

interface CacheEntry {
  fetchedAtMs: number;
  rawGroups: SemobPosicaoOperatorGroup[];
  transport: GpsTransportKind;
}

export class SemobGpsClient {
  private readonly webProxyUrl: string;
  private readonly isNative: boolean;
  private readonly isDev: boolean;
  private readonly isOnline: () => boolean;
  private readonly nowMs: () => number;
  private readonly fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>;
  private readonly nativeGetImpl: (url: string, timeoutMs: number) => Promise<unknown>;
  private readonly cacheTtlMs: number;
  private readonly timeoutMs: number;
  private readonly maxAgeSeconds: number;
  private cache = new Map<string, CacheEntry>();

  constructor(options: GpsClientOptions = {}) {
    this.webProxyUrl = options.webProxyUrl ?? readEnvProxyUrl();
    this.isNative = options.isNative ?? Capacitor.isNativePlatform();
    this.isDev = options.isDev ?? readEnvIsDev();
    this.isOnline = options.isOnline ?? defaultIsOnline;
    this.nowMs = options.nowMs ?? (() => Date.now());
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
    this.nativeGetImpl = options.nativeGetImpl ?? defaultNativeGet;
    this.cacheTtlMs = options.cacheTtlMs ?? 12_000;
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.maxAgeSeconds = options.maxAgeSeconds ?? TELEMETRY_LIMITS.maxAgeSeconds;
  }

  public clearCache(): void {
    this.cache.clear();
  }

  /**
   * Fetches and cleans live GPS positions for the requested bus lines.
   * Never throws on network/offline/CORS failures; always returns a structured snapshot
   * with a clear user-facing status badge for graceful fallback to scheduled times.
   */
  public async fetchLivePositions(
    lineNumbers: readonly string[],
    options: { forceRefresh?: boolean } = {},
  ): Promise<LiveGpsSnapshot> {
    const now = this.nowMs();
    const normalizedLines = [
      ...new Set(lineNumbers.map((l) => l.trim().replace(',', '.')).filter(Boolean)),
    ].sort();
    const lineFilter = normalizedLines.length > 0 ? new Set(normalizedLines) : undefined;

    if (!this.isOnline()) {
      return {
        status: 'offline',
        transport: 'none',
        badgeLabel: 'Offline · horário programado',
        detailMessage: 'Sem conexão com a internet. Usando horários oficiais do pacote local.',
        fetchedAtMs: now,
        signalAgeSeconds: null,
        freshestAgeSeconds: null,
        vehicles: [],
        stats: emptyStats(),
        fromCache: false,
      };
    }

    const target = resolveGpsRequestTarget(normalizedLines, {
      isNative: this.isNative,
      webProxyUrl: this.webProxyUrl,
      isDev: this.isDev,
    });

    if (!target.url) {
      return {
        status: 'scheduled_only',
        transport: 'none',
        badgeLabel: 'Horário programado · GPS via app Android',
        detailMessage:
          'A API da SEMOB-DF não libera CORS direto no navegador. Configure VITE_GPS_PROXY_URL ou use o APK Android.',
        fetchedAtMs: now,
        signalAgeSeconds: null,
        freshestAgeSeconds: null,
        vehicles: [],
        stats: emptyStats(),
        fromCache: false,
      };
    }

    // Native & Vite dev proxy fetch the full fleet; share one fleet cache key.
    // Web proxy filters by lines; cache per line-set URL.
    const cacheKey = target.transport === 'web-proxy' ? target.url : '__full_fleet__';
    const cached = !options.forceRefresh ? this.cache.get(cacheKey) : undefined;
    if (cached && now - cached.fetchedAtMs <= this.cacheTtlMs) {
      return this.buildSnapshot(cached.rawGroups, cached.transport, cached.fetchedAtMs, now, lineFilter, true);
    }

    try {
      let rawPayload: unknown;
      if (target.transport === 'capacitor-native') {
        rawPayload = await this.nativeGetImpl(target.url, this.timeoutMs);
      } else {
        if (!this.fetchImpl) {
          throw new Error('fetch API indisponível neste ambiente.');
        }
        const res = await this.fetchImpl(target.url, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} ao consultar GPS da SEMOB-DF`);
        }
        rawPayload = await res.json();
      }

      if (!Array.isArray(rawPayload)) {
        throw new Error('Formato inesperado na resposta de telemetria da SEMOB-DF.');
      }

      const rawGroups = rawPayload as SemobPosicaoOperatorGroup[];
      this.cache.set(cacheKey, {
        fetchedAtMs: now,
        rawGroups,
        transport: target.transport,
      });

      return this.buildSnapshot(rawGroups, target.transport, now, now, lineFilter, false);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'erro de rede';
      return {
        status: 'offline',
        transport: target.transport,
        badgeLabel: 'GPS indisponível · horário programado',
        detailMessage: `Não foi possível atualizar o GPS ao vivo (${reason}). Exibindo horários programados.`,
        fetchedAtMs: now,
        signalAgeSeconds: null,
        freshestAgeSeconds: null,
        vehicles: [],
        stats: emptyStats(),
        fromCache: false,
      };
    }
  }

  private buildSnapshot(
    rawGroups: readonly SemobPosicaoOperatorGroup[],
    transport: GpsTransportKind,
    fetchedAtMs: number,
    nowMs: number,
    lineFilter: ReadonlySet<string> | undefined,
    fromCache: boolean,
  ): LiveGpsSnapshot {
    const cleaned = cleanSemobTelemetry(rawGroups, {
      nowMs,
      lineFilter,
      maxAgeSeconds: this.maxAgeSeconds,
    });
    const vehicles = deduplicateByPrefix(cleaned.vehicles);

    if (vehicles.length === 0) {
      const hadStaleOnly = cleaned.stats.droppedStaleOrInvalidTime > 0;
      return {
        status: hadStaleOnly ? 'stale' : 'online',
        transport,
        badgeLabel: hadStaleOnly
          ? 'Sem GPS recente (>5 min) · horário programado'
          : 'GPS online · nenhum ônibus ativo nas linhas',
        detailMessage: hadStaleOnly
          ? 'Os sinais encontrados tinham mais de 5 minutos e foram descartados.'
          : 'Consulta ao vivo concluída sem veículos circulando nessas linhas agora.',
        fetchedAtMs,
        signalAgeSeconds: null,
        freshestAgeSeconds: null,
        vehicles: [],
        stats: cleaned.stats,
        fromCache,
      };
    }

    const ages = vehicles.map((v) => v.ageSeconds).sort((a, b) => a - b);
    const freshestAgeSeconds = ages[0] ?? 0;
    const medianAgeSeconds = ages[Math.floor(ages.length / 2)] ?? freshestAgeSeconds;

    return {
      status: 'online',
      transport,
      badgeLabel: `GPS ao vivo · ${formatSignalAgeLabel(freshestAgeSeconds)}`,
      fetchedAtMs,
      signalAgeSeconds: medianAgeSeconds,
      freshestAgeSeconds,
      vehicles,
      stats: cleaned.stats,
      fromCache,
    };
  }
}
