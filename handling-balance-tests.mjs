import {newCar,step as keyboard} from './physics.js';
import {step as pad} from './controller-physics.js';
import {startStint,updateTyres} from './tyre-strategy.js';
import assert from 'node:assert/strict';
const road={width:15,offset:0,y:0,wheelHeights:[0,0,0,0]};
for(const step of [keyboard,pad])for(const wear of [null,0,.5])for(const speed of [30,50,70]){
 const c=newCar({x:0,y:0,z:0,tx:0,tz:1});
 if(wear!==null){
  startStint(c,'medium',8);
  for(const w of c.stint.wheels)w.wear=wear;
  updateTyres(c,0,0,road);
 }
 let peak=0,steady=0,beta=0,rear=0,kick=0,after=0;
 for(let i=0;i<480;i++){
  const steer=i<330?1:0;
  if(i<240)c.u=speed;
  const prev=c.r;
  step(c,{steer,analog:step===pad,steeringRate:1.2,rawSteer:step===pad?steer:null,brake:i>=240&&i<255?1:0,throttle:i>=260?1:0},road,'formula',1/120,{assists:'none',tc:true,abs:true,gears:'auto'});
  if(i<240)peak=Math.max(peak,Math.abs(c.r));
  if(i===239)steady=Math.abs(c.r);
  if(i>=240&&i<330)kick=Math.max(kick,Math.abs(c.r-prev)*120);
  beta=Math.max(beta,Math.abs(Math.atan2(c.v,c.u))*180/Math.PI);
  rear=Math.max(rear,c.rearSlip*180/Math.PI);
  if(i>=370)after=Math.max(after,Math.abs(c.r));
 }
 const label=[step===pad?'pad':'key',wear??'practice',speed+' m/s'].join(' ');
 assert.ok(steady>.48,label+' must retain sustained turning authority');
 assert.ok(peak/steady-1<(step===pad?.41:.24),label+' turn-in overshoot');
 assert.ok(beta<(step===pad?5.1:3.8)&&rear<(step===pad?6.2:4.6),label+' excess sideslip');
 assert.ok(kick<4,label+' abrupt rotation during brake tap or throttle recovery');
 assert.ok(after<.025,label+' residual yaw after releasing steering');
}
console.log('18 turn-in, trail braking and exit checks passed.');
