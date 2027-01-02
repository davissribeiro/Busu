# Plano Maestro: Busu — Ônibus no Plano Piloto (Horários, GPS ao Vivo e Integração)

> Gerado com base nos benchmarks reais do Maestro. Nível de raciocínio (Low/Medium/High): não há dados de benchmark suficientes para recomendar um nível específico; os placares abaixo mostram o esforço que cada fonte mediu.

- Perfil: Android (APK), Web, Dados do usuário

## Premissas iniciais

- **Escopo estrito:** altere apenas arquivos deste repositório/projeto. Se algo precisar mudar em outro projeto (ex.: `hub-ia`, outro app), não edite lá — registre a pendência ou entregue um prompt pronto para o usuário colar na conversa daquele projeto.
- **Entrega pronta (merge direto):** quando concluir e validar com testes, já deixe salvo na branch principal (`main`) — faça commit, push e merge sem parar perguntando se pode fazer merge. Só peça confirmação antes de ações destrutivas/irreversíveis (ex.: apagar dados ou remover secrets sem backup).
- **HubIA (se aplicável):** mantenha compatibilidade com o catálogo (`www/apps.json`), ícone `512×512` e resumo curto, **sem** criar APK ou site falso só para preencher botão. Referência técnica: `https://raw.githubusercontent.com/davissribeiro/hub-ia/main/INTEGRACAO_HUBIA.md`.
- **Android (desde a 1ª release):** assinatura fixa via GitHub Actions Secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) — 1 keystore dedicada por app (facilita eventual publicação/venda na Google Play); entregar o `.jks` ao usuário para backup fora da VM (Drive privado ou download) e não apagar da VM antes da confirmação; nunca `assembleDebug` em release nem `.jks`/senha no repo. `.gitignore` com `*.apk`, `*.aab`, `*.jks`, `*.keystore`; `applicationId` fixo; `versionCode` crescente; `versionName` = tag semver limpa (`vX.Y.Z`, sem `-buildN`); `android:exported="true"` com `MAIN/LAUNCHER`; 1 único `.apk` universal assinado por Release pública; conferir `SHA-256` com `keytool -printcert -jarfile`.
- **Web (mobile-first):** URL pública `https://`, layout responsivo para celular (~360–412px), caminhos relativos (compatível com subcaminho do GitHub Pages) e contraste legível em tema claro/escuro.
- **Dados do usuário:** prever backup/exportação e importação em JSON e versionamento de schema (`schemaVersion` / migração) desde cedo; avisar antes de qualquer mudança que exija desinstalar app antigo.

## Resumo das etapas

| # | Fase | Status | Etapa | Dificuldade | Modelo recomendado | Alternativas |
|---|---|---|---|---|---|---|
| 1 | 1 | [x] | Validação das APIs da SEMOB-DF (Plano Piloto e 6 linhas-referência) e arquitetura base | Complexa | **Gemini 4 Neon** | Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5 |
| 2 | 2 | [x] | Pipeline de dados e grafo do Plano Piloto (linhas, horários, paradas e traçados) | Complexa | **Gemini 4 Neon** | Gemini 4 Carbon, Gemini Helium, Claude Opus 5.5 |
| 4 | 2 | [x] | Dados do usuário (lugares salvos, favoritos, schemaVersion e backup JSON) | Intermediária | **Gemini 4 Neon** | Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5 |
| 3 | 3 | [x] | Motor de roteirização com integração (direto vs. baldeação) e busca de endereços | Complexa | **Gemini 4 Neon** | Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5 |
| 5 | 4 | [x] | Cliente de GPS ao vivo, limpeza de telemetria e ajuste em tempo real nas rotas | Complexa | **Gemini 4 Neon** | Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5 |
| 6 | 4 | [x] | Interface mobile-first, busca comparativa de rotas e horários | Intermediária | **Gemini 4 Neon** | Claude Sonnet 5.5, Gemini 4 Carbon, Gemini 4 Hydrogen |
| 7 | 5 | [x] | Mapa interativo ao vivo (rotas com baldeação, linhas e escolha por toque) | Complexa | **Claude Opus 5.5** | Claude Sonnet 5.5, Gemini 4 Neon, Gemini 4 Carbon |
| 8 | 6 | [x] | Empacotamento Android (Capacitor), assinatura fixa (ANDROIDKEYSTORE) e 1ª Release | Intermediária | **Gemini 4 Hydrogen** | - |
| 9 | 7 | [x] | Validação final nos 4 trajetos, ícone 512x512 e preparação para cadastro no HubIA | Simples | **Gemini 4 Neon** | Claude Opus 5.5, Gemini 4 Carbon, Gemini Helium |
| 10 | 8 | [x] | Correção do pipeline SEMOB-DF (paradas faltantes na Esplanada N1 e nomes de quadras) | Complexa | **Gemini 4 Carbon** | Gemini 4 Neon, Gemini Helium, Claude Opus 5.5 |
| 11 | 8 | [x] | Reforma visual completa do Busu (identidade própria, zero emojis e ícones SVG) | Complexa | **Claude Opus 5.5** | Claude Sonnet 5.5, Gemini 4 Neon, Gemini 4 Carbon |
| 12 | 9 | [x] | Mapa interativo refinado (Carto Voyager minimalista, bolinhas por zoom, trava de arrasto e paradas favoritas) | Complexa | **Claude Opus 5.5** | Claude Sonnet 5.5, Gemini 4 Neon, Gemini 4 Carbon |
| 13 | 9 | [x] | UX de busca, GPS automático, apelidos de lugares, horários clicáveis nas paradas e ETA ao vivo estilo Moovit | Complexa | **Gemini 4 Neon** | Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5 |
| 14 | 10 | [x] | Validação final da revisão, build Web/Android e release v0.2.0 | Intermediária | **Gemini 4 Hydrogen** | - |
| 15 | 11 | [x] | Expansão do recorte geográfico e pipeline SEMOB-DF (A + Granja do Torto) | Complexa | **Gemini 4 Neon** | Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5 |
| 16 | 12 | [ ] | Nomes de paradas, lugares curados e índice de busca offline das novas regiões | Intermediária | **Gemini 4 Neon** | Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5 |
| 17 | 13 | [ ] | Roteirizador, cache offline (SW v3) e ajustes de UI/mapa para a área expandida | Intermediária | **Claude Opus 5.5** | Gemini 4 Neon, Claude Sonnet 5.5, Gemini 4 Carbon |
| 18 | 14 | [ ] | Validação E2E das novas rotas, regressão dos 4 trajetos originais e documentação | Simples | **Gemini 4 Neon** | Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5 |
| 19 | 15 | [ ] | Release v0.3.0 (build Web, sincronização Android Capacitor e merge na main) | Intermediária | **Gemini 4 Hydrogen** | - |

