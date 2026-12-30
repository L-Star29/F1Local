import assert from 'node:assert/strict';
import fs from 'node:fs';
import {AIRace,gridCar} from './data/render-driver/ai-race.js';
import {installRacingLine} from './data/render-driver/ai-line.js';
import {loadRaceWorld} from './race-world.mjs';
import {updateSuspension,vehicles,step,newCar} from './controller-physics.js';
const body={};for(let i=0;i<120;i++)updateSuspension(body,{y:0,wheelHeights:[0,0,0,0]},vehicles.formula,1/120);
assert.equal(body.suspension.roll,0);
for(let i=0;i<120;i++)updateSuspension(body,{y:0,wheelHeights:[0,.12,0,.12]},vehicles.formula,1/120);
assert.ok(body.suspension.roll>.06&&body.suspension.roll<.09);
for(let i=0;i<240;i++)updateSuspension(body,{y:0,wheelHeights:[0,0,0,0]},vehicles.formula,1/120);
assert.ok(Math.abs(body.suspension.roll)<1e-5);
// Load coupling: a raised front-left kerb changes contact force, tyre capacity
// and the resulting yaw, even though controls and surface grip are identical.
{
const input={analog:true,steer:.25,throttle:.7,brake:0};
const flat={y:0,width:20,offset:0,wheelGrip:[1,1,1,1],wheelHeights:[0,0,0,0]};
const a=newCar({x:0,z:0,y:0,tx:0,tz:1}),b=structuredClone(a);a.u=b.u=45;
step(a,input,flat,'formula',1/120);step(b,input,flat,'formula',1/120);
step(a,input,flat,'formula',1/120);step(b,input,{...flat,wheelHeights:[.08,0,0,0]},'formula',1/120);
assert.ok(b.tyres[0].load>a.tyres[0].load+1000);
assert.ok(b.tyres[0].capacity>a.tyres[0].capacity);
assert.ok(Math.abs(a.r-b.r)>1e-4,'kerb forces must affect yaw');
const airborne={};updateSuspension(airborne,flat,vehicles.formula,1/120);
const unloaded=updateSuspension(airborne,{...flat,wheelHeights:[-.3,-.3,-.3,-.3]},vehicles.formula,1/120);
assert.ok(unloaded.every(load=>load===0),'unloaded wheels cannot retain an artificial grip floor');
for(let i=0;i<240;i++){
 step(b,input,flat,'formula',1/120);
 assert.ok(b.tyres.every(t=>Number.isFinite(t.load)&&t.load>=0&&Math.hypot(t.fx,t.fy)<=t.capacity+1e-7));
}
assert.ok(Math.abs(b.suspension.roll)<.001,'body must settle after leaving the kerb');
}
// Constant-speed travel down a plane must not act like damper compression.
for(const velocity of [-2,2]){
 const c={};let error=0;
 for(let n=0;n<600;n++){
  const y=velocity*n/120,slope=velocity/50;
  updateSuspension(c,{y,wheelHeights:[y+slope*vehicles.formula.a,y+slope*vehicles.formula.a,y-slope*vehicles.formula.b,y-slope*vehicles.formula.b]},vehicles.formula,1/120);
  if(n>120)error=Math.max(error,Math.abs(c.y-y));
 }
 assert.ok(error<.025,'world-space slope motion must not create false suspension heave: '+error);
}
const {track,surface}=loadRaceWorld();installRacingLine(track,JSON.parse(fs.readFileSync('data/gb-1948-render-ai-plan.json')));
const race=new AIRace(track,surface,{count:1,difficulty:100,profile:'controller',laps:1}),b=race.bots[0],player=gridCar(track,0,surface);player.x+=1000;
let off=0;for(let i=0;i<120*200&&b.finish===null;i++){race.tick(1/120,i/120,player);if(surface(b.car).wheelsOff===4)off+=1/120;assert.ok(Number.isFinite(b.car.u));}
console.log({finish:b.finish,recoveries:b.recoveries,fourWheelsOff:off});assert.ok(b.finish!==null);assert.equal(b.recoveries,0);assert.equal(off,0);assert.ok(b.finish<110);assert.ok(b.car.suspension,'AI uses controller body response');
console.log('PASS: kerb rise and settling; controller AI completes a clean lap on the shared solver.');

// A small single-wheel mesh step must not produce a disproportionate yaw kick.
// Before digressive damping this case reached 7.20 rad/s² with steady controls.
for(const side of [0,1]){
 const c=newCar({x:0,z:0,y:0,tx:0,tz:1});c.u=45;
 let peak=0,previous=0;
 for(let n=0;n<240;n++){
  const heights=[0,0,0,0];if(n>=120&&n<126)heights[side]=.04;
  step(c,{analog:true,steer:side?.25:-.25,throttle:.5,brake:0},
   {y:0,width:20,offset:0,wheelGrip:[1,1,1,1],wheelHeights:heights},'formula',1/120);
  if(n>=120)peak=Math.max(peak,Math.abs(c.r-previous)*120);previous=c.r;
  assert.ok(c.tyres.every(t=>Math.hypot(t.fx,t.fy)<=t.capacity+1e-7));
 }
 assert.ok(peak<5.5,'small kerb produced excessive yaw kick: '+peak);
}
console.log('PASS: mirrored sharp-kerb cases stay below yaw-impulse limit without adding grip.');

// The small-angle body model must recover from an invalid pose instead of
// rendering a persistent rollover/launch. Normal kerb loads remain tested above.
{
 const c=newCar({x:0,z:0,y:0,tx:0,tz:1});
 const road={y:0,width:20,offset:0,wheelGrip:[1,1,1,1],wheelHeights:[0,0,0,0]};
 updateSuspension(c,road,vehicles.formula,1/120);
 Object.assign(c.suspension,{height:8,pitch:2,roll:-2,heightV:30,pitchV:8,rollV:-8});
 for(let n=0;n<600;n++){
  updateSuspension(c,road,vehicles.formula,1/120);
  assert.ok(Math.abs(c.y)<=.200001&&Math.abs(c.suspension.pitch)<=.120001&&Math.abs(c.suspension.roll)<=.220001);
 }
 assert.ok(Math.abs(c.y)<.001&&Math.abs(c.suspension.roll)<.001);
}
console.log('PASS: invalid sprung-body pose stays within travel stops and settles.');
