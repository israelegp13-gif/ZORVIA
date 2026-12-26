# ZORVIA — Roadmap Estratégico de Produto

Este documento apresenta a sequência estratégica. O detalhamento técnico e os critérios de aceite ficam em [ROADMAP.md](ROADMAP.md). As prioridades refletem o MANUAL ZORVIA e devem ser atualizadas com evidências de pesquisa e uso.

## Etapa 0 — Fundação confiável (atual)
Objetivo: permitir que um negócio crie uma conta e configure sua operação inicial com segurança.
- Autenticação, confirmação de e-mail, recuperação de senha e persistência de sessão.
- Multi-tenant com isolamento por negócio.
- Perfil do estabelecimento e papéis de equipe.
- Cadastro inicial de serviços, profissionais e horários.
- CI para build, lint e verificações de migrations.
- Testes reais de Auth, bootstrap, RLS e isolamento entre negócios.

**Saída obrigatória:** usuário consegue entrar, criar um estabelecimento e concluir a configuração inicial; os dados persistem e não atravessam tenants.

## Etapa 1 — Primeiro valor: CRM e histórico
Objetivo: tornar a ZORVIA útil na rotina diária do estabelecimento.
- Cadastro, busca, filtros e perfil de clientes.
- Histórico de atendimentos e serviços executados.
- Registro de origem e consentimento de comunicação.
- Linha do tempo de relacionamento.
- Importação simples e segura, se validada como necessária.
- Dashboard inicial com dados reais e estados vazios.

**Saída obrigatória:** profissional consegue cadastrar uma cliente, registrar um atendimento e consultar seu histórico com isolamento validado.

## Etapa 2 — Fidelização
Objetivo: criar um motivo claro para a cliente acompanhar e valorizar sua continuidade.
- Regras de programas por visitas, valor ou pontos, após validação.
- Cartão digital individual e progresso transparente.
- Ledger imutável de pontos/selos.
- Recompensas, validade, resgates e estornos transacionais.
- QR ou link seguro para identificação.
- Portal mobile-first da cliente.

**Saída obrigatória:** pontos e recompensas são calculados no backend, auditáveis, idempotentes e testados em cenários de estorno e concorrência.

## Etapa 3 — Recorrência e reativação (RECALL)
Objetivo: ajudar o negócio a identificar clientes que podem precisar de atenção.
- Intervalos de retorno configuráveis por segmento e serviço.
- Segmentos de clientes com regras explicáveis.
- Listas de oportunidades de retorno.
- Campanhas e modelos de mensagem.
- Preferências, consentimento, frequência e opt-out.
- Histórico de tentativas e resultados.

**Saída obrigatória:** o negócio consegue identificar uma oportunidade, revisar a mensagem e registrar o resultado sem envio não autorizado.

## Etapa 4 — Comunicação e automação
Objetivo: reduzir trabalho manual sem perder controle e confiança.
- Integrações oficiais com WhatsApp Business e e-mail, após validação técnica e comercial.
- Gatilhos e regras configuráveis.
- Filas, retentativas, idempotência, logs e tratamento de falhas.
- Central de notificações e preferências.
- Limites de frequência e proteção contra mensagens duplicadas.

**Saída obrigatória:** cada envio tem origem, consentimento, estado e resultado auditáveis. Não simular integrações.

## Etapa 5 — Inteligência comercial (INSIGHTS)
Objetivo: transformar dados operacionais em decisões compreensíveis.
- Frequência e intervalo entre visitas.
- Retorno por período e segmento.
- Adesão e resgate de recompensas.
- Resultados de reativação.
- Recomendações explicáveis e relatórios.
- Metas somente depois de estabelecer baseline confiável.

**Saída obrigatória:** todos os indicadores têm definição, fonte e período; nenhuma recomendação depende de dados inventados.

## Etapa 6 — Monetização e escala
Objetivo: validar um SaaS sustentável.
- Planos, limites e benefícios por nível.
- Assinatura, cobrança recorrente, faturas e cancelamento.
- Gateway adequado ao Brasil e webhooks idempotentes.
- Suporte, administração e observabilidade.
- Pilotos com negócios de beleza e evidências de valor.
- Expansão para outros serviços somente após validar o mercado inicial.

**Saída obrigatória:** cobrança, permissões, suporte, segurança e operação foram testados com estabelecimentos reais.

## Regras de priorização
1. Resolver primeiro bloqueios de segurança, integridade e persistência.
2. Entregar uma jornada completa antes de ampliar a lista de módulos.
3. Priorizar tarefas que o empreendedor executa diariamente.
4. Validar linguagem, rotina e disposição a pagar por segmento.
5. Não construir automações antes de existirem dados confiáveis, consentimento e fluxo manual validado.
6. Não anunciar capacidades planejadas como disponíveis.

## Critério geral de avanço
Cada etapa exige: modelo de dados, regras de backend, RLS, interface responsiva com estados completos, testes automatizados, observabilidade mínima, documentação e validação com usuários. A existência de uma tela ou tabela isolada não conclui uma etapa.
