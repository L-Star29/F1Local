import {startStint,pitStep,pitRoad,recoverCar,compoundPenalty,names} from './tyre-strategy.js';
import {step as controllerStep} from './controller-physics.js';
import {boundaryMode} from './track-limits.js';
import {RaceSteward} from './race-steward.js';
import {RaceAero} from './race-aero.js';
import {resolveCarContact} from './car-contact.js';
import {startDuration,newLaunch,launchInput} from './race-start.js';
import {newCar,step,vehicles,bodyToWorld} from './physics.js';
import {sample,nearest,clamp} from './tracks.js';
export const raceSettings={assists:'none',gears:'auto'};
export class RaceRoom{
 constructor(code,track,surface,laps=3,limits='normal',strictness='balanced'){Object.assign(this,{code,track,surface,laps,players:[],phase:'lobby',time:0,startAt:0,round:0,created:Date.now()});this.limits=boundaryMode(limits);this.steward=new RaceSteward(track,this.limits,strictness);this.strictness=this.steward.strictness;this.aero=new RaceAero(track);}
 add(id,name,team,compound){if(this.phase!=='lobby'||this.players.length>=2)throw Error('Room is full or already racing.');const p={id,name,team,compound:names.includes(compound)?compound:'medium',ready:false,connected:false,input:{steer:0,throttle:0,brake:0},lastInput:0,seq:-1};this.players.push(p);if(!this.host)this.host=id;this.grid(p,this.players.length-1);return p;}
 grid(p,index){const s=this.track.length-16-index*8,q=sample(this.track,s),side=index%2?1:-1;Object.assign(p,{car:newCar({...q,x:q.x+q.nx*2*side,z:q.z+q.nz*2*side}),previousS:s,progress:s-this.track.length,lap:1,penalty:0,offTime:0,offPenalized:false,finish:null,dnf:false,gate:0,recoverAt:-10,seq:-1,launch:newLaunch()});p.car.y=this.surface(p.car).y;if(this.track.id==='gb-1948')startStint(p.car,p.compound,this.laps,index);}
 start(id){if(id!==this.host)throw Error('Only the host can start.');if(!['lobby','finished'].includes(this.phase))throw Error('Race already started.');if(this.players.length!==2||this.players.some(p=>!p.ready||!p.connected))throw Error('Both drivers must be connected and ready.');this.steward=new RaceSteward(this.track,this.limits,this.strictness);this.aero=new RaceAero(this.track);this.round++;this.finishDeadline=null;this.players.forEach((p,i)=>{this.grid(p,i);p.input={rawSteer:null,steer:0,throttle:0,brake:0};});this.phase='countdown';this.startDuration=startDuration();this.startAt=this.time+this.startDuration;}
 setInput(p,data){if(!Number.isInteger(data.seq)||data.seq<=p.seq)return;for(const k of ['steer','throttle','brake'])if(!Number.isFinite(data[k]))throw Error('Invalid controls.');p.seq=data.seq;p.lastInput=this.time;p.input={rawSteer:Number.isFinite(data.rawSteer)?clamp(data.rawSteer,-1,1):null,steer:clamp(data.steer,-1,1),throttle:clamp(data.throttle,0,1),brake:clamp(data.brake,0,1),analog:!!data.analog,profile:data.profile==='controller'?'controller':'keyboard',digitalPedals:!!data.digitalPedals,steeringRate:Number.isFinite(data.steeringRate)?clamp(data.steeringRate,.8,1.6):1,tc:data.tc!==false,abs:data.abs!==false,drs:!!data.drs,drsPress:Number.isSafeInteger(data.drsPress)&&data.drsPress>=0?data.drsPress:0};const stint=p.car.stint,plan=data.pitPlan;
  if(stint&&plan&&!p.car.pit&&this.phase==='racing'&&plan.round===this.round&&Number.isSafeInteger(plan.rev)&&plan.rev>(stint.rev||0)&&names.includes(plan.next)){
   stint.rev=plan.rev;stint.next=plan.next;stint.request=plan.request===true;stint.auto=plan.auto===true;
  }
  if(data.recover&&!p.car.pit&&this.phase==='racing'&&this.time-p.recoverAt>3&&!p.finish&&!p.dnf){const q=sample(this.track,p.previousS);p.car=recoverCar(p.car,newCar(q));p.car.y=this.surface(p.car).y;this.steward.recover(p.id,p.car,this.time);this.aero.resetDriver(p.id);p.penalty=this.steward.state(p.id).penalty;p.recoverAt=this.time;}}
 tick(dt){this.time+=dt;if(this.phase==='countdown'&&this.time>=this.startAt)this.phase='racing';if(this.phase==='countdown')for(const p of this.players)launchInput(p.launch,p.input,this.time-this.startAt);if(this.phase!=='racing')return;
  this.aero.update(this.players.filter(p=>p.finish===null&&!p.dnf).map(p=>({...p,road:this.surface(p.car),input:this.time-p.lastInput<.5&&p.connected?p.input:{}})),dt,this.time,true);
  for(const p of this.players){if(p.finish!==null||p.dnf)continue;if(!p.connected&&this.time-(p.disconnectedAt??this.time)>10){p.dnf=true;continue;}
   const rawInput=this.time-p.lastInput>.5||!p.connected?{...p.input,steer:0,throttle:0,brake:p.car.u>.5?1:0}:p.input;
   const input=launchInput(p.launch,rawInput,this.time-this.startAt);let road=this.surface(p.car);if(p.car.ghostExit>0)p.car.ghostExit-=dt;
   const assisted=pitStep(p.car,road,this.track,p.lap,dt);
   if(assisted){road=pitRoad(p.car,this.surface(p.car));p.car.y=road.y;}
   else{(input.profile==='controller'?controllerStep:step)(p.car,input,road,'formula',dt,{...raceSettings,tc:input.tc,abs:input.abs,aeroFlow:p.car.aeroFlow});road=this.surface(p.car);this.wall(p.car,road);}
   const evidence=this.players.filter(q=>q!==p&&!q.dnf&&!q.car.pit).map(q=>({...q,s:this.surface(q.car).s}));

   let ds=road.s-p.previousS;if(ds<-this.track.length/2)ds+=this.track.length;if(ds>this.track.length/2)ds-=this.track.length;
   // Reject discontinuities in projected route distance; inputs cannot set position.
   if(assisted||Math.abs(ds)<Math.max(3,Math.abs(p.car.u)*dt*3)&&road.distance<40)p.progress+=ds;
   const judgement=assisted?this.steward.state(p.id):this.steward.update(p.id,p.car,road,input,dt,this.time,evidence,p.progress);p.penalty=judgement.penalty;
   p.previousS=road.s;p.lap=Math.min(this.laps,Math.max(1,Math.floor(p.progress/this.track.length)+1));
   if(p.progress>=this.track.length*this.laps){this.steward.finish(p.id,p.car,this.time,evidence,road);p.penalty=this.steward.state(p.id).penalty+compoundPenalty(p.car);p.finish=this.time-this.startAt;this.finishDeadline??=this.time+90;p.car.u=0;p.car.v=0;p.car.r=0;}
   if(p.finish===null&&(this.time-this.startAt>1800||(this.finishDeadline&&this.time>this.finishDeadline)))p.dnf=true;
  }
  this.contacts();if(this.players.every(p=>p.finish!==null||p.dnf)){this.phase='finished';this.players.forEach(p=>p.ready=false);}
 }
 wall(c,road){const hit=road.hit;if(!hit)return;c.x+=hit.nx*(1.05-hit.d);c.z+=hit.nz*(1.05-hit.d);const v=bodyToWorld(c.yaw,c.u,c.v),dot=v.x*hit.nx+v.z*hit.nz;if(dot<0){v.x-=dot*hit.nx;v.z-=dot*hit.nz;c.u=Math.max(0,(v.x*Math.sin(c.yaw)+v.z*Math.cos(c.yaw))*.85);c.v=(v.x*Math.cos(c.yaw)-v.z*Math.sin(c.yaw))*.5;c.r*=.5;}}
 contacts(){const [a,b]=this.players;if(!a||!b||a.car.pit||b.car.pit||a.car.ghostExit>0||b.car.ghostExit>0||a.dnf||b.dnf||a.finish!==null||b.finish!==null)return;resolveCarContact(a.car,b.car,a.team,b.team);}

 snapshot(){const ranked=[...this.players].sort((a,b)=>a.dnf-b.dnf||(a.finish!==null&&b.finish!==null?(a.finish+a.penalty)-(b.finish+b.penalty):a.finish!==null?-1:b.finish!==null?1:b.progress-a.progress));return {code:this.code,host:this.host,laps:this.laps,limits:this.limits,strictness:this.strictness,phase:this.phase,time:this.time,startAt:this.startAt,startDuration:this.startDuration,trackId:this.track.id,round:this.round,players:ranked.map((p,i)=>({id:p.id,name:p.name,team:p.team,ready:p.ready,connected:p.connected,position:i+1,lap:p.lap,progress:p.progress,penalty:p.penalty,raceControl:{message:this.steward.state(p.id).message,warnings:this.steward.state(p.id).warnings,pending:this.steward.state(p.id).pending,serial:this.steward.state(p.id).serial},finish:p.finish,dnf:p.dnf,launch:p.launch,car:p.car}))};}
}
