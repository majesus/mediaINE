const assert = require("node:assert/strict");
const {path,runs} = require("../web/chart.js");
assert.deepEqual(runs([{order:1,value:8},{order:2,value:null},{order:3,value:7},{order:5,value:11},{order:6,value:2}]).map(s=>s.map(p=>p.order)),[[1],[3],[5,6]]);
for (const ys of [[5,5],[0,2,2,9],[7,2,19,4,0],[0,70,71,100],[-9,-5,2,-2], [1,100]]) {
  const d=path(ys.map((v,i)=>[i,v])).split(" C ");
  assert.equal(d.length,ys.length);
  d.slice(1).forEach((command,i)=>{
    const [x0,y0,x1,y1,x2,y2]=command.split(" ").map(Number);
    assert.ok(i<x0&&x0<x1&&x1<x2&&x2===i+1);
    assert.equal(y2,ys[i+1]);
    let prev=ys[i];
    for(let n=1;n<=100;n++){
      const t=n/100,u=1-t;
      const sample=u**3*ys[i]+3*u*u*t*y0+3*u*t*t*y1+t**3*y2;
      assert.ok(sample>=Math.min(ys[i],y2)-1e-10&&sample<=Math.max(ys[i],y2)+1e-10);
      assert.ok((sample-prev)*Math.sign(y2-ys[i])>=-1e-10);
      prev=sample;
    }
  });
}
console.log("PASS: Hermite preserves points, monotonicity and gaps");
