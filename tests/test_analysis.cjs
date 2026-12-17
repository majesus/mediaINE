const assert = require("node:assert/strict");
const {compute}=require("../web/analysis.js");
const snapshots=require("../snapshots.json");
const timeline=items=>[...new Map(items.flatMap(s=>s.points.map(p=>[p.order,p]))).values()].sort((a,b)=>a.order-b.order);
const apply=(kind,items)=>compute(kind,items,timeline(items));
let items=["EPA667963","EPA667687"].map(id=>snapshots[id]);
let d=apply("paro",items);
assert.equal(d.current_period,"2025");
assert.equal(d.reference_period,"2024");
assert.equal(d.gap.current.value,2.63);
assert.equal(d.gap.reference.value,2.53);
assert.equal(d.gap.change,.1);
assert.equal(d.gap.current.inputs.length,2);
assert.equal(d.inference,"descriptiva");
assert.equal(apply("paro",[snapshots.EPA667825]).gap,null);
// Varios territorios: se calcula cada serie por separado, sin brecha entre territorios distintos.
d=apply("paro",[snapshots.EPA667963,snapshots.EPA667692]);
assert.equal(d.territory,null);
assert.deepEqual(d.territories,["España","Andalucía"]);
assert.equal(d.gap,null);
assert.deepEqual(d.rows.map(r=>r.label),["España · Hombres","Andalucía · Mujeres"]);
assert.equal(d.rows[0].change,-0.89);
assert.equal(apply("paro",[snapshots.EPA667825,snapshots.EPA667963]).gap,null);
const omit=(s,period)=>({...s,points:s.points.filter(p=>p.period!==period)});
d=apply("paro",[items[0],omit(items[1],"2025")]);
assert.equal(d.current_period,"2025");
assert.equal(d.rows[1].current,null);
assert.equal(d.gap.current,null);
assert.equal(d.gap.change,null);
const pop=snapshots.ECP320;
d=apply("poblacion",[pop]);
assert.equal(d.reference_period,"2025-T4");
assert.equal(d.rows[0].change,d.rows[0].current.value-d.rows[0].reference.value);
assert.ok(d.non_definitive);
assert.equal(apply("poblacion",[{...pop,points:pop.points.slice(-4)}]).rows[0].change,null);
assert.equal(apply("poblacion",[omit(pop,"2025-T4")]).rows[0].change,null);
const zero={...pop,points:pop.points.map(p=>p.period==="2025-T4"?{...p,value:0}:p)};
assert.equal(apply("poblacion",[zero]).rows[0].relative,null);
const month=snapshots.IPC290750;
d=apply("ipc",[month]);
assert.equal(d.rows[0].unit,"pp");
assert.equal(d.rows[0].relative,null);
assert.equal(d.rows[0].change,Number((d.rows[0].current.value-d.rows[0].reference.value).toFixed(10)));
assert.equal(apply("ipc",[omit(month,d.reference_period)]).rows[0].change,null);
const rollover={...month,points:[{order:2025*12+11,period:"2025-12",value:4,status_code:1},{order:2026*12,period:"2026-01",value:2,status_code:1}]};
d=apply("ipc",[rollover]);
assert.equal(d.reference_period,"2025-12");
assert.equal(d.rows[0].change,-2);
console.log("PASS: ECP interanual, EPA brecha, IPC mensual de tasas, datos ausentes y cambio de año");

