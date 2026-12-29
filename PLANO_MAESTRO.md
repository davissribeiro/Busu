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
| 1 | 1 | [ ] | Validação das APIs da SEMOB-DF (Plano Piloto e 6 linhas-referência) e arquitetura base | Complexa | **Gemini 4 Neon** | Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5 |
| 2 | 2 | [ ] | Pipeline de dados e grafo do Plano Piloto (linhas, horários, paradas e traçados) | Complexa | **Gemini 4 Carbon** | Gemini 4 Neon, Gemini Helium, Claude Opus 5.5 |
| 4 | 2 | [ ] | Dados do usuário (lugares salvos, favoritos, schemaVersion e backup JSON) | Intermediária | **Gemini Helium** | Gemini 4 Neon, Claude Sonnet 5.5, Gemini 4 Carbon |
| 3 | 3 | [ ] | Motor de roteirização com integração (direto vs. baldeação) e busca de endereços | Complexa | **Gemini 4 Neon** | Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5 |
| 5 | 4 | [ ] | Cliente de GPS ao vivo, limpeza de telemetria e ajuste em tempo real nas rotas | Complexa | **Gemini 4 Neon** | Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5 |
| 6 | 4 | [ ] | Interface mobile-first, busca comparativa de rotas e horários | Intermediária | **Gemini 4 Neon** | Claude Sonnet 5.5, Gemini 4 Carbon, Gemini 4 Hydrogen |
| 7 | 5 | [ ] | Mapa interativo ao vivo (rotas com baldeação, linhas e escolha por toque) | Complexa | **Claude Opus 5.5** | Claude Sonnet 5.5, Gemini 4 Neon, Gemini 4 Carbon |
| 8 | 6 | [ ] | Empacotamento Android (Capacitor), assinatura fixa (ANDROIDKEYSTORE) e 1ª Release | Intermediária | **Gemini 4 Hydrogen** | - |
| 9 | 7 | [ ] | Validação final nos 4 trajetos, ícone 512x512 e preparação para cadastro no HubIA | Simples | **Gemini 4 Hydrogen** | Gemini 4 Neon, Claude Opus 5.5, Gemini 4 Carbon |

## Detalhamento

## [ ] Etapa 1: Validação das APIs da SEMOB-DF (Plano Piloto e 6 linhas-referência) e arquitetura base
- Situação: Não iniciada
- Depende de: nenhuma etapa
- Objetivo: Validar os endpoints públicos do GeoServer da SEMOB-DF (ultima_posicao, Horários das Linhas, Linhas de onibus, Paradas de onibus) usando as 6 linhas-referência (116.1, 0.011, 0.032, 0.031, 104.1, 605.1), verificar disponibilidade de tempos entre paradas/GTFS e comportamento de CORS, definir a arquitetura offline-first (catálogo + grafo local + GPS online) e inicializar o repositório base (Vite + TypeScript + Capacitor + testes + .gitignore Android).
- Entrega verificável: Relatório técnico validado com payloads reais das 6 linhas, decisão fechada sobre tempos entre paradas e proxy/CORS na Web, e projeto base rodando testes com .gitignore (*.apk, *.aab, *.jks, *.keystore).
- Tipo de trabalho: Programação e engenharia de software
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Neon
- Motivo: indicada no plano (Placares divididos)
- Palpite da IA (Gemini 4 Neon): sem comparação suficiente nesta etapa
- Alternativas: Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5
- Placares: FrontierCode-AA 2.0: Claude Sonnet 5.5 41.9 (max), Gemini Helium 40.2 (xhigh) | LiveBench 2.0 · Coding: Gemini 4 Carbon 83.3, Claude Opus 5.5 79.3, Gemini 4 Neon 79 | Artificial Analysis Coding Agent Index v2.1: Gemini 4 Neon 59 (xhigh), Gemini 4 Carbon 55 (high), Gemini 4 Hydrogen 52 (xhigh)
- Avisos: Alguns placares de código não mediram todos os modelos dentro do Antigravity

