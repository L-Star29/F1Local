import assert from 'node:assert/strict';
import {loadRaceWorld} from './race-world.mjs';
import {sample} from './tracks.js';
import {paintedRoadContains} from './painted-boundary.js';
import {copseWhiteLines} from './data/copse-white-lines.js';
import {wheelBoundary,outsideBoundary} from './track-limits.js';
const {track,surface}=loadRaceWorld();
// White paint is legal; the adjoining paved run-off is not a normal track limit.
for(const s of [2840,2890,2950,3010,3070,3150]){
 const p=sample(track,s),limits=copseWhiteLines[s-2800];
 for(const side of [-1,1]){
  const edge=limits[side<0?0:1];
  const inside=edge-side*.12,outside=edge+side*.12;
  assert.equal(paintedRoadContains(track,p.x+p.nx*inside,p.z+p.nz*inside),true);
  assert.equal(paintedRoadContains(track,p.x+p.nx*outside,p.z+p.nz*outside),false);
 }
}
const p=sample(track,3010),x=p.x-p.nx*12,z=p.z-p.nz*12;
const r=surface({x,z,yaw:Math.atan2(p.tx,p.tz)});
assert.equal(r.surfaceOff,false,'test point must really be paved run-off');
assert.equal(r.wheelsOff,4,'paved run-off must not count as legal track');
assert.ok(r.wheelGrip.every(v=>v===1),'legal boundary must not change asphalt grip');
assert.equal(outsideBoundary(r,'normal'),true);
assert.equal(outsideBoundary(r,'none'),false);
const flat={height:()=>p.y},empty={height:()=>null};
assert.equal(wheelBoundary(flat,empty,x,z,p.y,track).normal,false);
assert.equal(wheelBoundary(flat,empty,x,z,p.y,{id:'other'}).normal,true);
assert.equal(paintedRoadContains(track,track.pts[0].x,track.pts[0].z),null);
console.log('PASS: Copse white-line edges, paved run-off rejection, unchanged grip, and other circuits unchanged.');
