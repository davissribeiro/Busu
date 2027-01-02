export const SEMOB_API = {
  /** Primary official REST API validated with global HTTPS + Brotli access (no geo-block). */
  restBaseUrl: 'https://dados.semob.df.gov.br',
  endpoints: {
    numeros: '/numeros',
    horario: '/horario',
    parada: '/parada',
    paradaGeojson: '/parada/geojson',
    espaciais: '/espaciais',
    operadora: '/operadora',
    posicao: '/posicao',
  },
  /** Secondary WFS endpoint (times out from non-BR/cloud IPs; documented as BR-only fallback). */
  geoserverOwsUrl: 'https://geoserver.semob.df.gov.br/geoserver/semob/ows',
} as const;

/** Reference bus lines validated in Etapa 1 and used as regression cases across all stages. */
export const REFERENCE_LINES = [
  '116.1',
  '0.011',
  '0.032',
  '0.031',
  '104.1',
  '605.1',
] as const;

/**
 * Geographic bounds covering Plano Piloto + immediate surrounding RAs (v0.3.0):
 * Brasília (Asa Norte, Asa Sul, Noroeste, Vila Planalto, SCEN/SCES, SMU, Granja do Torto/PQEAT),
 * Cruzeiro (Velho e Novo), Sudoeste/Octogonal (incl. SIG), SIA (incl. SAAN),
 * Lago Norte (CA/QI/Iguatemi/Sarah) e Lago Sul (QIs/QLs/Aeroporto).
 */
export const PLANO_PILOTO_BOUNDS = {
  minLat: -15.885,
  maxLat: -15.685,
  minLon: -47.995,
  maxLon: -47.785,
  officialRAs: [
    'BRASÍLIA',
    'CRUZEIRO',
    'SUDOESTE/OCTOGONAL',
    'SIA',
    'LAGO NORTE',
    'LAGO SUL',
  ] as const,
} as const;

/** Eixo Monumental West corridor (N1/S1 up to Rodoferroviária) where some stops sit on the RA border. */
export const EIXO_MONUMENTAL_CORRIDOR = {
  minLat: -15.792,
  maxLat: -15.774,
  minLon: -47.942,
  maxLon: -47.87,
} as const;

export interface SynthesizedTerminal {
  readonly id: number;
  readonly name: string;
  readonly ra: string;
  readonly lat: number;
  readonly lon: number;
  /** Capture radius in meters around terminal platforms for polyline origin/termination matching. */
  readonly captureRadiusMeters: number;
  readonly aliases: readonly string[];
}

/**
 * Major bus terminals omitted as street shelters in SEMOB's `/parada/geojson`
 * (or only partially represented by adjacent street stops), synthesized from `GeoLinhas` endpoints.
 */
export const PLANO_PILOTO_TERMINALS: readonly SynthesizedTerminal[] = [
  {
    id: 90001,
    name: 'Rodoviária do Plano Piloto',
    ra: 'BRASÍLIA',
    lat: -15.79385,
    lon: -47.8825,
    captureRadiusMeters: 380,
    aliases: ['rodoviaria', 'plano piloto', 'plataforma superior', 'plataforma inferior', 'centro'],
  },
  {
    id: 90002,
    name: 'Terminal Asa Sul',
    ra: 'BRASÍLIA',
    lat: -15.83625,
    lon: -47.9329,
    captureRadiusMeters: 380,
    aliases: ['tas', 'terminal sul', 'asa sul final', 'estacao asa sul'],
  },
  {
    id: 90003,
    name: 'Terminal Asa Norte',
    ra: 'BRASÍLIA',
    lat: -15.7363,
    lon: -47.9071,
    captureRadiusMeters: 380,
    aliases: ['tan', 'terminal norte', 'setor terminal norte', 'stn', 'asa norte final'],
  },
  {
    id: 90006,
    name: 'Terminal do Cruzeiro',
    ra: 'CRUZEIRO',
    lat: -15.79538,
    lon: -47.93382,
    captureRadiusMeters: 150,
    aliases: ['terminal cruzeiro', 'rodoviaria do cruzeiro', 'cruzeiro novo', 'administracao cruzeiro'],
  },
] as const;

/** Wider DF sanity bounds used to filter corrupted GPS coordinates. */
export const DF_GPS_BOUNDS = {
  minLat: -16.15,
  maxLat: -15.4,
  minLon: -48.35,
  maxLon: -47.2,
} as const;

export const TELEMETRY_LIMITS = {
  /** Discard vehicle GPS signals older than 5 minutes (300 seconds). */
  maxAgeSeconds: 300,
  /** Discard signals claiming to be more than 60s in the future (clock skew / corrupted ping). */
  maxFutureSkewSeconds: 60,
  /** Stop-to-stop estimation clamping speed bounds in km/h. */
  minEstimatedSpeedKmh: 12,
  maxEstimatedSpeedKmh: 45,
} as const;

export interface SynthesizedStreetStop {
  readonly id: number;
  readonly name: string;
  readonly ra: string;
  readonly lat: number;
  readonly lon: number;
  readonly shelter: string;
  readonly searchHint?: string;
}

