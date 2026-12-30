import type { TransitStop } from '../types/transit.ts';

export interface CuratedPlaceSeed {
  readonly id: string;
  readonly label: string;
  readonly subtitle: string;
  readonly aliases: readonly string[];
  readonly lat: number;
  readonly lon: number;
  /** Optional explicit preferred stop IDs (always included first if present in bundle). */
  readonly preferredStopIds?: readonly number[];
}

/**
 * Verified Plano Piloto landmarks covering all 4 typical reference trips and the v1 target zones:
 * Asa Norte, Asa Sul, Eixo Monumental, Esplanada, Rodoviária, L2, W3, Eixão, SHLS, SCEN and SCES.
 */
export const CURATED_PLANO_PILOTO_PLACES: readonly CuratedPlaceSeed[] = [
  // Terminals
  {
    id: 'rodoviaria-plano-piloto',
    label: 'Rodoviária do Plano Piloto',
    subtitle: 'Eixo Monumental · Centro',
    aliases: ['rodoviaria', 'plataforma superior', 'plataforma inferior', 'centro', 'eixao'],
    lat: -15.79385,
    lon: -47.8825,
    preferredStopIds: [90001, 7653, 7652, 7654],
  },
  {
    id: 'terminal-asa-sul',
    label: 'Terminal Asa Sul',
    subtitle: 'Final da Asa Sul · W3 / L2 Sul',
    aliases: ['tas', 'terminal sul', 'estacao asa sul', 'final w3 sul'],
    lat: -15.83625,
    lon: -47.9329,
    preferredStopIds: [90002, 1105],
  },
  {
    id: 'terminal-asa-norte',
    label: 'Terminal Asa Norte',
    subtitle: 'Setor Terminal Norte · Final da Asa Norte',
    aliases: ['tan', 'terminal norte', 'setor terminal norte', 'stn', 'final w3 norte'],
    lat: -15.7363,
    lon: -47.9071,
    preferredStopIds: [90003, 8041, 8039],
  },
  {
    id: 'rodoferroviaria',
    label: 'Rodoferroviária de Brasília',
    subtitle: 'Final do Eixo Monumental Oeste',
    aliases: ['antiga rodoferroviaria', 'eixo monumental oeste', 'epia'],
    lat: -15.7784,
    lon: -47.9408,
  },

  // Reference Trip Landmarks
  {
    id: 'ministerio-comunicacoes',
    label: 'Ministério das Comunicações',
    subtitle: 'Esplanada dos Ministérios · Bloco R',
    aliases: ['mcom', 'min comunicacoes', 'comunicacoes', 'esplanada bloco r', 'correios'],
    lat: -15.7975,
    lon: -47.873,
    preferredStopIds: [8022, 8978, 7104, 7105],
  },
  {
    id: 'apcef-df',
    label: 'APCEF (Asa Norte)',
    subtitle: 'SCEN Trecho 3 · Setor de Clubes Norte',
    aliases: ['apcef df', 'clube da caixa', 'associacao do pessoal da caixa', 'scen trecho 3'],
    lat: -15.75504,
    lon: -47.86923,
    preferredStopIds: [7439, 7426],
  },
  {
    id: 'hospital-santa-lucia-sul',
    label: 'Hospital Santa Lúcia Sul',
    subtitle: 'SHLS 716 · Setor Hospitalar Local Sul',
    aliases: ['santa lucia', 'santa lucia sul', 'shls 716', 'setor hospitalar sul', '716 sul'],
    lat: -15.8266,
    lon: -47.9288,
    preferredStopIds: [7124, 7127, 7123, 8252],
  },
  {
    id: 'clube-aeronautica',
    label: 'Clube da Aeronáutica',
    subtitle: 'Vila Planalto / Setor de Clubes',
    aliases: ['clube da aeronautica', 'cassab', 'estrada hoteis e turismo', 'vila planalto clube'],
    lat: -15.78976,
    lon: -47.84565,
    preferredStopIds: [7643, 7642, 7645],
  },

  // Esplanada & Eixo Monumental
  {
    id: 'esplanada-ministerios',
    label: 'Esplanada dos Ministérios',
    subtitle: 'Eixo Monumental Leste',
    aliases: ['esplanada', 'ministerios', 'via s1', 'via n1'],
    lat: -15.7975,
    lon: -47.871,
    preferredStopIds: [8022, 8980, 90005, 8025],
  },
  {
    id: 'congresso-nacional',
    label: 'Congresso Nacional',
    subtitle: 'Praça dos Três Poderes · Esplanada',
    aliases: ['camara dos deputados', 'senado federal', 'congresso', 'tres poderes'],
    lat: -15.7997,
    lon: -47.8645,
    preferredStopIds: [8027, 8977, 8026],
  },
  {
    id: 'praca-tres-poderes',
    label: 'Praça dos Três Poderes',
    subtitle: 'Palácio do Planalto · STF',
    aliases: ['planalto', 'palacio do planalto', 'stf', 'supremo', 'tres poderes'],
    lat: -15.8007,
    lon: -47.8612,
    preferredStopIds: [8977, 8027, 8026, 8028],
  },
  {
    id: 'catedral-brasilia',
    label: 'Catedral de Brasília',
    subtitle: 'Esplanada dos Ministérios · S1',
    aliases: ['catedral metropolitana', 'museu nacional', 'biblioteca nacional', 'sesi lab'],
    lat: -15.7983,
    lon: -47.8756,
    preferredStopIds: [8022, 8982, 9020, 7104],
  },
  {
    id: 'ministerio-saude',
    label: 'Ministério da Saúde',
    subtitle: 'Esplanada dos Ministérios · Bloco G',
    aliases: ['ms', 'min saude', 'bloco g esplanada'],
    lat: -15.7993,
    lon: -47.8683,
    preferredStopIds: [8025, 8979],
  },
  {
    id: 'ministerio-fazenda',
    label: 'Ministério da Fazenda / Economia',
    subtitle: 'Esplanada dos Ministérios · Bloco P',
    aliases: ['fazenda', 'economia', 'receita federal', 'bloco p esplanada'],
    lat: -15.7968,
    lon: -47.8702,
    preferredStopIds: [8980, 90005, 7104, 8022],
  },
  {
    id: 'ministerio-educacao',
    label: 'Ministério da Educação (MEC)',
    subtitle: 'Esplanada dos Ministérios · Bloco L',
    aliases: ['mec', 'min educacao', 'bloco l esplanada'],
    lat: -15.7958,
    lon: -47.8735,
    preferredStopIds: [8982, 8022, 90004],
  },
  {
    id: 'ministerio-justica',
    label: 'Ministério da Justiça',
    subtitle: 'Esplanada dos Ministérios · Bloco T',
    aliases: ['mj', 'palacio da justica', 'itamaraty'],
    lat: -15.7985,
    lon: -47.8665,
    preferredStopIds: [8978, 8026],
  },
  {
    id: 'torre-de-tv',
    label: 'Torre de TV',
    subtitle: 'Eixo Monumental · Feira da Torre',
    aliases: ['feira da torre', 'fonte luminosa', 'eixo monumental'],
    lat: -15.7905,
    lon: -47.8928,
  },
  {
    id: 'estadio-mane-garrincha',
    label: 'Estádio Mané Garrincha (Arena BRB)',
    subtitle: 'Eixo Monumental · SRPN',
    aliases: ['mane garrincha', 'arena brb', 'ginasio nilson nelson', 'centro de convencoes'],
    lat: -15.7835,
    lon: -47.8992,
  },
  {
    id: 'memorial-jk',
    label: 'Memorial JK / Praça do Cruzeiro',
    subtitle: 'Eixo Monumental Oeste',
    aliases: ['praca do cruzeiro', 'catedral militar', 'memorial juscelino'],
    lat: -15.7843,
    lon: -47.9134,
  },
  {
    id: 'parque-da-cidade',
    label: 'Parque da Cidade (Sarah Kubitschek)',
    subtitle: 'Asa Sul · Estacionamento Principal',
    aliases: ['parque sarah kubitschek', 'nicolandia', 'pavihao de exposicoes'],
    lat: -15.7994,
    lon: -47.9052,
  },

  // Hospitals (SMHS, SMHN, SHLS, Asa Sul, Asa Norte)
  {
    id: 'hospital-de-base',
    label: 'Hospital de Base (HBDF)',
    subtitle: 'SMHS · Setor Médico Hospitalar Sul',
    aliases: ['hbdf', 'hospital base', 'smhs', 'sarah centro'],
    lat: -15.7988,
    lon: -47.8919,
  },
  {
    id: 'rede-sarah-smhs',
    label: 'Hospital Sarah Brasília (Centro)',
    subtitle: 'SMHS 501 · W3 Sul',
    aliases: ['sarah kubitschek', 'rede sarah', 'smhs 501'],
    lat: -15.7975,
    lon: -47.8942,
  },
  {
    id: 'hospital-hran',
    label: 'Hospital Regional da Asa Norte (HRAN)',
    subtitle: 'SMHN · Setor Médico Hospitalar Norte',
    aliases: ['hran', 'hospital asa norte', 'smhn', 'hemocentro'],
    lat: -15.7867,
    lon: -47.8878,
  },
  {
    id: 'hospital-hmib',
    label: 'Hospital Materno Infantil de Brasília (HMIB)',
    subtitle: 'SGAS 608 · L2 Sul',
    aliases: ['hmib', 'materno infantil', '608 sul', 'l2 sul'],
    lat: -15.8183,
    lon: -47.8962,
  },
  {
    id: 'hospital-hub',
    label: 'Hospital Universitário de Brasília (HUB)',
    subtitle: 'SGAN 605 · L2 Norte',
    aliases: ['hub', 'hospital unb', '605 norte', 'l2 norte'],
    lat: -15.7712,
    lon: -47.8738,
  },
  {
    id: 'centro-medico-lucio-costa',
    label: 'Centro Médico Júlio Adnet / SGAS 613',
    subtitle: 'SGAS 610–613 · L2 Sul',
    aliases: ['hospital sirio libanes', 'centro clinico sul', '613 sul', '610 sul'],
    lat: -15.8294,
    lon: -47.9125,
  },

  // Setores de Clubes Norte (SCEN) & Sul (SCES) & Vila Planalto
  {
    id: 'iate-clube-brasilia',
    label: 'Iate Clube de Brasília',
    subtitle: 'SCEN Trecho 2 · Setor de Clubes Norte',
    aliases: ['iate clube', 'scen trecho 2', 'clubes norte'],
    lat: -15.7786,
    lon: -47.8622,
    preferredStopIds: [7437],
  },
  {
    id: 'minas-brasilia-tenis-clube',
    label: 'Minas Brasília Tênis Clube',
    subtitle: 'SCEN Trecho 3 · Setor de Clubes Norte',
    aliases: ['minas tenis clube', 'minas brasilia', 'scen trecho 3'],
    lat: -15.7518,
    lon: -47.8723,
    preferredStopIds: [7440],
  },
  {
    id: 'cresspom-scen',
    label: 'CRESSPOM (Clube da PMDF)',
    subtitle: 'SCEN Trecho 3 · Próximo à SQN 411',
    aliases: ['cresspom', 'clube pmdf', 'scen 411'],
    lat: -15.7501,
    lon: -47.8741,
    preferredStopIds: [7441],
  },
  {
    id: 'ccbb-sces',
    label: 'CCBB Brasília / Setor de Clubes Sul',
    subtitle: 'SCES Trecho 2',
    aliases: ['centro cultural banco do brasil', 'ccbb', 'sces trecho 2', 'pier 21', 'aabb', 'clube naval'],
    lat: -15.8105,
    lon: -47.8469,
    preferredStopIds: [7432, 7431, 7434],
  },
  {
    id: 'vila-planalto',
    label: 'Vila Planalto (Praça Central)',
    subtitle: 'Av. Albaniza Rebouças · Vila Planalto',
    aliases: ['vila planalto', 'praca nelson corso', 'acampamento tamboril', 'pacheco fernandes'],
    lat: -15.7909,
    lon: -47.8553,
    preferredStopIds: [7650, 7651, 7641],
  },

  // Universities, Shopping & Central Sectors
  {
    id: 'unb-campus-darcy-ribeiro',
    label: 'UnB — Universidade de Brasília (ICC)',
    subtitle: 'Campus Darcy Ribeiro · Asa Norte (L2 / L3 Norte)',
    aliases: ['unb', 'minhocao', 'icc', 'universidade de brasilia', 'reitoria unb', '606 norte', '607 norte'],
    lat: -15.7632,
    lon: -47.8705,
  },
  {
    id: 'uniceub-asa-norte',
    label: 'UniCEUB (Asa Norte)',
    subtitle: 'SEPN 707/907 · W3 / W5 Norte',
    aliases: ['ceub', 'uniceub', '707 norte', '907 norte'],
    lat: -15.7669,
    lon: -47.8935,
  },
  {
    id: 'udf-asa-sul',
    label: 'UDF Centro Universitário',
    subtitle: 'SEPS 704/904 · W3 / W5 Sul',
    aliases: ['udf', '704 sul', '904 sul'],
    lat: -15.805,
    lon: -47.8998,
  },
  {
    id: 'ifb-campus-brasilia',
    label: 'IFB — Campus Brasília',
    subtitle: 'SGAN 610 · L2 Norte',
    aliases: ['instituto federal brasilia', 'ifb', '610 norte'],
    lat: -15.7536,
    lon: -47.8792,
  },
  {
    id: 'conjunto-nacional',
    label: 'Shopping Conjunto Nacional',
    subtitle: 'SDN · Rodoviária do Plano Piloto',
    aliases: ['conjunto nacional', 'sdn', 'shopping centro'],
    lat: -15.7916,
    lon: -47.8832,
    preferredStopIds: [90001, 7652],
  },
  {
    id: 'brasilia-shopping',
    label: 'Brasília Shopping / SCN',
    subtitle: 'Setor Comercial Norte · W3 Norte',
    aliases: ['scn', 'shopping id', 'liberty mall', 'setor hoteleiro norte', 'shn'],
    lat: -15.7867,
    lon: -47.8886,
  },
  {
    id: 'patio-brasil-shopping',
    label: 'Pátio Brasil Shopping / SCS',
    subtitle: 'Setor Comercial Sul · W3 Sul',
    aliases: ['patio brasil', 'venancio shopping', 'scs', 'setor hoteleiro sul', 'shs'],
    lat: -15.7963,
    lon: -47.8914,
  },
  {
    id: 'boulevard-shopping',
    label: 'Boulevard Shopping Brasília',
    subtitle: 'Setor Terminal Norte · Final W3 Norte',
    aliases: ['boulevard', 'carrefour asa norte', 'stn', '716 norte'],
    lat: -15.7354,
    lon: -47.9016,
    preferredStopIds: [8041, 90003],
  },
  {
    id: 'setor-bancario-sul',
    label: 'Setor Bancário Sul (SBS)',
    subtitle: 'Banco Central · Caixa Matriz · BB Sede',
    aliases: ['sbs', 'banco central', 'bacen', 'banco do brasil sede', 'saus'],
    lat: -15.7985,
    lon: -47.8825,
  },
  {
    id: 'setor-bancario-norte',
    label: 'Setor Bancário Norte (SBN)',
    subtitle: 'Eixo Norte · Próximo à Rodoviária',
    aliases: ['sbn', 'saun', 'setor de autarquias norte'],
    lat: -15.7888,
    lon: -47.8798,
  },
] as const;

