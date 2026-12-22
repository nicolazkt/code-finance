# Política de Segurança — Code Finance

A segurança e a privacidade financeira são pilares estruturais do Code Finance. Este documento descreve como reportar vulnerabilidades com responsabilidade e resume as garantias arquiteturais mantidas no repositório. Para a especificação técnica completa, consulte [docs/SECURITY.md](docs/SECURITY.md).

## Versões suportadas

| Branch / Versão | Suporte a correções de segurança |
| --------------- | -------------------------------- |
| `main`          | Ativo                            |

## Como reportar uma vulnerabilidade

**Não abra issues públicas** para reportar falhas de segurança, vazamento de dados, bypass de autenticação ou vulnerabilidades em dependências.

Utilize o canal privado oficial do repositório:

1. Acesse **GitHub Security Advisories** em [Reportar vulnerabilidade](https://github.com/nicolazkt/code-finance/security/advisories/new).
2. Inclua:
   - Descrição clara do problema e componente afetado;
   - Passos objetivos para reprodução (usando apenas dados sintéticos/fictícios);
   - Impacto estimado e eventual sugestão de mitigação.
3. Aguarde a confirmação inicial antes de divulgar detalhes publicamente.

## Princípios defensivos obrigatórios

- **Isolamento estrito de ambientes (`DatabaseProfile`)**: bancos `demo`, `development`, `test` e `personal` são validados por perfil persistido e hostname. Credenciais e seeds de demonstração são bloqueados em produção e em hosts remotos.
- **Autorização no servidor**: todas as rotas `/app/*`, endpoints `/api/private/*` e Server Actions validam sessão, lista de acesso autorizada e `sessionVersion` no servidor antes de ler ou gravar dados.
- **Zero segredos no cliente**: credenciais de banco, Open Finance (Pluggy), provedor de IA (Groq), `CRON_SECRET` e chaves VAPID nunca recebem prefixo `NEXT_PUBLIC_` e permanecem fora do Git.
- **Privacidade e cache**: rotas autenticadas retornam `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate`, `Vary: Cookie` e cabeçalhos globais defensivos (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `HSTS`). O Service Worker da PWA jamais armazena dados financeiros ou payloads privados.
- **Nance AI somente leitura e opt-in**: exige consentimento explícito por provedor, respeita a ocultação de valores no servidor (`valuesHidden`) com redação integral antes do envio ao cliente e nunca executa mutações financeiras.
- **Dados sintéticos em testes e documentação**: nunca inclua extratos reais, identificadores bancários, chaves de API ou arquivos `.env*` em commits, issues ou Pull Requests.

## Referências relacionadas

- [Segurança arquitetural (docs/SECURITY.md)](docs/SECURITY.md)
- [Autenticação e controle de sessões (docs/AUTHENTICATION.md)](docs/AUTHENTICATION.md)
- [PWA, cache offline e Web Push (docs/PWA_AND_NOTIFICATIONS.md)](docs/PWA_AND_NOTIFICATIONS.md)
- [Nance AI — privacidade e cotas (docs/NANCE_AI.md)](docs/NANCE_AI.md)
