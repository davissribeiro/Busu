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

  // UnB Campus Darcy Ribeiro stops with blank or mislabeled raw addresses
  6970: 'UnB · Campus Darcy Ribeiro (ICC Sul / Reitoria)',
  6971: 'UnB · Campus Darcy Ribeiro (ICC Sul / Reitoria)',
  6987: 'UnB · Via L3 Norte (SQN 406 / Gleba A)',
  6988: 'UnB · Via L3 Norte (SQN 406 / Gleba A)',
  6972: 'UnB · Via L3 Norte (SQN 408 / ICC Norte)',
  6973: 'UnB · Via L3 Norte (SQN 408 / ICC Norte)',
  // SEMOB mislabeled #6994 as "SHIN QI 8 Conjunto 3" despite CEP 70910-900 and coords inside UnB (Asa Norte)
  6994: 'UnB · Via L3 Norte (Campus Darcy Ribeiro / ICC)',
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

  // Granja do Torto / PQEAT (RA Brasília — extremo norte)
  6816: 'Granja do Torto · Entrada Sul (Av. Central)',
  6817: 'Granja do Torto · Entrada Sul (Av. Central)',
  6818: 'Granja do Torto · Centro / Comércio',
  6819: 'Granja do Torto · Centro / Comércio',
  6820: 'Granja do Torto · Parque de Exposições (PQEAT Sul)',
  6821: 'Granja do Torto · Parque de Exposições (SR-A / PQEAT)',
  6822: 'Granja do Torto · Parque de Exposições (PQEAT Sul)',
  6823: 'Granja do Torto · Parque de Exposições (PQEAT Centro)',
  6824: 'Granja do Torto · Parque de Exposições (PQEAT Centro)',
  6825: 'Granja do Torto · Parque de Exposições (PQEAT Norte)',
  6826: 'Granja do Torto · Parque de Exposições (PQEAT Norte)',
  6827: 'Granja do Torto · Rua 5 (Acesso PQEAT)',
  6828: 'Granja do Torto · Acesso Norte (DF-007)',
  6829: 'EPIA Norte · Trevo Granja do Torto',
  6830: 'DF-007 · Acesso Granja do Torto',
  4377: 'EPIA Norte · Saída Norte / Torto',
  4959: 'DF-001 · Acesso Lago Oeste / Colorado',

  // Cruzeiro Velho (SRES) e Cruzeiro Novo (SHCES)
  3035: 'Cruzeiro Velho · SRES Quadra 2/4 (Via RE 1)',
  3036: 'Cruzeiro Velho · SRES Quadra 2/4 (Via RE 1)',
  3034: 'Cruzeiro Velho · SRES Quadra 4/6 (Via RE 1)',
  3039: 'Cruzeiro Velho · SRES Quadra 4/6 (Via RE 1)',
  3040: 'Cruzeiro Velho · SRES Quadra 6/8 (Via RE 3)',
  3037: 'Cruzeiro Velho · SRES Quadra 8/10 (Via RE 1)',
  3038: 'Cruzeiro Velho · SRES Quadra 8/10 (Via RE 1)',
  3033: 'Cruzeiro Velho · Centro (SRES Quadra 10)',
  3019: 'Cruzeiro Velho · SRES Quadra 12 (Via RE 1)',
  3018: 'Cruzeiro Novo · SHCES Quadra 101/301 (Via RE 1)',
  3020: 'Cruzeiro Novo · SHCES Quadra 301/501 (Via RE 1)',
  3017: 'Cruzeiro Novo · SHCES Quadra 301/501 (Via RE 1)',
  3021: 'Cruzeiro Novo · SHCES Quadra 501/701 (Via RE 1)',
  3016: 'Cruzeiro Novo · SHCES Quadra 901 (Via RE 1)',
  2993: 'Cruzeiro Novo · SHCES Quadra 401/601 (Via HCE)',
  3000: 'Cruzeiro Novo · SHCES Quadra 601/801 (Via HCE)',
  3007: 'Cruzeiro Novo · SHCES Quadra 601/801 (Via HCE)',
  3005: 'Cruzeiro Novo · SHCES Quadra 1001/1201 (Via HCE)',
  3043: 'Cruzeiro Novo · SHCES Quadra 1001/1201 (Via HCE)',
  2988: 'Cruzeiro / Sudoeste · EPCB (QRSW 8 / Cruzeiro Velho)',
  3041: 'Cruzeiro / Sudoeste · EPCB (QRSW 6 / Cruzeiro Novo)',
  3044: 'Cruzeiro Novo · EPCB (SHCES Quadra 301/501)',
  2949: 'Cruzeiro Novo · Via HCE Dois (Feira do Cruzeiro / SHCES 801)',
  2961: 'EPIA · Altura Cruzeiro Novo / SIA Norte',
  2960: 'EPIA · Altura Cruzeiro Novo / Octogonal',

  // Sudoeste, Octogonal (AOS) e SIG
  4124: 'Sudoeste · QRSW 7/8 (Via Sudoeste)',
  4143: 'Sudoeste · QMSW / Acesso Eixo Monumental',
  4123: 'Sudoeste · QRSW 5/6 (Rua N)',
  4106: 'Sudoeste / SIG · Rua A (QMSW 4)',
  4515: 'Sudoeste / SIG · Rua A (QMSW 4)',
  4122: 'Sudoeste · EPCB (QRSW 6)',
  4121: 'Sudoeste · QRSW 2/3 (Rua N)',
  4126: 'Sudoeste · 4ª Avenida (QRSW 5 / CLSW 301)',
  4142: 'Sudoeste · 4ª Avenida (SQSW 302)',
  4514: 'Sudoeste · 3ª Avenida (SQSW 300 / QMSW)',
  4516: 'Sudoeste · 3ª Avenida (SQSW 300 / QMSW)',
  4513: 'Sudoeste · 3ª Avenida (CLSW 100 / SQSW 301)',
  4107: 'Sudoeste · Rua C (CLSW 100 / SQSW 300)',
  3496: 'Sudoeste · 1ª Avenida (QMSW / SIG)',
  4108: 'Sudoeste · 1ª Avenida (QMSW / SIG)',
  3494: 'Sudoeste · 1ª Avenida (SQSW 300 Bloco O/P)',
  3495: 'Sudoeste · 1ª Avenida (SQSW 300 / CLSW 100)',
  3492: 'Sudoeste · 1ª Avenida (CLSW 101 / SQSW 101)',
  3493: 'Sudoeste · 1ª Avenida (CLSW 101 / SQSW 101)',
  3490: 'Sudoeste · 1ª Avenida (CLSW 102/302)',
  3491: 'Sudoeste · 1ª Avenida (CLSW 102/302)',
  3488: 'Sudoeste · 1ª Avenida (CLSW 303 / SQSW 103)',
  3487: 'Sudoeste · 1ª Avenida (CLSW 304 / SQSW 104)',
  3486: 'Sudoeste · 1ª Avenida (CLSW 304 / SQSW 104)',
  4519: 'Sudoeste · 1ª Avenida (SQSW 105 / CLSW 105)',
  4520: 'Sudoeste · 1ª Avenida (SQSW 105 / CLSW 105)',
  4111: 'Cruzeiro / Sudoeste · EPCB (Administração / CLSW 504)',
  4110: 'Cruzeiro / Sudoeste · EPCB (Terminal do Cruzeiro)',
  4139: 'Sudoeste · CLSW 504 (Próximo ao Terminal Cruzeiro)',
  4140: 'Sudoeste · CLSW 504 (Próximo ao Terminal Cruzeiro)',
  4109: 'Sudoeste · EPCB (SQSW 304 / 305)',
  3459: 'EPIG · Acesso Parque da Cidade / SIG',
  3478: 'EPIG · SIG Quadra 1/2 (Parque da Cidade)',
  3479: 'EPIG · SIG Quadra 1/2 (Parque da Cidade)',
  3480: 'SIG Quadra 8 · Acesso Sudoeste',
  3481: 'SIG Quadra 8 · Acesso Sudoeste',
  3482: 'EPIG · Altura CLSW 101 / Parque da Cidade',
  3483: 'EPIG · Altura SQSW 103 / Parque da Cidade',
  3485: 'EPIG · ICMBio / Altura SQSW 104',
  4518: 'EPIG · Altura SQSW 105 / Octogonal',
  9032: 'EPIG · Acesso Octogonal / Sudoeste',
  9040: 'EPIG · Acesso Octogonal / Sudoeste',
  4522: 'Octogonal · Via HCE Dois (Terraço Shopping / AOS 2/8)',
  5016: 'Octogonal · AOS 1/4 (Via HCE Um)',
  5027: 'Octogonal · AOS 4/5 (Via HCE Um)',
  5017: 'Octogonal · AOS 4/5 (Via HCE Um)',
  5026: 'Octogonal · AOS 6 (Via HCE Um / EPIG)',
  5025: 'Octogonal · AOS 6 (Via HCE Um / EPIG)',
  5024: 'Octogonal · AOS 6/7 (Via HCE Um Oeste)',
  5020: 'Octogonal · AOS 7/8 (Via HCE Um / Acesso EPIA)',
  5023: 'Octogonal · AOS 7/8 (Via HCE Um / Acesso EPIA)',
  4972: 'Octogonal · Acesso EPIA / AOS 7',
  5021: 'Octogonal · AOS 8 (Via HCE Um / Terraço Shopping)',

  // Lago Norte (CA, Iguatemi, Península Norte, Hospital Sarah, Colorado)
  2284: 'Lago Norte · CA 05 (Centro de Atividades)',
  2285: 'Lago Norte · CA 07 (Próximo ao Iguatemi)',
  2286: 'Lago Norte · CA 01 / Shopping Iguatemi',
  2281: 'Lago Norte · Shopping Iguatemi (EPPR / CA)',
  2277: 'Lago Norte · Entrada Península (CA 01 / Iguatemi)',
  2672: 'Lago Norte · Ponte do Bragueto / SHIN QI 2',
  2301: 'Lago Norte · Ponte do Bragueto / SHIN QI 2',
  2303: 'Lago Norte · Ponte do Bragueto / SHIN QI 2',
  2304: 'Lago Norte · SHIN QI 2 Conjunto 3',
  2266: 'Lago Norte · EPPN (SHIN QI 1 / QI 2)',
  2267: 'Lago Norte · EPPN (SHIN QI 2 / CA)',
  8960: 'Lago Norte · EPPN (SHIN QI 2 / CA)',
  2268: 'Lago Norte · EPPN (SHIN QI 3 / QI 4)',
  2269: 'Lago Norte · EPPN (SHIN QI 3 / QI 4)',
  8959: 'Lago Norte · EPPN (SHIN QI 5 / QI 6)',
  2270: 'Lago Norte · EPPN (SHIN QI 5 / QI 6)',
  8958: 'Lago Norte · EPPN (SHIN QI 7 / QI 8)',
  2271: 'Lago Norte · EPPN (SHIN QI 7 / QI 8)',
  8957: 'Lago Norte · EPPN (SHIN QI 8 / QI 9)',
  2272: 'Lago Norte · EPPN (SHIN QI 8 / QI 9)',
  8956: 'Lago Norte · EPPN (SHIN QI 9 / QI 10)',
  2273: 'Lago Norte · EPPN (SHIN QI 9 / QI 10)',
  8955: 'Lago Norte · EPPN (SHIN QI 10 / QI 11)',
  8953: 'Lago Norte · EPPN (SHIN QI 11 / QI 12)',
  9025: 'Lago Norte · EPPN (SHIN QI 11 / QI 12)',
  8952: 'Lago Norte · EPPN (SHIN QI 12 / QI 13)',
  2274: 'Lago Norte · EPPN (SHIN QI 12 / QI 13)',
  2276: 'Lago Norte · EPPN (SHIN QI 12 / QI 13)',
  8949: 'Lago Norte · EPPN (SHIN QI 13 / QI 14)',
  9026: 'Lago Norte · EPPN (SHIN QI 14 / QI 15)',
  9027: 'Lago Norte · EPPN (SHIN QI 14 / QI 15)',
  8944: 'Lago Norte · EPPN (SHIN QI 15 / QI 16)',
  2275: 'Lago Norte · EPPN (SHIN QI 16 / Acesso Sarah)',
  8946: 'Hospital Sarah Lago Norte (Península Norte)',
  8947: 'Hospital Sarah Lago Norte (Península Norte)',
  2666: 'Lago Norte · EPPR (Acesso Taquari)',
  2621: 'Lago Norte · EPPR (Acesso Barragem do Paranoá)',
  2675: 'Lago Norte · DF-007 / Trevo do Torto',
  4421: 'Lago Norte · Balão do Colorado (DF-150 / DF-001)',
  4415: 'EPIA Norte · Balão do Colorado',
  4414: 'EPIA Norte · Trevo do Colorado',
  4410: 'EPIA Norte · Saída Norte / Lago Norte',
  5544: 'DF-001 · Lago Norte / Acesso Colorado',
  5539: 'DF-001 · Lago Norte / Taquari Norte',

  // Aeroporto de Brasília (EPAR — Lago Sul) e pontos-chave do Lago Sul
  7969: 'EPAR · Aeroporto (Acesso / Posto)',
  7970: 'EPAR · Aeroporto (Estacionamento / Balão)',
  7972: 'EPAR · Aeroporto (Saída Norte / Hangares)',
  7973: 'EPAR · Aeroporto (Saída / Viaduto)',
  7974: 'EPAR · Aeroporto (Retorno / Eixo Sul)',
  7983: 'Lago Sul · Shopping Gilberto Salomão (SHIS QI 5)',

  // SIA, SAAN, STRC e SOF Sul (anomalias de CEP/RA e pontos sem descrição)
  6639: 'EPIA Norte · Acesso SAAN / Posto',
  // SEMOB mislabeled SAAN stops (CEP 70632-*) as "SOF SUL Quadra 3/5"
  6831: 'SAAN · Quadra 3 Norte (Acesso EPIA)',
  7460: 'SAAN · Quadra 3 Centro',
  2674: 'SAAN · Quadra 3 Sul',
  2668: 'SAAN · Quadra 3 Sul (Acesso EPIA)',
  // Unnamed SAAN stops (CEP 70632-100 / 70632-300)
  6650: 'SAAN · Quadra 1 Norte (Terminal SAAN)',
  6642: 'SAAN · Quadra 3 Norte',
  6847: 'SAAN · Quadra 1 (Terminal SAAN)',
  7247: 'SAAN · Quadra 1/2 Norte',
  6653: 'SAAN · Quadra 1/2 (Centro)',
  6645: 'SAAN · Quadra 2/3 (Centro)',
  7470: 'SAAN · Quadra 3 (Centro)',
  7257: 'SAAN · Quadra 2/3 (Centro)',
  6654: 'SAAN · Quadra 2 (Meio)',
  6664: 'SAAN · Quadra 1 (Meio)',
  2677: 'SAAN · Quadra 3 (Meio)',
  6626: 'SAAN · Quadra 2 (Meio)',
  6659: 'SAAN · Quadra 1 (Sul)',
  7250: 'SAAN · Quadra 2 (Sul)',
  6655: 'SAAN · Quadra 2 (Sul)',
  6646: 'SAAN · Quadra 2/3 (Sul)',
  6658: 'SAAN · Quadra 1 (Sul)',
  6656: 'SAAN · Quadra 2 (Acesso Sul)',
  7260: 'SAAN · Quadra 2/3 (Acesso Sul)',
  6629: 'SAAN · Quadra 2 (Entrada Sul)',
  6657: 'SAAN · Quadra 1 (Entrada Sul)',
  // SIA Norte / Setor de Cargas (Rua L — CEP 70631-035)
  6612: 'SIA Norte · Rua L / Setor de Cargas (Norte)',
  6616: 'SIA Norte · Rua L / Setor de Cargas (Norte)',
  6615: 'SIA Norte · Rua L / Setor de Cargas (Centro)',
  6614: 'SIA Norte · Rua L / Setor de Cargas (Centro)',
  6613: 'SIA Norte · Rua L / Setor de Cargas (Sul)',
  // SIA Trechos 1–4 / Feira dos Importados sem endereço na SEMOB
  3235: 'SIA · Trecho 1 / Acesso EPIA (Travessa 8)',
  3236: 'SIA · Trecho 1 / Travessa 8',
  3238: 'SIA · Trecho 2 / Travessa 6',
  3239: 'SIA · Trecho 3 / Feira dos Importados',
  // SOF Sul / SIA Sul / SGCV (mislabeled "IA SP" or bare "Guará" inside RA SIA)
  1346: 'SIA Sul · Acesso EPTG / SOF Sul (Norte)',
  1355: 'SIA Sul · Acesso SOF Sul (Centro)',
  1356: 'SIA Sul · Secretaria de Educação (SOF Sul)',
  1357: 'SIA Sul · Acesso SOF Sul (Sul)',
  1368: 'SOF Sul · Quadra 1/2',
  1369: 'SOF Sul · Quadra 1/2',
  1370: 'SOF Sul · Quadra 3/4',
  1371: 'SOF Sul · Quadra 3/4',
  1372: 'SOF Sul · Quadra 5/6',
  1373: 'SOF Sul · Quadra 5/6',
  1445: 'SOF Sul · Quadra 7/8 (Acesso ParkShopping)',
  1449: 'SOF Sul · Quadra 7/8 (Acesso ParkShopping)',
  1456: 'EPIA Sul · Acesso SOF Sul / ParkShopping',
  1480: 'EPIA Sul · Altura SOF Sul / SGCV',
  1484: 'EPIA Sul · Altura SIA / Octogonal',
};

