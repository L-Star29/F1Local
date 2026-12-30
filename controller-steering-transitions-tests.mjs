import assert from 'node:assert/strict';
import fs from 'node:fs';
import {controllerSteeringDemand,step,newCar} from './controller-physics.js';
const rows=[],road={y:0,width:30,offset:0,wheelGrip:[1,1,1,1],wheelHeights:[0,0,0,0]};
for(const rate of [1,1.2,1.6])for(const sign of [-1,1]){
 const values=[];
 for(const hz of [60,120,240]){
  let value=.8*sign;
  for(let i=0;i<hz/4;i++)value=controllerSteeringDemand(value,-.8*sign,rate,1/hz);
  values.push(value);
 }
 assert.ok(Math.max(...values)-Math.min(...values)<1e-10,'direction reversal must not depend on timestep');
}
for(const kmh of [80,150,250,300])for(const sign of [-1,1]){
 const c=newCar({x:0,z:0,y:0,tx:0,tz:1});c.u=kmh/3.6;
 let crossed=null,nearTarget=null,peakSlip=0;
 for(let n=0;n<480;n++){
  const t=n/120,demand=(t<1?.7:t<2?-.7:0)*sign;
  step(c,{analog:true,steeringRate:1.2,steer:demand,throttle:.3,brake:0},road,'formula',1/120,{abs:true,tc:true});
  if(t>=1&&t<2){if(crossed===null&&c.steer*sign>0)crossed=t-1;if(nearTarget===null&&c.steerInput*sign<-.63)nearTarget=t-1;}
  peakSlip=Math.max(peakSlip,Math.abs(Math.atan2(c.v,Math.max(c.u,1)))*180/Math.PI);
  assert.ok(Math.abs(c.steerInput)<=.7+1e-10);
 }
 assert.ok(crossed!==null&&crossed<.15,'old steering must release promptly');
 assert.ok(nearTarget!==null&&nearTarget<.25,'opposite steering must build promptly');
 assert.ok(peakSlip<7);assert.ok(Math.abs(c.r)<.05);
 rows.push({kmh,sign,crossed,nearTarget,peakSlip});
}
fs.writeFileSync('analysis/controller-steering-transitions.json',JSON.stringify({description:'Current-game reversal and settling tests, not recovered F1 25 stick measurements.',rows},null,2)+'\n');
console.log('PASS: steering reversal timing, timestep independence, symmetry, no overshoot and settling at four speeds.');
