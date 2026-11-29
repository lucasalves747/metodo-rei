// Afiliados do Método REI: cadastro e visitas vêm do cadastro central (events.arenaglobalcenter.com);
// as vendas o painel já tem (vendas da Square com metadata.ref). Chave: AFILIADOS_CHAVE (mesma do site de eventos).
import { json } from "../_lib/square.mjs";
import { sessaoValida } from "../_lib/painel.mjs";

export default async function handler(req, res) {
  if (!sessaoValida(req)) return json(res, 401, { erro: "nao_autorizado" });
  const base = (process.env.AFILIADOS_URL || "https://events.arenaglobalcenter.com").replace(/\/$/, "");
  if (!process.env.AFILIADOS_CHAVE) return json(res, 503, { erro: "Falta configurar AFILIADOS_CHAVE no site" });
  const u = new URL(req.url, "http://x");
  const dias = Math.max(1, Math.min(3650, Number(u.searchParams.get("dias")) || 3650));
  try {
    const r = await fetch(`${base}/api/integracao/afiliados?site=metodorei&dias=${dias}`, { headers: { Authorization: `Bearer ${process.env.AFILIADOS_CHAVE}` } });
    if (!r.ok) return json(res, 502, { erro: `cadastro central respondeu ${r.status}` });
    json(res, 200, await r.json());
  } catch (e) {
    json(res, 502, { erro: "cadastro central indisponível: " + e.message });
  }
}
