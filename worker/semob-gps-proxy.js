/**
 * Proxy leve gratuito (Cloudflare Worker) para GPS ao vivo da SEMOB-DF na Web.
 *
 * - Contorna a ausência de CORS em https://dados.semob.df.gov.br/posicao
 * - Filtra opcionalmente por `?linhas=116.1,0.032` reduzindo ~870 KB para ~2–5 KB
 * - Aplica cache de borda de 12s para proteger o servidor público da SEMOB-DF
 *
 * Deploy gratuito: `wrangler deploy worker/semob-gps-proxy.js`
 * Em seguida, configure `VITE_GPS_PROXY_URL` com a URL gerada.
 */

const SEMOB_POSICAO_URL = 'https://dados.semob.df.gov.br/posicao';
const CACHE_TTL_SECONDS = 12;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Accept, Content-Type',
  'Cache-Control': `public, max-age=${CACHE_TTL_SECONDS}`,
  'Content-Type': 'application/json; charset=utf-8',
};

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method !== 'GET') {
      return new Response(JSON.stringify({ error: 'Method not allowed' }), {
        status: 405,
        headers: CORS_HEADERS,
      });
    }

    const url = new URL(request.url);
    const linhasParam = (url.searchParams.get('linhas') || '').trim();
    const lineFilter = linhasParam
      ? new Set(
          linhasParam
            .split(',')
            .map((l) => l.trim().replace(',', '.'))
            .filter((l) => /^[0-9.]+$/.test(l)),
        )
      : null;

    try {
      const upstream = await fetch(SEMOB_POSICAO_URL, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Busu-WebProxy/1.0 (+https://github.com/davissribeiro/Busu)',
        },
        cf: { cacheTtl: CACHE_TTL_SECONDS, cacheEverything: true },
      });

      if (!upstream.ok) {
        return new Response(
          JSON.stringify({ error: `SEMOB upstream HTTP ${upstream.status}` }),
          { status: 502, headers: CORS_HEADERS },
        );
      }

      if (!lineFilter || lineFilter.size === 0) {
        return new Response(upstream.body, { status: 200, headers: CORS_HEADERS });
      }

      const rawGroups = await upstream.json();
      if (!Array.isArray(rawGroups)) {
        return new Response('[]', { status: 200, headers: CORS_HEADERS });
      }

      const filtered = [];
      for (const grp of rawGroups) {
        const matchedFeatures = (grp.features || []).filter((feat) => {
          const num = String(feat?.properties?.veiculo?.numero ?? '')
            .trim()
            .replace(',', '.');
          return lineFilter.has(num);
        });
        if (matchedFeatures.length > 0) {
          filtered.push({
            type: grp.type || 'FeatureCollection',
            NomeOperadora: grp.NomeOperadora || '',
            features: matchedFeatures,
          });
        }
      }

      return new Response(JSON.stringify(filtered), {
        status: 200,
        headers: CORS_HEADERS,
      });
    } catch (err) {
      return new Response(
        JSON.stringify({ error: err instanceof Error ? err.message : 'Upstream error' }),
        { status: 502, headers: CORS_HEADERS },
      );
    }
  },
};
