import assert from 'node:assert/strict';
import {loadRaceWorld} from './race-world.mjs';
import {sample,clamp} from './tracks.js';
import {step,newCar,controllerSteeringRange} from './controller-physics.js';
const world=loadRaceWorld(),track=world.track;
for(const digital of [false,true]){
 const c=newCar(sample(track,8));let road=world.surface(c),previous=road.s,progress=0,off=0,peakSlip=0,time=0;
 for(let n=0;n<120*240&&progress<track.length;n++){
  const look=8+c.u*.4,target=sample(track,road.s+look);let angle=Math.atan2(target.x-c.x,target.z-c.z)-c.yaw;angle=Math.atan2(Math.sin(angle),Math.cos(angle));
  const delta=Math.atan2(7.2*Math.sin(angle),look)*(1+.00015*c.u*c.u),steer=clamp(-delta/controllerSteeringRange(c.u),-1,1);
  let speed=80;for(let d=0;d<200;d+=6){const q=sample(track,road.s+d),corner=Math.min(80,Math.sqrt(14/Math.max(.002,Math.abs(q.curve))));speed=Math.min(speed,Math.sqrt(corner*corner+28*d));}
  const throttle=digital?Number(c.u<speed):clamp((speed-c.u)*.7,0,1),brake=digital?Number(c.u>speed+1.8):clamp((c.u-speed-1)*.4,0,1);
  step(c,{steer,throttle,brake,analog:true,digitalPedals:digital},road,'formula',1/120,{assists:'none'});road=world.surface(c);
  let ds=road.s-previous;if(ds<-track.length/2)ds+=track.length;if(ds>track.length/2)ds-=track.length;progress+=ds;previous=road.s;
  off+=road.wheelsOff===4?1/120:0;peakSlip=Math.max(peakSlip,Math.abs(Math.atan2(c.v,Math.max(c.u,1)))*180/Math.PI);time+=1/120;
 }
 console.log({digital,seconds:time,fourWheelsOff:off,peakSlip,completed:progress>=track.length});
 assert.ok(progress>=track.length);assert.ok(off<.1);assert.ok(peakSlip<12);
}
console.log('PASS: complete Silverstone surface checks with both trigger types. Conservative test driver, not a competitive lap-time benchmark.');
