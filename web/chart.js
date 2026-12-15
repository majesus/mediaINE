"use strict";
const editorialChart = (() => {
  const NS = "http://www.w3.org/2000/svg";
  const T = n => typeof labels !== "undefined" ? labels.territory(n) : n;
  const P = (p, f) => typeof labels !== "undefined" ? labels.period(p, f) : p;
  const colors = ["#9F1031", "#005C69", "#232323", "#5B4687"];
  const dashes = ["", "8 4", "2 4", "9 3 2 3"];
  const axisFormat = new Intl.NumberFormat("es-ES", {notation:"compact",maximumFractionDigits:2});
  const xml = (tag, attrs = {}, text) => {
    const node = document.createElementNS(NS,tag);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  function path(points) {
    if (!points.length) return "";
    const slopes = points.slice(1).map(([x,y], i) => (y-points[i][1])/(x-points[i][0]));
    const out = [`M ${points[0].join(" ")}`];
    const slope = i => {
      if (!i || i === points.length-1) return slopes[i ? i-1 : 0];
      const a = slopes[i-1], b = slopes[i];
      return a*b > 0 ? 2*a*b/(a+b) : 0;
    };
    for (let i=1;i<points.length;i++) {
      const [x0,y0]=points[i-1], [x1,y1]=points[i], h=(x1-x0)/3;
      const clamp = v => Math.min(Math.max(y0,y1),Math.max(Math.min(y0,y1),v));
      out.push(`C ${x0+h} ${clamp(y0+h*slope(i-1))} ${x1-h} ${clamp(y1-h*slope(i))} ${x1} ${y1}`);
    }
    return out.join(" ");
  }
  function runs(points) {
    const segments = [];
    let prior, current;
    for (const p of points) {
      if (p.value === null) { prior = undefined; continue; }
      if (p.order !== prior+1) segments.push(current = []);
      current.push(p); prior=p.order;
    }
    return segments;
  }
  function stepSize(range) {
    const raw = range/4, pow = 10**Math.floor(Math.log10(raw));
    return ([1,2,2.5,5,10].find(n => n*pow >= raw) || 10)*pow;
  }
  function make(data, timeline, width, interactive, format) {
    const valid = data.flatMap(s=>s.points.filter(p=>p.value!==null));
    if (!valid.length) return null;
    const compact=width<560, left=compact?43:67, right=width-24, top=123, bottom=compact?302:365;
    const values=valid.map(p=>p.value), percent=data[0].unit==="%";
    let lo=Math.min(...values), hi=Math.max(...values);
    if (percent) { lo=Math.min(lo,0); hi=Math.max(hi,0); }
    else if (lo === hi) { const extra=Math.max(1,hi*.015); lo=Math.max(0,lo-extra); hi+=extra; }
    if (lo === hi) { lo=-1; hi=1; }
    const step = stepSize(hi-lo);
    const min=(percent?Math.floor(lo/step):Math.max(0,Math.floor(lo/step)))*step;
    const max=Math.ceil(hi/step)*step;
    const order0=timeline[0].order, order1=timeline.at(-1).order;
    const x = order => order0===order1?(left+right)/2:left+(order-order0)*(right-left)/(order1-order0);
    const y = v => bottom-(v-min)/(max-min)*(bottom-top);
    const breakText = (text, max) => {
      const lines=[];
      for(const word of text.split(" ")) {
        const last=lines.at(-1);
        if(!last || last.length+word.length+1>max) lines.push(word);
        else lines[lines.length-1]=last+" "+word;
      }
      return lines;
    };
    const wrapped = (lines,x,y,attrs) => {
      const t=xml("text",{x,y,...attrs});
      lines.forEach((v,i)=>t.append(xml("tspan",{x,dy:i?14:0},v)));
      return t;
    };
    const legends = data.map((s,i)=>({
      s,i,label:s.label??s.category,style:s.styleIndex??({Hombres:0,Mujeres:1,Total:2,"Ambos sexos":2})[s.category]??i
    }));
    let cursor=left, legendY=bottom+55, rowLines=1;
    for (const l of legends) {
      const maxChars=Math.max(15,Math.floor((right-left-35)/7));
      const lines=breakText(l.label,maxChars);
      const estimate=Math.max(...lines.map(v=>v.length))*7+56;
      if (cursor>left && cursor+estimate>right) {
        cursor=left; legendY+=17+14*(rowLines-1); rowLines=1;
      }
      Object.assign(l,{x:cursor,y:legendY,lines});
      cursor+=estimate; rowLines=Math.max(rowLines,lines.length);
    }
    legendY+=14*(rowLines-1);
    const basisLines=data[0].basis?breakText("Base: "+data[0].basis,Math.max(30,Math.floor((width-32)/5.4))):[];
    const height=legendY+80+13*basisLines.length;
    const g=xml("svg",{viewBox:`0 0 ${width} ${height}`,width,height,role:interactive?"group":"img","aria-labelledby":"plot-title plot-desc","font-family":"Inter, Arial, sans-serif",fill:"#1A1A1A"});
    g.append(xml("title",{id:"plot-title"},data[0].indicator),
      xml("desc",{id:"plot-desc"},"Datos publicados por el INE. Las curvas son guías visuales entre observaciones. Los valores exactos figuran también en la tabla."),
      xml("rect",{width,height,fill:"#FAF9F6"}),
      xml("line",{x1:16,x2:width-16,y1:18,y2:18,stroke:"#1A1A1A","stroke-width":4}),
      xml("text",{x:16,y:42,fill:"#8B0B1F","font-size":10,"font-weight":700,"letter-spacing":2},"MEDIAINE  /  DATOS OFICIALES"));
    const heading=xml("text",{x:16,y:72,"font-size":compact?17:24,"font-weight":800});
    let row="";
    const limit=compact ? Math.floor((width-28)/9) : Math.floor((width-28)/13);
    for (const word of data[0].indicator.split(" ")) {
      if (row && (row+" "+word).length>limit) { heading.append(xml("tspan",{x:16,dy:heading.childNodes.length?19:0},row)); row=""; }
      row+=(row?" ":"")+word;
    }
    heading.append(xml("tspan",{x:16,dy:heading.childNodes.length?19:0},row));
    g.append(heading,xml("text",{x:left,y:top-9,fill:"#4A5159","font-size":11},(data.every(s=>s.territory===data[0].territory) ? T(data[0].territory) : "Varios territorios") + " · " + data[0].unit));
    for (let i=0;i<=Math.round((max-min)/step);i++) {
      const v=+(min+i*step).toPrecision(12);
      g.append(xml("line",{x1:left,x2:right,y1:y(v),y2:y(v),stroke:v===0?"#6B6966":"#D7D1C9","stroke-width":v===0?1.5:1}),
        xml("text",{x:left-7,y:y(v)+4,"text-anchor":"end","font-size":compact?10:12,fill:"#4A5159"},axisFormat.format(v)));
    }
    const count=Math.min(timeline.length,compact?3:6);
    for (let i=0;i<count;i++) {
      const p=timeline[count===1?0:Math.round(i*(timeline.length-1)/(count-1))];
      g.append(xml("text",{x:x(p.order),y:bottom+23,"text-anchor":i===0&&count>1?"start":i===count-1&&count>1?"end":"middle","font-size":11,fill:"#4A5159"},P(p.period,data[0].frequency)));
    }
    const lineStyle = i => ({stroke:colors[i],"stroke-width":2.5,"stroke-dasharray":dashes[i]||"none","stroke-linecap":"round",fill:"none"});
    for (const {s,style:i} of legends) {
      for (const segment of runs(s.points)) {
        if (segment.length>1) g.append(xml("path",{d:path(segment.map(p=>[x(p.order),y(p.value)])),...lineStyle(i),"data-curve":s.series}));
      }
      for (const p of s.points) if(p.value!==null) {
        g.append(xml("circle",{cx:x(p.order),cy:y(p.value),r:compact?2.8:3.3,fill:p.status_code===1?colors[i]:"#FAF9F6",stroke:colors[i],"stroke-width":1.5,"data-observed":""}));
      }
    }
    for (const l of legends) {
      g.append(xml("line",{x1:l.x,x2:l.x+26,y1:l.y-4,y2:l.y-4,...lineStyle(l.style)}),
        wrapped(l.lines,l.x+33,l.y,{"font-size":11,"font-weight":700}));
    }
    const provenance = data.every(s=>s.source_mode==="directo") ? "Consulta directa" : "Copia fechada";
    const days = [...new Set(data.map(s=>s.extracted_at.slice(0,10)))].sort();
    basisLines.forEach((line,i)=>g.append(xml("text",{x:16,y:height-41-13*(basisLines.length-i),"font-size":10,fill:"#4A5159"},line)));
    g.append(xml("text",{x:16,y:height-41,"font-size":10,fill:"#4A5159"},`Fuente: INE · Tabla ${data[0].table} · ${provenance} · ${days.join(" / ")} (UTC)`),
      xml("text",{x:16,y:height-26,"font-size":10,fill:"#4A5159"},"Puntos abiertos: datos no definitivos."),
      xml("text",{x:16,y:height-11,"font-size":10,fill:"#4A5159"},min>0?"Curvas: guía visual. Eje vertical recortado.":"Curvas: guía visual entre datos observados."));
    g.dataset.truncated=String(min>0);
    if (!interactive) return g;
    const guide=xml("line",{y1:top,y2:bottom,stroke:"#69635D","stroke-dasharray":"3 4",visibility:"hidden","pointer-events":"none"});
    const tips=xml("g",{visibility:"hidden","pointer-events":"none","aria-hidden":"true","class":"chart-tip"});
    g.append(guide);
    const byPeriod=data.map(s=>new Map(s.points.map(p=>[p.order,p])));
    const hits=[];
    function hide(){guide.setAttribute("visibility","hidden");tips.setAttribute("visibility","hidden");marks.replaceChildren();}
    const marks=xml("g",{"pointer-events":"none","aria-hidden":"true","class":"chart-marks"});
    function show(i) {
      // Lectura compacta: tarjeta clara con filete rojo, en la esquina opuesta al punto
      // y en la mitad vertical libre, para no tapar las observaciones de ese periodo.
      const p=timeline[i], px=x(p.order), fs=compact?10:11, lead=compact?12:14;
      const tw=compact?Math.min(178,Math.round((right-left)*.62)):Math.min(286,width-26);
      const wrappedLabels=data.map(s=>breakText(s.label??s.category,Math.floor((tw-38)/(fs*.62))));
      const rowH=fs*2+(compact?8:11)+(compact?lead:0);
      const h=(compact?28:34)+wrappedLabels.reduce((n,lines)=>n+rowH+lead*(lines.length-1),0);
      // Se elige la esquina libre con menos observaciones debajo, sin cubrir el periodo consultado.
      const observed=data.flatMap(s=>s.points.filter(v=>v.value!==null&&v.order>=order0&&v.order<=order1).map(v=>[x(v.order),y(v.value)]));
      const corners=[[right-tw-6,top+6],[left+6,top+6],[right-tw-6,bottom-h-6],[left+6,bottom-h-6]]
        .filter(([cx])=>px<cx-8||px>cx+tw+8);
      const cost=([cx,cy])=>observed.filter(([ox,oy])=>ox>=cx-6&&ox<=cx+tw+6&&oy>=cy-6&&oy<=cy+h+6).length;
      const [tx,ty]=(corners.length?corners:[[px>(left+right)/2?left+6:right-tw-6,top+6]])
        .reduce((best,c)=>cost(c)<cost(best)?c:best);
      guide.setAttribute("x1",px); guide.setAttribute("x2",px); guide.setAttribute("visibility","visible");
      marks.replaceChildren(...data.map((s,j)=>{
        const v=byPeriod[j].get(p.order);
        return v?.value==null?null:xml("circle",{cx:px,cy:y(v.value),r:compact?6:7,fill:"none",stroke:colors[legends[j].style],"stroke-width":1.5});
      }).filter(Boolean));
      tips.setAttribute("transform",`translate(${tx} ${ty})`); tips.setAttribute("visibility","visible");
      tips.replaceChildren(xml("rect",{width:tw,height:h,fill:"#FAF9F6",stroke:"#1A1A1A","stroke-width":1}),
        xml("rect",{width:tw,height:3,fill:"#C8102E"}),
        xml("text",{x:10,y:compact?19:23,"font-size":fs+1,"font-weight":800,fill:"#1A1A1A","letter-spacing":.3},P(p.period,data[0].frequency)));
      let base=compact?36:44;
      data.forEach((s,j)=>{
        const point=byPeriod[j].get(p.order), style=legends[j].style, lines=wrappedLabels[j];
        tips.append(xml("line",{x1:10,x2:24,y1:base-4,y2:base-4,stroke:colors[style],"stroke-width":2,"stroke-dasharray":dashes[style]||"none"}),
          wrapped(lines,30,base,{fill:"#4A5159","font-size":fs,"font-weight":600}),
          ...(point?.value!=null && compact ?
            [xml("text",{x:30,y:base+fs+4+lead*(lines.length-1),fill:"#1A1A1A","font-size":fs+1,"font-weight":800},format(point.value,s.unit)),
             xml("text",{x:30,y:base+fs+4+lead*lines.length,fill:"#4A5159","font-size":fs,"font-weight":600},point.status)] :
            [xml("text",{x:30,y:base+fs+4+lead*(lines.length-1),fill:"#1A1A1A","font-size":fs+1,"font-weight":800},point?.value!=null?format(point.value,s.unit)+" · "+point.status:point?.status||"Sin observación")]));
        base+=rowH+lead*(lines.length-1);
      });
    }
    timeline.forEach((p,i)=>{
      const center=x(p.order);
      const low=i===0?left-5:(x(timeline[i-1].order)+center)/2;
      const high=i===timeline.length-1?right+5:(x(timeline[i+1].order)+center)/2;
      const label=[P(p.period,data[0].frequency),...data.map((s,j)=>{
        const v=byPeriod[j].get(p.order);
        return (s.label??s.category)+": "+(v?.value==null?v?.status||"Sin observación":format(v.value,s.unit)+" · "+v.status);
      })].join(". ");
      const hit=xml("rect",{x:low,y:top,width:high-low,height:bottom-top,fill:"transparent",tabindex:i===0?0:-1,role:"button","aria-label":label,class:"chart-hit"});
      hits.push(hit);
      hit.addEventListener("pointerenter",()=>show(i));
      hit.addEventListener("click",()=>show(i));
      hit.addEventListener("focus",()=>show(i));
      hit.addEventListener("blur",hide);
      hit.addEventListener("keydown",e=>{
        if(e.key==="Escape"){hide();return;}
        if(e.key==="Enter"||e.key===" "){e.preventDefault();show(i);return;}
        const next=e.key==="ArrowLeft"?i-1:e.key==="ArrowRight"?i+1:e.key==="Home"?0:e.key==="End"?hits.length-1:i;
        if(!hits[next]||next===i)return;
        e.preventDefault(); hit.setAttribute("tabindex","-1"); hits[next].setAttribute("tabindex","0"); hits[next].focus();
      });
      g.append(hit);
    });
    g.addEventListener("pointerleave",e=>{if(e.pointerType!=="touch"&&!hits.includes(document.activeElement))hide();});
    g.append(marks,tips);
    return g;
  }
  return {make, path, runs};
})();
if (typeof module !== "undefined") module.exports = editorialChart;
