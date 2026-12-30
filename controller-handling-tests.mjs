import assert from 'node:assert/strict';
import fs from 'node:fs';
import {step,newCar} from './controller-physics.js';
import {step as keyboardStep} from './physics.js';
import {step as aiStep} from './data/render-driver/physics.js';
import {padInput,usesDigitalPedals} from './driving-profile.js';
const dt=1/120,road={y:0,width:20,offset:0,wheelGrip:[1,1,1,1],wheelHeights:[0,0,0,0]},make=()=>newCar({x:0,z:0,y:0,tx:0,tz:1});
const input={steer:0,throttle:1,brake:0,analog:true};
assert.equal(usesDigitalPedals({id:'Pro Controller (Vendor: 057e Product: 2009)'}),true);
assert.equal(usesDigitalPedals({id:'DualSense Wireless Controller'}),false);
assert.equal(usesDigitalPedals({id:'Pro Controller'},{triggerMode:'analog'}),false);
assert.equal(usesDigitalPedals({id:'Generic'},{triggerMode:'digital'}),true);
assert.equal(padInput({id:'Pro Controller',axes:[0],buttons:[]}).digitalPedals,true);
const report={launch:{},transitions:[]};
for(const [name,fn,digital] of [['controller',step,false],['nintendo',step,true],['keyboard',keyboardStep,true],['AI',aiStep,false]]){
 const c=make(),result={};for(let n=0;n<12/dt;n++){fn(c,{...input,analog:name!=='keyboard',digitalPedals:digital},road,'formula',dt,{assists:'none'});for(const v of [100,200,250])if(c.u*3.6>=v&&!result[v])result[v]=+(n*dt).toFixed(3);}result.distance12s=+c.distance.toFixed(2);report.launch[name]=result;
}
assert.ok(report.launch.controller[200]-report.launch.AI[200]<.15,'automatic gearbox must not lose four tenths to equal-power AI');
assert.ok(report.launch.nintendo[200]-report.launch.keyboard[200]<.2,'digital pedal shaping must preserve competitive launches');
for(const kind of ['lift','brake','kerb','slalom','coast-after-braking'])for(const speed of [20,40,60,80])for(const steer of [.2,.4,.6])for(const digital of [true,false]){
 const c=make();c.u=speed;let maxSlip=0,maxYaw=0;
 for(let n=0;n<6/dt;n++){
  const t=n*dt,contact={...road,wheelHeights:kind==='kerb'&&t>1&&t<1.4?[0,.08,0,.08]:[0,0,0,0],wheelGrip:kind==='kerb'&&t>1&&t<1.4?[1,.8,1,.8]:[1,1,1,1]};
  let str=t<.4?0:t>3?0:steer;if(kind==='slalom')str=t>.4&&t<3?Math.sin((t-.4)*4)*steer:0;
  const throttle=kind==='coast-after-braking'&&t>2||kind==='lift'&&t>1.5&&t<2?0:1;
  const brake=kind==='brake'&&t>1.5&&t<1.8||kind==='coast-after-braking'&&t>2&&t<2.3?1:0;
  step(c,{steer:str,throttle,brake,analog:true,steeringRate:1.2,digitalPedals:digital},contact,'formula',dt,{assists:'none'});
  assert.ok([c.u,c.v,c.r,c.x,c.z].every(Number.isFinite));
  maxSlip=Math.max(maxSlip,Math.abs(Math.atan2(c.v,Math.max(c.u,1)))*180/Math.PI);maxYaw=Math.max(maxYaw,Math.abs(c.r));
  for(const tyre of c.tyres)assert.ok(Math.hypot(tyre.fx,tyre.fy)<=tyre.capacity*1.00001,'grip must obey combined force budget');
 }
 assert.ok(maxSlip<12,kind+' developed runaway sideslip at '+speed+' m/s');
 assert.ok(Math.abs(c.r)<.1,'must settle after releasing steering');
 report.transitions.push({kind,speed,steer,digital,maxSlip:+maxSlip.toFixed(2),maxYaw:+maxYaw.toFixed(3)});
}
// Reproduce the exact sustained steering, brake-and-lift sequence from diagnosis.
for(const speed of [40,60,80]){const c=make();c.u=speed;let peak=0;for(let n=0;n<480;n++){const t=n*dt;step(c,{steer:t<.4?0:.6,throttle:t<2?1:0,brake:t>2&&t<2.3?1:0,analog:true},road,'formula',dt,{assists:'none'});peak=Math.max(peak,Math.abs(Math.atan2(c.v,Math.max(c.u,1)))*180/Math.PI);}assert.ok(peak<10,'reproduced spin not fixed');}
fs.writeFileSync('analysis/controller-handling-report.json',JSON.stringify(report,null,2));
console.log(JSON.stringify(report.launch,null,2));console.log('PASS:',report.transitions.length,'steering, brake, lift and split-surface cases; no runaway spins, forces remain within tyre capacity.');
