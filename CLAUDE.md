# metodo-rei

> Contexto geral do Arena Group: [../INDEX.md](../INDEX.md), [../MIGRATION-PLAN.md](../MIGRATION-PLAN.md), [../REBRANDING.md](../REBRANDING.md). Regras de segurança: [../CLAUDE.md](../CLAUDE.md).
> Levantamento de 28/11/2026.

## O que é
Site do Método REI: home e páginas por cidade (Miami, Dallas, Orlando, Boston…) geradas de `eventos/eventos.json`, em PT/EN/ES, com checkout próprio (Square + Zelle), painel de vendas e webhooks para o GHL.

- **Domínio(s):** metodorei.com, www.metodorei.com, evento.metodorei.com. Checkout antigo: pag.metodorei.com (GHL)
- **Repositório:** https://github.com/hewertonscheidegger/metodo-rei.git (privado) · branch `main` · remote `lucas` = https://github.com/lucasalves747/metodo-rei.git (antigo, push duplo: a hospedagem ainda publica dele)

## Stack
HTML estático gerado por `node eventos/build.mjs` (sem framework) + Vercel Functions em `api/` (Node, ESM `.mjs`). Sem `package.json`.

## Comandos
`node eventos/build.mjs` (regera as páginas; nunca edite `miami.html` etc. à mão) · local: `npx vercel dev` (as APIs precisam das variáveis)

## Estrutura de pastas
- `.env.example`
- `.vercelignore`
- `.well-known/`
- `Copy_Estrategica_Metodo_Rei (1).docx`
- `DESIGN.md`
- `PRODUCT.md`
- `README.md`
- `REF-TRACKING-GHL.md`
- `SITE.md`
- `_marca/`
- `api/`
- `apple-touch-icon.png`
- `assets/`
- `boston.html`
- `creditos.html`
- `docs/`
- `en/`
- `es/`
- `eventos/`
- `experience-orlando.html`
- `favicon-32.png`
- `favicon.ico`
- `icon-192.png`
- `icon-512.png`
- `index.html`
- `llms.txt`
- `miami.html`
- `orlando.html`
- `painel.html`
- `pedido.html`
- `politica.html`
- `robots.txt`
- `site.webmanifest`
- `sitemap.xml`
- `vercel.json`

## Variáveis necessárias (só nomes)
`SITE_URL`, `ADMIN_TOKEN`, `CRON_SECRET`, `TICKET_SECRET`, `PAINEL_SENHA`, `PAINEL_SEGREDO`, `SQUARE_ENV`, `SQUARE_APP_ID`, `SQUARE_LOCATION_ID`, `SQUARE_ACCESS_TOKEN`, `GHL_API_TOKEN`, `GHL_LOCATION_ID`, `GHL_APP_URL`, `GHL_WEBHOOK_URL`, `LEAD_WEBHOOK_URL`, `BLOB_READ_WRITE_TOKEN` (ver `.env.example`)

## Deploy atual
Vercel, projeto `metodo-rei`, deploy automático da `main` (remote `lucas`). Cron diário `/api/cron/reenviar` (13:00 UTC). Leads/pedidos no Vercel Blob.

## Plano no Cloudflare
Workers static assets para o HTML + `main` com um roteador para `/api/*` (adaptar `handler(req,res)` para `fetch`). Vercel Blob → D1 (recomendado) ou R2. Cron → Cron Triggers. Redirects do `vercel.json` → `_redirects`. `node:crypto` com `nodejs_compat`. Complexidade **alta**: é o último a migrar.

## Cuidados
Está vendendo ingressos: teste no sandbox Square antes de qualquer mudança no checkout. Leia `eventos/README.md`, `SITE.md`, `DESIGN.md`, `PRODUCT.md` e `REF-TRACKING-GHL.md`. Sem `.gitignore` (propor o padrão). Remote se chama `lucas`, não `origin`. É o modelo para a nova plataforma de eventos.
- Nunca commit, push, deploy ou mudança de DNS sem aprovação no chat.

## Atualizações (29/11/2026)
- Checkout: corrigido o pedido com 2+ ingressos sem e-mail de convidado (a Square recusa metadado vazio).
- Painel: **venda manual** e **marcar como pago** (dinheiro, Zelle, maquininha, outro).
- **Afiliados:** `assets/rei-ref.js` é o script padrão (`arena-events/public/assets/ref.js` + configuração do REI); cadastro central no arena-events, lido por `api/painel/afiliados.mjs` com `AFILIADOS_CHAVE` (env da Vercel). Aba Afiliados no painel.
- **pag.metodorei.com desativado** (DNS apagado): o checkout é só no site principal. `REF-TRACKING-GHL.md` ficou obsoleto.
- Este site segue o padrão de venda descrito em `../CLAUDE.md`.

## Painel único da Arena (29/11/2026)
O painel.arenaglobalcenter.com usa os mesmos endpoints do painel daqui (`/api/painel/vendas`, `/api/painel/leads`), servidor a servidor, com `Authorization: Bearer REI_INTEGRACAO_CHAVE` (`integracaoValida` em `api/_lib/painel.mjs`). O nome de quem fez a ação chega em `X-Painel-Usuario` e fica em `registrado_por` e no histórico da reserva. O painel próprio do REI (`/painel`) continua funcionando com a senha dele.

**Check-in na porta (painel único → Check-in):** `GET /api/painel/vendas?so=eventos` (catálogo, rápido) e `?porta=<slug>` (resumo do evento), `&codigo=` (QR `MREI:<pedido>:<n>:<assinatura>` ou código `MR-XXXXXX-NN`; o QR é conferido com `TICKET_SECRET` e, se o pedido for novo demais para o cache, lido direto da Square), `&chave=&n=` (um ingresso) e `&q=` (busca por nome/e-mail/telefone/código). `porta=*` só identifica o ingresso. Só leitura: as entradas ficam no D1 do arena-events (`checkins_rei`). Vendas dos funis do Salee.ai (pag.metodorei.com) não têm QR; na porta entram pela busca do nome.
