// Circuit-wide approximate minimum-time planning. See AI-RACING.md for sources and limits.
import {clamp} from '../../tracks.js';
import {vehicles,tyreCapacity} from './physics.js';
// Offline Silverstone search results per bend: distance (m), lateral
// adjustment (m), fractional change to the driver's target speed.
// Only the driver's aim and pedal references change. Leave the original
// profiles available to other skill levels and the enhanced driver.
const silverstonePace={
 keyboard:[
  [80, 0.5647, -0.02019],[170, 1.3591, 0.126],[285, -2.7, 0.01111],[370, -2.7, 0.10122],
  [540, -0.7867, 0.0],[605, 0.3268, 0.0],[680, -1.11, 0.04952],[755, 0.0, -0.01801],[850, 0.0, -0.00907],[945, -0.4921, -0.03288],
  [1560, 1.5703, 0.126],[1650, -1.4412, 0.01717],[1710, -1.8207, 0.126],[1800, 1.7937, 0.126],[1870, -1.3827, -0.04762],[1940, 0.8095, -0.02616],[2030, -0.7818, -0.07276],
  [2690, -0.0621, 0.04592],[2750, 1.4407, 0.01859],[2810, 0.7458, 0.01129],[2880, 1.7579, 0.05142],
  [3360, -2.3384, -0.02323],[3430, 0.3287, 0.07776],[3530, -1.5048, 0.01183],[3620, 1.3584, -0.04549],[3710, 0.196, -0.00513],[3810, -0.0183, -0.11844],[3900, 0.7735, 0.10592],
  [4660, -1.0023, -0.05582],[4730, 2.5368, 0.07099],[4800, 2.7, 0.00248],[4880, -0.5585, -0.03595],
  [5150, 2.0291, -0.01882],[5220, -0.1352, -0.01201],[5290, 0.3992, 0.00774],[5380, 0.864, 0.0],[5470, -0.4522, 0.00173],[5580, -0.988, 0.01517]
 ],
 controller:[
  [80, 0.8832, 0.1008],[170, 2.16, 0.1008],[285, -2.16, 0.07914],[370, -0.9345, 0.00799],
  [540, -1.5123, 0.0],[605, 1.1832, -0.01328],[680, -0.3856, 0.06532],[755, 0.7716, 0.01256],[850, 0.3645, -0.0593],[945, 0.0, 0.01442],
  [1560, 2.16, 0.1008],[1650, -2.16, 0.04915],[1710, -2.1355, 0.06803],[1800, -2.16, -0.00847],[1870, -1.341, 0.00962],[1940, -0.2435, 0.02733],[2030, -0.836, 0.03129],
  [2690, -2.16, 0.08806],[2750, 0.0407, 0.1008],[2810, 2.16, 0.09781],[2880, -0.0321, 0.1008],
  [3360, -0.9606, -0.01796],[3430, -0.3234, 0.1008],[3530, -1.0318, 0.1008],[3620, -2.16, -0.09776],[3710, -0.4557, 0.00428],[3810, 0.39, 0.09039],[3900, -0.2178, -0.02895],
  [4660, -2.16, -0.03856],[4730, 2.0217, -0.03098],[4800, 2.16, 0.03592],[4880, 1.0295, -0.0021],
  [5150, 0.3933, 0.05767],[5220, 0.0, -0.05159],[5290, 0.5064, 0.05314],[5380, -2.16, 0.04272],[5470, -0.9409, -0.02002],[5580, -0.4973, 0.1008]
 ]
};
function expertLine(track,line,knots){
 const speeds=line.profiles.get(100).speeds.slice();
 const pts=line.pts.map(p=>({...p}));
 const radius=90;
 for(const [center,shift,pace] of knots){
  const first=Math.max(0,Math.ceil((center-radius)/track.ds));
  const last=Math.min(track.n-1,Math.floor((center+radius)/track.ds));
  for(let i=first;i<=last;i++){
   const f=1-Math.abs(center-i*track.ds)/radius,w=f*f*(3-2*f);
   const p=pts[i],normal=track.pts[i];
   p.x+=normal.nx*shift*w;p.z+=normal.nz*shift*w;p.offset+=shift*w;
   speeds[i]+=line.profiles.get(100).speeds[i]*pace*w;
  }
 }
 return {...line,pts,profiles:new Map([[100,{speeds}]])};
}
const cache=new WeakMap();
export function installRacingLine(track,data){
 if(data.version!==1||data.trackId!==track.id||data.length!==track.length||data.pts.length!==track.n||data.bounds.length!==track.n)throw Error('AI plan does not match circuit; rebuild the AI plan.');
 // Offline line optimization moves points. Derive offsets from those actual
 // positions instead of retaining stale offsets from the original centre line.
 const points=pts=>pts.map((p,i)=>({...p,offset:(p.x-track.pts[i].x)*track.pts[i].nx+(p.z-track.pts[i].z)*track.pts[i].nz}));
 const result={...track,pts:points(data.pts),bounds:data.bounds,seedTime:data.seedTime,plannedTime:data.plannedTime,profiles:new Map(data.profiles.map(([skill,p])=>[skill,{...p,speeds:Float64Array.from(p.speeds)}]))};
 // Keep the controller plan intact while tuning the keyboard driver against
 // full-physics laps. Both plans use the same vehicle and circuit boundaries.
 for(const profile of ['keyboard','controller'])if(data[profile]){
  const plan=data[profile];
  if(plan.pts.length!==track.n)throw Error(profile+' AI plan does not match circuit.');
  result[profile]={...result,pts:points(plan.pts),bounds:plan.bounds||data.bounds,profiles:new Map(plan.profiles.map(([skill,p])=>[skill,{...p,speeds:Float64Array.from(p.speeds)}]))};
  if(track.id==="gb-1948"&&result[profile].profiles.has(100))result[profile].expert=expertLine(track,result[profile],silverstonePace[profile]);
 }
 cache.set(track,result);return result;
}
export function racingLine(track,surface){if(cache.has(track))return cache.get(track);if(typeof window!=='undefined')throw Error('AI plan is not loaded. Reload the page.');const n=track.n,offset=new Float64Array(n),points=track.pts;const bounds=points.map(p=>{const max=Math.min(10,p.width/2-1),limits=[];for(const sign of [-1,1]){let edge=0;for(let d=.25;d<=max;d+=.25){const r=surface({x:p.x+p.nx*d*sign,z:p.z+p.nz*d*sign,y:p.y,yaw:Math.atan2(p.tx,p.tz),u:30});if(r.wheelsOff>2||(r.unsafeWheels??r.wheelsOff)>0||r.hit)break;edge=d;}limits.push(Math.max(0,edge-.3));}return limits;});
 // Minimize bending, not path length: neighbour averaging pulls every
 // corner toward its inside and is not a minimum-curvature seed.
 const xx=Float64Array.from(points,p=>p.x),zz=Float64Array.from(points,p=>p.z);
 for(let pass=0;pass<30000;pass++)for(let i=0;i<n;i++){
  const a=(i+n-1)%n,b=(i+1)%n,c=(i+n-2)%n,d=(i+2)%n,p=points[i];
  const gx=6*xx[i]-4*(xx[a]+xx[b])+xx[c]+xx[d],gz=6*zz[i]-4*(zz[a]+zz[b])+zz[c]+zz[d];
  offset[i]=clamp(offset[i]-.07*(gx*p.nx+gz*p.nz),-bounds[i][0],bounds[i][1]);
  xx[i]=p.x+p.nx*offset[i];zz[i]=p.z+p.nz*offset[i];
 }

 // Improve total predicted lap time with smooth, bounded lateral moves.
 // Whole-lap scoring propagates each exit's benefit into the following straight.
 let best=geometry(points,offset),profile=speedProfile(best,100),seedTime=profile.time;
 for(const span of [144,72,36,18].map(m=>Math.max(3,Math.round(m/track.ds))))for(const amount of [2,-2,1,-1,.4,-.4]){
  for(let center=0;center<n;center+=span){
   const candidate=Float64Array.from(offset);
   for(let j=-span;j<=span;j++){const i=(center+j+n)%n;
    candidate[i]=clamp(candidate[i]+amount*.5*(1+Math.cos(Math.PI*j/span)),-bounds[i][0],bounds[i][1]);
   }
   const trial=geometry(points,candidate),v=speedProfile(trial,100);
   if(v.time<profile.time-.0001){offset.set(candidate);best=trial;profile=v;}
  }
 }
 const result={...track,pts:best,bounds,seedTime,plannedTime:profile.time,profiles:new Map([[100,profile]])};
 cache.set(track,result);return result;
}
function geometry(points,offset){
 const n=points.length,pts=points.map((p,i)=>({...p,x:p.x+p.nx*offset[i],z:p.z+p.nz*offset[i],offset:offset[i]}));
 for(let i=0;i<n;i++){
  const a=pts[(i+n-2)%n],p=pts[i],b=pts[(i+2)%n],ax=p.x-a.x,az=p.z-a.z,bx=b.x-p.x,bz=b.z-p.z;
  const la=Math.hypot(ax,az),lb=Math.hypot(bx,bz),chord=Math.hypot(b.x-a.x,b.z-a.z);
  p.curve=2*(ax*bz-az*bx)/Math.max(.001,la*lb*chord);
  p.segment=Math.hypot(pts[(i+1)%n].x-p.x,pts[(i+1)%n].z-p.z);p.tx=(b.x-a.x)/chord;p.tz=(b.z-a.z)/chord;p.nx=-p.tz;p.nz=p.tx;
 }
 return pts;
}
// Approximate vehicle envelope calibrated against full-physics laps, not a
// tyre-force oracle. The skill factor adjusts planning only, never physical grip.
// A forward/backward cyclic sweep accounts for acceleration, braking, lateral
// grip already consumed in turns, and the corner beyond the start/finish line.
export function speedProfile(pts,skill=100){
 const p=vehicles.formula,n=pts.length,k=clamp(skill,0,100)/100,v=new Float64Array(n),top=65+30*k;
 const lateral=speed=>4*tyreCapacity((p.mass*9.81+p.aero*speed*speed)/4,p)/p.mass*(.55+.25*k);
 for(let i=0;i<n;i++){
  let lo=5,hi=top;
  for(let j=0;j<12;j++){const mid=(lo+hi)/2;if(mid*mid*Math.abs(pts[i].curve)<=lateral(mid))lo=mid;else hi=mid;}
  v[i]=lo;
 }
 for(let pass=0;pass<5;pass++){
  for(let i=n-1;i>=0;i--){
   const next=(i+1)%n,speed=v[next],lat=speed*speed*Math.abs(pts[next].curve),cap=lateral(speed);
   const available=Math.sqrt(Math.max(0,1-(lat/cap)**2));
   const brake=Math.min(p.brakes/p.mass,cap)*available+p.drag*speed*speed/p.mass;
   v[i]=Math.min(v[i],Math.sqrt(speed*speed+2*Math.max(1,brake)*pts[i].segment));
  }
  for(let i=0;i<n;i++){
   const next=(i+1)%n,speed=v[i],lat=speed*speed*Math.abs(pts[i].curve),cap=lateral(speed);
   const available=Math.sqrt(Math.max(0,1-(lat/cap)**2));
   const drive=Math.min(p.drive,p.power/Math.max(10,speed))/p.mass;
   const accel=Math.max(.2,Math.min(drive,cap*available)-p.drag*speed*speed/p.mass);
   v[next]=Math.min(v[next],Math.sqrt(speed*speed+2*accel*pts[i].segment));
  }
 }
 let time=0;for(let i=0;i<n;i++)time+=2*pts[i].segment/(v[i]+v[(i+1)%n]);
 return {speeds:v,time};
}
export function plannedSpeed(line,s,skill){
 if(!line.profiles.has(skill))line.profiles.set(skill,speedProfile(line.pts,skill));
 const v=line.profiles.get(skill).speeds,u=((s%line.length)+line.length)%line.length/line.ds,i=Math.floor(u),f=u-i;
 return v[i]*(1-f)+v[(i+1)%line.n]*f;
}
