export const graphicsPresets={
 low:{scale:.65,shadows:0,mirror:false,mirrorSize:340,distance:1000,reflections:false,exposure:1.15,contact:false},
 balanced:{scale:.85,shadows:1024,mirror:true,mirrorSize:480,distance:1800,reflections:true,exposure:1.15,contact:true},
 high:{scale:1,shadows:2048,mirror:true,mirrorSize:680,distance:3000,reflections:true,exposure:1.15,contact:true}
};
export function cleanGraphics(value={}){
 const d=graphicsPresets.high,r={...d};
 for(const k of ['mirror','reflections','contact'])if(typeof value[k]==='boolean')r[k]=value[k];
 for(const [k,lo,hi] of [['scale',.5,1],['exposure',.7,1.5]])if(Number.isFinite(value[k]))r[k]=Math.max(lo,Math.min(hi,value[k]));
 for(const [k,choices] of [['shadows',[0,1024,2048]],['mirrorSize',[340,480,680]],['distance',[1000,1800,3000]]])if(choices.includes(value[k]))r[k]=value[k];
 return r;
}
export function createGraphicsSettings(onChange,onOpen){
 let saved;try{saved=JSON.parse(localStorage.getItem('graphics.settings'));if(!saved&&localStorage.getItem('graphics.lowPerformance')==='on')saved=graphicsPresets.low;}catch{}
 let value=cleanGraphics(saved??{});const dialog=document.createElement('dialog');dialog.id='graphicsPage';dialog.setAttribute('aria-labelledby','graphicsTitle');
 const choices=(key,items)=>items.map(([v,label])=>`<button type="button" data-setting="${key}" data-value="${v}" aria-pressed="false">${label}</button>`).join('');
 const row=(label,help,control)=>`<section class="graphics-row"><div><h3>${label}</h3><p>${help}</p></div><div class="graphics-control">${control}</div></section>`;
 dialog.innerHTML=`<header><div><small>F / LOCAL &nbsp; / &nbsp; SETTINGS</small><h1 id="graphicsTitle">Graphics</h1><p>Choose your balance of detail and performance.</p></div><button id="graphicsClose" autofocus>Back <kbd>ESC</kbd></button></header><div class="graphics-layout"><nav aria-label="Quality presets"><h2>Quick setup</h2>${choices('preset',[['low','Low Performance'],['balanced','Balanced'],['high','High']])}<p id="graphicsPresetState" aria-live="polite"></p><p>Changes apply immediately and are saved on this device.</p><button id="graphicsReset">Restore defaults</button></nav><main><h2>Display & detail</h2>${row('Render resolution','A fixed percentage of the normal resolution. Lower values reduce GPU work. No automatic scaling.','<label><input aria-label="Render resolution" type="range" min="50" max="100" step="5" data-slider="scale"><output id="graphicsScale"></output></label>')}${row('Shadows','Dynamic shadows from cars and the circuit.',choices('shadows',[[0,'Off'],[1024,'Medium'],[2048,'High']]))}${row('View distance','How far ahead the scene remains visible.',choices('distance',[[1000,'Near'],[1800,'Standard'],[3000,'Far']]))}${row('Car reflections','Environment reflections on bodywork and other reflective materials.',choices('reflections',[[false,'Off'],[true,'On']]))}${row('Brightness','Adjust the exposure of the 3D scene.','<label><input aria-label="Scene brightness" type="range" min="70" max="150" step="5" data-slider="exposure"><output id="graphicsExposure"></output></label>')}<h2>Rear view</h2>${row('Rear-view mirror','A second view of the scene. Switch off to save rendering work.',choices('mirror',[[false,'Off'],[true,'On']]))}${row('Mirror resolution','Controls the detail of the rear-view image.',choices('mirrorSize',[[340,'Low'],[480,'Medium'],[680,'High']]))}<h2>Simulation detail</h2>${row('Tyre contact detail','Detailed samples the tyre footprint for smoother kerb transitions. Basic saves CPU work and can change kerb response. Applies to you and local AI; online physics is controlled by the server.',choices('contact',[[false,'Basic'],[true,'Detailed']]))}<p class="graphics-footnote">These settings do not change engine power, maximum grip or AI skill.</p></main></div>`;
 document.body.append(dialog);
 function render(){
  const preset=Object.keys(graphicsPresets).find(k=>JSON.stringify(value)===JSON.stringify(graphicsPresets[k]));
  for(const b of dialog.querySelectorAll('[data-setting]')){const k=b.dataset.setting;const selected=k==='preset'?preset===b.dataset.value:String(value[k])===b.dataset.value;b.setAttribute('aria-pressed',String(selected));if(k==='mirrorSize')b.disabled=!value.mirror;}
  for(const input of dialog.querySelectorAll('[data-slider]'))input.value=Math.round(value[input.dataset.slider]*100);
  dialog.querySelector('#graphicsScale').value=Math.round(value.scale*100)+'%';dialog.querySelector('#graphicsExposure').value=Math.round(value.exposure*100)+'%';dialog.querySelector('#graphicsPresetState').textContent=preset?({low:'Low Performance',balanced:'Balanced',high:'High'}[preset]+' preset'):'Custom settings';
 }
 function apply(){render();try{localStorage.setItem('graphics.settings',JSON.stringify(value));}catch{}document.body.classList.toggle('mirror-disabled',!value.mirror);onChange(value);}
 dialog.addEventListener('click',e=>{const b=e.target.closest('[data-setting]');if(!b)return;const k=b.dataset.setting;value=k==='preset'?{...graphicsPresets[b.dataset.value]}:cleanGraphics({...value,[k]:JSON.parse(b.dataset.value)});apply();});
 for(const input of dialog.querySelectorAll('[data-slider]'))input.oninput=()=>{value=cleanGraphics({...value,[input.dataset.slider]:Number(input.value)/100});apply();};
 dialog.querySelector('#graphicsReset').onclick=()=>{value={...graphicsPresets.high};apply();};dialog.querySelector('#graphicsClose').onclick=()=>dialog.close();
 // Keep Escape and driving hotkeys out of the game while this page has focus.
 dialog.addEventListener('keydown',e=>{e.stopPropagation();if(e.code==='Escape'){e.preventDefault();dialog.close();}});
 for(const button of document.querySelectorAll('[data-open-graphics]'))button.onclick=()=>{onOpen();render();dialog.showModal();};
 apply();return {get value(){return value;},get open(){return dialog.open;}};
}
