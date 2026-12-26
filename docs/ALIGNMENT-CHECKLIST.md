# ZORVIA — Checklist de Alinhamento com o MANUAL

Este checklist converte o MANUAL ZORVIA em critérios de execução. Atualize-o junto com o roadmap, sem transformar intenção em status de entrega.

## 1. Aquisição
- [x] Identidade e proposta institucional coerentes com BeautyTech.
- [x] Landing pública preservada na rota raiz.
- [x] Área da plataforma separada em /app.
- [ ] Validar a headline “Suas clientes têm motivos para voltar” com empreendedores.
- [ ] Entrevistar profissionais de pelo menos dois segmentos prioritários.
- [ ] Registrar linguagem real, objeções e critérios de compra.
- [ ] Definir CTA e oferta comercial somente quando o fluxo estiver disponível.

## 2. Ativação
- [x] Código de cadastro, login e recuperação de senha.
- [x] Código para criação do estabelecimento com owner.
- [ ] Testar confirmação de e-mail e redirects no Preview.
- [ ] Aplicar migration em ambiente de teste.
- [ ] Concluir cadastro de serviços, profissionais e horários.
- [ ] Permitir retomar o onboarding após sair e entrar.
- [ ] Definir evento de ativação com critério observável.

## 3. Relacionamento
- [ ] Cadastro, busca e perfil de clientes.
- [ ] Histórico de atendimentos.
- [ ] Registro de preferências e consentimento.
- [ ] Fluxos com estados vazios e erros claros.
- [ ] Validar uso diário com profissionais reais.

## 4. Fidelização e recorrência
- [ ] Validar com pesquisa qual mecânica faz sentido para cada segmento.
- [ ] Implementar programa, regras, ledger, recompensas e resgates.
- [ ] Garantir idempotência, estorno e trilha de auditoria.
- [ ] Criar experiência mobile-first para a cliente final.
- [ ] Medir adesão e resgate com definições explícitas.

## 5. Reativação e comunicação
- [ ] Definir intervalos de retorno por serviço com o negócio.
- [ ] Criar segmentos explicáveis de clientes para atenção.
- [ ] Registrar consentimento, frequência e opt-out.
- [ ] Validar fluxo manual de campanha antes de automatizar.
- [ ] Integrar canais oficiais apenas após teste de ponta a ponta.

## 6. Inteligência e crescimento
- [ ] Definir métricas, fontes, períodos e população.
- [ ] Instrumentar ativação, uso, retorno, resgate e reativação.
- [ ] Criar indicadores a partir de dados reais.
- [ ] Executar experimentos de copy com hipótese e métrica primária.
- [ ] Registrar aprendizados no Manual ZORVIA.

## 7. Segurança e confiança
- [ ] Testar isolamento entre pelo menos dois estabelecimentos.
- [ ] Testar papéis, permissões e proteção do último owner.
- [ ] Confirmar políticas de retenção e exclusão de dados.
- [ ] Verificar consentimento e opt-out antes de comunicação.
- [ ] Revisar LGPD, logs, backups e resposta a incidentes.

## Portões para avançar

### Portão A — Fundação
Não avançar para CRM antes de Auth, criação do negócio, RLS e isolamento estarem testados.

### Portão B — Primeiro valor
Não avançar para fidelização antes de cadastrar cliente, registrar atendimento e consultar histórico em um fluxo completo.

### Portão C — Fidelização confiável
Não avançar para campanhas automáticas antes de regras, ledger, recompensas, consentimento e auditoria estarem testados.

### Portão D — Inteligência
Não publicar indicadores ou claims de resultado sem dados reais, definições e período documentados.

## Estado desta revisão
Esta revisão corrige a migration SQL, separa a landing pública da área autenticada, acrescenta verificação estática de migrations ao CI e alinha a documentação. Não significa que a migration foi aplicada, que Auth foi validado em Preview ou que os módulos de CRM e fidelização já existem.
