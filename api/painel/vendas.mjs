// Vendas: Square (site, funis e outras) + carrinhos do Salee.ai em pag.metodorei.com (evento, tipo e ingressos gratuitos).
import { config, json, corpo, limpa } from "../_lib/square.mjs";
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

export default async function handler(req, res) {
  if (!sessaoValida(req)) return json(res, 401, { erro: "nao_autorizado" });
  if (req.method === "POST") return mudarZelle(req, res).catch((e) => { console.error("zelle status", e.message); json(res, 502, { erro: "geral" }); });
  if (!config().enabled) return json(res, 503, { erro: "square_desligada" });
  const u = new URL(req.url, "http://x");
  const d = u.searchParams.get("desde") || "";
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T00:00:00Z` : "2026-01-01T00:00:00Z";
  if (cache.chave === desde && cache.ate > Date.now() && !u.searchParams.get("novo")) return json(res, 200, cache.dados);
  try {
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
    json(res, 200, dados);
  } catch (e) {
    console.error("painel vendas", e.message);
    json(res, 502, { erro: "square", detalhe: e.message });
  }
}
