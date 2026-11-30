// Vendas: Square (site, funis e outras) + carrinhos do Salee.ai em pag.metodorei.com (evento, tipo e ingressos gratuitos).
import { config, json, corpo, limpa, square, confere, assinaturaIngresso } from "../_lib/square.mjs";
import { storeAtivo, listarZelle, lerZelle, gravar, caminhoZelle } from "../_lib/leads-store.mjs";
import crypto from "node:crypto";
import { confirmarZelle, FORMAS, formaDe } from "../_lib/zelle.mjs";
import { evento, emailOk } from "../_lib/square.mjs";
import { codigoIngresso } from "../_lib/square.mjs";
import { sessaoValida, usuarioIntegracao, vendas, ghlAtivo, pedidosGhl, juntar, listaEventos } from "../_lib/painel.mjs";
let cache = { chave: "", ate: 0, dados: null };

// Reservas Zelle viram linhas de pedido: pendente não soma na receita até a equipe confirmar.
function linhaZelle(z) {
  const total = z.total / 100, ok = z.status === "confirmado";
  return {
    id: z.id, numero: z.id, data: z.data, origem: "zelle", zelle_status: z.status, zelle_confirmado_em: z.confirmado_em || "",
    total, desconto: z.desconto / 100, reembolso: 0, taxa: 0, liquido: ok ? total : 0, recibo: "", ref_ghl: "",
    ref: String(z.ref || "").toLowerCase(), descricao: `${z.marca} ${z.cidade} · ${z.tipo_nome}`, metodo: FORMAS[formaDe(z)].nome, forma: formaDe(z), manual: z.origem === "painel", obs: z.obs || "", produto: z.marca, metodo_rei: true,
    evento: z.evento, tipo: z.tipo, tipo_nome: z.tipo_nome, qtd: ok || z.status === "pendente" ? z.qtd : 0, cupom: z.cupom || "",
    utm: Object.entries(z.utm || {}).map(([k, v]) => `${k}=${v}`).join(" "), idioma: z.idioma || "",
    comprador: z.comprador, email: z.email, telefone: z.telefone, link: z.link || "", pedido_square: z.pedido || "",
    email_status: z.email_status || "", email_erro: z.email_erro || "",
    ingressos: [{ nome: z.comprador, email: z.email }, ...(z.convidados || [])].slice(0, z.qtd).map((g, i) => ({ codigo: z.pedido ? codigoIngresso(z.pedido, i + 1) : `${z.id}-${i + 1}`, titular: g.nome || z.comprador, email: g.email || "" })),
  };
}

// POST {acao: "venda_manual", ...} → registra venda paga por fora (dinheiro, Zelle, maquininha, outro):
// cria a reserva já confirmada, o pedido na Square como pagamento externo, avisa o Salee.ai e manda os ingressos por e-mail.
async function vendaManual(b, res) {
  if (!storeAtivo()) return json(res, 503, { erro: "Armazenamento indisponível" });
  const ev = evento(limpa(b.evento, 60));
  if (!ev) return json(res, 400, { erro: "Escolha o evento" });
  const t = ev.tiers[b.tipo];
  if (!t) return json(res, 400, { erro: "Escolha o tipo de ingresso" });
  const forma = FORMAS[b.forma] ? b.forma : "";
  if (!forma) return json(res, 400, { erro: "Escolha como foi pago" });
  const comprador = limpa(b.comprador, 80), email = limpa(b.email, 120).toLowerCase(), telefone = limpa(b.telefone, 30);
  if (!comprador) return json(res, 400, { erro: "Informe o nome do comprador" });
  if (email && !emailOk(email)) return json(res, 400, { erro: "E-mail inválido" });
  const qtd = Math.max(1, Math.min(20, parseInt(b.qtd, 10) || 1));
  const unit = Math.round(t.preco * 100), subtotal = unit * qtd;
  const vazio = b.total === "" || b.total === undefined || b.total === null;
  const total = vazio ? subtotal : Math.round(Number(b.total) * 100);
  if (!(total >= 0) || total > subtotal) return json(res, 400, { erro: "Valor recebido deve ir de 0 até o preço cheio" });
  const id = "Z" + crypto.randomBytes(4).toString("hex").toUpperCase().slice(0, 6);
  const z = {
    id, data: new Date().toISOString(), status: "pendente", origem: "painel", forma, obs: limpa(b.obs, 300),
    evento: ev.slug, marca: ev.marca || "Método REI", cidade: ev.cidade, tipo: b.tipo, tipo_nome: t.nome, qtd,
    unit, subtotal, desconto: subtotal - total, total, cupom: "", comprador, email, telefone, idioma: "pt", convidados: [], utm: {},
    registrado_por: b._por || "painel do REI",
    ref: /^[a-z0-9_-]{1,64}$/.test(String(b.ref || "").toLowerCase()) ? String(b.ref).toLowerCase() : "",
  };
  try { await confirmarZelle(z); }
  catch (e) { console.error("venda manual", e.message); return json(res, 502, { erro: "Não foi possível criar o pedido: " + e.message }); }
  z.status = "confirmado";
  z.confirmado_em = new Date().toISOString();
  z.historico = [{ status: "confirmado", em: z.confirmado_em, forma, manual: true }];
  await gravar(caminhoZelle(id), z);
  cache.ate = 0;
  json(res, 200, { ok: true, id, link: z.link || "", email: z.email_status || "", email_erro: z.email_erro || "" });
}

