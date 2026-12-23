# ZORVIA — Preparação e conexão com Lovable

## Fonte de verdade

- Repositório oficial: https://github.com/israelegp13-gif/ZORVIA
- Branch principal: `main`
- O GitHub deve permanecer como fonte de verdade do código.
- O Lovable deve ser conectado a este repositório existente, e não usado como um projeto independente sem sincronização.

## Estrutura inicial

A aplicação foi iniciada com React, TypeScript e Vite. O ponto de entrada é `src/main.tsx`, a interface inicial está em `src/App.tsx` e os estilos/tokens iniciais estão em `src/index.css`.

## Conectar no Lovable

1. Faça merge da branch de preparação para `main`.
2. No Lovable, escolha importar/conectar um repositório GitHub existente.
3. Autorize o acesso ao GitHub, se solicitado.
4. Selecione `israelegp13-gif/ZORVIA` e a branch `main`.
5. Aguarde a importação e confirme que o preview abre.
6. Faça uma alteração pequena de teste no Lovable e confirme que ela aparece como commit no GitHub.
7. A partir daí, mantenha o fluxo de sincronização ativo e evite editar a mesma linha simultaneamente nos dois ambientes.

## Comandos locais

```bash
npm install
npm run dev
npm run lint
npm run build
```

## Variáveis de ambiente

- Nunca adicionar segredos ao Git.
- Quando integrações forem definidas, documentar nomes de variáveis em `.env.example` com valores vazios ou fictícios.
- Configurar os valores reais somente no painel seguro do serviço correspondente.

## Escopo ainda não implementado

Esta fundação não inclui autenticação, banco de dados, multi-tenancy, CRM, automações, mensageria, pagamentos ou integrações externas. Esses módulos devem ser projetados e implementados em etapas, com testes e decisões registradas.

## Fluxo de trabalho com ChatGPT e GitHub

- Mudanças podem ser preparadas em branches dedicadas e abertas como Pull Requests.
- Revisar o diff, validar testes/build e só então integrar em `main`.
- Mudanças visuais integradas em `main` devem ser sincronizadas no Lovable para validação do preview.
- Não publicar em produção nem alterar dados reais sem autorização explícita.
