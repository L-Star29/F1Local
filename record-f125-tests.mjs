import assert from 'node:assert/strict';
import {createSocket} from 'node:dgram';
import {once} from 'node:events';
import {mkdtempSync,readFileSync,readdirSync,rmdirSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRecording,decode,listen,wheelContact} from './record-f125.mjs';

const uid=18446744073709551613n,slot=3;
function packet(id,size,{session=uid,player=slot,frame=0x10203040,gameFrame=0x01020304,t=428}={}){
 const b=Buffer.alloc(size);
 b.writeUInt16LE(2025);
 b[2]=25;b[5]=1;b[6]=id;
 b.writeBigUInt64LE(session,7);
 b.writeFloatLE(t,15);
 b.writeUInt32LE(gameFrame,19);
 b.writeUInt32LE(frame,23);
 b[27]=player;b[28]=255;
 return b;
}
function event(code,options){
 const b=packet(3,45,options);
 b.write(code,29);
 return b;
}
const controls=packet(6,1352),c=29+60*slot;
controls.writeUInt16LE(307,c);
controls.set([0,1,0,1],c+56);
const sample=decode(controls);
assert.equal(sample.kmh,307);
assert.equal(sample.frame,0x10203040);
assert.equal(sample.gameFrame,0x01020304);
assert.deepEqual(sample.terrain,[0,1,0,1]);
assert.deepEqual(sample.contact,{tarmac:['RL','FL'],kerb:['RR','FR']});
assert.deepEqual(wheelContact([4,0,4,0]),{gravel:['RL','FL'],tarmac:['RR','FR']});
assert.deepEqual(wheelContact([7,7,0,0]),{grass:['RL','RR'],tarmac:['FL','FR']});
assert.deepEqual(wheelContact([4,4,7,7]),{gravel:['RL','RR'],grass:['FL','FR']});
assert.deepEqual(wheelContact([1,1,1,1]),{kerb:['RL','RR','FL','FR']});
assert.deepEqual(wheelContact([0,1,7,255]).unknown,['FR']);
assert.ok(!('offTrack' in sample));

const motion=packet(0,1349);
for(const [i,x,z] of [[slot,100,50],[1,102,49],[2,97,55],[4,130,50]]){
 const a=29+60*i;
 motion.writeFloatLE(x,a);motion.writeFloatLE(z,a+8);
 motion.writeInt16LE(32767,a+28);motion.writeInt16LE(32767,a+30);
}
assert.deepEqual(decode(motion).nearby,[{slot:1,aheadM:-1,rightM:2},{slot:2,aheadM:5,rightM:-3}]);
assert.equal(decode(packet(0,1349)).nearby,null);

const session=packet(1,753);
session.writeUInt16LE(5891,33);
session[36]=7;
session[669]=80;
session[722]=1;
assert.equal(decode(session).trackLengthM,5891);
assert.equal(decode(session).trackId,7);
assert.equal(decode(session).aiDifficulty,80);
assert.equal(decode(session).cornerCuttingStringency,1);
const lap=packet(2,1285),l=29+57*slot;
lap.writeFloatLE(3150,l+20);
lap.set([2,5,0,0,1,0,3,4,2,1,0],l+32);
const race=decode(lap);
assert.equal(race.position,2);
assert.equal(race.lap,5);
assert.equal(race.invalid,0);
assert.equal(race.penaltySeconds,3);
assert.equal(race.totalWarnings,4);
assert.equal(race.cornerCuttingWarnings,2);
assert.equal(race.unservedDriveThrough,1);

const flash=event('FLBK');
flash.writeUInt32LE(30123,33);flash.writeFloatLE(424.5,37);
assert.equal(decode(flash).targetGameFrame,30123);
assert.equal(decode(flash).targetT,424.5);
const penalty=event('PENA');
penalty.set([5,7,slot,8,2,5,1],33);
assert.deepEqual(decode(penalty),{type:'event',code:'PENA',frame:sample.frame,gameFrame:sample.gameFrame,
 t:428,playerSlot:slot,penaltyType:5,infringementType:7,slot,otherSlot:8,timeSeconds:2,lap:5,placesGained:1});
const collision=event('COLL'),pass=event('OVTK');
collision.set([8,slot],33);pass.set([slot,8],33);
assert.equal(decode(collision).otherSlot,slot);
assert.equal(decode(pass).passingSlot,slot);
assert.equal(decode(pass).passedSlot,8);
for(const b of [event('BUTN'),flash.subarray(0,44),Buffer.alloc(10),packet(6,1352,{player:255})]){
 assert.equal(decode(b),undefined);
}
for(const [offset,value] of [[5,2],[0,0]]){
 const b=Buffer.from(lap);b[offset]=value;
 assert.equal(decode(b),undefined);
}

const accept=createRecording();
const start=event('SSTA',{player:255,t:0});
const [marker,first]=accept(start);
assert.equal(marker.schema,2);
assert.equal(marker.sessionUid,String(uid));
assert.equal(first.code,'SSTA');
assert.equal(accept(lap).length,1);
assert.equal(accept(flash)[0].segment,1);
const earlier=packet(2,1285,{frame:sample.frame-1,t:400});
assert.equal(accept(earlier)[0].clockBackFrom,undefined);
const rewound=packet(2,1285,{frame:sample.frame+1,gameFrame:30123,t:424.5});
assert.equal(accept(rewound)[0].clockBackFrom.distanceM,3150);
assert.equal(accept(rewound)[0].clockBackFrom,undefined);
const restart=packet(2,1285,{session:uid-1n,t:0});
const [next,reset]=accept(restart);
assert.equal(next.segment,2);
assert.equal(reset.clockBackFrom,undefined);
assert.equal(accept(earlier)[0].segment,1);
assert.equal(accept(restart).length,1);

// Exercise the real UDP and JSONL path on loopback, with no PS5 or existing files.
const folder=mkdtempSync(join(tmpdir(),'f125-test-'));
const {socket,stop}=listen(folder,0,'127.0.0.1'),client=createSocket('udp4');
let path;
try{
 await once(socket,'listening');
 for(const data of [start,session,motion,controls,lap,penalty,pass,collision,flash,rewound,
  packet(5,1133),packet(7,1239),packet(10,1041),packet(13,273),event('SEND'),restart]){
  const delivered=once(socket,'message',{signal:AbortSignal.timeout(3000)});
  client.send(data,socket.address().port,'127.0.0.1');
  await delivered;
 }
 stop();
 const files=readdirSync(folder);
 assert.equal(files.length,1);
 path=join(folder,files[0]);
 const rows=readFileSync(path,'utf8').trim().split('\n').map(line=>JSON.parse(line));
 assert.equal(rows.length,18);
 assert.deepEqual(rows.filter(r=>r.type==='start').map(r=>r.segment),[1,2]);
 assert.deepEqual(rows.find(r=>r.type==='controls').contact,sample.contact);
 assert.equal(rows.filter(r=>r.clockBackFrom).length,1);
 assert.deepEqual(rows.filter(r=>r.code).map(r=>r.code),['SSTA','PENA','OVTK','COLL','FLBK','SEND']);
 assert.equal(rows.at(-1).segment,2);
}finally{
 stop();client.close();
 if(path)unlinkSync(path);
 rmdirSync(folder);
}
console.log('PASS: F1 25 surfaces, traffic, race control, flashbacks, session changes and local UDP recording.');
