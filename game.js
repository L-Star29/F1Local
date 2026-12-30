import {startStint,recoverCar,pitRoad,pitStep,compoundPenalty} from './tyre-strategy.js';
import {startChoice,practiceWear,setPlan,pitCommand,pitInput,showStint} from './tyre-panel.js';
import {createGraphicsSettings} from './graphics-settings.js';
import {step as controllerStep} from './controller-physics.js';
import {createDrivingProfile,padInput} from './driving-profile.js';
import {LapRecorder} from './lap-recorder.js';
import {createTelemetrySharing,maxSamples} from './telemetry-sharing.js';
import {TimingTower} from './timing-tower.js';
import {createProximityHud} from './proximity.js';
import {RaceSteward} from './race-steward.js';
import {RaceAero,drsZones} from './race-aero.js';
import {installRacingLine} from './data/render-driver/ai-line.js';
import {AIRace,gridCar} from './data/render-driver/ai-race.js';
import {TimeTrial} from './time-trial.js';
import {showStart,newLaunch,launchInput} from './race-start.js';
import {pitStarts} from './practice-starts.js';
import {createSetupFlow} from './setup-flow.js';
import {SoloSession} from './solo-session.js';
import {MotionCorrection,SnapshotBuffer} from './network-motion.js';
import {Multiplayer} from './multiplayer.js';
import {feedbackLevels,createTyreAudio} from './driving-feedback.js';
import {trackLimitStep,outsideBoundary} from './track-limits.js';
import {modelCircuits} from './track-catalog.js';
import {nearest,sample,clamp} from './tracks.js';
import {newCar,step,vehicles} from './physics.js';
import {createWorld} from './world.js';
import {keyboardInput} from './controls.js';
const $=id=>document.getElementById(id),keys=new Set();
let tracks,track,world,car,road,mode='formula',active=false,started=false,accumulator=0,prev=performance.now(),camera='tv',lapTime=0,lap=1,last=0,best=0,valid=true,nextGate=1,previousS=0,lapDistance=0,sectors=[],sectorStart=0,muted=false,audio,engine,gain,filter,notice='',noticeUntil=0;
let browserStorage;try{browserStorage=localStorage;}catch{}const trial=new TimeTrial(browserStorage);let trialSectorText='';
const isTrial=()=>!race&&sessionKind==='practice'&&$('practiceFormat')?.value==='trial';
const drivingProfile=createDrivingProfile(()=>{keys.clear();padButtons=[];if(started&&!race){pause(false);started=false;resetSession();}else if(started)pause(true);});
const settings=()=>({...(drivingProfile.selected==='controller'?drivingProfile.options:{}),assists:'none',gears:$('gears').value,aeroFlow:mode==='formula'?car?.aeroFlow:undefined});
const correction=new MotionCorrection(),remoteFrames=new SnapshotBuffer();let hudAt=0,renderedLobby='',screen='practice';
const graphics=createGraphicsSettings(value=>world?.setGraphics(value),()=>{if(active)pause(true);keys.clear();});
const recorder=new LapRecorder();
let recording=false,sharingRace=false;
function beginRaceRecording(){
 sharingRace=!race&&sessionKind==='race'&&telemetry.allowed;
 recording=sharingRace;
 if(recording){recorder.start({telemetrySession:sharingRace?crypto.randomUUID():undefined,drivingProfile:drivingProfile.selected,controllerModel:drivingProfile.selected==='controller'?drivingProfile.pad?.id:null,controllerSettings:drivingProfile.selected==='controller'?{...drivingProfile.options}:undefined,started:new Date().toISOString(),track:track.id,length_m:track.length,mode,laps:solo.laps,skill:Number($('aiDifficulty').value),aggression:Number($('aiAggression').value),drivers:['you',...(aiRace?.bots||[]).map(b=>b.id)]});$('resultDownload').hidden=true;}
}
function recordingLabel(){
 const seconds=Math.floor(recorder.session?.samples.at(-1)?.[0]||0);
 return 'Download lap recording · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' captured';
}
function downloadRecording(){
 if(!recorder.session?.samples.length)return;
 const link=document.createElement('a');
 const url=URL.createObjectURL(new Blob([JSON.stringify(recorder.session)],{type:'application/json'}));
 link.href=url;link.download='lap-recording-'+recorder.session.track+'-'+recorder.session.started.replace(/[:.]/g,'-')+'.json';
 link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
}
function recordRaceFrame(evidence){
 if(!recording||solo.elapsed<recorder.next)return;
 const drivers=[{id:'you',car,lap,s:road.s,off:road.wheelsOff,finished:aiRace?.player.finish!=null}];
 for(const b of evidence)drivers.push({id:b.id,car:b.car,lap:Math.min(solo.laps,b.completed+1),s:b.s,off:b.off,finished:b.finish!=null});
 if(sharingRace&&recorder.session.samples.length+drivers.length>maxSamples){recorder.session.truncated=true;return;}
 recorder.capture(solo.elapsed,drivers);
}
const timingTower=new TimingTower();
let aiRace=null,steward=null,soloAero=null,raceControlSerial=0,drsPress=0;
const aiSurface=c=>{const r=world.surfaceAt(c.x,c.z,nearest(track,c.x,c.z),c,vehicles.formula);return {...r,hit:world.contact(c.x,r.y,c.z)};};
let outLap=false;let flow,sessionKind='practice',onlineLaunch=newLaunch();const solo=new SoloSession();
let race=null,raceId=null,raceRound=-1,racePhase='',raceLoading=false;
const net=new Multiplayer(receiveRace,text=>$('raceStatus').textContent=text);
const telemetry=createTelemetrySharing({getBase:async()=>{await net.configure();return net.base;},onDisable:()=>{sharingRace=false;recording=false;recorder.session=null;$('pauseDownload').hidden=true;$('resultDownload').hidden=true;}});
function lockRace(locked){document.querySelectorAll('#tracks button,[data-mode],#team,#gears,#trackLimits').forEach(e=>e.disabled=locked);document.body.classList.toggle('in-race',locked);$('liveMode').textContent=locked?'PRIVATE RACE':'PRIVATE PRACTICE';$('raceSetup').hidden=locked;$('raceLobby').hidden=!locked;$('resumeRace').hidden=!locked;$('practiceTab').disabled=locked;document.querySelectorAll('.practice-setting').forEach(e=>e.hidden=screen==='multiplayer');flow?.render();}
async function enterRace(join){if(busy||raceLoading)return;raceLoading=true;flow?.render();$('createRace').disabled=$('joinRace').disabled=true;try{const code=join?$('roomCode').value.trim().toUpperCase():'';if(join&&!/^[A-F0-9]{6}$/.test(code))throw Error('Enter the six-character room code.');const reuse=assetReady&&track?.id==='gb-1948'&&mode==='formula';mode='formula';$('teamLabel').hidden=false;document.querySelectorAll('[data-mode]').forEach(e=>e.classList.toggle('selected',e.dataset.mode==='formula'));track=tracks.find(t=>t.id==='gb-1948');$('gears').value='auto';started=false;trackMenu();if(!reuse)await rebuild();if($('assetStatus').textContent.startsWith('Model could'))throw Error('The circuit must load before joining.');await net.join(code,{compound:startChoice(),name:$('driverName').value,team:$('team').value,laps:Number($('raceLaps').value),limits:$('trackLimits').value,strictness:$('penaltyStrictness').value});lockRace(true);$('drive').disabled=true;$('raceStatus').textContent='Waiting for both drivers to be ready.';}catch(e){$('raceStatus').textContent=e.message;}finally{raceLoading=false;$('createRace').disabled=$('joinRace').disabled=false;flow?.render();}}
function receiveRace(snapshot,id){remoteFrames.push(snapshot,performance.now());race=snapshot;raceId=id;const self=race.players.find(p=>p.id===id);if(!self)return;
 const lobbyKey=JSON.stringify(race.players.map(p=>[p.id,p.name,p.team,p.ready,p.connected,p.dnf,p.finish]))+race.phase;
 if(lobbyKey!==renderedLobby){renderedLobby=lobbyKey;flow?.render();$('roomTitle').textContent=race.code;$('lobbyDetail').textContent='Silverstone · '+race.laps+' laps · Formula · '+({normal:'Normal limits',kerbs:'Kerbs allowed',extended:'Extended limits',none:'No track limits'}[race.limits]||'Normal limits')+' · '+(race.strictness||'balanced')+' penalties';$('drivers').replaceChildren(...race.players.map(p=>{const row=document.createElement('div');row.className='driver-card';const title=document.createElement('strong');title.textContent=p.name+(p.id===id?' · YOU':'');const detail=document.createElement('span');detail.textContent=p.team.toUpperCase()+' / '+(p.dnf?'DNF':!p.connected?'CONNECTING':p.ready?'READY':'NOT READY');row.append(title,detail);return row;}));if(race.players.length<2){const empty=document.createElement('div');empty.className='driver-card waiting';empty.textContent='02 / Waiting for your friend';$('drivers').append(empty);}}
 $('readyRace').textContent=self.ready?'Cancel ready':'Ready to race';$('readyRace').disabled=!['lobby','finished'].includes(race.phase);$('readyRace').hidden=!['lobby','finished'].includes(race.phase);$('startRace').hidden=race.host!==id||!['lobby','finished'].includes(race.phase);$('startRace').disabled=!['lobby','finished'].includes(race.phase)||race.players.length!==2||race.players.some(p=>!p.ready||!p.connected);$('resumeRace').hidden=!['countdown','racing'].includes(race.phase);$('lobbyHeading').textContent=race.phase==='finished'?'Race results':'The starting grid';$('lobbyResults').hidden=race.phase!=='finished';$('lobbyResults').textContent=race.phase==='finished'?race.players.map(p=>p.position+'. '+p.name+' — '+(p.dnf?'DNF':fmt(p.finish+p.penalty))+(p.penalty?' (+'+p.penalty+'s)':'')).join('\n'):'';
 if(!self.car.pit)car.pit=null;
 if(race.round!==raceRound){raceRound=race.round;timingTower.reset();drsPress=0;onlineLaunch=newLaunch();correction.clear();Object.assign(car,structuredClone(self.car));if(race.phase==='countdown'){started=true;drive();keys.clear();}}
 else if(race.phase==='countdown'||!active||self.finish!==null||self.dnf){correction.clear();Object.assign(car,structuredClone(self.car));}
 else if(race.phase==='racing'){
  const pending=pitInput(car,race.round);
  if(self.car.pit||car.wasPitting){
   correction.clear();Object.assign(car,structuredClone(self.car));car.wasPitting=!!self.car.pit;
  }else{
   correction.receive(car,self.car,net.latency);
   car.stint=structuredClone(self.car.stint);car.temp=self.car.temp;car.wear=self.car.wear;
   if(pending&&car.stint&&pending.rev>(car.stint.rev||0))Object.assign(car.stint,pending);
  }
  car.aeroFlow=self.car.aeroFlow;car.drsAvailable=self.car.drsAvailable;car.drsOpen=self.car.drsOpen;car.drsReason=self.car.drsReason;car.tow=self.car.tow;
 }
 road=roadAt();if(race.phase==='finished'&&racePhase!=='finished'){pause();$('raceStatus').textContent='Race finished. Results include penalties. Ready up for a rematch.';}else if(net.connected)$('raceStatus').textContent=race.phase==='racing'?'Race in progress. Pausing does not stop the race.':race.phase==='countdown'?'Get ready…':race.phase==='lobby'?(race.players.length<2?'Share the invite code to bring your friend onto the grid.':race.players.every(p=>p.ready&&p.connected)?(race.host===id?'Grid ready. Start the race when you are ready.':'Grid ready. Waiting for the host to start.'):'Choose Ready to race when you are set.'):'';racePhase=race.phase;
 $('drive').disabled=!['countdown','racing'].includes(race.phase);$('raceOverlay').hidden=!active;
}
function showScreen(next){if(race||raceLoading)return;screen=next;$('teamLabel').hidden=next==='multiplayer'?false:mode!=='formula';document.body.dataset.screen=next;$('practiceTab').setAttribute('aria-selected',next==='practice');$('multiplayerTab').setAttribute('aria-selected',next==='multiplayer');const preview=next==='multiplayer'?tracks?.find(t=>t.id==='gb-1948'):track;if(preview){$('circuitName').textContent=preview.name;$('circuitMeta').textContent=(preview.length/1000).toFixed(3)+' KM / '+preview.turns+' TURNS';$('circuitPreview').innerHTML=svg(preview);}flow?.render();}
$('practiceTab').onclick=()=>showScreen('practice');$('multiplayerTab').onclick=()=>showScreen('multiplayer');
for(const kind of ['host','join'])$(kind+'Tab').onclick=()=>{const join=kind==='join';$('hostFields').hidden=join;$('joinFields').hidden=!join;$('hostTab').setAttribute('aria-selected',!join);$('joinTab').setAttribute('aria-selected',join);};
$('copyRoom').onclick=async()=>{try{await navigator.clipboard.writeText(race.code);$('copyRoom').textContent='Copied';setTimeout(()=>$('copyRoom').textContent='Copy code',1800);}catch{$('raceStatus').textContent='Room code: '+race.code;}};
$('roomCode').addEventListener('input',()=>{$('roomCode').value=$('roomCode').value.toUpperCase().replace(/[^A-F0-9]/g,'');});
$('createRace').onclick=()=>enterRace(false);$('joinRace').onclick=()=>enterRace(true);
for(const [id,action]of [['readyRace','ready'],['startRace','start']])$(id).onclick=async()=>{try{await net.action(action,action==='ready'?{ready:!race.players.find(p=>p.id===raceId).ready}:{});}catch(e){$('raceStatus').textContent=e.message;}};
$('leaveRace').onclick=async()=>{pause();await net.leave();race=null;raceId=null;raceRound=-1;racePhase='';world.raceOpponents([]);remoteFrames.clear();correction.clear();renderedLobby='';lockRace(false);$('raceOverlay').hidden=true;$('raceStatus').textContent='';started=false;resetSession();$('drive').disabled=false;flow?.render();};
function raceHud(dt){if(!race)return;const self=race.players.find(p=>p.id===raceId);world.raceOpponents(remoteFrames.sample(performance.now()).filter(p=>p.id!==raceId),dt,{car,team:race.players.find(p=>p.id===raceId)?.team});if(performance.now()<raceHud.next)return;raceHud.next=performance.now()+100;$('connection').textContent=net.connected?(Math.round(net.latency||0)+' MS · CONNECTED'):'RECONNECTING';$('raceCountdown').textContent=!net.connected?'RECONNECTING':race.phase==='countdown'?'':race.phase==='finished'?'RESULTS':self?.dnf?'DNF':self?.finish!==null?'FINISHED':race.phase==='racing'&&race.time-race.startAt<1?'':'';timingTower.draw($('racePositions'),race.players,raceId,race.time,track.length,race.laps);if(self){$('lapLabel').textContent='LAP '+self.lap+' / '+race.laps;$('lapTime').textContent=fmt(Math.max(.001,(self.finish??race.time-race.startAt)));}}
let assetReady=false,busy=false,offTrackSeconds=0,tyreAudio,assistLabelUntil=0,assistLabel='';
async function rebuild(teamOnly=false){pause();busy=true;assetReady=false;document.querySelectorAll('#tracks button,[data-mode],#team').forEach(e=>e.disabled=true);$('drive').disabled=true;flow?.render();$('assetStatus').textContent='Loading…';try{if(teamOnly)await world.changeTeam($('team').value,text=>$('assetStatus').textContent=text);else await world.build(track,mode,$('team').value,text=>$('assetStatus').textContent=text);resetSession();assetReady=true;$('assetStatus').textContent=(track.modelFile?'Imported circuit':'Original circuit')+' · ready';}catch(e){$('assetStatus').textContent='Model could not load: '+e.message;console.error(e);return;}finally{busy=false;document.querySelectorAll('#tracks button,[data-mode],#team').forEach(e=>e.disabled=false);flow?.render();} $('drive').disabled=false;}
const roadAt=()=>world.surfaceAt(car.x,car.z,nearest(track,car.x,car.z),car,vehicles[mode],race?{contact:true}:{});
const fmt=t=>t?`${Math.floor(t/60)}:${(t%60).toFixed(3).padStart(6,'0')}`:'—:——.———';
function toast(text,seconds=3){notice=text;noticeUntil=performance.now()+seconds*1000;}
function bestKey(){return `formula-local-v12-${car?.stint?'stint-v1-':''}${track.id}-${mode}-${drivingProfile.selected==='controller'?'controller-v2-'+Number(drivingProfile.options.abs)+'-'+Number(drivingProfile.options.tc):(mode==='formula'?'keyboard-chassis-v2':'keyboard')}-${$('gears').value}-${$('trackLimits').value}`;}
function loadBest(){try{best=Number(localStorage.getItem(bestKey()))||0}catch{best=0}}
function mapPoints(t,w,h){let b=t.bounds,k=Math.min((w-22)/(b.maxX-b.minX),(h-22)/(b.maxZ-b.minZ));return p=>[w/2+(p.x-(b.maxX+b.minX)/2)*k,h/2+(p.z-(b.maxZ+b.minZ)/2)*k];}
function svg(t){let project=mapPoints(t,80,50);return `<svg viewBox="0 0 80 50" aria-hidden="true"><path d="${t.pts.filter((_,i)=>i%3===0).map((p,i)=>(i?'L':'M')+project(p).map(v=>v.toFixed(1)).join(',')).join('')} Z" fill="none" stroke="${t===track?'#ff493e':'#95a6af'}" stroke-width="1.5" stroke-linejoin="round"/></svg>`;}
function trackMenu(){$('circuitName').textContent=track.name;$('circuitMeta').textContent=(track.length/1000).toFixed(3)+' KM / '+track.turns+' TURNS';$('circuitPreview').innerHTML=svg(track); $('tracks').innerHTML=tracks.map((t,i)=>`<button class="track ${t===track?'selected':''}" data-track="${i}">${svg(t)}<div><b>${t.name}</b><small>${t.country} · ${(t.length/1000).toFixed(3)} KM · ${t.turns} TURNS</small></div><span class="index">${t===track?'↗':String(i+1).padStart(2,'0')}</span></button>`).join('');document.querySelectorAll('[data-track]').forEach(b=>b.onclick=()=>{if(busy||raceLoading)return;track=tracks[Number(b.dataset.track)];started=false;resetSession();rebuild();trackMenu();});}
function resetSession(){recording=false;sharingRace=false;timingTower.reset();drsPress=0;steward=new RaceSteward(track,$('trackLimits').value,$('penaltyStrictness').value);soloAero=new RaceAero(track);raceControlSerial=0;document.body.dataset.session=sessionKind;aiRace=null;world?.raceOpponents([]);solo.reset(sessionKind,$('soloLaps')?.value||3);if($('soloResult'))$('soloResult').hidden=true;offTrackSeconds=0;const pit=sessionKind==='practice'&&$('practiceStart')?.value==='pit'?pitStarts[track.id]:null;outLap=!!pit||isTrial();car=newCar(pit||sample(track,isTrial()?track.length-150:8));if(!race&&sessionKind==='race'&&track.id==='gb-1948'&&mode==='formula'&&Number($('aiCount')?.value)){aiRace=new AIRace(track,aiSurface,{count:Number($('aiCount').value),difficulty:$('aiDifficulty').value,aggression:Number($('aiAggression').value),laps:solo.laps,team:$('team').value,profile:drivingProfile.selected,drivingSettings:drivingProfile.options,strategy:true});car=gridCar(track,0,aiSurface);}
 if(!race&&track.id==='gb-1948'&&mode==='formula'&&(sessionKind==='race'||!isTrial()&&practiceWear())){
  startStint(car,startChoice(),sessionKind==='race'?solo.laps:0);setPlan(car);
 }
 road=roadAt();lapTime=0;lap=1;last=0;valid=true;nextGate=1;previousS=road.s;lapDistance=0;sectors=[];sectorStart=0;loadBest();trial.load((drivingProfile.selected==='controller'?'controller-v2-'+Number(drivingProfile.options.abs)+'-'+Number(drivingProfile.options.tc)+'-':(mode==='formula'?'keyboard-chassis-v2-':'physics12-'))+track.id+'-'+mode+'-'+$('gears').value+'-'+$('trackLimits').value);trialSectorText='';if(isTrial())best=trial.record?.time||0;if($('trialRecord'))$('trialRecord').textContent=trial.record?'Personal best: '+fmt(trial.record.time)+'  /  '+new Date(trial.record.date).toLocaleDateString():'No time-trial record yet. Complete a clean flying lap.';$('venue').textContent=track.name.toUpperCase()+' / '+mode.toUpperCase();}
