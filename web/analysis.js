"use strict";
const descriptiveAnalysis = (() => {
  const policies = {
    poblacion: { lag:4, frequency:"trimestral", unit:"personas", comparison:"Mismo trimestre del año anterior",
      method:"Cambio en personas = población actual − población de referencia. Cambio relativo = 100 × cambio / población de referencia, si la referencia es mayor que cero. Crecimiento medio anual equivalente = 100 × ((población final / población inicial)^(4 / trimestres transcurridos) − 1), solo con al menos cuatro trimestres de intervalo." },
    paro: { lag:1, frequency:"anual", unit:"%", comparison:"Año anterior",
      method:"Cambio en puntos porcentuales = tasa actual − tasa del año anterior. Brecha = tasa de mujeres − tasa de hombres del mismo territorio y año. Si hay dos brechas comparables, su cambio es la resta de ambas." },
    "paro-parados": { lag:1, frequency:"anual", unit:"miles de personas", comparison:"Año anterior",
      method:"Cambio en miles de personas = cifra actual − cifra del año anterior. Cambio relativo = 100 × cambio / cifra del año anterior, si esta es mayor que cero. Son medias anuales de una encuesta, sin contraste de significación." },
    "paro-activos": { lag:1, frequency:"anual", unit:"miles de personas", comparison:"Año anterior",
      method:"Cambio en miles de personas = cifra actual − cifra del año anterior. Cambio relativo = 100 × cambio / cifra del año anterior, si esta es mayor que cero. Son medias anuales de una encuesta, sin contraste de significación." },
    "ipc-mensual": { lag:1, frequency:"mensual", unit:"%", comparison:"Mes anterior",
      method:"Cambio en puntos porcentuales = variación mensual del mes actual − variación mensual del mes anterior. No es la inflación interanual ni la variación acumulada." },
    ipc: { lag:1, frequency:"mensual", unit:"%", comparison:"Mes anterior",
      method:"Cambio en puntos porcentuales = tasa interanual del mes actual − tasa interanual del mes anterior. No es la variación mensual de precios ni el aumento acumulado." }
  };
  // Composición: 100 × categoría / total del mismo territorio y periodo (cociente calculado por mediaINE).
  const composition = frequency => ({anual:{lag:1,comparison:"Año anterior"},trimestral:{lag:4,comparison:"Mismo trimestre del año anterior"}}[frequency]
    ? {...{anual:{lag:1,comparison:"Año anterior"},trimestral:{lag:4,comparison:"Mismo trimestre del año anterior"}}[frequency],frequency,unit:"%",
      method:"Porcentaje = 100 × cifra de la categoría / total publicado por el INE para el mismo territorio y periodo. Cambio en puntos porcentuales = porcentaje actual − porcentaje de referencia. No se calcula cambio relativo sobre un porcentaje." } : null);
  const n = value => value == null ? null : Number(value.toFixed(10));
  const usable = p => p && Number.isFinite(p.value);
  const point = p => usable(p) ? {period:p.period,value:p.value,status:p.status,status_code:p.status_code} : null;
  function label(frequency, order) {
    if (frequency==="anual") return String(order);
    const steps=frequency==="trimestral"?4:12, step=order%steps+1;
    return Math.floor(order/steps)+(frequency==="trimestral"?"-T"+step:"-"+String(step).padStart(2,"0"));
  }
  // Extremos del intervalo mostrado. No describe toda la serie histórica del INE.
  function windowStats(series, end) {
    const pts=series.points.filter(p=>usable(p)&&p.order<=end.order).sort((a,b)=>a.order-b.order);
    const cur=pts.find(p=>p.order===end.order);
    if (!cur || pts.length<4) return null;
    const vals=pts.map(p=>p.value), v=cur.value, max=Math.max(...vals), min=Math.min(...vals);
    const latest=x=>{const p=[...pts].reverse().find(q=>q.value===x); return {period:p.period,value:x};};
    const equal=vals.filter(x=>x===v).length-1;
    const position=max===min?"constante":v===max?(equal?"maximo_empatado":"maximo"):v===min?(equal?"minimo_empatado":"minimo"):"intermedio";
    return {non_definitive:pts.some(p=>p.status_code!==1),n:pts.length,first_period:pts[0].period,last_period:cur.period,max:latest(max),min:latest(min),
      rank_desc:vals.filter(x=>x>v).length+1,ties:equal,position};
  }
  // Tasa media anual equivalente: 100 × ((final / inicial)^(4 / trimestres) − 1). Exige al menos un año.
  function growth(series, end) {
    const pts=series.points.filter(p=>usable(p)&&p.order<=end.order).sort((a,b)=>a.order-b.order);
    const cur=pts.find(p=>p.order===end.order), first=pts[0];
    if (!cur || !first || cur.order-first.order<4 || !(first.value>0) || cur.value<0) return null;
    const quarters=cur.order-first.order;
    return {non_definitive:first.status_code!==1 || cur.status_code!==1,from_period:first.period,to_period:cur.period,quarters,
      annualized_percent:n(100*((cur.value/first.value)**(4/quarters)-1))};
  }
  function compute(kind, series, timeline) {
    const policy=kind==="composicion"?composition(series[0]?.frequency):policies[kind], end=timeline.at(-1);
    if (!policy || !end || !series.length ||
        series.some(s=>s.frequency!==policy.frequency || s.unit!==policy.unit ||
          s.table!==series[0].table)) return null;
    const single=series.every(s=>s.territory===series[0].territory);
    const prev=end.order-policy.lag;
    const unit=policy.unit==="%"?"pp":policy.unit;
    const rows=series.map(s=>{
      const current=point(s.points.find(p=>p.order===end.order));
      const reference=point(s.points.find(p=>p.order===prev));
      const change=current && reference ? n(current.value-reference.value) : null;
      const relative=(kind==="poblacion"||kind==="paro-parados"||kind==="paro-activos") && change!==null && reference.value>0 ? n(100*change/reference.value) : null;
      return {id:s.series,label:s.label??(single?s.category:s.territory+" · "+s.category),current,reference,change,unit,relative,
        window:kind!=="poblacion"?windowStats(s,end):null,
        growth:kind==="poblacion"?growth(s,end):null};
    });
    let gap=null;
    if (kind==="paro" && single) {
      const women=rows.find(s=>s.label==="Mujeres"), men=rows.find(s=>s.label==="Hombres");
      if (women && men) {
        const calc=key=>women[key] && men[key] ?
          {period:women[key].period,value:n(women[key].value-men[key].value),
            inputs:[{series:women.id,...women[key]},{series:men.id,...men[key]}]} : null;
        const current=calc("current"), reference=calc("reference");
        gap={id:"brecha-mujeres-menos-hombres",label:"Brecha: mujeres − hombres",current,reference,
          change:current && reference ? n(current.value-reference.value) : null,unit:"pp",relative:null};
      }
    }
    const observed=rows.flatMap(row=>[row.current,row.reference]).filter(Boolean);
    const recent=observed.some(p=>p.status_code!==1);
    return {version:3,kind,territory:single?series[0].territory:null,territories:[...new Set(series.map(s=>s.territory))],table:series[0].table,
      current_period:end.period,reference_period:label(policy.frequency,prev),
      comparison:policy.comparison,method:policy.method,rows,gap,
      comparison_non_definitive:recent,
      non_definitive:recent || rows.some(r=>r.window?.non_definitive || r.growth?.non_definitive),inference:"descriptiva"};
  }
  function coverage(series, timeline, requested) {
    const valid=series.map(s=>new Set(s.points.filter(usable).map(p=>p.order)));
    const common=timeline.filter(p=>valid.length && valid.every(set=>set.has(p.order)));
    return {requested_periods:requested,visible_periods:timeline.length,common_periods:common.length,
      last_common_period:common.at(-1)?.period ?? null,
      series:series.map((s,i)=>({series:s.series,category:s.category,label:s.label??s.category,
        valid:timeline.filter(p=>valid[i].has(p.order)).length}))};
  }
  return {compute,coverage};
})();
if (typeof module !== "undefined") module.exports=descriptiveAnalysis;