## [ ] Etapa 2: Pipeline de dados e grafo do Plano Piloto (linhas, horários, paradas e traçados)
- Situação: Não iniciada
- Depende de: etapa 1
- Objetivo: Criar script e workflow agendado (GitHub Actions diário) que baixa os dados da SEMOB-DF, aplica o recorte do Plano Piloto (Asa Norte, Asa Sul, Eixo Monumental, Rodoviária, L2, W3, Eixão, SHLS e Setores de Clubes Norte/Sul), monta a sequência ordenada de paradas por sentido, estima tempos de deslocamento entre paradas e gera um pacote JSON compacto (catálogo + grafo de roteirização + índice de busca offline).
- Entrega verificável: Pipeline testado cobrindo as 6 linhas-referência e os 4 trajetos típicos, pacote JSON compacto gerado e workflow diário configurado.
- Tipo de trabalho: Dados e pesquisa
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Carbon
- Motivo: indicada no plano (Placares divididos)
- Palpite da IA (Gemini 4 Carbon): sem comparação suficiente nesta etapa
- Alternativas: Gemini 4 Neon, Gemini Helium, Claude Opus 5.5
- Placares: LiveBench 2.0 · Data Analysis: Gemini 4 Carbon 86.5, Gemini 4 Neon 85.3, Gemini 4 Hydrogen 83.2 | LiveBench 2.0 · Research: Gemini 4 Neon 94.5, Gemini 4 Carbon 92.5, Gemini Helium 91.4

## [ ] Etapa 4: Dados do usuário (lugares salvos, favoritos, schemaVersion e backup JSON)
- Situação: Não iniciada
- Depende de: etapa 1
- Objetivo: Implementar persistência local dos dados do usuário (lugares salvos como Casa e Trabalho, trajetos frequentes, linhas e paradas favoritas e preferências como ganho mínimo de tempo para sugerir baldeação) com versionamento de schema (schemaVersion), migrações seguras e exportação/importação completa em JSON.
- Entrega verificável: Módulo de persistência com migração de schema, exportação/importação JSON validada e testes unitários.
- Tipo de trabalho: Programação e engenharia de software
- Dificuldade: Intermediária
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini Helium
- Motivo: indicada no plano; nos placares ela não fica à frente das outras, confira (Placares divididos)
- Palpite da IA (Gemini Helium): sem comparação suficiente nesta etapa
- Alternativas: Gemini 4 Neon, Claude Sonnet 5.5, Gemini 4 Carbon
- Placares: FrontierCode-AA 2.0: Claude Sonnet 5.5 41.9 (max), Gemini Helium 40.2 (xhigh) | LiveBench 2.0 · Coding: Gemini 4 Carbon 83.3, Claude Opus 5.5 79.3, Gemini 4 Neon 79 | Artificial Analysis Coding Agent Index v2.1: Gemini 4 Neon 59 (xhigh), Gemini 4 Carbon 55 (high), Gemini 4 Hydrogen 52 (xhigh)
- Avisos: Alguns placares de código não mediram todos os modelos dentro do Antigravity

## [ ] Etapa 3: Motor de roteirização com integração (direto vs. baldeação) e busca de endereços
- Situação: Não iniciada
- Depende de: etapa 2
- Objetivo: Implementar motor local de roteirização (estilo RAPTOR) rodando no aparelho sobre o grafo do Plano Piloto (funciona offline por horário programado), comparando ônibus direto vs. 1 integração (caminhada, espera, tempo de viagem, margem mínima de troca e tempo ganho explícito), além de busca de origem/destino por texto (quadras e pontos de Brasília + Nominatim/Photon) e seleção no mapa.
- Entrega verificável: Motor de rotas e geocodificação validados por testes automatizados nos 4 trajetos típicos (SQN 411 para Min. Comunicações, Min. Comunicações para APCEF, SQN 411 para Santa Lúcia Sul, Clube da Aeronáutica para SQN 411).
- Tipo de trabalho: Programação e engenharia de software
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Neon
- Motivo: indicada no plano (Placares divididos)
- Palpite da IA (Gemini 4 Neon): sem comparação suficiente nesta etapa
- Alternativas: Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5
- Placares: FrontierCode-AA 2.0: Claude Sonnet 5.5 41.9 (max), Gemini Helium 40.2 (xhigh) | LiveBench 2.0 · Coding: Gemini 4 Carbon 83.3, Claude Opus 5.5 79.3, Gemini 4 Neon 79 | Artificial Analysis Coding Agent Index v2.1: Gemini 4 Neon 59 (xhigh), Gemini 4 Carbon 55 (high), Gemini 4 Hydrogen 52 (xhigh)
- Avisos: Alguns placares de código não mediram todos os modelos dentro do Antigravity

