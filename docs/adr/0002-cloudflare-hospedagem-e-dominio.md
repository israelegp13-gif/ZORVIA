# ADR 0002 — Cloudflare para hospedagem do front-end e domínio

- **Status:** aceito
- **Data:** 2026-12-26

## Contexto

A ZORVIA é uma aplicação React + Vite que gera um build estático (`dist/`).
Ela precisa de hospedagem para o front-end e, no lançamento, de um domínio
próprio. O domínio é **`zorvia.app`**, registrado na **Namecheap**, e a
zona dele na **Cloudflare** (dash.cloudflare.com) está **PENDING**,
aguardando a troca dos nameservers no registrador. Concentrar hospedagem e
DNS na Cloudflare reduz contas e configurações para administrar.

## Decisão

Usar a **Cloudflare** para:

- **Hospedagem do front-end:** Cloudflare Pages, conectado ao repositório
  GitHub `israelegp13-gif/ZORVIA`, com deploy a partir da branch `main`,
  build `npm run build` e diretório de saída `dist`.
- **Domínio e DNS:** `zorvia.app` continua registrado na Namecheap, mas o
  DNS fica na Cloudflare: nameservers `clint.ns.cloudflare.com` e
  `perla.ns.cloudflare.com` (removendo os antigos `cullen`/`malavika`).
  Com a zona ativa, `zorvia.app` e `www.zorvia.app` são ligados ao Pages
  em *Custom domains*. Nenhum Worker/Pages está conectado ao domínio
  ainda.

O passo a passo operacional está em `docs/CLOUDFLARE-SETUP.md`.

## Alternativas consideradas

- **Vercel / Netlify:** também servem bem um build Vite, mas criariam mais
  uma conta e separariam hospedagem de DNS, sem ganho claro para este
  projeto.
- **Servidor próprio (VPS):** controle total, porém manutenção, HTTPS e
  deploy manuais para um site estático não se justificam agora.

## Consequências

- Deploy automático a cada push na `main`, com URL inicial `*.pages.dev`
  antes do domínio próprio.
- Variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` configuradas no
  painel do Pages (Production e Preview); mudança de variável só vale no
  próximo deploy.
- Tudo que começa com `VITE_` vai para o navegador: na Cloudflare Pages só
  entram a URL e a chave pública `anon` do Supabase, **nunca** a chave
  `service_role`/secret.
- O domínio raiz (apex) só funciona no Pages com os nameservers na
  Cloudflare — é exatamente a troca pendente na Namecheap.
- Há indício, não confirmado na tabela de DNS, de registros importados
  incluindo CNAME para a Vercel e MX de encaminhamento de e-mail da
  Namecheap. Ao limpar registros antigos, não apagar MX/SPF de e-mail.

## Pendente

- **Imediato:** trocar os nameservers do `zorvia.app` na Namecheap para
  `clint.ns.cloudflare.com` e `perla.ns.cloudflare.com` e aguardar a zona
  ficar **Active** na Cloudflare.
- Criar o projeto no Cloudflare Pages, conectar o repositório e ligar
  `zorvia.app` e `www.zorvia.app` em *Custom domains*, conferindo antes
  os registros DNS importados (CNAME antigo da Vercel, MX/SPF de e-mail).
- Nenhum deploy foi feito como parte desta decisão; é só o registro dela.