export interface GeneratedQuadraSeed {
  id: string;
  label: string;
  subtitle: string;
  aliases: string[];
  lat: number;
  lon: number;
}

const SQ_ANCHOR_RE = /\b(SQ[NS])\s*(\d)(\d{2})\b/gi;

function interpolateSeries(
  anchorsByIdx: ReadonlyMap<number, { lat: number; lon: number }>,
  fallbackStart: { lat: number; lon: number },
  fallbackEnd: { lat: number; lon: number },
): Map<number, { lat: number; lon: number }> {
  const known = [...anchorsByIdx.entries()].sort((a, b) => a[0] - b[0]);
  const result = new Map<number, { lat: number; lon: number }>();

  for (let idx = 2; idx <= 16; idx += 1) {
    const exact = anchorsByIdx.get(idx);
    if (exact) {
      result.set(idx, exact);
      continue;
    }
    if (known.length === 0) {
      const t = (idx - 2) / 14;
      result.set(idx, {
        lat: fallbackStart.lat + t * (fallbackEnd.lat - fallbackStart.lat),
        lon: fallbackStart.lon + t * (fallbackEnd.lon - fallbackStart.lon),
      });
      continue;
    }
    if (known.length === 1) {
      const only = known[0]!;
      const ref = idx < only[0] ? fallbackStart : fallbackEnd;
      const refIdx = idx < only[0] ? 2 : 16;
      const denom = Math.max(1, Math.abs(only[0] - refIdx));
      const t = Math.abs(idx - refIdx) / denom;
      result.set(idx, {
        lat: ref.lat + t * (only[1].lat - ref.lat),
        lon: ref.lon + t * (only[1].lon - ref.lon),
      });
      continue;
    }

    // Piecewise linear interpolation / extrapolation from nearest two known stops
    let left = known[0]!;
    let right = known[known.length - 1]!;
    if (idx < left[0]) {
      right = known[1]!;
    } else if (idx > right[0]) {
      left = known[known.length - 2]!;
    } else {
      for (let k = 0; k < known.length - 1; k += 1) {
        if (known[k]![0] <= idx && idx <= known[k + 1]![0]) {
          left = known[k]!;
          right = known[k + 1]!;
          break;
        }
      }
    }
    const span = Math.max(1, right[0] - left[0]);
    const t = (idx - left[0]) / span;
    result.set(idx, {
      lat: left[1].lat + t * (right[1].lat - left[1].lat),
      lon: left[1].lon + t * (right[1].lon - left[1].lon),
    });
  }

  return result;
}

