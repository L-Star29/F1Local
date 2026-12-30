import fs from 'node:fs';
import assert from 'node:assert/strict';
import {step,newCar} from './controller-physics.js';
import {padInput} from './driving-profile.js';
const rows=[],dt=1/120,road={y:0,width:30,offset:0,wheelGrip:[1,1,1,1],wheelHeights:[0,0,0,0]};
// Fixed-speed laboratory sweep: longitudinal speed is held externally here,
// never in game physics. It separates steering response from acceleration.
for(const kmh of [50,100,150,200,250,300])for(const stick of [.25,.5,.75,1]){
 const c=newCar({x:0,z:0,y:0,tx:0,tz:1});c.u=kmh/3.6;
 const controls=padInput({axes:[stick],buttons:[]},{deadzone:.06,linearity:.10,steeringRate:1.2});
 let firstYaw=null;
 for(let n=0;n<360;n++){
  c.u=kmh/3.6;step(c,controls,road,'formula',dt,{abs:true,tc:true});
  if(firstYaw===null&&Math.abs(c.r)>.02)firstYaw=(n+1)*dt;
  assert.ok([c.r,c.v,c.steer].every(Number.isFinite));
 }
 rows.push({speedKmh:kmh,rawStick:stick,calibratedDemand:controls.steer,wheelAngleDegrees:c.steer*180/Math.PI,yawDegreesPerSecond:c.r*180/Math.PI,turnRadiusMetres:Math.hypot(c.u,c.v)/Math.abs(c.r),bodySlipDegrees:Math.atan2(c.v,c.u)*180/Math.PI,initialYawResponseSeconds:firstYaw});
}
fs.writeFileSync('analysis/controller-steering-reference.json',JSON.stringify({description:'Current game benchmark, not measured F1 25 telemetry. Constant speed on flat tarmac, ABS/TC enabled.',settings:{deadzone:.06,linearity:.10,steeringRate:1.2},rows},null,2));
console.log('Recorded 24 fixed-speed/stick steering responses for future reference comparison.');
