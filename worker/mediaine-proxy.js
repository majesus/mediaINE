// Intermediario CORS de solo lectura para la demo webR de mediaINE (Cloudflare Workers).
//
// El navegador no puede leer servicios.ine.es porque el INE no envía permiso CORS. Este
// Worker pide al INE exclusivamente las series del catálogo de mediaINE, con los periodos
// admitidos, y devuelve la respuesta tal cual con permiso CORS para el origen indicado.
// No guarda datos, no usa claves ni secretos y no admite otras rutas ni URL arbitrarias.
// La validación de la respuesta sigue haciéndola el código R de mediaINE en el navegador.
//
// Uso:  GET https://<worker>/DATOS_SERIE/IPC290750?nult=12

import { SERIES } from "./series.js";

// Orígenes autorizados a leer este Worker. Edita esta lista con la dirección de tu página.
export const ALLOWED_ORIGINS = ["https://majesus.github.io"];

const UPSTREAM = "https://servicios.ine.es/wstempus/js/es/DATOS_SERIE/";
const LIMITS = new Set(["4", "8", "12", "24"]);
const MAX_BYTES = 1024 * 1024;
const TIMEOUT_MS = 9000;

function reply(status, body, origin, extra = {}) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Vary": "Origin",
    ...extra,
  };
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });
}

export default {
  async fetch(request, _env, _ctx, fetcher = fetch) {
    const origin = request.headers.get("Origin");
    const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : null;
    if (request.method === "OPTIONS") {
      return allowed
        ? new Response(null, { status: 204, headers: {
            "Access-Control-Allow-Origin": allowed, "Access-Control-Allow-Methods": "GET",
            "Access-Control-Max-Age": "86400", "Vary": "Origin" } })
        : new Response(null, { status: 403 });
    }
    if (request.method !== "GET") return reply(405, { error: "Método no admitido." }, allowed);
    // Las peticiones de navegador sin Origin (barra de direcciones) o desde otras páginas se rechazan.
    if (!allowed) return reply(403, { error: "Origen no autorizado." }, null);
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/DATOS_SERIE\/([A-Z]+[0-9]+)$/);
    const keys = [...url.searchParams.keys()];
    const n = url.searchParams.get("nult");
    if (!match || !SERIES.has(match[1]) || keys.length !== 1 || keys[0] !== "nult" || !LIMITS.has(n))
      return reply(400, { error: "Elige una serie y un periodo del catálogo." }, allowed);
    try {
      const upstream = await fetcher(`${UPSTREAM}${match[1]}?nult=${n}`, {
        headers: { Accept: "application/json", "User-Agent": "mediaINE-proxy/0.1" },
        redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // Una redirección no se sigue: se informa, para que el fallo sea diagnosticable.
      if (upstream.status >= 300 && upstream.status < 400)
        return reply(502, { error: "El INE respondió con una redirección.",
          detalle: `${upstream.status} -> ${upstream.headers.get("Location")}` }, allowed);
      const type = upstream.headers.get("Content-Type") || "";
      const body = new Uint8Array(await upstream.arrayBuffer());
      if (!upstream.ok || !type.includes("application/json") || body.length > MAX_BYTES)
        return reply(502, { error: "El INE no devolvió una respuesta utilizable.",
          detalle: `${upstream.status} ${type}` }, allowed);
      return reply(200, new TextDecoder().decode(body), allowed, { "Cache-Control": "public, max-age=300" });
    } catch (e) {
      // "detalle" solo contiene el tipo y el mensaje del error de red (sin datos del usuario).
      return reply(502, { error: "No se pudo consultar el INE.", detalle: `${e && e.name}: ${e && e.message}` }, allowed);
    }
  },
};