/**
 * Generates offline search entries for Plano Piloto quadras (Asa Norte & Asa Sul:
 * 102..116, 202..216, 302..316, 402..416, 502..516, 602..616, 702..716, 902..916),
 * anchored directly to real stop coordinates in `/parada/geojson`.
 */
export function buildPlanoPilotoQuadraSeeds(stops: readonly TransitStop[]): GeneratedQuadraSeed[] {
  const buckets = new Map<string, Array<{ lat: number; lon: number }>>();
  for (const stop of stops) {
    if (/\b(Estrada Parque|Na[çc][õo]es|SCEN|SCES|L3\s+(?:Norte|Sul)|L4\s+(?:Norte|Sul))\b/i.test(stop.name)) {
      continue;
    }
    SQ_ANCHOR_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = SQ_ANCHOR_RE.exec(stop.name)) !== null) {
      const wing = (m[1] ?? '').toUpperCase();
      const series = Number(m[2]);
      const idx = Number(m[3]);
      if ((wing === 'SQN' || wing === 'SQS') && series >= 1 && series <= 4 && idx >= 2 && idx <= 16) {
        const key = `${wing}:${series}:${idx}`;
        const list = buckets.get(key) ?? [];
        list.push({ lat: stop.lat, lon: stop.lon });
        buckets.set(key, list);
      }
    }
  }

  const avgAnchors = (wing: 'SQN' | 'SQS', series: number) => {
    const map = new Map<number, { lat: number; lon: number }>();
    for (let idx = 2; idx <= 16; idx += 1) {
      const pts = buckets.get(`${wing}:${series}:${idx}`);
      if (pts && pts.length > 0) {
        const lat = pts.reduce((acc, p) => acc + p.lat, 0) / pts.length;
        const lon = pts.reduce((acc, p) => acc + p.lon, 0) / pts.length;
        map.set(idx, { lat, lon });
      }
    }
    return map;
  };

  const wingConfigs = [
    {
      wing: 'N' as const,
      wingName: 'Asa Norte',
      sqPrefix: 'SQN' as const,
      fallbacks: {
        1: [{ lat: -15.783, lon: -47.8825 }, { lat: -15.734, lon: -47.8935 }],
        2: [{ lat: -15.783, lon: -47.8795 }, { lat: -15.734, lon: -47.8905 }],
        3: [{ lat: -15.784, lon: -47.888 }, { lat: -15.736, lon: -47.8995 }],
        4: [{ lat: -15.783, lon: -47.8745 }, { lat: -15.734, lon: -47.884 }],
      },
    },
    {
      wing: 'S' as const,
      wingName: 'Asa Sul',
      sqPrefix: 'SQS' as const,
      fallbacks: {
        1: [{ lat: -15.801, lon: -47.8885 }, { lat: -15.833, lon: -47.921 }],
        2: [{ lat: -15.802, lon: -47.886 }, { lat: -15.835, lon: -47.9185 }],
        3: [{ lat: -15.799, lon: -47.894 }, { lat: -15.831, lon: -47.929 }],
        4: [{ lat: -15.804, lon: -47.881 }, { lat: -15.839, lon: -47.915 }],
      },
    },
  ];

  const seeds: GeneratedQuadraSeed[] = [];

  for (const cfg of wingConfigs) {
    const s1 = interpolateSeries(avgAnchors(cfg.sqPrefix, 1), cfg.fallbacks[1][0]!, cfg.fallbacks[1][1]!);
    const s2 = interpolateSeries(avgAnchors(cfg.sqPrefix, 2), cfg.fallbacks[2][0]!, cfg.fallbacks[2][1]!);
    const s3 = interpolateSeries(avgAnchors(cfg.sqPrefix, 3), cfg.fallbacks[3][0]!, cfg.fallbacks[3][1]!);
    const s4 = interpolateSeries(avgAnchors(cfg.sqPrefix, 4), cfg.fallbacks[4][0]!, cfg.fallbacks[4][1]!);

    const wingWord = cfg.wing === 'N' ? 'Norte' : 'Sul';

    for (let idx = 2; idx <= 16; idx += 1) {
      const pad = String(idx).padStart(2, '0');
      const p1 = s1.get(idx)!;
      const p2 = s2.get(idx)!;
      const p3 = s3.get(idx)!;
      const p4 = s4.get(idx)!;

      // Transverse vector from W3 (300s) across Eixão toward L2 (400s)
      const dLat = p4.lat - p3.lat;
      const dLon = p4.lon - p3.lon;

      const entries: Array<{
        code: string;
        num: string;
        corridor: string;
        lat: number;
        lon: number;
        extraAliases: string[];
      }> = [
        {
          code: `${cfg.sqPrefix} 1${pad}`,
          num: `1${pad}`,
          corridor: `Eixo W ${wingWord}`,
          lat: p1.lat,
          lon: p1.lon,
          extraAliases: [`cl${cfg.wing.toLowerCase()} 1${pad}`],
        },
        {
          code: `${cfg.sqPrefix} 2${pad}`,
          num: `2${pad}`,
          corridor: `Eixo L ${wingWord}`,
          lat: p2.lat,
          lon: p2.lon,
          extraAliases: [`cl${cfg.wing.toLowerCase()} 2${pad}`],
        },
        {
          code: `${cfg.sqPrefix} 3${pad}`,
          num: `3${pad}`,
          corridor: `W3 ${wingWord}`,
          lat: p3.lat,
          lon: p3.lon,
          extraAliases: [`cl${cfg.wing.toLowerCase()} 3${pad}`, `w3 ${wingWord.toLowerCase()} 3${pad}`],
        },
        {
          code: `${cfg.sqPrefix} 4${pad}`,
          num: `4${pad}`,
          corridor: `L2 ${wingWord}`,
          lat: p4.lat,
          lon: p4.lon,
          extraAliases: [`cl${cfg.wing.toLowerCase()} 4${pad}`, `l2 ${wingWord.toLowerCase()} 4${pad}`],
        },
        {
          code: `SEP${cfg.wing} 5${pad}`,
          num: `5${pad}`,
          corridor: `W3 ${wingWord}`,
          lat: p3.lat - 0.1 * dLat,
          lon: p3.lon - 0.1 * dLon,
          extraAliases: [`w3 ${wingWord.toLowerCase()} 5${pad}`],
        },
        {
          code: `SGA${cfg.wing} 6${pad}`,
          num: `6${pad}`,
          corridor: `L2 ${wingWord}`,
          lat: p4.lat + 0.15 * dLat,
          lon: p4.lon + 0.15 * dLon,
          extraAliases: [`l2 ${wingWord.toLowerCase()} 6${pad}`],
        },
        {
          code: `SHCG${cfg.wing} 7${pad}`,
          num: `7${pad}`,
          corridor: `W3 / W4 ${wingWord}`,
          lat: p3.lat - 0.24 * dLat,
          lon: p3.lon - 0.24 * dLon,
          extraAliases: [`sep${cfg.wing.toLowerCase()} 7${pad}`, `hcg${cfg.wing.toLowerCase()} 7${pad}`, `shl${cfg.wing.toLowerCase()} 7${pad}`],
        },
        {
          code: `SGA${cfg.wing} 9${pad}`,
          num: `9${pad}`,
          corridor: `W5 ${wingWord}`,
          lat: p3.lat - 0.44 * dLat,
          lon: p3.lon - 0.44 * dLon,
          extraAliases: [`sep${cfg.wing.toLowerCase()} 9${pad}`, `w5 ${wingWord.toLowerCase()} 9${pad}`],
        },
      ];

      for (const item of entries) {
        seeds.push({
          id: `${item.code.toLowerCase().replace(/\s+/g, '-')}`,
          label: `${item.code} (${item.num} ${wingWord})`,
          subtitle: `${cfg.wingName} · ${item.corridor}`,
          aliases: [
            item.code.toLowerCase(),
            `${item.num} ${wingWord.toLowerCase()}`,
            `quadra ${item.num} ${wingWord.toLowerCase()}`,
            ...item.extraAliases,
          ],
          lat: Math.round(item.lat * 100000) / 100000,
          lon: Math.round(item.lon * 100000) / 100000,
        });
      }
    }
  }

  return seeds;
}
