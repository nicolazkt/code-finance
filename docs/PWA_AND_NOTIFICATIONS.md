# PWA, Offline Seguro e Notificações (Web Push)

Documentação da arquitetura de Progressive Web App (PWA), central de notificações persistente e Web Push nativo introduzidos na **Fase 09 — Always On**.

## 1. Progressive Web App (PWA)

- **Manifesto (`src/app/manifest.ts`)**: servido em `/manifest.webmanifest` via Next.js 16 `MetadataRoute.Manifest`, com `name: "Code Finance"`, `start_url: "/app"`, `display: "standalone"`, `theme_color: "#0052FF"`, `background_color: "#F8FAFC"` e ícones locais em `public/icons/` (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png` e `apple-touch-icon.png`).
- **Instalação contextual (`src/components/pwa/pwa-manager.tsx`)**: disponível em **Configurações → Aplicativo instalável (PWA)**. Captura `beforeinstallprompt` somente quando o navegador suporta instalação direta; no iOS Safari, orienta **Compartilhar → Adicionar à Tela de Início**; nunca exibe botão inerte.

## 2. Política de cache e segurança offline (`public/sw.js`)

O Code Finance prioriza **segurança e privacidade** em vez de cache financeiro offline:

- **Recursos em cache (`codefinance-static-v1`)**: exclusivamente `/offline`, `/icons/*` e `/_next/static/*`.
- **Nunca em cache**: rotas autenticadas (`/app*`), endpoints (`/api/*`), `/login`, payloads RSC (`RSC: 1`, `_rsc=`) e requisições `POST`.
- **Fallback offline**: navegações sem rede redirecionam para `/offline` — tela estática sem saldos, extratos ou informações privadas.
- **Logout**: `SignOutButton` envia `CODEFINANCE_CLEAR_PRIVATE` ao Service Worker para descartar qualquer cache auxiliar.
- **Cabeçalhos de `/sw.js`** (`next.config.ts`): `Cache-Control: no-cache, no-store, must-revalidate` e `X-Content-Type-Options: nosniff`.

## 3. Central de notificações e deduplicação

- **Central persistente (`/app/notificacoes` e sino na barra superior)**: exibe acontecimentos relevantes separados dos Insights analíticos, com filtros por categoria (`subscriptions`, `bills`, `budgets`, `goals`, `sync`, `intelligence`) e não lidas, além de ações de ler, marcar todas, arquivar e excluir.
- **Deduplicação (`AppNotification.dedupeKey`)**: chave estável por `(userId, tipo, entidade, janela temporal)`, garantindo que reexecuções do agendamento diário jamais gerem notificações duplicadas.
- **Privacidade**: cada notificação persiste textos detalhados (`title`/`body`) e textos estritamente genéricos (`privateTitle`/`privateBody`, sem saldos, faturas, destinatários ou descrições). Quando a ocultação de valores está ativa no servidor, apenas os textos genéricos são enviados ao cliente.

## 4. Web Push (VAPID)

- **Padrão W3C sem serviços pagos**: utiliza `web-push` no runtime Node.js com chaves VAPID configuradas exclusivamente no servidor (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`).
- **Consentimento explícito**: nunca solicita permissão ao entrar no site; o registro ocorre somente quando o titular aciona **Ativar push neste dispositivo** em Configurações.
- **Proteções de segurança (`src/domain/finance/notifications.mts`)**:
  - `validatePushEndpoint`: exige `https://` na porta padrão `443`, bloqueia credenciais na URL, IPs privados/loopback/link-local (`127.*`, `10.*`, `169.254.*`, `192.168.*`, `172.16–31.*`, `localhost`, `::1`) e restringe endpoints a serviços públicos reconhecidos de Web Push (`fcm.googleapis.com`, `push.apple.com`, `push.services.mozilla.com`, `notify.windows.com`, `wns.windows.com`).
  - `sanitizeNotificationHref` e `isSafeInternalAppUrl` no SW aceitam apenas rotas internas `/app*`.
  - Respostas `404` e `410` revogam automaticamente o dispositivo (`revokedAt`); falhas transitórias (`429`/`5xx`) tentam no máximo 2 vezes; erros de entrega nunca falham a sincronização bancária.
- **Horário silencioso e privacidade na tela bloqueada**: avaliados em `America/Sao_Paulo` (padrão 22h–08h) e com `detailedPushAllowed = false` por padrão. Ao tocar na notificação, o navegador abre `/app/...`, que continua protegido pela sessão autenticada.
- **Validação automatizada vs. dispositivo físico**: a suíte automatizada testa registro, deduplicação, revogação `410`, horário silencioso e privacidade com transporte mockado (sem enviar push real). A entrega real em iPhone/Safari instalado na Tela de Início requer validação manual após configurar as chaves VAPID na Vercel Production.
