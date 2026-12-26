# ZORVIA — Visão do Produto

## Visão
Construir uma plataforma SaaS especializada em relacionamento e fidelização para negócios de beleza, ajudando o empreendedor a organizar a carteira de clientes, acompanhar a jornada entre atendimentos e criar oportunidades de retorno.

A ZORVIA começa em beleza e estética humana. A arquitetura poderá evoluir para outros serviços recorrentes depois de validação, sem diluir a especialização inicial.

## Público e papéis

### Comprador: empreendedor ou gestor
Salões, manicures, nail designers, estúdios de unhas, cabeleireiros, clínicas e centros de estética.

É quem contrata a plataforma e precisa organizar dados e histórico, compreender a frequência de visitas, criar experiências de fidelização, identificar oportunidades de retorno e acompanhar resultados com indicadores compreensíveis.

### Usuária final: cliente do estabelecimento
É quem recebe a experiência de relacionamento criada pelo negócio. Precisa de conveniência, clareza dos benefícios, comunicação respeitosa e facilidade para participar de programas ou retornar.

A experiência B2B deve priorizar a rotina do empreendedor. A experiência da cliente final deve ser simples, mobile-first e transparente.

## Problema
Negócios de beleza dependem de confiança, continuidade e retornos. Muitas vezes, informações ficam espalhadas entre conversas, memória, planilhas e ferramentas desconectadas. Isso dificulta acompanhar a carteira, entender quem está retornando e manter um relacionamento consistente.

Essa descrição é uma hipótese de problema a validar por segmento. A ZORVIA não deve tratar toda profissional de beleza como se tivesse a mesma rotina ou necessidade.

## Proposta de valor
A ZORVIA pretende reunir relacionamento, fidelização, reativação e acompanhamento comercial em uma experiência simples para o negócio e agradável para a cliente final.

**Hierarquia de posicionamento:**
- Categoria: plataforma de relacionamento e fidelização para negócios de beleza.
- Problema: falta de continuidade e organização no relacionamento com clientes.
- Benefício: mais clareza e consistência para acompanhar a carteira e criar oportunidades de retorno.
- Mecanismos: histórico, fidelidade, comunicação, reativação e indicadores — somente quando cada capacidade estiver implementada e validada.

## Mensagem comercial em teste
**Headline:** “Suas clientes têm motivos para voltar.”

**Subheadline:** “A ZORVIA ajuda negócios de beleza a organizar o relacionamento com suas clientes, acompanhar visitas e criar oportunidades de retorno e fidelização.”

Esta mensagem é uma hipótese de copy. Validar com empreendedores antes de adotá-la como posicionamento definitivo. O slogan institucional permanece: **“O futuro dos relacionamentos começa aqui.”**

## Pilares do produto
1. **Relacionamento:** cadastro, contexto e histórico para compreender a jornada da cliente.
2. **Fidelização:** mecanismos transparentes para reconhecer e incentivar a continuidade.
3. **Recorrência e reativação:** identificação de oportunidades de retorno com regras configuráveis.
4. **Inteligência comercial:** indicadores explicáveis, derivados de dados reais.
5. **Automação:** rotinas confiáveis, consentidas, observáveis e controláveis pelo negócio.

## Princípios de experiência
- Fácil de aprender e usar por profissionais sem equipe técnica.
- Priorizar ações claras e próximas do fluxo real de atendimento.
- Mobile-first para rotinas de salão e estúdio, com boa experiência desktop.
- Linguagem acessível, profissional e humana.
- Transparência sobre dados, permissões, consentimento e comunicações.
- Separação clara entre a área do negócio e a experiência da cliente final.
- Estados de carregamento, vazio, erro e sucesso em todos os fluxos.
- Nunca simular dados, envios ou resultados.

## Indicadores de sucesso a validar
- Clientes com retorno dentro do intervalo esperado por segmento.
- Frequência de visitas e tempo entre atendimentos.
- Taxa de adesão e resgate de recompensas.
- Clientes reativadas por campanha.
- Engajamento e opt-out de comunicações.
- Ativação e retenção dos estabelecimentos na plataforma.

Metas numéricas só serão definidas após pesquisa, instrumentação e observação de uso real. Cada indicador deve ter definição, período, população e fonte de dados documentados.

## Estado atual do produto
A branch de desenvolvimento contém a fundação de autenticação, criação inicial do estabelecimento e estrutura multi-tenant em revisão. A migration de onboarding ainda não foi aplicada ao Supabase e os fluxos ainda precisam de teste real.

CRM operacional, histórico de atendimentos, fidelidade, RECALL, automações, WhatsApp e INSIGHTS são capacidades planejadas. Não devem ser anunciadas como funcionalidades disponíveis até serem implementadas, testadas e aprovadas.

## Princípio de evolução
Construir fatias verticais que gerem valor verificável. Uma etapa só está concluída quando interface, regras de backend, persistência, RLS, estados de erro/vazio, testes e validação de uso estiverem prontos.
