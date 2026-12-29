# Plano Maestro: Busu — App de Ônibus do DF (Horários e GPS ao Vivo)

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
| 1 | 1 | [ ] | Validação das APIs da SEMOB-DF e arquitetura base do Busu | Complexa | **Gemini 4 Neon** | Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5 |
| 2 | 2 | [ ] | Pipeline de catálogo estático (linhas, horários, paradas e traçados) | Intermediária | **Gemini 4 Carbon** | Gemini 4 Neon, Gemini Helium, Claude Opus 5.5 |
| 3 | 2 | [ ] | Favoritos, grupos de linhas, schemaVersion e backup JSON | Intermediária | **Gemini Helium** | Gemini 4 Neon, Claude Sonnet 5.5, Gemini 4 Carbon |
| 4 | 3 | [ ] | Cliente de GPS ao vivo, filtragem de telemetria e estimativa de chegada | Complexa | **Gemini 4 Neon** | Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5 |
| 5 | 3 | [ ] | Interface mobile-first, navegação rápida e visualização de horários | Intermediária | **Gemini 4 Neon** | Claude Sonnet 5.5, Gemini 4 Carbon, Gemini 4 Hydrogen |
| 6 | 4 | [ ] | Mapa interativo ao vivo (linha única e grupos de linhas) | Complexa | **Claude Opus 5.5** | Claude Sonnet 5.5, Gemini 4 Neon, Gemini 4 Carbon |
| 7 | 5 | [ ] | Empacotamento Android, assinatura fixa (ANDROIDKEYSTORE) e 1ª Release | Intermediária | **Gemini 4 Hydrogen** | - |
| 8 | 6 | [ ] | Validação final, ícone 512x512 e preparação para cadastro no HubIA | Simples | **Gemini 4 Hydrogen** | Gemini 4 Neon, Claude Opus 5.5, Gemini 4 Carbon |

## Detalhamento

## [ ] Etapa 1: Validação das APIs da SEMOB-DF e arquitetura base do Busu
- Situação: Não iniciada
- Depende de: nenhuma etapa
- Objetivo: Validar os endpoints públicos do GeoServer da SEMOB-DF (ultima_posicao, Horários das Linhas, Linhas de onibus e Paradas de onibus), mapear schemas, filtros cql_filter e comportamento de CORS, definir a arquitetura offline-first e inicializar o repositório base (Vite + TypeScript + Capacitor + testes + .gitignore Android).
- Entrega verificável: Relatório técnico dos endpoints validados, estrutura base rodando com testes e .gitignore com *.apk, *.aab, *.jks e *.keystore.
- Tipo de trabalho: Programação e engenharia de software
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Neon
- Motivo: indicada no plano (Placares divididos)
- Palpite da IA (Gemini 4 Neon): sem comparação suficiente nesta etapa
- Alternativas: Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5
- Placares: FrontierCode-AA 2.0: Claude Sonnet 5.5 41.9 (max), Gemini Helium 40.2 (xhigh) | LiveBench 2.0 · Coding: Gemini 4 Carbon 83.3, Claude Opus 5.5 79.3, Gemini 4 Neon 79 | Artificial Analysis Coding Agent Index v2.1: Gemini 4 Neon 59 (xhigh), Gemini 4 Carbon 55 (high), Gemini 4 Hydrogen 52 (xhigh)
- Avisos: Alguns placares de código não mediram todos os modelos dentro do Antigravity

## [ ] Etapa 2: Pipeline de catálogo estático (linhas, horários, paradas e traçados)
- Situação: Não iniciada
- Depende de: etapa 1
- Objetivo: Criar script e workflow agendado (GitHub Actions) que baixa, limpa, normaliza e compacta linhas, tabelas de horários (dias úteis, sábado, domingo), paradas e traçados da SEMOB-DF em JSONs leves com índice de busca para consulta instantânea e suporte offline.
- Entrega verificável: Script de extração e compactação com testes unitários, catálogo JSON gerado e workflow diário configurado.
- Tipo de trabalho: Dados e pesquisa
- Dificuldade: Intermediária
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Carbon
- Motivo: indicada no plano (Placares divididos)
- Palpite da IA (Gemini 4 Carbon): sem comparação suficiente nesta etapa
- Alternativas: Gemini 4 Neon, Gemini Helium, Claude Opus 5.5
- Placares: LiveBench 2.0 · Data Analysis: Gemini 4 Carbon 86.5, Gemini 4 Neon 85.3, Gemini 4 Hydrogen 83.2 | LiveBench 2.0 · Research: Gemini 4 Neon 94.5, Gemini 4 Carbon 92.5, Gemini Helium 91.4

