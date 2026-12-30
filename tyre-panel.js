import {names,compounds,recommended,missingCompound} from './tyre-strategy.js';
const $=id=>document.getElementById(id);
const strip=(id,label)=>`<fieldset id="${id}"><legend>${label}</legend><div>${names.map(k=>`<button type="button" data-tyre="${k}" style="--rubber:${compounds[k].colour}" aria-pressed="false">${compounds[k].name}</button>`).join('')}</div></fieldset>`;
export function installStrategy(parent){
 const panel=document.createElement('section');
 panel.id='strategy';
 panel.innerHTML='<h3>Tyre strategy</h3><button id="practiceWear" type="button" aria-pressed="false">Tyre wear off</button>'+strip('startSet','Start on')+
  '<p id="setHint"></p><div id="stopPlan"><div class="pit-lap"><strong>Box on lap</strong><button id="earlier" aria-label="Earlier pit stop">-</button><output id="stopLap"></output><button id="later" aria-label="Later pit stop">+</button></div>'+
  strip('secondSet','Fit at the stop')+'</div><p id="strategyHint"></p>';
 parent.append(panel);
 const hud=document.createElement('aside');hud.id='stintHud';hud.hidden=true;
 hud.innerHTML='<div id="stintSummary"></div><div id="pitCall" role="status"></div><div id="corners"></div><div id="pitKeys"></div>';
 $('hud').append(hud);
 for(const corner of ['FL','FR','RL','RR']){
  const el=document.createElement('div');el.innerHTML=corner+' <b></b><small></small><meter min="0" max="100"></meter>';$('corners').append(el);
 }
 let state={},start='medium',next='hard',lap=0;
 function update(reset){
  const {kind,online,aiSupported}=state;
  const laps=Number($(online?'raceLaps':'soloLaps').value);
  const joining=online&&$('joinTab').getAttribute('aria-selected')==='true';
  const practice=!online&&kind==='practice';
  panel.hidden=!online&&(!aiSupported||practice&&$('practiceFormat').value==='trial');
  $('practiceWear').hidden=!practice;
  $('startSet').hidden=$('setHint').hidden=practice&&!practiceWear();
  if(practice){
   $('stopPlan').hidden=true;
   $('strategyHint').textContent=practiceWear()?'Test a compound and request fresh tyres with P or D-pad down.':'Enable wear to practise pit stops and long runs.';
   for(const b of $('startSet').querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.tyre===start);
   return;
  }
  if(reset){const plan=recommended(start,laps);lap=laps>=8?plan.lap:0;next=plan.next;}
  const paint=(id,choice)=>{for(const b of $(id).querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.tyre===choice);};
  paint('startSet',start);paint('secondSet',next);
  $('setHint').textContent={soft:'Fastest warm grip. Wears quickest.',medium:'Balanced pace and tyre life.',hard:'Longest life. Less initial grip.'}[start];
  $('stopPlan').hidden=online||laps===1;
  $('secondSet').hidden=!lap;$('stopLap').textContent=lap||'Manual';
  $('earlier').disabled=lap===0;$('later').disabled=lap>=laps-1;
  $('strategyHint').textContent=joining?'The host sets the distance. At 8 or 13 laps, use two compounds.':laps===1?'Single lap. No pit stops.':
   (laps>=8?'Use two compounds or take +30 s. ':'Stops optional. ')+
   (online?(laps>=8?'Automatic stop on lap '+recommended(start,laps).lap+'. ':''):lap?'Automatic pit entry and service. '+(next===start&&laps>=8?'You still need another compound. ':''):'Call for a stop during the race. ')+
   'P or D-pad down to change the call.';
 }
 $('practiceWear').onclick=()=>{
  const on=!practiceWear();$('practiceWear').setAttribute('aria-pressed',on);
  $('practiceWear').textContent=on?'Tyre wear on':'Tyre wear off';update(false);
 };
 for(const b of panel.querySelectorAll('[data-tyre]'))b.onclick=()=>{
  const first=b.closest('fieldset').id==='startSet';
  if(first)start=b.dataset.tyre;else next=b.dataset.tyre;
  update(first);
 };
 $('earlier').onclick=()=>{lap--;update(false)};$('later').onclick=()=>{lap++;update(false)};
 for(const id of ['soloLaps','raceLaps'])$(id).addEventListener('change',()=>update(true));
 return {render(options){const reset=options.online!==state.online||options.kind!==state.kind;state=options;update(reset)}};
}
export const practiceWear=()=>$('practiceWear')?.getAttribute('aria-pressed')==='true';
export const startChoice=()=>$('startSet')?.querySelector('[aria-pressed=true]')?.dataset.tyre||'medium';
let expanded=false,revision=0;
export function setPlan(c){
 expanded=false;
 const s=c.stint;if(!s)return;
 const lap=Number($('stopLap')?.textContent);
 s.auto=lap>0&&lap<s.laps;
 if(s.auto){s.lap=lap;s.next=$('secondSet').querySelector('[aria-pressed=true]').dataset.tyre;}
}
export function pitCommand(c,lap,key,round){
 const s=c.stint;if(!s)return;
 if(key==='KeyI'){expanded=!expanded;return;}
 if(c.pit||s.laps&&lap>=s.laps)return;
 if(key==='KeyP'){
  s.request=!(s.request||s.auto&&lap>=s.lap);
  s.auto=false;
 }else s.next=names[(names.indexOf(s.next)+(key==='BracketLeft'?2:1))%3];
 s.rev=revision=Math.max(revision,s.rev||0)+1;
 s.round=round;
}
export function pitInput(c,round){
 const s=c.stint;
 if(s?.rev&&s.round===round)return {round,rev:s.rev,next:s.next,request:s.request,auto:s.auto};
}
export function showStint(c,lap,controller,road,track){
 const panel=$('stintHud');if(!panel)return;
 const s=c.stint;panel.hidden=!s;if(!s)return;
 const pct=Math.round(c.wear*100),call=s.request||s.auto&&lap>=s.lap;
 panel.style.setProperty('--rubber',compounds[s.id].colour);
 $('stintSummary').textContent=compounds[s.id].name+'   /   '+pct+'% worn   /   '+s.stops+' stop'+(s.stops===1?'':'s');
 const late=road.s>=track.length-928&&!(lap===1&&s.distance<100);
 const target=compounds[s.next].name;
 const forecast=s.distance>1500&&c.wear>.01?Math.max(0,Math.floor((.75-c.wear)*s.distance/(track.length*c.wear))):null;
 const label=c.pit?c.pit.phase+(c.pit.timer?'  '+c.pit.timer.toFixed(1)+' s':'  '+Math.round(c.u*3.6)+' km/h'):
  s.laps&&lap>=s.laps?(missingCompound(c)?'Two compounds missed  +30 s':'Final lap'):
  call?(late?'Box next lap':'Box this lap')+' / '+target:
  pct>=70?'Tyres worn / Box for '+target:s.auto?'Lap '+s.lap+' / '+target:missingCompound(c)?'Second compound needed / '+target:'Next / '+target;
 const output=$('pitCall');const text=label+(expanded&&!c.pit&&forecast!==null?' / ~'+forecast+' laps to 75%':'');
 if(output.textContent!==text)output.textContent=text;
 panel.classList.toggle('urgent',!!c.pit||call||pct>=70||missingCompound(c)&&lap>=s.laps-1);
 $('corners').hidden=!expanded;
 if(expanded)s.wheels.forEach((w,i)=>{
  const [wear,temp,meter]=$('corners').children[i].children;
  wear.textContent=Math.round(w.wear*100)+'%';meter.value=w.wear*100;
  temp.textContent=Math.round(w.surface)+' / '+Math.round(w.core)+' C';
 });
 $('pitKeys').textContent=c.pit?'Pit assist active':(controller?'Up':'I')+' '+(expanded?'Hide surface / core':'Tyres')+
  (!s.laps||lap<s.laps?'   '+(controller?'Down':'P')+' '+(call?'Cancel':'Box')+'   '+(controller?'Left/right':'[ ]')+' Set':'');
}
