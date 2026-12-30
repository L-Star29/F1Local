import assert from 'node:assert/strict';
import {newCar,step,vehicles,keyboardSteeringRange as playerRange} from './physics.js';
import {step as aiStep,keyboardSteeringRange} from './data/render-driver/physics.js';
import {RaceRoom} from './race-core.js';
import {loadRaceWorld} from './race-world.mjs';
const dt=1/120,settings={assists:'none',gears:'auto',abs:true,tc:true};
const flat={y:0,width:20,offset:0,wheelGrip:[1,1,1,1],wheelHeights:[0,0,0,0]};
const make=()=>newCar({x:0,z:0,y:0,tx:0,tz:1});
// A kerb changes the physical contact forces and yaw, not only the rendering.
const a=make(),b=make();a.u=b.u=45;
const controls={analog:false,steer:1,throttle:.7,brake:0};
for(let i=0;i<30;i++){step(a,controls,flat,'formula',dt,settings);step(b,controls,flat,'formula',dt,settings);}
step(a,controls,flat,'formula',dt,settings);
step(b,controls,{...flat,wheelHeights:[.08,0,0,0]},'formula',dt,settings);
assert.ok(b.tyres[0].load>a.tyres[0].load+1000);
assert.ok(Math.abs(a.r-b.r)>1e-4);
for(let i=0;i<600;i++){
 step(b,{steer:0,throttle:1,brake:0},flat,'formula',dt,settings);
 assert.equal(b.gear,1,'keyboard automatic must not introduce gearshift interruptions');
 assert.ok(b.tyres.every(t=>Number.isFinite(t.load)&&t.load>=0&&Math.hypot(t.fx,t.fy)<=t.capacity+1e-7));
}
assert.ok(Math.abs(b.suspension.roll)<.001,'body settles after the kerb');
// Verify parity without overriding the player's steering limit.
const human=make(),ai=make();human.u=ai.u=30;
for(let n=0;n<360;n++){
 const input={analog:true,steer:Math.sin(n/80)*.3,throttle:n<240?.8:0,brake:n>=240?.6:0};
 assert.equal(keyboardSteeringRange(human.u,vehicles.formula),playerRange(human.u,vehicles.formula));
 step(human,input,flat,'formula',dt,settings);
 aiStep(ai,input,flat,'formula',dt,settings);
 for(const key of ['x','z','u','v','r','yaw'])assert.ok(Math.abs(human[key]-ai[key])<1e-10,key);
}
// The hosted server and local keyboard simulation agree on actual mesh surfaces.
const world=loadRaceWorld(),room=new RaceRoom('KEY001',world.track,world.surface,1);
const driver=room.add('k','Keyboard','ferrari');driver.connected=true;room.phase='racing';
driver.launch={released:true,reaction:0,held:false};const offline=structuredClone(driver.car);
for(let n=0;n<240;n++){
 const input={seq:n,steer:0,throttle:n<180?1:0,brake:n>=180?1:0,analog:false,profile:'keyboard',tc:true,abs:true};
 room.setInput(driver,input);room.tick(dt);
 step(offline,input,world.surface(offline),'formula',dt,{...settings,aeroFlow:driver.car.aeroFlow});
 for(const key of ['x','z','u','v','r','yaw'])assert.ok(Math.abs(offline[key]-driver.car[key])<1e-8,key);
}
console.log('PASS: keyboard physical suspension, tyre budgets, smooth automatic drive, AI chassis parity and server/local parity.');
