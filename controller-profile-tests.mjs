import assert from 'node:assert/strict';
import {step,newCar,controllerSteeringRange,formulaLateralForce,vehicles} from './controller-physics.js';
import {padInput,calibrateAxis} from './driving-profile.js';
import {step as keyboardStep} from './physics.js';
const road={y:0,width:20,offset:0,wheelGrip:[1,1,1,1]};
const input={steer:0,throttle:1,brake:0,analog:true};
const make=()=>newCar({x:0,z:0,y:0,tx:0,tz:1});
assert.equal(calibrateAxis(.03),0);assert.equal(calibrateAxis(1),1);assert.equal(calibrateAxis(-1),-1);
assert.equal(padInput(null).throttle,0);
const pad={axes:[.5],buttons:Array.from({length:8},(_,i)=>({value:i===7?.37:0}))};
assert.equal(padInput(pad).throttle,.37);assert.ok(padInput(pad).steer>0&&padInput(pad).steer<.5);
let c=make(),gears=new Set();for(let n=0;n<3600;n++){step(c,input,road,'formula',1/120,{assists:'none'});gears.add(c.gear);assert.ok(Number.isFinite(c.u)&&Number.isFinite(c.r));}
assert.ok(gears.size>=6);assert.ok(c.u*3.6>280&&c.u*3.6<380);
console.log('Controller straight',Math.round(c.u*3.6),'km/h; gears', [...gears]);
const brakeStart=c.distance;for(let n=0;n<1000&&c.u>1;n++)step(c,{...input,throttle:0,brake:1},road,'formula',1/120,{assists:'none'});
assert.ok(c.u<1);console.log('Stopping distance',Math.round(c.distance-brakeStart),'m');
assert.ok(controllerSteeringRange(5)>controllerSteeringRange(40));assert.ok(controllerSteeringRange(40)>controllerSteeringRange(80));
for(const steer of [-.3,.3]){const t=make();t.u=45;for(let n=0;n<120;n++)step(t,{...input,throttle:.3,steer},road,'formula',1/120,{assists:'none'});assert.ok(t.r*steer<0);assert.ok(Math.abs(t.r)<2);}
let a=make(),b=make();for(let n=0;n<120;n++){step(a,{...input,digitalPedals:true},road,'formula',1/120,{assists:'none'});step(b,input,road,'formula',1/120,{assists:'none'});if(n===0)assert.ok(a.throttle<b.throttle);}
let k=make();for(let n=0;n<300;n++)keyboardStep(k,{...input,analog:false},road,'formula',1/120,{assists:'none'});assert.equal(k.gear,1);
console.log('Controller input, steering, gearbox, braking and keyboard isolation passed.');
import {RaceRoom} from './race-core.js';
import {loadRaceWorld} from './race-world.mjs';
const world=loadRaceWorld(),room=new RaceRoom('CTRL01',world.track,world.surface,1);
const driver=room.add('c','Controller','ferrari');driver.connected=true;room.phase='racing';room.startAt=0;driver.launch={released:true,reaction:0,held:false};
const offline=structuredClone(driver.car);
for(let n=0;n<240;n++){
 const controls={seq:n,steer:.05,throttle:.6,brake:0,analog:true,profile:'controller',digitalPedals:false,steeringRate:1.2,tc:true,abs:true};
 room.setInput(driver,controls);room.tick(1/120);
 step(offline,controls,world.surface(offline),'formula',1/120,{assists:'none',gears:'auto',tc:true,abs:true,aeroFlow:driver.car.aeroFlow});
 assert.ok(Math.abs(offline.u-driver.car.u)<1e-8);assert.ok(Math.abs(offline.x-driver.car.x)<1e-8);
}
for(const abs of [true,false]){const t=make();t.u=50;step(t,{...input,throttle:0,brake:1},road,'formula',.1,{assists:'none',abs});assert.equal(t.locked,!abs);}
console.log('Controller server/client parity and ABS settings passed.');
import {controllerFeedback} from './driving-profile.js';
assert.deepEqual(controllerFeedback({u:0,frontSlip:1,rearSlip:1,locked:true}),{strongMagnitude:0,weakMagnitude:0});
assert.deepEqual(controllerFeedback({u:40,frontSlip:1,rearSlip:1},0),{strongMagnitude:0,weakMagnitude:0});
assert.ok(controllerFeedback({u:40,frontSlip:.12,rearSlip:.01}).weakMagnitude>0);
assert.ok(controllerFeedback({u:40,frontSlip:.01,rearSlip:.12}).strongMagnitude>0);
const recover=make();recover.u=50;
for(let i=0;i<30&&!recover.brakeSlip?.some(v=>v>0);i++)step(recover,{...input,throttle:0,brake:1,steer:.2},road,'formula',1/120,{assists:'none',abs:false});
assert.ok(recover.brakeSlip.some(v=>v>0&&v<.7),'brake lock must build progressively');
for(let i=0;i<30;i++)step(recover,{...input,throttle:0,brake:1,steer:.2},road,'formula',1/120,{assists:'none',abs:false});
assert.ok(recover.locked);
for(let i=0;i<50;i++)step(recover,{...input,throttle:0,brake:.05,steer:.2},road,'formula',1/120,{assists:'none',abs:false});
assert.ok(recover.brakeSlip.every(v=>v<.01));assert.ok(!recover.locked);
console.log('Progressive lock/release recovery and bounded tyre-feedback signals passed.');

