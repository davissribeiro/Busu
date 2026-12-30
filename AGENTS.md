# Regras do projeto

## Acompanhamento do Maestro
- O plano deste projeto e as recomendações de modelo estão em `PLANO_MAESTRO.md`.
- Ao concluir uma etapa do plano, marque a etapa como `[x]` em `PLANO_MAESTRO.md` (e atualize para `Concluída`).
- Sempre que concluir uma etapa (ou quando o usuário perguntar em que ponto estamos), finalize a resposta com este rodapé curto de 2 linhas:
  > **Maestro:** Etapa X concluída (*título*).
  > **Próxima:** Etapa Y (*título*) — **Modelo sugerido:** <modelo de `PLANO_MAESTRO.md`> *(alternativas: ...)*.
- Lembre que quem troca o modelo no menu do Antigravity é o usuário. Não rode o `cli.mjs` de novo em mensagens comuns; consulte novamente apenas se o plano mudar ou se o usuário pedir.

## Premissas do projeto
- Perfil: Android (APK), Web, Dados do usuário.
- **Escopo estrito:** altere apenas arquivos deste repositório/projeto. Se algo precisar mudar em outro projeto (ex.: `hub-ia`, outro app), não edite lá — registre a pendência ou entregue um prompt pronto para o usuário colar na conversa daquele projeto.
- **Entrega pronta (merge direto):** quando concluir e validar com testes, já deixe salvo na branch principal (`main`) — faça commit, push e merge sem parar perguntando se pode fazer merge. Só peça confirmação antes de ações destrutivas/irreversíveis (ex.: apagar dados ou remover secrets sem backup).
- **HubIA (se aplicável):** mantenha compatibilidade com o catálogo (`www/apps.json`), ícone `512×512` e resumo curto, **sem** criar APK ou site falso só para preencher botão. Referência técnica: `https://raw.githubusercontent.com/davissribeiro/hub-ia/main/INTEGRACAO_HUBIA.md`.
- **Android (desde a 1ª release):** assinatura fixa via GitHub Actions Secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) — 1 keystore dedicada por app (facilita eventual publicação/venda na Google Play); entregar o `.jks` ao usuário para backup fora da VM (Drive privado ou download) e não apagar da VM antes da confirmação; nunca `assembleDebug` em release nem `.jks`/senha no repo. `.gitignore` com `*.apk`, `*.aab`, `*.jks`, `*.keystore`; `applicationId` fixo; `versionCode` crescente; `versionName` = tag semver limpa (`vX.Y.Z`, sem `-buildN`); `android:exported="true"` com `MAIN/LAUNCHER`; 1 único `.apk` universal assinado por Release pública; conferir `SHA-256` com `keytool -printcert -jarfile`.
- **Web (mobile-first):** URL pública `https://`, layout responsivo para celular (~360–412px), caminhos relativos (compatível com subcaminho do GitHub Pages) e contraste legível em tema claro/escuro.
- **Dados do usuário:** prever backup/exportação e importação em JSON e versionamento de schema (`schemaVersion` / migração) desde cedo; avisar antes de qualquer mudança que exija desinstalar app antigo.
- **Visual e ícones (zero emojis):** nunca usar emojis ou emotes na interface nem nos popups/marcadores do mapa; usar exclusivamente ícones SVG minimalistas inline. Manter o nível de acabamento, tipografia (`Plus Jakarta Sans` + `JetBrains Mono` tabular para horários/códigos), superfícies neutras, bordas finas e contraste claro/escuro vistos em `hub-ia` e `controle`, porém com identidade visual própria e distinta de mobilidade urbana para o Busu.

