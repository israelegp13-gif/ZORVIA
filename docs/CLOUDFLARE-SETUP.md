# ZORVIA — Deploy na Cloudflare Pages e domínio

Passo a passo para publicar o front-end na Cloudflare. A decisão e o
porquê estão em `docs/adr/0002-cloudflare-hospedagem-e-dominio.md`.
Para o banco de dados, veja `docs/SUPABASE-SETUP.md`.

> **Aviso importante**
>
> Na Cloudflare Pages só entram a URL do Supabase e a chave pública
> **`anon`** (publishable). **Nunca** coloque a chave
> **`service_role`**/secret key lá: tudo que começa com `VITE_` é
> embutido no JavaScript enviado ao navegador, ou seja, fica público.

## Estado atual do domínio

- Domínio: **`zorvia.app`**, registrado na **Namecheap**.
- A zona do domínio na Cloudflare está **PENDING** (pendente de ativação):
  falta trocar os nameservers no registrador (Namecheap).
- Nenhum Worker/Pages está conectado ao domínio ainda.
- Há indício, ainda não confirmado na tabela de DNS, de registros
  importados incluindo um CNAME apontando para a Vercel e registros MX de
  encaminhamento de e-mail da Namecheap. Confira a tabela antes de apagar
  qualquer registro (ver passo 5).

## 1. Ativar a zona: trocar os nameservers na Namecheap

Esta é a pendência imediata; sem ela, o domínio não responde pela
Cloudflare.

1. Na Namecheap, abra o domínio **`zorvia.app`** e localize a seção de
   **Nameservers** (em *Domain List > Manage > Nameservers*).
2. Troque de *Namecheap BasicDNS* (ou o que estiver selecionado) para
   **Custom DNS** e informe exatamente os dois nameservers que a
   Cloudflare atribuiu à zona:
   - `clint.ns.cloudflare.com`
   - `perla.ns.cloudflare.com`
3. Remova os nameservers antigos da lista (`cullen`/`malavika`, se ainda
   aparecerem) — devem restar só os dois da Cloudflare.
4. Salve e aguarde a propagação. A Cloudflare avisa por e-mail e o status
   da zona muda de **Pending** para **Active** (pode levar de minutos a
   algumas horas).

## 2. Criar o projeto no Cloudflare Pages

1. Acesse [dash.cloudflare.com](https://dash.cloudflare.com) e entre na
   sua conta.
2. No menu, abra **Workers & Pages**.
3. Clique em **Create** e escolha a aba **Pages**.
4. Escolha **Connect to Git** e autorize o acesso ao GitHub, se o painel
   pedir.
5. Selecione o repositório **`israelegp13-gif/ZORVIA`**.

## 3. Configurar o build

Na tela de configuração do deploy, use:

| Campo | Valor |
| --- | --- |
| Production branch | `main` |
| Framework preset | **React (Vite)** — ou **None**, se preferir preencher manualmente |
| Build command | `npm run build` |
| Build output directory | `dist` |

Clique em **Save and Deploy**. Ao terminar, o site fica acessível numa
URL inicial do tipo `https://zorvia.pages.dev` (o nome exato aparece no
painel). A partir daí, cada push na `main` gera um novo deploy, e pull
requests ganham URLs de preview.

## 4. Configurar as variáveis do Supabase

1. No projeto do Pages, abra **Settings > Variables and Secrets**
   (em algumas versões do painel: **Settings > Environment variables**).
2. Adicione as duas variáveis, nos ambientes **Production** e
   **Preview**:
   - `VITE_SUPABASE_URL` — Project URL do Supabase.
   - `VITE_SUPABASE_ANON_KEY` — chave pública `anon` (publishable).
3. Salve e faça um novo deploy (**Deployments > Retry deployment** ou um
   push qualquer): **mudança de variável só vale no próximo deploy**,
   porque os valores são embutidos no build.

Sem essas variáveis a landing page abre normalmente; só funcionalidades
que usam o Supabase ficam indisponíveis até configurá-las.

## 5. Ligar o zorvia.app ao Pages

Faça isto depois que a zona estiver **Active** (passo 1) e o projeto
Pages existir (passos 2–4).

1. Antes de mexer no DNS, abra **DNS > Records** da zona `zorvia.app` e
   confira os registros importados. Há indício de um CNAME antigo
   apontando para a Vercel e de registros **MX** de encaminhamento de
   e-mail da Namecheap:
   - O CNAME antigo da Vercel (se confirmado e sem uso) deve ser removido
     ou substituído, para não conflitar com o Pages.
   - **Não apague os registros MX nem o TXT de SPF** do e-mail ao limpar
     registros antigos — isso quebraria o recebimento/envio de e-mails
     do domínio. Na dúvida, não apague: anote o registro e confira antes.
2. No projeto do Pages, abra **Custom domains** e clique em
   **Set up a custom domain**.
3. Adicione o domínio raiz **`zorvia.app`** e siga as instruções do
   painel (a Cloudflare cria os registros necessários na zona).
4. Repita para **`www.zorvia.app`**, para o endereço com `www` também
   funcionar.
5. Aguarde a verificação e a emissão automática do certificado HTTPS;
   depois confira `https://zorvia.app` e `https://www.zorvia.app`.
