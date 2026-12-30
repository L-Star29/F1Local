import {createSocket} from 'node:dgram';
import {homedir,networkInterfaces} from 'node:os';
import {join} from 'node:path';
import {openSync,writeSync,closeSync,mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

// EA F1 25 v3, packed format 2025, packet version 1.
// Packet size, per-car stride (0 for session/player-only data), row type.
const layouts={
 0:[1349,60,'motion'], 1:[753,0,'session'], 2:[1285,57,'lap'],
 3:[45,0,'event'],
 5:[1133,50,'setup'], 6:[1352,60,'controls'], 7:[1239,55,'status'],
 10:[1041,46,'wear'], 13:[273,0,'suspension']
};
const wheels=['RL','RR','FL','FR'];
const surfaces=['tarmac','kerb','concrete','rock','gravel','mud','sand','grass',
 'water','cobblestone','metal','ridged'];

// Keep the actual mixtures. No material, including tarmac, proves white-line legality.
export function wheelContact(terrain){
 const contact={};
 terrain.forEach((id,i)=>{
  const name=surfaces[id]??'unknown';
  (contact[name]??=[]).push(wheels[i]);
 });
 return contact;
}

// Project opponents into the player's local axes using the same motion packet.
// Capture car slots only. No participant, account or controller identifiers.
function nearbyCars(b,at,xyz){
 const direction=offset=>[0,2,4].map(k=>b.readInt16LE(at+offset+k)/32767);
 const forward=direction(24),right=direction(30);
 if(Math.hypot(...forward)<.9||Math.hypot(...right)<.9)return null;
 const nearby=[];
 for(let slot=0;slot<22;slot++){
  const p=29+60*slot;
  if(p===at)continue;
  const dx=b.readFloatLE(p)-xyz[0],dy=b.readFloatLE(p+4)-xyz[1],dz=b.readFloatLE(p+8)-xyz[2];
  if(!(dx*dx+dy*dy+dz*dz<=25*25))continue;
  if(!b.readInt16LE(p+24)&&!b.readInt16LE(p+26)&&!b.readInt16LE(p+28))continue;
  const project=v=>Math.round((dx*v[0]+dy*v[1]+dz*v[2])*100)/100;
  nearby.push({slot,aheadM:project(forward),rightM:project(right)});
 }
 return nearby;
}

function eventData(b){
 const code=b.toString('ascii',29,33);
 switch(code){
  case 'SSTA':case 'SEND':case 'LGOT':case 'CHQF':case 'RDFL':return {code};
  case 'FLBK':return {code,targetGameFrame:b.readUInt32LE(33),targetT:b.readFloatLE(37)};
  case 'PENA':return {code,penaltyType:b[33],infringementType:b[34],slot:b[35],
   otherSlot:b[36],timeSeconds:b[37],lap:b[38],placesGained:b[39]};
  case 'COLL':return {code,slot:b[33],otherSlot:b[34]};
  case 'OVTK':return {code,passingSlot:b[33],passedSlot:b[34]};
  case 'DTSV':return {code,slot:b[33]};
  case 'SGSV':return {code,slot:b[33],stopSeconds:b.readFloatLE(34)};
  case 'SCAR':return {code,safetyCarType:b[33],eventType:b[34]};
 }
}

export function decode(b){
 if(b.length<29||b.readUInt16LE(0)!==2025||b[5]!==1)return;
 const id=b[6],index=b[27],layout=layouts[id];
 if(!layout||b.length!==layout[0])return;
 // A session event can precede assignment of a player slot.
 if(index>=22&&!(index===255&&(id===1||id===3)))return;
 const at=29+layout[1]*index;
 const f=n=>b.readFloatLE(at+n),four=n=>[f(n),f(n+4),f(n+8),f(n+12)];
 const bytes=(n,len)=>Array.from(b.subarray(at+n,at+n+len));
 // Overall frame survives flashbacks. The normal game frame and time can rewind.
 const row={type:layout[2],frame:b.readUInt32LE(23),gameFrame:b.readUInt32LE(19),t:b.readFloatLE(15)};
 switch(id){
  case 0:{
   const xyz=[f(0),f(4),f(8)];
   return {...row,xyz,lateralG:f(36),longitudinalG:f(40),verticalG:f(44),yaw:f(48),pitch:f(52),roll:f(56),
    nearby:nearbyCars(b,at,xyz)};
  }
  case 1:return {...row,weather:b[at],trackC:b.readInt8(at+1),airC:b.readInt8(at+2),
   totalLaps:b[at+3],trackLengthM:b.readUInt16LE(at+4),sessionType:b[at+6],trackId:b.readInt8(at+7),
   paused:b[at+14],spectating:b[at+15],safetyCar:b[at+124],online:b[at+125],
   aiDifficulty:b[at+640],steeringAssist:b[at+656],brakingAssist:b[at+657],gearboxAssist:b[at+658],
   ersAssist:b[at+661],drsAssist:b[at+662],gameMode:b[at+665],ruleSet:b[at+666],
   recoveryMode:b[at+680],surfaceType:b[at+682],collisions:b[at+689],cornerCuttingStringency:b[at+693]};
  case 2:return {...row,lapMs:b.readUInt32LE(at+4),lastLapMs:b.readUInt32LE(at),
   distanceM:f(20),totalDistanceM:f(24),position:b[at+32],lap:b[at+33],pitStatus:b[at+34],sector:b[at+36],
   invalid:b[at+37],penaltySeconds:b[at+38],totalWarnings:b[at+39],cornerCuttingWarnings:b[at+40],
   unservedDriveThrough:b[at+41],unservedStopGo:b[at+42],driverStatus:b[at+44],resultStatus:b[at+45]};
  case 3:{
   const event=eventData(b);
   if(!event)return;
   return {...row,playerSlot:index,...event};
  }
  case 5:return {...row,setupBytes:bytes(0,50)};
  case 6:{
   const terrain=bytes(56,4);
   return {...row,kmh:b.readUInt16LE(at),throttle:f(2),steer:f(6),brake:f(10),gear:b.readInt8(at+15),
    rpm:b.readUInt16LE(at+16),drs:b[at+18],surfaceC:bytes(30,4),coreC:bytes(34,4),psi:four(40),
    terrain,contact:wheelContact(terrain)};
  }
  case 7:return {...row,tc:b[at],abs:b[at+1],bias:b[at+3],fuelKg:f(5),compound:b[at+25]};
  case 10:return {...row,wear:four(0)};
  case 13:return {...row,travel:four(0),velocity:four(16),acceleration:four(32),wheelSpeed:four(48),slipRatio:four(64),slipAngle:four(80),lateralN:four(96),longitudinalN:four(112),yawRate:f(148),frontAngle:f(168),verticalN:four(172),frontHeight:f(188),rearHeight:f(192)};
 }
}

// Label by session UID, even when a delayed UDP packet arrives after a restart.
// Keep clock evidence separate from explicit FLBK events to avoid counting twice.
export function createRecording(){
 const sessions=new Map();
 return b=>{
  const row=decode(b);
  if(!row)return [];
  const uid=b.readBigUInt64LE(7);
  let session=sessions.get(uid);
  const rows=[];
  if(!session){
   session={segment:sessions.size+1};
   sessions.set(uid,session);
   rows.push({type:'start',schema:2,format:2025,segment:session.segment,sessionUid:String(uid),
    wheelOrder:wheels.join(' '),packetVersion:b[5]});
  }
  row.segment=session.segment;
  row.playerSlot=b[27];
  if(row.type==='lap'){
   const prev=session.lastLap;
   if(!prev||row.frame>prev.frame){
    if(prev&&prev.t-row.t>.25){
     row.clockBackFrom={frame:prev.frame,gameFrame:prev.gameFrame,t:prev.t,lap:prev.lap,distanceM:prev.distanceM};
    }
    session.lastLap=row;
   }
  }
  rows.push(row);
  return rows;
 };
}

export function listen(folder=join(homedir(),'F1-25-Recordings'),port=20777,host='0.0.0.0'){
 const socket=createSocket('udp4');
 const receive=createRecording();
 let fd,source,file,bytes=0,controls=0,motion=0,last=0,wrong=false,started=false,stopped=false;
 function stop(){
  if(stopped)return;
  stopped=true;
  if(fd!==undefined){closeSync(fd);fd=undefined;console.log('Saved',file);}
  socket.close();
 }
 socket.on('error',e=>{console.error(e.code==='EADDRINUSE'?'Port busy. Close any other telemetry receiver.':e.message);stop();});
 socket.on('message',(b,remote)=>{
  if(stopped||(source&&remote.address!==source))return;
  if(!wrong&&b.length>=29&&[2023,2024,2026].includes(b.readUInt16LE(0))){
   wrong=true;console.log('Change UDP Format to 2025.');
  }
  if(!wrong&&b.length>=29&&b.readUInt16LE(0)===2025&&layouts[b[6]]&&
     (b[5]!==1||b.length!==layouts[b[6]][0])){
   wrong=true;
   console.warn('Skipping incompatible F1 25 packet. ID',b[6],'version',b[5],'bytes',b.length);
  }
  const rows=receive(b);
  if(!rows.length)return;
  try{
   if(fd===undefined){
    source=remote.address;
    mkdirSync(folder,{recursive:true});
    file=join(folder,'F1-25-'+new Date().toISOString().replaceAll(':','-')+'.jsonl');
    fd=openSync(file,'wx');
    console.log('Receiving. Saving to',file);
   }
   for(const row of rows){
    bytes+=writeSync(fd,JSON.stringify(row)+'\n');
    if(row.type==='start')console.log('Session',row.segment);
    if(row.type==='controls')controls++;
    if(row.type==='suspension')motion++;
    if(row.code==='FLBK')console.log('Flashback to',row.targetT.toFixed(2),'s');
    if(row.code==='PENA'&&row.slot===row.playerSlot)console.log('Race control event on lap',row.lap);
   }
   if(!started&&controls&&motion){started=true;console.log('Recording controls and suspension.');}
   if(Date.now()-last>5000){
    last=Date.now();console.log('Controls:',controls,' Suspension:',motion,' MB:',(bytes/1e6).toFixed(1));
   }
   if(bytes>=250e6){console.log('250 MB limit reached. Restart to record another run.');stop();}
  }catch(e){console.error('Recording interrupted:',e.message);stop();}
 });
 socket.bind(port,host);
 return {socket,stop};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 console.log('F1 25 recorder v2 | UDP 20777 | format 2025 | 60 Hz | Broadcast Off');
 console.log('Local recording, 250 MB limit. Includes wheel surfaces, nearby car slots and race control.');
 for(const [name,list] of Object.entries(networkInterfaces()))
  for(const ip of list)if(ip.family==='IPv4'&&!ip.internal)console.log(name,ip.address);
 const {socket,stop}=listen();
 socket.once('listening',()=>console.log('Waiting for PS5. Start driving. Press Enter to finish.'));
 process.stdin.once('data',stop);
 process.once('SIGINT',stop);
 socket.on('close',()=>process.stdin.pause());
}
