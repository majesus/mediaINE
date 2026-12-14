// Generado por worker/tools: python worker/build_series.py. No editar a mano.
const SERIES = new Set(["ECP320", "ECP319", "ECP318", "ECP115502", "ECP113563", "ECP111624", "ECP115501", "ECP113562", "ECP111623", "ECP115500", "ECP113561", "ECP111622", "ECP115499", "ECP113560", "ECP111621", "ECP115498", "ECP113559", "ECP111620", "ECP115497", "ECP113558", "ECP111619", "ECP115496", "ECP113557", "ECP111618", "ECP115495", "ECP113556", "ECP111617", "ECP115494", "ECP113555", "ECP111616", "ECP115493", "ECP113554", "ECP111615", "ECP115492", "ECP113553", "ECP111614", "ECP115491", "ECP113552", "ECP111613", "ECP115490", "ECP113551", "ECP111612", "ECP115489", "ECP113550", "ECP111611", "ECP115488", "ECP113549", "ECP111610", "ECP115487", "ECP113548", "ECP111609", "ECP115486", "ECP113547", "ECP111608", "ECP115485", "ECP113546", "ECP111607", "ECP115484", "ECP113545", "ECP111606", "EPA667825", "EPA667963", "EPA667687", "EPA667830", "EPA667968", "EPA667692", "EPA667837", "EPA667975", "EPA667699", "EPA667844", "EPA667982", "EPA667706", "EPA667851", "EPA667989", "EPA667713", "EPA667858", "EPA667996", "EPA667720", "EPA667865", "EPA668003", "EPA667727", "EPA667879", "EPA668017", "EPA667741", "EPA667872", "EPA668010", "EPA667734", "EPA667886", "EPA668024", "EPA667748", "EPA667949", "EPA667673", "EPA667811", "EPA667893", "EPA668031", "EPA667755", "EPA667900", "EPA668038", "EPA667762", "EPA667907", "EPA668045", "EPA667769", "EPA667914", "EPA668052", "EPA667776", "EPA667956", "EPA667680", "EPA667818", "EPA667921", "EPA668059", "EPA667783", "EPA667928", "EPA668066", "EPA667790", "EPA667935", "EPA668073", "EPA667797", "EPA667942", "EPA667666", "EPA667804", "IPC290750", "IPC290754", "IPC290778", "IPC290758", "IPC290762", "IPC290766", "IPC290770", "IPC290774", "IPC290782", "IPC290786", "IPC290790", "IPC290794", "IPC290798", "IPC290802", "IPC290752", "IPC290756", "IPC290780", "IPC290760", "IPC290764", "IPC290768", "IPC290772", "IPC290776", "IPC290784", "IPC290788", "IPC290792", "IPC290796", "IPC290800", "IPC290804"]);

// Intermediario CORS de solo lectura para la demo webR de mediaINE (Cloudflare Workers).
//
// El navegador no puede leer servicios.ine.es porque el INE no envía permiso CORS. Este
// Worker pide al INE exclusivamente las series del catálogo de mediaINE, con los periodos
// admitidos, y devuelve la respuesta tal cual con permiso CORS para el origen indicado.
// No guarda datos, no usa claves ni secretos y no admite otras rutas ni URL arbitrarias.
// La validación de la respuesta sigue haciéndola el código R de mediaINE en el navegador.
//
// Uso:  GET https://<worker>/DATOS_SERIE/IPC290750?nult=12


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
