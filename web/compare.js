"use strict";
/* Comparación territorial descriptiva. Solo usa valores publicados del mismo periodo, categoría y tabla. */
const territorialComparison = (() => {
  const NATIONAL = "España";
  const regionsExpected = new Set(["Andalucía", "Aragón", "Asturias, Principado de", "Balears, Illes", "Canarias", "Cantabria", "Castilla y León", "Castilla - La Mancha", "Cataluña", "Comunitat Valenciana", "Extremadura", "Galicia", "Madrid, Comunidad de", "Murcia, Región de", "Navarra, Comunidad Foral de", "País Vasco", "Rioja, La", "Ceuta", "Melilla"]);
  const n = value => Number(value.toFixed(10));
  const usable = p => p && typeof p.value === "number" && Number.isFinite(p.value);
  // entries: [{territory, series, point, error?}] con una entrada por territorio, España incluida.
  function compute(kind, entries, selected) {
    if (!["paro","poblacion","paro-parados","paro-activos","composicion"].includes(kind)) return null;
    const rate = kind==="paro" || kind==="composicion";
    const nat = entries.find(e => e.territory === NATIONAL);
    const national = usable(nat?.point) ? {value:nat.point.value, status:nat.point.status, status_code:nat.point.status_code, series:nat.series} : null;
    const regions = entries.filter(e => e.territory !== NATIONAL);
    const present = regions.filter(e => usable(e.point));
    const missing = entries.filter(e => !usable(e.point)).map(e => ({
      territory:e.territory, series:e.series, reason:e.error || e.point?.status || "Sin observación"}));
    const universe_valid = regions.length===regionsExpected.size &&
      new Set(regions.map(e=>e.territory)).size===regionsExpected.size &&
      regions.every(e=>regionsExpected.has(e.territory));
    const complete = universe_valid && present.length === regions.length;
    const rows = regions.map(e => {
      const ok = usable(e.point), v = ok ? e.point.value : null;
      return {territory:e.territory, series:e.series, value:v, status:ok ? e.point.status : null,
        status_code:ok ? e.point.status_code : null,
        difference:rate && ok && national ? n(v - national.value) : null,
        share:!rate && ok && national && national.value > 0 ? n(100 * v / national.value) : null,
        rank:complete && ok ? 1 + present.filter(o => o.point.value > v).length : null};
    }).sort((a,b) => (a.value===null)-(b.value===null) || (b.value ?? 0) - (a.value ?? 0) || a.territory.localeCompare(b.territory,"es"));
    const observed = [national, ...rows.filter(r => r.value !== null)].filter(Boolean);
    return {version:2, universe_valid, kind, selected, national, rows, missing, complete, ranked:complete ? regions.length : 0,
      rank_direction:"1 = valor más alto", non_definitive:observed.some(p => p.status_code !== 1),
      inference:"descriptiva",
      method:kind === "composicion"
        ? "Valor = 100 × cifra de la categoría / total publicado por el INE para el mismo territorio y periodo. Diferencia = valor del territorio − valor de España, en puntos porcentuales. Posición = 1 + número de territorios con valor mayor; solo se calcula si están las 19 unidades."
        : kind === "paro"
        ? "Diferencia = tasa del territorio − tasa de España, en puntos porcentuales, para el mismo periodo. Posición = 1 + número de territorios con tasa mayor; solo se calcula si están las 19 unidades."
        : kind === "poblacion"
        ? "Peso = 100 × población del territorio / población de España, en el mismo periodo. Posición = 1 + número de territorios con más población; solo se calcula si están las 19 unidades."
        : "Peso = 100 × cifra del territorio / cifra de España, en el mismo periodo (medias anuales de una encuesta). Posición = 1 + número de territorios con cifra mayor; solo se calcula si están las 19 unidades."};
  }
  function reconcile(item, end, entries) {
    const entry=entries.find(e=>e.territory===item.territory);
    const original=item.points.find(p=>p.order===end.order);
    const fresh=entry?.point;
    const comparable=!!entry && !entry.error && entry.series===item.series &&
      fresh?.order===end.order && fresh.period===end.period && original?.period===end.period;
    const fields=comparable ? ["value","status_code","status"].filter(k=>original[k]!==fresh[k]) : [];
    return {period:end.period,category:item.category,table:item.table,source_mode:"directo",
      sources:entries.map(e=>({series:e.series,territory:e.territory,extracted_at:e.extracted_at??null,api_url:e.api_url??null})),
      reconciliation:{comparable,discrepancy:comparable ? fields.length>0 : null,fields,
        original:original??null,live:fresh??null,original_extracted_at:item.extracted_at,
        live_extracted_at:entry?.extracted_at??null}};
  }
  return {compute, reconcile, NATIONAL};
})();
if (typeof module !== "undefined") module.exports = territorialComparison;
