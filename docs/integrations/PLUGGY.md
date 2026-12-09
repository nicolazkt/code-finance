# Integração com Meu Pluggy

A Fase 02 oferece um cliente Node.js de leitura e um diagnóstico local. O cliente mantém a chave temporária em memória e devolve respostas validadas. O comando imprime um relatório JSON sanitizado em stdout e eventos operacionais sanitizados em stderr. A aplicação web continua funcionando sem credenciais.

## Configuração pessoal

1. Autorize os próprios bancos no [Meu Pluggy](https://meu.pluggy.ai/). Cada instituição tem consentimento próprio.
2. No [Dashboard da Pluggy](https://dashboard.pluggy.ai/), use a mesma conta, abra **Aplicações → sua aplicação → Demo → Conectar Conta**, selecione **MeuPluggy** e autentique-se. Use o conector MeuPluggy para aproveitar as autorizações existentes.
3. Em **Aplicações**, copie o Client ID e o Client Secret da aplicação. Em **Itens Conectados** na aba Demo, abra cada item para obter seu Item ID.
4. Copie `.env.example` para `.env.local` na raiz e substitua os três placeholders localmente. Separe os Item IDs por vírgula. O cliente aceita até cinco UUIDs distintos, desconsiderando espaços e duplicatas.
5. Execute `npm run pluggy:check`. Use exclusivamente suas próprias conexões.

[Guia do Meu Pluggy](https://meu.pluggy.ai/api-guide) · [Configuração detalhada da Pluggy](https://docs.pluggy.ai/pt/docs/guides/meu-pluggy-personal-use)

| Variável               | Uso                                       |
| ---------------------- | ----------------------------------------- |
| `PLUGGY_CLIENT_ID`     | Client ID da aplicação Pluggy             |
| `PLUGGY_CLIENT_SECRET` | Client Secret da aplicação Pluggy         |
| `PLUGGY_ITEM_IDS`      | Um ou mais Item IDs separados por vírgula |

No PowerShell, use `Copy-Item .env.example .env.local` somente se o arquivo local ainda estiver ausente. Variáveis já exportadas no processo têm precedência sobre o arquivo. O modo com fixtures não carrega `.env.local` e não toca na rede.

## Comandos

```sh
npm run pluggy:check
npm run pluggy:check -- --from 2026-11-01 --to 2026-11-30
npm run pluggy:check -- --from 2026-10-01 --to 2026-11-30 --pages 3 --entities 3
npm run pluggy:check -- --fixtures
npm run --silent pluggy:check -- --fixtures
```

O diagnóstico real usa, por padrão, os últimos 30 dias de calendário em UTC, incluindo o dia final. Fixtures usam fevereiro de 2025 e um relógio fixo. A janela afeta transações bancárias, de cartão e de investimentos. Os demais endpoints devolvem os registros disponíveis até os limites da amostra. As flags `--pages` e `--entities` aceitam de 1 a 5, com padrão 2. O limite de páginas vale por coleção e o de entidades vale por tipo de conta ou investimento em cada conexão. A leitura é sequencial. `--help` lista as opções.

## Endpoints

| Método e caminho                        | Uso                                                          | Parâmetros e paginação                                                             |
| --------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `POST /auth`                            | Obter a API Key temporária                                   | Client ID e Client Secret no corpo                                                 |
| `GET /items/{id}`                       | Consultar conexão, atualização e consentimento               | Item ID configurado explicitamente                                                 |
| `GET /items/{id}/resources`             | Explorar a cobertura declarada do consentimento Open Finance | `page`, `pageSize`. A cobertura varia por conexão                                  |
| `GET /accounts`                         | Consultar contas, cartões e metadados                        | `itemId`, `page`, `pageSize`                                                       |
| `GET /v2/transactions`                  | Consultar lançamentos da conta ou cartão                     | `accountId`, `dateFrom`, `dateTo`, cursor `after`                                  |
| `GET /bills`                            | Explorar faturas do cartão                                   | `accountId`, `page`, `pageSize`. A cobertura varia por conexão                     |
| `GET /v2/investments`                   | Consultar posições de investimento                           | `itemId`, cursor `after`                                                           |
| `GET /v2/investments/{id}/transactions` | Explorar movimentações do investimento                       | ID no caminho, `dateFrom`, `dateTo`, cursor `after`. A cobertura varia por conexão |

O cliente consulta páginas numeradas de 50 registros e segue o cursor v2 opaco até `next: null` ou o limite de amostragem. A API v2 controla o tamanho da página, com até 500 registros conforme a referência. Mantenha host, método, recurso e filtros originais ao seguir o cursor. A associação entre fatura e compra usa `creditCardMetadata.billId` quando retornado. `billForecastDate` usa `YYYY-MM` e indica o período previsto da fatura. [Campos de cartão](https://v2.docs.pluggy.ai/en/reference/transaction/transactions-Update)

O SDK oficial encapsula os mesmos endpoints. O `fetch` do Node.js permite controlar timeout, redirecionamentos, retries, simulação e projeção dos campos com Zod sem instalar o SDK. O cliente não altera recursos bancários. [Autenticação](https://docs.pluggy.ai/pt/docs/authentication) · [Referência oficial](https://docs.pluggy.ai/pt/reference) · [Paginação](https://docs.pluggy.ai/en/reference/basic-concepts) · [SDKs server-side](https://docs.pluggy.ai/en/reference/server-sdks)

## Limites e consentimento

- O acesso gratuito é pessoal, com até cinco conexões e sem uso comercial. A listagem `GET /v2/items` está indisponível nessa modalidade. O Meu Pluggy atualiza as conexões originais automaticamente a cada 24 horas e o proxy reflete essas atualizações. O proxy pessoal não aceita atualização bancária forçada.
- A autorização de leitura do proxy dura um ano e é distinta dos consentimentos de cada banco. O item pode informar `consentExpiresAt` ou `USER_AUTHORIZATION_EXPIRED`. O diagnóstico interrompe a consulta dos produtos desse item quando identifica expiração ou erro de login para evitar interpretar listas vazias como dados zerados.
- Para renovar, repita o login com o conector MeuPluggy na aba Demo. Confira os Item IDs e atualize a configuração local depois da renovação.
- A chave de API dura duas horas. O cliente a reutiliza com margem de 30 segundos e renova uma vez após um 401 em uma leitura. Cada tentativa tem timeout de 8 segundos. Falhas transitórias têm até duas retentativas. Para 429, o cliente prioriza `RateLimit-Reset`, usa `Retry-After` como alternativa e encerra a leitura se a espera indicada exceder 60 segundos.
- Cobertura e histórico variam por instituição e produto. Um 403 ou 404 em uma consulta de produto indica indisponibilidade nessa execução. Em recursos de consentimento, lista vazia com `resourcesCollectedAt` ausente não comprova ausência de cobertura.

[Uso pessoal e renovação](https://docs.pluggy.ai/pt/docs/guides/meu-pluggy-personal-use) · [Recursos do consentimento](https://docs.pluggy.ai/en/reference/items/items-resources) · [Limites da API](https://docs.pluggy.ai/en/reference/rate-limits)

## Segurança e interpretação

O relatório carrega posições ordinais das conexões, estados, contagens, datas extremas das amostras, nomes de campos conhecidos e tipos. Valores financeiros, textos de transações, nomes, credenciais, identificadores bancários e respostas brutas permanecem fora da saída. A inspeção de sinais mostra apenas contagens agregadas. Chaves ainda desconhecidas são descartadas e categorias fora das listas conhecidas aparecem como `other`. Trate fatias pequenas da amostra como informação sobre a execução, especialmente ao compartilhar.

`available` indica registros observados. `empty` indica consulta concluída sem registros no recorte. `partial` indica limite da amostra ou falha em uma parte das consultas agregadas. `unavailable`, `error`, `skipped` e `not-sampled` indicam leituras sem uma medida conclusiva. A autenticação inicial malsucedida ou a configuração inválida encerra o comando com código 1. Uma conexão ou produto inacessível fica identificado no relatório e o diagnóstico prossegue.

Falhas de resposta incluem a operação lógica, a etapa (`schema`, `json` ou `pagination`) e os códigos sanitizados. Para campos do schema, o erro informa o caminho conhecido, o tipo esperado e o tipo recebido. A saída agrupa caminhos de coleção com `[]` e omite valores, índices, chaves desconhecidas e mensagens completas do Zod.

## Sincronização futura

A leitura do cliente consulta os dados já disponíveis na Pluggy. A futura sincronização local deve usar checkpoints por recurso, transações e unicidade de origem no banco para reprocessamento seguro. Diferencie a última atualização bancária da última importação local. Preserve dados anteriores e ajustes manuais após falhas, expiração e amostras incompletas. Em caso de mudança de Item ID, reconcilie a identidade local por evidência disponível, como `providerId` de transações Open Finance quando aplicável. O timestamp mais recente da amostra e os limites do diagnóstico servem para descoberta. A futura sincronização terá critérios próprios para completude e precisão monetária. [Regras financeiras](../FINANCIAL_RULES.md) · [Descoberta de dados](DATA_DISCOVERY.md)