## [ ] Etapa 5: Cliente de GPS ao vivo, limpeza de telemetria e ajuste em tempo real nas rotas
- Situação: Não iniciada
- Depende de: etapa 3
- Objetivo: Integrar consulta ao vivo em semob:ultima_posicao com cql_filter apenas das linhas da rota ou tela atual, usando CapacitorHttp nativo no Android (sem CORS) e proxy leve gratuito na Web, descartando veículos sem linha ou sinal antigo (>5 min), exibindo idade do sinal GPS e ajustando o tempo de espera das opções direta e com baldeação pela posição real dos ônibus, com fallback claro para horário programado quando offline.
- Entrega verificável: Serviço de telemetria ao vivo com ajuste em tempo real de espera/baldeação, selo claro de online/offline/idade do sinal e testes com payloads reais da SEMOB.
- Tipo de trabalho: Programação e engenharia de software
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Neon
- Motivo: indicada no plano (Placares divididos)
- Palpite da IA (Gemini 4 Neon): sem comparação suficiente nesta etapa
- Alternativas: Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5
- Placares: FrontierCode-AA 2.0: Claude Sonnet 5.5 41.9 (max), Gemini Helium 40.2 (xhigh) | LiveBench 2.0 · Coding: Gemini 4 Carbon 83.3, Claude Opus 5.5 79.3, Gemini 4 Neon 79 | Artificial Analysis Coding Agent Index v2.1: Gemini 4 Neon 59 (xhigh), Gemini 4 Carbon 55 (high), Gemini 4 Hydrogen 52 (xhigh)
- Avisos: Alguns placares de código não mediram todos os modelos dentro do Antigravity

## [ ] Etapa 6: Interface mobile-first, busca comparativa de rotas e horários
- Situação: Não iniciada
- Depende de: etapa 3, etapa 4
- Objetivo: Construir interface limpa e responsiva (360-412px, claro/escuro, caminhos relativos) focada em agilidade: tela inicial com lugares/trajetos rápidos e linhas favoritas, busca de origem/destino por texto ou mapa, cards comparativos destacando ônibus direto vs. 1 integração com tempo ganho, e tela de linha com contagem regressiva da próxima partida, abas Útil/Sáb/Dom e backup JSON.
- Entrega verificável: Fluxo completo de telas no mobile e desktop com navegação intuitiva, contraste acessível e uso offline transparente para horários e rotas programadas.
- Tipo de trabalho: Interfaces, design e web
- Dificuldade: Intermediária
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Neon
- Motivo: tem a cota mais folgada entre as suficientes (mais forte: Claude Opus 5.5) (Evidência forte)
- Palpite da IA (Gemini Helium): a evidência a coloca abaixo da mais forte nesta etapa; confira antes de usar
- Alternativas: Claude Sonnet 5.5, Gemini 4 Carbon, Gemini 4 Hydrogen
- Placares: LiveBench 2.0 · Design: Claude Opus 5.5 84.5, Gemini 4 Neon 81.7, Claude Sonnet 5.5 81.3 | Reference-Based Design: Claude Opus 5.5 1843 (max), Claude Sonnet 5.5 1825 (xhigh), Gemini 4 Carbon 1807 (high) | WebDev Arena: Claude Opus 5.5 1819 (max), Claude Sonnet 5.5 1771 (xhigh), Gemini 4 Neon 1759 (xhigh)

