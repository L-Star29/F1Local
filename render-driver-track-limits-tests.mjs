import assert from 'node:assert/strict';
import fs from 'node:fs';
import {AIRace,gridCar} from './data/render-driver/ai-race.js';
import {installRacingLine} from './data/render-driver/ai-line.js';
import {loadRaceWorld} from './race-world.mjs';
import {RaceAero} from './race-aero.js';
const {track,surface}=loadRaceWorld(),plan=JSON.parse(fs.readFileSync('data/gb-1948-render-ai-plan.json'));installRacingLine(track,plan);
for(const [profile,slots] of [
 ['keyboard',[0]],['keyboard',[1]],['keyboard',[0,1]],
 ['keyboard',[0,1,2]],['controller',[0,1,2]]
]){
 const race=new AIRace(track,surface,{profile,count:Math.max(2,slots.length),difficulty:100,aggression:100,laps:5}),aero=new RaceAero(track);
 race.bots=slots.map(i=>race.bots[i]);const p=gridCar(track,0,surface);race.player.finish=0;
 const records=race.bots.map(()=>({off:0,worst:0,errors:{}}));
 for(let i=0;i<120*560&&race.bots.some(b=>b.finish===null);i++){
 const t=i/120;aero.update(race.bots.filter(b=>b.finish===null).map(b=>({...b,road:surface(b.car),input:{...b.control,autoDrs:true}})),1/120,t,true);
 race.tick(1/120,t,p);
 race.bots.forEach((b,j)=>{const r=surface(b.car),m=records[j];if(r.wheelsOff===4){m.off++;const k=Math.floor(r.s/25)*25;m.errors[k]=(m.errors[k]||0)+1;}
 if(r.s>2750&&r.s<3350)m.worst=Math.max(m.worst,r.wheelsOff);
 });}
 assert.ok(race.bots.every(b=>b.finish!==null),'all cars must complete five laps');
 for(const record of records)assert.equal(record.off,0,JSON.stringify({profile,slots,offTrackLocations:record.errors}));
 console.log(profile,'PASS: five Silverstone laps in grid slots',slots.map(i=>i+1),'maximum wheels off at Copse exit:',records.map(r=>r.worst));
}