## Detalhamento

## [x] Etapa 1: Validação das APIs da SEMOB-DF (Plano Piloto e 6 linhas-referência) e arquitetura base
- Situação: Concluída
- Depende de: nenhuma etapa
- Objetivo: Validar os endpoints públicos do GeoServer da SEMOB-DF (ultima_posicao, Horários das Linhas, Linhas de onibus, Paradas de onibus) usando as 6 linhas-referência (116.1, 0.011, 0.032, 0.031, 104.1, 605.1), verificar disponibilidade de tempos entre paradas/GTFS e comportamento de CORS, definir a arquitetura offline-first (catálogo + grafo local + GPS online) e inicializar o repositório base (Vite + TypeScript + Capacitor + testes + .gitignore Android).
- Entrega verificável: Relatório técnico validado com payloads reais das 6 linhas, decisão fechada sobre tempos entre paradas e proxy/CORS na Web, e projeto base rodando testes com .gitignore (*.apk, *.aab, *.jks, *.keystore).
- Tipo de trabalho: Programação e engenharia de software
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Neon
- Motivo: empate nos confrontos diretos; lidera mais resultados (Placares divididos)
- Alternativas: Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5
- Placares: FrontierCode-AA 2.0: Claude Sonnet 5.5 41.9 (max), Gemini Helium 40.2 (xhigh) | LiveBench 2.0 · Coding: Gemini 4 Carbon 83.3, Claude Opus 5.5 79.3, Gemini 4 Neon 79 | Artificial Analysis Coding Agent Index v2.1: Gemini 4 Neon 59 (xhigh), Gemini 4 Carbon 55 (high), Gemini 4 Hydrogen 52 (xhigh)
- Avisos: Alguns placares de código não mediram todos os modelos dentro do Antigravity

## [x] Etapa 2: Pipeline de dados e grafo do Plano Piloto (linhas, horários, paradas e traçados)
- Situação: Concluída
- Depende de: etapa 1
- Objetivo: Criar script e workflow agendado (GitHub Actions diário) que baixa os dados da SEMOB-DF, aplica o recorte do Plano Piloto (Asa Norte, Asa Sul, Eixo Monumental, Rodoviária, L2, W3, Eixão, SHLS e Setores de Clubes Norte/Sul), monta a sequência ordenada de paradas por sentido, estima tempos de deslocamento entre paradas e gera um pacote JSON compacto (catálogo + grafo de roteirização + índice de busca offline).
- Entrega verificável: Pipeline testado cobrindo as 6 linhas-referência e os 4 trajetos típicos, pacote JSON compacto gerado e workflow diário configurado.
- Tipo de trabalho: Dados e pesquisa
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Neon
- Motivo: empate em tudo; a primeira na ordem de Meus modelos (Placares divididos)
- Alternativas: Gemini 4 Carbon, Gemini Helium, Claude Opus 5.5
- Placares: LiveBench 2.0 · Data Analysis: Gemini 4 Carbon 86.5, Gemini 4 Neon 85.3, Gemini 4 Hydrogen 83.2 | LiveBench 2.0 · Research: Gemini 4 Neon 94.5, Gemini 4 Carbon 92.5, Gemini Helium 91.4