// POST {id, status: confirmado|cancelado|pendente, forma?, obs?} → muda o status de uma reserva (Zelle do site ou venda manual)
async function mudarZelle(req, res) {
  let b;
  try { b = await corpo(req); } catch { return json(res, 400, { erro: "pedido" }); }
  b._por = usuarioIntegracao(req) ? usuarioIntegracao(req) + " (painel Arena)" : "";
  if (b.acao === "venda_manual") return vendaManual(b, res);
  const id = limpa(b.id, 12), status = String(b.status || "");
  if (!/^Z[0-9A-F]{6}$/.test(id) || !["confirmado", "cancelado", "pendente"].includes(status)) return json(res, 400, { erro: "dados" });
  const z = await lerZelle(id);
  if (!z) return json(res, 404, { erro: "nao_encontrado" });
  if (z.pedido && status !== "confirmado") return json(res, 409, { erro: "Já confirmado: o pedido foi criado na Square. Para desfazer, reembolse/cancele lá." });
  if (status === "confirmado") {
    if (!z.pedido && FORMAS[b.forma]) z.forma = b.forma; // marcar como pago: como o dinheiro chegou
    if (b.obs) z.obs = limpa(b.obs, 300);
    if (b._por) z.registrado_por = b._por;
    try { await confirmarZelle(z); }
    catch (e) { console.error("zelle confirmar", e.message); await gravar(caminhoZelle(id), z); return json(res, 502, { erro: "Não foi possível criar o pedido: " + e.message }); }
  }
  z.status = status;
  z.confirmado_em = status === "confirmado" ? new Date().toISOString() : "";
  z.historico = [...(z.historico || []), { status, em: new Date().toISOString(), por: b._por || "painel do REI" }];
  await gravar(caminhoZelle(id), z);
  cache.ate = 0;
  json(res, 200, { ok: true, status, email: z.email_status || "", email_erro: z.email_erro || "" });
}

// Carrega todas as vendas (Square + Salee.ai + reservas Zelle), com cache de 1 minuto.
async function carregar(desde, novo) {
  if (cache.chave === desde && cache.ate > Date.now() && !novo) return cache.dados;
  const [sq, gh, zs] = await Promise.all([
    vendas(desde),
    ghlAtivo() ? pedidosGhl().then((r) => ({ ok: true, vendas: r.vendas.filter((v) => v.data >= desde) }), (e) => ({ erro: e.message })) : Promise.resolve({ semToken: true }),
    storeAtivo() ? listarZelle().catch((e) => { console.error("painel zelle", e.message); return []; }) : [],
  ]);
  if (gh.erro) console.error("painel ghl", gh.erro);
  const comPedido = new Set(zs.map((z) => z.pedido).filter(Boolean));
  const linhas = [...(gh.ok ? juntar(sq.linhas, gh.vendas) : sq.linhas).filter((l) => !comPedido.has(l.id)), ...zs.filter((z) => z.data >= desde).map(linhaZelle)];
  linhas.sort((a, b) => String(b.data).localeCompare(String(a.data)));
  const dados = { ambiente: sq.ambiente, ghl: gh.ok ? "ok" : gh.semToken ? "sem_token" : `erro: ${gh.erro}`, eventos: listaEventos(), linhas, gerado: new Date().toISOString() };
  cache = { chave: desde, ate: Date.now() + 60000, dados };
  return dados;
}

