import assert from 'node:assert/strict';
import fs from 'node:fs';
import {AIRace} from './data/render-driver/ai-race.js';
import {installRacingLine} from './data/render-driver/ai-line.js';
import {loadRaceWorld} from './race-world.mjs';
import {sample} from './tracks.js';
import {newCar} from './physics.js';
import {RaceAero} from './race-aero.js';
const {track,surface}=loadRaceWorld();installRacingLine(track,JSON.parse(fs.readFileSync('data/gb-1948-render-ai-plan.json')));
for(const profile of ['keyboard','controller'])for(const [start,speed,zone]of [[1100,60,0],[4050,75,1]])for(const offset of [-2,0,2]){
 const race=new AIRace(track,surface,{count:1,difficulty:100,aggression:100,laps:3,profile}),bot=race.bots[0],aero=new RaceAero(track);
 const make=(s,u,side=0)=>{const p=sample(race.line,s),centre=sample(track,s);return {...newCar({...p,x:p.x+centre.nx*side,z:p.z+centre.nz*side}),u};};
 bot.car=make(start,speed+4);bot.progress=bot.previousS=start;bot.reaction=0;
 // The lead car is deliberately not named 'you': the previous driver ignored it.
 race.player.id='ai-leader';race.player.progress=race.player.previousS=start+30;
 const leader=make(start+30,speed,offset);
 // Fixture starts inside the zone, with eligibility already earned at detection.
 aero.state(bot.id).eligible[zone]=true;
 let contacts=0,off=0,passed=false,drsFrames=0,maxOffset=0;
 for(let n=0;n<120*8;n++){
  const expected=make(start+30+speed*n/120,speed,offset);Object.assign(leader,expected);
  race.player.car=leader;
  aero.update([{...race.player,car:leader,road:surface(leader),input:{}},{...bot,road:surface(bot.car),input:{...bot.control,autoDrs:true}}],1/120,n/120,true);
  drsFrames+=Number(bot.car.drsOpen);race.tick(1/120,n/120,leader);
  contacts+=Number(Math.hypot(leader.x-expected.x,leader.z-expected.z)>1e-5);
  off+=Number(surface(bot.car).wheelsOff===4);maxOffset=Math.max(maxOffset,Math.abs(bot.offset));
  if(bot.progress-race.player.progress>11){passed=true;break;}
 }
 console.log({profile,start,offset,passed,contacts,off,drsFrames,maxOffset});
 assert.ok(drsFrames>0,'AI must use eligible DRS');
 assert.ok(passed,'AI must complete the pass, not push the leader');
 assert.equal(contacts,0);assert.equal(off,0);
}
// Both alternate lines are considered, but an occupied side is not a passing lane.
{
 const race=new AIRace(track,surface,{count:1,difficulty:100,aggression:100}),bot=race.bots[0];
 const make=(s,offset=0)=>{const p=sample(track,s);return {...newCar({...p,x:p.x+p.nx*offset,z:p.z+p.nz*offset}),u:70};};
 bot.car=make(4100);bot.progress=bot.previousS=4100;
 const ahead={id:'ai-ahead',car:make(4130)},blocked={id:'ai-beside',car:make(4130,3.2)};
 const input=race.controls(bot,surface(bot.car),[ahead,blocked],.05);
 assert.equal(bot.passTarget,'ai-ahead');assert.equal(bot.passSide,-1,'use the free side instead of steering into another car');
 assert.ok(input.throttle>0);
 // A trailing car on the same line must not make the leader swerve.
 const leader=structuredClone(bot);leader.passTarget=null;leader.passSide=0;leader.offset=0;
 const clear=race.controls(structuredClone(leader),surface(leader.car),[],.05);
 const following=race.controls(leader,surface(leader.car),[{id:'ai-behind',car:make(4096)}],.05);
 assert.equal(following.steer,clear.steer);
}
console.log('PASS: DRS passes against non-player cars, free-side selection, and no reaction to a car following behind.');