/**
 * Real physical stops omitted from SEMOB's `/parada/geojson` that sit directly on active `GeoLinhas`:
 * - #90004 & #90005: Via S1 shelters on Esplanada dos Ministérios (Blocos C and E, symmetric to #8981/#8980 on N1).
 * - #90007: Aeroporto de Brasília passenger terminal curb (Desembarque/Embarque), passed at 0m by 29 patterns
 *   including 0.102, 0.011, 0.030, 102.1 and 102.6, yet absent from `/parada/geojson`.
 */
export const ESPLANADA_S1_SYNTHESIZED_STOPS: readonly SynthesizedStreetStop[] = [
  {
    id: 90004,
    name: 'Via S1 · Min. Mulheres / Igualdade Racial (Bloco C)',
    ra: 'BRASÍLIA',
    lat: -15.79856,
    lon: -47.87165,
    shelter: 'Abrigo Grimshaw',
    searchHint: 'Esplanada dos Ministérios S1',
  },
  {
    id: 90005,
    name: 'Via S1 · Min. Ciência e Tecnologia (Bloco E)',
    ra: 'BRASÍLIA',
    lat: -15.79908,
    lon: -47.86998,
    shelter: 'Abrigo Grimshaw',
    searchHint: 'Esplanada dos Ministérios S1',
  },
  {
    id: 90007,
    name: 'Aeroporto de Brasília · Terminal (Desembarque / Embarque)',
    ra: 'LAGO SUL',
    lat: -15.8699,
    lon: -47.92178,
    shelter: 'Terminal Aeroporto',
    searchHint: 'Aeroporto Internacional de Brasília BSB Lago Sul',
  },
] as const;

/**
 * Known coordinate digitization typos in SEMOB `/parada/geojson`:
 * - #8027 ("S1, Brasília, CEP: 70160-900", Abrigo Lelé at Congresso Nacional): raw lat -15.8002138
 *   was placed 90m north on the central lawn instead of the Via S1 curb (-15.80114).
 */
export const SEMOB_STOP_COORD_FIXES: Readonly<Record<number, { readonly lat: number; readonly lon: number }>> = {
  8027: { lat: -15.80114, lon: -47.86335 },
};

export const PIPELINE_LIMITS = {
  /** Maximum perpendicular distance (m) for a `/parada` stop to be considered on `GeoLinhas`. */
  maxStopToLineMeters: 120,
  /** Maximum perpendicular distance (m) to recover an unlinked `/parada/geojson` stop onto `GeoLinhas`. */
  maxOrphanStopSnapMeters: 18,
  /** Minimum signed right-hand lateral offset (m) for geometric stop recovery (rejects opposite carriageway). */
  minOrphanStopRightMeters: -2.5,
  /** Maximum arc/Euclidean gap (m) between consecutive pins on a pattern to deduplicate overlapping bays. */
  duplicateStopMaxGapMeters: 22,
  /** Minimum arc separation (m) to treat two passes near a stop as distinct loop visits. */
  multiPassMinArcGapMeters: 600,
  /** Maximum footpath transfer distance (m) between Plano Piloto stops. */
  maxTransferWalkMeters: 350,
  /** Assumed pedestrian walking speed (meters per minute, ~4.5 km/h). */
  walkMetersPerMin: 75,
  /** Polyline simplification tolerance (m) inside Plano Piloto. */
  shapeToleranceInnerMeters: 10,
  /** Polyline simplification tolerance (m) outside Plano Piloto. */
  shapeToleranceOuterMeters: 55,
} as const;

export interface ReferenceTrip {
  readonly id: string;
  readonly label: string;
  readonly originName: string;
  readonly originStopCodes: readonly number[];
  readonly destinationName: string;
  readonly destinationStopCodes: readonly number[];
}

export const REFERENCE_TRIPS: readonly ReferenceTrip[] = [
  {
    id: 'sqn411-min-comunicacoes',
    label: 'SQN 411 Norte → Ministério das Comunicações',
    originName: 'SQN 411 Norte',
    originStopCodes: [7369, 7368, 8050],
    destinationName: 'Ministério das Comunicações (Esplanada)',
    destinationStopCodes: [8022, 8978, 7104, 7105],
  },
  {
    id: 'min-comunicacoes-apcef',
    label: 'Ministério das Comunicações → APCEF (Asa Norte)',
    originName: 'Ministério das Comunicações (Esplanada)',
    originStopCodes: [8022, 8978, 8982, 7104, 7105],
    destinationName: 'APCEF / DF (SCEN)',
    destinationStopCodes: [7439],
  },
  {
    id: 'sqn411-santa-lucia-sul',
    label: 'SQN 411 Norte → Hospital Santa Lúcia Sul',
    originName: 'SQN 411 Norte',
    originStopCodes: [7369, 7368, 8050],
    destinationName: 'Hospital Santa Lúcia Sul (SHLS 716)',
    destinationStopCodes: [7124, 7127, 7123],
  },
  {
    id: 'clube-aeronautica-sqn411',
    label: 'Clube da Aeronáutica → SQN 411 Norte',
    originName: 'Clube da Aeronáutica (Vila Planalto)',
    originStopCodes: [7643],
    destinationName: 'SQN 411 Norte',
    destinationStopCodes: [7369, 7368, 8050],
  },
] as const;

export const APP_IDENTITY = {
  appId: 'io.github.davissribeiro.busu',
  appName: 'Busu',
  transitSchemaVersion: 1,
  userSchemaVersion: 1,
} as const;
