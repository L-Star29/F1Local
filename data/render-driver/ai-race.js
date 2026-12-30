import {step as controllerStep,vehicles as controllerVehicles,controllerSteeringRange} from '../../controller-physics.js';
import {racingLine,plannedSpeed} from './ai-line.js';
import {newCar,step,vehicles,keyboardSteeringRange,bodyToWorld} from './physics.js';
import {sample,clamp} from '../../tracks.js';
import {resolveCarContact} from '../../car-contact.js';
import {startStint,pitStep,pitRoad,recoverCar,compoundPenalty} from '../../tyre-strategy.js';
const teams=['redbull','mercedes','audi'];
function passingOpponent(bot,road,traffic,track,surface,range){
 const candidates=[];
 for(const entry of traffic){
  if(entry.finish!=null||entry.ghost||Math.abs((entry.car.y||0)-(bot.car.y||0))>=2)continue;
  const r=surface(entry.car),distance=(r.s-road.s+track.length*1.5)%track.length-track.length*.5;
  // A car behind does not make the leader abandon its line. Retain a pass
  // already in progress until the rear of the overtaking car is clear.
  const retained=bot.passTarget===entry.id&&bot.passSide;
  if(distance<(retained?-10:-7)||distance>range+10)continue;
  if(distance<0&&!retained&&Math.abs(road.offset-r.offset)<1)continue;
  candidates.push({entry,road:r,distance,retained});
 }
 const retained=candidates.find(p=>p.retained),nearest=candidates.sort((a,b)=>Math.max(0,a.distance)-Math.max(0,b.distance))[0];
 return retained&&(retained.distance<10||!nearest||nearest.distance>=retained.distance-6)?retained:nearest;
}
export function gridCar(track,index,surface){const s=track.length-16-index*9,p=sample(track,s),side=index%2?1:-1,c=newCar({...p,x:p.x+p.nx*1.8*side,z:p.z+p.nz*1.8*side});c.y=surface(c).y;return c;}
export class AIRace {
 constructor(track,surface,{count=2,difficulty='standard',laps=3,aggression=50,team='ferrari',profile='keyboard',drivingSettings={},strategy=false}={}){this.controller=profile==='controller';this.drivingSettings={...drivingSettings};this.passDistance=24+32*clamp(aggression,0,100)/100;this.track=track;this.surface=surface;this.laps=laps;this.difficulty=difficulty;this.enhancement=clamp((Number(difficulty)-100)/10||0,0,1);this.skill=clamp(Number.isFinite(Number(difficulty))?Number(difficulty):({club:0,standard:35,quick:55})[difficulty]??35,0,100);const plan=racingLine(track,surface);this.line=this.controller?(plan.controller||plan):this.skill===100?(plan.keyboard||plan):plan;
  const equalPace=this.skill===100&&!this.enhancement&&this.line.expert;
  if(equalPace)this.line=equalPace;
  this.expert=!!equalPace;
  this.decisionInterval=equalPace?1/60:.05;
  this.profileSkill=this.controller?100:this.skill;
  if(this.enhancement>0 && this.line.profiles.has(110)){
   this.profileSkill=100+10*this.enhancement;
   if(!this.line.profiles.has(this.profileSkill)){
    const standard=this.line.profiles.get(100), enhanced=this.line.profiles.get(110);
    const speeds=standard.speeds.map((speed,i)=>speed+(enhanced.speeds[i]-speed)*this.enhancement);
    this.line.profiles.set(this.profileSkill,{speeds});
   }
  }
  this.player={id:'you',name:'You',team,progress:-16,previousS:track.length-16,finish:null};this.bots=Array.from({length:clamp(count,0,3)},(_,i)=>({id:'ai-'+i,name:['Alex','Morgan','Casey'][i],team:teams[i],car:gridCar(track,i+1,surface),progress:-16-(i+1)*9,previousS:track.length-16-(i+1)*9,finish:null,gate:0,completed:0,offset:0,reaction:.25+i*.13,control:{steer:0,throttle:0,brake:0},think:0,stuck:0,recoveries:0,ghost:0}));
  if(strategy)for(const [i,b] of this.bots.entries()){
   startStint(b.car,'medium',laps,i+1);
   // Split the field between a conventional stop, an undercut and a late sprint.
   if(laps>=8){
    b.car.stint.lap+=this.controller?[0,-1,1][i]:[0,-1,0][i];
    // The shorter keyboard rack needs a reserve for Becketts.
    if(!this.controller&&laps===13)b.car.stint.lap--;
    if(this.controller&&i===2)b.car.stint.next='soft';
   }
  }
 }
 controls(bot,road,traffic,dt){const c=bot.car,t=this.track;const expertise=this.controller?1:(this.skill/100)**3;
  // Read farther into an opening exit without delaying braking on entry.
  const clearExit=traffic.every(p=>p.finish!=null||p.ghost||Math.hypot(p.car.x-c.x,p.car.z-c.z)>60);
  const openingExit=!this.controller&&clearExit&&plannedSpeed(this.line,road.s+10,this.profileSkill)>plannedSpeed(this.line,road.s,this.profileSkill)+.2;
  const speedLook=openingExit?.14+.26*expertise:.18-.04*expertise;
  const planned=plannedSpeed(this.line,road.s+Math.max(3,c.u*speedLook),this.profileSkill);
  bot.recoveryPace=bot.rejoin?0:Math.min(1,(bot.recoveryPace??1)+dt/8);
  const slowCorner=clamp((60-planned)/30,0,1);
  const expertScale=1.1236*(1.025+.015*slowCorner);
  let speed=(this.controller?(.65+(.345+.025*bot.recoveryPace)*(this.skill/100)**.8):1)*planned*(1+(expertScale-1)*expertise)*(1+.055*this.enhancement);
  // A full excursion needs a merge, not an immediate sprint to the apex.
  // Latch recovery through the first road contact to avoid mode chatter.
  if(road.wheelsOff===4&&!bot.rejoin){bot.rejoin={offset:road.offset,settled:0};if(!this.controller){bot.offset=0;bot.passSide=0;}}
  if(bot.rejoin){
   const heading=sample(t,road.s),err=Math.atan2(Math.sin(c.yaw-Math.atan2(heading.tx,heading.tz)),Math.cos(c.yaw-Math.atan2(heading.tx,heading.tz)));
   bot.rejoin.headingError=err;
   bot.rejoin.settled=road.wheelsOff===0&&Math.abs(err)<.2&&Math.abs(c.r)<.5?bot.rejoin.settled+dt:0;
   if(bot.rejoin.settled>.6&&Math.abs(bot.rejoin.offset-(sample(this.line,road.s).offset+bot.offset))<1&&Math.abs(road.offset-bot.rejoin.offset)<2)bot.rejoin=null;
  }
  let lane=0,overlap=null;
  const opponent=passingOpponent(bot,road,traffic,t,this.surface,this.passDistance);
  const player=opponent?.entry;
  if(player&&bot.passTarget&&bot.passTarget!==player.id){bot.passSide=0;bot.passTarget=null;}
  if(player){
   const r=opponent.road,distance=opponent.distance;
   const separation=road.offset-r.offset;
   if(Math.abs(distance)<7 && Math.abs(separation)>1 && Math.abs(separation)<6 && Math.abs((player.car.y||0)-(c.y||0))<2){
    overlap={offset:r.offset,side:Math.sign(separation)};
   }
   const grid=bot.progress<30;
   const base=grid?0:sample(this.line,r.s).offset;
   const clearance=3.2;
   if((this.controller||!bot.rejoin) && distance>=(opponent.retained?-10:-5) && distance<this.passDistance+ (opponent.retained?10:0) && Math.abs((player.car.y||0)-(c.y||0))<2 &&
      (Math.abs(r.offset-base)<clearance || (bot.passSide&&Math.abs(r.offset-road.offset)<6))){
    const [left,right]=this.line.bounds[Math.floor(r.s/t.ds)%t.n];
    const preferred=overlap?.side||bot.passSide||Math.sign(road.offset-r.offset)||Math.sign(base-r.offset)||1;
    let chosen=false;
    for(const side of overlap?[preferred]:[preferred,-preferred]){
     const destination=r.offset+side*clearance;
     if(destination < -left || destination > right)continue;
     const occupied=traffic.some(other=>{
      if(other===player||other.finish!=null||other.ghost||Math.abs((other.car.y||0)-(c.y||0))>=2)return false;
      const q=this.surface(other.car),gap=(q.s-r.s+t.length*1.5)%t.length-t.length*.5;
      return Math.abs(gap)<12&&Math.abs(q.offset-destination)<2.6;
     });
     if(occupied)continue;
     bot.passSide=side;
     bot.passTarget=player.id;
     lane=destination-base;
     chosen=true;
     break;
    }
    // If an already committed lane becomes occupied, hold our lateral position
    // instead of suddenly steering back through the car we are passing.
    if(!chosen&&opponent.retained)lane=road.offset-base;
   }else {bot.passSide=0;bot.passTarget=null;}
  }else {bot.passSide=0;bot.passTarget=null;}
  // Enhanced cars must read rapid direction changes sooner instead of
  // averaging across both apexes. Ordinary controller and keyboard look-ahead
  // remain unchanged.
  const laneRate=bot.passTarget?(this.expert?3:3.5):2;bot.offset+=clamp(lane-bot.offset,-dt*laneRate,dt*laneRate);const look=(7-2*expertise+Math.max(0,c.u)*(this.controller?(.48-.14*this.enhancement-.04*this.enhancement*(1-this.enhancement)):(.3-.03*expertise)))*(bot.rejoin?1.5:1),target=sample(this.line,road.s+look);const corridor=sample(t,road.s+look);if(bot.progress<30){target.x=corridor.x;target.z=corridor.z;target.nx=corridor.nx;target.nz=corridor.nz;}const base=(target.x-corridor.x)*corridor.nx+(target.z-corridor.z)*corridor.nz,limits=this.line.bounds[Math.floor(((road.s+look)%t.length)/t.ds)];
  // An offset pass can carry the chassis farther out than the planned
  // path. Keep a small margin while the car is still crossing the track.
  const margin=this.controller?.45*clamp(Math.abs(bot.offset)-1,0,1):0;
  let aimOffset=base+bot.offset;
  if(margin&&!bot.rejoin)aimOffset=clamp(aimOffset,-limits[0]+margin,limits[1]-margin);
  if(bot.rejoin){
   // Follow a moving merge target; damp rotation before it carries the car
   // across the road (see recovery steering below).
   bot.rejoin.offset+=clamp(aimOffset-bot.rejoin.offset,-dt*4,dt*4);
   aimOffset=bot.rejoin.offset;
   speed=Math.min(speed,Math.max(22,(55-Math.abs(road.offset-base)*1.2)/(1+Math.abs(bot.rejoin.headingError)*2)));
  }
  if(overlap){
   const edge=overlap.offset+overlap.side*3.2;
   aimOffset=overlap.side>0?Math.max(aimOffset,edge):Math.min(aimOffset,edge);
  }
  // Standard controller AI needs more steering compensation at slow exits.
  // Enhanced profiles retain their independently validated high-load response.
  const extra=(bot.rejoin?aimOffset:clamp(aimOffset,-limits[0],limits[1]))-base;let angle=Math.atan2(target.x+(Math.abs(bot.offset)>.01?corridor.nx:target.nx)*extra-c.x,target.z+(Math.abs(bot.offset)>.01?corridor.nz:target.nz)*extra-c.z)-c.yaw;angle=Math.atan2(Math.sin(angle),Math.cos(angle));if(bot.rejoin)angle-=Math.atan2(c.v,Math.max(c.u,3))+clamp(c.r*(this.controller?.30:.5),this.controller?-.22:-.3,this.controller?.22:.3);const here=sample(this.line,road.s),currentLimits=this.line.bounds[Math.floor(road.s/t.ds)%t.n],effectiveOffset=Math.abs(bot.offset)>.01?clamp(here.offset+bot.offset,-currentLimits[0],currentLimits[1])-here.offset:bot.offset,cross=bot.rejoin?road.offset-aimOffset:bot.progress<60?0:(c.x-here.x)*here.nx+(c.z-here.z)*here.nz-effectiveOffset;const delta=(bot.rejoin?.012:(this.controller?.025:.005))*cross/(1+Math.max(0,c.u)*.08)+Math.atan2(7.2*Math.sin(angle),look)*(1+(this.controller?(.0002+.0002*(this.enhancement===0?1:0)*clamp((65-c.u)/25,0,1)):(.00006+.00003*expertise))*c.u*c.u),wanted=clamp(-delta/(this.controller?controllerSteeringRange(c.u,controllerVehicles.formula):keyboardSteeringRange(c.u,vehicles.formula)),-1,1);
  // An offset passing path changes the corner entry, even when no collision
  // is predicted. Budget speed for that path only; straights and the solo
  // racing line retain their full target, and there is no proximity stop.
  const cornerDemand=clamp(Math.abs(here.curve)*250,0,1);
  // Allow for reduced front load behind a car before committing to the turn.
  const wakeMargin=.035*clamp(c.tow||0,0,1);
  if(!bot.rejoin)speed*=1-Math.min(.15,(Math.abs(bot.offset)*.045+wakeMargin)*cornerDemand);
  // Copse's entry and exit have the same curvature sign. A short pursuit
  // target can briefly point back across the bend just before the apex.
  const committed=t.id==='gb-1948'&&!this.controller&&!bot.rejoin&&!overlap&&!bot.passTarget&&road.s>2740&&road.s<2810;
  if(c.stint)speed*=1-Math.max(0,c.wear-.22)*.12*cornerDemand;
  const vehicle=this.controller?controllerVehicles.formula:vehicles.formula;
  const drive=vehicle.power/Math.hypot(c.u,vehicle.power/vehicle.drive);
  const holdingThrottle=Math.pow(clamp((vehicle.drag*c.u*c.u+105)/drive,0,1),1/1.15);
  // A following car can run out of rack travel before the Copse exit.
  // Lift in dirty air without changing the clean-air acceleration curve.
  const throttleLimit=this.expert&&!this.controller&&road.s>2770&&road.s<2880&&c.tow>.06?.35:1;
  // Reserve lateral grip for the return while all four tyres are off.
  const brakeLimit=bot.rejoin&&road.wheelsOff===4?.15:1;
  return {analog:true,steeringRate:this.controller&&this.enhancement===0?1.2:1,steer:committed?Math.max(wanted,.2):wanted,throttle:clamp(holdingThrottle+(speed-c.u)*.8+(plannedSpeed(this.line,road.s+8,this.profileSkill)>speed+.3&&speed>c.u+.3?1:0),0,throttleLimit),brake:clamp((c.u-speed-.4)*(.3-.12*expertise),0,brakeLimit)};
 }
 tick(dt,elapsed,player){this.player.car=player;const t=this.track,entries=[this.player,...this.bots];this.advance(this.player,pitRoad(player,this.surface(player)),dt);
  for(const b of this.bots){if(b.finish!==null)continue;b.ghost=Math.max(0,b.ghost-dt);let road=this.surface(b.car);if(elapsed<b.reaction)continue;if(b.car.ghostExit>0)b.car.ghostExit-=dt;
   const stint=b.car.stint;
   if(stint&&b.car.wear>.69&&b.completed+1<this.laps&&!b.car.pit){stint.request=true;stint.next='hard';}
   if(pitStep(b.car,road,t,b.completed+1,dt)){
    b.control={steer:0,brake:0,throttle:0};b.offset=0;b.passTarget=null;b.passSide=0;b.think=0;
    road=pitRoad(b.car,this.surface(b.car));b.car.y=road.y;b.stuck=0;
   }else{
   b.think-=dt;if(b.think<=0){b.control=this.controls(b,road,entries.filter(p=>p!==b&&p.finish===null&&!p.car.pit),this.decisionInterval);b.think=this.decisionInterval;}(this.controller?controllerStep:step)(b.car,b.control,road,'formula',dt,{...this.drivingSettings,assists:'none',gears:'auto',enhancement:this.enhancement,aiPerformance:this.enhancement,aeroFlow:b.car.aeroFlow});road=this.surface(b.car);
   if(road.hit){const h=road.hit;b.car.x+=h.nx*(1.05-h.d);b.car.z+=h.nz*(1.05-h.d);const v=bodyToWorld(b.car.yaw,b.car.u,b.car.v),dot=v.x*h.nx+v.z*h.nz;if(dot<0){v.x-=dot*h.nx;v.z-=dot*h.nz;b.car.u=(v.x*Math.sin(b.car.yaw)+v.z*Math.cos(b.car.yaw))*.85;b.car.v=(v.x*Math.cos(b.car.yaw)-v.z*Math.sin(b.car.yaw))*.5;}}
   }
   const old=b.previousS;this.advance(b,road,dt);if(b.gate<2&&old<t.length*(b.gate+1)/3&&road.s>=t.length*(b.gate+1)/3)b.gate++;if(old>t.length*.75&&road.s<t.length*.25&&b.gate===2){b.completed++;b.gate=0;if(b.completed>=this.laps){b.penalty=compoundPenalty(b.car);b.finish=elapsed;b.car.u=b.car.v=b.car.r=0;}}
   b.stuck=!b.car.pit&&(b.car.u<1||road.distance>road.width)?b.stuck+dt:0;if(b.stuck>8){const q=sample(t,road.s);if(entries.every(p=>p===b||Math.hypot(p.car.x-q.x,p.car.z-q.z)>10)){b.car=recoverCar(b.car,newCar(q));b.car.y=this.surface(b.car).y;b.stuck=0;b.ghost=3;b.recoveries++;}}
  }
  const live=entries.filter(p=>p.finish===null&&!p.ghost&&!p.car.pit&&!(p.car.ghostExit>0));for(let pass=0;pass<2;pass++)for(let i=0;i<live.length;i++)for(let j=i+1;j<live.length;j++)resolveCarContact(live[i].car,live[j].car,live[i].team,live[j].team);
 }
 advance(p,road,dt){let ds=road.s-p.previousS;if(ds<-this.track.length/2)ds+=this.track.length;if(ds>this.track.length/2)ds-=this.track.length;if(p.car.pit||Math.abs(ds)<Math.max(3,Math.abs(p.car.u)*dt*3)&&road.distance<road.width+5)p.progress+=ds;p.previousS=road.s;}
 standings(){return [this.player,...this.bots].sort((a,b)=>a.finish!==null&&b.finish!==null?(a.finish+(a.penalty||0))-(b.finish+(b.penalty||0)):a.finish!==null?-1:b.finish!==null?1:b.progress-a.progress);}
}
