# ADR 0001 — Supabase como backend (banco de dados e autenticação)

- **Status:** aceito
- **Data:** 2026-12-26

## Contexto

A fundação da ZORVIA (React + TypeScript + Vite) ainda não tinha banco de
dados nem autenticação. A arquitetura pede isolamento de dados por negócio
(multi-tenant), autorização no servidor, segredos em variáveis de ambiente
e coleta mínima de dados pessoais. O projeto é mantido por uma pessoa, então
operar infraestrutura própria agora custaria tempo sem retorno.

## Decisão

Usar o **Supabase** como backend:

- **Postgres** como banco de dados, com **Row Level Security (RLS)**
  habilitado em todas as tabelas e políticas de isolamento por negócio.
- **Supabase Auth** para autenticação de usuários.
- Cliente oficial `@supabase/supabase-js` no front-end, usando apenas a
  URL do projeto e a chave pública `anon` (publishable). A chave
  `service_role` nunca vai para o front-end.
- Projeto criado na região **São Paulo (`sa-east-1`)**, para menor
  latência para usuários no Brasil.
- Schema versionado em `supabase/migrations/`, começando por `businesses`,
  `profiles`, `business_members` e `customers`.

## Alternativas consideradas

- **Backend próprio (API + Postgres gerenciado):** mais controle, mas exige
  construir e operar autenticação, autorização e infraestrutura desde já.
  Adiado; o Postgres do Supabase mantém a porta aberta para migrar depois.
- **Firebase:** ecossistema maduro, mas banco NoSQL combina menos com o
  modelo relacional multi-tenant (negócios, membros, clientes) e com
  relatórios futuros.
- **Sem backend por enquanto:** bloquearia o núcleo de relacionamento
  (cadastro de clientes) previsto na Fase 2 do roadmap.

## Consequências

- O **plano gratuito** serve para desenvolver: ele **pausa o projeto após
  cerca de 1 semana sem atividade** e **não tem backup automático**. Para
  uso com clientes reais, o plano **Pro (US$ 25/mês)** passa a ser
  necessário — projeto sempre ativo e backups diários.
- A autorização mora no banco (RLS), não no front-end: mesmo com a chave
  pública exposta no navegador, um negócio não acessa dados de outro.
- Dependência de um fornecedor para Auth e APIs geradas; o dado em si fica
  em Postgres padrão, exportável.

## Pendente

- Criar o projeto no Supabase e configurar as variáveis locais
  (passo a passo em `docs/SUPABASE-SETUP.md`).
- Rodar a migration inicial no projeto criado.
- **Loyalty (fidelização)** fica para depois da validação do MVP; entra em
  migration própria, com regras de pontos/selos definidas.
- Política de backup e observabilidade seguem em aberto até o uso real.
