"use strict";
const $ = id => document.getElementById(id);
const fmt = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 3 });
const dateFmt = new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Madrid" });
const tableURL = id => "https://www.ine.es/jaxiT3/Tabla.htm?t=" + id;
const unitString = (value, unit) => fmt.format(value) + (unit === "%" ? " %" : unit === "miles de personas" ? " miles de personas" : " personas");
let catalog = [], cards = [], searchIndex = [], suggestions = [], suggestionIndex = -1;
let snapshots = {}, selected, active = null, result = null;
let lastComparison = null, territorialCtl = null, pending = null, clock = null, marked = new Set(), markedTerr = new Set(), view = "series", chartWidth = 0;
const maxMarked = 4;
const picks = [];
const allSexes = ["Hombres", "Mujeres"];
const isIpc = id => id==="ipc"||id==="ipc-mensual";
const isEpa = id => id==="paro"||id==="paro-parados"||id==="paro-activos";
const isStock = id => id==="poblacion"||id==="paro-parados"||id==="paro-activos";
const stockUnit = id => id==="poblacion" ? "personas" : "miles de personas";
const isGender = () => selected && (selected.id==="poblacion"||isEpa(selected.id));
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
  clearTerritorial();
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
  if (!isGender() || markedTerr.size !== 1 || marked.size !== 2 || !allSexes.every(x=>marked.has(x))) return null;
  const label = isEpa(selected.id) ? "Ambos sexos" : "Total";
  return categorySpecs().find(s => s.category === label) || null;
}
const totalLabel = () => isEpa(selected.id) ? "Ambos sexos" : "Total";
function canShare() {
  return !!selected && isGender() && selected.id!=="paro" && marked.size>0 && [...marked].every(c=>allSexes.includes(c));
}
const totalSpec = territory => selected.series.find(s => s.territory===territory && s.category===totalLabel()) || null;
const roundN = v => Number(v.toFixed(10));
// Cociente 100 × categoría / total del mismo territorio y periodo. Solo con ambos valores publicados y total > 0.
function ratioPoint(a, b) {
  if (!a) return null;
  const ok = a.value!=null && b && b.value!=null && b.value>0;
  if (!ok) return {order:a.order,period:a.period,value:null,status:a.value==null?a.status:"Sin dato del total",status_code:a.status_code};
  const code = a.status_code===1 && b.status_code===1 ? 1 : (a.status_code!==1 ? a.status_code : b.status_code);
  const text = code===1 ? "Definitivo" : (a.status_code!==1 ? a.status : b.status);
  return {order:a.order,period:a.period,value:roundN(100*a.value/b.value),status:text,status_code:code};
}
function shareDataset(num, den) {
  const byOrder = new Map(den.points.map(p=>[p.order,p]));
  return {...num,unit:"%",indicator:num.indicator+" · % sobre el total del territorio",
    points:num.points.map(p=>ratioPoint(p,byOrder.get(p.order))),
    derived:{kind:"composicion",numerator:num.series,denominator:den.series,numerator_category:num.category,denominator_category:den.category,
      denominator_name:den.official_series_name,denominator_url:den.series_url,denominator_api_url:den.api_url,denominator_extracted_at:den.extracted_at,
      formula:"100 × cifra de «"+num.category+"» / cifra de «"+den.category+"», mismo territorio y mismo periodo"}};
}
function specs() {
  const total = officialTotal();
  if (view === "total" && total) return [total];
  return [...markedTerr].flatMap(t => selected?.series.filter(s => s.territory === t && marked.has(s.category)) || []);
}
// Combinaciones: territorios marcados × opciones marcadas, hasta maxMarked series en el mismo gráfico.
const fits = (territories, categories) => territories * Math.max(1, categories) <= maxMarked;
const sameTerritory = items => new Set(items.map(v => v.territory)).size === 1;
function syncCards() {
  const picked = specs();
  const code = view === "series" && picked.length===1 ? picked[0].code : null;
  for (const button of $("choices").children) button.setAttribute("aria-pressed", String(button.dataset.code === code));
}
function syncSelection() {
  for (const control of $("category").querySelectorAll("input")) {
    control.checked = marked.has(control.value);
    control.disabled = !control.checked && !fits(markedTerr.size, marked.size + 1);
  }
  $("category-summary").textContent = marked.size < 2 ? [...marked][0] || "Elige al menos una opción" : marked.size + " opciones seleccionadas";
  const total = officialTotal(), share = canShare();
  if (view === "total" && !total) view = "series";
  if (view === "share" && !share) view = "series";
  $("view-mode").hidden = !total && !share;
  for (const option of $("display-mode").options) option.hidden = option.disabled = option.value==="total" ? !total : option.value==="share" ? !share : false;
  $("display-mode").value = view;
  refreshPicks();
  $("filter-note").textContent = isIpc(selected.id)
    ? "Compara hasta cuatro grupos. El índice general es una serie oficial, no la media de los grupos marcados."
    : view==="share" ? "Cada porcentaje es la cifra de la categoría dividida por el total publicado por el INE para el mismo territorio y periodo (consulta dos series por territorio)."
    : total ? "El total es la serie publicada para ambos sexos en este territorio. No combina las tasas por media simple."
    : "Marca las series que quieras comparar, también de varios territorios (hasta cuatro series en total: territorios × opciones). Para agrupar hombres y mujeres, marca solo esas dos opciones.";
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
function choose(card, fetchIfMissing=false, count="12") {
  selected = card.entry;
  view = "series";
  closeMenus();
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
  $("category-label").textContent = isIpc(selected.id) ? "Grupo del IPC" : "Sexo";
  const sibling = selected.sibling && catalog.find(e=>e.id===selected.sibling.id);
  const measures = selected.measures?.filter(m => catalog.some(e => e.id === m.id)) || [];
  $("measure-switch").hidden = !sibling && measures.length < 2;
  $("switch-measure").hidden = measures.length >= 2;
  $("measure-group").hidden = measures.length < 2;
  if (sibling) $("switch-measure").textContent = selected.sibling.label;
  $("measure-group").replaceChildren(...(measures.length < 2 ? [] : [el("span","Ver como"),
    ...measures.map(m => { const b = el("button", m.label); b.type = "button"; b.dataset.measure = m.id; b.setAttribute("aria-pressed", String(m.id === selected.id)); return b; })]));
  $("territory").value = card.spec.territory;
  markedTerr = new Set([card.spec.territory]);
  categories([card.spec.category]);
  $("count").value = count;
  for (const o of $("count").options) {
    const period = { mensual: "meses publicados", trimestral: "trimestres publicados", anual: "años publicados" };
    o.text = "Últimos " + o.value + " " + period[selected.frequency];
  }
  $("fields").disabled = false;
  $("submit").disabled = false;
  refreshPicks();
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
  ipc: "inflacion precios variacion interanual coste vida",
  "ipc-mensual": "inflacion precios variacion mensual mes anterior coste vida",
  "paro-parados": "desempleados desempleo personas paradas miles",
  "paro-activos": "poblacion activa laboral miles"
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
    const label=isIpc(entry.id)?"IPC: "+spec.category:entry.indicator;
    return {entry,spec,label,detail:[T(spec.territory),entry.id==="ipc"?"Mensual · variación interanual":entry.id==="ipc-mensual"?"Mensual · variación mensual":
      [spec.category,entry.frequency==="anual"?"Media anual":"Trimestral"].join(" · ")].join(" · "),
      tokens:[...new Set(words([entry.id.replace(/^paro-/,""),entry.theme,entry.indicator,entry.table,entry.frequency,periodic,
        spec.code,spec.territory,T(spec.territory),spec.category,national,gender,territoryAlias[spec.territory],searchAliases[entry.id]].join(" ")))]};
  }));
}
function matchingSeries(value) {
  const tokens=words(value);
  // «Precio de la vivienda» no es el grupo Vivienda del IPC.
  const realEstate=/(?:precio[s]? (?:de (?:la )?)?vivienda|precio[s]? (?:de )?(?:los )?pisos|hipoteca[s]?|alquiler(?:es)?)/.test(plain(value))
    && !tokens.includes("ipc") && !tokens.includes("inflacion");
  // La frecuencia de publicación no determina el periodo de referencia.
  const monthly=tokens.includes("mensual") && !tokens.includes("interanual");
  return searchIndex.filter(row=>!(realEstate&&isIpc(row.entry.id))
    && !(monthly && row.entry.id==="ipc")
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
  if (!n) {
    const query=words($("search").value);
    if (query.includes("paro") && query.includes("juvenil"))
      $("matches").textContent="La tasa de paro disponible abarca todas las edades. Consulta INEbase para buscar paro juvenil.";
    else if (query.includes("poblacion"))
      $("matches").textContent="Sin coincidencias. La población se ofrece para España, comunidades autónomas, Ceuta y Melilla. Para provincias o municipios, consulta INEbase.";
  }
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
      const title=row.entry.id==="ipc"?"IPC interanual · frente al mismo mes del año anterior":
        row.entry.id==="ipc-mensual"?"IPC mensual · frente al mes anterior":row.entry.group||row.entry.theme;
      group.setAttribute("aria-label",title);
      const label=el("div",title);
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
  const deltaUnit = isStock(kind)?" "+stockUnit(kind):" puntos porcentuales";
  const desc=row=>row.change===null?"sin comparación para esos periodos":
    row.change===0?"sin cambio en los valores publicados":
      (row.change>0?"sube ":"baja ")+changeFmt.format(Math.abs(row.change))+deltaUnit+
        (row.relative==null?"":" ("+signed(row.relative)+" %)");
  const sentences=[];
  if (kind==="composicion") {
    const have=rows.filter(r=>r.current);
    if (have.length) sentences.push("En "+PL(data.current_period,fq)+", "+have.map(r=>r.label+": "+changeFmt.format(r.current.value)+" % del total del territorio").join("; ")+".");
  }
  if (gap?.current) {
    const v=gap.current.value;
    sentences.push("En "+PL(gap.current.period,fq)+", la tasa de paro de las mujeres " +
      (v===0?"es igual a la de los hombres en los datos publicados.":
        "es "+changeFmt.format(Math.abs(v))+" puntos "+(v>0?"mayor":"menor")+" que la de los hombres."));
    if(gap.change!==null) sentences.push("La diferencia mujeres − hombres "+
      (gap.change===0?"no varía":"cambia "+signed(gap.change)+" puntos porcentuales")+" respecto a "+PL(data.reference_period,fq)+".");
  } else {
    sentences.push((kind==="ipc"?"Cambio de la tasa interanual: ":kind==="ipc-mensual"?"Cambio de la variación mensual: ":"")+rows.map(r=>r.label+": "+desc(r)).join("; ")+".");
  }
  if(kind==="ipc-mensual") {
    const g=rows.find(r=>r.label==="Índice general");
    if (g?.current) sentences.push("En "+PL(data.current_period,fq)+", el índice general "+(g.current.value===0?"no varía respecto al mes anterior.":g.current.value>0?"sube un "+changeFmt.format(g.current.value)+" % respecto al mes anterior.":"baja un "+changeFmt.format(Math.abs(g.current.value))+" % respecto al mes anterior."));
    if (rows.length>1 && rows.every(r=>r.current)) {
      const max=Math.max(...rows.map(r=>r.current.value)), top=rows.filter(r=>r.current.value===max);
      if (top.length<rows.length) sentences.push("Entre las series seleccionadas, "+top.map(r=>r.label).join(" y ")+" registra"+(top.length>1?"n":"")+" la mayor variación mensual: "+changeFmt.format(max)+" %.");
      else sentences.push("Las series seleccionadas tienen la misma variación mensual publicada.");
    }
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
  $("descriptive-caption").textContent=data.comparison+" · "+(data.territory?T(data.territory):"Varios territorios")+(kind==="ipc"?" · Tasas interanuales":kind==="ipc-mensual"?" · Variaciones mensuales":kind==="poblacion"?" · Personas":kind==="composicion"?" · % sobre el total del territorio":"");
  $("descriptive-prev").textContent=PL(data.reference_period,fq);
  $("descriptive-now").textContent=PL(data.current_period,fq);
  const shown=gap?[...rows,gap]:rows;
  $("descriptive-rows").replaceChildren(...shown.map(row=>{
    const tr=el("tr",""), title=el("th",row.label); title.scope="row"; tr.append(title);
    const level=isStock(kind)?"":row===gap?" pp":" %";
    const cells=[row.reference?fmt.format(row.reference.value)+level:"—",row.current?fmt.format(row.current.value)+level:"—"];
    for(const text of cells) { const td=el("td",text); td.className="num"; tr.append(td); }
    const rate=row.unit==="pp", amount=rate?row.change:row.relative;
    const td=el("td",amount==null?"—":(amount>0?"▲ ":amount<0?"▼ ":"● ")+signed(amount)+(rate?" pp":" %"));
    td.className="num change";
    if(amount!=null&&!rate) td.title="Cambio absoluto: "+signed(row.change)+" "+stockUnit(kind);
    tr.append(td);
    return tr;
  }));
  const notices=["Diferencias descriptivas, sin contraste de significación."];
  if(result.items[0].basis) notices.push("Base: "+result.items[0].basis);
  const lastOf=s=>s.points.filter(p=>p.value!==null).at(-1)?.period??null;
  if(new Set(result.items.map(lastOf)).size>1)
    notices.push("Las series no terminan en el mismo periodo (último dato: "+result.items.map(s=>s.label+" "+(lastOf(s)?PL(lastOf(s),fq):"sin dato")).join("; ")+
      "). La comparación usa "+PL(data.current_period,fq)+" y "+PL(data.reference_period,fq)+" para todas; la serie sin dato en alguno de ellos muestra un guion: no se rellena ni se alinea con otro periodo.");
  if(kind==="composicion") notices.push("Cada porcentaje es la cifra de la categoría dividida por el total publicado por el INE para el mismo territorio y periodo: describe la composición del total, no una tasa ni un riesgo"+
    (isEpa(selected.id)?" (el porcentaje de mujeres entre las personas "+(selected.id==="paro-parados"?"paradas":"activas")+" no es la tasa de paro o de actividad de las mujeres)":"")+". Los porcentajes de varios territorios son comparables porque comparten denominador definido; la diferencia se expresa en puntos porcentuales.");
  if(isEpa(kind)||(kind==="composicion"&&isEpa(selected.id))) notices.push("La EPA es una encuesta: sus cifras tienen error de muestreo, que el INE publica aparte y esta aplicación no incorpora. Una variación pequeña puede no reflejar un cambio real.");
  const absent=rows.filter(r=>!r.current);
  if(isIpc(kind)&&absent.length) {
    for (const row of absent) {
      const p=result.items.find(s=>s.series===row.id).points.find(p=>p.period===data.current_period);
      notices.push(row.label+" · "+PL(data.current_period,fq)+". "+(p?.status || "Sin observación disponible")+".");
    }
    const advances=rows.filter(r=>r.current?.status_code===3);
    if (advances.length) notices.push("Avance del INE para "+advances.map(r=>r.label).join(", ")+".");
  }
  else if(shown.some(r=>r.change===null)) notices.push(kind==="poblacion"&&result.items[0].requested_periods===4?
    "Para comparar con el mismo trimestre de hace un año, selecciona al menos 8 trimestres.":
    "Falta al menos una observación para los periodos comparados.");
  if(data.comparison_non_definitive) notices.push("Hay datos no definitivos o de estado desconocido en los periodos de referencia o actual.");
  for (const row of rows) {
    if (row.window?.non_definitive) notices.push(row.label+" · La posición y los extremos del intervalo incluyen datos que no constan como definitivos.");
    if (row.growth?.non_definitive) notices.push(row.label+" · El crecimiento anual equivalente usa al menos un extremo que no consta como definitivo.");
  }
  if(isStock(kind)&&rows.some(r=>r.change!==null&&r.relative===null)) notices.push("No se calcula un porcentaje sobre una cifra inicial igual a cero.");
  $("descriptive-warning").textContent=notices.join(" ");
  $("descriptive-warning").hidden=!notices.length;
  $("descriptive-formula").textContent=data.method;
  $("descriptive-source").href=tableURL(data.table);
  windowNotes(data,fq);
}
const pct = v => fmt.format(v)+" %";
function windowSentence(row, fq, many, kind) {
  const w=row.window, who=many?row.label+": ":"", pct=isStock(kind)?v=>fmt.format(v)+" miles de personas":v=>fmt.format(v)+" %";
  const span="entre "+PL(w.first_period,fq)+" y "+PL(w.last_period,fq)+" ("+w.n+" observaciones publicadas)";
  const last=(many?"e":"E")+"l último dato ("+pct(row.current.value)+", "+PL(w.last_period,fq)+")";
  switch (w.position) {
    case "maximo": return who+last+" es el más alto "+span+".";
    case "maximo_empatado": return who+last+" iguala el más alto "+span+".";
    case "minimo": return who+last+" es el más bajo "+span+".";
    case "minimo_empatado": return who+last+" iguala el más bajo "+span+".";
    case "constante": return who+"todos los valores publicados "+span+" son iguales.";
    default: return who+last+" ocupa la posición "+w.rank_desc+" de "+w.n+", de mayor a menor, "+span+". Máximo: "+
      pct(w.max.value)+" ("+PL(w.max.period,fq)+"). Mínimo: "+pct(w.min.value)+" ("+PL(w.min.period,fq)+").";
  }
}
function windowNotes(data, fq) {
  const box=$("window-notes"), lines=[];
  const many=data.rows.length>1;
  if (data.kind==="poblacion") {
    for (const row of data.rows) {
      const g=row.growth;
      if (g) lines.push((many?row.label+": ":"")+"crecimiento medio anual equivalente de "+signed(g.annualized_percent)+" % entre "+
        PL(g.from_period,fq)+" y "+PL(g.to_period,fq)+" ("+g.quarters+" trimestres).");
      else lines.push((many?row.label+": ":"")+"no se calcula el crecimiento medio anual con menos de cuatro trimestres de intervalo o sin datos en los extremos.");
    }
  } else {
    for (const row of data.rows) if (row.window) lines.push(windowSentence(row,fq,many,data.kind));
    if (lines.length) lines.push("Solo se compara con el intervalo mostrado; no implica un máximo o mínimo histórico. Para ampliarlo, elige más periodos.");
  }
  box.replaceChildren(...lines.map(t=>el("p",t)));
  box.hidden=!lines.length;
}
const territorialConfig = {
  paro: {value:"Tasa (%)", extra:"Dif. con España (pp)", rank:"1 = tasa más alta"},
  poblacion: {value:"Personas", extra:"Peso (%)", rank:"1 = más población"},
  "paro-parados": {value:"Miles de personas", extra:"Peso (%)", rank:"1 = más parados"},
  "paro-activos": {value:"Miles de personas", extra:"Peso (%)", rank:"1 = más activos"},
  composicion: {value:"% del total", extra:"Dif. con España (pp)", rank:"1 = porcentaje más alto"}
};
const isRate = kind => kind==="paro"||kind==="composicion";
const territorialKey = () => result?.derived ? "composicion" : selected.id;
function clearTerritorial() {
  if (territorialCtl) territorialCtl.abort();
  territorialCtl = null;
  lastComparison = null;
  $("cancel-territory").hidden=true;
  $("revision").hidden=true;
  $("territorial").hidden = true;
  for (const id of ["territorial-plain","territorial-table","territorial-notes","territorial-method"]) $(id).hidden = true;
  $("territorial-status").textContent = "";
  $("territorial-rows").replaceChildren();
  $("compare-territory").disabled = false;
}
function setupTerritorial() {
  clearTerritorial();
  const config = territorialConfig[territorialKey()];
  if (!config || result.items.length !== 1 || !result.timeline.length) return;
  const item = result.items[0];
  $("territorial").hidden = false;
  $("territorial-intro").textContent = "Compara «"+item.category+"» en "+PL(result.timeline.at(-1).period,item.frequency)+
    " para los 19 territorios (17 comunidades autónomas, Ceuta y Melilla) y España. Consulta "+(result.derived?"40 series (categoría y total de cada territorio)":"20 series")+" al INE en directo.";
  $("compare-territory").textContent = "Comparar con las demás comunidades";
}
async function compareTerritories() {
  if (!result || result.items.length !== 1 || !territorialConfig[territorialKey()]) return;
  const kind = territorialKey(), item = result.items[0], count = +$("count").value, end = result.timeline.at(-1);
  const list = selected.series.filter(s => s.category === item.category);
  const ctl = new AbortController();
  if (territorialCtl) territorialCtl.abort();
  territorialCtl = ctl;
  lastComparison=null;
  citation(result.items,result.mode);
  $("revision").hidden=true;
  $("cancel-territory").hidden=false;
  $("compare-territory").disabled = true;
  for (const id of ["territorial-plain","territorial-table","territorial-notes","territorial-method"]) $(id).hidden = true;
  const entries = [];
  for (let i = 0; i < list.length; i += 5) {
    $("territorial-status").textContent = "Consultando "+Math.min(i+1,list.length)+"–"+Math.min(i+5,list.length)+" de "+list.length+" territorios…";
    const fetchOne = async spec => validSeries(await request("./api/series?"+new URLSearchParams({code:spec.code,n:count}),ctl.signal),spec,count);
    const batch = await Promise.allSettled(list.slice(i,i+5).map(async spec => {
      if (kind!=="composicion") return fetchOne(spec);
      const den = totalSpec(spec.territory);
      if (!den) throw new Error("No existe la serie del total");
      const [num, tot] = await Promise.all([fetchOne(spec), fetchOne(den)]);
      return shareDataset(num, tot);
    }));
    if (territorialCtl !== ctl) return;
    batch.forEach((outcome, j) => {
      const spec = list[i+j];
      if (outcome.status === "fulfilled") {
        const point = outcome.value.points.find(p => p.order === end.order) || null;
        entries.push({territory:spec.territory,series:spec.code,point,extracted_at:outcome.value.extracted_at,api_url:outcome.value.api_url,
          error:point ? undefined : "Sin observación en "+PL(end.period,item.frequency)});
      } else entries.push({territory:spec.territory,series:spec.code,point:null,error:outcome.reason?.message||"No se pudo consultar"});
    });
  }
  territorialCtl = null;
  $("compare-territory").disabled = false;
  $("cancel-territory").hidden=true;
  $("compare-territory").textContent = "Actualizar comparación";
  const data = territorialComparison.compute(kind, entries, item.territory);
  if (!data.rows.some(r => r.value !== null)) {
    $("territorial-status").textContent = "No se pudo obtener la comparación. Reinténtalo más tarde.";
    return;
  }
  Object.assign(data,territorialComparison.reconcile(item,end,entries));
  renderTerritorial(data, item, end, entries);
}
function renderTerritorial(data, item, end, entries) {
  const config = territorialConfig[data.kind], fq = item.frequency, T2 = labels.territory;
  const period = PL(end.period, fq);
  const f2 = new Intl.NumberFormat("es-ES",{minimumFractionDigits:2,maximumFractionDigits:2});
  const p2 = v => f2.format(v)+" %", sg2 = v => (v>0?"+":"")+f2.format(v);
  const level = isRate(data.kind) ? p2 : v => fmt.format(v);
  const days = [...new Set(entries.map(e => e.extracted_at).filter(Boolean).map(d => d.slice(0,10)))].sort();
  $("territorial-status").textContent = "Comparación calculada con consulta en directo"+(days.length ? " · "+days.join(" / ")+" (UTC)" : "")+".";
  const reconciliation=data.reconciliation;
  const describe=p=> (p.value==null?"Sin valor":level(p.value))+" ("+p.status+")";
  const changed=reconciliation.discrepancy;
  $("revision").hidden=reconciliation.comparable && !changed;
  $("revision-text").textContent=changed ?
    T2(item.territory)+" · "+period+". La ficha muestra "+describe(reconciliation.original)+
      " y la consulta en directo muestra "+describe(reconciliation.live)+". La comparación usa el dato en directo." :
    "No se ha podido cotejar la cifra seleccionada con la ficha para "+period+".";
  $("cite-text").textContent+=" Comparación territorial de "+item.category+" en "+period+
    ", consulta en directo del "+days.join(" / ")+" (UTC)."+
    (changed?" Las cifras o estados difieren entre la ficha y la comparación.":!reconciliation.comparable?" Dato seleccionado sin cotejar.":"");
  $("territorial-value-head").textContent = config.value;
  $("territorial-extra-head").textContent = config.extra;
  $("territorial-caption").textContent = item.indicator+" · "+item.category+" · "+period+" · Posición: "+config.rank;
  const rows = [];
  const mine = data.rows.find(r => r.territory === item.territory);
  const make = (pos, name, value, extra, status, cls) => {
    const tr = document.createElement("tr");
    if (cls) tr.className = cls;
    const th = el("th", name); th.scope = "row";
    const cells = [el("td", pos), th, el("td", value), el("td", extra), el("td", status || "—")];
    cells[0].className = "num"; cells[2].className = "num"; cells[3].className = "num";
    if(status!==""){
      const mobileStatus=el("span",status || "—");
      mobileStatus.className="regional-status";
      cells[2].append(mobileStatus);
    }
    tr.append(cells[0], cells[1], cells[2], cells[3], cells[4]);
    return tr;
  };
  const stat = r => r.status_code === 1 ? r.status : r.status ? "○ "+r.status : "—";
  const extra = r => isRate(data.kind) ? (r.difference === null ? "—" : sg2(r.difference)+" pp") : (r.share === null ? "—" : p2(r.share));
  const withValue=[...(data.national?[data.national]:[]),...data.rows.filter(r=>r.value!==null)];
  const statuses=new Set(withValue.map(stat));
  const uniform=statuses.size===1, shared=uniform?[...statuses][0]:null;
  $("territorial-table").classList.toggle("uniform-status",uniform);
  if (uniform) $("territorial-caption").textContent+=" · Estado de todos los datos: "+shared.replace(/^○ /,"").toLowerCase();
  const st=r=>uniform?"":stat(r);
  if (data.national) rows.push(make("—", "España", level(data.national.value), isRate(data.kind) ? "—" : "100 %", st(data.national), "national-row"));
  for (const r of data.rows) rows.push(make(r.rank === null ? "—" : String(r.rank), T2(r.territory),
    r.value === null ? "—" : level(r.value), extra(r), r.value === null ? "Sin dato" : st(r), r.territory === item.territory ? "is-selected" : ""));
  $("territorial-rows").replaceChildren(...rows);
  $("territorial-table").hidden = false;
  // Frase
  const sentences = [];
  if (mine && mine.value !== null && item.territory !== "España") {
    if (isRate(data.kind) && mine.difference !== null) {
      const d = mine.difference, what = data.kind==="composicion" ? "el mismo porcentaje" : "la misma tasa";
      sentences.push(T2(item.territory)+" ("+p2(mine.value)+") "+(d === 0 ? "tiene "+what+" que España" :
        "está "+f2.format(Math.abs(d))+" puntos porcentuales "+(d > 0 ? "por encima" : "por debajo")+" de España")+" ("+p2(data.national.value)+") en "+period+".");
    }
    if (!isRate(data.kind) && mine.share !== null)
      sentences.push(T2(item.territory)+" reúne el "+p2(mine.share)+" de "+(data.kind==="poblacion"?"la población":data.kind==="paro-parados"?"las personas paradas":"la población activa")+" de España en "+period+".");
    if (mine.rank !== null) sentences.push("Ocupa la posición "+mine.rank+" de "+data.ranked+" ("+config.rank+").");
  } else if (item.territory === "España") sentences.push("Territorio seleccionado: España. La tabla muestra los territorios en "+period+" ("+config.rank+").");
  if (!data.universe_valid) sentences.push("Sin posiciones. Se requieren las 19 unidades territoriales sin duplicados.");
  else if (!data.complete) sentences.push("No se calcula la posición porque falta algún territorio.");
  $("territorial-summary").textContent = sentences.join(" ");
  $("territorial-plain").hidden = !sentences.length;
  const notes = [];
  if (data.missing.length) notes.push("Sin dato o con error: "+data.missing.map(m => T2(m.territory)+" ("+m.reason+")").join("; ")+".");
  if (data.non_definitive) notes.push("Incluye datos que no constan como definitivos en el INE (marcados con ○).");
  if (data.kind === "composicion") notes.push("Cada valor es un cociente entre dos series del INE del mismo territorio y periodo; describe la composición del total del territorio, no una tasa."+(isEpa(selected.id)?" Procede de estimaciones de una encuesta: el error de muestreo no está incorporado.":""));
  else if (data.kind !== "poblacion") notes.push("La EPA es una encuesta: las diferencias pequeñas entre territorios pueden estar dentro del error de muestreo, que esta aplicación no incorpora.");
  notes.push("Diferencias descriptivas, sin contraste de significación.");
  if (item.basis) notes.push("Base: "+item.basis);
  notes.push("Todos los territorios se comparan en el mismo periodo ("+period+"); si falta, se indica y no se sustituye por otro.");
  $("territorial-notes").textContent = notes.join(" ");
  $("territorial-notes").hidden = false;
  $("territorial-formula").textContent = data.method;
  $("territorial-method").hidden = false;
  lastComparison = data;
}
function headlineDelta(items) {
  const node=$("delta"), data=result.analysis, row=data?.rows[0];
  const ok=items.length===1 && row && row.change!==null && !isIpc(data.kind);
  node.hidden=!ok;
  if (!ok) return;
  const rel=row.relative==null?"":" ("+signed(row.relative)+" %)";
  node.textContent=(isStock(data.kind)?signed(row.change)+" "+stockUnit(data.kind):signed(row.change)+" pp")+rel+" respecto a "+PL(data.reference_period,result.items[0].frequency);
}
function citation(items,mode) {
  const first=items[0], days=[...new Set(items.flatMap(v=>[v.extracted_at,v.derived?.denominator_extracted_at]).filter(Boolean).map(d=>d.slice(0,10)))].sort();
  const manyT=!sameTerritory(items);
  const names=items.length>1?[...new Set(items.map(v=>v.category))].join(", ")+" · ":first.category+" · ";
  const where=manyT?[...new Set(items.map(v=>T(v.territory)))].join(", "):T(first.territory);
  $("cite-text").textContent="Instituto Nacional de Estadística (INE), «"+first.indicator+"», "+names+where+
    ", tabla "+first.table+" ("+first.table_url+"). "+(mode==="directo"?"Consultado":"Copia extraída")+" el "+days.join(" / ")+
    " (UTC). Elaboración: mediaINE"+(first.derived?" (porcentaje sobre el total del territorio, calculado a partir de dos series del INE).":".");
}
function render(datasets, mode, count, message="") {
  const timeline=timelineFor(datasets,count);
  const orders = new Set(timeline.map(p=>p.order));
  const territories=new Set(datasets.map(v=>v.territory)), categoriesSet=new Set(datasets.map(v=>v.category)), manyT=territories.size>1;
  const items = datasets.map((v,i)=>({...v,source_mode:mode,points:v.points.filter(p=>orders.has(p.order)),
    basis:selected.basis,
    label:manyT?(categoriesSet.size>1?T(v.territory)+" · "+v.category:T(v.territory)):v.category,
    ...(manyT?{styleIndex:i}:{})}));
  const multi=items.length>1;
  result = {items,timeline,mode,representation:view,derived:items.some(v=>v.derived),
    analysis:descriptiveAnalysis.compute(items.some(v=>v.derived)?"composicion":selected.id,items,timeline)};
  $("mode").textContent = mode === "directo" ? "INE · Consulta en directo" : "INE · Copia local";
  $("mode").dataset.mode = mode;
  $("scope").textContent = multi ?
    [items[0].indicator,manyT?[...territories].map(T).join(", "):T(items[0].territory),items.length+" series",items[0].frequency,items[0].unit].join(" · ") :
    scope(items[0]);
  const last = timeline.at(-1), lastPoint = items[0].points.at(-1);
  $("latest").textContent = !last ? "El INE no devolvió periodos." : multi ? items.length + " series en el mismo gráfico" :
    PL(last.period,items[0].frequency) + ": " + (lastPoint.value === null ? lastPoint.status : unitString(lastPoint.value, items[0].unit) + " · " + lastPoint.status.toLowerCase());
  $("rows-caption").textContent="Valores publicados por el INE"+(selected.basis?". "+selected.basis:"");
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
    tr.append(th,...(multi?[el("td",v.label)]:[]),val,st);
    return tr;
  })));
  $("csv").disabled = !timeline.length;
  const title = el("p", "Fuente: INE · ");
  title.append(link("Tabla " + items[0].table + " · " + items[0].table_title, items[0].table_url));
  const span=v=>{
    const seen=v.points.filter(p=>p.value!==null);
    return seen.length ? PL(seen[0].period,v.frequency)+" – "+PL(seen.at(-1).period,v.frequency)+" ("+seen.length+" de "+timeline.length+" periodos con dato)" : "sin datos en el intervalo";
  };
  $("source").replaceChildren(title,...(selected.basis?[el("p","Definición y base: "+selected.basis)]:[]),...items.flatMap(data=>{
    const row=el("p",(manyT?T(data.territory)+" · ":"")+data.category + " · ");
    row.append(link("Serie " + data.series,data.series_url),document.createTextNode(" · "),link("Consulta JSON",data.api_url));
    const denom=data.derived ? [el("p","Cociente derivado por mediaINE: "+data.derived.formula+". Total: "+data.derived.denominator_category+" · "+data.derived.denominator_name+" · "),
      ] : [];
    if (data.derived) { const q=denom[0]; q.append(link("Serie "+data.derived.denominator,data.derived.denominator_url),document.createTextNode(" · "),link("Consulta JSON",data.derived.denominator_api_url)); }
    return [row,...denom,el("p","Periodos: "+span(data)+"."),el("p",data.official_series_name + " · Extracción: " + dateFmt.format(new Date(data.extracted_at)) + " (hora peninsular).")];
  }),el("p",mode==="directo"?"Datos recibidos en esta consulta.":"Copia fechada. No se ha consultado al INE en este momento."));
  if (view === "total") $("source").append(el("p",selected.id==="paro"?
    "Total oficial de la EPA: población parada de ambos sexos dividida por su población activa. No se promedian las dos tasas.":isEpa(selected.id)?"Total publicado por el INE para ambos sexos; la aplicación no suma hombres y mujeres.":
    "Total publicado por el INE para ambos sexos; la aplicación no calcula un agregado."));
  $("report").hidden = false;
  chart();
  describeChanges(result.analysis);
  headlineDelta(items);
  setupTerritorial();
  citation(items,mode);
  const coverage=result.coverage=descriptiveAnalysis.coverage(items,timeline,count);
  const common=coverage.last_common_period;
  const partial=multi && coverage.common_periods<timeline.length;
  $("common").hidden=!partial || !common;
  $("common").open=false;
  if (partial && common) {
    $("common-label").textContent="Comparar en "+PL(common,items[0].frequency)+" · último periodo común";
    $("common-values").replaceChildren(...items.map(s=>{
      const p=s.points.find(p=>p.period===common);
      return el("li",s.label+" · "+unitString(p.value,s.unit)+" · "+p.status);
    }));
  }
  const summary=partial ? timeline.length+" periodos visibles de "+count+" solicitados. "+
    coverage.common_periods+" con datos de todas las series. "+
    coverage.series.map(s=>s.label+" ("+s.valid+"/"+timeline.length+")").join(" · ")+"."
    : timeline.length?timeline.length+" de "+count+" periodos · "+items.length+(multi?" series.":" serie."):"No hay observaciones en la respuesta.";
  status(message ? message+" "+summary : summary);
}
function showSnapshots(picked,count,message) {
  const copy = spec => {
    const cached=snapshots[spec.code];
    return cached?.series===spec.code && Array.isArray(cached.points) ?
      {...cached,requested_periods:count,points:cached.points.slice(-count)} : null;
  };
  const copies = picked.map(copy);
  if (!copies.length || copies.some(c=>!c)) return false;
  if (view==="share") {
    const dens=new Map([...new Set(picked.map(p=>p.territory))].map(t=>{const d=totalSpec(t); return [t,d?copy(d):null];}));
    if ([...dens.values()].some(d=>!d)) return false;
    render(copies.map(c=>shareDataset(c,dens.get(c.territory))),"copia_local",count,message);
    return true;
  }
  render(copies,"copia_local",count,message);
  return true;
}
async function request(path, signal) {
  const r = await fetch(path, {signal});
  const body = await r.json();
  if (!r.ok) throw new Error(body.error || "No se pudo completar la consulta.");
  return body;
}
function validSeries(data, spec, count) {
  if (data.series!==spec.code || data.requested_periods!==count || !Array.isArray(data.points) ||
      data.territory!==spec.territory || data.category!==spec.category || data.table!==selected.table ||
      data.unit!==selected.unit || data.frequency!==selected.frequency) {
    throw new Error("La respuesta no corresponde a la serie solicitada.");
  }
  return data;
}
async function loadSeries() {
  const picked = specs();
  if (!picked.length) return;
  const count = +$("count").value;
  resetResult("");
  const ctl = new AbortController();
  active = ctl;
  progress(true);
  $("phase").textContent = "Consultando " + (view==="share" ? "series y totales del territorio" : picked.length>1 ? picked.length+" series" : selected.indicator) + " · " + (sameTerritory(picked) ? T(picked[0].territory) : new Set(picked.map(p=>p.territory)).size + " territorios") + "…";
  try {
    const denominators = view==="share" ? [...new Set(picked.map(p=>p.territory))].map(totalSpec) : [];
    if (denominators.some(d=>!d)) throw new Error("No existe la serie del total para algún territorio.");
    const fetched = await Promise.all([...picked,...denominators].map(async spec=>{
      return validSeries(await request("./api/series?"+new URLSearchParams({code:spec.code,n:count}),ctl.signal),spec,count);
    }));
    if (active !== ctl) return;
    $("phase").textContent = "Preparando el gráfico y la tabla…";
    const items = view==="share" ? fetched.slice(0,picked.length).map(num=>
      shareDataset(num,fetched.slice(picked.length).find(d=>d.territory===num.territory))) : fetched;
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
$("category").addEventListener("change", e=>{
  if (!selected || e.target.type!=="checkbox") return;
  if (e.target.checked && marked.size<maxMarked) marked.add(e.target.value);
  else marked.delete(e.target.value);
  changed();
});
document.addEventListener("keydown", e=>{
  const open=e.key==="Escape" && document.querySelector(".filter-menu[open]");
  if(open) { e.preventDefault(); open.open=false; open.querySelector("summary").focus(); }
});
document.addEventListener("click", e=>{
  for (const menu of document.querySelectorAll(".filter-menu[open]")) if (!menu.contains(e.target)) menu.open=false;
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
// Desplegables propios con el diseño del de Sexo (casillas cuadradas). El <select> nativo queda
// oculto como fuente de verdad (valor, opciones y estado) y recibe el evento "change".
function closeMenus() { for (const menu of document.querySelectorAll(".filter-menu[open]")) menu.open = false; }
function refreshPicks() { for (const refresh of picks) refresh(); }
function enhanceSelect(select) {
  const label = document.querySelector('label[for="' + select.id + '"]');
  const menu = document.createElement("details"), summary = document.createElement("summary"), list = document.createElement("div");
  menu.className = "filter-menu pick"; menu.id = select.id + "-menu";
  summary.id = select.id + "-summary";
  list.className = "pick-list"; list.id = select.id + "-list"; list.setAttribute("role", "radiogroup");
  if (label) {
    label.id ||= select.id + "-label"; label.removeAttribute("for");
    list.setAttribute("aria-labelledby", label.id);
    summary.setAttribute("aria-labelledby", label.id + " " + summary.id);
  }
  menu.append(summary, list);
  select.hidden = true;
  select.after(menu);
  const refresh = () => {
    const key = [...select.options].map(o => o.value + "\u0001" + o.text).join("\u0002");
    if (list.dataset.key !== key) {
      list.dataset.key = key;
      list.replaceChildren(...[...select.options].map(o => {
        const row = document.createElement("label"), input = document.createElement("input");
        input.type = "radio"; input.name = select.id; input.value = o.value;
        row.append(input, el("span", o.text));
        return row;
      }));
    }
    for (const input of list.querySelectorAll("input")) input.checked = input.value === select.value;
    summary.textContent = select.selectedOptions[0]?.text || "";
    const off = select.disabled || !!select.closest("fieldset")?.disabled;
    menu.toggleAttribute("data-disabled", off);
    summary.setAttribute("aria-disabled", String(off));
    if (off) menu.open = false;
  };
  summary.addEventListener("click", e => { if (menu.hasAttribute("data-disabled")) e.preventDefault(); });
  menu.addEventListener("toggle", () => {
    const row = menu.open && list.querySelector("input:checked")?.closest("label");
    if (row) list.scrollTop = Math.max(0, row.offsetTop - (list.clientHeight - row.offsetHeight) / 2);
  });
  list.addEventListener("change", e => {
    if (e.target.type !== "radio") return;
    select.value = e.target.value;
    menu.open = false;
    summary.focus({ preventScroll: true });
    refresh();
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  new MutationObserver(refresh).observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
  picks.push(refresh);
  refresh();
}
// Territorios: desplegable con casillas (varios a la vez). El <select> oculto conserva el territorio
// principal (el primero marcado) y es la fuente de las opciones; las combinaciones se limitan a maxMarked.
function enhanceTerritories() {
  const select = $("territory"), label = document.querySelector('label[for="territory"]');
  const menu = document.createElement("details"), summary = document.createElement("summary"), list = document.createElement("div");
  menu.className = "filter-menu pick"; menu.id = "territory-menu";
  summary.id = "territory-summary";
  list.className = "pick-list"; list.id = "territory-list"; list.setAttribute("role", "group");
  if (label) {
    label.id ||= "territory-label"; label.removeAttribute("for");
    list.setAttribute("aria-labelledby", label.id);
    summary.setAttribute("aria-labelledby", label.id + " " + summary.id);
  }
  menu.append(summary, list);
  select.hidden = true;
  select.after(menu);
  const refresh = () => {
    const key = [...select.options].map(o => o.value + "\u0001" + o.text).join("\u0002");
    if (list.dataset.key !== key) {
      list.dataset.key = key;
      list.replaceChildren(...[...select.options].map(o => {
        const row = document.createElement("label"), input = document.createElement("input");
        input.type = "checkbox"; input.value = o.value;
        row.append(input, el("span", o.text));
        return row;
      }));
    }
    for (const input of list.querySelectorAll("input")) {
      input.checked = markedTerr.has(input.value);
      input.disabled = !input.checked && !fits(markedTerr.size + 1, marked.size);
    }
    const names = [...markedTerr].map(T);
    summary.textContent = names.length < 3 ? names.join(", ") : names.length + " territorios seleccionados";
    const off = select.disabled || !!select.closest("fieldset")?.disabled;
    menu.toggleAttribute("data-disabled", off);
    summary.setAttribute("aria-disabled", String(off));
    if (off) menu.open = false;
  };
  summary.addEventListener("click", e => { if (menu.hasAttribute("data-disabled")) e.preventDefault(); });
  list.addEventListener("change", e => {
    const input = e.target;
    if (!selected || input.type !== "checkbox") return;
    if (input.checked && fits(markedTerr.size + 1, marked.size)) markedTerr.add(input.value);
    else if (!input.checked && markedTerr.size > 1) markedTerr.delete(input.value);
    select.value = [...markedTerr][0];
    categories([...marked]);
    select.dispatchEvent(new Event("change"));  // el puente de webR marca las opciones sin copia
    changed();
  });
  new MutationObserver(refresh).observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
  picks.push(refresh);
  refresh();
}
enhanceTerritories();
["display-mode", "count"].forEach(id => enhanceSelect($(id)));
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
  const headers = ["periodo","valor","estado","codigo_estado_ine","unidad","indicador","territorio","categoria","definicion_base","periodicidad","tabla_ine","serie_ine","url_tabla","url_consulta","extraccion_utc","modo_consulta"];
  const lines = [headers, ...result.items.flatMap(v=>v.points.map(p => [p.period, p.value === null ? "" : String(p.value).replace(".", ","), p.status, p.status_code, v.unit, v.indicator, v.territory, v.category, v.basis, v.frequency, v.table, v.series, v.table_url, v.api_url, v.extracted_at, v.source_mode]))];
  download("csv", "text/csv;charset=utf-8", "\uFEFF" + lines.map(line => line.map(x => '"' + String(x ?? "").replaceAll('"','""') + '"').join(";")).join("\r\n") + "\r\n");
});
$("measure-group").addEventListener("click",e=>{
  const button=e.target.closest("button[data-measure]"), target=button && catalog.find(x=>x.id===button.dataset.measure);
  if (!target || target.id===selected?.id) return;
  const keep=[...marked], keepTerr=[...markedTerr];
  const first=target.series.find(s=>s.territory===keepTerr[0]&&s.category===keep[0]) || target.series.find(s=>s.territory===keepTerr[0]) || target.series[0];
  choose({entry:target,spec:first},false,$("count").value);
  markedTerr=new Set(keepTerr.filter(t=>target.series.some(s=>s.territory===t)));
  if (!markedTerr.size) markedTerr=new Set([first.territory]);
  $("territory").value=[...markedTerr][0];
  categories(keep);
  changed();
  $("measure-group").querySelector('button[aria-pressed="true"]')?.focus({preventScroll:true});
});
$("switch-measure").addEventListener("click",()=>{
  const sibling=selected?.sibling && catalog.find(e=>e.id===selected.sibling.id);
  if (!sibling) return;
  const keep=[...marked], first=sibling.series.find(s=>s.category===keep[0]) || sibling.series[0];
  choose({entry:sibling,spec:first},false,$("count").value);
  categories(keep);
  changed();
  $("switch-measure").focus({preventScroll:true});
});
$("cancel-territory").addEventListener("click",()=>{
  if (!territorialCtl) return;
  territorialCtl.abort();
  territorialCtl=null;
  $("cancel-territory").hidden=true;
  $("territorial-status").textContent="Comparación cancelada. Se mantiene la ficha.";
  $("compare-territory").disabled=false;
  $("compare-territory").focus();
});
$("refresh-file").addEventListener("click",()=>{
  $("results").focus();
  void loadSeries();
});
$("compare-territory").addEventListener("click",()=>{ void compareTerritories(); });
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
  download("json", "application/json", JSON.stringify({...data,coverage:result.coverage,descriptive_analysis:result.analysis,...(lastComparison&&!$("territorial-table").hidden?{territorial_comparison:lastComparison}:{})},null,2) + "\n");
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