/**
 * Stop IDs whose raw SEMOB `endereco` carries a wrong region/neighborhood name
 * (e.g. #6994 labeled "SHIN QI 8" while inside UnB/Asa Norte; SAAN stops labeled "SOF SUL";
 * SIA stops labeled "Guará"). Excluded from raw-address search token concatenation.
 */
const MISLABELED_SEMOB_STOP_IDS = new Set<number>([
  6994, // UnB mislabeled as SHIN QI 8
  6831, 7460, 2674, 2668, // SAAN mislabeled as SOF SUL
  1368, 1369, 1370, 1371, 1372, 1373, 1445, 1449, 1456, 1480, 1451, 1448, // SIA/SOF Sul labeled as Guará
]);

export function isMislabeledSemobStop(codParada: number): boolean {
  return MISLABELED_SEMOB_STOP_IDS.has(codParada);
}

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

function resolveEpdbLagoSulName(lat: number, lon: number): string {
  if (lon < -47.926) return 'Lago Sul · EPDB (Acesso Aeroporto / QI 1)';
  if (lon < -47.9205) return 'Lago Sul · EPDB (SHIS QI 1 / QI 3)';
  if (lon < -47.914) return 'Lago Sul · EPDB (SHIS QI 3)';
  if (lon < -47.905) return 'Lago Sul · EPDB (SHIS QI 3 / QI 5)';
  if (lon < -47.898) return 'Lago Sul · EPDB (SHIS QI 5 / Gilberto Salomão)';
  if (lon < -47.887) return 'Lago Sul · EPDB (SHIS QI 7 / Ponte das Garças)';
  if (lon < -47.879) return 'Lago Sul · EPDB (SHIS QI 7 / QI 9)';
  if (lat > -15.833 && lon < -47.872) return 'Lago Sul · EPDB (SHIS QI 9 / Acesso Pontão)';
  if (lat > -15.836 && lon < -47.866) return 'Lago Sul · EPDB (SHIS QI 9 / QI 11)';
  if (lat > -15.842 && lon < -47.866) return 'Lago Sul · EPDB (SHIS QI 11 / Hospital Brasília)';
  if (lat > -15.848 && lon < -47.866) return 'Lago Sul · EPDB (SHIS QI 13 / Adm. Lago Sul)';
  if (lat > -15.854 && lon < -47.866) return 'Lago Sul · EPDB (SHIS QI 15)';
  if (lon < -47.864) return 'Lago Sul · EPDB (SHIS QI 17)';
  if (lat < -15.854 && lon < -47.855) return 'Lago Sul · EPDB (SHIS QI 19)';
  if (lat < -15.848 && lon < -47.854) return 'Lago Sul · EPDB (SHIS QI 21)';
  if (lon < -47.853) return 'Lago Sul · EPDB (SHIS QI 21 / Acesso Ponte JK)';
  if (lon < -47.848) return 'Lago Sul · EPDB (SHIS QI 23 / Ponte JK)';
  if (lon < -47.844) return 'Lago Sul · EPDB (SHIS QI 23 / QI 25)';
  if (lon < -47.839) return 'Lago Sul · EPDB (SHIS QI 25)';
  if (lon < -47.835) return 'Lago Sul · EPDB (SHIS QI 25 / QI 27)';
  if (lon < -47.831) return 'Lago Sul · EPDB (SHIS QI 27)';
  if (lon < -47.825) return 'Lago Sul · EPDB (SHIS QI 27 / QI 29)';
  if (lon < -47.816) return 'Lago Sul · EPDB (SHIS QI 28 / QI 29)';
  if (lon < -47.808) return 'Lago Sul · EPDB (Acesso Jardim Botânico / QI 29)';
  if (lat < -15.822) return 'Lago Sul · EPDB (SHIS QL 26)';
  if (lat < -15.815) return 'Lago Sul · EPDB (SHIS QL 28)';
  if (lat < -15.811) return 'Lago Sul · EPDB (Barragem do Paranoá Sul)';
  return 'Lago Sul · EPDB (Acesso Barragem do Paranoá)';
}

