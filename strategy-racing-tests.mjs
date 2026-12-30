import fs from 'node:fs';
import assert from 'node:assert/strict';
import {AIRace,gridCar} from './data/render-driver/ai-race.js';
import {installRacingLine} from './data/render-driver/ai-line.js';
import {loadRaceWorld} from './race-world.mjs';
import {RaceAero} from './race-aero.js';
const {track,surface:raw}=loadRaceWorld();
installRacingLine(track,JSON.parse(fs.readFileSync('data/gb-1948-render-ai-plan.json')));
const cache=new WeakMap();
function surface(c){
 const prev=cache.get(c);
 if(prev&&c.x===prev.x&&c.z===prev.z&&c.yaw===prev.yaw)return prev.road;
 const road=raw(c);cache.set(c,{x:c.x,z:c.z,yaw:c.yaw,road});return road;
}
const [profile='keyboard',length='8',grid='1',skill='100']=process.argv.slice(2);
const laps=+length,race=new AIRace(track,surface,{profile,laps,count:+grid,difficulty:+skill,aggression:100,strategy:true});
const player=gridCar(track,0,surface),aero=new RaceAero(track);race.player.finish=0;
const rows=race.bots.map(()=>({lap:0,last:0,off:new Set(),wall:new Set()}));
for(let n=0;n<120*(laps*155+80)&&race.bots.some(b=>b.finish===null);n++){
 const t=n/120;
 aero.update(race.bots.filter(b=>b.finish===null).map(b=>({...b,road:surface(b.car),input:{...b.control,autoDrs:true}})),1/120,t,true);
 race.tick(1/120,t,player);
 race.bots.forEach(({car:c,completed},i)=>{
  const r=surface(c),m=rows[i];
  if(!c.pit&&r.wheelsOff===4)m.off.add(Math.floor(r.s/50)*50);
  if(c.pit&&r.hit)m.wall.add(c.pit.i);
  if(completed>m.lap){
   console.log(i,completed,(t-m.last).toFixed(2),c.stint.id,Math.round(c.wear*100),Math.round(c.temp),[...m.off],[...m.wall]);
   m.lap=completed;m.last=t;
  }
 });
}
for(const [i,b] of race.bots.entries()){
 assert.equal(b.completed,laps);assert.equal(b.recoveries,0);assert.equal(b.penalty,0);
 assert.equal(rows[i].wall.size,0);assert.equal(rows[i].off.size,0);
}
