# Etapa 1 — Validação das APIs da SEMOB-DF e Arquitetura Base do Busu

- **Data da validação ao vivo:** 29/12/2026 (17:41 UTC / 14:41 BRT)
- **Escopo validado:** Endpoints públicos da SEMOB-DF, 6 linhas-referência (`116.1`, `0.011`, `0.032`, `0.031`, `104.1`, `605.1`), 4 trajetos típicos do Plano Piloto, GTFS/tempos entre paradas, comportamento de CORS e arquitetura offline-first.

---

## 1. Descoberta crítica sobre os endpoints da SEMOB-DF

Durante os testes reais de conectividade e coleta, validamos os dois domínios oficiais da SEMOB-DF no bloco `131.72.220.0/24`:

| Host | IP | Resultado a partir de VM/CI fora do Brasil (US) | Observação técnica |
|---|---|---|---|
| `https://geoserver.semob.df.gov.br/geoserver/semob/ows` | `131.72.220.148` | **Timeout TCP (`curl: 28`)** nas portas 443, 80 e 8080 | Bloqueio/filtragem de IPs de nuvem/estrangeiros (comportamento também relatado por outros projetos comunitários em cloud). Inviabiliza coleta diária direta via GitHub Actions (`ubuntu-latest`). |
| `https://dados.semob.df.gov.br` | `131.72.220.124` | **HTTP 200 OK em 0,65s–5,15s**, HTTPS válido, **Brotli (`br`)** | API REST oficial em Express/Nginx da SEMOB-DF (a raiz `/` redireciona 302 para `dfnoponto.semob.df.gov.br`, mas os endpoints de dados respondem JSON/GeoJSON diretamente em WGS84 `EPSG:4326`). |

### Endpoints validados em `https://dados.semob.df.gov.br`

| Endpoint | HTTP | Tamanho comprimido (`br`) | Tamanho bruto | Registros | Papel no Busu |
|---|---|---|---|---|---|
| `GET /numeros` | 200 | 24 KB | 291 KB | 1.400 | Catálogo de linhas (número, descrição, sentido, tarifa, operadoras). |
| `GET /horario` | 200 | 227 KB | 5,1 MB | 1.391 | Tabela horária por linha/sentido (`horarios`, `dia_label`, `dias_semana`) e `tempo_percurso` total em minutos. |
| `GET /parada` | 200 | 63 KB | 1,4 MB | 4.876 | Vínculo `codParada` → lista `linParadaSentido` (ex.: `"116.1 - CIRCULAR"`). **Não traz coordenadas.** |
| `GET /parada/geojson` | 200 | 187 KB | 1,7 MB | 6.687 | GeoJSON (`EPSG:4326`) com `codParada`, `coordinates`, `regiaoAdministrativa`, `endereco`, `nomeAbrigo`. |
| `GET /espaciais` | 200 | 1,90 MB | 27,8 MB | 1.400 | Geometria `LineString` (`EPSG:4326`) de cada `(Numero, Sentido)`. |
| `GET /operadora` | 200 | 30 KB | 472 KB | 17 | Cadastro de operadoras e frota (`prefixo`, `tipo`, `placa`). |
| `GET /posicao` | 200 | **93 KB** | 870 KB | 10 grupos / 3.605 veículos | **GPS ao vivo da frota inteira do DF** em GeoJSON agrupado por `NomeOperadora`. |
| `GET /pontos` | 200 | — | 2,16 MB | 7.152 | **Descartado**: tabela de vistorias de campo (contém registros de teste fora do DF, ex.: Rio de Janeiro). |

**Observação sobre filtros server-side em `/posicao`:**
- Sub-rotas como `/posicao/116.1` ou `/posicao/linha/116.1` retornam `404` (`Cannot GET /gps/ultima/posicao/116.1`).
- Query params (`/posicao?linha=116.1`) são ignorados e retornam o payload completo.
- Porém, com compressão Brotli (`Content-Encoding: br`), a frota inteira do DF pesa apenas **~93 KB** (~1s de resposta). O filtro para as linhas da rota/tela é aplicado no proxy Web (reduzindo a resposta Web para ~2–5 KB) e localmente no cliente Android via `CapacitorHttp`.
- O GeoServer (`geoserver.semob.df.gov.br`, camada `semob:ultima_posicao` com `cql_filter`) fica documentado como **fonte secundária/fallback opcional** para dispositivos em IP brasileiro caso `/posicao` fique indisponível.

