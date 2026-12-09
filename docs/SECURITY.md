# Segurança

A única página da aplicação é a apresentação do ambiente de desenvolvimento. A página não lê variáveis de integração, não acessa dados financeiros e não usa autenticação. O arquivo [.env.example](../.env.example) contém apenas placeholders. O diagnóstico Meu Pluggy lê variáveis do processo ou de `.env.local` localmente e exibe apenas agregados e metadados sanitizados no terminal. O Git ignora arquivos locais de ambiente, chaves, dumps e artefatos de teste.

## Acesso à instância pessoal

- Implementar Google OAuth com Auth.js e uma lista explícita de identidades autorizadas, mantida no servidor. Validar a identidade verificada do provedor antes de emitir sessão e verificar autorização em cada acesso financeiro. Uma lista ausente ou vazia deve negar acesso.
- Proibir cadastro público. Proteger páginas, Route Handlers, Server Actions e exportações no servidor. Aplicar restrições de propriedade nas consultas. Respostas financeiras devem ficar fora de caches compartilhados.
- Guardar credenciais OAuth, da Pluggy e do banco no ambiente do servidor. Variáveis com essas credenciais jamais usam o prefixo `NEXT_PUBLIC_`. Conceder ao runtime apenas as permissões de banco que seu papel exige.
- Registrar somente estado operacional e erros sanitizados. Excluir payloads bancários, valores, saldos, credenciais, identificadores pessoais e dados de sessão de logs, traces e telemetria. Em caso de exposição, revogar ou rotacionar o segredo e verificar o alcance.
- Usar apenas dados fictícios em seeds, testes, capturas de tela, traces e previews. Antes de publicar código, verificar arquivos versionáveis e histórico em busca de dados sensíveis.

## Isolamento de ambientes

| Ambiente                    | Dados e infraestrutura                                                                                     |
| --------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Desenvolvimento e CI        | Dados fictícios, credenciais próprias quando um serviço for necessário e acesso local ou de teste          |
| Demonstração pública futura | Infraestrutura e credenciais exclusivas, população inteiramente fictícia e sem integração bancária pessoal |
| Produção pessoal futura     | Acesso autenticado e restrito, banco e segredos próprios e dados disponíveis apenas ao usuário autorizado  |

Use projetos, bancos e credenciais separados para demonstração e produção. Previews pertencem a um ambiente de teste isolado. [Google no Auth.js](https://authjs.dev/getting-started/providers/google)
