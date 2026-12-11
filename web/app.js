"use strict";
const $ = id => document.getElementById(id);
const fmt = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 3 });
const dateFmt = new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Madrid" });
const tableURL = id => "https://www.ine.es/jaxiT3/Tabla.htm?t=" + id;
const unitString = (value, unit) => fmt.format(value) + (unit === "%" ? " %" : " personas");
let catalog = [], cards = [], snapshots = {}, selected, active = null, result = null;
let pending = null, clock = null;
const scope = v => [v.indicator, v.territory, v.category, v.frequency, v.unit].join(" · ");

function status(text) { $("status").textContent = text; }
function progress(busy) {
  $("submit").disabled = busy || !series();
  $("cancel").hidden = !busy;
  $("progress").hidden = !busy;
  if (clock !== null) clearInterval(clock);
  clock = null;
  if (busy) {
    const start = performance.now();
    const update = () => { $("elapsed").textContent = Math.floor((performance.now() - start) / 1000) + " s"; };
    update();
    clock = setInterval(update, 1000);
  }
}
function resetResult(message) {
  if (pending !== null) clearTimeout(pending);
  pending = null;
  if (active) active.abort();
  active = null;
  result = null;
  progress(false);
  $("report").hidden = true;
  $("source").replaceChildren();
  $("rows").replaceChildren();
  $("plot").replaceChildren();
  status(message);
}
function options(control, choices) {
  control.replaceChildren(...choices.map(x => new Option(x, x)));
}
function categories(preferred) {
  const values = selected.series.filter(x => x.territory === $("territory").value).map(x => x.category);
  options($("category"), values);
  if (values.includes(preferred)) $("category").value = preferred;
}
function series() {
  return selected?.series.find(s => s.territory === $("territory").value && s.category === $("category").value);
}
function syncCards() {
  const code = series()?.code;
  for (const button of $("choices").children) button.setAttribute("aria-pressed", String(button.dataset.code === code));
}
function choose(card) {
  selected = card.entry;
  resetResult("");
  $("indicator").textContent = selected.indicator;
  $("method").textContent = selected.note;
  $("unit").textContent = "Unidad: " + selected.unit + ". Periodicidad: " + selected.frequency + ".";
  $("table-link").href = tableURL(selected.table);
  $("table-link").hidden = false;
  const territories = [...new Set(selected.series.map(x => x.territory))];
  options($("territory"), territories);
  $("territory").disabled = territories.length === 1;
  $("category-label").textContent = selected.id === "ipc" ? "Grupo del IPC" : "Sexo";
  $("filter-note").textContent = selected.id === "ipc"
    ? "IPC nacional: variación interanual por grupo."
    : "Solo se ofrecen cruces de territorio y sexo publicados por el INE.";
  $("territory").value = card.spec.territory;
  categories(card.spec.category);
  $("count").value = "12";
  for (const o of $("count").options) {
    const period = { mensual: "meses publicados", trimestral: "trimestres publicados", anual: "años publicados" };
    o.text = "Últimos " + o.value + " " + period[selected.frequency];
  }
  $("fields").disabled = false;
  $("submit").disabled = false;
  syncCards();
  if (!showSnapshot(card.spec.code, +$("count").value)) {
    status("No está disponible la copia inicial. Cambia un filtro o pulsa «Actualizar en el INE».");
  }
}
const plain = s => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
function filter() {
  const tokens = plain($("search").value).match(/[a-z0-9]+/g) || [];
  const items = cards.filter(card => {
    const {entry, spec} = card;
    const searchable = plain([entry.theme, card.title, entry.indicator, entry.table, card.terms, spec.territory, spec.category].join(" "));
    return tokens.every(t => searchable.includes(t));
  });
  const count = items.length;
  $("matches").textContent = count
    ? count + " de " + cards.length + " tarjetas de mediaINE."
    : "Ninguna tarjeta coincide. Para otros territorios, abre una tarjeta del tema y cambia el filtro Territorio; para otras tablas, ve a INEbase.";
  $("choices").replaceChildren(...items.map(card => {
    const b = document.createElement("button"), tag = document.createElement("small");
    b.className = "choice";
    b.type = "button";
    b.dataset.id = card.id;
    b.dataset.code = card.spec.code;
    tag.textContent = card.entry.theme + " / " + card.entry.table;
    b.append(tag, document.createTextNode(card.title));
    b.addEventListener("click", () => {
      choose(card);
      $("results").focus({preventScroll:true});
      $("results").scrollIntoView({block:"start"});
    });
    return b;
  }));
  syncCards();
}
function el(tag, value) { const e = document.createElement(tag); e.textContent = value; return e; }
function link(label, url) {
  const a = el("a", label);
  const source = new URL(url);
  if (source.protocol !== "https:" || !["www.ine.es","servicios.ine.es"].includes(source.hostname)) return el("span", label);
  a.href = source.href; a.target = "_blank"; a.rel = "noopener noreferrer";
  return a;
}
function svg(tag, attrs, value) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k,v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (value !== undefined) e.textContent = value;
  return e;
}
function chart(data) {
  const points = data.points, valid = points.filter(p => p.value !== null);
  const target = $("plot");
  target.replaceChildren();
  $("figure").hidden = valid.length === 0;
  if (!valid.length) return;
  const left = 96, right = 612, top = 25, bottom = 210;
  let min = Math.min(...valid.map(p => p.value)), max = Math.max(...valid.map(p => p.value));
  if (data.unit === "%") { min = Math.min(min, 0); max = Math.max(max, 0); }
  const pad = (max - min) * .1 || (data.unit === "%" ? 1 : Math.max(1, max * .02));
  min = min < 0 || data.unit === "personas" ? min - pad : min;
  max += pad;
  if (data.unit === "personas") min = Math.max(0, min);
  const start = points[0].order, end = points.at(-1).order;
  const x = p => start === end ? (left + right) / 2 : left + (p.order - start) * (right - left) / (end - start);
  const y = v => bottom - (v - min) * (bottom - top) / (max - min);
  const g = svg("svg", { viewBox: "0 0 640 258", role: "img", "aria-labelledby": "plot-title" });
  g.append(svg("title", {id:"plot-title"}, "Evolución de " + data.indicator + ". Valores exactos en la tabla siguiente."));
  const ticks = [...new Set([min, (min + max) / 2, max, ...(min < 0 && max > 0 ? [0] : [])])].sort((a,b) => a-b).filter((t, i, all) => t === 0 || !all.includes(0) || Math.abs(y(t)-y(0)) >= 17);
  for (const t of ticks) {
    g.append(svg("line",{x1:left,x2:right,y1:y(t),y2:y(t),class:t===0?"zero":"gridline"}));
    g.append(svg("text",{x:left-8,y:y(t)+4,"text-anchor":"end",class:"plot-label"},fmt.format(data.unit === "personas" ? Math.round(t) : Number(t.toFixed(2)))));
  }
  for (const [i,p] of points.entries()) {
    if (p.value === null) continue;
    const prev = points[i-1];
    if (prev && prev.value !== null && p.order - prev.order === 1) g.append(svg("line",{x1:x(prev),x2:x(p),y1:y(prev.value),y2:y(p.value),class:"trace"}));
    const mark = svg("circle",{cx:x(p),cy:y(p.value),r:4,class:p.status_code===1 ? "dot" : "dot open"});
    mark.append(svg("title",{},p.period + ": " + unitString(p.value,data.unit) + " · " + p.status));
    g.append(mark);
  }
  for (const i of [...new Set([0, Math.floor((points.length-1)/2), points.length-1])]) {
    const p = points[i];
    g.append(svg("text",{x:x(p),y:bottom+27,"text-anchor":"middle",class:"plot-label"},p.period));
  }
  target.append(g);
  $("caption").textContent = "Unidad: " + data.unit + ". Los círculos abiertos marcan datos no definitivos. No se conectan periodos con huecos." + (data.unit === "personas" && min > 0 ? " El eje vertical no empieza en cero." : "");
}
function render(data, mode, message="") {
  data = {...data, source_mode:mode};
  result = data;
  $("mode").textContent = mode === "directo" ? "INE · Consulta en directo" : "INE · Copia local";
  $("mode").dataset.mode = mode;
  $("scope").textContent = scope(data);
  const last = data.points.at(-1);
  $("latest").textContent = !last ? "El INE no devolvió periodos." : last.period + ": " + (last.value === null ? last.status : unitString(last.value, data.unit) + " · " + last.status.toLowerCase());
  $("rows").replaceChildren(...[...data.points].reverse().map(p => {
    const tr = document.createElement("tr"), th = el("th", p.period);
    th.scope = "row";
    const val = el("td", p.value === null ? "—" : fmt.format(p.value)); val.className = "num";
    tr.append(th,val,el("td",p.status));
    return tr;
  }));
  $("csv").disabled = !data.points.length;
  const title = el("p", "Fuente: INE · ");
  title.append(link("Tabla " + data.table + " · " + data.table_title, data.table_url));
  const links = el("p", "");
  links.append(link("Serie " + data.series, data.series_url), document.createTextNode(" · "), link("Consulta reproducible (JSON del INE)", data.api_url));
  $("source").replaceChildren(title, links, el("p", data.official_series_name), el("p", "Extracción del INE: " + dateFmt.format(new Date(data.extracted_at)) + " (hora peninsular española)."),
    el("p", mode === "directo" ? "Respuesta recibida en esta consulta." : "Vista de una copia fechada; no se ha consultado al INE ahora."));
  chart(data);
  $("report").hidden = false;
  const summary = data.points.length ? data.points.length + " de " + data.requested_periods + " periodos · " + data.points.filter(p => p.value !== null).length + " con valor." : "No hay observaciones en la respuesta.";
  status(message ? message + " " + summary : summary);
}
function showSnapshot(code, count, message) {
  const cached = snapshots[code];
  if (!cached || cached.series !== code || !Array.isArray(cached.points)) return false;
  render({...cached, requested_periods:count, points:cached.points.slice(-count)}, "copia_local", message);
  return true;
}
async function request(path, signal) {
  const r = await fetch(path, {signal});
  const body = await r.json();
  if (!r.ok) throw new Error(body.error || "No se pudo completar la consulta.");
  return body;
}
async function loadSeries() {
  const spec = series();
  if (!spec) return;
  const count = +$("count").value;
  resetResult("");
  const ctl = new AbortController();
  active = ctl;
  progress(true);
  $("phase").textContent = "Consultando " + selected.indicator + " · " + spec.territory + "…";
  try {
    const data = await request("./api/series?" + new URLSearchParams({code:spec.code,n:count}), ctl.signal);
    if (active !== ctl) return;
    if (data.series !== spec.code || data.requested_periods !== count || !Array.isArray(data.points)) {
      throw new Error("La respuesta no corresponde a la serie solicitada.");
    }
    $("phase").textContent = "Preparando el gráfico y la tabla…";
    render(data,"directo");
  } catch (error) {
    if (active !== ctl) return;
    const message = error instanceof SyntaxError ? "No se recibió una respuesta válida." :
      error instanceof TypeError ? "No se pudo conectar con mediaINE." : error.message;
    if (!showSnapshot(spec.code,count,message + " Se muestra la copia local.")) status(message);
  } finally {
    if (active === ctl) { active = null; progress(false); }
  }
}
$("form").addEventListener("submit", e => { e.preventDefault(); void loadSeries(); });
$("cancel").addEventListener("click", () => {
  const spec = series(), count = +$("count").value;
  resetResult("Consulta cancelada.");
  if (spec) showSnapshot(spec.code,count,"Consulta cancelada. Se muestra la copia local.");
});
for (const id of ["territory", "category", "count"]) $(id).addEventListener("change", () => {
  if (!selected) return;
  if (id === "territory") categories($("category").value);
  syncCards();
  resetResult("Preparando la consulta…");
  pending = setTimeout(loadSeries, 160);
});
$("search").addEventListener("input", filter);
function download(ext, type, content) {
  const url = URL.createObjectURL(new Blob([content], {type}));
  const a = document.createElement("a");
  a.href = url; a.download = "mediaINE-" + result.series + "." + ext;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$("csv").addEventListener("click", () => {
  if (!result || !result.points.length) return;
  const headers = ["periodo","valor","estado","codigo_estado_ine","unidad","indicador","territorio","categoria","periodicidad","tabla_ine","serie_ine","url_tabla","url_consulta","extraccion_utc","modo_consulta"];
  const v = result;
  const lines = [headers, ...v.points.map(p => [p.period, p.value === null ? "" : String(p.value).replace(".", ","), p.status, p.status_code, v.unit, v.indicator, v.territory, v.category, v.frequency, v.table, v.series, v.table_url, v.api_url, v.extracted_at, v.source_mode])];
  download("csv", "text/csv;charset=utf-8", "\uFEFF" + lines.map(line => line.map(x => '"' + String(x ?? "").replaceAll('"','""') + '"').join(";")).join("\r\n") + "\r\n");
});
$("json").addEventListener("click", () => { if(result) download("json", "application/json", JSON.stringify(result,null,2) + "\n"); });
request("./api/guided").then(data => {
  catalog = data.catalog;
  snapshots = data.snapshots;
  const byCode = new Map(catalog.flatMap(entry => entry.series.map(spec => [spec.code, {entry,spec}])));
  cards = data.presets.filter(x => byCode.has(x.code)).map(x => ({...x,...byCode.get(x.code)}));
  if (!cards.length) throw new Error("Catálogo sin tarjetas.");
  filter();
  choose(cards[0]);
}).catch(() => status("No se pudo cargar el catálogo. Vuelve a abrir la página."));