function sound(){if(audio){audio.resume();return;}try{audio=new AudioContext();tyreAudio=createTyreAudio(audio);engine=audio.createOscillator();engine.setPeriodicWave(audio.createPeriodicWave(new Float32Array(6),new Float32Array([0,1,.38,.22,.12,.06])));gain=audio.createGain();filter=audio.createBiquadFilter();filter.type='lowpass';engine.connect(filter).connect(gain).connect(audio.destination);gain.gain.value=0;engine.start();}catch{}}
function pause(layer=false){if(sharingRace&&recording)void telemetry.share(recorder.session);drivingProfile.stopFeedback();const dialog=$('pauseLayer');if(dialog.open)dialog.close();active=false;keys.clear();net.controls={steer:0,throttle:0,brake:car?.u>.5?1:0};$('menu').hidden=layer;$('hud').hidden=true;if(layer){$('pauseDownload').textContent=recordingLabel();$('pauseDownload').hidden=!recording||!recorder.session.samples.length;$('pauseTitle').textContent=race?'Race menu':'Session paused';$('pauseDetail').textContent=track.name+' · '+(race?'Private race continues online':sessionKind==='race'?'Race · Lap '+lap+' of '+solo.laps:isTrial()?'Time trial':'Practice');dialog.showModal();$('pauseResume').focus();}$('raceOverlay').hidden=true;$('drive').innerHTML=started?'RESUME SESSION <span>↗</span>':'START DRIVING <span>↗</span>';if(gain)gain.gain.value=0;tyreAudio?.mute();flow?.render();}
function drive(){if(drivingProfile.open)return;if(drivingProfile.selected==='controller'&&!drivingProfile.pad){toast('Connect a controller and press a button, or choose Keyboard in Controls.',5);return;}if(busy||!assetReady||(race&&!['countdown','racing'].includes(race.phase)))return;if(!race&&solo.phase==='finished'){started=false;}if(!started){resetSession();started=true;
 beginRaceRecording();
 }if($('pauseLayer').open)$('pauseLayer').close();active=true;$('menu').hidden=true;$('hud').hidden=false;$('raceOverlay').hidden=!race&&sessionKind!=='race';camera=$('camera').value;sound();if(race){toast('R: recover · Escape opens the menu; race continues.',3);return;}toast(isTrial()?'Time trial  /  cross the line to begin. T restarts; your best valid lap becomes the ghost.':sessionKind==='race'?'Wait for lights out, then press W. Holding W blocks your launch.':'Hold S to brake; release to carry speed. Formula: ABS + traction control on.',5);}
