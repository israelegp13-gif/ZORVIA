# ZORVIA

**O futuro dos relacionamentos começa aqui.**

ZORVIA é um projeto independente de tecnologia, com posicionamento BeautyTech/SaaS. Seu mercado inicial é beleza e estética humana: salões, manicures, nail designers, estúdios de unhas, cabeleireiros e clínicas de estética.

A proposta é ajudar negócios de beleza a organizar o relacionamento com suas clientes, acompanhar visitas e criar oportunidades de retorno e fidelização.

## Estado atual
A branch de desenvolvimento prepara autenticação, criação do estabelecimento e a fundação multi-tenant. A migration de onboarding ainda aguarda revisão, teste e aprovação antes de ser aplicada no Supabase.

CRM operacional, histórico de atendimentos, programas de fidelidade, RECALL, automações, WhatsApp e INSIGHTS são etapas planejadas. Não anunciar como recursos disponíveis até implementação e validação.

- Site institucional: rota /
- Área de acesso à plataforma: rota /app
- Repositório: GitHub como fonte oficial do código.
- Backend: Supabase (Postgres, Auth e RLS).
- Deploy: Cloudflare Workers.
- Domínio próprio: ainda não configurado; usar a URL workers.dev enquanto isso.

## Identidade
- Direção: tecnológica, futurista, sofisticada, minimalista e humana.
- Paleta: Obsidian #171321, Electric Violet #8065E8, Soft Violet #B8A8F5, Deep Purple #29243A, Cloud White #F4F2F8, Silver #9B96A8.
- Tipografia: Manrope (títulos) e Inter (interfaces e textos).
- Personalidade: inteligente, confiável, humana e moderna.

## Documentação estratégica e técnica
- [MANUAL ZORVIA — estratégia de produto e crescimento](.agents/skills/manual-zorvia/SKILL.md)
- [Contexto de Product Marketing](.agents/product-marketing.md) — fatos do produto, público, mensagens em teste e limites de claims.
- [Visão do Produto](docs/PRODUCT-VISION.md)
- [Estratégia de Negócio](docs/BUSINESS-STRATEGY.md)
- [Roadmap Estratégico](docs/PRODUCT-ROADMAP.md)
- [Roadmap de Engenharia](docs/ROADMAP.md)
- [Checklist de alinhamento e critérios de avanço](docs/ALIGNMENT-CHECKLIST.md)
- [Modelo de Dados](docs/DATABASE.md)
- [Arquitetura](docs/ARCHITECTURE.md)
- [Manual de Marca](docs/BRAND-BOOK.md)
- [Sistema de Design](docs/DESIGN-SYSTEM.md)
- [Configuração do Supabase](docs/SUPABASE-SETUP.md)

## Skills do agente
- [Manual ZORVIA](.agents/skills/manual-zorvia/SKILL.md) — estratégia, aquisição, ativação, retenção, fidelização, recorrência, reativação e métricas.
- [Copywriting](.agents/skills/copywriting/SKILL.md) — copy comercial, mensagens, páginas e conversão, com claims verificáveis.
- [Frontend Design](.agents/skills/frontend-design/SKILL.md) — direção visual.
- [UI/UX Pro Max](.agents/skills/ui-ux-pro-max/SKILL.md) — usabilidade, acessibilidade e responsividade.
- [Emil Design Engineering](.agents/skills/emil-design-eng/SKILL.md) — microinterações e acabamento.
- [SEO](.agents/skills/seo/SKILL.md) — páginas públicas, indexação e aquisição orgânica.

## Princípios de produto
1. Começar com profundidade no mercado de beleza e estética.
2. Projetar uma base expansível sem diluir a especialização inicial.
3. Priorizar a rotina real de profissionais sem conhecimento técnico.
4. Construir uma experiência útil para o negócio e simples para a cliente final.
5. Não prometer funcionalidades, integrações ou resultados ainda não implementados e validados.
6. Fechar jornadas completas antes de ampliar módulos.

## Desenvolvimento local
Requisitos: Node.js 22 e npm.

```bash
npm ci
npm run dev
npm run check:migrations
npm run lint
npm run build
```

Variáveis locais: veja [docs/SUPABASE-SETUP.md](docs/SUPABASE-SETUP.md). Use somente a publishable key no frontend. Nunca exponha service_role ou secret keys.

## Fluxo de contribuição
- Trabalhar em branches de funcionalidade.
- Abrir PR para revisão.
- CI deve passar em validação de migrations, build e lint.
- Migrations remotas exigem revisão e aprovação explícita.
- Não fazer merge ou alterar produção sem autorização.

---

ZORVIA — projeto independente. Não compartilhar identidade, produto ou decisões com outros projetos.
