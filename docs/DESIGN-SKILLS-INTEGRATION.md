# ZORVIA — Integração de skills de design e UX

As três skills abaixo foram adicionadas ao repositório a partir de suas fontes públicas:

| Skill | Origem | Uso principal |
|---|---|---|
| Emil Design Engineering | https://github.com/emilkowalski/skills/tree/main/skills/emil-design-eng | Microinterações, animações, feedback e polimento de componentes |
| Frontend Design | https://github.com/anthropics/skills/tree/main/skills/frontend-design | Direção visual, composição, tipografia e crítica de designs genéricos |
| UI/UX Pro Max | https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/tree/main/.claude/skills/ui-ux-pro-max | Heurísticas de UX, acessibilidade, responsividade e padrões de interface |

## Instalação no projeto

Os arquivos `SKILL.md` foram copiados para `.agents/skills/`, estrutura de skills do projeto. O arquivo `AGENTS.md` define quando os agentes devem carregar cada skill e como combiná-las.

## Escopo e limitações

- Emil Design Engineering e Frontend Design foram copiados como arquivos de skill.
- UI/UX Pro Max foi instalado como arquivo de orientação `SKILL.md`. O pacote completo upstream também contém catálogo de dados, scripts Python, referências e CLI; esses componentes não foram copiados nesta etapa. A skill local informa explicitamente essa limitação e proíbe alegar execução de scripts ou leitura de referências ausentes.
- Para obter a busca completa do UI/UX Pro Max, será necessário instalar o pacote/CLI oficial e suas dependências, após confirmar o ambiente de desenvolvimento.
- A presença dos arquivos no GitHub não garante que todo agente externo os carregue automaticamente. O agente precisa respeitar `AGENTS.md` ou configurar a descoberta de skills do seu ambiente.

## Identidade ZORVIA

Todas as skills devem respeitar `docs/BRAND-BOOK.md` e `docs/DESIGN-SYSTEM.md`. A identidade aprovada — Obsidian `#171321`, Electric Violet `#8065E8`, Soft Violet `#B8A8F5`, Deep Purple `#29243A`, Cloud White `#F4F2F8`, Silver `#9B96A8`, Manrope e Inter — continua sendo a fonte de verdade. Recomendações genéricas das skills não autorizam mudar a marca.

## Licenças e atribuição

Os avisos de licença correspondentes estão em `licenses/`:
- Emil Design Engineering: MIT.
- UI/UX Pro Max: MIT.
- Anthropic Frontend Design: Apache License 2.0.

Consulte cada arquivo de licença antes de redistribuir ou modificar os materiais. Os arquivos originais mantêm suas atribuições e cabeçalhos quando fornecidos.
