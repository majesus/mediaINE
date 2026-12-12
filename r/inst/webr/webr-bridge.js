"use strict";
// Puente de mediaINE para webR: la interfaz es la misma que la de escritorio y
// sigue pidiendo ./api/...; aquí esas peticiones se resuelven ejecutando en el
// navegador el código R del paquete (api_handle), sin servidor.
(() => {
  const script = document.currentScript;
  const WEBR = new URL(script.dataset.webr || "https://webr.r-wasm.org/v0.5.4/", location.href).href;
  const VERSION = (WEBR.match(/v(\d+\.\d+\.\d+)/) || [, ""])[1];
  const HERE = new URL("./", location.href);
  const API = new URL("./api/", location.href).pathname;
  const FILES = ["mediaINE.rds", "extdata/catalog.json", "extdata/presets.json", "extdata/snapshots.json"];
  // Intermediario CORS opcional (véase worker/). «?copias» lo desactiva y vuelve a las copias fechadas.
  const PROXY = (script.dataset.proxy || "").replace(/\/+$/, "");
  const LIVE = !!PROXY && !new URLSearchParams(location.search).has("copias");
  const nativeFetch = window.fetch.bind(window);
  let booting = null, card = null, chip = null, timer = 0, started = 0;

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  function panel() {
    if (card) return card;
    card = el("section", "webr-card");
    card.setAttribute("role", "status");
    card.setAttribute("aria-live", "polite");
    const head = el("div", "webr-head");
    head.append(el("span", "webr-kicker", "R en tu navegador · webR" + (VERSION ? " " + VERSION : "")), el("time", "webr-time", "0 s"));
    const close = el("button", "webr-close", "×");
    close.type = "button"; close.setAttribute("aria-label", "Ocultar aviso");
    close.addEventListener("click", () => card.classList.add("is-done"));
    card.append(head, el("strong", "webr-phase"), el("p", "webr-text"), el("progress", "webr-bar"), close);
    card.querySelector("progress").setAttribute("aria-label", "Preparando R");
    whenReady(() => document.body.append(card));
    return card;
  }
  function show(phase, text = "", busy = true) {
    const c = panel();
    c.classList.remove("is-done");
    c.classList.toggle("is-busy", busy);
    c.querySelector(".webr-phase").textContent = phase;
    c.querySelector(".webr-text").textContent = text;
    c.querySelector(".webr-bar").hidden = !busy;
  }
  function tick() { if (card) card.querySelector(".webr-time").textContent = Math.round((performance.now() - started) / 1000) + " s"; }
  function whenReady(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn, {once: true}); else fn();
  }
  function markEngine(text) {
    chip = chip || el("span", "engine-chip");
    chip.textContent = text;
    chip.title = "La lógica de mediaINE se ejecuta en R (WebAssembly) dentro de este navegador.";
    whenReady(() => { if (!chip.isConnected) document.querySelector(".masthead .brand-mark")?.after(chip); });
  }

  // Nota en línea y marcas «sin copia»: en la demo web, el INE no autoriza que la
  // página lea su API (CORS), así que solo hay datos para las series con copia fechada.
  function copies(catalog, snapshots) {
    whenReady(() => {
      const fields = document.getElementById("filter-note");
      if (fields && !document.getElementById("webr-note")) {
        const note = el("p", "webr-note");
        note.id = "webr-note";
        note.dataset.live = LIVE ? "si" : "no";
        note.append(el("strong", "", "Demo en el navegador."));
        if (LIVE) {
          note.append(document.createTextNode(" R valida cada consulta con el código del paquete y los datos llegan del INE a través de un intermediario propio, que no guarda nada. "));
          const off = el("a", "", "Usar solo copias fechadas");
          off.href = "?copias";
          note.append(off, document.createTextNode("."));
        } else {
          note.append(document.createTextNode(PROXY
            ? " Se muestran copias fechadas. "
            : " El INE no permite que una página web lea su API directamente, así que aquí se muestran copias fechadas. "));
          if (PROXY) {
            const on = el("a", "", "Consultar en directo");
            on.href = location.pathname;
            note.append(on, document.createTextNode(". "));
          }
          note.append(document.createTextNode("Las opciones marcadas «sin copia» solo se pueden consultar en directo con "),
            el("code", "", "mediaINE::run()"), document.createTextNode(" en R."));
        }
        fields.after(note);
      }
      if (LIVE) return;
      const has = new Set(Object.keys(snapshots));
      const territory = document.getElementById("territory");
      const group = document.getElementById("category");
      const legend = document.getElementById("indicator");
      if (!territory || !group || !legend) return;
      const entry = () => catalog.find(e => e.indicator === legend.textContent);
      const mark = () => {
        const e = entry();
        if (!e) return;
        for (const option of territory.options) {
          const ok = e.series.some(s => s.territory === option.value && has.has(s.code));
          option.dataset.copy = ok ? "si" : "no";
          const base = option.textContent.replace(/ · sin copia$/, "");
          option.textContent = ok ? base : base + " · sin copia";
        }
        for (const input of group.querySelectorAll("input")) {
          const spec = e.series.find(s => s.territory === territory.value && s.category === input.value);
          input.closest("label")?.toggleAttribute("data-sin-copia", !(spec && has.has(spec.code)));
        }
      };
      const watch = new MutationObserver(() => { watch.disconnect(); mark(); observe(); });
      const observe = () => {
        watch.observe(territory, {childList: true});
        watch.observe(group, {childList: true});
        watch.observe(legend, {childList: true, characterData: true, subtree: true});
      };
      territory.addEventListener("change", mark);
      mark(); observe();
    });
  }

  function boot() {
    booting ??= (async () => {
      started = performance.now();
      timer = setInterval(tick, 500);
      show("Descargando R", "La primera vez se descargan unos 20 MB; después el navegador los conserva en caché.");
      markEngine("R · iniciando");
      const {WebR, ChannelType} = await import(WEBR + "webr.mjs");
      const webR = new WebR({baseUrl: WEBR, channelType: ChannelType.PostMessage});
      await webR.init();
      show("Cargando el paquete mediaINE", "Catálogo, validación de series y copias locales fechadas.");
      await webR.FS.mkdir("/mediaINE");
      await webR.FS.mkdir("/mediaINE/extdata");
      const bytes = {};
      for (const name of FILES) {
        const res = await nativeFetch(new URL("mediaINE/" + name, HERE));
        if (!res.ok) throw new Error("No se pudo descargar " + name);
        bytes[name] = new Uint8Array(await res.arrayBuffer());
        await webR.FS.writeFile("/mediaINE/" + name, bytes[name]);
      }
      const text = name => JSON.parse(new TextDecoder().decode(bytes[name]));
      copies(text("extdata/catalog.json"), text("extdata/snapshots.json"));
      if (LIVE) await webR.evalRVoid("options(mediaINE.api_base = base)", {env: {base: PROXY}});
      const version = await webR.evalRString(`local({
        objs <- readRDS("/mediaINE/mediaINE.rds")
        env <- new.env(parent = globalenv())
        for (nm in names(objs)) {
          obj <- objs[[nm]]
          if (is.function(obj)) environment(obj) <- env
          assign(nm, obj, envir = env)
        }
        assign(".mediaINE", new.env(parent = emptyenv()), envir = env)
        attach(env, name = "mediaINE", warn.conflicts = FALSE)
        options(mediaINE.home = "/mediaINE")
        invisible(catalog_raw())
        paste(R.version$major, R.version$minor, sep = ".")
      })`);
      clearInterval(timer); tick();
      show("Listo · R " + version + " en WebAssembly", LIVE
        ? "Cada consulta en directo se valida con el código R del paquete mediaINE."
        : "Cada consulta se valida con el código R del paquete mediaINE.", false);
      markEngine("R " + version + " · webR");
      setTimeout(() => card?.classList.add("is-done"), 3500);
      document.documentElement.dataset.webr = "ready";
      // Acceso opcional para quien quiera ejecutar R en la consola del navegador.
      window.mediaINEWebR = webR;
      return webR;
    })().catch(error => {
      clearInterval(timer);
      document.documentElement.dataset.webr = "error";
      show("No se pudo iniciar R en este navegador", String(error?.message || error) + ". Prueba con otro navegador o usa la versión de escritorio: mediaINE::run().", false);
      markEngine("R no disponible");
      throw error;
    });
    return booting;
  }

  function abortError() { return new DOMException("La consulta se canceló.", "AbortError"); }

  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith(API)) return nativeFetch(input, init);
    const signal = init.signal || (input instanceof Request ? input.signal : undefined);
    if (signal?.aborted) throw abortError();
    const work = (async () => {
      const webR = await boot();
      const path = "/api/" + url.pathname.slice(API.length);
      const [status, type, body] = await webR.evalRRaw("webr_api(path, query)", "string[]",
        {env: {path, query: url.search.replace(/^\?/, "")}});
      if (path === "/api/series" && status === "502") document.documentElement.dataset.webrLive = "no";
      return new Response(body, {status: +status, headers: {"Content-Type": type + "; charset=utf-8"}});
    })();
    if (!signal) return work;
    return Promise.race([work, new Promise((_, reject) => signal.addEventListener("abort", () => reject(abortError()), {once: true}))]);
  };
  boot().catch(() => {});
})();