// Response calibration changes transient steering, never tyre grip or maximum lock.
assert.equal(padInput(pad).steeringRate,1.2);
assert.equal(padInput(pad,{steeringRate:99}).steeringRate,1.6);
assert.equal(calibrateAxis(.8,.06,.25,.2),1);
assert.equal(calibrateAxis(-.8,.06,.25,.2),-1);
for(let i=0;i<=100;i++){
 const x=i/100;assert.ok(Number.isFinite(calibrateAxis(x,1,2,1)));
 assert.ok(calibrateAxis(x,.06,.25,.1)>=calibrateAxis(x,.06,.25,0));
}
const response=[];
for(const rate of [1,1.2,1.6]){
 const car=make();car.u=35;let reached=null;
 for(let i=0;i<120;i++){
  step(car,{...input,throttle:0,steer:1,steeringRate:rate},road,'formula',1/120,{assists:'none',steeringRange:.12});
  if(reached===null&&Math.abs(car.steer)>=.108)reached=(i+1)/120;
 }
 assert.ok(Math.abs(car.steer+.12)<1e-8);
 response.push(reached);
}
assert.ok(response[1]<response[0]&&response[2]<response[1]);
console.log('Steering time to 90% lock at 100/120/160% rate:',response);

assert.ok(calibrateAxis(.5)>.43&&calibrateAxis(.5)<.44,'default half-stick should give a more direct response');
assert.ok(calibrateAxis(.5,.06,.10)>calibrateAxis(.5,.06,.25));
let previous=0;for(let i=0;i<=1000;i++){
 const value=calibrateAxis(i/1000);assert.ok(value>=previous&&value-previous<.002);previous=value;
 assert.ok(Math.abs(value+calibrateAxis(-i/1000))<1e-10,'left/right symmetry');
}

// ABS must respect the lateral force already demanded during a loaded turn.
{
 const c=make();c.u=60;c.v=6;c.brake=1;
 step(c,{...input,throttle:0,steer:.2,brake:1},road,'formula',1/120,{abs:true,tc:true});
 assert.ok(c.abs&&c.ax<0);
 for(let i=0;i<4;i++){
  const tyre=c.tyres[i],expected=formulaLateralForce(tyre.slip,tyre.capacity,vehicles.formula.peak*(i<2?1.04:.96),vehicles.formula.slide);
  assert.ok(Math.abs(tyre.fy-expected)<tyre.capacity*.005,'ABS must not unnecessarily take away loaded-corner lateral force');
 }
}
