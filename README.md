# Busu

App leve, rápido e mobile-first para acompanhar **linhas, horários e GPS ao vivo dos ônibus do Distrito Federal (DF)** — feito para resolver a navegação confusa do DF no Ponto e a instabilidade do Moovit, começando pelas linhas e corredores que você realmente usa no dia a dia.

## Fonte de dados (aberta e pública)

Os dados são obtidos diretamente dos serviços públicos da **SEMOB-DF** (GeoServer WFS):
- Base WFS: `https://geoserver.semob.df.gov.br/geoserver/semob/ows`
- GPS ao vivo: `semob:ultima_posicao` (com filtro `cql_filter` por linha)
- Horários: `semob:Horários das Linhas`
- Itinerários/Linhas: `semob:Linhas de onibus`
- Paradas: `semob:Paradas de onibus` / `semob:ponto_parada_v2025`

> Projeto independente, sem vínculo oficial com a SEMOB-DF ou o GDF.

## Planejamento

O plano completo por etapas, premissas e recomendações de modelo está em [`PLANO_MAESTRO.md`](PLANO_MAESTRO.md).
As regras de acompanhamento estão em [`AGENTS.md`](AGENTS.md).
