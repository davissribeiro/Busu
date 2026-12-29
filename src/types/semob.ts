/** Raw response shapes from https://dados.semob.df.gov.br */

export type SemobDirectionLabel = 'IDA' | 'VOLTA' | 'CIRCULAR' | string;
export type SemobScheduleDirectionCode = 'I' | 'V' | 'C' | string;

export interface SemobNumeroItem {
  numero: string;
  descricao: string;
  sentido: SemobDirectionLabel;
  tarifa: string;
  operadoras: Array<{
    id_operadora: number;
    nome: string;
  }>;
}

export interface SemobHorarioEntry {
  horario: string; // "HH:MM"
  dia_label: string; // "Segunda a Sexta" | "Sábado" | "Domingo" | etc.
  hora: string;
  minuto: string;
  dias_semana: string; // 7-char mask e.g. "SSSSSNN"
  operadoras: string[];
}

export interface SemobHorarioGroup {
  numero: string;
  sentido: SemobScheduleDirectionCode;
  tempo_percurso: number; // total trip duration in minutes
  horarios: SemobHorarioEntry[];
}

export interface SemobParadaLinhasItem {
  codParada: number;
  linParadaSentido: string[]; // e.g. "116.1 - CIRCULAR"
}

export interface SemobParadaGeoFeature {
  type: 'Feature';
  geometry: {
    type: 'Point';
    coordinates: [number, number]; // [lon, lat] EPSG:4326
  };
  properties: {
    codParada: number;
    regiaoAdministrativa: string | null;
    nomeAbrigo: string | null;
    endereco: string | null;
    LinkImg?: number | null;
  };
}

export interface SemobParadaGeoCollection {
  type: 'FeatureCollection';
  features: SemobParadaGeoFeature[];
}

export interface SemobEspacialItem {
  Numero: string;
  Sentido: SemobDirectionLabel;
  GeoLinhas:
    | {
        type: 'LineString';
        coordinates: Array<[number, number]>;
      }
    | {
        type: 'MultiLineString';
        coordinates: Array<Array<[number, number]>>;
      };
}

export interface SemobPosicaoFeature {
  type: 'Feature';
  geometry: {
    type: 'Point';
    coordinates: [number, number]; // [lon, lat]
  };
  properties: {
    veiculo: {
      prefixo: string | null;
      numero: string | null;
      sentido: string | null;
      imei?: string | null;
    };
    direcao: string | number | null;
    velocidade: string | number | null;
    datalocal: string | null; // "YYYY-MM-DD HH:MM:SS" in BRT (UTC-3)
  };
}

export interface SemobPosicaoOperatorGroup {
  type: 'FeatureCollection';
  NomeOperadora: string;
  features: SemobPosicaoFeature[];
}

export interface NormalizedLiveBus {
  operatorName: string;
  vehiclePrefix: string;
  lineNumber: string;
  reportedDirection: 'IDA' | 'VOLTA' | 'CIRCULAR' | null;
  lat: number;
  lon: number;
  /** Speed in km/h, or null when operator only reports a binary flag or invalid value. */
  speedKmh: number | null;
  /** Compass heading in degrees [0, 360), or null if invalid. */
  headingDeg: number | null;
  /** Local timestamp string as reported by SEMOB (BRT). */
  recordedAtLocal: string;
  /** Unix epoch milliseconds derived from BRT timestamp. */
  recordedAtMs: number;
  /** Signal age in seconds at normalization time. */
  ageSeconds: number;
}
