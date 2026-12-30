import assert from 'node:assert/strict';
import {SurfaceGrid} from './surface.js';
import {tyreContact} from './tyre-contact.js';
import {step,newCar} from './controller-physics.js';
import {loadRaceWorld} from './race-world.mjs';
import {sample} from './tracks.js';
const empty=new SurfaceGrid([]);
function patch(material,detailed=true){
 const ground=new SurfaceGrid([{positions:[-2,0,-2,2,0,-2,0,0,2],indices:[0,1,2],material}]);
 return tyreContact(empty,empty,ground,0,0,0,0,detailed);
}
const grass=patch('grass.001'),gravel=patch('sand_new.001'),road=patch('asph_pitlane');
assert.ok(grass.grip<gravel.grip&&gravel.grip<road.grip);
assert.ok(gravel.drag>grass.drag&&grass.drag>road.drag);
assert.ok(Math.abs(grass.grip-patch('grass.001',false).grip)<1e-10);
const flat={grip:1,drag:0},make=()=>({...newCar({x:0,y:0,z:0,tx:0,tz:1}),u:50,gear:5});
function run(c,patches,frames,controls={},settings={}){
 const surface={y:0,offset:0,width:14,wheelHeights:[0,0,0,0],wheelGrip:patches.map(p=>p.grip),wheelDrag:patches.map(p=>p.drag)};
 for(let n=0;n<frames;n++){
  step(c,{analog:true,throttle:0,brake:0,steer:0,...controls},surface,'formula',1/120,{abs:true,tc:true,...settings});
  for(const t of c.tyres)assert.ok(Math.hypot(t.fx,t.fy)<=t.capacity+1e-6);
 }
 return c;
}
const all=p=>Array(4).fill(p),clean=all(flat);
const coast=[flat,grass,gravel].map(p=>run(make(),all(p),120).u*3.6);
assert.ok(coast[0]>coast[1]&&coast[1]>coast[2]+5);
for(const inputProfile of ['keyboard','controller']){
 const a=run(make(),[grass,flat,grass,flat],45,{}, {inputProfile});
 const b=run(make(),[flat,grass,flat,grass],45,{}, {inputProfile});
 assert.ok(Math.abs(a.r)>.001&&Math.abs(a.r+b.r)<1e-8);
 assert.ok(a.pickup[0]>0&&a.pickup[1]===0);
 run(a,clean,360,{}, {inputProfile});
 assert.ok(a.wheelGrips[0]>.99&&Math.abs(a.r)<.01);
}
const slip=c=>Math.abs(Math.atan2(c.v,c.u));
const dry=run(make(),clean,60,{steer:.55,throttle:.6});
const rear=run(make(),[flat,flat,grass,flat],60,{steer:.55,throttle:.6});
assert.ok(slip(rear)>slip(dry),'loaded rear tyre on grass must disturb cornering');
const wake=run(make(),clean,1,{}, {aeroFlow:{load:.915,wake:1}});
const normal=run(make(),clean,1);
assert.ok(wake.aeroLoad<normal.aeroLoad&&wake.aeroBalance<normal.aeroBalance);
normal.suspension.wheelTravel.fill(.08);
assert.ok(run(normal,clean,1).aeroLoad<wake.aeroLoad);
const slide=run({...make(),v:13},clean,12);
assert.ok(slide.slideLoss.some(v=>v>.01));
run(slide,clean,480);
assert.ok(slide.slideLoss.every(v=>v<.001));
const {track,surface}=loadRaceWorld();
const types=new Set();
for(let s=0;s<track.length&&types.size<2;s+=10){
 const q=sample(track,s);
 for(const d of [-20,-12,12,20]){
  const r=surface({...newCar(q),x:q.x+d*q.nx,z:q.z+d*q.nz},{contact:false});
  for(const drag of r.wheelDrag)if(drag)types.add(drag);
 }
}
for(const p of [grass,gravel])assert.ok([...types].some(v=>Math.abs(v-p.drag)<1e-10));
console.log({coastKmh:coast,bodySlipDegrees:[dry,rear].map(c=>slip(c)*180/Math.PI),types});
