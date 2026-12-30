import fs from 'node:fs';
import assert from 'node:assert/strict';
import {newCar,step} from './physics.js';
const results=[];
for(const speed of [25,45,70])for(const event of ['steady','brake-tap','kerb']){
 const c=newCar({x:0,y:0,z:0,tx:0,tz:1});c.u=speed;
 let peakBeta=0,peakRear=0,peakYawAcceleration=0,previousR=0;
 for(let n=0;n<360;n++){
  const heights=[0,0,0,0];if(event==='kerb'&&n>=120&&n<126)heights[0]=.04;
  step(c,{steer:n<240?1:0,throttle:1,brake:event==='brake-tap'&&n>=120&&n<135?1:0},
   {y:0,width:20,offset:0,wheelGrip:[1,1,1,1],wheelHeights:heights},'formula',1/120,{assists:'none',gears:'auto',abs:true,tc:true});
  if(n>=100&&n<240){peakBeta=Math.max(peakBeta,Math.abs(Math.atan2(c.v,c.u))*180/Math.PI);peakRear=Math.max(peakRear,c.rearSlip*180/Math.PI);peakYawAcceleration=Math.max(peakYawAcceleration,Math.abs(c.r-previousR)*120);}
  previousR=c.r;
  assert.ok(c.tyres.every(t=>Math.hypot(t.fx,t.fy)<=t.capacity+1e-6));
  assert.equal(c.locked,false);
 }
 const settledSlip=Math.abs(Math.atan2(c.v,c.u))*180/Math.PI;
 assert.ok(settledSlip<.1,'lateral motion settles after releasing steering');
 results.push({speed,event,peakBeta,peakRear,peakYawAcceleration,settledSlip});
}
if(!process.env.SLIP_REPORT){
 const baseline=JSON.parse(fs.readFileSync('analysis/keyboard-slip-before.json'));
 for(const result of results){
  const old=baseline.find(b=>b.speed===result.speed&&b.event===result.event);
  assert.ok(result.peakBeta<old.peakBeta*.98,'less body sideslip in '+result.event+' at '+result.speed);
  assert.ok(result.peakRear<old.peakRear,'less rear tyre slip');
  assert.ok(result.peakYawAcceleration<=old.peakYawAcceleration*1.05,'no material increase in transient yaw kick');
 }
}
fs.writeFileSync(process.env.SLIP_REPORT||'analysis/keyboard-slip-current.json',JSON.stringify(results,null,2));
console.log(JSON.stringify(results));
