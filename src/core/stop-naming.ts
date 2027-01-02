const REF_LAT_RAD = (-15.79 * Math.PI) / 180;
const METERS_PER_DEG_LAT = 110_540;
const METERS_PER_DEG_LON = 111_320 * Math.cos(REF_LAT_RAD);

interface CorridorAxis {
  readonly corridorLabel: string;
  readonly quadraPrefix: string;
  /** Anchor [lat, lon] at quadra 02 */
  readonly p02: readonly [number, number];
  /** Anchor [lat, lon] at quadra 06 */
  readonly p06: readonly [number, number];
  /** Anchor [lat, lon] at quadra 11 */
  readonly p11: readonly [number, number];
  /** Anchor [lat, lon] at quadra 16 */
  readonly p16: readonly [number, number];
  readonly minLat: number;
  readonly maxLat: number;
  readonly maxLateralMeters: number;
  readonly quadraNotes?: Readonly<Record<number, string>>;
}

/**
 * Geometric axes of Lúcio Costa's 8 superquadra corridors in Asa Norte and Asa Sul (bands 02..16).
 * Uses 4 verified curve anchors (02, 06, 11, 16) so curved avenues (L2 Norte/Sul, Eixos, W3) have <8m sagitta.
 */
const SUPERQUADRA_CORRIDORS: readonly CorridorAxis[] = [
  {
    corridorLabel: 'L2 Norte',
    quadraPrefix: 'SQN 4',
    p02: [-15.7808, -47.874],
    p06: [-15.7681, -47.8753],
    p11: [-15.7515, -47.8806],
    p16: [-15.7359, -47.8857],
    minLat: -15.7826,
    maxLat: -15.7345,
    maxLateralMeters: 58,
    quadraNotes: {
      5: 'HUB',
      6: 'UnB',
      10: 'IFB',
    },
  },
  {
    corridorLabel: 'Eixo L Norte',
    quadraPrefix: 'SQN 2',
    p02: [-15.7858, -47.8799],
    p06: [-15.7686, -47.8817],
    p11: [-15.7528, -47.8864],
    p16: [-15.7374, -47.8909],
    minLat: -15.7872,
    maxLat: -15.736,
    maxLateralMeters: 46,
  },
  {
    corridorLabel: 'Eixo W Norte',
    quadraPrefix: 'SQN 1',
    p02: [-15.7815, -47.8815],
    p06: [-15.7689, -47.8831],
    p11: [-15.7533, -47.8878],
    p16: [-15.738, -47.8928],
    minLat: -15.7832,
    maxLat: -15.7365,
    maxLateralMeters: 46,
  },
  {
    corridorLabel: 'W3 Norte',
    quadraPrefix: 'SQN 3',
    p02: [-15.7809, -47.8877],
    p06: [-15.7692, -47.8893],
    p11: [-15.754, -47.8941],
    p16: [-15.7385, -47.8993],
    minLat: -15.7825,
    maxLat: -15.7376,
    maxLateralMeters: 52,
    quadraNotes: {
      7: 'UniCEUB',
      16: 'SHLN',
    },
  },
  {
    corridorLabel: 'W3 Sul',
    quadraPrefix: 'SQS 3',
    p02: [-15.8016, -47.8945],
    p06: [-15.8081, -47.9008],
    p11: [-15.8175, -47.9131],
    p16: [-15.8282, -47.9282],
    minLat: -15.8295,
    maxLat: -15.8007,
    maxLateralMeters: 52,
    quadraNotes: {
      4: 'UDF',
    },
  },
  {
    corridorLabel: 'Eixo W Sul',
    quadraPrefix: 'SQS 1',
    p02: [-15.8024, -47.8871],
    p06: [-15.8147, -47.8991],
    p11: [-15.8238, -47.9113],
    p16: [-15.8335, -47.925],
    minLat: -15.8348,
    maxLat: -15.802,
    maxLateralMeters: 44,
  },
  {
    corridorLabel: 'Eixo L Sul',
    quadraPrefix: 'SQS 2',
    p02: [-15.8029, -47.886],
    p06: [-15.8129, -47.8948],
    p11: [-15.8238, -47.909],
    p16: [-15.8332, -47.922],
    minLat: -15.8348,
    maxLat: -15.8022,
    maxLateralMeters: 44,
  },
  {
    corridorLabel: 'L2 Sul',
    quadraPrefix: 'SQS 4',
    p02: [-15.8078, -47.8822],
    p06: [-15.8186, -47.8926],
    p11: [-15.8293, -47.9068],
    p16: [-15.8396, -47.921],
    minLat: -15.8406,
    maxLat: -15.8066,
    maxLateralMeters: 56,
    quadraNotes: {
      6: 'HMIB / SGAS 608',
      13: 'Centro Clínico Sul',
    },
  },
] as const;

