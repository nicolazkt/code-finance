# Segurança

A página pública e a tela de login estão disponíveis sem credenciais. A área privada e o handler de sessão verificam a identidade e a lista autorizada no servidor. O diagnóstico Meu Pluggy e os comandos de banco permanecem administrativos e locais. O Git ignora arquivos de ambiente, chaves e artefatos de teste.

## Limites da persistência

- Os comandos verificam o ambiente explícito, a identidade do endpoint remoto e o perfil gravado no banco. Seeds e sincronizações de fixtures são proibidos no ambiente pessoal.
- O CI usa um PostgreSQL descartável, separado do Neon, e nunca carrega `.env.local`. A execução de desenvolvimento usa exclusivamente dados sintéticos.
- O motor aplica chaves compostas por usuário, conexões autorizadas e posse das entidades. A interface pública não importa nem acessa as funções de banco.
- A importação real exige perfil pessoal e autorização explícita no ambiente, além de titular e conexões aprovadas. A seleção administrativa de `.env.personal` isola suas variáveis de `.env.local` e das variáveis herdadas. O arquivo permanece fora do Git. [Controles do banco](DATABASE.md)

## Acesso à instância pessoal

- A autenticação nativa usa scrypt e controle persistente de tentativas. A redefinição administrativa altera o hash e invalida sessões anteriores. A lista de acesso e o vínculo ao proprietário são revalidados no servidor.
- Google OAuth fica desativado por padrão. Quando habilitado, exige e-mail verificado, lista explícita e vínculo estável com o usuário interno.
- O provisionamento é administrativo. Páginas, handlers e futuras ações financeiras devem verificar sessão e propriedade no servidor. Respostas financeiras devem ficar fora de caches compartilhados.
- Guardar credenciais OAuth, da Pluggy e do banco no ambiente do servidor. Variáveis com essas credenciais jamais usam o prefixo `NEXT_PUBLIC_`. Conceder ao runtime apenas as permissões de banco que seu papel exige.
- Registrar somente estado operacional e erros sanitizados. Excluir payloads bancários, valores, saldos, credenciais, identificadores pessoais e dados de sessão de logs, traces e telemetria. Em caso de exposição, revogar ou rotacionar o segredo e verificar o alcance.
- Usar apenas dados fictícios em seeds, testes, capturas de tela, traces e previews. Antes de publicar código, verificar arquivos versionáveis e histórico em busca de dados sensíveis.

Consulte os controles de sessão, CSRF e redirecionamento em [Autenticação](AUTHENTICATION.md).

A visão geral e a página de Contas consultam apenas o proprietário autenticado. O layout complementa a autorização feita junto à consulta. A autenticação na Vercel só é habilitada em Production com perfil pessoal. Segredos pertencem ao runtime servidor de Production. As respostas privadas ficam fora de caches compartilhados e a origem HTTPS usa cookies Secure. Antes de publicar, valide o consumo do scrypt e os controles contra abuso do login no ambiente autorizado. [Preparação da instância pessoal](PERSONAL_SETUP.md)

As rotas de detalhe e os formulários dos módulos financeiros validam UUIDs e identidade do proprietário no servidor. A sincronização usa a proteção de origem das Server Actions e limita o alvo pelo cadastro e pela configuração privada. As respostas da operação exibem apenas estados sanitizados. As transações ficam fora de caches públicos e os testes usam exclusivamente o PostgreSQL descartável.

## Isolamento de ambientes

| Ambiente                    | Dados e infraestrutura                                                                                     |
| --------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Desenvolvimento e CI        | Dados fictícios, credenciais próprias quando um serviço for necessário e acesso local ou de teste          |
| Demonstração pública futura | Infraestrutura e credenciais exclusivas, população inteiramente fictícia e sem integração bancária pessoal |
| Produção pessoal futura     | Acesso autenticado e restrito, banco e segredos próprios e dados disponíveis apenas ao usuário autorizado  |

Use projetos, bancos e credenciais separados para demonstração e produção. Previews pertencem a um ambiente de teste isolado. [Google no Auth.js](https://authjs.dev/getting-started/providers/google)