## [x] Etapa 4: Dados do usuário (lugares salvos, favoritos, schemaVersion e backup JSON)
- Situação: Concluída
- Depende de: etapa 1
- Objetivo: Implementar persistência local dos dados do usuário (lugares salvos como Casa e Trabalho, trajetos frequentes, linhas e paradas favoritas e preferências como ganho mínimo de tempo para sugerir baldeação) com versionamento de schema (schemaVersion), migrações seguras e exportação/importação completa em JSON.
- Entrega verificável: Módulo de persistência com migração de schema, exportação/importação JSON validada e testes unitários.
- Tipo de trabalho: Programação e engenharia de software
- Dificuldade: Intermediária
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Neon
- Motivo: empate nos confrontos diretos; lidera mais resultados (Placares divididos)
- Alternativas: Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5
- Placares: FrontierCode-AA 2.0: Claude Sonnet 5.5 41.9 (max), Gemini Helium 40.2 (xhigh) | LiveBench 2.0 · Coding: Gemini 4 Carbon 83.3, Claude Opus 5.5 79.3, Gemini 4 Neon 79 | Artificial Analysis Coding Agent Index v2.1: Gemini 4 Neon 59 (xhigh), Gemini 4 Carbon 55 (high), Gemini 4 Hydrogen 52 (xhigh)
- Avisos: Alguns placares de código não mediram todos os modelos dentro do Antigravity

## [x] Etapa 3: Motor de roteirização com integração (direto vs. baldeação) e busca de endereços
- Situação: Concluída
- Depende de: etapa 2
- Objetivo: Implementar motor local de roteirização (estilo RAPTOR) rodando no aparelho sobre o grafo do Plano Piloto (funciona offline por horário programado), comparando ônibus direto vs. 1 integração (caminhada, espera, tempo de viagem, margem mínima de troca e tempo ganho explícito), além de busca de origem/destino por texto (quadras e pontos de Brasília + Nominatim/Photon) e seleção no mapa.
- Entrega verificável: Motor de rotas e geocodificação validados por testes automatizados nos 4 trajetos típicos (SQN 411 para Min. Comunicações, Min. Comunicações para APCEF, SQN 411 para Santa Lúcia Sul, Clube da Aeronáutica para SQN 411).
- Tipo de trabalho: Programação e engenharia de software
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Neon
- Motivo: empate nos confrontos diretos; lidera mais resultados (Placares divididos)
- Alternativas: Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5
- Placares: FrontierCode-AA 2.0: Claude Sonnet 5.5 41.9 (max), Gemini Helium 40.2 (xhigh) | LiveBench 2.0 · Coding: Gemini 4 Carbon 83.3, Claude Opus 5.5 79.3, Gemini 4 Neon 79 | Artificial Analysis Coding Agent Index v2.1: Gemini 4 Neon 59 (xhigh), Gemini 4 Carbon 55 (high), Gemini 4 Hydrogen 52 (xhigh)
- Avisos: Alguns placares de código não mediram todos os modelos dentro do Antigravity

## [x] Etapa 5: Cliente de GPS ao vivo, limpeza de telemetria e ajuste em tempo real nas rotas
- Situação: Concluída
- Depende de: etapa 3
- Objetivo: Integrar consulta ao vivo em semob:ultima_posicao com cql_filter apenas das linhas da rota ou tela atual, usando CapacitorHttp nativo no Android (sem CORS) e proxy leve gratuito na Web, descartando veículos sem linha ou sinal antigo (>5 min), exibindo idade do sinal GPS e ajustando o tempo de espera das opções direta e com baldeação pela posição real dos ônibus, com fallback claro para horário programado quando offline.
- Entrega verificável: Serviço de telemetria ao vivo com ajuste em tempo real de espera/baldeação, selo claro de online/offline/idade do sinal e testes com payloads reais da SEMOB.
- Tipo de trabalho: Programação e engenharia de software
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Neon
- Motivo: empate nos confrontos diretos; lidera mais resultados (Placares divididos)
- Alternativas: Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5
- Placares: FrontierCode-AA 2.0: Claude Sonnet 5.5 41.9 (max), Gemini Helium 40.2 (xhigh) | LiveBench 2.0 · Coding: Gemini 4 Carbon 83.3, Claude Opus 5.5 79.3, Gemini 4 Neon 79 | Artificial Analysis Coding Agent Index v2.1: Gemini 4 Neon 59 (xhigh), Gemini 4 Carbon 55 (high), Gemini 4 Hydrogen 52 (xhigh)
- Avisos: Alguns placares de código não mediram todos os modelos dentro do Antigravity