/**
 * Curated landmark & ministry names for Esplanada dos Ministérios, Eixo Monumental,
 * central sectors (SAUN/SAUS/SBN/SBS/SHN/SHS/SCN/SCS/SMHN/SMHS/SHLS/STN), UnB, and Noroeste/SMU
 * where SEMOB's raw `endereco` is either blank ("Brasília, CEP...") or bare ("N1", "S1", "L2 Norte").
 */
const STOP_LANDMARK_OVERRIDES: Readonly<Record<number, string>> = {
  // Esplanada dos Ministérios — Via S1 (Eastbound toward Congresso Nacional)
  2454: 'Via S1 · Biblioteca / Museu Nacional',
  8022: 'Via S1 · Catedral / Min. Esporte (Bloco A)',
  90004: 'Via S1 · Min. Mulheres / Igualdade Racial (Bloco C)',
  90005: 'Via S1 · Min. Ciência e Tecnologia (Bloco E)',
  8025: 'Via S1 · Ministério da Saúde (Bloco G)',
  8026: 'Via S1 · Palácio do Itamaraty (Bloco H)',
  8027: 'Via S1 · Congresso Nacional / Câmara',

  // Esplanada dos Ministérios — Via N1 (Westbound toward Rodoviária)
  8028: 'Via N1 Leste · Praça dos Três Poderes / L4',
  8977: 'Via N1 · Congresso Nacional / Planalto',
  8978: 'Via N1 · Min. Justiça / Comunicações (Bloco T/R)',
  8979: 'Via N1 · Min. Minas e Energia / Turismo (Bloco U)',
  8980: 'Via N1 · Ministério da Fazenda (Bloco P)',
  8981: 'Via N1 · Ministério da Defesa / Marinha (Bloco N)',
  8982: 'Via N1 · Ministério da Educação (Bloco L)',
  9016: 'Via N1 · Teatro Nacional / Rodoviária',

  // Eixo Monumental Oeste (Rodoviária <-> Torre <-> Estádio <-> Buriti <-> Memorial JK <-> Cruzeiro)
  8021: 'Via S1 · Setor Hoteleiro Sul',
  8984: 'Via N1 · Setor Hoteleiro Norte (Q. 2)',
  8985: 'Via N1 · Setor Hoteleiro Norte / Torre de TV',
  8020: 'Via S2 · Torre de TV / SRTVS',
  8986: 'Via N1 · Feira da Torre / SCN',
  8030: 'Via S1 · Centro de Convenções / Estádio',
  8987: 'Via N1 · Arena BRB Mané Garrincha / Planetário',
  8029: 'Via S1 · TJDFT / Palácio do Buriti',
  8988: 'Via N1 · Palácio do Buriti / TCDF',
  4145: 'Via S1 · CLDF / TRE-DF',
  8989: 'Via N1 · Memorial JK / Praça do Cruzeiro',
  4144: 'Via S1 · Praça do Cruzeiro / Memorial JK',
  8990: 'Via N1 · Catedral Militar Rainha da Paz',
  8991: 'Via N1 · SMU / Cruzeiro',
  9031: 'Via N1 · Cruzeiro Velho / Rodoferroviária',
  2984: 'Via S1 · Cruzeiro Velho / SMU',

  // Central L2 Norte / L2 Sul / SBN / SBS / SAUN / SAUS / Rodoviária approaches
  7104: 'L2 Norte · Min. Desenvolvimento (MDIC / Bloco J)',
  7105: 'L2 Norte · SAUN / Petrobras',
  7380: 'L2 Norte · SAUN / DNIT',
  7381: 'L2 Norte · SAUN / DNIT',
  7106: 'L2 Norte · SGAN 601 / SERPRO',
  8983: 'SBN Quadra 1 · Palácio da Agricultura',
  7224: 'Eixo L Norte · SBN Quadra 2',
  7217: 'Eixo W Norte · Setor Comercial Norte (SCN)',
  7216: 'Eixo W Norte · Hospital HRAN (SMHN)',
  7652: 'Eixo W Norte · Conjunto Nacional',
  7653: 'Eixo Rodoviário · Plataforma Inferior (SBS)',
  7654: 'Eixo L Central · Acesso Rodoviária',
  7655: 'Eixo Rodoviário · Acesso Sul Rodoviária',
  7656: 'Eixo Rodoviário · Acesso Oeste Rodoviária',
  7657: 'Eixo W Central · Acesso Rodoviária',
  9015: 'Eixo L Central · Setor Bancário Sul',
  7053: 'Eixo L Sul · Setor Bancário Sul (SBS)',
  7478: 'Setor Bancário Sul · SBS Quadra 2',
  7486: 'Eixo W Sul · Hospital de Base (SMHS)',
  9020: 'L2 Sul · Museu Nacional / Catedral (SAUS Q. 1)',
  1003: 'SAUS Quadra 1 · Tribunais / Autarquias Sul',
  1409: 'L2 Sul · SAUS Quadra 3 / CGU / INSS',
  7579: 'L2 Sul · SAUS Quadra 5 / SGAS 601',
  8992: 'L2 Sul · SAUS Quadra 5 / SGAS 601',
  8023: 'Via S2 Leste · Anexos dos Ministérios',
  8024: 'Via S2 Leste · Anexos dos Ministérios',

  // W3 Norte & W3 Sul Central / Hospitalar / Terminal approaches
  8976: 'W3 Norte · Brasília Shopping / SRTVN',
  8268: 'W3 Norte · Hospital HRAN / SMHN',
  8284: 'W3 Norte · Setor Hospitalar Norte (SHLN)',
  8285: 'W3 Norte · Setor Hospitalar Norte (SHLN)',
  9029: 'W3 Norte · SHLN / Final Asa Norte',
  9030: 'W3 Norte · SHLN / Final Asa Norte',
  8039: 'Setor Terminal Norte · Bombeiros / Boulevard',
  8040: 'Setor Terminal Norte · Boulevard Shopping',
  8041: 'Setor Terminal Norte · Acesso Terminal Asa Norte',
  7148: 'W3 Sul · Pátio Brasil / Setor Comercial Sul',
  7149: 'W3 Sul · Pátio Brasil / Setor Comercial Sul',
  7147: 'W3 Sul · Setor de Rádio e TV Sul (SRTVS)',
  7150: 'W3 Sul · Hospital Sarah / SMHS',
  7146: 'W3 Sul · SRTVS / Quadra 701 Sul',
  7124: 'W3 Sul, SQS 315 · Hospital Santa Lúcia (SHLS 716)',
  7127: 'W3 Sul, SQS 315 · Hospital Santa Lúcia (SHLS 716)',
  7123: 'W3 Sul, SQS 315 · Setor Hospitalar Sul (SHLS 716)',
  8252: 'W3 Sul, SQS 316 · Setor Hospitalar Sul (SHLS 716)',
  9035: 'W3 Sul · Acesso Terminal Asa Sul (716 Sul)',
  9168: 'W3 Sul · Chegada Terminal Asa Sul',
  9011: 'Via L2/L4 Sul · Acesso Terminal Asa Sul (SQS 416)',
  9012: 'Via L2/L4 Sul · Saída Terminal Asa Sul (SQS 416)',

  // UnB Campus Darcy Ribeiro stops with blank raw addresses
  6970: 'UnB · Campus Darcy Ribeiro (ICC Sul / Reitoria)',
  6971: 'UnB · Campus Darcy Ribeiro (ICC Sul / Reitoria)',
  6987: 'UnB · Via L3 Norte (SQN 406 / Gleba A)',
  6988: 'UnB · Via L3 Norte (SQN 406 / Gleba A)',
  6972: 'UnB · Via L3 Norte (SQN 408 / ICC Norte)',
  6973: 'UnB · Via L3 Norte (SQN 408 / ICC Norte)',
  7379: 'Via L3 Norte · SQN 402 / UnB Sul',

  // Setor Noroeste & SMU stops with blank raw addresses
  2571: 'Setor Noroeste · SQNW 102 / Parque Burle Marx',
  8031: 'Setor Noroeste · CLNW 2/3 (W7 Norte)',
  8032: 'Setor Noroeste · CLNW 4/5',
  8033: 'Setor Noroeste · CLNW 10/11 (Comercial 503)',
  8034: 'Setor Noroeste · SQNW 303 / W9 Norte',
  8035: 'Setor Noroeste · SQNW 103',
  8036: 'Setor Noroeste · SQNW 103 (W7 Norte)',
  7574: 'Setor Noroeste · SQNW 109 (W7 Norte)',
  7336: 'Setor Militar Urbano · QRO / SMU',
  7338: 'Setor Militar Urbano · Praça dos Cristais',
  7345: 'EPAA · Setor Militar Urbano (Acesso Leste)',
  7348: 'EPAA · Setor Militar Urbano (Acesso Leste)',
  7350: 'EPAA · Setor Militar Urbano (Acesso Norte)',
  7351: 'EPAA · Setor Militar Urbano (Acesso Norte)',
  7663: 'L2 Norte, SQN 408/409 (SGAN 608)',

  // Aeroporto de Brasília (EPAR — Lago Sul)
  7969: 'EPAR · Aeroporto (Acesso / Posto)',
  7970: 'EPAR · Aeroporto (Estacionamento / Balão)',
  7972: 'EPAR · Aeroporto (Saída Norte / Hangares)',
  7973: 'EPAR · Aeroporto (Saída / Viaduto)',
  7974: 'EPAR · Aeroporto (Retorno / Eixo Sul)',
};