---

## 2. Validação com payloads reais das 6 linhas-referência

Todas as 6 linhas-referência foram encontradas em **todos** os endpoints (`/numeros`, `/horario`, `/espaciais`, `/parada`, `/parada/geojson` e `/posicao`), com **100% de correspondência** entre os códigos de parada de `/parada` e as coordenadas de `/parada/geojson`:

| Linha | Sentido (`/numeros` / `/horario`) | Tarifa | Operadora | Tempo percurso | Partidas / dias | Extensão (`GeoLinhas`) | Paradas (c/ GeoJSON) | Veículos ao vivo (14:41 BRT) |
|---|---|---|---|---:|---|---:|---:|---:|
| **`116.1`** | `CIRCULAR` (`C`) | R$ 3,80 | Viação Piracicabana (Bacia 01) | 65 min | 14 (Seg–Sex, 07:46–17:42) | 19,92 km (314 pts) | 33 / 33 | 2 |
| **`0.011`** | `CIRCULAR` (`C`) | R$ 3,80 | Viação Pioneira (Bacia 02) | 160 min | 10 (Seg–Sex, 06:40–17:40) | 67,02 km (1.374 pts) | 81 / 81 | 2 |
| **`0.032`** | `CIRCULAR` (`C`) | R$ 3,80 | Viação Piracicabana (Bacia 01) | 80 min | 39 (Seg–Sex, 05:50–20:35) | 34,94 km (546 pts) | 41 / 41 | 4 (1 obsoleto há 3,5 dias!) |
| **`0.031`** | `CIRCULAR` (`C`) | R$ 3,80 | Viação Piracicabana (Bacia 01) | 98 min | 31 (Seg–Sex, 05:50–23:10) | 34,83 km (564 pts) | 49 / 49 | 4 |
| **`104.1`** | `CIRCULAR` (`C`) | R$ 2,70 | Viação Piracicabana (Bacia 01) | 50 min | 67 (34 Útil, 17 Sáb, 16 Dom) | 14,61 km (355 pts) | 16 / 16 | 2 |
| **`605.1`** | `IDA` (`I`) / `VOLTA` (`V`) | R$ 5,50 | Viação Piracicabana (Bacia 01) | 140 min / 140 min | 2 Ida (05:40–06:10) / 2 Volta (17:10–18:00) | 63,25 km / 61,12 km | 68 Ida / 69 Volta | 1 |

### Cobertura verificada nos 4 trajetos típicos (todos com `RA=BRASÍLIA`)

1. **SQN 411 Norte** (`codParada: 7369, 7368, 8050`, L2 Norte): servido por `116.1`, `0.011`, `0.031`, `0.032`, `605.1` (+40 outras linhas).
2. **Ministério das Comunicações / Esplanada** (`codParada: 8022, 7104, 7105`): servido por **todas as 6 linhas-referência** (`116.1`, `0.011`, `0.031`, `0.032`, `104.1`, `605.1`) + `0.140` (136 linhas no total).
3. **APCEF / DF — SCEN** (`codParada: 7439`, Estrada Parque das Nações, em frente à APCEF/DF): servido por `0.140`, `0.196`, `110.2`, `196.2`.
4. **Hospital Santa Lúcia Sul — SHLS 716** (`codParada: 7124, 7127`, W3 Sul SQS 315): servido por `0.032` e `0.031` (+100 linhas).
5. **Clube da Aeronáutica — Vila Planalto** (`codParada: 7643`, em frente ao Clube da Aeronáutica): servido por `104.1` (integra na Esplanada `8022` com `116.1`/`0.011`/`0.031`/`0.032` para SQN 411), `0.140`, `0.104`, `104.2`, `140.1`, entre outras.

---

## 3. Anomalias reais identificadas na telemetria (`/posicao`)

A análise dos **3.605 veículos** retornados em `/posicao` revelou 4 regras obrigatórias de saneamento (implementadas já em `src/core/semob-normalize.ts` e expandidas na Etapa 5):