## [ ] Etapa 7: Mapa interativo ao vivo (rotas com baldeação, linhas e escolha por toque)
- Situação: Não iniciada
- Depende de: etapa 5, etapa 6
- Objetivo: Integrar mapa leve otimizado para WebView (Leaflet Canvas ou MapLibre + OpenStreetMap) exibindo escolha de origem/destino por toque, caminhada até o ponto, traçados da rota (incluindo destaque do ponto de baldeação), paradas relevantes e ônibus ao vivo com sentido, velocidade e idade do sinal sem engasgar no celular.
- Entrega verificável: Mapa fluido em mobile/WebView e navegador com visualização de rota direta e integrada, seleção por toque e atualização ao vivo suave.
- Tipo de trabalho: Interfaces, design e web
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- Modelo recomendado: Claude Opus 5.5
- Motivo: é a única que chega perto da mais forte (Evidência forte)
- Palpite da IA (Gemini 4 Neon): a evidência a coloca abaixo da mais forte nesta etapa; confira antes de usar
- Alternativas: Claude Sonnet 5.5, Gemini 4 Neon, Gemini 4 Carbon
- Placares: LiveBench 2.0 · Design: Claude Opus 5.5 84.5, Gemini 4 Neon 81.7, Claude Sonnet 5.5 81.3 | Reference-Based Design: Claude Opus 5.5 1843 (max), Claude Sonnet 5.5 1825 (xhigh), Gemini 4 Carbon 1807 (high) | WebDev Arena: Claude Opus 5.5 1819 (max), Claude Sonnet 5.5 1771 (xhigh), Gemini 4 Neon 1759 (xhigh)

## [ ] Etapa 8: Empacotamento Android (Capacitor), assinatura fixa (ANDROIDKEYSTORE) e 1ª Release
- Situação: Não iniciada
- Depende de: etapa 7
- Objetivo: Configurar o app Android via Capacitor (permissões de geolocalização e CapacitorHttp), applicationId fixo, android:exported="true", versionCode crescente, versionName igual à tag semver limpa (vX.Y.Z), gerar keystore dedicada para backup do usuário fora da VM e criar workflows de GitHub Pages (web) e Release Android assinada via Secrets (ANDROID_KEYSTORE_*) publicando 1 único APK universal com conferência de SHA-256.
- Entrega verificável: Workflows de Web e APK Release funcionando, conferência via keytool -printcert -jarfile e 1ª release v0.1.0 publicada na main.
- Tipo de trabalho: Aplicativos para celular
- Dificuldade: Intermediária
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Hydrogen
- Motivo: a de menor custo entre as suficientes (mais forte: Gemini 4 Neon) (Evidência limitada)
- Palpite da IA (Gemini 4 Carbon): a evidência não confirma nem contradiz (poucas medições)
- Placares: Android Bench 2.0 · Taxa de aprovação: Gemini 4 Neon 33.3 (xhigh), Gemini 4 Hydrogen 28.7 (xhigh)
- Avisos: Sem medição comparável: Gemini 4 Carbon, Gemini Helium, Claude Opus 5.5, Claude Sonnet 5.5

## [ ] Etapa 9: Validação final nos 4 trajetos, ícone 512x512 e preparação para cadastro no HubIA
- Situação: Não iniciada
- Depende de: etapa 8
- Objetivo: Validar ponta a ponta os 4 trajetos típicos no Android e Web (online e offline), criar ícone 512x512 do Busu, finalizar README e preparar o trecho pronto de metadados (www/apps.json e PROJETOS.md) e prompt para o usuário cadastrar o Busu no repositório hub-ia sem alterar arquivos fora deste projeto.
- Entrega verificável: Testes e builds verdes, ícone 512x512 no repositório, README completo e prompt pronto para integração no HubIA.
- Tipo de trabalho: Revisão e escrita de texto
- Dificuldade: Simples
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Hydrogen
- Motivo: indicada no plano; sem medição desta etapa, e na referência geral ela não fica à frente das outras (Sem medição específica)
- Palpite da IA (Gemini 4 Hydrogen): sem comparação suficiente nesta etapa
- Alternativas: Gemini 4 Neon, Claude Opus 5.5, Gemini 4 Carbon
- Placares: Artificial Analysis Intelligence Index 5.1: Gemini 4 Neon 59 (xhigh), Claude Opus 5.5 55 (max), Gemini 4 Carbon 55 (high) | LiveBench 2.0 · Geral: Gemini 4 Neon 85.7, Claude Opus 5.5 82.3, Gemini 4 Carbon 82.2