function projectOntoCorridor(
  lat: number,
  lon: number,
  axis: CorridorAxis,
): { quadraIndex: number; lateralMeters: number } | null {
  if (lat < axis.minLat || lat > axis.maxLat) return null;

  const px = lon * METERS_PER_DEG_LON;
  const py = lat * METERS_PER_DEG_LAT;

  const segments = [
    { a: axis.p02, b: axis.p06, qStart: 2, qSpan: 4 },
    { a: axis.p06, b: axis.p11, qStart: 6, qSpan: 5 },
    { a: axis.p11, b: axis.p16, qStart: 11, qSpan: 5 },
  ] as const;

  let bestDist = Infinity;
  let bestQuadra = 2;

  for (const seg of segments) {
    const x1 = seg.a[1] * METERS_PER_DEG_LON;
    const y1 = seg.a[0] * METERS_PER_DEG_LAT;
    const x2 = seg.b[1] * METERS_PER_DEG_LON;
    const y2 = seg.b[0] * METERS_PER_DEG_LAT;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-4) continue;

    const rawT = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    const clampedT = Math.max(0, Math.min(1, rawT));
    const dist = Math.hypot(px - (x1 + clampedT * dx), py - (y1 + clampedT * dy));

    if (dist < bestDist) {
      bestDist = dist;
      bestQuadra = Math.max(2, Math.min(16, Math.round(seg.qStart + clampedT * seg.qSpan)));
    }
  }

  if (bestDist > axis.maxLateralMeters) return null;
  return { quadraIndex: bestQuadra, lateralMeters: bestDist };
}