1. **Veículos fora de operação (49,2%):** `1.774 / 3.605` registros têm `veiculo.numero` vazio (`""`), `"0"` ou nulo → **descartar**.
2. **Sinais obsoletos (28,7%):** `1.034 / 3.605` têm `datalocal` com mais de 5 minutos (exemplo real na `0.032`: prefixo `124036` travado em `2026-12-26 00:58:01`, >3,5 dias atrás) → **descartar se idade > 300s** (ou timestamp futuro > 60s), sempre interpretando `datalocal` em `America/Sao_Paulo` (`UTC-3`).
3. **Unidades de velocidade e formato decimal variam por operadora:**
   - **Piracicabana (Bacia 01)** e **Urbi (Bacia 03):** enviam `velocidade` em **m/s** (ex.: `"15.56"` = 56 km/h, `p95 ≈ 17 m/s`, `max ≈ 20 m/s`) e `direcao` com ponto decimal (`"210.47"`). Converter multiplicando por `3,6`.
   - **Pioneira (Bacia 02)**, **Marechal (Bacia 04)**, **Coobrataete** e **Iroilto:** enviam `velocidade` em **km/h** (ex.: `"40"`, `"62"`, `max = 89`) e `direcao` com vírgula decimal (`"150,53"`).
   - **Expresso São José (Bacia 05)** e permissionários menores: enviam `velocidade` binária (`"0"` ou `"1"`, `p95 = 1.0`, `max = 1.0`) → tratar como **velocidade indisponível (`null`)**, nunca como `1 km/h`.
4. **Sentido de linhas circulares no GPS:** embora `/numeros` e `/espaciais` classifiquem `116.1`, `0.011`, `0.032`, `0.031` e `104.1` como `CIRCULAR`, a telemetria `/posicao` envia `sentido: "IDA"` ou `"VOLTA"`. Ao casar GPS com uma linha `CIRCULAR`, o filtro deve aceitar qualquer sentido e projetar a posição + `direcao` sobre o traçado circular.

---

## 4. Decisões técnicas fechadas

### 4.1. Disponibilidade de GTFS e tempos entre paradas

- **Verificação GTFS:** A SEMOB-DF **não publica feed GTFS aberto** (confirmado no portal `dados.df.gov.br`, no site da SEMOB-DF, no Mobility Database/Transitland e em levantamentos recentes via LAI). O endpoint `/horario` fornece apenas os horários de partida no terminal de origem (`hr_prevista`/`horario`) e o tempo total de viagem (`tempo_percurso`, em minutos).
- **Decisão fechada para tempos entre paradas:**
  1. Na Etapa 2 (pipeline), para cada `(linha, sentido)` do recorte do Plano Piloto, o algoritmo projeta cada parada pertencente à linha (união `/parada` + `/parada/geojson`) sobre a polilinha oficial `GeoLinhas` (`/espaciais`), resolvendo a **sequência ordenada de paradas** pelo comprimento acumulado de arco $d_i \in [0, L]$ (com desambiguação para trechos de ida/volta sobrepostos em linhas circulares usando proximidade de vizinhos e continuidade ao longo da polilinha).
  2. O deslocamento estimado até a parada $i$ é calculado combinando **proporção de distância sobre o `tempo_percurso` oficial** com um piso de velocidade operacional e tempo de parada (*dwell time* médio de 15–20s por ponto):
     $$t_i = \text{round}\!\left(T_{\text{percurso}} \cdot \frac{d_i}{L}\right)$$
     garantindo monotonicidade ($t_{i+1} \ge t_i + \Delta_{\min}$) e velocidade média clamped entre 12 km/h e 45 km/h caso `tempo_percurso` venha zerado ou anômalo.
  3. **Transparência ao usuário:** horários intermediários derivados são identificados na UI como estimativa programada a partir da partida oficial, e na Etapa 5 são ajustados dinamicamente pela posição real dos ônibus via GPS quando online.

### 4.2. Comportamento de CORS e estratégia de proxy na Web

- **Teste real de CORS em `dados.semob.df.gov.br`:**
  - `GET /posicao` com `Origin: https://davissribeiro.github.io`: **ausência do cabeçalho `Access-Control-Allow-Origin`**.
  - `OPTIONS /posicao`: **HTTP 404 Not Found**.
  - Conclusão: chamadas diretas via `fetch()` do navegador no GitHub Pages serão bloqueadas por CORS.
