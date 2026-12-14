# PWA, Offline Seguro e Notificações (Web Push)

Documentação da arquitetura de Progressive Web App (PWA), central de notificações persistente e Web Push nativo introduzidos na **Fase 09 — Always On**.

## 1. Progressive Web App (PWA)

- **Manifesto (`src/app/manifest.ts`)**: servido em `/manifest.webmanifest` via Next.js 16 `MetadataRoute.Manifest`, com `name: "Code Finance"`, `start_url: "/app"`, `display: "standalone"`, `theme_color: "#0052FF"`, `background_color: "#F8FAFC"` e ícones locais em `public/icons/` (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png` e `apple-touch-icon.png`).
- **Instalação contextual (`src/components/pwa/pwa-manager.tsx`)**: disponível em **Configurações → Aplicativo instalável (PWA)**. Captura `beforeinstallprompt` somente quando o navegador suporta instalação direta; no iOS Safari, orienta **Compartilhar → Adicionar à Tela de Início**; nunca exibe botão inerte.

## 2. Política de cache e segurança offline (`public/sw.js` e `next.config.ts`)

O Code Finance prioriza **segurança e privacidade** em vez de cache financeiro offline:

- **Recursos em cache (`codefinance-static-v2`)**: exclusivamente `/offline`, `/icons/*` e `/_next/static/*`, somente quando a resposta for `basic`, `2xx` e sem `Cache-Control: no-store`/`private` nem `Set-Cookie`.
- **Nunca em cache**: rotas autenticadas (`/app*`), endpoints (`/api/*`), `/login`, payloads RSC (`RSC: 1`, `_rsc=`, `Next-Router-State-Tree`, `Next-Router-Prefetch`) e requisições `POST`.
- **Cabeçalhos HTTP de rotas privadas (`next.config.ts`)**: `/app/:path*` e `/api/private/:path*` recebem `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate`, `Vary: Cookie` e `X-Content-Type-Options: nosniff`; `/sw.js` recebe `Cache-Control: no-cache, no-store, must-revalidate`.
- **Fallback offline**: navegações sem rede redirecionam para `/offline` — tela estática sem saldos, extratos ou informações privadas.
- **Limpeza isolada por prefixo**: tanto na ativação quanto no logout (`CODEFINANCE_CLEAR_PRIVATE`), o Service Worker limpa exclusivamente caches iniciados por `codefinance-` (sem interferir em outros caches da origem), fecha notificações exibidas e revoga a inscrição Web Push do navegador encerrado.

## 3. Central de notificações, deduplicação atômica e entrega

- **Central persistente (`/app/notificacoes` e sino na barra superior)**: exibe acontecimentos relevantes separados dos Insights analíticos, com filtros por categoria (`subscriptions`, `bills`, `budgets`, `goals`, `sync`, `intelligence`) e não lidas, além de ações de ler, marcar todas, arquivar e excluir. Todas as categorias configuráveis estão integradas ao avaliador determinístico (`evaluateFinancialEvents`).
- **Criação idempotente (`AppNotification.dedupeKey`)**: persistida atomicamente via `createMany({ skipDuplicates: true })` sobre `@@unique([userId, dedupeKey])`. Na primeira execução automática (`notificationBaselineAt`), eventos históricos antigos são suprimidos para evitar flood inicial.
- **Alertas qualificados**: faturas com evidência de pagamento integral não disparam aviso de pendência; alertas de conexão expirada/falha/desatualizada usam transição de estado e janelas de reaviso (3 dias para falha, 7 dias para expirada/desatualizada), evitando repetição diária.
- **Reivindicação atômica e máquina de estados (`NotificationDelivery`)**:
  - Estados explícitos: `pending`, `processing`, `sent`, `retryable_failure`, `failed`, `expired` e `suppressed`.
  - Cada envio reivindica a linha atomicamente via `UPDATE ... WHERE status IN (...)` com `claimToken`, prevenindo condições de corrida entre execuções simultâneas. O protocolo W3C Web Push oferece semântica _best-effort / at-least-once_ na camada de rede, nunca _exactly-once_ garantido.
  - **Recuperação pós-horário silencioso e limite por execução**: alertas gerados durante horário silencioso ou acima do teto de 3 pushes individuais por execução permanecem `pending` com validade temporal (`expiresAt`) e são recuperados na próxima execução disponível. Falhas transitórias (`429`/`5xx`/timeout) recebem backoff exponencial limitado a 3 tentativas.
  - **Limitação da frequência diária**: como o plano Vercel Hobby executa o cron 1× ao dia (janela aproximada **09h00–09h59 no horário de Fortaleza/Brasília, UTC-3**, fora do horário silencioso padrão 22h–08h), caso o titular configure horário silencioso que cubra essa janela matinal, a recuperação ocorrerá apenas na próxima execução disponível dentro da validade do alerta.

## 4. Web Push (VAPID)

- **Padrão W3C sem serviços pagos**: utiliza `web-push` no runtime Node.js com variáveis exclusivamente de servidor: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT` (sem `NEXT_PUBLIC_*`). A chave pública é enviada ao navegador pelo servidor via RSC e `/api/private/push/subscribe`.
- **Validação criptográfica do par VAPID**: `readVapidConfig` verifica formato base64url, chave pública P-256 descomprimida (65 bytes, prefixo `0x04`), chave privada (32 bytes), correspondência criptográfica via ECDH `prime256v1` e `VAPID_SUBJECT` válido (`mailto:` ou `https://` público). A chave privada jamais é registrada em logs ou exposta ao cliente.
- **Consentimento explícito e teste direcionado**: nunca solicita permissão ao entrar no site; o registro exige ação explícita em Configurações. O endpoint `/api/private/push/test` possui rate limiting persistente (máximo 3 envios a cada 5 minutos) e direciona o teste especificamente ao dispositivo solicitado (`endpoint` ou `subscriptionId`).
- **Proteções de segurança (`src/domain/finance/notifications.mts` e `src/server/notifications/web-push.mts`)**:
  - `validatePushEndpoint`: exige `https://` na porta `443`, bloqueia credenciais na URL, hosts privados/loopback/link-local e restringe endpoints a provedores públicos reconhecidos (`fcm.googleapis.com`, `push.apple.com`, `push.services.mozilla.com`, `notify.windows.com`, `wns.windows.com`). O transporte `https.request` do `web-push` não segue redirecionamentos `3xx` e impõe timeout de 10 segundos.
  - `validatePushSubscriptionKeys`: valida `p256dh` (65 bytes, `0x04`) e `auth` (16 bytes) conforme RFC 8291.
  - Limite de 10 dispositivos ativos por proprietário aplicado inclusive na reativação de registros revogados.
  - **Privacidade absoluta (inclusive `tag`)**: por padrão (`detailedPushAllowed = false` ou com valores ocultos), envia apenas cópia genérica e `tag` opaca (`cf-<sha256>`), sem expor estabelecimentos, datas, valores ou IDs financeiros na tela bloqueada.
  - `sanitizeNotificationHref` e `isSafeInternalAppUrl` validam URLs por **origem resolvida e pathname efetivo** (`/app` ou `/app/*`), bloqueando `//`, `\`, credenciais e path traversal (`/app/../login`).
  - Respostas `404`/`410` revogam o dispositivo e expiram entregas pendentes; logout revoga o navegador encerrado; desativar `pushEnabled` suprime entregas pendentes.
- **Validação automatizada vs. dispositivo físico**: a suíte automatizada testa validação VAPID P-256, registro, limite de dispositivos, reivindicação atômica, recuperação de horário silencioso/backoff, revogação `410`, teste direcionado e privacidade com transporte mockado. O recebimento real em iPhone/Safari instalado na Tela de Início deve ser validado diretamente no aparelho em Configurações após o deploy.
- **Experiência em Configurações (Fase 10)**: a seção de Sincronização e Notificações em `/app/configuracoes` foi reorganizada em 6 blocos claros (Resumo compacto, Sincronização diária com detalhes expansíveis, Notificações push com estado do aparelho, Tipos de alertas expansíveis, Preferências de entrega e Dispositivos autorizados) utilizando o mesmo padrão visual iOS-like do restante da página.
