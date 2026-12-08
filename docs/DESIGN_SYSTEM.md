# Sistema visual

O Code Finance usa uma identidade tipográfica provisória. Geist Sans dá hierarquia às chamadas e legibilidade ao texto, com Geist Mono para informações de ambiente. O nome em texto compõe a assinatura provisória.

## Tokens

| Token institucional | Valor     |
| ------------------- | --------- |
| Ink                 | `#050608` |
| Paper               | `#F4F4F0` |
| Code Blue           | `#0048F5` |

Os valores institucionais permanecem em `src/app/globals.css`. Prefira tokens semânticos para fundo, texto, borda, foco, ações e valores financeiros. O texto de destaque e o anel de foco ganham uma tonalidade de azul mais clara no tema escuro para preservar contraste. Use verde e vermelho com rótulos, sinais ou ícones quando houver significado financeiro.

## Componentes

- A fundação usa tokens compatíveis com shadcn/ui, `components.json` para apontar o registry à estrutura do projeto e um botão local adaptado aos controles de tema.
- O controle de tema oferece sistema, claro e escuro. O padrão acompanha o sistema e as escolhas ficam no navegador. Os botões têm nome acessível, estado pressionado e foco visível.
- A composição é mobile-first, com coluna única em telas pequenas, duas áreas de conteúdo em telas maiores e largura de leitura limitada. Priorize superfícies sólidas, espaçamento consistente e poucos agrupamentos visuais.
- Em alterações de interface, confirme legibilidade, contraste, foco, navegação por teclado e ausência de rolagem horizontal em desktop e mobile. [Temas no shadcn/ui](https://ui.shadcn.com/docs/dark-mode/next)
