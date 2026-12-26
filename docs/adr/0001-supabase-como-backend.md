# ADR 0001 — Supabase como backend (banco de dados e autenticação)

- **Status:** aceito
- **Data:** 2026-12-26

## Contexto

A fundação da ZORVIA usa React + TypeScript + Vite e precisa de banco de dados, autenticação e isolamento de dados por estabelecimento (multi-tenant). A arquitetura prioriza autorização no servidor, RLS e coleta mínima de dados pessoais.

## Decisão

Usar o **Supabase** como backend:

- **Postgres** com Row Level Security (RLS) em todas as tabelas expostas.
- **Supabase Auth** para autenticação.
- Cliente oficial `@supabase/supabase-js` no frontend, usando Project URL e chave pública **publishable**.
- A chave `service_role`/secret nunca será enviada ao frontend.
- Projeto ZORVIA atual: região **US West (Oregon) — us-west-2**.
- Schema versionado em `supabase/migrations/`, começando por `businesses`, `profiles`, `business_members` e `customers`.

## Alternativas consideradas

- **Backend próprio (API + Postgres gerenciado):** mais controle, mas exige construir e operar autenticação e infraestrutura.
- **Firebase:** ecossistema maduro, mas o modelo relacional do Postgres combina melhor com estabelecimentos, membros e clientes.
- **Sem backend:** bloquearia o núcleo de relacionamento previsto no MVP.

## Consequências

- O plano gratuito pode pausar projetos após períodos de inatividade e tem limites de uso; revisar o plano antes de operar com clientes reais.
- A autorização mora no banco (RLS), não apenas no frontend.
- Os dados permanecem em Postgres e podem ser exportados.

## Pendências

- Configurar as variáveis locais e de build do Cloudflare conforme `docs/SUPABASE-SETUP.md`.
- Aplicar e verificar a migration inicial no projeto Supabase.
- Implementar Auth e onboarding do primeiro estabelecimento.
- Criar migrations próprias para fidelização e demais módulos após validar suas regras.
