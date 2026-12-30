import {clamp} from './tracks.js';

// Shared Formula chassis and tyre solver. Original coefficients, not proprietary F1 25 physics.
// Keyboard adapters retain their own rack mapping and smooth automatic power delivery.
export const vehicles={
 formula:{mass:800,inertia:1320,a:1.94,b:1.66,track:1.62,cg:.30,mu:1.72,loadSensitivity:.10,
  aero:2.8,aeroFront:.45,drag:.91,power:735000,drive:26000,brakes:32000,bias:.57,
  peak:.085,slide:.95,rollFront:.55,frontDrive:0,steerLock:.57,
  gears:[0,14.7,11.6,9.5,8.0,6.95,6.15,5.55,5.0],redline:13000,idle:3800},
 rally:{mass:1250,inertia:1850,a:1.20,b:1.40,track:1.55,cg:.52,mu:1.10,loadSensitivity:.08,
  aero:.22,aeroFront:.48,drag:.65,power:235000,drive:11000,brakes:18500,bias:.61,
  peak:.14,slide:.88,rollFront:.53,frontDrive:.43,steerLock:.62,
  gears:[0,14,10,7.8,6.3,5.3,4.5],redline:7600,idle:1800}
};

// Body axes: u=forward, v=LEFT, r/yaw=LEFT positive (Three.js +Y).
// With nose along +Z, the driver's right is -X. Input +1 means RIGHT.
export function bodyToWorld(yaw,u,v=0){return {x:Math.sin(yaw)*u+Math.cos(yaw)*v,z:Math.cos(yaw)*u-Math.sin(yaw)*v};}
export function newCar(p){return {x:p.x,z:p.z,y:p.y,yaw:Math.atan2(p.tx,p.tz),u:0,v:0,r:0,
 steer:0,steerInput:0,throttle:0,brake:0,gear:1,rpm:3800,temp:85,wear:0,
 ax:0,ay:0,loadAx:0,loadAy:0,slip:0,frontSlip:0,rearSlip:0,shift:0,distance:0,
 locked:false,wheelspin:false,off:false,tc:false,tcRecovery:1,abs:false,tyres:[]};}