function cleanRawSemobAddress(rawAddress: string | null | undefined): string {
  const trimmed = (rawAddress ?? '').trim();
  if (!trimmed) return '';

  const cleaned = trimmed
    .replace(/\(\s*essa parada[^)]*\)/gi, '')
    .replace(/,?\s*CEP:\s*\d{5}-?\d{3}/gi, '')
    .replace(/,?\s*Bras[íi]lia\s*$/gi, '')
    .replace(/\bCiclovia\s+(L2\s+(?:Norte|Sul))\b/gi, '$1')
    .replace(/\bExio\b/gi, 'Eixo')
    .replace(/\bVla\s+W7\b/gi, 'Via W7 Norte (Noroeste)')
    .replace(/\s{2,}/g, ' ')
    .replace(/^,\s*|,\s*$/g, '')
    .trim();

  // Deduplicate identical comma-separated parts (e.g. "SQS 105, SQS 105")
  const parts = cleaned
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const uniqueParts: string[] = [];
  for (const part of parts) {
    if (!uniqueParts.some((u) => u.toLowerCase() === part.toLowerCase())) {
      uniqueParts.push(part);
    }
  }
  return uniqueParts.join(', ');
}

function enrichGenericRoadName(cleaned: string, lat: number, lon: number): string {
  // Disambiguate generic highway names using nearby Asa Norte / Asa Sul band coordinates
  if (/^Estrada Parque Abastecimento e Armazenagem$/i.test(cleaned)) {
    const band = Math.max(2, Math.min(16, Math.round(2 + (lat - -15.783) / 0.0031)));
    return `EPAA · Altura ${700 + band} Norte / SIA`;
  }
  if (/^Estrada Parque Pol[íi]cia Militar$/i.test(cleaned)) {
    return lat < -15.825 ? 'Setor Policial Sul · Acesso Terminal Asa Sul' : 'Setor Policial Sul (ESPM)';
  }
  if (/^Estrada Parque Ind[úu]stria e Abastecimento$/i.test(cleaned)) {
    const band = Math.max(2, Math.min(16, Math.round(2 + (lat - -15.783) / 0.0031)));
    return `EPIA Norte · Altura ${band}00 Norte`;
  }
  if (/^Estrada Parque das Na[çc][õo]es$/i.test(cleaned)) {
    if (lat > -15.775) {
      const band = Math.max(2, Math.min(16, Math.round(2 + (lat - -15.7808) / 0.0032)));
      return `Av. das Nações Norte · Altura SQN ${400 + band} / UnB`;
    }
    if (lon > -47.87) {
      return 'Av. das Nações · Setor de Embaixadas / Clubes';
    }
    return 'Av. das Nações Sul · Vila Telebrasília';
  }
  if (/^Avenida Duque de Caxias$/i.test(cleaned)) {
    return 'Setor Militar Urbano · Av. Duque de Caxias';
  }
  if (/^Ciclovia do Noroeste,\s*HCGN 716$/i.test(cleaned) || /^Via W7 Norte \(Noroeste\)$/i.test(cleaned)) {
    const nwBand = Math.max(2, Math.min(15, Math.round(2 + (lat - -15.774) / 0.0028)));
    return `Setor Noroeste · Via W7 (SQNW ${100 + nwBand})`;
  }
  return cleaned;
}

