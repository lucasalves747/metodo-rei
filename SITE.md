# Método REI — metodorei.com

- **Domains**: metodorei.com, www.metodorei.com, evento.metodorei.com (all serve the same site)
- **Vercel project**: `metodo-rei` (account lucasalves747s-projects) · metodo-rei.vercel.app
- **Stack**: static HTML, no build step. Inline CSS per page, local fonts (Outfit, Playfair) in `assets/fonts/`.
- **Pages**: `/` (index.html), `/miami`, `/dallas`, `/orlando`, `/boston`
- **Clean URLs**: production serves `/miami` from `miami.html`, so the host needs clean URLs on (`vercel.json` → `"cleanUrls": true`).
- **WhatsApp CTA**: wa.me/13053705595

## Source

- **GitHub**: lucasalves747/metodo-rei (public) — git remote `lucas`. Vercel auto-deploys `main`.
- Production on 2026-11-06 = commit `ba0f705` (2026-10-14). Verified identical to the live site.
- Design/brand rules: `PRODUCT.md`, `DESIGN.md`. Checkout links redirect to pag.metodorei.com via `vercel.json`.

## Change log

- 2026-11-06 — cloned real source; added SITE.md
- 2026-11-18 — affiliate tracking `?ref=CODE` (`assets/rei-ref.js`, injected by `eventos/build.mjs` into every page). GHL setup: `REF-TRACKING-GHL.md`
- 2026-11-28 — fix: compra com 2+ ingressos sem e-mail de convidado falhava na Square (metadado vazio em line_items[n].metadata[email]). Corrigido em `api/checkout/pay.mjs` e `api/_lib/zelle.mjs` (commit c729637), testado no sandbox
- 2026-11-28 — painel: "+ Venda manual" (dinheiro, Zelle, maquininha, outro) e forma de pagamento ao marcar reserva como paga. A venda vira pedido pago na Square (pagamento externo), vai ao Salee.ai e manda os ingressos por e-mail (commit d1566b9). Testado no sandbox
- 2026-11-29 — afiliados ligados ao cadastro central (events.arenaglobalcenter.com): rei-ref.js virou o script padrão (mesmo cookie rei_ref, registra visitas), aba Afiliados no painel (visitas, vendas, receita, comissão, links), afiliado na venda manual. Env AFILIADOS_CHAVE na Vercel (commit 2bb6715). Falta repassar o rei-ref.js novo no rodapé dos funis do GHL (pag.metodorei.com)
- 2026-11-29 — pag.metodorei.com desativado pelo usuário (DNS apagado). O checkout é só no site principal; os funis do GHL em pag não existem mais. REF-TRACKING-GHL.md ficou obsoleto.
- 2026-11-29 — painel único da Arena: os endpoints do painel (`/api/painel/vendas`, `/leads`) aceitam também `Authorization: Bearer REI_INTEGRACAO_CHAVE` (variável criada na Vercel, production + preview), e quem fez a ação chega em `X-Painel-Usuario` (fica em `registrado_por` e no histórico da reserva). Publicado em produção (45043ce), aprovado no chat. O painel próprio (`/painel`) segue igual.
- 2026-11-29 — check-in na porta do painel único: `/api/painel/vendas` ganhou `?so=eventos` e `?porta=<evento>` (com `codigo`, `chave`+`n` ou `q`), só leitura, sem função nova na Vercel. A listagem normal das vendas não mudou (só virou a função `carregar`). Publicado em produção (3630c0e), aprovado no chat.
