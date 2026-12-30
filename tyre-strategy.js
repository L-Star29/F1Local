// Dry Formula stints. Temperatures in C, distance in m, wear is a fraction used.
// Coefficients are game calibration, not manufacturer or licensed game data.
export const compounds={
 soft:{name:'Soft',colour:'#ff5259',life:1.38,grip:1.006,window:101},
 medium:{name:'Medium',colour:'#ffd154',life:1,grip:1,window:107},
 hard:{name:'Hard',colour:'#eef4ff',life:.77,grip:.994,window:112}
};
export const names=Object.keys(compounds);
const safe=id=>names.includes(id)?id:'medium';
const fresh=()=>Array.from({length:4},()=>({surface:85,core:85,wear:0,grip:1}));
export function recommended(id,laps){
 const fraction=id==='soft'?.37:id==='hard'?.62:.5;
 return {lap:Math.max(1,Math.round(laps*fraction)),next:id==='hard'?'medium':'hard'};
}
export function startStint(c,id='medium',laps=3,slot=0){
 id=safe(id);
 c.stint={id,slot,laps,stops:0,used:[id],distance:0,wheels:fresh(),...recommended(id,laps),request:false,auto: laps>=8};
 c.wear=0;c.temp=85;
}
export function recoverCar(old,next){
 if(old.stint)Object.assign(next,{stint:old.stint,wear:old.wear,temp:old.temp});
 return next;
}
export function missingCompound(c){return c.stint?.laps>=8&&c.stint.used.length<2}
export const compoundPenalty=c=>missingCompound(c)?30:0;
export function updateTyres(c,speed,dt,road){
 const s=c.stint,compound=compounds[s.id],ds=Math.abs(speed)*dt;
 s.distance+=ds;
 let worst=0,temp=0;
 // Longer events compress the stint budget. Short races keep natural wear.
 const rate=s.laps>=8? .88/s.laps : .044;
 for(let i=0;i<4;i++){
  const w=s.wheels[i],t=c.tyres[i],load=t?Math.min(2,t.load/3600):1;
  const slip=t?Math.min(3,Math.abs(t.slip)*12):0;
  const scrub=t?Math.abs(t.fy)*slip/5500:0;
  const drive=t?Math.abs(t.fx)/5000:0;
  const lock=t?Math.min(1,Math.abs(t.brakeSlip||0)):0;
  const loose=Math.min(1,(road.wheelDrag?.[i]||0)*8);
  const work=scrub+drive*(.45+lock+(i>=2&&c.wheelspin?.6:0));
  const roll=Math.min(1,Math.abs(speed)/32);
  const air=26+roll*54;
  w.surface+=dt*((air-w.surface)*(.055+.001*Math.abs(speed))+(w.core-w.surface)*.16+roll*(.65+work*4.3+loose*2));
  w.core+=dt*((w.surface-w.core)*.044+(26-w.core)*.002);
  const hot=Math.max(0,w.surface-compound.window);
  const effort=.50+.20*load+.44*work+.4*loose;
  w.wear=Math.min(1,w.wear+rate*ds/5891*compound.life*effort*(1+hot*.018));
  const worn=Math.max(0,w.wear-.18);
  const heatLoss=Math.min(.09,.0016*hot+.0018*Math.max(0,68-w.core));
  w.grip=compound.grip*(1-heatLoss-.04*worn-.12*worn*worn-.36*Math.max(0,w.wear-.75));
  worst=Math.max(worst,w.wear);temp+=w.core;
 }
 c.temp=temp/4;c.wear=worst;
}

// Surveyed in a local frame aligned with the Silverstone start straight.
// The painted service apron runs alongside the fast lane. Only the assigned
// box breaks out of the lane. Each waypoint also records scoring distance.
const approach=[
 [-459,460,-930,80],[-441,429,-898,72],[-432,400,-870,66],[-424,370,-840,64],
 [-411,340,-806,62],[-399,310,-773,61],[-384,280,-740,58],[-373,250,-707,57],
 [-365,210,-667,55],[-357,165,-621,53],[-350,120,-575,45],[-344,80,-520,33],
 [-343,57,-470,24],[-336,39,-415,20],[-322,32,-355,20],[-310,31,-310,22.22]
];
const exit=[[45,18,45,22.22],[61,18,61,22.22],[78,21,78,22.22],[93,26,95,27],
 [107,37,117,31],[121,51,139,34],[137,68,162,37],[154,87,186,39],
 [172,105,207,41],[189,122,235,43],[207,141,265,46],[222,154,284,47],[239,168,324.8,49]];
