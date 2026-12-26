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

A migration versionada em `supabase/migrations/20261226000000_initial_schema.sql` cria:

- `businesses`: estabelecimentos (tenants).
- `profiles`: perfis associados a usuários do Supabase Auth.
- `business_members`: vínculo e papel de cada membro no estabelecimento.
- `customers`: clientes finais do estabelecimento.

Todas as tabelas têm RLS habilitado. As políticas limitam o acesso aos estabelecimentos dos quais o usuário autenticado é membro.

A migration deve ser aplicada uma única vez ao projeto de desenvolvimento e mantida no GitHub. Não execute novamente manualmente se ela já constar no histórico de migrations.

## Configuração no Cloudflare

No painel Cloudflare, abra o projeto que publica a ZORVIA e configure as variáveis para **Production** e **Preview**, conforme os ambientes utilizados:

- `VITE_SUPABASE_URL` = Project URL do projeto ZORVIA.
- `VITE_SUPABASE_PUBLISHABLE_KEY` = chave publishable ativa.

Como Vite incorpora variáveis `VITE_*` durante o build, salve as variáveis e faça um novo deploy/build. Não basta adicioná-las depois que o bundle já foi gerado.

Nunca configure a chave secret/service_role no frontend.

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

1. Implementar cadastro/login pelo Supabase Auth.
2. Criar o primeiro estabelecimento e o vínculo `owner` em `business_members`.
3. Implementar o CRM usando `customers`, sempre respeitando RLS.
4. Criar migrations específicas para módulos futuros.
