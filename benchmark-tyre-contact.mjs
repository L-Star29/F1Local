import fs from 'node:fs';
import {loadRaceWorld} from './race-world.mjs';
import {sample} from './tracks.js';
const {track,surface}=loadRaceWorld(),poses=[];
for(let i=0;i<2000;i++){const p=sample(track,track.length*i/2000);poses.push({x:p.x+p.nx*(i%5-2)*2,z:p.z+p.nz*(i%5-2)*2,yaw:Math.atan2(p.tx,p.tz)});}
const result=[];
for(const contact of [false,true]){for(const p of poses)surface(p,{contact});const batches=[];for(let run=0;run<5;run++){const start=performance.now();for(let repeat=0;repeat<5;repeat++)for(const p of poses)surface(p,{contact});batches.push((performance.now()-start)/10000);}batches.sort((a,b)=>a-b);result.push({contact,medianMsPerCarQuery:batches[2],threeCarsOneQueryMs:batches[2]*3});}
fs.writeFileSync('analysis/tyre-contact-performance.json',JSON.stringify(result,null,2));console.log(result);