const routes=[];
function route(slot){
 if(routes[slot])return routes[slot];
 const box=-185+slot*36;
 const lane=u=>20-.039*u;
 const points=[...approach,[box-33,lane(box-33),box-33,22.22],
  [box-14,lane(box-14)+3,box-14,14],[box,lane(box)+5.4,box,0],
  [box+15,lane(box+15)+3,box+15,15],[box+33,lane(box+33),box+33,22.22],[0,20,0,22.22],...exit];
 const path=points.map(([u,v,s,limit])=>({x:-281+.59*u+.807*v,z:94-.807*u+.59*v,s,limit}));
 for(let i=0;i<path.length-1;i++)path[i].length=Math.hypot(path[i+1].x-path[i].x,path[i+1].z-path[i].z);
 return routes[slot]=path;
}
export function pitRoad(c,r){return c.pit?{...r,s:c.pit.s,distance:0,wheelsOff:0,kerbWheelsOff:0,extendedWheelsOff:0,hit:null}:r}
export function pitStep(c,road,track,lap,dt){
 const s=c.stint;if(!s||track.id!=='gb-1948')return false;
 const path=route(s.slot);
 if(!c.pit){
  const entry=track.length-930;
  if(!(s.request||s.auto&&lap>=s.lap)||(s.laps&&lap>=s.laps)||road.s<entry||road.s>=entry+1.5||c.u<1||road.wheelsOff===4||road.distance>12)return false;
  if(Math.sin(c.yaw)*road.tx+Math.cos(c.yaw)*road.tz<.5)return false;
  c.pit={i:0,d:0,s:road.s,start:{x:c.x,z:c.z,s:road.s-track.length,limit:Math.max(32,c.u),length:Math.hypot(path[1].x-c.x,path[1].z-c.z)},phase:'Entry',timer:0};
  s.request=s.auto=false;
 }
 const p=c.pit;
 c.drsOpen=false;c.tow=0;c.v=c.r=c.steer=c.steerInput=c.ax=c.ay=c.throttle=c.brake=0;
 if(p.timer>0){
  p.timer=Math.max(0,p.timer-dt);
  if(!p.timer){
   s.id=safe(s.next);s.wheels=fresh();s.distance=0;s.stops++;
   if(!s.used.includes(s.id))s.used.push(s.id);
   s.next=s.id==='medium'?'hard':'medium';c.wear=0;c.temp=85;
   c.brakeSlip=[0,0,0,0];c.absLimit=[1,1,1,1];c.tcRecovery=1;
   p.phase='Release';
  }
  return true;
 }
 const i=p.i,a=i?path[i]:p.start,b=path[i+1],left=a.length-p.d;
 const target=Math.min(a.limit||22.22,Math.sqrt(b.limit*b.limit+16*left));
 c.u=Math.max(0,c.u+Math.max(-22*dt,Math.min(9*dt,target-c.u)));
 p.d=Math.min(a.length,p.d+Math.max(.5,c.u)*dt);
 const f=p.d/a.length;
 c.x=a.x+(b.x-a.x)*f;c.z=a.z+(b.z-a.z)*f;
 const angle=Math.atan2(b.x-a.x,b.z-a.z);
 c.yaw+=Math.atan2(Math.sin(angle-c.yaw),Math.cos(angle-c.yaw))*Math.min(1,dt*12);
 p.s=(track.length+a.s+(b.s-a.s)*f)%track.length;
 if(i>=14)p.phase=i<approach.length+2?'Limiter':b.s>80?'Pit exit':'Release';
 if(p.d>=a.length){
  p.i++;p.d=0;
  if(!b.limit){c.u=0;p.timer=2.6;p.phase='Changing tyres';}
  if(p.i===path.length-1){c.pit=null;c.ghostExit=.8;}
 }
 return true;
}
