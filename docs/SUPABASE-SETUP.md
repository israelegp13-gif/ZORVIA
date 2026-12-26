# ZORVIA — Configuração do Supabase

Passo a passo para ligar a aplicação ao Supabase. A decisão e o porquê
estão em `docs/adr/0001-supabase-como-backend.md`. Para publicar o
front-end, veja `docs/CLOUDFLARE-SETUP.md`.

> **Avisos importantes**
>
> - Nunca commite o arquivo `.env` no Git (ele já está no `.gitignore`).
> - Nunca use a chave **`service_role`** (secret key) no front-end. Ela
>   ignora todas as políticas de segurança (RLS). No navegador só entram a
>   URL do projeto e a chave pública **`anon`** (publishable).

## 1. Criar o projeto no Supabase

1. Acesse [supabase.com](https://supabase.com) e entre na sua conta.
2. Clique em **New project** (se for a primeira vez, crie antes uma
   organização).
3. Preencha:
   - **Name:** `zorvia` (ou o nome que preferir).
   - **Database Password:** gere uma senha forte e guarde num gerenciador
     de senhas. Ela não vai para o código nem para o `.env` do front-end.
   - **Region:** **South America (São Paulo)** — `sa-east-1`.
4. Clique em **Create new project** e aguarde a criação terminar.

O plano gratuito basta para desenvolver. Lembre que ele pausa o projeto
após cerca de 1 semana sem atividade e não faz backup automático; com
clientes reais, considere o plano Pro.

## 2. Pegar a URL e a chave pública

1. No projeto criado, abra **Settings > API** (em algumas versões do
   painel: **Project Settings > API Keys**).
2. Copie:
   - **Project URL** — algo como `https://xxxxxxxxxxxx.supabase.co`.
   - **anon public** (publishable key) — a chave pública.
3. Não copie a `service_role` para nenhum arquivo deste repositório.

## 3. Criar o `.env` local

Na raiz do projeto, copie o exemplo e preencha com os valores do passo 2:

```bash
cp .env.example .env
```

```dotenv
VITE_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=sua-chave-anon-aqui
```

Depois rode a aplicação normalmente:

```bash
npm install
npm run dev
```

Sem o `.env`, a landing page continua abrindo; só o código que tentar
usar o Supabase vai mostrar um erro pedindo a configuração.

## 4. Criar as tabelas (migration inicial)

O schema inicial está em
`supabase/migrations/20261226000000_initial_schema.sql`: tabelas
`businesses`, `profiles`, `business_members` e `customers`, todas com
Row Level Security e isolamento por negócio.

### Opção A — SQL Editor (mais simples)

1. No painel do Supabase, abra **SQL Editor**.
2. Clique em **New query**, cole o conteúdo inteiro do arquivo da
   migration e clique em **Run**.
3. Confira em **Table Editor** se as quatro tabelas apareceram e, em
   **Authentication > Policies**, se o RLS está habilitado com as
   políticas criadas.

### Opção B — Supabase CLI

Com a [Supabase CLI](https://supabase.com/docs/guides/cli) instalada e
logada (`supabase login`), na raiz do repositório:

```bash
supabase link --project-ref <ref-do-projeto>
supabase db push
```

O `<ref-do-projeto>` é o trecho da Project URL antes de `.supabase.co`.

## 5. Testar a conexão

Com o `.env` preenchido e a migration rodada, um teste rápido no console
do navegador (com a aplicação aberta via `npm run dev`):

```js
// Temporário, só para testar: cole no console do navegador.
const { createClient } = await import(
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm"
);
const supabase = createClient(
  import.meta.env?.VITE_SUPABASE_URL ?? prompt("Project URL"),
  prompt("anon key"),
);
console.log(await supabase.from("businesses").select("id").limit(1));
```

O esperado, sem usuário logado, é uma resposta **sem erro de conexão** e
sem linhas (o RLS não deixa visitante anônimo enxergar negócio nenhum).
Se voltar erro de rede ou `Invalid API key`, confira a URL e a chave no
`.env` e reinicie o `npm run dev` (variável nova só entra ao reiniciar).

## Próximos passos depois da configuração

- Fluxo de cadastro/login usando o Supabase Auth.
- Criação do primeiro negócio e do vínculo `owner` em `business_members`.
- Cadastro de clientes (`customers`) já isolado por negócio via RLS.
- Loyalty (fidelização) só depois de validar o MVP, em migration própria.