- **Decisão fechada (híbrida, zero custo fixo e sem bloquear o modo offline):**
  1. **Catálogo, horários, paradas e grafo (Web + Android):** pré-compilados diariamente por GitHub Actions a partir de `https://dados.semob.df.gov.br` e publicados como JSON estático compacto no próprio repositório/GitHub Pages (`public/data/plano-piloto.json`) e empacotados no APK. **Mesma origem (zero CORS) e 100% funcional offline.**
  2. **GPS ao vivo no Android (Capacitor APK):** usa o plugin nativo **`CapacitorHttp`** diretamente contra `https://dados.semob.df.gov.br/posicao` (~93 KB com Brotli) — **sem CORS e sem depender de nenhum proxy externo**.
  3. **GPS ao vivo na Web (GitHub Pages):**
     - **Desenvolvimento local:** `server.proxy` do Vite (`/api/semob` → `https://dados.semob.df.gov.br`).
     - **Produção Web:** proxy leve gratuito em **Cloudflare Worker** (plano gratuito: 100 mil req/dia, edge no Brasil, cache de 12–15s no upstream para não sobrecarregar a SEMOB, adicionando `Access-Control-Allow-Origin` e filtrando `?linhas=...` para devolver apenas ~2–5 KB). A URL é configurável via `VITE_GPS_PROXY_URL`.
     - **Fallback gracioso:** se o usuário estiver offline ou sem proxy Web configurado, o app continua operando integralmente com horários programados e roteirização offline, exibindo selo explícito de status.

---

## 5. Arquitetura offline-first definida

```mermaid
flowchart LR
  subgraph Build["Pipeline Diário (GitHub Actions)"]
    SEMOB["dados.semob.df.gov.br\n/numeros /horario /parada\n/parada/geojson /espaciais"]
    ETL["scripts/build-plano-piloto (Etapa 2)"]
    PKG["plano-piloto.json\n(catálogo + grafo + índice)"]
    SEMOB --> ETL --> PKG
  end

  subgraph App["Busu App (Vite + TypeScript + Capacitor)"]
    UI["UI Mobile-First + Mapa (Etapas 6–7)"]
    ROUTER["Motor RAPTOR Local (Etapa 3)\nDireto vs. 1 Integração"]
    USER["Dados do Usuário (Etapa 4)\nschemaVersion + Backup JSON"]
    GPS["Cliente GPS + Saneamento (Etapa 5)"]
    PKG --> ROUTER
    USER --> UI
    ROUTER --> UI
    GPS --> ROUTER
    GPS --> UI
  end

  subgraph Live["Telemetria Online (/posicao)"]
    CAP["Android: CapacitorHttp (direto)"]
    CFW["Web: Cloudflare Worker / Vite Proxy"]
    LIVEAPI["dados.semob.df.gov.br/posicao"]
    GPS --> CAP --> LIVEAPI
    GPS --> CFW --> LIVEAPI
  end
```

### Contratos de dados e versionamento desde a Etapa 1

- **Recorte geográfico inicial do Plano Piloto:** união de `regiaoAdministrativa === "BRASÍLIA"` com bounding box de cobertura (`lat ∈ [-15.865, -15.715]`, `lon ∈ [-47.965, -47.805]`), englobando Asa Norte, Asa Sul, Eixo Monumental, Esplanada, Rodoviária, W3, L2, Eixão, SHLS, Vila Planalto e Setores de Clubes Norte/Sul (874 paradas, cobrindo 100% dos 4 trajetos-referência).
- **Pacote offline (`TransitBundle`, `schemaVersion: 1`):** `src/types/transit.ts` define paradas compactas, linhas, padrões ordenados com tempos acumulados (`offsetMin`), partidas por tipo de dia (`weekday`, `saturday`, `sunday`), arestas de transferência a pé e índice de busca textual.
- **Dados do usuário (`UserStoreData`, `schemaVersion: 1`):** `src/types/user.ts` define `schemaVersion`, lugares salvos (Casa, Trabalho, etc.), trajetos frequentes, linhas/paradas favoritas, preferências de baldeação (`minTransferGainMin`, `maxWalkMeters`, `theme`) e envelope de exportação/importação JSON.
- **Empacotamento Android & Web:**
  - `applicationId` fixo: `io.github.davissribeiro.busu` (em `capacitor.config.ts`, pronto para Etapa 8).
  - `base: './'` no Vite para compatibilidade com subcaminho do GitHub Pages (`/Busu/`).
  - `.gitignore` protegendo `*.apk`, `*.aab`, `*.jks`, `*.keystore`, `.env.local` e artefatos de build.
