import assert from 'node:assert/strict';
import fs from 'node:fs';
import {tyreContact} from './tyre-contact.js';
import {cleanGraphics,graphicsPresets} from './graphics-settings.js';
import {loadRaceWorld} from './race-world.mjs';
import {AIRace,gridCar} from './data/render-driver/ai-race.js';
import {installRacingLine} from './data/render-driver/ai-line.js';
import {RaceAero} from './race-aero.js';
const flat={height:()=>0},none={height:()=>null};
assert.deepEqual(tyreContact(flat,none,flat,0,0,0,0),{height:0,grip:1,drag:0});
const kerb={height:x=>x>0?.04:null};let prev=0,maxJump=0;
for(let x=-.3;x<=.3;x+=.005){const p=tyreContact(flat,kerb,flat,x,0,0,0);maxJump=Math.max(maxJump,Math.abs(p.height-prev));prev=p.height;assert.ok(p.height>=-1e-9&&p.height<=.04000001);assert.equal(p.grip,1);}
assert.ok(maxJump<.035,'patch splits the 4 cm edge into smaller load transitions');
assert.equal(tyreContact(flat,kerb,flat,.01,0,0,0,false).height,.04);
assert.equal(cleanGraphics({scale:100,shadows:999,contact:'false'}).scale,1);
assert.equal(cleanGraphics(graphicsPresets.low).contact,false);
const {track,surface}=loadRaceWorld();installRacingLine(track,JSON.parse(fs.readFileSync('data/gb-1948-render-ai-plan.json')));
const report={maxJump,pace:[]};
for(const profile of ['keyboard','controller'])for(const contact of [false,true]){
 const surf=c=>surface(c,{contact});const race=new AIRace(track,surf,{count:1,difficulty:100,profile,laps:3}),b=race.bots[0],p=gridCar(track,0,surf),aero=new RaceAero(track);race.player.finish=0;
 let last=0,times=[],off=0;const begin=performance.now();
 for(let n=0;n<120*400&&b.finish===null;n++){const t=n/120;aero.update([{...b,road:surf(b.car),input:{...b.control,autoDrs:true}}],1/120,t,true);race.tick(1/120,t,p);if(surf(b.car).wheelsOff===4)off++;if(b.completed>times.length){times.push(t-last);last=t;}}
 const r={profile,contact,times,off,recoveries:b.recoveries,elapsedMs:performance.now()-begin};report.pace.push(r);console.log(JSON.stringify(r));assert.equal(times.length,3);
 assert.equal(race.enhancement,0);
 assert.equal(b.recoveries,0);
 assert.equal(off,0,profile+' must stay within normal limits');
 assert.ok(times.slice(1).every(t=>t<=95),profile+' must sustain 1:35 on equal equipment');
}
fs.writeFileSync('analysis/tyre-contact-validation.json',JSON.stringify(report,null,2));
for(const profile of ['keyboard','controller']){const [before,after]=report.pace.filter(r=>r.profile===profile);assert.ok(after.times[1]<=before.times[1]+.1,'no material AI pace loss: '+profile);assert.ok(after.off<=before.off,'no additional four-wheel excursions: '+profile);}
console.log('PASS: footprint support, basic mode, settings validation and matched AI pace.');
