# Busu

App leve, rápido e **offline-first** (Web + Android APK via Capacitor) para consultar **linhas, horários programados, rotas comparativas (direto vs. 1 integração) e GPS ao vivo dos ônibus no Plano Piloto e entorno (DF)**.

- **Site Web (GitHub Pages):** https://davissribeiro.github.io/Busu/
- **Releases Android (APK assinado):** https://github.com/davissribeiro/Busu/releases
- **Pacote Android (`applicationId`):** `io.github.davissribeiro.busu`

---

## Principais funcionalidades

- **Comparação explícita Direto vs. 1 Integração (motor RAPTOR local):** calcula no aparelho o trajeto direto e com 1 baldeação (caminhada, espera, tempo de viagem e margem de troca configurável), destacando exatamente **quantos minutos a integração economiza**.
- **Horários e roteirização 100% offline:** catálogo, paradas, traçados simplificados e grade completa (`Útil`, `Sábado`, `Domingo`) embutidos no pacote local (`public/data/plano-piloto.json`), atualizado diariamente via GitHub Actions.
- **Mapa interativo leve (Leaflet Canvas + modo minimalista ou OpenStreetMap):** mostra caminhadas tracejadas, trechos em cores distintas, destaque do ponto de baldeação e paradas favoritas, trava de arrasto para não atrapalhar a rolagem, bolinhas proporcionais ao zoom, escolha de origem/destino por toque no mapa e ônibus ao vivo com sentido, velocidade e idade do sinal.
- **GPS ao vivo transparente:** no Android usa `CapacitorHttp` nativo (sem barreiras de CORS) consultando apenas as linhas relevantes da tela com previsão em tempo real nas paradas; na Web aceita proxy opcional (`VITE_GPS_PROXY_URL` / [`worker/semob-gps-proxy.js`](worker/semob-gps-proxy.js)) com fallback claro para o horário programado quando offline.
- **Dados do usuário com backup JSON:** lugares salvos com apelido livre (Casa, Trabalho, favoritos) pesquisáveis no autocomplete, trajetos favoritos, linhas/paradas favoritas, tema claro/escuro, estilo do mapa e exportação/importação JSON com versionamento de schema (`schemaVersion: 1`).

---

## Escopo e casos de teste

- **Área coberta (6 RAs + Granja do Torto — 758 paradas / 546 linhas):**
  - **Brasília (Plano Piloto + Granja do Torto):** Asa Norte, Asa Sul, Eixo Monumental, Esplanada, Rodoviária, L2, W3, Eixão, SHLS, Vila Planalto, Setores de Clubes Norte/Sul, Noroeste, SMU, Vila Telebrasília e **Granja do Torto / PQEAT**.
  - **Cruzeiro:** Cruzeiro Velho (`SRES`), **Cruzeiro Novo (`SHCES`)** e Terminal do Cruzeiro.
  - **Sudoeste / Octogonal:** Sudoeste (`CLSW/SQSW/QRSW`), Octogonal (`AOS` / Terraço Shopping) e **SIG**.
  - **SIA:** SIA Trechos 1–4 e 17, **Feira dos Importados**, **SAAN**, SOF Sul / SGCV e STRC.
  - **Lago Norte:** Península (`SHIN QI 1–16`), Centro de Atividades (`CA` / Shopping Iguatemi), **Hospital Sarah Lago Norte** e Taquari.
  - **Lago Sul:** `SHIS QI/QL`, Pontão, Gilberto Salomão, Hospital Brasília, Ponte JK, SMDB e **Aeroporto Internacional de Brasília (BSB)**.
- **Modal:** somente ônibus (sem Metrô-DF).
- **Linhas-referência validadas:** `116.1`, `0.011`, `0.032`, `0.031`, `104.1`, `605.1`.
- **Trajetos validados em E2E (online e offline):**
  1. SQN 411 Norte → Ministério das Comunicações (Esplanada)
  2. Ministério das Comunicações → APCEF / DF (SCEN Asa Norte)
  3. SQN 411 Norte → Hospital Santa Lúcia Sul (SHLS 716)
  4. Clube da Aeronáutica (Vila Planalto) → SQN 411 Norte
  5. Rotas expandidas: *SQN 411 → Cruzeiro Novo*, *Sudoeste → Min. Comunicações*, *Terraço Shopping → Rodoviária*, *Feira dos Importados → SQN 411*, *Iguatemi / Hospital Sarah Lago Norte → Rodoviária*, *Rodoviária / SQN 411 → Aeroporto (BSB)* e *Granja do Torto → Rodoviária*.

---

## Fonte de dados (aberta e pública)

Os dados vêm da API pública oficial da **SEMOB-DF** (validada na [Etapa 1](docs/etapa-1-validacao-apis-arquitetura.md)):
- Base REST principal (HTTPS + Brotli, sem bloqueio geográfico): `https://dados.semob.df.gov.br`
  - Catálogo de linhas: `/numeros`
  - Horários e `tempo_percurso`: `/horario`
  - Vínculo parada ↔ linha/sentido: `/parada`
  - Coordenadas e endereços de paradas (`EPSG:4326`): `/parada/geojson`
  - Geometrias das linhas: `/espaciais`
  - GPS ao vivo da frota: `/posicao` (~93 KB comprimido)
- GeoServer WFS secundário (acessível apenas de IPs no Brasil): `https://geoserver.semob.df.gov.br/geoserver/semob/ows`

> Projeto independente, sem vínculo oficial com a SEMOB-DF ou o GDF.

---

## Desenvolvimento, testes e publicação

```bash
npm install
npm run data:build      # Baixa SEMOB-DF e compila public/data/plano-piloto.json
npm run typecheck       # Verificação TypeScript estrita
npm test                # Suíte completa (Vitest)
npm run build           # Build Web de produção (dist/)
npx cap sync android    # Sincroniza dist/ para o projeto Android
```

### Automação (GitHub Actions)
- [`.github/workflows/update-transit-data.yml`](.github/workflows/update-transit-data.yml): atualiza diariamente `public/data/plano-piloto.json` com os dados oficiais da SEMOB-DF.
- [`.github/workflows/deploy-web.yml`](.github/workflows/deploy-web.yml): valida e publica a versão Web no GitHub Pages (`main`).
- [`.github/workflows/release-android.yml`](.github/workflows/release-android.yml): gera **1 APK universal assinado** com keystore fixa (`ANDROID_KEYSTORE_*`) ao publicar tags semver limpas (`vX.Y.Z`) e anexa à Release com conferência `SHA-256`.

### Proxy opcional para GPS ao vivo na Web
O app Android consulta `dados.semob.df.gov.br/posicao` diretamente via `CapacitorHttp`. Para habilitar GPS ao vivo também na versão Web (onde o servidor da SEMOB não envia headers CORS), faça o deploy de [`worker/semob-gps-proxy.js`](worker/semob-gps-proxy.js) no Cloudflare Workers (plano gratuito) e configure `VITE_GPS_PROXY_URL` no ambiente de build (conforme [`.env.example`](.env.example)). Sem proxy, a versão Web opera normalmente com os horários programados offline.

---

## Planejamento

O plano completo por etapas, premissas e recomendações está em [`PLANO_MAESTRO.md`](PLANO_MAESTRO.md).
As regras do projeto estão em [`AGENTS.md`](AGENTS.md).