## [x] Etapa 6: Interface mobile-first, busca comparativa de rotas e horários
- Situação: Concluída
- Depende de: etapa 3, etapa 4
- Objetivo: Construir interface limpa e responsiva (360-412px, claro/escuro, caminhos relativos) focada em agilidade: tela inicial com lugares/trajetos rápidos e linhas favoritas, busca de origem/destino por texto ou mapa, cards comparativos destacando ônibus direto vs. 1 integração com tempo ganho, e tela de linha com contagem regressiva da próxima partida, abas Útil/Sáb/Dom e backup JSON.
- Entrega verificável: Fluxo completo de telas no mobile e desktop com navegação intuitiva, contraste acessível e uso offline transparente para horários e rotas programadas.
- Tipo de trabalho: Interfaces, design e web
- Dificuldade: Intermediária
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Neon
- Motivo: tem a cota mais folgada entre as suficientes (mais forte: Claude Opus 5.5) (Evidência forte)
- Alternativas: Claude Sonnet 5.5, Gemini 4 Carbon, Gemini 4 Hydrogen
- Placares: LiveBench 2.0 · Design: Claude Opus 5.5 84.5, Gemini 4 Neon 81.7, Claude Sonnet 5.5 81.3 | Reference-Based Design: Claude Opus 5.5 1843 (max), Claude Sonnet 5.5 1825 (xhigh), Gemini 4 Carbon 1807 (high) | WebDev Arena: Claude Opus 5.5 1819 (max), Claude Sonnet 5.5 1771 (xhigh), Gemini 4 Neon 1759 (xhigh)

## [x] Etapa 7: Mapa interativo ao vivo (rotas com baldeação, linhas e escolha por toque)
- Situação: Concluída
- Depende de: etapa 5, etapa 6
- Objetivo: Integrar mapa leve otimizado para WebView (Leaflet Canvas ou MapLibre + OpenStreetMap) exibindo escolha de origem/destino por toque, caminhada até o ponto, traçados da rota (incluindo destaque do ponto de baldeação), paradas relevantes e ônibus ao vivo com sentido, velocidade e idade do sinal sem engasgar no celular.
- Entrega verificável: Mapa fluido em mobile/WebView e navegador com visualização de rota direta e integrada, seleção por toque e atualização ao vivo suave.
- Tipo de trabalho: Interfaces, design e web
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- Modelo recomendado: Claude Opus 5.5
- Motivo: é a única que chega perto da mais forte (Evidência forte)
- Alternativas: Claude Sonnet 5.5, Gemini 4 Neon, Gemini 4 Carbon
- Placares: LiveBench 2.0 · Design: Claude Opus 5.5 84.5, Gemini 4 Neon 81.7, Claude Sonnet 5.5 81.3 | Reference-Based Design: Claude Opus 5.5 1843 (max), Claude Sonnet 5.5 1825 (xhigh), Gemini 4 Carbon 1807 (high) | WebDev Arena: Claude Opus 5.5 1819 (max), Claude Sonnet 5.5 1771 (xhigh), Gemini 4 Neon 1759 (xhigh)

## [x] Etapa 8: Empacotamento Android (Capacitor), assinatura fixa (ANDROIDKEYSTORE) e 1ª Release
- Situação: Concluída
- Depende de: etapa 7
- Objetivo: Configurar o app Android via Capacitor (permissões de geolocalização e CapacitorHttp), applicationId fixo, android:exported="true", versionCode crescente, versionName igual à tag semver limpa (vX.Y.Z), gerar keystore dedicada para backup do usuário fora da VM e criar workflows de GitHub Pages (web) e Release Android assinada via Secrets (ANDROID_KEYSTORE_*) publicando 1 único APK universal com conferência de SHA-256.
- Entrega verificável: Workflows de Web e APK Release funcionando, conferência via keytool -printcert -jarfile e 1ª release v0.1.0 publicada na main.
- Tipo de trabalho: Aplicativos para celular
- Dificuldade: Intermediária
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Hydrogen
- Motivo: a de menor custo entre as suficientes (mais forte: Gemini 4 Neon) (Evidência limitada)
- Placares: Android Bench 2.0 · Taxa de aprovação: Gemini 4 Neon 33.3 (xhigh), Gemini 4 Hydrogen 28.7 (xhigh)
- Avisos: Sem medição comparável: Gemini 4 Carbon, Gemini Helium, Claude Opus 5.5, Claude Sonnet 5.5

## [x] Etapa 9: Validação final nos 4 trajetos, ícone 512x512 e preparação para cadastro no HubIA
- Situação: Concluída
- Depende de: etapa 8
- Objetivo: Validar ponta a ponta os 4 trajetos típicos no Android e Web (online e offline), criar ícone 512x512 do Busu, finalizar README e preparar o trecho pronto de metadados (www/apps.json e PROJETOS.md) e prompt para o usuário cadastrar o Busu no repositório hub-ia sem alterar arquivos fora deste projeto.
- Entrega verificável: Testes e builds verdes, ícone 512x512 no repositório, README completo e prompt pronto para integração no HubIA.
- Tipo de trabalho: Revisão e escrita de texto
- Dificuldade: Simples
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Neon
- Motivo: vence cada uma das outras nos confrontos diretos (Sem medição específica)
- Alternativas: Claude Opus 5.5, Gemini 4 Carbon, Gemini Helium
- Placares: Artificial Analysis Intelligence Index 5.1: Gemini 4 Neon 59 (xhigh), Claude Opus 5.5 55 (max), Gemini 4 Carbon 55 (high) | LiveBench 2.0 · Geral: Gemini 4 Neon 85.7, Claude Opus 5.5 82.3, Gemini 4 Carbon 82.2