// ---------- check-in na porta (painel único da Arena) ----------
// Cada venda vira ingressos: { chave (pedido), n, codigo, qr, nome, status: pago|pendente|cancelado|reembolsado }.
// O QR da página do pedido é MREI:<pedido Square>:<n>:<assinatura>. Vendas dos funis do Salee.ai não têm QR: entram pela busca do nome.
const sem = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const nDoCodigo = (c, i) => Number(String(c || "").split("-").pop()) || i + 1;
function ingressosDaLinha(l, tipos) {
  const tier = l.tipo_nome || (tipos[l.evento] || {})[l.tipo] || l.tipo || l.produto || "";
  const base = { evento: l.evento || "", comprador: l.comprador || "", email: l.email || "", telefone: l.telefone || "", tier, origem: l.origem };
  const reembolsado = l.reembolso > 0 && l.liquido <= 0;
  if (l.origem === "zelle") {
    const status = l.zelle_status === "confirmado" ? (reembolsado ? "reembolsado" : "pago") : l.zelle_status === "pendente" ? "pendente" : "cancelado";
    const chave = l.pedido_square || l.id;
    return l.ingressos.map((t, i) => ({ ...base, chave, n: i + 1, qtd: l.ingressos.length, codigo: t.codigo, nome: t.titular || l.comprador, email: t.email || l.email || "",
      qr: l.pedido_square ? `MREI:${chave}:${i + 1}:${assinaturaIngresso(chave, i + 1)}` : "", status }));
  }
  const status = reembolsado ? "reembolsado" : "pago";
  if (l.origem === "site") {
    return l.ingressos.map((t, i) => { const n = nDoCodigo(t.codigo, i); return { ...base, chave: l.id, n, qtd: l.ingressos.length, codigo: t.codigo, nome: t.titular || l.comprador, email: t.email || l.email || "",
      qr: `MREI:${l.id}:${n}:${assinaturaIngresso(l.id, n)}`, status }; });
  }
  if (l.origem === "pag" && l.evento) {
    const q = Math.max(1, Number(l.qtd) || 1), id = String(l.ghl_id || l.id);
    return Array.from({ length: q }, (_, i) => ({ ...base, chave: id, n: i + 1, qtd: q, codigo: `SL-${id.slice(-6).toUpperCase()}-${String(i + 1).padStart(2, "0")}`, nome: l.comprador, qr: "", status }));
  }
  return [];
}
function todosIngressos(dados) {
  const tipos = Object.fromEntries(dados.eventos.map((e) => [e.slug, e.tipos || {}]));
  return dados.linhas.flatMap((l) => ingressosDaLinha(l, tipos));
}
// Pedido pago agora há pouco (ainda fora do cache): lê direto da Square.
async function ingressoDaSquare(id, n) {
  const o = await square(`/v2/orders/${encodeURIComponent(id)}`);
  const ord = o.ok && o.data.order;
  if (!ord) return null;
  const md = ord.metadata || {};
  const pago = ord.state === "COMPLETED" || (ord.tenders && ord.tenders.length > 0) || (ord.total_money && ord.total_money.amount === 0 && md.cupom);
  const itens = (ord.line_items || []).slice().sort((a, b) => Number((a.metadata || {}).n) - Number((b.metadata || {}).n));
  const li = itens.find((x, i) => (Number((x.metadata || {}).n) || i + 1) === n);
  if (!li) return null;
  const ev = evento(md.evento);
  const reembolsado = (ord.refunds || []).length > 0 && ord.net_amounts && ord.net_amounts.total_money && ord.net_amounts.total_money.amount <= 0;
  return { evento: md.evento || "", comprador: md.comprador || "", email: (li.metadata || {}).email || md.email || "", telefone: md.telefone || "", tier: ev && ev.tiers[md.tipo] ? ev.tiers[md.tipo].nome : md.tipo || "",
    origem: "site", chave: id, n, qtd: itens.length, codigo: codigoIngresso(id, n), nome: (li.metadata || {}).titular || li.note || md.comprador || "", qr: `MREI:${id}:${n}:${assinaturaIngresso(id, n)}`,
    status: ord.state === "CANCELED" ? "cancelado" : reembolsado ? "reembolsado" : pago ? "pago" : "pendente" };
}