## [ ] Etapa 3: Favoritos, grupos de linhas, schemaVersion e backup JSON
- Situação: Não iniciada
- Depende de: etapa 1
- Objetivo: Implementar a camada de persistência local dos dados do usuário (linhas favoritas, grupos personalizados como Ida e Volta, paradas salvas e preferências) com versionamento de schema (schemaVersion), migrações seguras e exportação/importação completa em JSON.
- Entrega verificável: Módulo de persistência com migração de schema, backup/restauração JSON validado e testes unitários.
- Tipo de trabalho: Programação e engenharia de software
- Dificuldade: Intermediária
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini Helium
- Motivo: indicada no plano; nos placares ela não fica à frente das outras, confira (Placares divididos)
- Palpite da IA (Gemini Helium): sem comparação suficiente nesta etapa
- Alternativas: Gemini 4 Neon, Claude Sonnet 5.5, Gemini 4 Carbon
- Placares: FrontierCode-AA 2.0: Claude Sonnet 5.5 41.9 (max), Gemini Helium 40.2 (xhigh) | LiveBench 2.0 · Coding: Gemini 4 Carbon 83.3, Claude Opus 5.5 79.3, Gemini 4 Neon 79 | Artificial Analysis Coding Agent Index v2.1: Gemini 4 Neon 59 (xhigh), Gemini 4 Carbon 55 (high), Gemini 4 Hydrogen 52 (xhigh)
- Avisos: Alguns placares de código não mediram todos os modelos dentro do Antigravity

## [ ] Etapa 4: Cliente de GPS ao vivo, filtragem de telemetria e estimativa de chegada
- Situação: Não iniciada
- Depende de: etapa 2
- Objetivo: Integrar o rastreamento em tempo real via semob:ultima_posicao com cql_filter apenas para as linhas acompanhadas, usando Capacitor HTTP nativo no Android (sem CORS) e proxy leve opcional na Web, descartando pings antigos (>5 min) ou ônibus fora de linha, estimando distância no trajeto e aplicando fallback gracioso para horários programados quando a SEMOB oscilar.
- Entrega verificável: Serviço de telemetria ao vivo com polling controlado, indicador de idade do sinal GPS, fallback em falhas e testes unitários com payloads reais.
- Tipo de trabalho: Programação e engenharia de software
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Neon
- Motivo: indicada no plano (Placares divididos)
- Palpite da IA (Gemini 4 Neon): sem comparação suficiente nesta etapa
- Alternativas: Claude Sonnet 5.5, Gemini 4 Carbon, Claude Opus 5.5
- Placares: FrontierCode-AA 2.0: Claude Sonnet 5.5 41.9 (max), Gemini Helium 40.2 (xhigh) | LiveBench 2.0 · Coding: Gemini 4 Carbon 83.3, Claude Opus 5.5 79.3, Gemini 4 Neon 79 | Artificial Analysis Coding Agent Index v2.1: Gemini 4 Neon 59 (xhigh), Gemini 4 Carbon 55 (high), Gemini 4 Hydrogen 52 (xhigh)
- Avisos: Alguns placares de código não mediram todos os modelos dentro do Antigravity

## [ ] Etapa 5: Interface mobile-first, navegação rápida e visualização de horários
- Situação: Não iniciada
- Depende de: etapa 2, etapa 3
- Objetivo: Construir a interface limpa e responsiva (360-412px, claro/escuro) com foco em velocidade no ponto: tela inicial Meus Ônibus com contagem regressiva da próxima partida, busca instantânea por número ou destino, abas claras de horários (Útil/Sáb/Dom) e gestão simples de favoritos, grupos e backup JSON.
- Entrega verificável: Fluxo completo de telas no navegador mobile e desktop com caminhos relativos, contraste acessível e zero dependência de navegação confusa.
- Tipo de trabalho: Interfaces, design e web
- Dificuldade: Intermediária
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Neon
- Motivo: tem a cota mais folgada entre as suficientes (mais forte: Claude Opus 5.5) (Evidência forte)
- Palpite da IA (Gemini Helium): a evidência a coloca abaixo da mais forte nesta etapa; confira antes de usar
- Alternativas: Claude Sonnet 5.5, Gemini 4 Carbon, Gemini 4 Hydrogen
- Placares: LiveBench 2.0 · Design: Claude Opus 5.5 84.5, Gemini 4 Neon 81.7, Claude Sonnet 5.5 81.3 | Reference-Based Design: Claude Opus 5.5 1843 (max), Claude Sonnet 5.5 1825 (xhigh), Gemini 4 Carbon 1807 (high) | WebDev Arena: Claude Opus 5.5 1819 (max), Claude Sonnet 5.5 1771 (xhigh), Gemini 4 Neon 1759 (xhigh)

