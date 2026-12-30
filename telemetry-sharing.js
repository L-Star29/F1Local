import {sharedRecording,consentVersion,maxSamples} from './telemetry-schema.js';
export {maxSamples};
export function createTelemetrySharing({getBase,onDisable=()=>{}}){
 const key='telemetry.choice.v'+consentVersion,receiptKey='telemetry.receipts.v1';
 let choice=null,enabled=false,checked=false,base='',pending=null;
 try{choice=localStorage.getItem(key);}catch{}
 const sent=new WeakMap();
 const box=document.createElement('aside');box.className='telemetry-consent';box.hidden=true;
 box.innerHTML=`<div class="telemetry-pitch"><span class="eyebrow">HELP DEVELOP F/LOCAL Â· OPTIONAL</span><h2>Your laps can make the next race better.</h2><p>Help us find the corners where AI loses time and the moments where the controls feel wrong. Share your solo-race driving data to help improve handling and build stronger competition.</p><div class="telemetry-benefits"><span>Better controller tuning</span><span>More competitive AI</span><span>No account needed</span></div></div><div class="telemetry-decision"><button class="primary" type="button" data-yes>Yes, share lap telemetry</button><button type="button" data-no>Not now</button><small>Your choice. Switch sharing off in the pause menu at any time.</small></div><p class="telemetry-availability" role="status"></p><details class="telemetry-details"><summary>What gets shared?</summary><p>Controls, car movement, assists, controller family and AI driving from solo races. No player names, account or raw controller ID. Sharing starts with your next race; uploads start when you pause or finish.</p><p>Recordings go to the developerâ€™s private Supabase storage. Hosting providers still process connection information. You can delete recordings shared from this browser in the pause menu. Clearing browser storage removes those deletion receipts.</p></details>`;
 document.getElementById('menu').append(box);
 const panel=document.createElement('section');panel.className='telemetry-preference';
 panel.innerHTML='<div class="sharing-heading"><strong>Share lap telemetry to improve AI</strong><button type="button" data-toggle aria-pressed="false" aria-label="Share solo-race driving data">Sharing OFF</button></div><small>Help improve AI racing and controller handling with your solo-race telemetry. Optional; applies to new races. Turning this off stops further sharing.</small><p role="status"></p><button type="button" data-delete>Delete my shared recordings</button>';
 document.getElementById('pauseLayer').insertBefore(panel,document.getElementById('pauseResume'));
 const toggle=panel.querySelector('[data-toggle]'),status=panel.querySelector('[role=status]'),remove=panel.querySelector('[data-delete]');
 function update(){
  const yes=box.querySelector('[data-yes]'),no=box.querySelector('[data-no]');
  box.hidden=false;
  yes.disabled=!enabled||choice==='yes';
  yes.textContent=choice==='yes'?'Sharing enabled':'Yes, share lap telemetry';
  no.textContent=choice==='yes'?'Stop sharing':choice==='no'?'Keep sharing off':'Not now';
  toggle.setAttribute('aria-pressed',String(choice==='yes'));toggle.textContent=choice==='yes'?'Sharing ON':'Sharing OFF';toggle.disabled=!enabled&&choice!=='yes';
  const message=!checked?'Checking telemetry connection…':!enabled?'Telemetry sharing is unavailable on this server. No race data will be recorded or uploaded.':choice==='yes'?'Sharing enabled · your next solo race records automatically and uploads when you pause or finish.':'Optional · nothing is recorded or uploaded until you opt in.';
  box.querySelector('.telemetry-availability').textContent=message;
  status.textContent=message;
 }
 function choose(value){choice=value;try{localStorage.setItem(key,value);}catch{}if(value!=='yes'){pending?.abort();onDisable();}update();}
 box.querySelector('[data-yes]').onclick=()=>choose('yes');box.querySelector('[data-no]').onclick=()=>choose('no');toggle.onclick=()=>choose(choice==='yes'?'no':'yes');
 remove.onclick=async()=>{
  let receipts;try{receipts=JSON.parse(localStorage.getItem(receiptKey)||'[]');}catch{receipts=[];}
  if(!Array.isArray(receipts))receipts=[];
  if(!receipts.length){status.textContent='No saved sharing receipts on this browser.';return;}
  remove.disabled=true;let remaining=[];
  for(const receipt of receipts){try{const response=await fetch(base+'/api/telemetry/delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(receipt),signal:AbortSignal.timeout(20000)});if(!response.ok)remaining.push(receipt);}catch{remaining.push(receipt);}}
  try{localStorage.setItem(receiptKey,JSON.stringify(remaining));}catch{}
  remove.disabled=false;status.textContent=remaining.length?'Some recordings could not be deleted. Try again later.':'Your shared recordings from this browser were deleted.';
 };
 update();
 (async()=>{try{base=await getBase();const r=await fetch(base+'/api/telemetry/config',{signal:AbortSignal.timeout(10000)});const config=await r.json();enabled=r.ok&&config.enabled===true&&config.consentVersion===consentVersion;}catch{}checked=true;update();})();
 return {get allowed(){return enabled&&choice==='yes';},async share(session){
  if(!enabled||choice!=='yes'||pending||!session?.samples?.length)return;
  const start=sent.get(session)||0,end=session.samples.length;if(end<=start)return;
  const abort=new AbortController();pending=abort;status.textContent='Sharing driving dataâ€¦';
  try{
   const recording=sharedRecording({...session,samples:session.samples.slice(start,end)});
   const response=await fetch(base+'/api/telemetry',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({consentVersion,recording}),signal:AbortSignal.any([abort.signal,AbortSignal.timeout(20000)])});
   if(!response.ok)throw Error();const receipt=await response.json();sent.set(session,end);
   try{let receipts=JSON.parse(localStorage.getItem(receiptKey)||'[]');if(!Array.isArray(receipts))receipts=[];receipts.push(receipt);localStorage.setItem(receiptKey,JSON.stringify(receipts));}catch{}
   status.textContent='Driving data shared. Thank you.';
  }catch{status.textContent=choice==='yes'?'Sharing failed. You can still download the local recording.':'Sharing stopped. Already uploaded recordings can be deleted below.';}finally{pending=null;}
 }};
}
