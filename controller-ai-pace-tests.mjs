import fs from 'node:fs';
import assert from 'node:assert/strict';
const report=[];
import {AIRace,gridCar} from './data/render-driver/ai-race.js';
import {installRacingLine} from './data/render-driver/ai-line.js';
import {loadRaceWorld} from './race-world.mjs';
const {track,surface}=loadRaceWorld();installRacingLine(track,JSON.parse(fs.readFileSync('data/gb-1948-render-ai-plan.json')));
for(const skill of [75,80,90,100]){const race=new AIRace(track,surface,{count:1,difficulty:skill,profile:'controller',laps:3}),b=race.bots[0],player=gridCar(track,0,surface);player.x+=1000;let off=0,last=0,times=[];
for(let i=0;i<120*360&&b.finish===null;i++){race.tick(1/120,i/120,player);if(surface(b.car).wheelsOff===4)off+=1/120;if(b.completed>times.length){times.push(i/120-last);last=i/120;}}
const result={skill,times,off,recoveries:b.recoveries};report.push(result);console.log(result);assert.equal(times.length,3);assert.equal(off,0);assert.equal(b.recoveries,0);}
for(let i=1;i<report.length;i++)assert.ok(report[i].times[1]<report[i-1].times[1],'higher skill must be faster');
fs.writeFileSync('analysis/controller-ai-pace.json',JSON.stringify(report,null,2));
console.log('PASS: controller skill ladder, three laps each, no four-wheel excursions.');