/**
 * Resolves an accurate, non-repetitive, human-friendly display name for a Plano Piloto stop:
 * 1. Applies curated landmark/ministry overrides for Esplanada (N1/S1), Eixo Monumental, SAUN/SAUS, UnB, SHLS, Noroeste.
 * 2. Applies geometric projection onto Lúcio Costa's 8 superquadra corridors (W3, Eixo W, Eixo L, L2 Norte/Sul)
 *    so mislabeled SEMOB sequences (e.g. 6 stops in a row named "SQN 408" or 10 named "SQS 212") get their true quadra.
 * 3. Cleans raw SEMOB addresses and disambiguates generic parkway names by geographic band.
 */
export function resolvePlanoPilotoStopName(
  codParada: number,
  lat: number,
  lon: number,
  rawAddress: string | null | undefined,
): string {
  const override = STOP_LANDMARK_OVERRIDES[codParada];
  if (override) {
    return override;
  }

  // Match closest superquadra corridor geometrically
  let bestMatch: { axis: CorridorAxis; quadraIndex: number; lateralMeters: number } | null = null;
  for (const axis of SUPERQUADRA_CORRIDORS) {
    const hit = projectOntoCorridor(lat, lon, axis);
    if (hit && (!bestMatch || hit.lateralMeters < bestMatch.lateralMeters)) {
      bestMatch = { axis, quadraIndex: hit.quadraIndex, lateralMeters: hit.lateralMeters };
    }
  }

  if (bestMatch) {
    const pad = String(bestMatch.quadraIndex).padStart(2, '0');
    const note = bestMatch.axis.quadraNotes?.[bestMatch.quadraIndex];
    const base = `${bestMatch.axis.corridorLabel}, ${bestMatch.axis.quadraPrefix}${pad}`;
    return note ? `${base} (${note})` : base;
  }

  const cleaned = cleanRawSemobAddress(rawAddress);
  if (!cleaned) {
    return `Parada ${codParada}`;
  }

  return enrichGenericRoadName(cleaned, lat, lon);
}
