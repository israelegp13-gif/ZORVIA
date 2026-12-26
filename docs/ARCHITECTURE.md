# ZORVIA — Arquitetura (Diretrizes Iniciais)

Este documento registra princípios e domínios conceituais. Não representa uma arquitetura técnica já implementada ou validada.

## Princípios

- Separação clara entre interface, regras de negócio e persistência.
- Autorização no servidor para operações sensíveis.
- Isolamento de dados por negócio/conta (multi-tenant), caso confirmado no desenho do produto.
- Modelagem explícita de usuários, negócios, clientes, programas de fidelização e eventos de relacionamento.
- Auditoria de ações relevantes e tratamento seguro de dados pessoais.
- Integrações externas desacopladas por adaptadores.
- Testes automatizados para regras críticas.

## Domínios conceituais

- **Identity & Access:** autenticação, usuários, papéis e permissões.
- **Business:** perfil, configurações e equipe do negócio.
- **Customers:** cadastro e histórico de clientes.
- **Loyalty:** regras, pontos, selos ou recompensas, conforme MVP validado.
- **Connect:** comunicação e preferências de contato.
- **Recall:** segmentos e fluxos de reativação.
- **Insights:** indicadores e relatórios.
- **Automations:** regras e execução de rotinas automatizadas.

## Segurança e privacidade

- Coletar apenas dados necessários.
- Definir base legal, finalidade e retenção para dados pessoais.
- Registrar e respeitar consentimentos e preferências de comunicação.
- Aplicar controle de acesso por função e negócio.
- Proteger segredos em variáveis de ambiente; nunca versionar credenciais.
- Planejar backup, monitoramento e resposta a incidentes.

## Decisões técnicas

Decididas, registradas em ADRs:

- **Banco de dados e autenticação:** Supabase (Postgres + Auth + RLS), região US West (Oregon) — ver [ADR 0001](adr/0001-supabase-como-backend.md) e o passo a passo em [SUPABASE-SETUP.md](SUPABASE-SETUP.md).
- **Hospedagem do front-end e domínio:** Cloudflare (Pages + DNS) — ver [ADR 0002](adr/0002-cloudflare-hospedagem-e-dominio.md) e o passo a passo em [CLOUDFLARE-SETUP.md](CLOUDFLARE-SETUP.md).

Continuam pendentes: fila de tarefas, integrações de mensagens, estratégia de observabilidade e política de backup. Registrar decisões relevantes em ADRs.
