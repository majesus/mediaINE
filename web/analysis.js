"use strict";
const descriptiveAnalysis = (() => {
  const policies = {
    poblacion: { lag:4, frequency:"trimestral", unit:"personas", comparison:"Mismo trimestre del año anterior",
      method:"Cambio en personas = población actual − población de referencia. Cambio relativo = 100 × cambio / población de referencia, si la referencia es mayor que cero." },
    paro: { lag:1, frequency:"anual", unit:"%", comparison:"Año anterior",
      method:"Cambio en puntos porcentuales = tasa actual − tasa del año anterior. Brecha = tasa de mujeres − tasa de hombres del mismo territorio y año. Si hay dos brechas comparables, su cambio es la resta de ambas." },
    ipc: { lag:1, frequency:"mensual", unit:"%", comparison:"Mes anterior",
      method:"Cambio en puntos porcentuales = tasa interanual del mes actual − tasa interanual del mes anterior. No es la variación mensual de precios ni el aumento acumulado." }
  };
  const n = value => value == null ? null : Number(value.toFixed(10));
  const usable = p => p && Number.isFinite(p.value);
  const point = p => usable(p) ? {period:p.period,value:p.value,status:p.status,status_code:p.status_code} : null;
  function label(frequency, order) {
    if (frequency==="anual") return String(order);
    const steps=frequency==="trimestral"?4:12, step=order%steps+1;
    return Math.floor(order/steps)+(frequency==="trimestral"?"-T"+step:"-"+String(step).padStart(2,"0"));
  }
  function compute(kind, series, timeline) {
    const policy=policies[kind], end=timeline.at(-1);
    if (!policy || !end || !series.length ||
        series.some(s=>s.frequency!==policy.frequency || s.unit!==policy.unit ||
          s.territory!==series[0].territory || s.table!==series[0].table)) return null;
    const prev=end.order-policy.lag;
    const unit=policy.unit==="%"?"pp":policy.unit;
    const rows=series.map(s=>{
      const current=point(s.points.find(p=>p.order===end.order));
      const reference=point(s.points.find(p=>p.order===prev));
      const change=current && reference ? n(current.value-reference.value) : null;
      const relative=kind==="poblacion" && change!==null && reference.value>0 ? n(100*change/reference.value) : null;
      return {id:s.series,label:s.category,current,reference,change,unit,relative};
    });
    let gap=null;
    if (kind==="paro") {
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
    return {version:1,kind,territory:series[0].territory,table:series[0].table,
      current_period:end.period,reference_period:label(policy.frequency,prev),
      comparison:policy.comparison,method:policy.method,rows,gap,
      non_definitive:observed.some(p=>p.status_code!==1),inference:"descriptiva"};
  }
  return {compute};
})();
if (typeof module !== "undefined") module.exports=descriptiveAnalysis;