function resolveEpprLagoNorteName(lat: number, lon: number): string {
  if (lon < -47.875) return 'Lago Norte · EPPR (Varjão / CA)';
  if (lon < -47.864) return 'Lago Norte · EPPR (Entrada Taquari)';
  if (lon < -47.855) return 'Lago Norte · EPPR (Taquari Trecho 1)';
  if (lon < -47.848) return 'Lago Norte · EPPR (Taquari Trecho 2)';
  if (lon < -47.842) return 'Lago Norte · EPPR (Acesso MI / Taquari)';
  if (lon < -47.838) return 'Lago Norte · EPPR (Mansões do Lago / MI)';
  if (lon < -47.834) return 'Lago Norte · EPPR (MI Trecho 2)';
  if (lon < -47.828) return 'Lago Norte · EPPR (MI / SMLN)';
  if (lon < -47.821) return 'Lago Norte · EPPR (SMLN / Acesso Paranoá)';
  if (lon < -47.816) return 'Lago Norte · EPPR (Mirante do Lago)';
  if (lat < -15.782) return 'Lago Norte · EPPR (Ponte / Barragem Paranoá)';
  if (lon > -47.795) return 'Lago Norte · EPPR (Saída Barragem Paranoá)';
  if (lat < -15.774) return 'Lago Norte · EPPR (Barragem do Paranoá Norte)';
  if (lat < -15.766) return 'Lago Norte · EPPR (Acesso Barragem / Paranoá)';
  if (lat < -15.758) return 'Lago Norte · EPPR (Descida Paranoá)';
  return 'Lago Norte · EPPR (SMLN / Mirante)';
}

