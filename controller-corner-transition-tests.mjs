import fs from 'node:fs';
import assert from 'node:assert/strict';
import {step,newCar} from './controller-physics.js';
const dt=1/120,road={y:0,width:30,offset:0,wheelGrip:[1,1,1,1],wheelHeights:[0,0,0,0]};
const rows=[];
for(const digital of [false,true])for(const speed of [100,150,250])for(const sign of [-1,1]){
 const c=newCar({x:0,z:0,y:0,tx:0,tz:1});c.u=speed/3.6;
 let peakSlip=0,peakYawChange=0,previousYaw=0,exitStart=0,exitEnd=0,minTorque=Infinity,maxTorque=0;
 for(let n=0;n<600;n++){
  const t=n*dt;
  const demand=t<3.5?.65:Math.max(0,.65-(t-3.5)*.65);
  const input={analog:true,digitalPedals:digital,steeringRate:1.2,steer:sign*demand,throttle:t<1?.3:t<1.5?0:1,brake:t>=1&&t<1.5?.65:0};
  step(c,input,road,'formula',dt,{tc:true,abs:true});
  assert.ok([c.u,c.v,c.r,c.ax].every(Number.isFinite));assert.ok(!c.locked);
  for(const tyre of c.tyres)assert.ok(Math.hypot(tyre.fx,tyre.fy)<=tyre.capacity+1e-6,'combined tyre force exceeds grip');
  peakSlip=Math.max(peakSlip,Math.abs(Math.atan2(c.v,Math.max(c.u,1)))*180/Math.PI);
  peakYawChange=Math.max(peakYawChange,Math.abs(c.r-previousYaw)/dt);previousYaw=c.r;
  if(n===180)exitStart=c.u*3.6;
  if(n===420)exitEnd=c.u*3.6;
  if(t>=1.5&&t<3.5){minTorque=Math.min(minTorque,c.driveForce);maxTorque=Math.max(maxTorque,c.driveForce);}
 }
 assert.ok(peakSlip<7,'brake/throttle transition must not cause a large slide');
 assert.ok(Math.abs(c.r)<.15,'yaw must settle after steering release');
 rows.push({digital,speed,sign,peakSlip,peakYawChange,exitStart,exitEnd,minTorque,maxTorque});
}
const dest=process.argv[2]||'analysis/controller-corner-transitions.json';
fs.writeFileSync(dest,JSON.stringify({description:'Controlled manoeuvres inspired by visible F1 25 brake/throttle overlap; not recovered video stick inputs.',rows},null,2)+'\n');
console.log('PASS: 12 mirrored analog/digital corner transitions; friction capacity, ABS, slip and steering-release stability.');
