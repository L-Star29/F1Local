import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {gunzipSync} from 'node:zlib';
import {LapRecorder} from './lap-recorder.js';
import {newCar} from './controller-physics.js';
import {sharedRecording,consentVersion,maxSamples} from './telemetry-schema.js';
import {createTelemetryService} from './telemetry-server.mjs';
const recorder=new LapRecorder();recorder.start({track:'gb-1948',drivingProfile:'controller',controllerModel:'Joy-Con PRIVATE DEVICE ID',name:'PRIVATE NAME',token:'SECRET',controllerSettings:{tc:true,abs:true,deadzone:.06,private:'SECRET'},skill:100,laps:3});
const car=newCar({x:0,z:0,y:0,tx:0,tz:1});recorder.capture(0,[{id:'you',car,lap:1,s:0,off:0,finished:false}]);
const clean=sharedRecording(recorder.session),text=JSON.stringify(clean);
assert.ok(!text.includes('PRIVATE')&&!text.includes('SECRET'));assert.equal(clean.controllerFamily,'Nintendo');
assert.deepEqual(sharedRecording(clean),clean,'server sanitization preserves the client-approved payload');
assert.throws(()=>sharedRecording({...recorder.session,samples:Array(maxSamples+1).fill(recorder.session.samples[0])}));
const invalid=structuredClone(recorder.session);invalid.samples[0][1]='someone-online';assert.throws(()=>sharedRecording(invalid));
invalid.samples[0][1]='you';invalid.samples[0][4]='name';assert.throws(()=>sharedRecording(invalid));
const calls=[];let stamp=Date.now();
const service=createTelemetryService({env:{TELEMETRY_ENABLED:'true',SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test-only',TELEMETRY_BUCKET:'driving-telemetry'},now:()=>stamp,request:async(url,options)=>{calls.push({url,options});return {ok:true};}});
async function invoke(svc,endpoint,data,ip='test'){
 const req=Readable.from(data===undefined?[]:[Buffer.from(JSON.stringify(data))]);req.method=data===undefined?'GET':'POST';req.socket={remoteAddress:ip};
 let result;await svc.handle(req,{},new URL('http://localhost'+endpoint),(_,status,body)=>result={status,body});return result;
}
assert.equal((await invoke(createTelemetryService({env:{}}),'/api/telemetry/config')).body.enabled,false);
assert.equal((await invoke(createTelemetryService({env:{}}),'/api/telemetry',{})).status,503);
assert.equal((await invoke(service,'/api/telemetry',{recording:clean})).status,400);assert.equal(calls.length,0);
const upload=await invoke(service,'/api/telemetry',{recording:clean,consentVersion});assert.equal(upload.status,201);
assert.match(calls[0].url,/\/storage\/v1\/object\/driving-telemetry\/recordings\/[a-f0-9-]+\.json.gz$/);
const stored=JSON.parse(gunzipSync(calls[0].options.body));assert.equal(stored.controllerFamily,'Nintendo');assert.ok(!JSON.stringify(stored).includes('PRIVATE'));
assert.equal((await invoke(service,'/api/telemetry/delete',{...upload.body,token:'0'.repeat(64)})).status,403);
assert.equal((await invoke(service,'/api/telemetry/delete',upload.body)).status,200);
assert.equal(calls[1].options.method,'DELETE');assert.deepEqual(JSON.parse(calls[1].options.body),{prefixes:['recordings/'+upload.body.id+'.json.gz']});
const modernCalls=[];
const modern=createTelemetryService({env:{TELEMETRY_ENABLED:'true',SUPABASE_URL:'https://example.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_test-only'},request:async(url,options)=>{modernCalls.push(options);return {ok:true};}});
const modernUpload=await invoke(modern,'/api/telemetry',{recording:clean,consentVersion});assert.equal(modernUpload.status,201);
assert.equal((await invoke(modern,'/api/telemetry/delete',modernUpload.body)).status,200);
for(const call of modernCalls){assert.equal(call.headers.apikey,'sb_secret_test-only');assert.equal(call.headers.Authorization,undefined,'opaque secret keys must not be sent as JWTs');}
assert.equal(calls[0].options.headers.Authorization,'Bearer test-only','legacy key authentication stays supported');
for(let n=0;n<12;n++)await invoke(service,'/api/telemetry',{consentVersion,recording:clean},'rate-test');
assert.equal((await invoke(service,'/api/telemetry',{consentVersion,recording:clean},'rate-test')).status,429);
stamp+=3600001;assert.equal((await invoke(service,'/api/telemetry',{consentVersion,recording:clean},'rate-test')).status,201);
const failing=createTelemetryService({env:{TELEMETRY_ENABLED:'true',SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test-only'},request:async()=>({ok:false})});
assert.equal((await invoke(failing,'/api/telemetry',{consentVersion,recording:clean})).status,400);
console.log('PASS: opt-in gate, disabled service, schema/privacy filtering, solo-only IDs, size bounds, compressed private uploads, signed deletion, rate limit and storage failure. No external network used.');

// Exercise client consent transitions with a minimal DOM adapter and fake fetch.
// This verifies the privacy gate, not visual layout.
const {createTelemetrySharing}=await import('./telemetry-sharing.js');
class Element {constructor(){this.children=new Map();}append(){}insertBefore(){}setAttribute(k,v){this[k]=v;}querySelector(s){if(!this.children.has(s))this.children.set(s,new Element());return this.children.get(s);}}
const elements=[],nodes=new Map(),saved=new Map(),clientCalls=[];let disabled=0;
const originalFetch=globalThis.fetch;
globalThis.document={createElement(){const e=new Element();elements.push(e);return e;},getElementById(id){if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);}};
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)}});
globalThis.fetch=async(url,options)=>{clientCalls.push({url,options});return {ok:true,json:async()=>url.endsWith('/config')?{enabled:true,consentVersion}:upload.body};};
try{
 const client=createTelemetrySharing({getBase:async()=>'',onDisable:()=>disabled++});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(client.allowed,false);await client.share(recorder.session);assert.equal(clientCalls.length,1,'no upload without explicit opt-in');
 elements[0].querySelector('[data-no]').onclick();await client.share(recorder.session);assert.equal(clientCalls.length,1,'decline must block uploads');
 const toggle=elements[1].querySelector('[data-toggle]');toggle.onclick();assert.equal(client.allowed,true);
 await client.share(recorder.session);assert.equal(clientCalls.length,2);
 await client.share(recorder.session);assert.equal(clientCalls.length,2,'same data cannot be uploaded twice');
 recorder.capture(.2,[{id:'you',car,lap:1,s:1,off:0,finished:false}]);await client.share(recorder.session);
 assert.equal(JSON.parse(clientCalls.at(-1).options.body).recording.samples.length,1,'later pause sends only new samples');
 toggle.onclick();assert.equal(client.allowed,false);assert.equal(disabled,2);
 recorder.capture(.4,[{id:'you',car,lap:1,s:2,off:0,finished:false}]);await client.share(recorder.session);assert.equal(clientCalls.length,3);
 console.log('PASS: client sends no telemetry before consent or after opt-out, and does not duplicate pause chunks.');
}finally{globalThis.fetch=originalFetch;delete globalThis.document;delete globalThis.localStorage;}
