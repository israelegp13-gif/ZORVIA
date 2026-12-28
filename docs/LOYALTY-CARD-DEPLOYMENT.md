# Ativação segura do cartão digital

Esta funcionalidade só deve ser ativada depois de integrar o PR e validar os testes.

## Arquitetura

O navegador chama `/api/loyalty-card-access` no mesmo domínio da aplicação. O Cloudflare Worker aplica rate limiting, limita o corpo da requisição e encaminha o pedido para a Edge Function do Supabase. A Edge Function rejeita chamadas sem o segredo compartilhado do proxy.

A URL pública direta da Edge Function não deve ser usada pelo frontend. Mesmo com `verify_jwt = false` (necessário para a visualização por bearer link), a função exige `x-zorvia-proxy-secret`.

## Configuração de segredos

Gere um segredo aleatório forte (pelo menos 32 bytes) em ambiente local confiável. Não o envie por chat, não o comite no Git e não o coloque em variáveis `VITE_*`.

Configure exatamente o mesmo valor nos dois serviços:

1. **Cloudflare Worker `zorvia`:** adicione o secret `LOYALTY_CARD_PROXY_SECRET` pelo painel de Settings → Variables and Secrets ou com `npx wrangler secret put LOYALTY_CARD_PROXY_SECRET` no ambiente autenticado correto.
2. **Supabase Edge Functions:** adicione `LOYALTY_CARD_PROXY_SECRET` em Project Settings → Edge Functions → Secrets (ou pelo comando oficial de secrets do Supabase CLI).

A URL do Supabase é uma variável não secreta declarada em `wrangler.jsonc`. A chave publicável do Supabase continua no build frontend, como já ocorre com o restante do app.

## Ordem do rollout

1. Integrar o PR após CI aprovado.
2. Aplicar a migration `20261228130000_secure_loyalty_card_links.sql` e depois `20261228143000_atomic_loyalty_card_link_rotation.sql` na ordem cronológica. A primeira cria a tabela; a segunda cria RPCs transacionais.
3. Configurar o mesmo `LOYALTY_CARD_PROXY_SECRET` no Cloudflare e no Supabase.
4. Publicar `loyalty-card-access` com `verify_jwt = false`. O segredo do proxy deve estar presente antes da publicação/abertura do endpoint.
5. Publicar o Worker com a binding de rate limit e validar o endpoint same-origin.
6. Testar emissão, rotação, revogação, link expirado, adesão retirada, acesso cruzado entre estabelecimentos, chamadas diretas ao Supabase sem segredo e resposta 429.

## Limite conhecido

O binding de rate limit do Workers é aproximado e aplicado por localização Cloudflare, não é um limite global estrito. O token aleatório de 256 bits, o hash persistido, a expiração, a revogação, o segredo exclusivo do proxy e a validação de autorização no banco compõem as demais camadas de proteção. Se o produto exigir limite global estrito, adotar Durable Objects ou outro contador centralizado antes de escalar o tráfego público.

## Não registrar

Não registrar token, fragmento de URL, segredo do proxy, corpo integral da requisição ou cabeçalhos de autorização. A página do cartão deve continuar sem analytics de terceiros que capturem a URL/fragmento.
