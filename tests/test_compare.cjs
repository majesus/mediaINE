const assert = require("node:assert/strict");
const {compute} = require("../web/compare.js");
const names = require("../catalog.json").find(e=>e.id==="poblacion").series
  .filter(s=>s.category==="Total").map(s=>s.territory);
assert.equal(names.length,20);
const entries = values => names.map((territory, i) => ({territory, series:"S" + i,
  point:values[i] === null ? null : {value:values[i], status:"Definitivo", status_code:1}}));
// paro: España 10, territorios 1..19 → 11..29 (valor = 10 + i)
const vals = [10, ...Array.from({length:19}, (_, i) => 11 + i)];
let d = compute("paro", entries(vals), names[1]);
assert.ok(d.complete);
assert.equal(d.ranked, 19);
assert.equal(d.rows[0].territory, names[19]);
assert.equal(d.rows[0].rank, 1);
assert.equal(d.rows.at(-1).rank, 19);
assert.equal(d.rows.find(r => r.territory === names[1]).difference, 1);
assert.equal(compute("paro", entries([10.5, 12.18, ...vals.slice(2)]), names[1]).rows.find(r => r.territory === names[1]).difference, 1.68);
// empates: posición de competición (1, 1, 3)
const ties = [10, 20, 20, ...Array.from({length:17}, (_, i) => 1 + i)];
d = compute("paro", entries(ties), names[1]);
assert.deepEqual(d.rows.slice(0, 3).map(r => r.rank), [1, 1, 3]);
// falta un territorio: no hay ranking ni posición
const gap = [...vals]; gap[5] = null;
d = compute("paro", entries(gap), names[1]);
assert.equal(d.complete, false);
assert.equal(d.ranked, 0);
assert.ok(d.rows.every(r => r.rank === null));
assert.deepEqual(d.missing.map(m => m.territory), [names[5]]);
assert.equal(d.rows.at(-1).value, null);
// falta España: sin diferencias, pero sí posición
const noNat = [...vals]; noNat[0] = null;
d = compute("paro", entries(noNat), names[1]);
assert.equal(d.national, null);
assert.ok(d.rows.every(r => r.difference === null));
assert.equal(d.rows[0].rank, 1);
// población: peso sobre el total y ranking por tamaño
d = compute("poblacion", entries([1000, ...Array.from({length:19}, (_, i) => 100 - i)]), names[1]);
assert.equal(d.rows[0].share, 10);
assert.equal(d.rows[0].difference, null);
assert.equal(d.rows[0].rank, 1);
assert.equal(compute("poblacion", entries([0, ...vals.slice(1)]), names[1]).rows[0].share, null);
// no provisional ≠ definitivo
const prov = entries(vals); prov[3].point.status_code = 2;
assert.ok(compute("paro", prov, names[1]).non_definitive);
assert.equal(compute("ipc", entries(vals), names[1]), null);
console.log("PASS: comparación territorial, ranking de competición y datos ausentes");


for(const bad of [entries(vals).slice(0,-1),entries(vals).slice(0,3),
    entries(vals).map((e,i)=>i===1?{...e,territory:names[2]}:e),
    entries(vals).map((e,i)=>i===1?{...e,territory:"Otro"}:e)]) {
  const x=compute("paro",bad,names[1]);
  assert.equal(x.ranked,0);
  assert.ok(x.rows.every(r=>r.rank===null));
}
const {reconcile}=require("../web/compare.js");
const item=require("../snapshots.json").EPA667830, end=item.points.at(-1);
const check=point=>reconcile(item,end,[{...item,point}]).reconciliation;
assert.equal(check(end).discrepancy,false);
assert.equal(check({...end,value:16}).discrepancy,true);
assert.deepEqual(check({...end,status_code:2}).fields,["status_code"]);
assert.equal(check({...end,period:"otro"}).discrepancy,null);
assert.equal(check(null).discrepancy,null);

// Composición (% sobre el total del territorio): se trata como tasa, con diferencias en puntos porcentuales.
{
  const c=compute("composicion",entries(vals),names[1]);
  assert.equal(c.kind,"composicion");
  assert.ok(c.rows.every(r=>r.share===null));
  assert.equal(c.rows.find(r=>r.territory===names[1]).difference,Number((vals[1]-vals[0]).toFixed(10)));
  assert.match(c.method,/mismo territorio y periodo/);
  console.log("PASS: comparación territorial de composición (% sobre el total)");
}