const approach=(value,target,rate,dt)=>value+(target-value)*(1-Math.exp(-rate*dt));
const smooth=(a,b,x)=>{let t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
export function tyreCapacity(load,p,grip=1){return p.mu*grip*load*Math.pow(Math.max(load,100)/2000,-p.loadSensitivity);}
export function lateralForce(alpha,capacity,peak,slide){
 let t=Math.abs(alpha)/peak;
 let f=t<=1?Math.sin(t*Math.PI/2):slide+(1-slide)*Math.exp(-(t-1)*.7);
 return Math.sign(alpha)*capacity*f;
}
export function steeringLimit(speed,p,assisted=true){
 const load=(p.mass*9.81+p.aero*speed*speed)/4;
 const accel=4*tyreCapacity(load,p)/p.mass;
 return Math.min(p.steerLock,Math.atan((p.a+p.b)*accel*(assisted?.86:1.05)/Math.max(speed*speed,1))+p.peak*(assisted?.025:.20));
}
// Broad peak and gentle post-peak falloff: exceeding optimum slip must not
// remove a quarter of rear grip before a controller driver can react.
export function formulaLateralForce(alpha,capacity,peak,slide=.95){
 const slip=Math.abs(alpha)/peak;
 const build=Math.tanh(slip*1.65);
 const fall=1-(1-slide)*smooth(1.5,4,slip);
 return Math.sign(alpha)*capacity*build*fall;
}
const ramp=(v,target,rate,dt)=>v+clamp(target-v,-rate*dt,rate*dt);
export function controllerSteeringDemand(value,target,rate,dt){
 // A direction change first releases the old lock, then applies the new lock.
 // Consume the time spent reaching centre so crossing zero is independent of
 // frame size and does not make an opposite-direction correction sluggish.
 if(value*target<0){
  const centreTime=Math.abs(value)/(8*rate);
  if(dt<=centreTime)return ramp(value,0,8*rate,dt);
  return ramp(0,target,4.5*rate,dt-centreTime);
 }
 return ramp(value,target,(Math.abs(target)<Math.abs(value)?8:4.5)*rate,dt);
}
export function controllerSteeringRange(speed,p=vehicles.formula){
 // Speed-sensitive rack travel; no racing-line, opponent or steering correction.
 return Math.min(p.steerLock,.025+.54/(1+(speed/15)**1.8));
}
// Sprung-body heave, pitch and roll, with four independent spring/damper
// contacts. Quasi-static acceleration/aero loads are supplied once; suspension
// adds terrain transients rather than counting longitudinal transfer twice.
export function updateSuspension(c,road,p,dt,baseLoads){
 const wb=p.a+p.b;
 baseLoads??=[p.mass*9.81*p.b/wb/2,p.mass*9.81*p.b/wb/2,p.mass*9.81*p.a/wb/2,p.mass*9.81*p.a/wb/2];
 if(!road.wheelHeights||road.wheelHeights.length!==4){c.y=road.y;return baseLoads;}
 const h=road.wheelHeights.map(v=>Number.isFinite(v)&&Math.abs(v-road.y)<.45?v:road.y);
 const front=(h[0]+h[1])/2,rear=(h[2]+h[3])/2;
 c.suspension??={height:(front*p.b+rear*p.a)/wb,pitch:(front-rear)/wb,roll:(h[1]+h[3]-h[0]-h[2])/(2*p.track),heightV:0,pitchV:0,rollV:0,wheelTravel:[0,0,0,0]};
 const q=c.suspension,loads=[0,0,0,0],spring=42000,damper=2150;
 // Damp relative wheel/body motion. World-space vertical velocity on a slope
 // is not suspension compression and must not push the body off the road.
 const groundV=h.map((height,i)=>q.previousHeights?clamp((height-q.previousHeights[i])/Math.max(dt,.001),-6,6):0);
 // On spawn the car already travels along the road. Seed its vertical
 // speed from the first coherent set of wheel samples, excluding steps.
 if(q.previousHeights&&!q.started){
  q.started=true;
  if(Math.max(...groundV)-Math.min(...groundV)<.1&&Math.abs(groundV[0])<5)
   q.heightV=groundV.reduce((a,b)=>a+b,0)/4;
 }
 q.previousHeights=h;
 // Substeps keep sharp mesh edges stable without filtering away their load.
 const steps=Math.max(1,Math.ceil(dt*240)),ds=dt/steps;
 for(let n=0;n<steps;n++){
  let force=0,pitchTorque=0,rollTorque=0;
  for(let i=0;i<4;i++){
   const x=i%2?p.track/2:-p.track/2,z=i<2?p.a:-p.b;
   // Evaluate each spring along the same ramp as its damper.
   const travel=h[i]-groundV[i]*(dt-(n+.5)*ds)-q.height-q.pitch*z-q.roll*x;
   const velocity=q.heightV+q.pitchV*z+q.rollV*x-groundV[i];
   // No tensile tyre force. At droop the wheel can unload completely.
   const bumpStop=Math.max(0,travel-.075)*90000;
   // Digressive high-speed damping avoids treating a sharp mesh/kerb edge
   // as an unlimited impulse. Spring and bump-stop loads still reach the tyres.
   // Control slow body oscillations firmly, but let the wheel move over
   // sharp edges without transferring the whole impulse to the chassis.
   const knee=.5,blowOff=.42;
   const dampingForce=damper*Math.sign(velocity)*(Math.min(Math.abs(velocity),knee)+blowOff*Math.tanh(Math.max(0,Math.abs(velocity)-knee)/blowOff));
   loads[i]=Math.max(0,baseLoads[i]+spring*travel-dampingForce+bumpStop);
   const excess=loads[i]-baseLoads[i];force+=excess;pitchTorque+=excess*z;rollTorque+=excess*x;

  }
  q.heightV+=force/p.mass*ds;q.pitchV+=pitchTorque/(p.mass*2.1)*ds;q.rollV+=rollTorque/(p.mass*.45)*ds;
  q.height+=q.heightV*ds;q.pitch+=q.pitchV*ds;q.roll+=q.rollV*ds;
 }
 // This is a small-angle suspension model, not a rollover solver. Enforce
 // its travel envelope and remove outward velocity at a stop, rather than
 // allowing an invalid body state to keep launching the car/camera.
 const planeHeight=(front*p.b+rear*p.a)/wb,planePitch=(front-rear)/wb,planeRoll=(h[1]+h[3]-h[0]-h[2])/(2*p.track);
 for(const [key,velocity,centre,travel,absolute] of [['height','heightV',planeHeight,.20,Infinity],['pitch','pitchV',planePitch,.12,.35],['roll','rollV',planeRoll,.22,.45]]){
  const low=Math.max(centre-travel,-absolute),high=Math.min(centre+travel,absolute);
  const bounded=clamp(q[key],Math.min(low,high),Math.max(low,high));
  if(bounded!==q[key]){q[velocity]=0;q[key]=bounded;}
 }
 // Keep the wheels and floor clearance in sync with the final body pose.
 for(let i=0;i<4;i++){
  const x=i%2?p.track/2:-p.track/2,z=i<2?p.a:-p.b;
  q.wheelTravel[i]=clamp(h[i]-q.height-q.pitch*z-q.roll*x,-.12,.12);
 }
 q.loads=loads;q.contact=loads.map(load=>load>1);c.y=q.height;return loads;
}
import {updateTyres} from './tyre-strategy.js';
export function step(c,input,road,mode,dt,settings={}){
 c.rawSteer=Number.isFinite(input.rawSteer)?clamp(input.rawSteer,-1,1):null;c.steeringRate=Number.isFinite(input.steeringRate)?clamp(input.steeringRate,.8,1.6):1;
 c.requestedSteer=clamp(input.steer,-1,1);c.requestedThrottle=clamp(input.throttle,0,1);c.requestedBrake=clamp(input.brake,0,1);c.digitalPedals=!!input.digitalPedals;
 const keyboard=settings.inputProfile==='keyboard';
 const p=vehicles[mode],speed=Math.max(0,c.u),assist=false,wb=p.a+p.b;
 const direct=true,roadFormula=mode==='formula';
 const tyreForce=roadFormula?formulaLateralForce:lateralForce,brakeBias=roadFormula?(keyboard?.60:.58):p.bias;
 // Digital steering reaches its demand abruptly: build tyre force at slightly less slip, without raising peak grip.
 const slipPeak=p.peak*(keyboard?.90:1);
 if(direct){
 c.throttle=input.analog&&!input.digitalPedals?approach(c.throttle,clamp(input.throttle,0,1),keyboard?30:40,dt):ramp(c.throttle,clamp(input.throttle,0,1),input.throttle>c.throttle?(roadFormula?3.5:2.6):(roadFormula?12:7),dt);
 c.brake=input.analog&&!input.digitalPedals?approach(c.brake,clamp(input.brake,0,1),keyboard?30:40,dt):ramp(c.brake,clamp(input.brake,0,1),input.brake>c.brake?(roadFormula?4.5:5):(roadFormula?6:10),dt);
 // Analog sticks retain proportional demand. Digital triggers use the optional pedal ramps.
 const rate=clamp(Number.isFinite(input.steeringRate)?input.steeringRate:1,.8,1.6);
 const demand=clamp(input.steer,-1,1);
 // Soften the last part of a fast key/stick throw as the chassis loads up.
 // Leave centring, fine corrections and the AI's pre-shaped commands alone.
 const pad=input.profile==='controller'||Number.isFinite(input.rawSteer);
 const building=Math.abs(demand)>Math.abs(c.steerInput)&&demand*c.steerInput>=0;
 const taper=roadFormula&&building&&(!input.analog||pad)
  ?(pad?smooth(18,55,speed):smooth(42,64,speed))*smooth(.25,.85,Math.abs(c.steerInput)):0;
 if(keyboard&&input.analog)c.steerInput=approach(c.steerInput,demand,30,dt);
 else if(input.analog&&roadFormula)c.steerInput=controllerSteeringDemand(c.steerInput,demand,rate*(1-.72*taper),dt);
 else if(input.analog)c.steerInput=ramp(c.steerInput,demand,(Math.abs(demand)<Math.abs(c.steerInput)?8:4.5)*rate,dt);
 else{
  const press=roadFormula?3.6*(1-.50*taper):3.8;
  const release=roadFormula?10:5.5,reverse=roadFormula?8:7;
  c.steerInput=ramp(c.steerInput,demand,demand===0?release:demand*c.steerInput<0?reverse:press,dt);
 }
 c.steer=approach(c.steer,-c.steerInput*(Number.isFinite(settings.steeringRange)?clamp(settings.steeringRange,0,p.steerLock):controllerSteeringRange(speed,p)),roadFormula&&!keyboard?40:30,dt);
 }else{
 c.throttle=approach(c.throttle,clamp(input.throttle,0,1),input.analog?30:11,dt);
 c.brake=approach(c.brake,clamp(input.brake,0,1),input.brake>c.brake?20:32,dt);
 const demand=clamp(input.steer,-1,1),reversing=demand*c.steerInput<0;
 c.steerInput=approach(c.steerInput,demand,input.analog?24:demand===0?14:reversing?12:8,dt);
 c.steer=approach(c.steer,-c.steerInput*steeringLimit(speed,p,assist),28,dt);
 }
 if(direct){
  c.reverseHold=input.brake>.5&&c.u<.3?(c.reverseHold||0)+dt:0;
  if(c.u<-.02||c.reverseHold>.35){
   const target=input.throttle>.05?0:-8*c.brake;
   c.u=ramp(c.u,target,input.throttle>.05?12:c.brake>.05?4:1.2,dt);
   c.r=c.u*Math.tan(c.steer)/wb;c.v=c.r*p.b;c.yaw+=c.r*dt;
   const v=bodyToWorld(c.yaw,c.u,c.v);c.x+=v.x*dt;c.z+=v.z*dt;updateSuspension(c,road,p,dt);c.ax=0;c.ay=0;c.distance+=c.u*dt;c.rpm=p.idle+Math.abs(c.u)*180;c.tyres=[];c.locked=false;c.abs=false;c.off=false;if(c.stint)updateTyres(c,c.u,dt,road);
   return;
  }
 }
 const off=road.surfaceOff??(Math.abs(road.offset)>road.width/2+.2);
 const thermal=clamp(1-Math.max(0,c.temp-105)*.003-Math.max(0,65-c.temp)*.003,.75,1);
 const grip=(direct?1:off?(mode==='formula'?.42:.70):1)*(c.stint?1:thermal*(1-c.wear*.2));
 c.wheelGrips??=[1,1,1,1];c.pickup??=[0,0,0,0];c.slideLoss??=[0,0,0,0];
 for(let i=0;i<4;i++){
  const loose=(road.wheelDrag?.[i]||0)>0;
  // Debris clears over rolling distance. Tyres still on asphalt stay clean.
  c.pickup[i]=approach(c.pickup[i],loose?.07:0,speed/(loose?6:35),dt);
  const target=(road.wheelGrip?.[i]??(off?.88:1))*(1-c.pickup[i])*(1-c.slideLoss[i]);
  c.wheelGrips[i]=approach(c.wheelGrips[i],target,loose?20:8,dt);
 }
 const beta=Math.atan2(c.v,Math.max(speed,2));
 // Wheel travel is measured relative to the chassis, so a steady gradient
 // cannot change floor efficiency. Excessive compression or lift costs load.
 const travel=c.suspension?.wheelTravel;
 const ride=roadFormula&&travel?Math.max(Math.abs((travel[0]+travel[1])/2),Math.abs((travel[2]+travel[3])/2)):0;
 const floorLoss=.13*smooth(.016,.085,ride);
 const wake=clamp(settings.aeroFlow?.wake??0,0,1);
 const aero=p.aero*(1+.7*clamp(settings.aiPerformance||0,0,1))*clamp(settings.aeroFlow?.load??1,.7,1)*speed*speed*clamp(1-Math.abs(beta)*1.2,.60,1)*(1-floorLoss);
 const frontBalance=p.aeroFront-(roadFormula?.025*wake:0);
 c.aeroLoad=aero;c.aeroBalance=frontBalance;
 // Let the rear settle promptly as brake pressure eases. Lingering front
 // transfer on a fast brake tap can overload the rear tyres through turn-in.
 const release=roadFormula?smooth(0,8,-c.loadAx)*smooth(0,8,c.ax-c.loadAx):0;
 c.loadAx=approach(c.loadAx,c.ax,18+3*release,dt);c.loadAy=approach(c.loadAy,c.ay,16,dt);
 const transfer=clamp(c.loadAx*p.mass*p.cg/wb,-p.mass*9.81*.3,p.mass*9.81*.3);
 const frontLoad=p.mass*9.81*p.b/wb+aero*frontBalance-transfer;
 const rearLoad=p.mass*9.81*p.a/wb+aero*(1-frontBalance)+transfer;
 const lateralTransfer=c.loadAy*p.mass*p.cg/p.track;
 const baseLoads=[0,1,2,3].map(i=>{const front=i<2,axle=front?frontLoad:rearLoad,side=i%2?1:-1;return Math.max(0,axle/2-side*clamp(lateralTransfer*(front?p.rollFront:1-p.rollFront),-axle*.45,axle*.45));});
 const suspensionLoads=updateSuspension(c,road,p,dt,baseLoads);
 const manual=settings.gears==='manual';
 if(!manual&&!keyboard){
  c.shift=Math.max(0,c.shift-dt);
  const rev=speed/.34*p.gears[c.gear]*60/(2*Math.PI);
  if(c.shift===0&&rev>p.redline*.90&&c.gear<p.gears.length-1){c.gear++;c.shift=.065;}
  else if(c.shift===0&&rev<p.redline*.55&&c.gear>1){c.gear--;c.shift=.065;}
 }
 let engine,engineBrake;
 if(manual){
  c.shift=Math.max(0,c.shift-dt);
  c.rpm=clamp(speed/.34*p.gears[c.gear]*60/(2*Math.PI),p.idle,p.redline+400);
  const torqueForce=p.drive*1.28*p.gears[c.gear]/p.gears[1];
  engine=Math.min(torqueForce,p.power/Math.max(speed,10))*Math.pow(c.throttle,1.15)*(c.shift>0?.3:1);
  if(c.rpm>=p.redline)engine*=.2;
  engineBrake=(1-c.throttle)*(mode==='formula'?380:230)*p.gears[c.gear]/p.gears[1]*Math.tanh(speed/3);
 }else if(keyboard){
  // Keys retain continuous automatic acceleration, with no simulated shift cuts.
  c.gear=1;c.shift=0;
  engine=p.power/Math.hypot(speed,p.power/p.drive)*Math.pow(c.throttle,1.15);
  engineBrake=(1-c.throttle)*(mode==='formula'?180:140)*Math.tanh(speed/3);
  c.rpm=p.idle+(p.redline-p.idle)*(1-Math.exp(-speed/48));
 }else{
  c.rpm=clamp(speed/.34*p.gears[c.gear]*60/(2*Math.PI),p.idle,p.redline);
  const torqueForce=p.drive*1.28*p.gears[c.gear]/p.gears[1];
  // Electric torque fill and clutch blending preserve a smooth usable power
  // envelope through automatic shifts. Gear-dependent RPM remains physical.
  const available=p.power/Math.hypot(speed,p.power/p.drive);
  const shiftBlend=1-.025*Math.sin(Math.PI*clamp(c.shift/.065,0,1));
  engine=Math.min(torqueForce,available)*Math.pow(c.throttle,1.08)*shiftBlend;
  engineBrake=(1-c.throttle)*260*p.gears[c.gear]/p.gears[1]*Math.tanh(speed/3);
 }
 engine*=1+.05*clamp(settings.aiPerformance||0,0,1);
 c.contactAge=(c.contactAge??999)+dt;
 let fx=0,fy=0,moment=0,frontSlip=0,rearSlip=0;
 c.locked=false;c.wheelspin=false;c.tc=false;c.abs=false;c.tyres=[];c.brakeSlip??=[0,0,0,0];
 // A limited-slip differential can transfer a bounded share of available
 // torque away from the unloaded rear wheel. TC limits total axle torque.
 let tcScale=1,rearShare=.5,leftCapacity=0;
 c.absLimit??=[1,1,1,1];
 if(settings.tc!==false&&engine>0)for(let axle=0;axle<2;axle++)for(let side of [-1,1]){
  const front=axle===0,share=front?p.frontDrive:1-p.frontDrive;if(!share)continue;
  const axleLoad=front?frontLoad:rearLoad,long=front?p.a:-p.b,lat=side*p.track/2;
  const transferY=clamp(lateralTransfer*(front?p.rollFront:1-p.rollFront),-axleLoad*.45,axleLoad*.45);
  const cap=tyreCapacity(suspensionLoads[axle*2+(side===1?1:0)],p,grip*c.wheelGrips[axle*2+(side===1?1:0)]*(c.stint?.wheels[axle*2+(side===1?1:0)].grip??1)*(roadFormula?(front?1:1.10):1));
  const alpha=(front?c.steer:0)-Math.atan2(c.v+c.r*long,Math.max(Math.abs(c.u-c.r*lat),3));
  const lateral=tyreForce(alpha,cap,slipPeak*(roadFormula?(front?1.04:.96):(front?1.02:.96)),p.slide);
  // Full TC can trade a small amount of lateral force for propulsion. Reserving
  // all pure-slip lateral force starves corner exits near the tyre peak. The
  // combined-force projection below still enforces the SAME tyre capacity.
  const reservedLateral=lateral*(roadFormula&&!keyboard?.98:1);
  const usable=Math.sqrt(Math.max(0,cap*cap-reservedLateral*reservedLateral))*.96;
  if(roadFormula&&!keyboard&&!front){
   if(side===-1){leftCapacity=usable;continue;}
   const split=leftCapacity/Math.max(1,leftCapacity+usable);
   const bias=.035*smooth(.01,.06,Math.abs(c.r))+.08*Math.abs(c.wheelGrips[2]-c.wheelGrips[3]);
   rearShare=clamp(split,.5-bias,.5+bias);
   tcScale=Math.min(tcScale,leftCapacity/(engine*rearShare),usable/(engine*(1-rearShare)));
  }else tcScale=Math.min(tcScale,usable/(engine*share/2));
 }
 if(roadFormula&&!keyboard&&settings.tc!==false&&engine>0){
  // Remove torque immediately when grip falls; restore it progressively when
  // the wheel unwinds. Never smooth a cut past the available traction limit.
  const restore=24-10*smooth(.04,.13,c.rearSlip);
  c.tcRecovery=tcScale<(c.tcRecovery??1)?tcScale:approach(c.tcRecovery??1,tcScale,restore,dt);
  tcScale=Math.min(tcScale,c.tcRecovery);
 }else c.tcRecovery=1;
 c.tc=tcScale<.98;engine*=tcScale;c.driveForce=engine;
 for(let axle=0;axle<2;axle++)for(let side of [-1,1]){
  const front=axle===0,long=front?p.a:-p.b,lat=side*p.track/2;
  const axleLoad=front?frontLoad:rearLoad,rollShare=front?p.rollFront:1-p.rollFront;
  const transferY=clamp(lateralTransfer*rollShare,-axleLoad*.45,axleLoad*.45);
  const load=suspensionLoads[axle*2+(side===1?1:0)],cap=tyreCapacity(load,p,grip*c.wheelGrips[axle*2+(side===1?1:0)]*(c.stint?.wheels[axle*2+(side===1?1:0)].grip??1)*(roadFormula?(front?1:1.10):1));
  let delta=front?c.steer:0;
  if(front&&Math.abs(delta)>.001){const radius=wb/Math.tan(delta);delta=Math.atan(wb/(radius-lat*(1-smooth(8,25,speed))));}
  const wheelU=c.u-c.r*lat,wheelV=c.v+c.r*long;
  const alpha=delta-Math.atan2(wheelV,Math.max(Math.abs(wheelU),3));
  const wheelIndex=axle*2+(side===1?1:0);
  // Sustained sliding heats the contact patch. Rebuild grip progressively
  // after the driver unwinds, without a sudden change at the peak angle.
  const loss=roadFormula?.09*smooth(1.45,3.2,Math.abs(alpha)/slipPeak)*smooth(5,16,speed):0;
  c.slideLoss[wheelIndex]=approach(c.slideLoss[wheelIndex],loss,loss>c.slideLoss[wheelIndex]?16:5,dt);
  let lateral=tyreForce(alpha,cap,slipPeak*(roadFormula?(front?1.04:.96):(front?1.02:.96)),p.slide);
  const drive=engine*(front?p.frontDrive*.5:(1-p.frontDrive)*(side===-1?rearShare:1-rearShare));
  let brake=c.brake*p.brakes*(front?brakeBias:1-brakeBias)/2;
  // ABS only reduces requested pressure; it never applies brakes itself.
  // Preserve lateral force within the same friction circle during corner entry.
  if(roadFormula&&settings.abs!==false&&brake>0){
   const reserve=Math.min(Math.abs(lateral),cap);
   const available=Math.max(0,Math.sqrt(cap*cap-reserve*reserve)*.98-(!front?engineBrake/2:0));
   const maxPressure=p.brakes*(front?brakeBias:1-brakeBias)/2;
   const limit=clamp(available/maxPressure,0,1);
   // Dump immediately on saturation. Reapply progressively as the wheel
   // regains traction, always honouring a smaller pedal request immediately.
   const previous=c.absLimit[wheelIndex];
   c.absLimit[wheelIndex]=Math.min(limit,previous+dt*9);
   const allowed=c.absLimit[wheelIndex]*maxPressure;
   if(brake>allowed){brake=allowed;c.abs=true;}
  }else c.absLimit[wheelIndex]=1;
  const handbrake=!front&&mode==='rally'&&input.handbrake;
  if(handbrake)brake+=cap*1.5;
  let tractive=drive,remaining=Math.sqrt(Math.max(0,cap*cap-lateral*lateral));
  if(assist&&drive>remaining*.97){tractive=remaining*.97;c.tc=true;}
  const lockDemand=settings.abs===false&&speed>2?clamp((brake/Math.max(cap,1)-.95)/.3,0,1):0;
  c.brakeSlip[wheelIndex]=approach(c.brakeSlip[wheelIndex],lockDemand,lockDemand>c.brakeSlip[wheelIndex]?18:35,dt);
  const brakeSlip=c.brakeSlip[wheelIndex],locked=brakeSlip>.7;
  if(assist&&!handbrake&&brake>cap*.94){brake=cap*.94;c.abs=true;}
  // Loose material resists each loaded tyre independently. The moment from
  // unequal resistance pulls the vehicle towards the soft shoulder.
  const terrainDrag=(road.wheelDrag?.[wheelIndex]||0)*load*Math.tanh(wheelU/4);
  let longitudinal=tractive-brake-(!front?engineBrake/2:0)-terrainDrag;
  const spinning=!assist&&drive>remaining+cap*.08&&speed>2;
  // Approximate lock progression and recovery rather than a binary grip cliff.
  // ABS keeps this state near zero; without ABS, easing pressure restores rotation.
  if(brakeSlip>0){longitudinal=clamp(longitudinal,-cap,cap)*(1-.15*brakeSlip);lateral*=1-.88*brakeSlip;}
  if(direct&&!handbrake){
   // When enabled, TC respects the friction ellipse. Keep
   // sub-limit longitudinal forces linear instead of attenuating them twice.
   // Combined slip saturates continuously after optional ABS modulation,
   // no automatic brake application, and no discontinuous 'spinning tyre' grip penalty.
   longitudinal=roadFormula?clamp(longitudinal,-cap,cap):cap*Math.tanh(longitudinal/Math.max(cap,1));
   const total=Math.hypot(longitudinal,lateral),scale=Math.min(1,cap/Math.max(total,1));
   longitudinal*=scale;lateral*=scale;
  }else if(locked){longitudinal=-cap*.78;lateral*=.12;}
  else{
   longitudinal=clamp(longitudinal,-cap,cap);
   const lateralAvailable=Math.sqrt(Math.max(0,cap*cap-longitudinal*longitudinal));
   lateral=clamp(lateral,-lateralAvailable,lateralAvailable);
   if(spinning)lateral*=.82;
  }
  const bodyFx=longitudinal*Math.cos(delta)-lateral*Math.sin(delta);
  const bodyFy=lateral*Math.cos(delta)+longitudinal*Math.sin(delta);
  fx+=bodyFx;fy+=bodyFy;moment+=long*bodyFy-lat*bodyFx;
  c.locked||=locked;c.wheelspin||=spinning;
  if(front)frontSlip=Math.max(frontSlip,Math.abs(alpha));else rearSlip=Math.max(rearSlip,Math.abs(alpha));
  c.tyres.push({load,capacity:cap,fx:longitudinal,fy:lateral,slip:alpha,brakeSlip});
 }
 const resistance=p.drag*clamp(settings.aeroFlow?.drag??1,.65,1)*speed*speed+(direct?105+c.wheelGrips.reduce((a,g)=>a+(1-g)*150,0):off?650:105)*Math.tanh(speed/2);
 fx-=resistance+p.mass*9.81*(road.slope||0);
 c.ax=fx/p.mass;c.ay=fy/p.mass;
 const dynamic=smooth(2,7,speed);
 const kinematicR=speed*Math.tan(c.steer)/wb,kinematicV=kinematicR*p.b;
 const dynamicV=c.v+(c.ay-c.u*c.r)*dt,dynamicR=c.r+moment/p.inertia*dt;
 c.u=Math.max(0,c.u+(c.ax+c.v*c.r*dynamic)*dt);
 c.v=dynamic*dynamicV+(1-dynamic)*approach(c.v,kinematicV,20,dt);
 c.r=dynamic*dynamicR+(1-dynamic)*approach(c.r,kinematicR,20,dt);
 if(c.u<.08&&c.throttle<.01){c.u=0;c.v=0;c.r=0;}
 c.yaw+=c.r*dt;const velocity=bodyToWorld(c.yaw,c.u,c.v);
 c.x+=velocity.x*dt;c.z+=velocity.z*dt;
 c.frontSlip=frontSlip;c.rearSlip=rearSlip;c.slip=Math.max(frontSlip,rearSlip);
 const excessSlip=Math.max(0,c.slip-p.peak*.65);
 const heat=83+Math.min(55,excessSlip*speed*9)+c.brake*8;
 if(c.stint)updateTyres(c,speed,dt,road);
 else {c.temp=approach(c.temp,heat,.035,dt);
 c.wear=clamp(c.wear+(speed*.00000012+excessSlip*speed*.0000015)*dt,0,1);}
 c.distance+=speed*dt;c.off=off;
}