## [ ] Etapa 6: Mapa interativo ao vivo (linha única e grupos de linhas)
- Situação: Não iniciada
- Depende de: etapa 4, etapa 5
- Objetivo: Integrar mapa leve (Leaflet ou MapLibre com OpenStreetMap) mostrando traçado Ida/Volta, paradas, localização opcional do usuário e ônibus ao vivo com sentido, velocidade e idade do sinal, permitindo acompanhar múltiplas linhas de um grupo ao mesmo tempo no mesmo mapa.
- Entrega verificável: Mapa responsivo e fluido no mobile e web, troca instantânea de sentido e atualização em tempo real sem travar a interface.
- Tipo de trabalho: Interfaces, design e web
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- Modelo recomendado: Claude Opus 5.5
- Motivo: é a única que chega perto da mais forte (Evidência forte)
- Palpite da IA (Gemini 4 Neon): a evidência a coloca abaixo da mais forte nesta etapa; confira antes de usar
- Alternativas: Claude Sonnet 5.5, Gemini 4 Neon, Gemini 4 Carbon
- Placares: LiveBench 2.0 · Design: Claude Opus 5.5 84.5, Gemini 4 Neon 81.7, Claude Sonnet 5.5 81.3 | Reference-Based Design: Claude Opus 5.5 1843 (max), Claude Sonnet 5.5 1825 (xhigh), Gemini 4 Carbon 1807 (high) | WebDev Arena: Claude Opus 5.5 1819 (max), Claude Sonnet 5.5 1771 (xhigh), Gemini 4 Neon 1759 (xhigh)

## [ ] Etapa 7: Empacotamento Android, assinatura fixa (ANDROIDKEYSTORE) e 1ª Release
- Situação: Não iniciada
- Depende de: etapa 6
- Objetivo: Configurar o app Android via Capacitor com applicationId fixo, android:exported="true", versionCode crescente, versionName igual à tag semver limpa (vX.Y.Z), gerar keystore dedicada para backup do usuário fora da VM e criar workflows de GitHub Pages (web) e Release Android assinada via Secrets (ANDROID_KEYSTORE_*) publicando 1 único APK universal com conferência de SHA-256.
- Entrega verificável: Workflows de Web e APK Release funcionando, verificação via keytool -printcert -jarfile e 1ª release v0.1.0 publicada na main.
- Tipo de trabalho: Aplicativos para celular
- Dificuldade: Intermediária
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Hydrogen
- Motivo: a de menor custo entre as suficientes (mais forte: Gemini 4 Neon) (Evidência limitada)
- Palpite da IA (Gemini 4 Carbon): a evidência não confirma nem contradiz (poucas medições)
- Placares: Android Bench 2.0 · Taxa de aprovação: Gemini 4 Neon 33.3 (xhigh), Gemini 4 Hydrogen 28.7 (xhigh)
- Avisos: Sem medição comparável: Gemini 4 Carbon, Gemini Helium, Claude Opus 5.5, Claude Sonnet 5.5

## [ ] Etapa 8: Validação final, ícone 512x512 e preparação para cadastro no HubIA
- Situação: Não iniciada
- Depende de: etapa 7
- Objetivo: Executar validação ponta a ponta no Android e Web, criar ícone 512x512 do Busu, finalizar README e gerar o trecho pronto de metadados (www/apps.json e PROJETOS.md) e prompt para o usuário cadastrar o Busu no repositório hub-ia sem alterar arquivos fora deste projeto.
- Entrega verificável: Testes e builds verdes, ícone 512x512 no repositório, README pronto e prompt de integração no HubIA entregue.
- Tipo de trabalho: Revisão e escrita de texto
- Dificuldade: Simples
- Onde roda: Agente no repositório
- Modelo recomendado: Gemini 4 Hydrogen
- Motivo: indicada no plano; sem medição desta etapa, e na referência geral ela não fica à frente das outras (Sem medição específica)
- Palpite da IA (Gemini 4 Hydrogen): sem comparação suficiente nesta etapa
- Alternativas: Gemini 4 Neon, Claude Opus 5.5, Gemini 4 Carbon
- Placares: Artificial Analysis Intelligence Index 5.1: Gemini 4 Neon 59 (xhigh), Claude Opus 5.5 55 (max), Gemini 4 Carbon 55 (high) | LiveBench 2.0 · Geral: Gemini 4 Neon 85.7, Claude Opus 5.5 82.3, Gemini 4 Carbon 82.2
