"use strict";
const $ = id => document.getElementById(id);
const fmt = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 3 });
const dateFmt = new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Madrid" });
const tableURL = id => "https://www.ine.es/jaxiT3/Tabla.htm?t=" + id;
const unitString = (value, unit) => fmt.format(value) + (unit === "%" ? " %" : " personas");
let catalog = [], cards = [], searchIndex = [], suggestions = [], suggestionIndex = -1;
let snapshots = {}, selected, active = null, result = null;
let pending = null, clock = null, marked = new Set(), view = "series", chartWidth = 0;
const maxMarked = 4;
const allSexes = ["Hombres", "Mujeres"];
const isGender = () => selected && ["poblacion","paro"].includes(selected.id);
const T = labels.territory, PL = (p, f) => labels.period(p, f);
const scope = v => [v.indicator, T(v.territory), v.category, v.frequency, v.unit].join(" · ");

function status(text) { $("status").textContent = text; }
function progress(busy) {
  $("submit").disabled = busy || !specs().length;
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
function categorySpecs() {
  return selected?.series.filter(s => s.territory === $("territory").value) || [];
}
function officialTotal() {
  if (!isGender() || marked.size !== 2 || !allSexes.every(x=>marked.has(x))) return null;
  const label = selected.id === "paro" ? "Ambos sexos" : "Total";
  return categorySpecs().find(s => s.category === label) || null;
}
function specs() {
  const total = officialTotal();
  return view === "total" && total ? [total] : categorySpecs().filter(s => marked.has(s.category));
}
function syncCards() {
  const picked = specs();
  const code = view === "series" && picked.length===1 ? picked[0].code : null;
  for (const button of $("choices").children) button.setAttribute("aria-pressed", String(button.dataset.code === code));
}
function syncSelection() {
  for (const control of $("category").querySelectorAll("input")) {
    control.checked = marked.has(control.value);
    control.disabled = (marked.size === maxMarked && !control.checked);
  }
  $("category-summary").textContent = marked.size < 2 ? [...marked][0] || "Elige al menos una opción" : marked.size + " opciones seleccionadas";
  const total = officialTotal();
  if (!total) view = "series";
  $("view-mode").hidden = !total;
  $("display-mode").value = view;
  $("filter-note").textContent = selected.id === "ipc"
    ? "Compara hasta cuatro grupos. El índice general es una serie oficial, no la media de los grupos marcados."
    : total ? "El total es la serie publicada para ambos sexos en este territorio. No combina las tasas por media simple."
    : "Marca las series que quieras comparar. Para agrupar hombres y mujeres, marca solo esas dos opciones.";
}
function categories(preferred) {
  const values = categorySpecs().map(s=>s.category);
  marked = new Set(preferred.filter(x=>values.includes(x)));
  if (!marked.size && values.length) marked.add(values[0]);
  $("category").replaceChildren(...values.map(value=>{
    const label=el("label","");
    const input=document.createElement("input");
    input.type="checkbox"; input.value=value;
    label.append(input,el("span",value));
    return label;
  }));
  syncSelection();
}
function changed() {
  if (!selected) return;
  syncSelection(); syncCards();
  resetResult(specs().length ? "Preparando la consulta…" : "Marca al menos una opción para ver resultados.");
  if (specs().length) pending=setTimeout(loadSeries,160);
}
function choose(card, fetchIfMissing=false) {
  selected = card.entry;
  view = "series";
  $("category-menu").open = false;
  resetResult("");
  $("indicator").textContent = selected.indicator;
  $("method").textContent = selected.note;
  $("unit").textContent = "Unidad: " + selected.unit + ". Periodicidad: " + selected.frequency + ".";
  $("table-link").href = tableURL(selected.table);
  $("table-link").hidden = false;
  const territories = [...new Set(selected.series.map(x => x.territory))];
  territories.sort((x,y)=>x==="España"?-1:y==="España"?1:T(x).localeCompare(T(y),"es"));
  $("territory").replaceChildren(...territories.map(x=>new Option(T(x),x)));
  $("territory").disabled = territories.length === 1;
  $("category-label").textContent = selected.id === "ipc" ? "Grupo del IPC" : "Sexo";
  $("territory").value = card.spec.territory;
  categories([card.spec.category]);
  $("count").value = "12";
  for (const o of $("count").options) {
    const period = { mensual: "meses publicados", trimestral: "trimestres publicados", anual: "años publicados" };
    o.text = "Últimos " + o.value + " " + period[selected.frequency];
  }
  $("fields").disabled = false;
  $("submit").disabled = false;
  syncCards();
  if (!showSnapshots([card.spec], +$("count").value)) {
    if (fetchIfMissing) void loadSeries();
    else status("No está disponible la copia inicial. Cambia un filtro o pulsa «Actualizar en el INE».");
  }
}
const plain = s => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const stopWords = new Set("a al con como de del el en la las lo los me para por que se un una y".split(" "));
const words = s => (plain(s).match(/[a-z0-9]+/g) || []).filter(w=>!stopWords.has(w));
const searchAliases = {
  poblacion: "residentes habitantes demografia",
  paro: "desempleo EPA parado parados laboral",
  ipc: "inflacion precios variacion interanual coste vida"
};
function buildSearchIndex() {
  const territoryAlias = {
    "Asturias, Principado de":"Asturias",
    "Balears, Illes":"Baleares Islas Baleares",
    "Comunitat Valenciana":"Valencia Comunidad Valenciana",
    "Madrid, Comunidad de":"Comunidad Madrid",
    "Murcia, Región de":"Region Murcia",
    "País Vasco":"Euskadi",
    "Rioja, La":"La Rioja"
  };
  return catalog.flatMap(entry=>entry.series.map(spec=>{
    const gender=spec.category==="Hombres"?"masculino varones":spec.category==="Mujeres"?"femenino":
      ["Ambos sexos","Total"].includes(spec.category)?"total ambos sexos":"";
    const national=spec.territory==="España"?"nacional":"";
    const periodic=({anual:"año años",trimestral:"trimestre trimestres",mensual:"mes meses"})[entry.frequency];
    const label=entry.id==="ipc"?"IPC: "+spec.category:entry.indicator;
    return {entry,spec,label,detail:[T(spec.territory),entry.id==="ipc"?"Mensual · variación interanual":
      [spec.category,entry.frequency==="anual"?"Media anual":"Trimestral"].join(" · ")].join(" · "),
      tokens:[...new Set(words([entry.id,entry.theme,entry.indicator,entry.table,entry.frequency,periodic,
        spec.code,spec.territory,T(spec.territory),spec.category,national,gender,territoryAlias[spec.territory],searchAliases[entry.id]].join(" ")))]};
  }));
}
function matchingSeries(value) {
  const tokens=words(value);
  // «Precio de la vivienda» no es el grupo Vivienda del IPC.
  const realEstate=/(?:precio[s]? (?:de (?:la )?)?vivienda|precio[s]? (?:de )?(?:los )?pisos|hipoteca[s]?|alquiler(?:es)?)/.test(plain(value))
    && !tokens.includes("ipc") && !tokens.includes("inflacion");
  return searchIndex.filter(row=>!(realEstate&&row.entry.id==="ipc")
    && tokens.every(t=>row.tokens.some(w=>w.startsWith(t))));
}
function closeCatalog() {
  $("search").setAttribute("aria-expanded","false");
  $("search").removeAttribute("aria-activedescendant");
  $("browse-catalog").textContent="Ver catálogo";
  $("browse-catalog").setAttribute("aria-expanded","false");
  $("catalog-options").hidden=true;
  $("matches").hidden=true;
  suggestionIndex=-1;
}
function showCatalog() {
  suggestions=matchingSeries($("search").value);
  suggestionIndex=-1;
  $("search").removeAttribute("aria-activedescendant");
  const heading = $("search").value.trim() ? " coincidencias" : " series disponibles";
  const n=suggestions.length;
  $("matches").textContent=n ? (n===1?"1 coincidencia":n+heading) + " en mediaINE." :
    "No hay coincidencias en mediaINE. Puedes buscar esa consulta en INEbase.";
  $("matches").hidden=false;
  $("search").setAttribute("aria-expanded",String(n>0));
  $("catalog-options").hidden=!n;
  $("browse-catalog").textContent="Ver todo";
  $("browse-catalog").setAttribute("aria-expanded",String(n>0));
  if (!$("search").value.trim()) $("browse-catalog").textContent="Cerrar catálogo";
  const groups=[];
  for (const [i,row] of suggestions.entries()) {
    if (i===0||row.entry.id!==suggestions[i-1].entry.id) {
      const group=el("div","");
      group.setAttribute("role","group");
      group.setAttribute("aria-label",row.entry.theme);
      const label=el("div",row.entry.theme);
      label.className="catalog-group-label";
      label.setAttribute("aria-hidden","true");
      group.append(label);
      groups.push(group);
    }
    const option=el("div","");
    option.className="catalog-option";
    option.id="catalog-option-"+i;
    option.dataset.index=String(i);
    option.dataset.code=row.spec.code;
    option.setAttribute("role","option");
    option.setAttribute("aria-selected","false");
    option.append(el("strong",row.label),el("small",row.detail));
    groups.at(-1).append(option);
  }
  $("catalog-options").replaceChildren(...groups);
  $("catalog-options").scrollTop=0;
}
function activateSuggestion(i) {
  if (!suggestions[i]) return;
  if (suggestionIndex>=0) $("catalog-option-"+suggestionIndex)?.setAttribute("aria-selected","false");
  suggestionIndex=i;
  const option=$("catalog-option-"+i);
  option.setAttribute("aria-selected","true");
  $("search").setAttribute("aria-activedescendant",option.id);
  option.scrollIntoView({block:"nearest"});
}
function openChoice(choice, live=false) {
  closeCatalog();
  choose(choice,live);
  $("results").focus({preventScroll:true});
  $("results").scrollIntoView({block:"start"});
}
function chooseSuggestion(i) {
  const row=suggestions[i];
  if (!row) return;
  $("search").value="";
  openChoice(row,true);
}
function showExamples() {
  $("choices").replaceChildren(...cards.map(card=>{
    const b=el("button",""), tag=el("small",card.entry.theme+" / "+card.entry.table);
    b.className="choice"; b.type="button"; b.dataset.id=card.id; b.dataset.code=card.spec.code;
    b.append(tag,document.createTextNode(card.title));
    b.addEventListener("click",()=>openChoice(card));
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
function timelineFor(items,count) {
  const all = new Map(items.flatMap(s=>s.points.map(p=>[p.order,p])));
  return [...all.values()].sort((a,b)=>a.order-b.order).slice(-count).map(({order,period})=>({order,period}));
}
function chart() {
  if (!result) return;
  const target=$("plot");
  chartWidth=Math.max(270,Math.round(target.clientWidth || 640));
  const figure=editorialChart.make(result.items,result.timeline,chartWidth,true,unitString);
  target.replaceChildren(...(figure?[figure]:[]));
  $("figure").hidden=!figure;
  $("caption").textContent = "Puntos: valores publicados. Círculos abiertos: valores no definitivos. Las curvas solo guían la vista entre observaciones consecutivas; no estiman valores ni unen huecos."
    + (figure?.dataset.truncated==="true" ? " El eje vertical no empieza en cero." : "");
}
new ResizeObserver(() => {
  const w=$("plot").clientWidth;
  if (result && w && Math.max(270,w)!==chartWidth) chart();
}).observe($("plot"));
const changeFmt=new Intl.NumberFormat("es-ES",{maximumFractionDigits:2});
const signed = value => (value>0 ? "+" : "") + changeFmt.format(value);
function describeChanges(data) {
  $("descriptive").hidden=!data;
  if (!data) return;
  const {kind,rows,gap}=data, fq=result.items[0].frequency;
  const deltaUnit = kind==="poblacion"?" personas":" puntos porcentuales";
  const desc=row=>row.change===null?"sin comparación para esos periodos":
    row.change===0?"sin cambio en los valores publicados":
      (row.change>0?"sube ":"baja ")+changeFmt.format(Math.abs(row.change))+deltaUnit+
        (row.relative==null?"":" ("+signed(row.relative)+" %)");
  const sentences=[];
  if (gap?.current) {
    const v=gap.current.value;
    sentences.push("En "+PL(gap.current.period,fq)+", la tasa de paro de las mujeres " +
      (v===0?"es igual a la de los hombres en los datos publicados.":
        "es "+changeFmt.format(Math.abs(v))+" puntos "+(v>0?"mayor":"menor")+" que la de los hombres."));
    if(gap.change!==null) sentences.push("La diferencia mujeres − hombres "+
      (gap.change===0?"no varía":"cambia "+signed(gap.change)+" puntos porcentuales")+" respecto a "+PL(data.reference_period,fq)+".");
  } else {
    sentences.push((kind==="ipc"?"Cambio de la tasa interanual: ":"")+rows.map(r=>r.label+": "+desc(r)).join("; ")+".");
  }
  if(kind==="ipc") {
    const general=rows.find(r=>r.label==="Índice general");
    if (general?.current) {
      const v=general.current.value;
      sentences.push("El índice general "+(v===0?"es igual al de hace un año.":v>0?
        "está por encima del de hace un año.":"está por debajo del de hace un año."));
    }
    if (rows.length>1 && rows.every(r=>r.current)) {
      const max=Math.max(...rows.map(r=>r.current.value)), top=rows.filter(r=>r.current.value===max);
      if (top.length<rows.length)
        sentences.push("Entre las series seleccionadas, "+top.map(r=>r.label).join(" y ")+" registra"+
          (top.length>1?"n":"")+" la mayor tasa interanual: "+changeFmt.format(max)+" %.");
      else sentences.push("Las series seleccionadas tienen la misma tasa interanual publicada.");
    }
  }
  $("descriptive-summary").textContent=sentences.join(" ");
  $("descriptive-caption").textContent=data.comparison+" · "+T(data.territory)+(kind==="ipc"?" · Tasas interanuales":kind==="poblacion"?" · Personas":"");
  $("descriptive-prev").textContent=PL(data.reference_period,fq);
  $("descriptive-now").textContent=PL(data.current_period,fq);
  const shown=gap?[...rows,gap]:rows;
  $("descriptive-rows").replaceChildren(...shown.map(row=>{
    const tr=el("tr",""), title=el("th",row.label); title.scope="row"; tr.append(title);
    const level=kind==="poblacion"?"":row===gap?" pp":" %";
    const changeSuffix=row.unit==="pp"?" pp":"";
    for(const text of [row.reference?fmt.format(row.reference.value)+level:"—",row.current?fmt.format(row.current.value)+level:"—",
      row.change==null?"—":signed(row.change)+changeSuffix+(row.relative==null?"":" ("+signed(row.relative)+" %)")]) {
      const td=el("td",text);td.className="num";tr.append(td);
    }
    return tr;
  }));
  const notices=["Diferencias descriptivas, sin contraste de significación."];
  const absent=rows.filter(r=>!r.current);
  if(kind==="ipc"&&absent.length&&absent.length<rows.length) notices.push("Para "+PL(data.current_period,fq)+" el INE solo ha publicado "+
    rows.filter(r=>r.current).map(r=>r.label).join(", ")+" (dato de avance). El resto de series se incorporará después, por lo que aún no hay comparación completa.");
  else if(shown.some(r=>r.change===null)) notices.push(kind==="poblacion"&&result.items[0].requested_periods===4?
    "Para comparar con el mismo trimestre de hace un año, selecciona al menos 8 trimestres.":
    "Falta al menos una observación para los periodos comparados.");
  if(data.non_definitive) notices.push("El análisis incluye datos que no constan como definitivos en el INE.");
  if(kind==="poblacion"&&rows.some(r=>r.change!==null&&r.relative===null)) notices.push("No se calcula un porcentaje sobre una población inicial igual a cero.");
  $("descriptive-warning").textContent=notices.join(" ");
  $("descriptive-warning").hidden=!notices.length;
  $("descriptive-formula").textContent=data.method;
  $("descriptive-source").href=tableURL(data.table);
}
function headlineDelta(items) {
  const node=$("delta"), data=result.analysis, row=data?.rows[0];
  const ok=items.length===1 && row && row.change!==null && data.kind!=="ipc";
  node.hidden=!ok;
  if (!ok) return;
  const rel=row.relative==null?"":" ("+signed(row.relative)+" %)";
  node.textContent=(data.kind==="poblacion"?signed(row.change)+" personas":signed(row.change)+" pp")+rel+" respecto a "+PL(data.reference_period,result.items[0].frequency);
}
function citation(items,mode) {
  const first=items[0], days=[...new Set(items.map(v=>v.extracted_at.slice(0,10)))].sort();
  const names=items.length>1?items.map(v=>v.category).join(", ")+" · ":first.category+" · ";
  $("cite-text").textContent="Instituto Nacional de Estadística (INE), «"+first.indicator+"», "+names+T(first.territory)+
    ", tabla "+first.table+" ("+first.table_url+"). "+(mode==="directo"?"Consultado":"Copia extraída")+" el "+days.join(" / ")+
    " (UTC). Elaboración: mediaINE.";
}
function render(datasets, mode, count, message="") {
  const timeline=timelineFor(datasets,count);
  const orders = new Set(timeline.map(p=>p.order));
  const items = datasets.map(v=>({...v,source_mode:mode,points:v.points.filter(p=>orders.has(p.order))}));
  const multi=items.length>1;
  result = {items,timeline,mode,representation:view,analysis:descriptiveAnalysis.compute(selected.id,items,timeline)};
  $("mode").textContent = mode === "directo" ? "INE · Consulta en directo" : "INE · Copia local";
  $("mode").dataset.mode = mode;
  $("scope").textContent = multi ?
    [items[0].indicator,T(items[0].territory),items.length+" series",items[0].frequency,items[0].unit].join(" · ") :
    scope(items[0]);
  const last = timeline.at(-1), lastPoint = items[0].points.at(-1);
  $("latest").textContent = !last ? "El INE no devolvió periodos." : multi ? items.length + " series en el mismo gráfico" :
    PL(last.period,items[0].frequency) + ": " + (lastPoint.value === null ? lastPoint.status : unitString(lastPoint.value, items[0].unit) + " · " + lastPoint.status.toLowerCase());
  const head=document.createElement("tr");
  for (const label of (multi?["Periodo","Serie","Valor","Estado"]:["Periodo","Valor","Estado"])) {
    const th=el("th",label); th.scope="col"; if(label==="Valor") th.className="num"; head.append(th);
  }
  $("table-head").replaceChildren(head);
  const periodMaps=items.map(v=>new Map(v.points.map(p=>[p.order,p])));
  $("rows").replaceChildren(...[...timeline].reverse().flatMap(({period,order})=>items.map((v,i)=>{
    const p=periodMaps[i].get(order);
    const tr=document.createElement("tr"), th=el("th",PL(period,items[0].frequency)), val=el("td",p?.value==null?"—":fmt.format(p.value));
    th.scope="row"; val.className="num";
    const st=el("td",""), label=p?.status||"Sin observación";
    if(p?.status_code!==undefined && p.status_code!==1) { const c=el("span",(p.value==null?"":"○ ")+label); c.className="status-chip nd"; st.append(c); }
    else st.textContent=label;
    tr.append(th,...(multi?[el("td",v.category)]:[]),val,st);
    return tr;
  })));
  $("csv").disabled = !timeline.length;
  const title = el("p", "Fuente: INE · ");
  title.append(link("Tabla " + items[0].table + " · " + items[0].table_title, items[0].table_url));
  $("source").replaceChildren(title,...items.flatMap(data=>{
    const row=el("p",data.category + " · ");
    row.append(link("Serie " + data.series,data.series_url),document.createTextNode(" · "),link("Consulta JSON",data.api_url));
    return [row,el("p",data.official_series_name + " · Extracción: " + dateFmt.format(new Date(data.extracted_at)) + " (hora peninsular).")];
  }),el("p",mode==="directo"?"Datos recibidos en esta consulta.":"Copia fechada. No se ha consultado al INE en este momento."));
  if (view === "total") $("source").append(el("p",selected.id==="paro"?
    "Total oficial de la EPA: población parada de ambos sexos dividida por su población activa. No se promedian las dos tasas.":
    "Total publicado por el INE para ambos sexos; la aplicación no calcula un agregado."));
  $("report").hidden = false;
  chart();
  describeChanges(result.analysis);
  headlineDelta(items);
  citation(items,mode);
  const summary=timeline.length?timeline.length+" de "+count+" periodos · "+items.length+(multi?" series.":" serie."):"No hay observaciones en la respuesta.";
  status(message ? message+" "+summary : summary);
}
function showSnapshots(picked,count,message) {
  const copies = picked.map(spec=>{
    const cached=snapshots[spec.code];
    return cached?.series===spec.code && Array.isArray(cached.points) ?
      {...cached,requested_periods:count,points:cached.points.slice(-count)} : null;
  });
  if (!copies.length || copies.some(c=>!c)) return false;
  render(copies,"copia_local",count,message);
  return true;
}
async function request(path, signal) {
  const r = await fetch(path, {signal});
  const body = await r.json();
  if (!r.ok) throw new Error(body.error || "No se pudo completar la consulta.");
  return body;
}
async function loadSeries() {
  const picked = specs();
  if (!picked.length) return;
  const count = +$("count").value;
  resetResult("");
  const ctl = new AbortController();
  active = ctl;
  progress(true);
  $("phase").textContent = "Consultando " + (picked.length>1 ? picked.length+" series" : selected.indicator) + " · " + T(picked[0].territory) + "…";
  try {
    const items = await Promise.all(picked.map(async spec=>{
      const data=await request("./api/series?"+new URLSearchParams({code:spec.code,n:count}),ctl.signal);
      if (data.series!==spec.code || data.requested_periods!==count || !Array.isArray(data.points) ||
          data.territory!==spec.territory || data.category!==spec.category || data.table!==selected.table ||
          data.unit!==selected.unit || data.frequency!==selected.frequency) {
        throw new Error("La respuesta no corresponde a la serie solicitada.");
      }
      return data;
    }));
    if (active !== ctl) return;
    $("phase").textContent = "Preparando el gráfico y la tabla…";
    render(items,"directo",count);
  } catch (error) {
    if (active !== ctl) return;
    ctl.abort();
    const message = error instanceof SyntaxError ? "No se recibió una respuesta válida." :
      error instanceof TypeError ? "No se pudo conectar con mediaINE." : error.message;
    if (!showSnapshots(picked,count,message+" Se muestra la copia local.")) {
      status(message + (picked.length>1?" No se muestra una comparación incompleta.":""));
    }
  } finally {
    if (active === ctl) { active = null; progress(false); }
  }
}
$("form").addEventListener("submit", e => { e.preventDefault(); void loadSeries(); });
$("cancel").addEventListener("click", () => {
  const picked=specs(), count=+$("count").value;
  resetResult("Consulta cancelada.");
  showSnapshots(picked,count,"Consulta cancelada. Se muestra la copia local.");
});
$("territory").addEventListener("change",()=>{ if(selected){categories([...marked]);changed();} });
$("category").addEventListener("change", e=>{
  if (!selected || e.target.type!=="checkbox") return;
  if (e.target.checked && marked.size<maxMarked) marked.add(e.target.value);
  else marked.delete(e.target.value);
  changed();
});
$("category-menu").addEventListener("keydown", e=>{
  if(e.key==="Escape" && $("category-menu").open) {
    e.preventDefault(); $("category-menu").open=false; $("category-summary").focus();
  }
});
$("display-mode").addEventListener("change",()=>{ view=$("display-mode").value; changed(); });
$("count").addEventListener("change",changed);
$("search").addEventListener("input",()=>{if($("search").value.trim()) showCatalog();else closeCatalog();});
$("browse-catalog").addEventListener("click",()=>{
  if ($("search").getAttribute("aria-expanded")==="true" && !$("search").value.trim()) closeCatalog();
  else { $("search").value=""; showCatalog(); $("search").focus({preventScroll:true}); }
});
$("search").addEventListener("keydown",e=>{
  if (e.isComposing) return;
  const open=$("search").getAttribute("aria-expanded")==="true";
  if(e.key==="Escape"&&!$("matches").hidden){e.preventDefault();closeCatalog();return;}
  if(e.key==="Tab"){closeCatalog();return;}
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){
    e.preventDefault();
    if(!open) showCatalog();
    const next=suggestionIndex<0 ? (e.key==="ArrowDown"?0:suggestions.length-1)
      : Math.max(0,Math.min(suggestions.length-1,suggestionIndex+(e.key==="ArrowDown"?1:-1)));
    activateSuggestion(next);
  }
  if(e.key==="Enter"&&open){
    e.preventDefault();
    if(suggestionIndex>=0||suggestions.length===1) chooseSuggestion(Math.max(0,suggestionIndex));
    else activateSuggestion(0);
  }
});
$("catalog-options").addEventListener("click",e=>{
  const option=e.target.closest(".catalog-option");
  if(option) chooseSuggestion(Number(option.dataset.index));
});
document.addEventListener("click",e=>{if(!$("catalog-picker").contains(e.target))closeCatalog();});
function download(ext, type, content) {
  const url = URL.createObjectURL(new Blob([content], {type}));
  const a = document.createElement("a");
  a.href = url; a.download = "mediaINE-" + result.items.map(x=>x.series).join("-") + "." + ext;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$("csv").addEventListener("click", () => {
  if (!result?.timeline.length) return;
  const headers = ["periodo","valor","estado","codigo_estado_ine","unidad","indicador","territorio","categoria","periodicidad","tabla_ine","serie_ine","url_tabla","url_consulta","extraccion_utc","modo_consulta"];
  const lines = [headers, ...result.items.flatMap(v=>v.points.map(p => [p.period, p.value === null ? "" : String(p.value).replace(".", ","), p.status, p.status_code, v.unit, v.indicator, v.territory, v.category, v.frequency, v.table, v.series, v.table_url, v.api_url, v.extracted_at, v.source_mode]))];
  download("csv", "text/csv;charset=utf-8", "\uFEFF" + lines.map(line => line.map(x => '"' + String(x ?? "").replaceAll('"','""') + '"').join(";")).join("\r\n") + "\r\n");
});
$("copy-cite").addEventListener("click",async()=>{
  const b=$("copy-cite");
  try { await navigator.clipboard.writeText($("cite-text").textContent); b.textContent="Cita copiada ✓"; }
  catch { const r=document.createRange(); r.selectNodeContents($("cite-text")); getSelection().removeAllRanges(); getSelection().addRange(r); b.textContent="Selecciona y copia (Ctrl+C)"; }
  setTimeout(()=>{b.textContent="Copiar cita";},2500);
});
$("json").addEventListener("click", () => {
  if(!result) return;
  const data=result.items.length===1 ? {...result.items[0],representation:result.representation} :
    {series:result.items,representation:result.representation,source_mode:result.mode,periods:result.timeline.map(p=>p.period)};
  download("json", "application/json", JSON.stringify({...data,descriptive_analysis:result.analysis},null,2) + "\n");
});
$("svg-download").addEventListener("click",()=>{
  if (!result) return;
  const g=editorialChart.make(result.items,result.timeline,960,false,unitString);
  if(g) download("svg","image/svg+xml;charset=utf-8",new XMLSerializer().serializeToString(g));
});
request("./api/guided").then(data => {
  catalog = data.catalog;
  snapshots = data.snapshots;
  const byCode = new Map(catalog.flatMap(entry => entry.series.map(spec => [spec.code, {entry,spec}])));
  cards = data.presets.filter(x => byCode.has(x.code)).map(x => ({...x,...byCode.get(x.code)}));
  if (!cards.length) throw new Error("Catálogo sin tarjetas.");
  searchIndex=buildSearchIndex();
  $("available-count").textContent=searchIndex.length+" series";
  $("search").disabled=false;
  $("browse-catalog").disabled=false;
  showExamples();
  choose(cards[0]);
}).catch(() => status("No se pudo cargar el catálogo. Vuelve a abrir la página."));
