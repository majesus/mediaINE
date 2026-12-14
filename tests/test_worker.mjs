// Pruebas del Worker CORS: node tests/test_worker.mjs (sin red; el INE se simula).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker, { ALLOWED_ORIGINS } from "../worker/mediaine-proxy.js";
import { SERIES } from "../worker/series.js";

const ORIGIN = ALLOWED_ORIGINS[0];
const catalog = JSON.parse(readFileSync(new URL("../catalog.json", import.meta.url), "utf8"));
assert.deepEqual([...SERIES], catalog.flatMap(e => e.series.map(s => s.code)), "worker/series.js desactualizado: python worker/build_series.py");

const calls = [];
const ine = (body = '{"COD":"IPC290750","Data":[]}', type = "application/json", status = 200) => async (url, init) => {
  calls.push({ url, init });
  return new Response(body, { status, headers: { "Content-Type": type } });
};
const ask = (path, { origin = ORIGIN, method = "GET", fetcher = ine() } = {}) =>
  worker.fetch(new Request("https://w.example" + path, { method, headers: origin ? { Origin: origin } : {} }), {}, {}, fetcher);

let r = await ask("/DATOS_SERIE/IPC290750?nult=12");
assert.equal(r.status, 200);
assert.equal(r.headers.get("Access-Control-Allow-Origin"), ORIGIN);
assert.equal(r.headers.get("Vary"), "Origin");
assert.equal(calls.at(-1).url, "https://servicios.ine.es/wstempus/js/es/DATOS_SERIE/IPC290750?nult=12");
assert.equal(calls.at(-1).init.redirect, "manual");
assert.deepEqual(await r.json(), { COD: "IPC290750", Data: [] });

const before = calls.length;
for (const path of ["/", "/DATOS_SERIE/EPA000?nult=4", "/DATOS_SERIE/IPC290750", "/DATOS_SERIE/IPC290750?nult=5",
  "/DATOS_SERIE/IPC290750?nult=4&x=1", "/DATOS_SERIE/IPC290750?x=4", "/DATOS_SERIE/https%3A%2F%2Fevil.example?nult=4",
  "/otra/IPC290750?nult=4", "/DATOS_SERIE/ipc290750?nult=4"]) {
  r = await ask(path);
  assert.equal(r.status, 400, path);
}
assert.equal(calls.length, before, "una consulta no válida llegó al INE");

for (const origin of [null, "https://evil.example", ORIGIN + ".evil.example", "http://majesus.github.io"]) {
  r = await ask("/DATOS_SERIE/IPC290750?nult=12", { origin });
  assert.equal(r.status, 403, String(origin));
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), null);
}
assert.equal(calls.length, before);

r = await ask("/DATOS_SERIE/IPC290750?nult=12", { method: "OPTIONS" });
assert.equal(r.status, 204);
assert.equal(r.headers.get("Access-Control-Allow-Origin"), ORIGIN);
assert.equal((await ask("/DATOS_SERIE/IPC290750?nult=12", { method: "OPTIONS", origin: "https://evil.example" })).status, 403);
assert.equal((await ask("/DATOS_SERIE/IPC290750?nult=12", { method: "POST" })).status, 405);

for (const fetcher of [ine("<html>", "text/html"), ine("{}", "application/json", 500),
  ine("x".repeat(1024 * 1024 + 1)), async () => { throw new Error("red"); }]) {
  r = await ask("/DATOS_SERIE/IPC290750?nult=12", { fetcher });
  assert.equal(r.status, 502);
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.equal((await r.json()).Data, undefined);
}
// Una redirección del INE no se sigue: se informa con 502 y un detalle diagnosticable.
const redir = async () => new Response(null, { status: 301, headers: { Location: "https://otro.example/x" } });
r = await ask("/DATOS_SERIE/IPC290750?nult=12", { fetcher: redir });
assert.equal(r.status, 502);
const cuerpo = await r.json();
assert.match(cuerpo.detalle, /^301 -> https:\/\/otro\.example/);
assert.equal(cuerpo.Data, undefined);

console.log("PASS: Worker CORS (catálogo, origen, límites y errores)");
