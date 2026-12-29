# Busu

App leve, rápido e mobile-first (Web + Android APK via Capacitor) para acompanhar **linhas, horários, rotas com integração e GPS ao vivo dos ônibus no Plano Piloto (DF)** — feito para resolver a navegação confusa do DF no Ponto e a instabilidade do Moovit.

## Escopo da v1

- **Área coberta:** Plano Piloto (Asa Norte, Asa Sul, Eixo Monumental, Esplanada, Rodoviária, L2, W3, Eixão, SHLS e Setores de Clubes Norte/Sul).
- **Modal:** somente ônibus (sem Metrô-DF na v1).
- **Rotas com integração:** busca de origem e destino por **endereço/lugar** e por **toque no mapa**, comparando **ônibus direto vs. 1 integração** com destaque explícito do **tempo ganho**.
- **Online vs. offline:**
  - **Online:** GPS ao vivo dos ônibus (com idade do sinal) + ajuste de espera em tempo real nas rotas.
  - **Offline:** catálogo local de linhas, paradas, horários programados e cálculo de rotas pelos horários oficiais.
- **Casos de teste reais (referência da v1):**
  - **Linhas:** `116.1`, `0.011`, `0.032`, `0.031`, `104.1`, `605.1`
  - **Trajetos:**
    1. SQN 411 Norte → Ministério das Comunicações
    2. Ministério das Comunicações → APCEF (Asa Norte)
    3. SQN 411 Norte → Hospital Santa Lúcia Sul
    4. Clube da Aeronáutica → SQN 411 Norte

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

## Desenvolvimento local

```bash
npm install
npm run data:build    # Baixa SEMOB-DF e compila public/data/plano-piloto.json
npm test              # Executa testes unitários e de grafo (Vitest)
npm run build         # Typecheck + build de produção (dist/)
npm run validate:semob # Revalida ao vivo os endpoints da SEMOB-DF
```

## Planejamento

O plano completo por etapas, premissas e recomendações de modelo está em [`PLANO_MAESTRO.md`](PLANO_MAESTRO.md).
As regras de acompanhamento estão em [`AGENTS.md`](AGENTS.md).