## [x] Etapa 10: Correção do pipeline SEMOB-DF (paradas faltantes na Esplanada N1 e nomes de quadras)
- Situação: Concluída
- Depende de: etapa 9
- Objetivo: Corrigir os defeitos de dados da SEMOB-DF em src/pipeline/build-plano-piloto.ts e regerar public/data/plano-piloto.json: (1) recuperar paradas omitidas em /parada mas presentes em /parada/geojson (incluindo o lado esquerdo/N1 da Esplanada dos Ministérios: 8977-8982 e 8027) via snapping geométrico próximo ao traçado GeoLinhas respeitando sentido e lado da via para não capturar sentido contrário; (2) deduplicar paradas sobrepostas na mesma linha (<15 m, ex.: 7373/7374 e 7380/7381) e corrigir nomes repetidos/errados da SEMOB (ex.: 6 paradas seguidas SQN 408 na linha 0.011 e 8 seguidas SQS 212 no Eixo L Sul) cruzando coordenadas reais com quadras e ministérios do Plano Piloto.
- Entrega verificável: Bundle public/data/plano-piloto.json regerado com paradas N1/S1 da Esplanada completas na 0.011 e demais linhas, nomes sequenciais corretos sem duplicatas, e testes automatizados passando (incluindo linha 0.011 e os 4 trajetos típicos).
- Tipo de trabalho: Dados e pesquisa
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Carbon
- Motivo: indicada no plano (Placares divididos)
- Palpite da IA (Gemini 4 Carbon): sem comparação suficiente nesta etapa
- Alternativas: Gemini 4 Neon, Gemini Helium, Claude Opus 5.5
- Placares: LiveBench 2.0 · Data Analysis: Gemini 4 Carbon 86.5, Gemini 4 Neon 85.3, Gemini 4 Hydrogen 83.2 | LiveBench 2.0 · Research: Gemini 4 Neon 94.5, Gemini 4 Carbon 92.5, Gemini Helium 91.4

## [x] Etapa 11: Reforma visual completa do Busu (identidade própria, zero emojis e ícones SVG)
- Situação: Concluída
- Depende de: etapa 9
- Objetivo: Refazer o design visual do Busu em src/style.css, index.html, src/ui/icons.ts e templates de src/ui/app.ts, src/ui/live-map.ts e src/ui/map-picker.ts: (1) eliminar 100% dos emojis da interface e popups do mapa, criando biblioteca interna de ícones SVG minimalistas; (2) estabelecer identidade visual própria de mobilidade urbana em Brasília (no mesmo padrão de acabamento, tipografia Plus Jakarta Sans + JetBrains Mono tabular, superfícies neutras com bordas finas, topbar/navegação translúcidas e contraste claro/escuro de HubIA e Controle, mas sem copiar o visual deles); (3) destacar linhas favoritas com seção própria e visual diferenciado na aba Linhas; (4) renomear Trajetos frequentes para Trajetos favoritos (preservando chave frequentTrips no JSON de backup); (5) remover o box verde Recomendado acima do mapa.
- Entrega verificável: App com zero emojis, ícones SVG consistentes, design system próprio responsivo (360-412px e desktop, tema claro/escuro), linhas favoritas destacadas, rótulo Trajetos favoritos e banner redundante removido.
- Tipo de trabalho: Interfaces, design e web
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- Modelo recomendado: Claude Opus 5.5
- Motivo: é a única que chega perto da mais forte (Evidência forte)
- Palpite da IA (Claude Opus 5.5): coincide com a sugestão da evidência
- Alternativas: Claude Sonnet 5.5, Gemini 4 Neon, Gemini 4 Carbon
- Placares: LiveBench 2.0 · Design: Claude Opus 5.5 84.5, Gemini 4 Neon 81.7, Claude Sonnet 5.5 81.3 | Reference-Based Design: Claude Opus 5.5 1843 (max), Claude Sonnet 5.5 1825 (xhigh), Gemini 4 Carbon 1807 (high) | WebDev Arena: Claude Opus 5.5 1819 (max), Claude Sonnet 5.5 1771 (xhigh), Gemini 4 Neon 1759 (xhigh)

