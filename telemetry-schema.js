import {LapRecorder} from './lap-recorder.js';
import {modelCircuits} from './track-catalog.js';
export const consentVersion=1;
export const telemetryBuild='shared-chassis-2026-11-17';
export const maxSamples=18000;
const template=new LapRecorder();template.start({});
const columns=template.session.columns;
const ids=new Set(['you','ai-0','ai-1','ai-2']);
const finite=(x,max=1e8)=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=max;
// Shared by client and server: allow only driving data, never arbitrary metadata.
export function sharedRecording(session){
 if(session?.version!==5||JSON.stringify(session.columns)!==JSON.stringify(columns))throw Error('Unsupported recording format.');
 if(!Array.isArray(session.samples)||!session.samples.length||session.samples.length>maxSamples)throw Error('Recording size is outside the supported range.');
 const samples=session.samples.map(row=>{
  if(!Array.isArray(row)||row.length!==columns.length)throw Error('Invalid sample.');
  return row.map((v,i)=>{
   if(i===1||i===11){if((i===11&&v===null)||ids.has(v))return v;throw Error('Only solo recordings are supported.');}
   if(i===32||i===33){if(v===null||(Array.isArray(v)&&v.length===0))return null;if(Array.isArray(v)&&v.length===4&&v.every(x=>x===null||finite(x)))return v.slice();throw Error('Invalid wheel sample.');}
   if(v===null||typeof v==='boolean'||finite(v))return v;throw Error('Invalid numeric sample.');
  });
 });
 if(!modelCircuits.some(t=>t.id===session.track))throw Error('Unsupported circuit.');
 const controllerSettings={};
 for(const k of ['deadzone','linearity','saturation','steeringRate','digitalPedals','abs','tc']){
  const v=session.controllerSettings?.[k];if(typeof v==='boolean'||finite(v,10))controllerSettings[k]=v;
 }
 const model=String(session.controllerModel||'');
 const family=['Nintendo','PlayStation','Xbox','Other','None'].includes(session.controllerFamily)?session.controllerFamily:null;
 if(session.build&&session.build!==telemetryBuild)throw Error('Recording build is out of date.');
 return {version:5,build:telemetryBuild,track:session.track,mode:session.mode==='rally'?'rally':'formula',drivingProfile:session.drivingProfile==='controller'?'controller':'keyboard',truncated:session.truncated===true,telemetrySession:/^[a-f0-9-]{36}$/.test(session.telemetrySession||'')?session.telemetrySession:null,controllerFamily:family||(/nintendo|joy.con|057e|switch|pro controller/i.test(model)?'Nintendo':/dualsense|dualshock|playstation|054c/i.test(model)?'PlayStation':/xbox|xinput|045e/i.test(model)?'Xbox':model?'Other':'None'),controllerSettings,skill:finite(session.skill,110)?session.skill:null,aggression:finite(session.aggression,100)?session.aggression:null,laps:finite(session.laps,100)?session.laps:null,length_m:finite(session.length_m,30000)?session.length_m:null,columns:[...columns],samples};
}
