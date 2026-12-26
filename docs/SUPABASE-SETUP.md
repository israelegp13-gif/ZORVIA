# ZORVIA — Configuração do Supabase

A ZORVIA usa Supabase para Postgres, Auth e API. O projeto já criado para este repositório está na região **US West (Oregon) — us-west-2**. Para detalhes da arquitetura, consulte `docs/adr/0001-supabase-como-backend.md`.

## Segurança

- Use somente a Project URL e a chave **publishable** no frontend.
- Nunca use `service_role`, secret key ou senha do banco em variáveis `VITE_*`.
- Não versione `.env.local`.
- As tabelas expostas devem ter RLS habilitado e políticas revisadas.

## Variáveis locais

Na raiz do repositório, crie `.env.local` (Vite carrega este arquivo automaticamente):

```dotenv
VITE_SUPABASE_URL=https://cudbpbtuxpsplfbxnnku.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_sua_chave_publica
```

Use o valor da chave publishable no painel do Supabase em **Project Settings → API Keys**. Não copie a chave secreta.

Depois execute:

```bash
npm install
npm run dev
```

Reinicie o servidor Vite sempre que alterar as variáveis de ambiente.

## Schema inicial

A migration versionada em `supabase/migrations/20261226025354_zorvia_initial_multi_tenant_schema.sql` cria:

- `businesses`: estabelecimentos (tenants).
- `profiles`: perfis associados a usuários do Supabase Auth.
- `business_members`: vínculo e papel de cada membro no estabelecimento.
- `customers`: clientes finais do estabelecimento.

Todas as tabelas têm RLS habilitado. As políticas limitam o acesso aos estabelecimentos dos quais o usuário autenticado é membro.

A migration inicial já consta no histórico remoto como `20261226025354_zorvia_initial_multi_tenant_schema`; não a execute novamente. A migration `20261226030000_foundation_onboarding.sql` está em revisão no PR #5 e ainda não foi aplicada.

**Importante:** RLS e privilégios SQL são camadas diferentes. RLS limita as linhas que o usuário pode acessar; `GRANT` permite que a API chame as operações. A migration de fundação concede DML somente a `authenticated` e mantém as políticas RLS como controle de acesso.

## Configuração no Cloudflare

No painel Cloudflare, abra o projeto que publica a ZORVIA e configure as variáveis para **Production** e **Preview**, conforme os ambientes utilizados:

- `VITE_SUPABASE_URL` = Project URL do projeto ZORVIA.
- `VITE_SUPABASE_PUBLISHABLE_KEY` = chave publishable ativa.

Como Vite incorpora variáveis `VITE_*` durante o build, salve as variáveis e faça um novo deploy/build. Não basta adicioná-las depois que o bundle já foi gerado.

Nunca configure a chave secret/service_role no frontend.

## URLs de autenticação (Auth)

No Supabase, abra **Authentication → URL Configuration** e configure:

- **Site URL:** `https://zorvia.israel-egp13.workers.dev`
- **Redirect URLs:**
  - `https://zorvia.israel-egp13.workers.dev/**` (ambiente principal)
  - `https://*-zorvia.israel-egp13.workers.dev/**` (previews temporários da Cloudflare)
  - `http://localhost:5173/**` (desenvolvimento local)

O cadastro e a recuperação de senha redirecionam para a origem atual da aplicação. O Supabase só aceita destinos que estejam na lista de Redirect URLs; a Site URL é o fallback para e-mails de confirmação e recuperação. Ao comprar e configurar um domínio próprio, atualize a Site URL para o domínio oficial e inclua os caminhos permitidos correspondentes.

Referência: https://supabase.com/docs/guides/auth/redirect-urls

## Verificação da conexão

Com a aplicação iniciada e as variáveis configuradas, o código pode obter o cliente por:

```ts
import { getSupabaseClient } from "./lib/supabase";

const supabase = getSupabaseClient();
const { data, error } = await supabase
  .from("businesses")
  .select("id")
  .limit(1);

if (error) throw error;
console.log("Supabase respondeu à consulta", data);
```

Uma resposta sem erro, mesmo com uma lista vazia, confirma que URL, chave, API e tabela estão acessíveis. A ausência de linhas para um visitante não autenticado é esperada por causa do RLS.

## Próximas etapas

1. Validar em Preview cadastro, confirmação, login, recuperação e persistência de sessão (implementação no PR #5).
2. Revisar e aplicar a migration de fundação; testar a criação do primeiro estabelecimento e o vínculo `owner`.
3. Implementar o CRM usando `customers`, sempre respeitando RLS.
4. Criar migrations específicas para módulos futuros.