## [x] Etapa 12: Mapa interativo refinado (Carto Voyager minimalista, bolinhas por zoom, trava de arrasto e paradas favoritas)
- Situação: Concluída
- Depende de: etapa 11
- Objetivo: Aprimorar src/ui/live-map.ts, src/ui/map-picker.ts, src/types/user.ts e src/core/user-store.ts: (1) adotar Carto Voyager como estilo padrão minimalista (menos nomes e ruído visual mantendo cores suaves para vegetação, ruas e prédios) e adicionar alternância nas Configurações entre Minimalista (Voyager) e Detalhado (OpenStreetMap), persistida com compatibilidade de backup JSON; (2) reduzir o tamanho das bolinhas de paradas e ajustá-las dinamicamente ao nível de zoom para nunca cobrir o traçado no zoom out; (3) iniciar o mapa com arrasto travado até o usuário tocar no mapa (preservando rolagem da página e mantendo gesto de pinça), com retorno ao estado travado ao sair ou tocar no botão; (4) destacar discretamente no mapa as paradas marcadas como favoritas.
- Entrega verificável: Mapa com alternância Voyager/OSM persistida no backup, marcadores de paradas proporcionais ao zoom, rolagem da página fluida sem sequestro de arrasto, paradas favoritas destacadas no mapa e testes do store/mapa passando.
- Tipo de trabalho: Interfaces, design e web
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- Modelo recomendado: Claude Opus 5.5
- Motivo: é a única que chega perto da mais forte (Evidência forte)
- Palpite da IA (Claude Opus 5.5): coincide com a sugestão da evidência
- Alternativas: Claude Sonnet 5.5, Gemini 4 Neon, Gemini 4 Carbon
- Placares: LiveBench 2.0 · Design: Claude Opus 5.5 84.5, Gemini 4 Neon 81.7, Claude Sonnet 5.5 81.3 | Reference-Based Design: Claude Opus 5.5 1843 (max), Claude Sonnet 5.5 1825 (xhigh), Gemini 4 Carbon 1807 (high) | WebDev Arena: Claude Opus 5.5 1819 (max), Claude Sonnet 5.5 1771 (xhigh), Gemini 4 Neon 1759 (xhigh)

## [x] Etapa 13: UX de busca, GPS automático, apelidos de lugares, horários clicáveis nas paradas e ETA ao vivo estilo Moovit
- Situação: Concluída
- Depende de: etapa 11
- Objetivo: Aprimorar fluxos em src/ui/app.ts, src/core/geocoder.ts, src/core/realtime-router.ts e src/ui/map-picker.ts: (1) solicitar permissão de GPS logo na abertura do app e manter Minha posição atual sempre como 1ª opção da Origem (pré-preenchida quando no Plano Piloto); (2) incluir Casa, Trabalho e demais lugares salvos no topo do autocomplete de Origem/Destino e ao focar campo vazio, permitindo nome/apelido livre e escolha por texto ou mapa ao salvar/editar um lugar; (3) selecionar automaticamente todo o texto ao clicar em Origem/Destino já preenchidos; (4) minimizar a caixa de busca após clicar em Buscar rotas com barra compacta clicável para expandir; (5) na tela de linha, substituir +3/+7/+12 pelo horário previsto real da próxima partida nas paradas e tornar toda a grade de horários clicável para recalcular os horários das paradas; (6) exibir claramente em verde o tempo restante do ônibus ao vivo até a parada (estilo Moovit) atualizando os contadores automaticamente no DOM sem recarregar a busca nem piscar o mapa.
- Entrega verificável: Fluxos completos de GPS inicial, busca com apelidos salvos, cadastro de lugar com nome livre, busca recolhível, grade clicável com previsão real nas paradas e ETA ao vivo auto-atualizável validados com testes unitários.
- Tipo de trabalho: Programação e engenharia de software
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Neon
- Motivo: indicada no plano (Placares divididos)
- Palpite da IA (Gemini 4 Neon): sem comparação suficiente nesta etapa
- Alternativas: Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5
- Placares: FrontierCode-AA 2.0: Claude Sonnet 5.5 41.9 (max), Gemini Helium 40.2 (xhigh) | LiveBench 2.0 · Coding: Gemini 4 Carbon 83.3, Claude Opus 5.5 79.3, Gemini 4 Neon 79 | Artificial Analysis Coding Agent Index v2.1: Gemini 4 Neon 59 (xhigh), Gemini 4 Carbon 55 (high), Gemini 4 Hydrogen 52 (xhigh)
- Avisos: Alguns placares de código não mediram todos os modelos dentro do Antigravity

## [x] Etapa 14: Validação final da revisão, build Web/Android e release v0.2.0
- Situação: Concluída
- Depende de: etapa 10, etapa 12, etapa 13
- Objetivo: Executar validação completa da revisão (testes unitários, E2E dos 4 trajetos típicos, build Web e sincronização Android Capacitor), incrementar versionCode e preparar release v0.2.0 mantendo assinatura fixa ANDROID_KEYSTORE_* e compatibilidade do backup JSON e HubIA, integrando na main.
- Entrega verificável: Todos os testes e builds verdes, PLANO_MAESTRO.md com etapas 10-14 concluídas e release v0.2.0 publicada na main.
- Tipo de trabalho: Aplicativos para celular
- Dificuldade: Intermediária
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Hydrogen
- Motivo: a de menor custo entre as suficientes (mais forte: Gemini 4 Neon) (Evidência limitada)
- Palpite da IA (Gemini 4 Hydrogen): coincide com a sugestão da evidência
- Placares: Android Bench 2.0 · Taxa de aprovação: Gemini 4 Neon 33.3 (xhigh), Gemini 4 Hydrogen 28.7 (xhigh)
- Avisos: Sem medição comparável: Gemini 4 Carbon, Gemini Helium, Claude Opus 5.5, Claude Sonnet 5.5

