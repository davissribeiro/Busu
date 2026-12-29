#!/usr/bin/env node
/**
 * Script reproduzível de validação ao vivo da API oficial da SEMOB-DF (dados.semob.df.gov.br).
 * Verifica disponibilidade HTTP, comportamento CORS e presença das 6 linhas-referência.
 */

const BASE = 'https://dados.semob.df.gov.br';
const REFERENCE_LINES = ['116.1', '0.011', '0.032', '0.031', '104.1', '605.1'];
const ORIGIN = 'https://davissribeiro.github.io';

async function fetchJson(path) {
  const start = Date.now();
  const res = await fetch(`${BASE}${path}`, {
    headers: { Origin: ORIGIN, Accept: 'application/json' },
    signal: AbortSignal.timeout(30_000),
  });
  const elapsedMs = Date.now() - start;
  const corsHeader = res.headers.get('access-control-allow-origin');
  if (!res.ok) {
    throw new Error(`${path} returned HTTP ${res.status}`);
  }
  const data = await res.json();
  return { path, status: res.status, elapsedMs, corsHeader, data };
}

async function main() {
  console.log(`Validando endpoints públicos da SEMOB-DF em ${BASE}...`);

  const [numerosRes, horarioRes, paradaRes, paradaGeoRes, posicaoRes] = await Promise.all([
    fetchJson('/numeros'),
    fetchJson('/horario'),
    fetchJson('/parada'),
    fetchJson('/parada/geojson'),
    fetchJson('/posicao'),
  ]);

  for (const r of [numerosRes, horarioRes, paradaRes, paradaGeoRes, posicaoRes]) {
    console.log(
      `[OK] ${r.path.padEnd(16)} HTTP ${r.status} | ${String(r.elapsedMs).padStart(4)}ms | CORS ACAO: ${r.corsHeader ?? 'AUSENTE'}`,
    );
  }

  const geoIds = new Set(paradaGeoRes.data.features.map((f) => f.properties.codParada));
  const stopCountByLine = new Map();
  for (const item of paradaRes.data) {
    if (!geoIds.has(item.codParada)) continue;
    for (const entry of item.linParadaSentido ?? []) {
      const line = entry.split(' - ')[0]?.trim();
      if (line) stopCountByLine.set(line, (stopCountByLine.get(line) ?? 0) + 1);
    }
  }

  const liveCountByLine = new Map();
  for (const grp of posicaoRes.data) {
    for (const feat of grp.features ?? []) {
      const line = String(feat.properties?.veiculo?.numero ?? '').trim();
      if (line) liveCountByLine.set(line, (liveCountByLine.get(line) ?? 0) + 1);
    }
  }

  console.log('\nResumo das 6 linhas-referência:');
  let missing = 0;
  for (const line of REFERENCE_LINES) {
    const inNumeros = numerosRes.data.filter((x) => x.numero === line).length;
    const inHorario = horarioRes.data.filter((x) => x.numero === line).length;
    const stops = stopCountByLine.get(line) ?? 0;
    const live = liveCountByLine.get(line) ?? 0;
    const ok = inNumeros > 0 && inHorario > 0 && stops > 0;
    if (!ok) missing += 1;
    console.log(
      `  ${ok ? 'OK  ' : 'FAIL'} ${line.padEnd(6)} | numeros=${inNumeros} | horario=${inHorario} | paradas_geo=${stops} | gps_ativos=${live}`,
    );
  }

  if (missing > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Erro na validação SEMOB-DF:', err);
  process.exit(1);
});