// GET ?porta=<evento>            → evento e quantos ingressos pagos ele tem
// GET ?porta=<evento>&codigo=X   → o ingresso do QR (MREI:...) ou do código digitado (MR-XXXXXX-NN), de qualquer evento
// GET ?porta=<evento>&chave=&n=  → um ingresso específico (para confirmar a entrada)
// GET ?porta=<evento>&q=texto    → participantes deste evento pelo nome, e-mail, telefone ou código
async function porta(u, res) {
  const slug = limpa(u.searchParams.get("porta"), 60);
  const ev = listaEventos().find((e) => e.slug === slug) || null; // "*" = sem evento escolhido (só identifica o ingresso)
  if (!ev && slug !== "*") return json(res, 404, { erro: "evento" });
  const codigo = String(u.searchParams.get("codigo") || "").trim();
  // QR: confere a assinatura e lê o pedido direto na Square (rápido, sem carregar todas as vendas)
  const qr = codigo.match(/^MREI:([A-Za-z0-9]{10,64}):(\d{1,3}):([A-Za-z0-9_-]{12})$/);
  if (qr) {
    const id = qr[1], n = Number(qr[2]);
    if (!confere(qr[3], assinaturaIngresso(id, n))) return json(res, 200, { invalido: true });
    let t = await ingressoDaSquare(id, n);
    if (!t) t = todosIngressos(await carregar("2026-01-01T00:00:00Z", false)).find((x) => x.chave === id && x.n === n);
    return json(res, 200, { ingresso: t || null, como: "qr" });
  }
  if (u.searchParams.get("chave") && /^[A-Za-z0-9]{10,64}$/.test(u.searchParams.get("chave"))) {
    const t = await ingressoDaSquare(u.searchParams.get("chave"), Number(u.searchParams.get("n")));
    if (t) return json(res, 200, { ingresso: t });
  }
  const dados = await carregar("2026-01-01T00:00:00Z", false);
  const todos = todosIngressos(dados);
  if (codigo) {
    const c = codigo.toUpperCase().replace(/[\s.]/g, "").match(/^(?:MR|SL)?-?([A-Z0-9]{6})-?(\d{1,2})$/) || codigo.toUpperCase().match(/^(Z[0-9A-F]{6})-(\d{1,2})$/);
    if (!c) return json(res, 200, { invalido: true });
    const achados = todos.filter((x) => x.n === Number(c[2]) && (x.codigo.toUpperCase().split("-").slice(-2, -1)[0] === c[1] || x.codigo.toUpperCase() === `${c[1]}-${Number(c[2])}`));
    achados.sort((a, b) => (b.evento === slug) - (a.evento === slug) || (b.status === "pago") - (a.status === "pago"));
    return json(res, 200, { ingresso: achados[0] || null, como: "codigo" });
  }
  if (u.searchParams.get("chave")) {
    const chave = limpa(u.searchParams.get("chave"), 64), n = Number(u.searchParams.get("n"));
    return json(res, 200, { ingresso: todos.find((x) => x.chave === chave && x.n === n) || null });
  }
  if (!ev) return json(res, 400, { erro: "evento" });
  const doEvento = todos.filter((x) => x.evento === slug);
  const q = sem(limpa(u.searchParams.get("q"), 80));
  if (q) {
    const lista = doEvento.filter((x) => x.status === "pago" && sem([x.nome, x.comprador, x.email, x.telefone, x.codigo].join(" ")).includes(q));
    return json(res, 200, { participantes: lista.slice(0, 40) });
  }
  const pagos = doEvento.filter((x) => x.status === "pago");
  json(res, 200, { evento: ev, ingressos: pagos.length, pedidos: new Set(pagos.map((x) => x.chave)).size, gerado: dados.gerado });
}

export default async function handler(req, res) {
  if (!sessaoValida(req)) return json(res, 401, { erro: "nao_autorizado" });
  if (req.method === "POST") return mudarZelle(req, res).catch((e) => { console.error("zelle status", e.message); json(res, 502, { erro: "geral" }); });
  const u = new URL(req.url, "http://x");
  if (u.searchParams.get("so") === "eventos") return json(res, 200, { eventos: listaEventos() });
  if (!config().enabled) return json(res, 503, { erro: "square_desligada" });
  if (u.searchParams.get("porta")) return porta(u, res).catch((e) => { console.error("porta", e.message); json(res, 502, { erro: "square", detalhe: e.message }); });
  const d = u.searchParams.get("desde") || "";
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T00:00:00Z` : "2026-01-01T00:00:00Z";
  try {
    json(res, 200, await carregar(desde, Boolean(u.searchParams.get("novo"))));
  } catch (e) {
    console.error("painel vendas", e.message);
    json(res, 502, { erro: "square", detalhe: e.message });
  }
}
