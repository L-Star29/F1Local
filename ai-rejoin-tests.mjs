import fs from 'node:fs';
import assert from 'node:assert/strict';
const results=[];
import {AIRace,gridCar} from './data/render-driver/ai-race.js';
import {installRacingLine} from './data/render-driver/ai-line.js';
import {loadRaceWorld} from './race-world.mjs';
import {sample} from './tracks.js';
const {track,surface}=loadRaceWorld();installRacingLine(track,JSON.parse(fs.readFileSync('data/gb-1948-render-ai-plan.json')));
for(const profile of ['keyboard','controller'])for(const side of [-1,1])for(const s of [800,3050])for(const outward of [0,.15]){
 const race=new AIRace(track,surface,{count:1,difficulty:100,profile,laps:5}),b=race.bots[0],player=gridCar(track,0,surface);player.x+=1000;
 const p=sample(track,s);let offset=side*8;
 for(;Math.abs(offset)<30;offset+=side){b.car.x=p.x+p.nx*offset;b.car.z=p.z+p.nz*offset;if(surface(b.car).wheelsOff===4)break;}
 offset+=side*2;b.car.x=p.x+p.nx*offset;b.car.z=p.z+p.nz*offset;b.car.y=surface(b.car).y;b.car.yaw=Math.atan2(p.tx,p.tz);b.car.yaw-=side*outward;b.car.v=-side*outward*15;b.car.r=-side*outward;b.car.u=65;b.progress=s;b.previousS=s;
 let lateOff=0,off=0,crossings=0,previous=side,rejoined=null,worst=0;
 for(let i=0;i<120*15;i++){race.tick(1/120,10+i/120,player);const r=surface(b.car);if(r.wheelsOff===4){off+=1/120;if(i>=120*8)lateOff+=1/120;}else if(rejoined===null)rejoined=i/120;const sign=Math.sign(r.offset);if(Math.abs(r.offset)>2&&sign!==previous){crossings++;previous=sign;}worst=Math.max(worst,Math.abs(b.car.r));}
 results.push({profile,side,s,outward,offset,off,lateOff,rejoined,crossings,worst,recoveries:b.recoveries});assert.equal(b.recoveries,0);assert.equal(!!b.rejoin,false);assert.ok(off<3,JSON.stringify(results.at(-1)));assert.equal(lateOff,0);assert.ok(b.car.u>20);
}

console.log('PASS:',results.length,'forced Silverstone excursions, both profiles/sides, aligned and rotating; no recovery resets or late excursions.');
fs.writeFileSync('analysis/ai-rejoin-report.json',JSON.stringify(results,null,2));
