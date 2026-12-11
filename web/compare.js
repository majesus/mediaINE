"use strict";
/* Comparación territorial descriptiva. Solo usa valores publicados del mismo periodo, categoría y tabla. */
const territorialComparison = (() => {
  const NATIONAL = "España";
  const n = value => Number(value.toFixed(10));
  const usable = p => p && typeof p.value === "number" && Number.isFinite(p.value);
  // entries: [{territory, series, point, error?}] con una entrada por territorio, España incluida.
  function compute(kind, entries, selected) {
    if (!["paro","poblacion"].includes(kind)) return null;
    const nat = entries.find(e => e.territory === NATIONAL);
    const national = usable(nat?.point) ? {value:nat.point.value, status:nat.point.status, status_code:nat.point.status_code, series:nat.series} : null;
    const regions = entries.filter(e => e.territory !== NATIONAL);
    const present = regions.filter(e => usable(e.point));
    const missing = entries.filter(e => !usable(e.point)).map(e => ({
      territory:e.territory, series:e.series, reason:e.error || e.point?.status || "Sin observación"}));
    const complete = regions.length > 0 && present.length === regions.length;
    const rows = regions.map(e => {
      const ok = usable(e.point), v = ok ? e.point.value : null;
      return {territory:e.territory, series:e.series, value:v, status:ok ? e.point.status : null,
        status_code:ok ? e.point.status_code : null,
        difference:kind==="paro" && ok && national ? n(v - national.value) : null,
        share:kind==="poblacion" && ok && national && national.value > 0 ? n(100 * v / national.value) : null,
        rank:complete && ok ? 1 + present.filter(o => o.point.value > v).length : null};
    }).sort((a,b) => (a.value===null)-(b.value===null) || (b.value ?? 0) - (a.value ?? 0) || a.territory.localeCompare(b.territory,"es"));
    const observed = [national, ...rows.filter(r => r.value !== null)].filter(Boolean);
    return {version:1, kind, selected, national, rows, missing, complete, ranked:complete ? regions.length : 0,
      rank_direction:"1 = valor más alto", non_definitive:observed.some(p => p.status_code !== 1),
      inference:"descriptiva",
      method:kind === "paro"
        ? "Diferencia = tasa del territorio − tasa de España, en puntos porcentuales, para el mismo periodo. Posición = 1 + número de territorios con tasa mayor; solo se calcula si están las 19 unidades."
        : "Peso = 100 × población del territorio / población de España, en el mismo periodo. Posición = 1 + número de territorios con más población; solo se calcula si están las 19 unidades."};
  }
  return {compute, NATIONAL};
})();
if (typeof module !== "undefined") module.exports = territorialComparison;
