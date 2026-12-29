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

Os dados vêm dos serviços públicos da **SEMOB-DF** (GeoServer WFS):
- Base WFS: `https://geoserver.semob.df.gov.br/geoserver/semob/ows`
- GPS ao vivo: `semob:ultima_posicao` (com filtro `cql_filter` por linha)
- Horários: `semob:Horários das Linhas`
- Itinerários/Linhas: `semob:Linhas de onibus`
- Paradas: `semob:Paradas de onibus` / `semob:ponto_parada_v2025`

> Projeto independente, sem vínculo oficial com a SEMOB-DF ou o GDF.

## Planejamento

O plano completo por etapas, premissas e recomendações de modelo está em [`PLANO_MAESTRO.md`](PLANO_MAESTRO.md).
As regras de acompanhamento estão em [`AGENTS.md`](AGENTS.md).
