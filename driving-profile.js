const clamp=(x,a,b)=>Math.min(b,Math.max(a,Number.isFinite(x)?x:0));
export function calibrateAxis(value,deadzone=.06,linearity=.10,saturation=0){
 deadzone=clamp(deadzone,0,.25);linearity=clamp(linearity,0,1);saturation=clamp(saturation,0,.3);
 const m=clamp((Math.abs(value)-deadzone)/(1-deadzone-saturation),0,1);
 return Math.sign(value)*((1-linearity)*m+linearity*m**3);
}
export function usesDigitalPedals(pad,options={}){
 if(options.triggerMode==='analog')return false;
 if(options.triggerMode==='digital'||options.digitalPedals===true)return true;
 return /nintendo|switch|joy.con|057e|pro controller/i.test(pad?.id||'');
}
export function padInput(pad,options={}){
 return {rawSteer:clamp(pad?.axes?.[0]||0,-1,1),steer:calibrateAxis(pad?.axes?.[0]||0,options.deadzone??.06,options.linearity??.10,options.saturation??0),steeringRate:clamp(options.steeringRate??1.2,.8,1.6),
 throttle:clamp(pad?.buttons?.[7]?.value||0,0,1),brake:clamp(pad?.buttons?.[6]?.value||0,0,1),
 analog:true,digitalPedals:usesDigitalPedals(pad,options),profile:'controller',tc:options.tc!==false,abs:options.abs!==false};
}
export function controllerFeedback(car,intensity=.45){
 if(!car||Math.abs(car.u)<3)return {strongMagnitude:0,weakMagnitude:0};
 const strength=clamp(intensity,0,1);
 return {weakMagnitude:strength*clamp((Math.abs(car.frontSlip||0)-.045)/.10+(car.abs?.25:0),0,1),
 strongMagnitude:strength*clamp((Math.abs(car.rearSlip||0)-.04)/.10+(car.tc?.15:0)+(car.locked?.35:0),0,1)};
}
export function createDrivingProfile(onChange){
 let selected='keyboard',settings={steeringRate:1.2,saturation:0,deadzone:.06,linearity:.10,triggerMode:'auto',digitalPedals:false,vibration:.45,vibrationEnabled:false,tc:true,abs:true},lastButtons=[],lastMove=0,currentPad=null;
 try{
  const saved=JSON.parse(localStorage.getItem('controller.calibration')||'{}');
  // Migrate only the previous factory curve; keep deliberately tuned values.
  if(!saved.responseVersion&&saved.linearity===.25)saved.linearity=.10;
  Object.assign(settings,saved);
 }catch{}
 const modal=document.createElement('dialog');modal.id='profilePicker';
 modal.innerHTML=`<div class="profile-intro"><span class="eyebrow">F / LOCAL</span><h1>How do you drive?</h1><p>Choose your controls before setting up a session.</p></div>
 <div class="profile-cards"><button data-profile="keyboard"><svg viewBox="0 0 180 100" aria-hidden="true"><path d="M10 15H160L170 25V85H20L10 75Z M25 35H40M50 35H65M75 35H90M100 35H115M125 35H150M25 50H45M55 50H75M85 50H105M115 50H150M45 68H130"/></svg><strong>Keyboard</strong><span>The current handling and session setup.</span><small>WASD / Arrow keys</small></button>
 <button data-profile="controller"><svg viewBox="0 0 180 100" aria-hidden="true"><path d="M42 22H138L160 70Q167 94 143 85L120 66H60L37 85Q13 94 20 70Z M45 35V57M34 46H56"/><circle cx="127" cy="38" r="4"/><circle cx="140" cy="50" r="4"/><circle cx="114" cy="50" r="4"/><circle cx="127" cy="62" r="4"/></svg><strong>Controller</strong><span>Analog steering, eight-speed automatic and adjustable assists.</span><small>Xbox / PlayStation / Nintendo</small></button></div>
 <section id="padConfiguration" hidden><div class="pad-heading"><h2>Controller setup</h2><span id="padStatus" role="status">Connect a controller and press a button.</span></div>
 <div class="pad-grid"><fieldset><legend>Response</legend><label>Steering rate <output id="steeringRateValue"></output><input id="padSteeringRate" type="range" min="80" max="160" step="5"></label><small>Higher values apply your stick movement faster. 100% is the previous response.</small><label>Steering saturation <output id="saturationValue"></output><input id="padSaturation" type="range" min="0" max="30" step="1"></label><small>Higher values reach full steering with less stick travel. Start at 0%.</small><label>Steering deadzone <output id="deadzoneValue"></output><input id="padDeadzone" type="range" min="0" max="25" step="1"></label><small>Use only enough deadzone to prevent stick drift.</small><label>Steering linearity <output id="linearityValue"></output><input id="padLinearity" type="range" min="0" max="100" step="5"></label><small>Lower linearity gives more steering at partial stick input. Higher values soften the centre.</small><fieldset class="trigger-choice"><legend>Trigger response</legend><label><input name="triggerMode" type="radio" value="auto" checked> Automatic detection</label><label><input name="triggerMode" type="radio" value="analog"> Analog triggers</label><label><input name="triggerMode" type="radio" value="digital"> Digital buttons</label></fieldset><p id="triggerDescription">Nintendo triggers use gradual pressure. Analog triggers follow your squeeze directly.</p></fieldset>
 <fieldset><legend>Driving assists</legend><label><input id="padAbs" type="checkbox" checked> Anti-lock brakes</label><label><input id="padTc" type="checkbox" checked> Full traction control</label><p>No automatic steering or braking. These assists limit wheel lock and wheelspin.</p><label><input id="padVibrationEnabled" type="checkbox"> Enable vibration</label><label>Vibration strength <output id="vibrationValue"></output><input id="padVibration" type="range" min="0" max="100" step="5"></label><small id="vibrationSupport">Requires browser and controller support.</small><p>Vibration: light pulses signal front tyre slip or ABS; heavier pulses signal rear tyre slip or traction control. Set to 0% to turn it off.</p><div class="pad-meters"><label>Steering <meter id="padSteer" min="-1" max="1" value="0"></meter></label><label>Throttle <meter id="padThrottle" min="0" max="1" value="0"></meter></label><label>Brake <meter id="padBrake" min="0" max="1" value="0"></meter></label></div></fieldset></div>
 <p class="pad-bindings">Left stick · Steer / RT/R2/ZR · Accelerate / LT/L2/ZL · Brake<br>Left face button · DRS / Top face button · Recover / Menu/+ · Pause</p><p>Controller handling is being calibrated against F1 25. Nintendo triggers use gradual pedal pressure because they are digital buttons.</p><button id="confirmController" class="primary">Continue with controller →</button></section>`;
 document.body.append(modal);
 const $=id=>modal.querySelector('#'+id),status=$('padStatus');
 $('padSteeringRate').value=settings.steeringRate*100;$('padSaturation').value=settings.saturation*100;
 $('padVibrationEnabled').checked=!!settings.vibrationEnabled;$('padVibration').value=settings.vibration*100;$('padDeadzone').value=settings.deadzone*100;$('padLinearity').value=settings.linearity*100;
 modal.querySelector('[name=triggerMode][value='+(['auto','analog','digital'].includes(settings.triggerMode)?settings.triggerMode:'auto')+']').checked=true;$('padAbs').checked=settings.abs;$('padTc').checked=settings.tc;
 function update(){$('vibrationValue').textContent=$('padVibration').value+'%';settings={responseVersion:2,steeringRate:Number($('padSteeringRate').value)/100,saturation:Number($('padSaturation').value)/100,vibrationEnabled:$('padVibrationEnabled').checked,vibration:Number($('padVibration').value)/100,deadzone:Number($('padDeadzone').value)/100,linearity:Number($('padLinearity').value)/100,triggerMode:modal.querySelector('[name=triggerMode]:checked').value,digitalPedals:false,abs:$('padAbs').checked,tc:$('padTc').checked};$('steeringRateValue').textContent=Math.round(settings.steeringRate*100)+'%';$('saturationValue').textContent=Math.round(settings.saturation*100)+'%';$('deadzoneValue').textContent=Math.round(settings.deadzone*100)+'%';$('linearityValue').textContent=Math.round(settings.linearity*100)+'%';try{localStorage.setItem('controller.calibration',JSON.stringify(settings));}catch{}}
 modal.addEventListener('input',update);update();
 function select(value){selected=value;document.body.dataset.drivingProfile=value;const foot=document.querySelector('#menu footer > span');if(foot)foot.textContent=value==='controller'?'Left stick: steer / Triggers: pedals / Menu: pause':'WASD: drive / S: brake and reverse / C: camera';modal.close();onChange(value);}
 modal.querySelector('[data-profile=keyboard]').onclick=()=>select('keyboard');
 modal.querySelector('[data-profile=controller]').onclick=()=>{$('padConfiguration').hidden=false;$('padDeadzone').focus();};
 $('confirmController').onclick=()=>select('controller');
 modal.addEventListener('cancel',e=>e.preventDefault());
 const switcher=document.createElement('button');switcher.id='changeControls';switcher.className='secondary';switcher.textContent='Controls';document.querySelector('.menu-top').append(switcher);
 switcher.onclick=()=>{modal.showModal();modal.querySelector('[data-profile='+selected+']').focus();};
 modal.showModal();
 function poll(){
  currentPad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected&&p.mapping==='standard')||null;
  if(modal.open){status.textContent=currentPad?currentPad.id:'Connect a controller and press a button. A standard browser mapping is required.';$('vibrationSupport').textContent=currentPad?.vibrationActuator?.playEffect?'Vibration available.':'This browser/controller is not reporting vibration support.';const i=padInput(currentPad,settings);$('triggerDescription').textContent=!currentPad&&settings.triggerMode==='auto'?'Connect a controller to detect its trigger type.':i.digitalPedals?'Digital triggers: gradual throttle and brake pressure, including release.':'Analog triggers: pedal pressure follows how far you squeeze.';$('padSteer').value=i.steer;$('padThrottle').value=i.throttle;$('padBrake').value=i.brake;}
  const buttons=currentPad?.buttons.map(b=>b.pressed)||[];
  const menu=document.querySelector('#menu'),pause=document.querySelector('#pauseLayer'),surface=modal.open?modal:pause?.open?pause:menu&&!menu.hidden?menu:null;
  if(surface&&currentPad){const now=performance.now(),move=buttons[13]||buttons[15]?1:buttons[12]||buttons[14]?-1:0;
   if(move&&now-lastMove>220&&document.activeElement?.type==='range'&&(buttons[14]||buttons[15])){const el=document.activeElement;buttons[15]?el.stepUp():el.stepDown();el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));lastMove=now;}else if(move&&now-lastMove>220){const nodes=[...surface.querySelectorAll('button,input,summary,select')].filter(e=>!e.disabled&&e.getClientRects().length);const at=nodes.indexOf(document.activeElement);nodes[(at+move+nodes.length)%nodes.length]?.focus();lastMove=now;}
   if(buttons[0]&&!lastButtons[0]){const el=document.activeElement;if(surface.contains(el)){if(el.tagName==='INPUT'&&el.type==='range'){el.stepUp();el.dispatchEvent(new Event('input',{bubbles:true}));}else el.click();}}
  }
  lastButtons=buttons;setTimeout(poll,50);
 }
 poll();
 let lastFeedback=0,lastActuator=null;
 function stopFeedback(){try{Promise.resolve(lastActuator?.reset?.()).catch(()=>{});}catch{}lastActuator=null;}
 function feedback(car,active){
  if(!active||selected!=='controller'||!settings.vibrationEnabled||!settings.vibration||document.hidden){if(lastActuator)stopFeedback();return;}
  const now=performance.now();if(now-lastFeedback<80)return;lastFeedback=now;
  const pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected&&p.mapping==='standard'),actuator=pad?.vibrationActuator;
  if(!actuator?.playEffect)return;
  lastActuator=actuator;
  try{Promise.resolve(actuator.playEffect('dual-rumble',{duration:110,startDelay:0,...controllerFeedback(car,settings.vibration)})).catch(()=>{});}catch{}
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stopFeedback();});
 return {feedback,stopFeedback,get selected(){return selected;},get options(){return settings;},get pad(){return Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected&&p.mapping==='standard')||null;},get open(){return modal.open;}};
}
