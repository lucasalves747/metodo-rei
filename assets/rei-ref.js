/* Método REI — usa o script de afiliados padrão (arena-events/public/assets/ref.js). Não edite aqui: edite lá e copie.
   Mantém o cookie "rei_ref" (quem já chegou por link continua marcado) e registra as visitas no cadastro central. */
window.AE_REF_CONFIG = window.AE_REF_CONFIG || { site: "metodorei", dominio: "metodorei.com", chave: "rei_ref", endpoint: "https://events.arenaglobalcenter.com/api/ref/visita" };
/* Arena — rastreamento de afiliados (?ref=CODIGO), padrão de todos os sites com carrinho.
   Mesmo comportamento do rei-ref.js do Método REI: guarda o código por 30 dias (cookie no domínio + localStorage),
   o ?ref= mais recente vale, e repassa o código para links internos, WhatsApp, formulários e checkout.
   A mais: registra as visitas (uma por página por sessão) no cadastro central de afiliados (events.arenaglobalcenter.com),
   para o painel mostrar o funil visita → lead → compra de cada afiliado.
   Configuração opcional antes do script: window.AE_REF_CONFIG = { site: "metodorei", dominio: "metodorei.com", endpoint: "https://events.arenaglobalcenter.com/api/ref/visita" }.
   API: window.REI_REF / window.AE_REF → get(), decorate(url). */