// Extremos de la ventana y crecimiento anual compuesto
const mk=(vals,kind="paro")=>({...snapshots.EPA667825,points:vals.map((value,i)=>({order:2000+i,period:String(2000+i),value,status:"Definitivo",status_code:1}))});
const win=vals=>apply("paro",[mk(vals)]).rows[0].window;
assert.equal(win([5,4,3,2,1]).position,"minimo");
assert.equal(win([1,2,3,4,5]).position,"maximo");
assert.equal(win([1,5,3,4,5]).position,"maximo_empatado");
assert.equal(win([3,3,3,3]).position,"constante");
assert.equal(win([2,9,1,5]).position,"intermedio");
assert.equal(win([2,9,1,5]).rank_desc,2);
assert.equal(win([2,9,1,5]).max.value,9);
assert.equal(win([1,2,3]),null);
assert.equal(apply("paro",[mk([1,null,3,2,5])]).rows[0].window.n,4);
d=apply("poblacion",[pop]);
const g=d.rows[0].growth;
assert.equal(g.quarters,23);
assert.equal(g.annualized_percent,Number((100*((pop.points.at(-1).value/pop.points[0].value)**(4/23)-1)).toFixed(10)));
const flat={...pop,points:pop.points.map(p=>({...p,value:100}))};
assert.equal(apply("poblacion",[flat]).rows[0].growth.annualized_percent,0);
const dbl={...pop,points:[{order:100,period:"a",value:100,status_code:1},{order:104,period:"b",value:200,status_code:1}]};
assert.equal(apply("poblacion",[dbl]).rows[0].growth.annualized_percent,100);
assert.equal(apply("poblacion",[{...pop,points:pop.points.slice(-4)}]).rows[0].growth,null);
assert.equal(apply("ipc",[snapshots.IPC290750]).rows[0].growth,null);
assert.equal(apply("poblacion",[pop]).rows[0].window,null);
console.log("PASS: extremos de ventana y crecimiento anual compuesto");

// IPC: variación mensual (serie oficial distinta de la interanual)
const m=mk([0.3,-0.2,0.5,-0.6,0.1]);
d=compute("ipc-mensual",[{...m,frequency:"mensual",unit:"%"}],timeline([m]));
assert.equal(d.kind,"ipc-mensual");
assert.equal(d.rows[0].change,Number((0.1-(-0.6)).toFixed(10)));
assert.equal(d.rows[0].window.position,"intermedio");
assert.match(d.method,/No es la inflación interanual/);
console.log("PASS: IPC variación mensual");


const interior=mk([10,7,6,5]);
interior.points[0].status_code=2;
const stats=apply("paro",[interior]);
assert.equal(stats.non_definitive,true);
assert.equal(stats.comparison_non_definitive,false);
assert.equal(stats.rows[0].window.non_definitive,true);
interior.points[0].value=null;
assert.equal(apply("paro",[interior]).non_definitive,false);
const origin=structuredClone(dbl);
origin.points[0].status_code=2;
origin.points.push({order:108,period:"c",value:210,status_code:1});
assert.ok(apply("poblacion",[origin]).rows[0].growth.non_definitive);
const pair=[mk([1,2,3,4]),mk([1,2,3,null])];
const coverage=require("../web/analysis.js").coverage(pair,timeline(pair),4);
assert.equal(coverage.common_periods,3);
assert.equal(coverage.last_common_period,"2002");
assert.deepEqual(coverage.series.map(x=>x.valid),[4,3]);

// Composición: cambio en pp, sin cambio relativo; exige frecuencia conocida.
{
  const pts=(a,b)=>[{order:2023,period:"2023",value:a,status:"Definitivo",status_code:1},{order:2024,period:"2024",value:b,status:"Definitivo",status_code:1}];
  const s={series:"X",category:"Mujeres",territory:"Aragón",frequency:"anual",unit:"%",table:"59238",points:pts(50.5,50.75)};
  const r=require("../web/analysis.js").compute("composicion",[s],[{order:2023,period:"2023"},{order:2024,period:"2024"}]);
  assert.equal(r.kind,"composicion");
  assert.equal(r.rows[0].change,0.25);
  assert.equal(r.rows[0].unit,"pp");
  assert.equal(r.rows[0].relative,null);
  assert.equal(r.reference_period,"2023");
  assert.equal(require("../web/analysis.js").compute("composicion",[{...s,frequency:"semanal"}],[{order:2024,period:"2024"}]),null);
  console.log("PASS: análisis de composición (puntos porcentuales)");
}
