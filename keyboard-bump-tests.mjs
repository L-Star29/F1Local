import assert from 'node:assert/strict';
import {newCar,step} from './physics.js';
// A short 4 cm mesh/kerb edge under a loaded front tyre used to produce
// 13–15 rad/s² yaw impulses. Test both turn directions at three speeds.
for(const speed of [25,45,70])for(const side of [0,1]){
 const c=newCar({x:0,y:0,z:0,tx:0,tz:1});c.u=speed;
 let previous=0,peak=0,maxHeight=0;
 for(let n=0;n<480;n++){
  const heights=[0,0,0,0];if(n>=120&&n<126)heights[side]=.04;
  step(c,{steer:n<240?(side?-1:1):0,throttle:1,brake:0},
   {y:0,width:20,offset:0,wheelGrip:[1,1,1,1],wheelHeights:heights},'formula',1/120,{assists:'none',gears:'auto'});
  if(n>=120&&n<180)peak=Math.max(peak,Math.abs(c.r-previous)*120);
  previous=c.r;maxHeight=Math.max(maxHeight,Math.abs(c.y));
  assert.ok(c.tyres.every(t=>t.load>=0&&Math.hypot(t.fx,t.fy)<=t.capacity+1e-6));
 }
 assert.ok(peak<9,'loaded-wheel yaw kick: '+peak);
 assert.ok(maxHeight<.04,'small edge must not launch the chassis');
 assert.ok(Math.abs(c.suspension.roll)<.0001&&Math.abs(c.y)<.0001,'body settles');
}
console.log('PASS: six mirrored loaded-kerb cases; bounded yaw kick, body motion and tyre forces.');