## [x] Etapa 15: Expansão do recorte geográfico e pipeline SEMOB-DF (A + Granja do Torto)
- Situação: Concluída
- Depende de: etapa 14
- Objetivo: Atualizar src/config/semob.ts, src/core/semob-normalize.ts e src/pipeline/build-plano-piloto.ts para cobrir as 6 RAs oficiais (BRASÍLIA incluindo Granja do Torto/PQEAT, CRUZEIRO, SUDOESTE/OCTOGONAL incluindo SIG, SIA incluindo SAAN, LAGO NORTE e LAGO SUL incluindo Aeroporto), expandindo os bounds para lat [-15.885, -15.685] e lon [-47.995, -47.785], preservando a regra de somente ônibus e mantendo simplificação de traçados e deduplicação de abrigos gêmeos com desempenho adequado para uso offline. Aplicar obrigatoriamente a auditoria da Etapa 10 às novas regiões: (1) recuperar paradas órfãs de /parada/geojson (sem vínculo em /parada) pela projeção geométrica à mão direita da pista (GeoLinhas); (2) identificar e corrigir abrigos físicos omitidos do /parada/geojson (ex.: terminais/baias como Cruzeiro, Aeroporto, Feira dos Importados, Lago Norte) ou com coordenada deslocada (SEMOB_STOP_COORD_FIXES, no padrão da #8027); (3) colapsar pinos duplicados sobrepostos.
- Entrega verificável: public/data/plano-piloto.json e plano-piloto-meta.json regenerados com dados reais da SEMOB-DF cobrindo todas as 6 RAs e Granja do Torto, com relatório de paradas (incluindo órfãs recuperadas, sintetizadas, deduplicadas e corrigidas), linhas/transferências e tamanho bruto/gzip.
- Tipo de trabalho: Programação e engenharia de software
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Neon
- Motivo: indicada no plano (Placares divididos)
- Palpite da IA (Gemini 4 Neon): sem comparação suficiente nesta etapa
- Alternativas: Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5
- Placares: FrontierCode-AA 2.0: Claude Sonnet 5.5 41.9 (max), Gemini Helium 40.2 (xhigh) | LiveBench 2.0 · Coding: Gemini 4 Carbon 83.3, Claude Opus 5.5 79.3, Gemini 4 Neon 79 | Artificial Analysis Coding Agent Index v2.1: Gemini 4 Neon 59 (xhigh), Gemini 4 Carbon 55 (high), Gemini 4 Hydrogen 52 (xhigh)
- Avisos: Alguns placares de código não mediram todos os modelos dentro do Antigravity

## [ ] Etapa 16: Nomes de paradas, lugares curados e índice de busca offline das novas regiões
- Situação: Não iniciada
- Depende de: etapa 15
- Objetivo: Evoluir src/core/stop-naming.ts e src/data/plano-piloto-places.ts para corrigir sistematicamente paradas sem nome, com nome genérico/repetido ou rotuladas erroneamente pela SEMOB nas 5 novas RAs e na Granja do Torto (no mesmo padrão da Etapa 10: STOP_LANDMARK_OVERRIDES, cleanRawSemobAddress, enrichGenericRoadName e projeção por eixo/quadra onde houver sequências repetidas como SHIN/SHIS/SQSW/CLSW/Cruzeiro/SIA/SAAN/EPAA/PQEAT), corrigir anomalias já identificadas (ex.: #6994 rotulada erroneamente como SHIN QI 8 estando na Asa Norte/UnB) e criar seeds curados e aliases pesquisáveis (Cruzeiro Novo/Velho, Sudoeste CLSW/SQSW, Octogonal AOS, SIG, SIA Trechos, Feira dos Importados, SAAN, Lago Norte CA/QI/Iguatemi/Hospital Sarah, Lago Sul QIs/QLs/Pontão/Ponte das Garças, Aeroporto de Brasília e Granja do Torto/PQEAT).
- Entrega verificável: Relatório de auditoria sem paradas sem nome/repetitivas/trocadas fora de padrão, searchIndex atualizado com cobertura verificada das novas regiões e testes unitários confirmando busca offline imediata para Cruzeiro Novo, Sudoeste, Octogonal, SIG, SIA, SAAN, Lago Norte, Lago Sul, Aeroporto e Granja do Torto.
- Tipo de trabalho: Programação e engenharia de software
- Dificuldade: Intermediária
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Neon
- Motivo: indicada no plano (Placares divididos)
- Palpite da IA (Gemini 4 Neon): sem comparação suficiente nesta etapa
- Alternativas: Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5
- Placares: FrontierCode-AA 2.0: Claude Sonnet 5.5 41.9 (max), Gemini Helium 40.2 (xhigh) | LiveBench 2.0 · Coding: Gemini 4 Carbon 83.3, Claude Opus 5.5 79.3, Gemini 4 Neon 79 | Artificial Analysis Coding Agent Index v2.1: Gemini 4 Neon 59 (xhigh), Gemini 4 Carbon 55 (high), Gemini 4 Hydrogen 52 (xhigh)
- Avisos: Alguns placares de código não mediram todos os modelos dentro do Antigravity

## [ ] Etapa 17: Roteirizador, cache offline (SW v3) e ajustes de UI/mapa para a área expandida
- Situação: Não iniciada
- Depende de: etapa 16
- Objetivo: Ajustar src/core/geocoder.ts, src/core/transit-loader.ts, public/sw.js, src/ui/live-map.ts, src/ui/map-picker.ts, src/ui/place-modal.ts e src/ui/app.ts para: (1) atualizar bounds/limites de escolha no mapa e detecção de GPS dentro da área coberta; (2) invalidar caches antigos promovendo busu-transit-v3 e busu-shell-v5 sem exigir desinstalação nem quebrar userSchemaVersion: 1; (3) atualizar textos de interface substituindo referências restritas a "Plano Piloto" pela descrição clara da nova área (sem emojis, mantendo identidade visual e ícones SVG); (4) validar tempo de resposta do motor RAPTOR com o grafo ampliado.
- Entrega verificável: Build Web limpo, troca de cache validada por testes automatizados, mapa permitindo selecionar pontos de Aeroporto à Granja do Torto e tempo de roteamento fluido validado.
- Tipo de trabalho: Programação e engenharia de software
- Dificuldade: Intermediária
- Onde roda: Agente no repositório
- Modelo recomendado: Claude Opus 5.5
- Motivo: indicada no plano (Placares divididos)
- Palpite da IA (Claude Opus 5.5): sem comparação suficiente nesta etapa
- Alternativas: Gemini 4 Neon, Claude Sonnet 5.5, Gemini 4 Carbon
- Placares: FrontierCode-AA 2.0: Claude Sonnet 5.5 41.9 (max), Gemini Helium 40.2 (xhigh) | LiveBench 2.0 · Coding: Gemini 4 Carbon 83.3, Claude Opus 5.5 79.3, Gemini 4 Neon 79 | Artificial Analysis Coding Agent Index v2.1: Gemini 4 Neon 59 (xhigh), Gemini 4 Carbon 55 (high), Gemini 4 Hydrogen 52 (xhigh)
- Avisos: Alguns placares de código não mediram todos os modelos dentro do Antigravity

## [ ] Etapa 18: Validação E2E das novas rotas, regressão dos 4 trajetos originais e documentação
- Situação: Não iniciada
- Depende de: etapa 17
- Objetivo: Expandir a suíte Vitest com testes de conectividade e roteamento real (direto e com 1 integração) envolvendo Cruzeiro Novo, Sudoeste, SIA/Feira dos Importados, Lago Norte, Aeroporto/Lago Sul e Granja do Torto, mantendo 100% de regressão verde nos 4 trajetos originais e nas 6 linhas-referência. Atualizar README.md, workflows (.github/workflows/update-transit-data.yml, release-android.yml) e docs/hubia-cadastro.md + docs/prompt-hubia.md (sem editar o repo hub-ia).
- Entrega verificável: npm run typecheck, npm test e npm run build verdes; documentação e prompt do HubIA atualizados refletindo a nova cobertura.
- Tipo de trabalho: Programação e engenharia de software
- Dificuldade: Simples
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Neon
- Motivo: indicada no plano (Placares divididos)
- Palpite da IA (Gemini 4 Neon): sem comparação suficiente nesta etapa
- Alternativas: Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5
- Placares: FrontierCode-AA 2.0: Claude Sonnet 5.5 41.9 (max), Gemini Helium 40.2 (xhigh) | LiveBench 2.0 · Coding: Gemini 4 Carbon 83.3, Claude Opus 5.5 79.3, Gemini 4 Neon 79 | Artificial Analysis Coding Agent Index v2.1: Gemini 4 Neon 59 (xhigh), Gemini 4 Carbon 55 (high), Gemini 4 Hydrogen 52 (xhigh)
- Avisos: Alguns placares de código não mediram todos os modelos dentro do Antigravity

## [ ] Etapa 19: Release v0.3.0 (build Web, sincronização Android Capacitor e merge na main)
- Situação: Não iniciada
- Depende de: etapa 18
- Objetivo: Incrementar version/versionCode e versionName para v0.3.0 mantendo assinatura fixa ANDROID_KEYSTORE_*, compatibilidade de backup JSON e regras Android (1 único APK universal assinado, conferência SHA-256 na tag semver limpa v0.3.0), executar npx cap sync android, validar builds e integrar tudo na main com tag v0.3.0.
- Entrega verificável: Release v0.3.0 pronta na main com Web publicada no GitHub Pages, APK universal assinado gerado pelo workflow do GitHub Actions e PLANO_MAESTRO.md com etapas 15-19 concluídas.
- Tipo de trabalho: Aplicativos para celular
- Dificuldade: Intermediária
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Hydrogen
- Motivo: a de menor custo entre as suficientes (mais forte: Gemini 4 Neon) (Evidência limitada)
- Palpite da IA (Gemini 4 Hydrogen): coincide com a sugestão da evidência
- Placares: Android Bench 2.0 · Taxa de aprovação: Gemini 4 Neon 33.3 (xhigh), Gemini 4 Hydrogen 28.7 (xhigh)
- Avisos: Sem medição comparável: Gemini 4 Carbon, Gemini Helium, Claude Opus 5.5, Claude Sonnet 5.5
