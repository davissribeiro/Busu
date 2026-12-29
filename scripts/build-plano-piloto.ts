#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { SEMOB_API } from '../src/config/semob.ts';
import {
  buildPlanoPilotoBundle,
  type RawSemobDatasets,
  validatePlanoPilotoBundle,
} from '../src/pipeline/build-plano-piloto.ts';
import type { TransitBundle } from '../src/types/transit.ts';

const DEFAULT_OUT = resolve(process.cwd(), 'public/data/plano-piloto.json');
const DEFAULT_META_OUT = resolve(process.cwd(), 'public/data/plano-piloto-meta.json');

interface CliArgs {
  fromDir: string | null;
  outFile: string;
  metaFile: string;
}

function parseArgs(argv: readonly string[]): CliArgs {
  let fromDir: string | null = null;
  let outFile = DEFAULT_OUT;
  let metaFile = DEFAULT_META_OUT;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--from-dir' && argv[i + 1]) {
      fromDir = resolve(process.cwd(), argv[i + 1]!);
      i += 1;
    } else if (arg === '--out' && argv[i + 1]) {
      outFile = resolve(process.cwd(), argv[i + 1]!);
      i += 1;
    } else if (arg === '--meta' && argv[i + 1]) {
      metaFile = resolve(process.cwd(), argv[i + 1]!);
      i += 1;
    }
  }
  return { fromDir, outFile, metaFile };
}

async function fetchWithRetry<T>(path: string, attempts = 3): Promise<T> {
  const url = `${SEMOB_API.restBaseUrl}${path}`;
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const start = Date.now();
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Busu-DataPipeline/1.0 (+https://github.com/davissribeiro/Busu)',
        },
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} on ${url}`);
      }
      const json = (await res.json()) as T;
      console.log(
        `  [fetch] ${path.padEnd(16)} OK in ${String(Date.now() - start).padStart(5)}ms (attempt ${attempt})`,
      );
      return json;
    } catch (err) {
      lastError = err;
      console.warn(`  [retry] ${path} failed on attempt ${attempt}/${attempts}:`, err);
      if (attempt < attempts) {
        await new Promise((r) => setTimeout(r, 1500 * attempt));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function loadRawDatasets(fromDir: string | null): Promise<RawSemobDatasets> {
  if (fromDir) {
    console.log(`Carregando datasets locais de ${fromDir}...`);
    const readJson = <T>(filename: string): T =>
      JSON.parse(readFileSync(resolve(fromDir, filename), 'utf-8')) as T;

    return {
      numeros: readJson('numeros.json'),
      horarios: readJson('horario.json'),
      paradasLinhas: readJson('parada.json'),
      paradasGeojson: readJson('parada_geojson.json'),
      espaciais: readJson('espaciais.json'),
    };
  }

  console.log(`Baixando datasets oficiais da SEMOB-DF (${SEMOB_API.restBaseUrl})...`);
  const [numeros, horarios, paradasLinhas, paradasGeojson, espaciais] = await Promise.all([
    fetchWithRetry<RawSemobDatasets['numeros']>(SEMOB_API.endpoints.numeros),
    fetchWithRetry<RawSemobDatasets['horarios']>(SEMOB_API.endpoints.horario),
    fetchWithRetry<RawSemobDatasets['paradasLinhas']>(SEMOB_API.endpoints.parada),
    fetchWithRetry<RawSemobDatasets['paradasGeojson']>(SEMOB_API.endpoints.paradaGeojson),
    fetchWithRetry<RawSemobDatasets['espaciais']>(SEMOB_API.endpoints.espaciais),
  ]);

  return { numeros, horarios, paradasLinhas, paradasGeojson, espaciais };
}

function computeCanonicalContentHash(bundle: TransitBundle): string {
  const canonical = {
    schemaVersion: bundle.schemaVersion,
    source: bundle.source,
    region: bundle.region,
    stats: bundle.stats,
    stops: bundle.stops,
    lines: bundle.lines,
    patterns: bundle.patterns,
    transfers: bundle.transfers,
    searchIndex: bundle.searchIndex,
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

function writeAtomic(filePath: string, content: string): void {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp`;
  writeFileSync(tmpPath, content, 'utf-8');
  renameSync(tmpPath, filePath);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const t0 = Date.now();
  const raw = await loadRawDatasets(args.fromDir);

  console.log('Compilando recorte e grafo do Plano Piloto...');
  let bundle = buildPlanoPilotoBundle(raw);
  const validation = validatePlanoPilotoBundle(bundle);
  const newHash = computeCanonicalContentHash(bundle);

  // Preserve previous generatedAtIso if canonical transit data is byte-identical
  if (existsSync(args.outFile)) {
    try {
      const existing = JSON.parse(readFileSync(args.outFile, 'utf-8')) as TransitBundle;
      const existingHash = computeCanonicalContentHash(existing);
      if (existingHash === newHash && existing.generatedAtIso) {
        bundle = { ...bundle, generatedAtIso: existing.generatedAtIso };
        console.log('Conteúdo idêntico ao pacote atual; preservando generatedAtIso.');
      }
    } catch {
      // Overwrite corrupted or older-schema bundle cleanly
    }
  }

  const serialized = `${JSON.stringify(bundle)}\n`;
  const rawBytes = Buffer.byteLength(serialized, 'utf-8');
  const gzipBytes = gzipSync(Buffer.from(serialized, 'utf-8')).byteLength;

  writeAtomic(args.outFile, serialized);

  const meta = {
    schemaVersion: bundle.schemaVersion,
    generatedAtIso: bundle.generatedAtIso,
    source: bundle.source,
    region: bundle.region,
    contentSha256: newHash,
    rawBytes,
    gzipBytes,
    stats: bundle.stats,
    referenceLinesVerified: validation.referenceLinesVerified,
    tripConnectivity: validation.tripConnectivity,
  };
  writeAtomic(args.metaFile, `${JSON.stringify(meta, null, 2)}\n`);

  console.log('\nPacote Plano Piloto gerado e validado com sucesso:');
  console.log(`  Arquivo:   ${args.outFile}`);
  console.log(
    `  Tamanho:   ${(rawBytes / 1024).toFixed(1)} KB bruto | ${(gzipBytes / 1024).toFixed(1)} KB gzip`,
  );
  console.log(
    `  Grafo:     ${bundle.stats.totalStops} paradas | ${bundle.stats.totalLines} linhas | ${bundle.stats.totalPatterns} sentidos | ${bundle.stats.totalTransfers} conexões a pé`,
  );
  console.log(`  Busca:     ${bundle.stats.totalSearchEntries} entradas indexadas offline`);
  for (const tc of validation.tripConnectivity) {
    console.log(
      `  Trajeto:   ${tc.tripId.padEnd(28)} -> ${tc.directLines.length} linhas diretas | ${tc.oneTransferPairsCount} pares c/ 1 integração`,
    );
  }
  console.log(`  Tempo:     ${Date.now() - t0}ms`);
}

main().catch((err) => {
  console.error('Falha ao gerar pacote do Plano Piloto:', err);
  process.exit(1);
});
