import fs from 'node:fs';
import assert from 'node:assert/strict';
import {step,newCar} from './controller-physics.js';
const dt=1/120,road={y:0,width:30,offset:0,wheelGrip:[1,1,1,1],wheelHeights:[0,0,0,0]};
const make=speed=>Object.assign(newCar({x:0,z:0,y:0,tx:0,tz:1}),{u:speed/3.6});
const report={description:'Current-game controlled tests, not F1 25 reference telemetry.',brakeTurn:[],acceleration:[],stopping:[]};
for(const digital of [false,true])for(const kmh of [150,220,280])for(const steer of [.35,.7])for(const tap of [.08,.16,.3]){
 const c=make(kmh);let maxSlip=0,peakYawAcceleration=0,previousYaw=0,absSeconds=0;
 for(let n=0;n<480;n++){
  const t=n*dt,brake=t>=1.5&&t<1.5+tap?1:0;
  step(c,{analog:true,digitalPedals:digital,steeringRate:1.2,steer:t<3?steer:0,throttle:t<1.5?.6:0,brake},road,'formula',dt,{abs:true,tc:true});
  if(t>=1.5){maxSlip=Math.max(maxSlip,Math.abs(Math.atan2(c.v,Math.max(c.u,1)))*180/Math.PI);peakYawAcceleration=Math.max(peakYawAcceleration,Math.abs(c.r-previousYaw)/dt);if(c.abs)absSeconds+=dt;}
  previousYaw=c.r;assert.ok(!c.locked);assert.ok([c.u,c.v,c.r].every(Number.isFinite));
 }
 assert.ok(maxSlip<6);assert.ok(Math.abs(c.r)<.1,'steering release must settle');
 report.brakeTurn.push({digital,kmh,steer,tap,maxSlip,peakYawAcceleration,absSeconds,finalYawRate:c.r});
}
for(const digital of [false,true]){
 const c=make(0),milestones={};for(let n=0;n<1440;n++){
  step(c,{analog:true,digitalPedals:digital,steer:0,throttle:1,brake:0},road,'formula',dt,{tc:true,abs:true});
  for(const kmh of [100,200,250])if(c.u*3.6>=kmh&&milestones[kmh]===undefined)milestones[kmh]=(n+1)*dt;
 }
 report.acceleration.push({digital,secondsToKmh:milestones});
 for(const kmh of [100,200,300]){
  const c=make(kmh);let time=0;while(c.u>1/3.6&&time<15){step(c,{analog:true,digitalPedals:digital,steer:0,throttle:0,brake:1},road,'formula',dt,{tc:true,abs:true});time+=dt;assert.ok(!c.locked);}
  report.stopping.push({digital,fromKmh:kmh,toKmh:c.u*3.6,seconds:time,metres:c.distance});
 }
}
fs.writeFileSync('analysis/controller-transient-reference.json',JSON.stringify(report,null,2));
console.log('PASS: 36 brake-turn pulses, two trigger launch profiles and six ABS stops. Report saved.');
