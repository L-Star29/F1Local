import assert from 'node:assert/strict';
import {mkdtemp,readFile,unlink,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import {syncTelemetry} from './sync-telemetry.mjs';
const directory=await mkdtemp(path.join(tmpdir(),'f1-telemetry-test-'));
const name='11111111-1111-4111-8111-111111111111.json.gz',recording={version:5,columns:['t'],samples:[[0]]};
let downloads=0;
const options={directory,env:{SUPABASE_URL:'https://example.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_test'},request:async(url,options)=>{
 assert.equal(options.headers.apikey,'sb_secret_test');assert.equal(options.headers.Authorization,undefined);
 if(url.includes('/object/list/'))return Response.json([{name},{name:'../../escape.json.gz'}]);
 assert.ok(url.endsWith('/recordings/'+name));downloads++;return new Response(gzipSync(JSON.stringify(recording)));
}};
try{
 assert.equal((await syncTelemetry(options)).downloaded,1);
 assert.deepEqual(JSON.parse(await readFile(path.join(directory,name.slice(0,-3)),'utf8')),recording);
 const second=await syncTelemetry(options);assert.equal(second.downloaded,0);assert.equal(second.existing,1);assert.equal(second.skipped,1);assert.equal(downloads,1);
 await assert.rejects(syncTelemetry({...options,env:{}}),/Set SUPABASE_URL/);
 await assert.rejects(syncTelemetry({...options,request:async()=>new Response('',{status:401})}),/HTTP 401/);
 console.log('PASS: private download, decompression, incremental sync, unsafe names rejected, missing credentials and auth failure.');
}finally{await unlink(path.join(directory,name.slice(0,-3))).catch(()=>{});await rmdir(directory);}