function resolveSiaTrechoSector(lon: number): string {
  if (lon > -47.9545) return 'Leste / EPIA';
  if (lon > -47.9595) return 'Centro / Feira dos Importados';
  if (lon > -47.9645) return 'Centro-Oeste';
  return 'Oeste / STRC';
}

function enrichGenericRoadName(
  cleaned: string,
  lat: number,
  lon: number,
  raUpper?: string,
): string {
  // Disambiguate generic parkways & repeated arterial names by real coordinates
  if (/^Estrada Parque Abastecimento e Armazenagem$/i.test(cleaned)) {
    if (lon < -47.945) {
      return lon < -47.96 ? 'EPAA · SIA / Acesso STRC Oeste' : 'EPAA · SIA / Acesso Setor de Cargas';
    }
    const band = Math.max(2, Math.min(16, Math.round(2 + (lat - -15.783) / 0.0031)));
    return `EPAA · Altura ${700 + band} Norte / SIA`;
  }
  if (/^Estrada Parque Pol[íi]cia Militar$/i.test(cleaned)) {
    return lat < -15.825 ? 'Setor Policial Sul · Acesso Terminal Asa Sul' : 'Setor Policial Sul (ESPM)';
  }
  if (/^Estrada Parque Ind[úu]stria e Abastecimento$/i.test(cleaned)) {
    if (lat < -15.785) {
      return lat < -15.81
        ? 'EPIA Sul · Altura SIA / SOF Sul'
        : 'EPIA · Altura Cruzeiro / SIA';
    }
    if (lat > -15.71) {
      return 'EPIA Norte · Saída Norte / Colorado';
    }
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
  if (/^Estrada Parque Dom Bosco$/i.test(cleaned)) {
    return resolveEpdbLagoSulName(lat, lon);
  }
  if (/^Estrada Parque Cabe[çc]a do Veado,\s*SMDB Conjunto\s*(\d+)$/i.test(cleaned)) {
    const conj = cleaned.match(/Conjunto\s*(\d+)/i)?.[1] ?? '';
    if (conj === '21') {
      if (lon < -47.83) return 'Lago Sul · EPCV (SMDB Conj. 21 Oeste)';
      if (lon < -47.826) return 'Lago Sul · EPCV (SMDB Conj. 21 Centro)';
      return 'Lago Sul · EPCV (SMDB Conj. 21 / DF-001)';
    }
    if (conj === '19') {
      return lat < -15.849
        ? 'Lago Sul · EPCV (SMDB Conj. 19 Sul)'
        : 'Lago Sul · EPCV (SMDB Conj. 19 Norte)';
    }
    return `Lago Sul · EPCV (SMDB Conj. ${conj})`;
  }
  if (/^Estrada Parque Pen[íi]nsula Norte$/i.test(cleaned)) {
    const qi = Math.max(1, Math.min(16, Math.round(1 + ((lon - -47.892) / 0.059) * 15)));
    return `Lago Norte · EPPN (SHIN QI ${qi})`;
  }
  if (/^Estrada Parque Parano[áa]$/i.test(cleaned)) {
    return resolveEpprLagoNorteName(lat, lon);
  }
  if (/^Estrada Parque Torto$/i.test(cleaned)) {
    if (lat < -15.723) return 'Lago Norte · Estrada Parque Torto (Sul / Bragueto)';
    if (lat < -15.719) return 'Lago Norte · Estrada Parque Torto (Centro)';
    return 'Lago Norte · Estrada Parque Torto (Acesso Granja do Torto)';
  }
  if (/^Estrada Parque Contorno$/i.test(cleaned)) {
    if (lat > -15.75) {
      if (lon < -47.828) return 'DF-001 · Lago Norte / Acesso Colorado';
      if (lon < -47.821) return 'DF-001 · Lago Norte / Taquari Norte';
      if (lon < -47.816) return 'DF-001 · Lago Norte / Taquari Centro';
      return 'DF-001 · Lago Norte / Acesso Paranoá';
    }
    if (lat > -15.82) return 'DF-001 · Barragem do Paranoá / Lago Sul';
    if (lat > -15.854) return 'DF-001 · Lago Sul / Acesso Jardim Botânico Norte';
    if (lat > -15.862) return 'DF-001 · Lago Sul / Jardim Botânico (QI 29)';
    if (lat > -15.868) return 'DF-001 · Lago Sul / SMDB (Norte)';
    if (lat > -15.871) return 'DF-001 · Lago Sul / SMDB (Centro)';
    if (lat > -15.877) return 'DF-001 · Lago Sul / SMDB (Sul)';
    return 'DF-001 · Lago Sul / Acesso São Sebastião';
  }
  if (/^Estrada Parque Ceil[âa]ndia$/i.test(cleaned)) {
    return lon > -47.96
      ? 'Via Estrutural (EPCL) · Acesso SIA / Cruzeiro'
      : 'Via Estrutural (EPCL) · Altura STRC / SIA';
  }
  if (/^SIA Trecho\s*(\d+)$/i.test(cleaned)) {
    const trecho = cleaned.match(/(\d+)/)?.[1] ?? '';
    return `SIA · Trecho ${trecho} (${resolveSiaTrechoSector(lon)})`;
  }
  if (/^Via 1A 4$/i.test(cleaned)) {
    return `SIA · Via 1A-4 / Trecho 17 (${resolveSiaTrechoSector(lon)})`;
  }
  if (/^SAAN Quadra\s*(\d+)$/i.test(cleaned)) {
    const q = cleaned.match(/(\d+)/)?.[1] ?? '';
    const band = lat > -15.76 ? 'Norte' : lat > -15.765 ? 'Centro' : 'Sul';
    return `SAAN · Quadra ${q} (${band})`;
  }
  if (/^STRC Trecho\s*(\d+)\s*Conjunto\s*([A-Z])$/i.test(cleaned)) {
    const m = cleaned.match(/Trecho\s*(\d+)\s*Conjunto\s*([A-Z])/i);
    if (m) {
      const side = lon < -47.986 ? 'Oeste' : lon < -47.982 ? 'Centro' : 'Leste';
      return `STRC · Trecho ${m[1]} Conj. ${m[2]} (${side})`;
    }
  }
  if (/^Travessa\s*(\d+)$/i.test(cleaned) && raUpper === 'SIA') {
    const num = cleaned.match(/(\d+)/)?.[1] ?? '';
    return `SIA · Trecho 1/2 (Travessa ${num})`;
  }
  if (/^Avenida Duque de Caxias$/i.test(cleaned)) {
    return 'Setor Militar Urbano · Av. Duque de Caxias';
  }
  if (/^Ciclovia do Noroeste,\s*HCGN 716$/i.test(cleaned) || /^Via W7 Norte \(Noroeste\)$/i.test(cleaned)) {
    const nwBand = Math.max(2, Math.min(15, Math.round(2 + (lat - -15.774) / 0.0028)));
    return `Setor Noroeste · Via W7 (SQNW ${100 + nwBand})`;
  }
  if (/^SGCV Quadra 15 Conjunto A,\s*Guar[áa]$/i.test(cleaned)) {
    return 'SIA / SGCV · Quadra 15 (Acesso ParkShopping)';
  }
  return cleaned;
}

/**
 * Resolves an accurate, non-repetitive, human-friendly display name for a stop in Busu's coverage area:
 * 1. Applies curated landmark/ministry overrides and SEMOB bug fixes (Esplanada N1/S1, Eixo Monumental,
 *    UnB #6994, Granja do Torto, Cruzeiro, Sudoeste/Octogonal/SIG, Lago Norte, Lago Sul/Aeroporto, SIA/SAAN/SOF Sul).
 * 2. Applies geometric projection onto Lúcio Costa's 8 superquadra corridors (W3, Eixo W, Eixo L, L2 Norte/Sul)
 *    so mislabeled SEMOB sequences (e.g. 6 stops in a row named "SQN 408" or 10 named "SQS 212") get their true quadra.
 * 3. Cleans raw SEMOB addresses and disambiguates generic parkway/sector names by geographic band.
 */
export function resolvePlanoPilotoStopName(
  codParada: number,
  lat: number,
  lon: number,
  rawAddress: string | null | undefined,
  regiaoAdministrativa?: string | null,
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

  const raUpper = (regiaoAdministrativa ?? '').trim().toUpperCase();
  const cleaned = cleanRawSemobAddress(rawAddress);
  if (!cleaned) {
    if (raUpper === 'SIA') {
      return lat > -15.775 ? 'SAAN · Acesso Interno' : 'SIA · Acesso Interno';
    }
    if (raUpper === 'LAGO NORTE') return 'Lago Norte · Acesso Local';
    if (raUpper === 'LAGO SUL') return 'Lago Sul · Acesso Local';
    if (raUpper === 'CRUZEIRO') return 'Cruzeiro · Acesso Local';
    if (raUpper === 'SUDOESTE/OCTOGONAL') return 'Sudoeste / Octogonal · Acesso Local';
    return `Parada ${codParada}`;
  }

  return enrichGenericRoadName(cleaned, lat, lon, raUpper);
}
