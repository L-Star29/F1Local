import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {createGameServer} from './race-server.mjs';
const server=createGameServer(()=>{throw Error('No model needed for static module test');});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port,seen=new Set();
async function visit(file){if(seen.has(file))return;seen.add(file);const response=await fetch(origin+'/'+file);assert.equal(response.status,200,file+' must be served');assert.match(response.headers.get('content-type'),/javascript/);const source=await response.text();for(const match of source.matchAll(/(?:from\s*|import\s*)['"]([^'"]+)['"]/g)){if(!match[1].startsWith('.'))continue;await visit(path.posix.normalize(path.posix.join(path.posix.dirname(file),match[1])));}}
try{await visit('game.js');console.log('PASS: '+seen.size+' browser modules served, including all transitive imports.');}finally{server.shutdown();}