$('pauseResume').onclick=drive;$('pauseSetup').onclick=()=>pause(false);$('pauseLayer').oncancel=e=>{e.preventDefault();drive();};
$('resumeRace').onclick=drive;$('drive').onclick=drive;$('menuButton').onclick=()=>active?pause(true):started&&drive();
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;$('teamLabel').hidden=mode!=='formula';document.querySelectorAll('[data-mode]').forEach(e=>e.classList.toggle('selected',e===b));started=false;resetSession();rebuild();});
$('team').onchange=()=>{started=false;rebuild(true);};
for(let id of ['gears','trackLimits','penaltyStrictness'])$(id).onchange=()=>{started=false;resetSession();$('drive').innerHTML='START NEW SESSION <span>↗</span>';};
let lastRecoverPress=-Infinity;
function recover(){if(car.pit)return;if(race){net.recover=true;toast("Recovery requested · +5 seconds",3);return;}if(sessionKind==='race'){steward.recover('you',car,solo.elapsed);soloAero.resetDriver('you');}let p=sample(track,road.s);car=recoverCar(car,newCar(p));road=roadAt();valid=false;toast('Recovered to track · lap invalid',4);}
function shift(delta){car.gear=clamp(car.gear+delta,1,vehicles[mode].gears.length-1);car.shift=.12;}
addEventListener('keydown',e=>{if(graphics.open)return;if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();if(e.repeat||drivingProfile.open)return;keys.add(e.code);if(e.code==='Escape'){e.preventDefault();}if(e.code==='Escape')active?pause(true):started&&drive();if(!active)return;if(['KeyI','KeyP','BracketLeft','BracketRight'].includes(e.code))strategyKey(e.code);if(e.code==='KeyF')drsPress++;if(e.code==='KeyC'){camera=['tv','cockpit','chase'][(['tv','cockpit','chase'].indexOf(camera)+1)%3];$('camera').value=camera;}if(e.code==='KeyR'){let now=performance.now();if(!race&&now-lastRecoverPress<450){resetSession();beginRaceRecording();toast('Back to the starting line',3);lastRecoverPress=-Infinity;}else{recover();lastRecoverPress=now;}}if(e.code==='KeyT'&&!race&&isTrial()){resetSession();toast('Time trial restarted  /  out-lap',3);}if(e.code==='KeyM')muted=!muted;if($('gears').value==='manual'){if(e.code==='KeyE')shift(1);if(e.code==='KeyQ')shift(-1);}});
addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>{keys.clear();if(active)pause(true);});document.addEventListener('visibilitychange',()=>{if(document.hidden&&active)pause(true);});
function currentLap(){return race?.players.find(p=>p.id===raceId)?.lap??lap}
function strategyKey(key){pitCommand(car,currentLap(),key,race?.round);}
let padButtons=[];
function input(){
 let i=keyboardInput(keys);
 const controller=drivingProfile.selected==='controller',pad=controller?drivingProfile.pad:null;
 if(controller){
  i=padInput(pad,drivingProfile.options);
  if(!pad){if(!race)pause(true);i.brake=1;}
  if(pad){const buttons=pad.buttons.map(b=>b.pressed);i.handbrake=buttons[0];
   for(let n=12;n<=15;n++)if(buttons[n]&&!padButtons[n])strategyKey(['KeyI','KeyP','BracketLeft','BracketRight'][n-12]);
   if(buttons[2]&&!padButtons[2])drsPress++;
   if(buttons[9]&&!padButtons[9])pause(true);
   if(buttons[3]&&!padButtons[3])recover();
   if($('gears').value==='manual'){if(buttons[5]&&!padButtons[5])shift(1);if(buttons[4]&&!padButtons[4])shift(-1);}
   padButtons=buttons;
  }
 }
 $('inputLabel').textContent=controller?(pad?'CONTROLLER':'CONTROLLER DISCONNECTED'):'KEYBOARD';
 if(race)i.pitPlan=pitInput(car,race.round);i.drsPress=drsPress;return i;
}
function lapStep(dt){if(!outLap)lapTime+=dt;let ds=road.s-previousS;if(ds < -track.length/2)ds+=track.length;if(ds>track.length/2)ds-=track.length;const crossedLine=previousS>track.length*.75&&road.s<track.length*.25&&ds>0;previousS=road.s;lapDistance+=ds;if(isTrial()&&!outLap&&!crossedLine)trial.capture(lapTime,road.s,car,road.y);
 const limit=trackLimitStep(offTrackSeconds,outsideBoundary(road,$('trackLimits').value),dt,'strict');offTrackSeconds=limit.seconds;
 if(limit.invalid&&!car.pit){if(valid&&sessionKind!=='race')toast('Track limits · lap invalid',3);valid=false;}
 if(!outLap&&nextGate<3&&road.s>track.length*nextGate/3&&road.s<track.length*nextGate/3+30&&ds>0){sectors.push(lapTime-sectorStart);if(isTrial()&&trial.record){const d=sectors.at(-1)-trial.record.sectors[sectors.length-1];trialSectorText='S'+sectors.length+' '+(d>=0?'+':'')+d.toFixed(3)+'s vs best';}sectorStart=lapTime;nextGate++;}
 if(outLap&&crossedLine&&(isTrial()||lapDistance>track.length/2)){outLap=false;lapTime=0;lapDistance=0;nextGate=1;sectors=[];sectorStart=0;valid=true;offTrackSeconds=0;trial.reset();trial.capture(0,0,car,road.y,true);trialSectorText='';toast('Flying lap started');return;}
 if(!outLap&&crossedLine&&lapDistance>track.length-35&&nextGate===3){sectors.push(lapTime-sectorStart);solo.completeLap(valid);last=lapTime;if(isTrial()){trial.capture(last,track.length,car,road.y,true);const previousSectors=trial.record?.sectors;const improved=trial.finish(last,sectors,valid);best=trial.record?.time||0;trialSectorText=sectors.map((s,i)=>{const d=previousSectors?s-previousSectors[i]:null;return 'S'+(i+1)+' '+(d===null?s.toFixed(3):(d>=0?'+':'')+d.toFixed(3));}).join(' / ');if($('trialRecord'))$('trialRecord').textContent=best?'Personal best: '+fmt(best):'No valid record yet.';toast(improved?'PERSONAL BEST '+fmt(last)+(trial.saved?'  /  Ghost saved':'  /  Storage full: kept for this visit'):valid?'Lap complete '+fmt(last):'Invalid lap  /  best ghost unchanged',6);trial.reset();trial.capture(0,0,car,road.y,true);}else if(valid&&(!best||last<best)){best=last;try{localStorage.setItem(bestKey(),String(best));}catch{}toast('PERSONAL BEST  '+fmt(best),6);}else toast(valid?'Lap complete  '+fmt(last):'Lap complete · invalid time',5);lap++;offTrackSeconds=0;lapTime=0;lapDistance=0;nextGate=1;valid=true;sectorStart=0;sectors=[];}
 if(solo.phase==='finished'){
  steward.finish('you',car,solo.elapsed,raceEvidence(),road);
  steward.state('you').penalty+=compoundPenalty(car);
  if(aiRace){aiRace.player.finish=solo.elapsed;aiRace.player.penalty=steward.state('you').penalty;car.u=car.v=car.r=0;toast('Finished · waiting for the remaining cars',8);}
  if(!aiRace||aiRace.bots.every(b=>b.finish!==null))showSoloResults();
 }

 if(ds<-.05&&car.u>8)toast('Wrong direction',1);
}
function collision(){if(track.modelFile){let hit=world.contact(car.x,road.y,car.z);if(hit){car.x+=hit.nx*(1.05-hit.d);car.z+=hit.nz*(1.05-hit.d);let vx=Math.sin(car.yaw)*car.u+Math.cos(car.yaw)*car.v,vz=Math.cos(car.yaw)*car.u-Math.sin(car.yaw)*car.v,dot=vx*hit.nx+vz*hit.nz;if(dot<0){vx-=hit.nx*dot;vz-=hit.nz*dot;car.u=Math.max(0,(vx*Math.sin(car.yaw)+vz*Math.cos(car.yaw))*.85);car.v=(vx*Math.cos(car.yaw)-vz*Math.sin(car.yaw))*.5;car.r*=.5;}valid=false;toast("Barrier contact · lap invalid",2);}return;}let edge=road.width/2+(track.theme==='city'?.9:12)-1.05;if(Math.abs(road.offset)>edge){let sign=Math.sign(road.offset),penetration=Math.abs(road.offset)-edge;car.x-=road.nx*sign*penetration;car.z-=road.nz*sign*penetration;let wx=Math.sin(car.yaw)*car.u+Math.cos(car.yaw)*car.v,wz=Math.cos(car.yaw)*car.u-Math.sin(car.yaw)*car.v,out=(wx*road.nx+wz*road.nz)*sign;if(out>0){wx-=road.nx*sign*out*1.08;wz-=road.nz*sign*out*1.08;car.u=Math.max(0,(wx*Math.sin(car.yaw)+wz*Math.cos(car.yaw))*.88);car.v=(wx*Math.cos(car.yaw)-wz*Math.sin(car.yaw))*.65;car.r*=.55;}valid=false;toast('Barrier contact · lap invalid',2);}}
function raceEvidence(){return aiRace?aiRace.bots.map(b=>{const r=pitRoad(b.car,aiSurface(b.car));return {...b,s:r.s,off:r.wheelsOff};}):[];}
function showSoloResults(){pause();$('resultDownload').textContent=recordingLabel();$('resultDownload').hidden=!recording||!recorder.session?.samples.length;const penalty=steward.state('you').penalty,result=$('soloResult');result.hidden=false;
 const finish=aiRace?.player.finish??solo.elapsed;
 const ranked=aiRace?.standings()??[{id:'you',name:'You',finish,penalty}];
 const table=document.createElement('table');
 table.innerHTML='<caption>Race classification</caption><thead><tr><th scope="col">Pos</th><th scope="col">Driver</th><th scope="col">Total time</th><th scope="col">Penalty</th><th scope="col">Stops</th></tr></thead>';
 const body=table.createTBody();
 ranked.forEach((driver,index)=>{
  const row=body.insertRow();
  if(driver.id==='you')row.className='player-result';
  const total=driver.finish==null?'DNF':fmt(driver.finish+(driver.penalty||0));
  for(const value of [String(index+1).padStart(2,'0'),driver.name,total,driver.penalty?'+'+driver.penalty+'s':'—',(driver.id==='you'?car:driver.car)?.stint?.stops??'-'])row.insertCell().textContent=value;
 });
 result.replaceChildren(table);
 if(compoundPenalty(car)){
  const note=document.createElement('p');
  note.textContent='+30 s for finishing on only one dry compound.';
  result.append(note);
 }
 $('drive').textContent='RACE AGAIN ↗';
}
function updateRaceControlHud(){const judging=race?.players.find(p=>p.id===raceId),state=race?judging?.raceControl:sessionKind==='race'?steward?.state('you'):null;
 $('raceControlHud').hidden=!state||!(state.message||state.penalty||judging?.penalty);$('raceControlHud').classList.toggle('action-required',!!state?.pending);if(state){$('raceControlHud').textContent=(state.message||'RACE CONTROL · Clean racing')+' / '+(judging?.penalty??state.penalty??0)+'s penalties';if(state.pending)$('raceControlHud').textContent+=' / '+Math.max(0,Math.ceil(state.pending.deadline-(race?.time??solo.elapsed)))+'s to return position';}
 const zone=!car.pit&&mode==='formula' && (drsZones[track.id]||[]).find(z=>road.s>=z.start&&road.s<z.end);
 const stateLabel=$('drsState');
 const wingOpen=Boolean(zone && car.drsOpen);
 stateLabel.hidden=!zone;
 stateLabel.textContent=!zone?'':wingOpen?'DRS OPEN · '+zone.name:car.drsAvailable?'DRS READY · F / PAD WEST':(car.drsReason||'DRS CLOSED');
 stateLabel.parentElement.dataset.drs=wingOpen?'open':zone?'closed':'outside';

}
const updateProximity=createProximityHud($('hud'));
function hud(){showStint(car,currentLap(),drivingProfile.selected==='controller',road,track);drivingProfile.feedback(car,active);updateProximity(car,race?remoteFrames.sample(performance.now()).filter(p=>p.id!==raceId):aiRace?.bots||[]);updateRaceControlHud();$('trialHud').hidden=!isTrial();if(isTrial()){const d=!outLap&&valid?trial.delta(lapTime,road.s):null;$('trialDelta').textContent=outLap?'OUT LAP':!valid?'INVALID LAP':d===null?'SET YOUR FIRST LAP':(d>=0?'+':'')+d.toFixed(3)+'s';$('trialDelta').dataset.pace=d===null?'neutral':d<=0?'ahead':'behind';$('trialSector').textContent=trialSectorText||'Against your best valid lap';$('trialHint').textContent='T  Restart  /  '+(trial.saved?'Saved on this device':'Storage unavailable  /  this visit only');}document.body.dataset.camera=camera;$('hudCamera').textContent=({tv:'T-CAM',cockpit:'COCKPIT',chase:'CHASE'})[camera];const feedback=feedbackLevels(car);if(feedback.abs){assistLabel=feedback.abs;assistLabelUntil=performance.now()+160;}$('assistState').textContent=performance.now()<assistLabelUntil?assistLabel:''; $('speed').textContent=Math.round(Math.abs(car.u)*3.6);$('gear').textContent=car.u<-.1?'R':settings().gears==='manual'||drivingProfile.selected==='controller'?car.gear:'D';if(!race){$('lapTime').textContent=fmt(lapTime||.001);$('lapLabel').textContent=outLap?'OUT LAP':`LAP ${String(lap).padStart(2,'0')}${valid?'':' ×'}`;}$('best').textContent=fmt(best);$('last').textContent=fmt(last);$('revs').style.width=`${clamp(car.rpm/vehicles[mode].redline*100,0,100)}%`;$('brakeBar').style.width=car.brake*100+'%';$('throttleBar').style.width=car.throttle*100+'%';$('grip').textContent=car.stint?`CORE ${Math.round(car.temp)} C`:`TYRES ${Math.round(car.temp)}°C · ${Math.round((1-car.wear)*100)}%`;$('gforce').textContent=(Math.hypot(car.ax,car.ay)/9.81).toFixed(1)+' G';$('sectors').innerHTML=[0,1,2].map((_,i)=>`<span>S${i+1} ${sectors[i]?sectors[i].toFixed(2):'—'}</span>`).join('');$('message').textContent=performance.now()<noticeUntil?notice:car.locked?'WHEEL LOCK · ease off the brake':!car.pit&&road.wheelsOff===4?'OFF CIRCUIT':'';
 let ctx=$('minimap').getContext('2d'),project=mapPoints(track,240,180);ctx.clearRect(0,0,240,180);ctx.beginPath();track.pts.forEach((p,i)=>{let [x,y]=project(p);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.closePath();ctx.strokeStyle='#6e858f';ctx.lineWidth=3;ctx.stroke();let [x,y]=project(car);ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fillStyle='#ff493e';ctx.fill();let [sx,sy]=project(track.pts[0]);ctx.fillStyle='#fff';ctx.fillRect(sx-2,sy-2,4,4);if(aiRace&&!race)for(const p of aiRace.bots){const [rx,rz]=project(p.car);ctx.fillStyle='#9db9ed';ctx.beginPath();ctx.arc(rx,rz,3,0,Math.PI*2);ctx.fill();}if(race)for(const p of race.players)if(p.id!==raceId&&!p.dnf){const [rx,rz]=project(p.car);ctx.fillStyle='#ff9955';ctx.beginPath();ctx.arc(rx,rz,4,0,Math.PI*2);ctx.fill();}
}
function frame(now){let dt=Math.min((now-prev)/1000,.06);prev=now;if(active){let control=input();net.controls=race&&['countdown','racing'].includes(race.phase)?control:{steer:0,throttle:0,brake:0};if(active&&(!race||(race.phase==='racing'&&net.connected&&race.players.find(p=>p.id===raceId)?.finish===null&&!race.players.find(p=>p.id===raceId)?.dnf))){accumulator+=dt;while(active&&accumulator>=1/120){if(!race&&!solo.tick(1/120,control)){if(solo.phase==='finished'&&aiRace&&aiRace.player.finish!==null){solo.elapsed+=1/120;aiRace.tick(1/120,solo.elapsed,car);if(recording&&solo.elapsed>=recorder.next)recordRaceFrame(raceEvidence());if(aiRace.bots.every(b=>b.finish!==null)||solo.elapsed-aiRace.player.finish>90)showSoloResults();}accumulator-=1/120;continue;}road=roadAt();if(!race&&mode==='formula')soloAero.update([{id:'you',car,road,input:control,progress:(lap-1)*track.length+road.s},...(aiRace?.bots||[]).filter(b=>b.finish===null).map(b=>({...b,input:{...b.control,autoDrs:true},road:aiSurface(b.car)}))],1/120,solo.elapsed,sessionKind==='race');if(aiRace)aiRace.player.input=control;
 if(car.ghostExit>0)car.ghostExit-=1/120;
 const assisted=(!race||!!car.pit)&&pitStep(car,road,track,currentLap(),1/120);
 if(assisted){
  road=pitRoad(car,roadAt());car.y=road.y;valid=false;
 }else{
 (drivingProfile.selected==='controller'?controllerStep:step)(car,race?launchInput(onlineLaunch,control,race.time-race.startAt):solo.controls(control),road,mode,1/120,settings());road=roadAt();collision();}
 if(!race){if(aiRace){aiRace.tick(1/120,solo.elapsed,car);road=pitRoad(car,roadAt());}if(sessionKind==='race'){const evidence=raceEvidence();recordRaceFrame(evidence);const j=assisted?steward.state('you'):steward.update('you',car,road,control,1/120,solo.elapsed,evidence.filter(b=>!b.car.pit),aiRace?.player.progress);if(aiRace)aiRace.player.penalty=j.penalty;}lapStep(1/120);}accumulator-=1/120;}}if(race)correction.apply(car,dt);if(now>=hudAt){hud();hudAt=now+50;}}else{accumulator=0;net.controls={steer:0,throttle:0,brake:car.u>.5?1:0};}if(!race&&aiRace)world.raceOpponents(aiRace.bots,dt);raceHud(dt);if(active&&race){if(race.phase==='countdown')launchInput(onlineLaunch,net.controls,-1);const self=race.players.find(p=>p.id===raceId);if(['countdown','racing'].includes(race.phase))showStart($('startDisplay'),race.startAt-race.time,race.startDuration||6,self?.launch,race.time-race.startAt,true);else $('startDisplay').hidden=true;}else if(active&&sessionKind==='race'){showStart($('startDisplay'),solo.remaining,solo.duration,solo.launch,solo.elapsed);$('raceCountdown').textContent='';if(aiRace)timingTower.draw($('racePositions'),aiRace.standings(),'you',solo.elapsed,track.length,solo.laps);else $('racePositions').textContent='SOLO RACE / LAP '+Math.min(lap,solo.laps)+' / '+solo.laps;}else $('startDisplay').hidden=true;

 if(audio){tyreAudio?.update(car,active&&!muted);gain.gain.setTargetAtTime(active&&!muted?.018+car.throttle*.025:0,audio.currentTime,.04);engine.frequency.setTargetAtTime(car.rpm/(mode==='formula'?35:50),audio.currentTime,.025);filter.frequency.setTargetAtTime(600+car.throttle*1600,audio.currentTime,.08);}
 if(graphics.open){requestAnimationFrame(frame);return;}
 world.timeTrialGhost(active&&isTrial()&&!outLap&&$('ghostEnabled').checked?trial.pose(lapTime):null,car);road=roadAt();world.render(car,road,track,camera,!active&&!$('pauseLayer').open,now/1000,dt,false);requestAnimationFrame(frame);}
flow=createSetupFlow({selectAudience:showScreen,changeSession:kind=>{sessionKind=kind;started=false;if(track)resetSession();},getState:()=>({kind:sessionKind,screen,race,started,busy:busy||raceLoading,track,mode,finished:solo.phase==='finished'})});flow.render();$('pauseDownload').onclick=downloadRecording;$('resultDownload').onclick=downloadRecording;
try{tracks=await Promise.all(modelCircuits.map(async s=>{let r=await fetch('./data/'+s.id+'-model-track.json');if(!r.ok)throw Error('Missing circuit: '+s.name);return r.json();}));const aiTrack=tracks.find(t=>t.id==='gb-1948');const aiPlanResponse=await fetch('./data/gb-1948-render-ai-plan.json');if(!aiPlanResponse.ok)throw Error('Missing AI plan; rebuild game assets');installRacingLine(aiTrack,await aiPlanResponse.json());track=tracks[0];world=createWorld($('view'),graphics.value);resetSession();trackMenu();$('loading').hidden=true;requestAnimationFrame(frame);await rebuild();}catch(e){$('loading').textContent='Unable to start: '+e.message+'. Use the local server and a WebGL-capable browser.';console.error(e);}


