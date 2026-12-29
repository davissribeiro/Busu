Cadastre o novo aplicativo **Busu** no catálogo do `hub-ia` (`www/apps.json`, `PROJETOS.md` e ícone em `www/assets/icons/busu.png`), validando `www/apps.json` com `python3 -m json.tool www/apps.json` e mantendo os padrões de `INTEGRACAO_HUBIA.md`:

1. Baixe o ícone `512×512` de `https://raw.githubusercontent.com/davissribeiro/Busu/main/public/icon-512.png` para `www/assets/icons/busu.png`.
2. Adicione esta entrada em `www/apps.json`:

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
  "accentColor": "#0F4C81",
  "developer": "Davi Ribeiro",
  "version": "0.1.0",
  "size": "3,6 MB",
  "platforms": ["Android", "Web"],
  "updatedAt": "2026-12-29",
  "githubRepo": "davissribeiro/Busu",
  "repoUrl": "",
  "apkUrl": "https://github.com/davissribeiro/Busu/releases/download/v0.1.0/busu-v0.1.0-universal.apk",
  "releasesUrl": "https://github.com/davissribeiro/Busu/releases/tag/v0.1.0",
  "websiteUrl": "https://davissribeiro.github.io/Busu/",
  "note": "",
  "summary": "Horários offline, rotas com integração e GPS ao vivo dos ônibus no Plano Piloto (DF).",
  "description": "Aplicativo offline-first (Web e Android) para consultar linhas, paradas e horários oficiais da SEMOB-DF no Plano Piloto, comparar ônibus direto vs. 1 integração com tempo ganho e acompanhar o trajeto e ônibus ao vivo no mapa.",
  "features": [
    "Comparação entre ônibus direto e 1 integração com tempo ganho explícito",
    "Catálogo, paradas, grade Útil/Sábado/Domingo e rotas 100% offline",
    "Mapa interativo leve (Leaflet Canvas + OpenStreetMap) com seleção por toque",
    "GPS ao vivo da SEMOB-DF com idade do sinal e backup completo em JSON"
  ],
  "changelog": [
    "Release inicial v0.1.0 com pacote offline do Plano Piloto, rotas comparativas, mapa ao vivo e APK universal assinado"
  ],
  "highlights": [
    { "title": "Direto vs. Integração", "subtitle": "Mostra exatamente quantos minutos a baldeação economiza" },
    { "title": "Funciona Offline", "subtitle": "Horários, linhas e motor de rotas locais sem depender de rede" },
    { "title": "Mapa e GPS ao vivo", "subtitle": "Traçados, destaque da baldeação e escolha de ponto por toque" }
  ]
}
```

3. Adicione esta linha na tabela de `PROJETOS.md`:

```markdown
| Busu | Utilidades | Em testes | Davi Ribeiro | davissribeiro/Busu | https://davissribeiro.github.io/Busu/ | Android, Web | Horários offline, rotas com integração e GPS ao vivo dos ônibus no Plano Piloto (DF). |
```
