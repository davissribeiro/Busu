# Metadados prontos para cadastro do Busu no HubIA (`davissribeiro/hub-ia`)

> Este arquivo é apenas uma referência local no repositório `Busu`. Conforme as regras de escopo estrito, o cadastro oficial deve ser feito diretamente na conversa/repositório do **`davissribeiro/hub-ia`**.

## 1. Ícone (`512×512`)
- Origem neste repositório: `public/icon-512.png` (também publicado em `https://davissribeiro.github.io/Busu/icon-512.png`).
- Destino no `hub-ia`: `www/assets/icons/busu.png`.

## 2. Entrada pronta para `www/apps.json`

```json
{
  "id": "busu",
  "name": "Busu",
  "shortTag": "Ônibus Plano Piloto",
  "category": "Utilidades",
  "author": "Davi Ribeiro",
  "status": "Em testes",
  "icon": "assets/icons/busu.png",
  "packageName": "io.github.davissribeiro.busu",
  "accentColor": "#1D4ED8",
  "developer": "Davi Ribeiro",
  "version": "0.2.1",
  "size": "3,7 MB",
  "platforms": ["Android", "Web"],
  "updatedAt": "2027-01-02",
  "githubRepo": "davissribeiro/Busu",
  "repoUrl": "",
  "apkUrl": "https://github.com/davissribeiro/Busu/releases/download/v0.2.1/busu-v0.2.1-universal.apk",
  "releasesUrl": "https://github.com/davissribeiro/Busu/releases/tag/v0.2.1",
  "websiteUrl": "https://davissribeiro.github.io/Busu/",
  "note": "",
  "summary": "Horários offline, rotas com integração e GPS ao vivo dos ônibus no Plano Piloto (DF).",
  "description": "Aplicativo offline-first (Web e Android) para consultar linhas, paradas e horários oficiais da SEMOB-DF no Plano Piloto, comparar ônibus direto vs. 1 integração com tempo ganho e acompanhar o trajeto e ônibus ao vivo no mapa.",
  "features": [
    "Comparação entre ônibus direto e 1 integração com tempo ganho explícito",
    "Catálogo, paradas, grade Útil/Sábado/Domingo clicável e rotas 100% offline",
    "Mapa interativo leve (Leaflet Canvas) com modo minimalista/OSM, trava de arrasto e seleção por toque",
    "GPS ao vivo da SEMOB-DF com contagem regressiva na parada e backup completo em JSON"
  ],
  "changelog": [
    "v0.2.1: Correção de cache/Service Worker no Android e Web para invalidar dados antigos (busu-transit-v1) e carregar imediatamente as 365 paradas atualizadas da Esplanada N1/S1 sem precisar desinstalar",
    "v0.2.0: Novo visual minimalista com ícones SVG, dados corrigidos na Esplanada N1/S1 e quadras, mapa com estilo minimalista/OSM, trava de arrasto, busca recolhível com apelidos salvos, grade clicável e ETA ao vivo em verde",
    "Release inicial v0.1.0 com pacote offline do Plano Piloto, rotas comparativas, mapa ao vivo e APK universal assinado"
  ],
  "highlights": [
    { "title": "Direto vs. Integração", "subtitle": "Mostra exatamente quantos minutos a baldeação economiza" },
    { "title": "Funciona Offline", "subtitle": "Horários, linhas e motor de rotas locais sem depender de rede" },
    { "title": "Mapa e GPS ao vivo", "subtitle": "Traçados, destaque da baldeação e escolha de ponto por toque" }
  ]
}
```

## 3. Linha pronta para `PROJETOS.md`

```markdown
| Busu | Utilidades | Em testes | Davi Ribeiro | davissribeiro/Busu | https://davissribeiro.github.io/Busu/ | Android, Web | Horários offline, rotas com integração e GPS ao vivo dos ônibus no Plano Piloto (DF). |
```
