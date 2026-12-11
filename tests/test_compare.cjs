const assert = require("node:assert/strict");
const {compute} = require("../web/compare.js");
const names = ["España", ...Array.from({length:19}, (_, i) => "T" + (i + 1))];
const entries = values => names.map((territory, i) => ({territory, series:"S" + i,
  point:values[i] === null ? null : {value:values[i], status:"Definitivo", status_code:1}}));
// paro: España 10, territorios 1..19 → 11..29 (valor = 10 + i)
const vals = [10, ...Array.from({length:19}, (_, i) => 11 + i)];
let d = compute("paro", entries(vals), "T1");
assert.ok(d.complete);
assert.equal(d.ranked, 19);
assert.equal(d.rows[0].territory, "T19");
assert.equal(d.rows[0].rank, 1);
assert.equal(d.rows.at(-1).rank, 19);
assert.equal(d.rows.find(r => r.territory === "T1").difference, 1);
assert.equal(compute("paro", entries([10.5, 12.18, ...vals.slice(2)]), "T1").rows.find(r => r.territory === "T1").difference, 1.68);
// empates: posición de competición (1, 1, 3)
const ties = [10, 20, 20, ...Array.from({length:17}, (_, i) => 1 + i)];
d = compute("paro", entries(ties), "T1");
assert.deepEqual(d.rows.slice(0, 3).map(r => r.rank), [1, 1, 3]);
// falta un territorio: no hay ranking ni posición
const gap = [...vals]; gap[5] = null;
d = compute("paro", entries(gap), "T1");
assert.equal(d.complete, false);
assert.equal(d.ranked, 0);
assert.ok(d.rows.every(r => r.rank === null));
assert.deepEqual(d.missing.map(m => m.territory), ["T5"]);
assert.equal(d.rows.at(-1).value, null);
// falta España: sin diferencias, pero sí posición
const noNat = [...vals]; noNat[0] = null;
d = compute("paro", entries(noNat), "T1");
assert.equal(d.national, null);
assert.ok(d.rows.every(r => r.difference === null));
assert.equal(d.rows[0].rank, 1);
// población: peso sobre el total y ranking por tamaño
d = compute("poblacion", entries([1000, ...Array.from({length:19}, (_, i) => 100 - i)]), "T1");
assert.equal(d.rows[0].share, 10);
assert.equal(d.rows[0].difference, null);
assert.equal(d.rows[0].rank, 1);
assert.equal(compute("poblacion", entries([0, ...vals.slice(1)]), "T1").rows[0].share, null);
// no provisional ≠ definitivo
const prov = entries(vals); prov[3].point.status_code = 2;
assert.ok(compute("paro", prov, "T1").non_definitive);
assert.equal(compute("ipc", entries(vals), "T1"), null);
console.log("PASS: comparación territorial, ranking de competición y datos ausentes");
