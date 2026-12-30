import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {racingLine} from './ai-line.js';
import {loadRaceWorld} from './race-world.mjs';
const sources=['tyre-contact.js','ai-line.js','physics.js','controller-physics.js','tracks.js','race-world.mjs','surface.js','track-limits.js','painted-boundary.js','data/copse-white-lines.js','data/gb-1948-model-track.json'];
// Git checks out these text sources with different line endings on Windows and Linux.
const fingerprint=createHash('sha256');for(const f of sources)fingerprint.update(fs.readFileSync(f,'utf8').replaceAll('\r\n','\n'));
const {track,surface}=loadRaceWorld(),line=racingLine(track,surface);
fs.writeFileSync('data/gb-1948-ai-plan.json',JSON.stringify({version:1,trackId:track.id,length:track.length,fingerprint:fingerprint.digest('hex'),pts:line.pts,bounds:line.bounds,seedTime:line.seedTime,plannedTime:line.plannedTime,profiles:[...line.profiles].map(([k,p])=>[k,{...p,speeds:[...p.speeds]}])}));
console.log('Built reusable Silverstone AI plan.');
