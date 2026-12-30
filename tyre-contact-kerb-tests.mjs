import assert from 'node:assert/strict';
import {tyreContact} from './tyre-contact.js';
import {newCar,step} from './physics.js';
import {step as controllerStep} from './controller-physics.js';
const road={height:()=>0},kerb={height:x=>x>=0&&x<.6?.04:null};
for(const profile of ['keyboard','controller']){
 const results=[];
 for(const detailed of [false,true]){
 const car=newCar({x:0,y:0,z:0,tx:0,tz:1});car.u=45;let peak=0,previous=0,lift=0;
 for(let n=0;n<360;n++){
 const patch=tyreContact(road,kerb,road,(n-120)*.025,0,0,0,detailed);
 const surface={y:0,width:20,offset:0,wheelGrip:[1,1,1,1],wheelHeights:[patch.height,0,0,0]};
 (profile==='keyboard'?step:controllerStep)(car,{steer:n<240?.5:0,throttle:1,brake:0,analog:profile==='controller'},surface,'formula',1/120,{assists:'none',gears:'auto'});
 if(n>100&&n<180)peak=Math.max(peak,Math.abs(car.r-previous)*120);previous=car.r;lift=Math.max(lift,Math.abs(car.y));
 assert.ok(car.tyres.every(t=>t.load>=0&&Math.hypot(t.fx,t.fy)<=t.capacity+1e-6));
 }
 results.push({detailed,peak,lift});
 }
 console.log(profile,results);assert.ok(results[1].peak<results[0].peak,'footprint reduces loaded-kerb yaw impulse');assert.ok(results[1].lift<.04);
 assert.ok(results[1].peak<4 && results[0].peak<5,'4 cm kerb should not kick the steering');
 assert.ok(results[1].lift>.005,'body must still respond to the kerb');
}
