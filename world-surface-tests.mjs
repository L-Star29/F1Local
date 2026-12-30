import {tyreContact} from './tyre-contact.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {wheelBoundary} from './track-limits.js';
import {sample} from './tracks.js';
import {vehicles} from './physics.js';
// Exercise the exact browser surfaceAt function without requiring WebGL.
// This catches unbound identifiers which a syntax check/server test cannot catch.
const source=fs.readFileSync('world.js','utf8');
const body=source.slice(source.indexOf(' function surfaceAt('),source.indexOf(' function buildCar('));
const track=JSON.parse(fs.readFileSync('data/gb-1948-model-track.json'));
const flat={height:()=>0,kerbs:{height:()=>null}};
const factory=new Function('roadSurface','groundSurface','wheelBoundary','activeTrack','tyreContact','graphics',body+';return surfaceAt;');
const make=(...args)=>factory(...args,tyreContact,{contact:true});
const point=sample(track,3010),x=point.x-point.nx*12,z=point.z-point.nz*12;
const car={yaw:Math.atan2(point.tx,point.tz)};
const query=make(flat,flat,wheelBoundary,track);
const road=query(x,z,{...point,y:0},car,vehicles.formula);
assert.equal(road.wheelsOff,4,'browser applies the painted boundary using the active circuit');
assert.deepEqual(road.wheelGrip,[1,1,1,1],'boundary does not remove asphalt grip');
assert.equal(make(flat,flat,wheelBoundary,{id:'other'})(x,z,point,car,vehicles.formula).wheelsOff,0);
assert.equal(make(null,null,wheelBoundary,null)(x,z,point,car,vehicles.formula),point);
console.log('PASS: browser surface query, painted limits, other circuits and unloaded-world fallback.');