(function () {
  "use strict";
  if (window.AE_REF) return;
  var CFG = window.AE_REF_CONFIG || {};

  var KEY = CFG.chave || "ae_ref", PARAM = "ref", DAYS = 30, MAX_AGE = DAYS * 864e5;
  var VALID = /^[a-z0-9_-]{1,64}$/; // códigos sempre em minúsculas
  var ROOT_DOMAIN = CFG.dominio || location.hostname.split(".").slice(-2).join(".");
  var SITE = CFG.site || "events", ENDPOINT = CFG.endpoint || "/api/ref/visita";
  var WA_HOSTS = /^(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com|(www\.)?whatsapp\.com)$/i;
  var host = location.hostname;
  var onRoot = host === ROOT_DOMAIN || host.slice(-ROOT_DOMAIN.length - 1) === "." + ROOT_DOMAIN;

  function valid(v) { return typeof v === "string" && VALID.test(v); }
  function norm(v) { return typeof v === "string" ? v.trim().toLowerCase() : v; }

  function readCookie() {
    var m = document.cookie.match(new RegExp("(?:^|;\\s*)" + KEY + "=([^;]*)"));
    if (!m) return null;
    try { var v = norm(decodeURIComponent(m[1])); return valid(v) ? v : null; } catch (e) { return null; }
  }
  function readStorage() {
    try {
      var o = JSON.parse(localStorage.getItem(KEY) || "null");
      if (o && valid(norm(o.code)) && o.exp > Date.now()) return norm(o.code); // códigos antigos com maiúsculas continuam valendo
      if (o) localStorage.removeItem(KEY);
    } catch (e) {}
    return null;
  }
  function save(code) {
    var c = KEY + "=" + encodeURIComponent(code) + "; Max-Age=" + DAYS * 86400 + "; Path=/; SameSite=Lax";
    if (onRoot) c += "; Domain=." + ROOT_DOMAIN;
    if (location.protocol === "https:") c += "; Secure";
    try { document.cookie = c; } catch (e) {}
    try { localStorage.setItem(KEY, JSON.stringify({ code: code, exp: Date.now() + MAX_AGE })); } catch (e) {}
  }

  // O ?ref= mais recente sempre substitui o anterior.
  var fromUrl = null;
  try { fromUrl = norm(new URLSearchParams(location.search).get(PARAM)); } catch (e) {}
  if (valid(fromUrl)) save(fromUrl); else fromUrl = null;

  function get() { return fromUrl || readCookie() || readStorage(); }

  function isInternal(u) {
    var h = u.hostname;
    return h === host || h === ROOT_DOMAIN || h.slice(-ROOT_DOMAIN.length - 1) === "." + ROOT_DOMAIN;
  }

  function decorate(url) {
    var code = get();
    if (!code || url == null) return url;
    var raw = String(url).trim();
    if (!raw || raw.charAt(0) === "#" || /^(mailto|tel|sms|javascript|data|blob):/i.test(raw)) return url;
    var u;
    try { u = new URL(raw, location.href); } catch (e) { return url; }
    var absolute = /^[a-z][a-z0-9+.-]*:|^\/\//i.test(raw);

    if (/^https?:$/.test(u.protocol) && WA_HOSTS.test(u.hostname)) {
      var tag = "[ref: " + code + "]";
      var text = (u.searchParams.get("text") || "").replace(/\s*\[ref: [A-Za-z0-9_-]{1,64}\]\s*$/, "");
      u.searchParams.set("text", text ? text + " " + tag : tag);
      u.search = u.search.replace(/\+/g, "%20"); // literal "+" is already %2B; wa.me expects %20 for spaces
      return u.toString();
    }
    if (!/^https?:$/.test(u.protocol) || !isInternal(u)) return url;
    if (u.searchParams.get(PARAM) === code) return url;
    u.searchParams.set(PARAM, code);
    if (!absolute && u.origin === location.origin) return u.pathname + u.search + u.hash;
    return u.toString();
  }

  function decorateLink(a) {
    var href = a.getAttribute("href");
    if (href == null) return;
    var next = decorate(href);
    if (next !== href) a.setAttribute("href", next);
  }
  function decorateForm(f) {
    var code = get();
    if (!code) return;
    var input = f.querySelector("input[name='" + PARAM + "']");
    if (!input) {
      input = document.createElement("input");
      input.type = "hidden"; input.name = PARAM;
      f.appendChild(input);
    }
    if (input.value !== code) input.value = code;
  }
  // Checkout (GHL em pag.metodorei.com): preenche campos cujo name/placeholder tenha "referral" ou "ref".
  var REF_FIELD = /referral|(^|[^a-z])ref([^a-z]|$)/i;
  var valueSetter = (Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value") || {}).set;
  function fillInput(el) {
    var code = get();
    if (!code || el.tagName !== "INPUT" || /^(checkbox|radio|submit|button|file|password)$/i.test(el.type)) return;
    if (!REF_FIELD.test(el.name || "") && !REF_FIELD.test(el.getAttribute("placeholder") || "")) return;
    if (el.value === code) return;
    if (valueSetter) valueSetter.call(el, code); else el.value = code;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function scan(root) {
    if (!root || !root.querySelectorAll) return;
    if (root.matches && root.matches("a[href],area[href]")) decorateLink(root);
    if (root.tagName === "FORM") decorateForm(root);
    if (root.tagName === "INPUT") fillInput(root);
    var inputs = root.querySelectorAll("input");
    for (var n = 0; n < inputs.length; n++) fillInput(inputs[n]);
    var links = root.querySelectorAll("a[href],area[href]");
    for (var i = 0; i < links.length; i++) decorateLink(links[i]);
    var forms = root.querySelectorAll("form");
    for (var j = 0; j < forms.length; j++) decorateForm(forms[j]);
  }

  // Visita: uma por página por sessão, enquanto houver código de afiliado guardado.
  function visitante() {
    try {
      var v = localStorage.getItem("ae_vid");
      if (!v) { v = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)).slice(0, 36); localStorage.setItem("ae_vid", v); }
      return v;
    } catch (e) { return ""; }
  }
  function registrarVisita() {
    var code = get();
    if (!code || !navigator.sendBeacon) return;
    var marca = "ae_vis:" + code + ":" + location.pathname;
    try { if (sessionStorage.getItem(marca)) return; sessionStorage.setItem(marca, "1"); } catch (e) {}
    var utm = ""; try { utm = new URLSearchParams(location.search).get("utm_source") || ""; } catch (e) {}
    try {
      navigator.sendBeacon(ENDPOINT, new Blob([JSON.stringify({ ref: code, site: SITE, caminho: location.pathname, visitante: visitante(), utm_source: utm })], { type: "text/plain" }));
    } catch (e) {}
  }

  function start() {
    if (!get()) return;
    registrarVisita();
    scan(document);
    if ("MutationObserver" in window) {
      new MutationObserver(function (list) {
        for (var i = 0; i < list.length; i++) {
          var m = list[i];
          if (m.type === "attributes") { if (m.attributeName === "href") decorateLink(m.target); else fillInput(m.target); continue; }
          for (var k = 0; k < m.addedNodes.length; k++) {
            var n = m.addedNodes[k];
            if (n.nodeType === 1) { scan(n); if (n.closest) { var f = n.closest("form"); if (f) decorateForm(f); } }
          }
        }
      }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["href", "name", "placeholder"] });
    }
  }

  // Rede de segurança: confere o link no momento do clique e no envio do formulário.
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest && e.target.closest("a[href],area[href]");
    if (a) decorateLink(a);
  }, true);
  document.addEventListener("submit", function (e) { if (e.target && e.target.tagName === "FORM") decorateForm(e.target); }, true);

  // Redirecionamentos por JavaScript via window.open
  var nativeOpen = window.open;
  if (typeof nativeOpen === "function") {
    window.open = function (url) {
      var args = Array.prototype.slice.call(arguments);
      if (typeof url === "string" || url instanceof URL) args[0] = decorate(String(url));
      return nativeOpen.apply(window, args);
    };
  }

  window.AE_REF = { get: get, decorate: decorate };
  if (!window.REI_REF) window.REI_REF = window.AE_REF; // o checkout usa REI_REF

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
