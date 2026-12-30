import assert from 'node:assert/strict';
import {startStint,updateTyres,recoverCar,compoundPenalty,pitStep,pitRoad} from './tyre-strategy.js';
import {sample} from './tracks.js';
import {newCar} from './physics.js';
import {loadRaceWorld} from './race-world.mjs';
import {RaceRoom} from './race-core.js';
const dt=1/120;
function roll(id,slip){
 const c={tyres:Array.from({length:4},(_,i)=>({load:3000,fx:1000,fy:3500,slip:i===0?slip:.01}))};
 startStint(c,id,8);
 for(let i=0;i<12000;i++)updateTyres(c,60,dt,{});
 return c;
}
const clean=roll('medium',.01),scrub=roll('medium',.15);
assert.ok(scrub.wear>clean.wear&&scrub.stint.wheels[0].surface>scrub.stint.wheels[1].surface);
assert.ok(roll('soft',.01).wear>clean.wear&&clean.wear>roll('hard',.01).wear);
const used=scrub.wear;
for(let i=0;i<12000;i++)updateTyres(scrub,0,dt,{});
assert.equal(scrub.wear,used);assert.ok(scrub.temp<clean.temp);
assert.equal(recoverCar(scrub,{}).wear,used);
const {track,surface}=loadRaceWorld();
const entry=track.length-929.8;
for(let slot=0;slot<4;slot++){
 const c=newCar(sample(track,entry));c.u=78;
 startStint(c,'medium',8,slot);c.stint.request=true;
 if(slot===0)c.stint.next='medium';
 let frames=0,stationary=0,prev=entry,total=0;
 do{
  const road=surface(c);
  assert.ok(pitStep(c,road,track,2,dt));
  const r=surface(c);
  assert.ok(!r.hit,'barrier contact at '+c.pit?.i);
  const s=pitRoad(c,r).s,ds=s-prev+(s<prev?track.length:0);
  assert.ok(ds>=0&&ds<3,'route discontinuity '+ds+' at '+c.pit?.i);
  total+=ds;prev=s;
  if(c.pit?.timer){stationary++;assert.equal(c.u,0);assert.equal(c.stint.stops,0);}
  if(c.pit?.phase==='Limiter')assert.ok(c.u<=22.23);
  assert.ok(++frames<120*75);
 }while(c.pit);
 assert.equal(c.stint.stops,1);assert.ok(Math.abs(stationary*dt-2.6)<.02);
 assert.equal(compoundPenalty(c),slot===0?30:0);
 assert.ok(surface(c).wheelsOff<4);
 console.log('Box',slot,'seconds',frames*dt,'scoring distance',total);
}
const trial=newCar(sample(track,entry));trial.u=60;
assert.equal(pitStep(trial,surface(trial),track,1,dt),false);
startStint(trial,'soft',3);trial.stint.request=true;
assert.equal(pitStep(trial,surface(trial),track,3,dt),false);
trial.yaw+=Math.PI;assert.equal(pitStep(trial,surface(trial),track,1,dt),false);
trial.yaw-=Math.PI;startStint(trial,'hard',0);trial.stint.request=true;
assert.ok(pitStep(trial,surface(trial),track,7,dt));
const room=new RaceRoom('PIT123',track,surface,8);
const p=room.add('p','Driver','ferrari','soft'),q=room.add('q','Guest','audi');
room.phase='racing';p.connected=q.connected=true;
const input={steer:0,throttle:0,brake:0,seq:1,pitPlan:{round:0,rev:1,next:'hard',request:true,auto:false}};
room.setInput(p,input);assert.equal(p.car.stint.next,'hard');
room.setInput(p,{...input,seq:2,pitPlan:{...input.pitPlan,next:'medium'}});
assert.equal(p.car.stint.next,'hard');
Object.assign(p.car,newCar(sample(track,entry)),{u:75});p.progress=p.previousS=entry;
room.tick(dt);assert.ok(p.car.pit);
room.setInput(p,{...input,seq:3,recover:true});assert.ok(p.car.pit);
for(let n=0;n<120*75&&p.car.pit;n++)room.tick(dt);
assert.equal(p.car.stint.stops,1);assert.equal(p.lap,2);assert.equal(p.penalty,0);
assert.equal(p.car.stint.id,'hard');assert.ok(!p.car.pit);
p.car.stint.wheels[2].wear=.6;room.setInput(p,{...input,seq:4,recover:true});
assert.equal(p.car.stint.wheels[2].wear,.6);
console.log('PASS: tyre work, cooling, four pit boxes, compound rule, server service and recovery');
