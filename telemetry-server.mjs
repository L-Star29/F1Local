import {randomUUID,createHmac,timingSafeEqual} from 'node:crypto';
import {gzip} from 'node:zlib';
import {promisify} from 'node:util';
import {sharedRecording,consentVersion} from './telemetry-schema.js';
const compress=promisify(gzip);
export function createTelemetryService({env=process.env,request=fetch,now=()=>Date.now()}={}){
 const base=String(env.SUPABASE_URL||'').trim().replace(/\/$/,''),key=String(env.SUPABASE_SECRET_KEY||env.SUPABASE_SERVICE_ROLE_KEY||'').trim(),bucket=env.TELEMETRY_BUCKET||'driving-telemetry';
 const enabled=env.TELEMETRY_ENABLED==='true'&&/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base)&&!!key&&/^[a-z0-9-]+$/.test(bucket);
 const limits=new Map();let day='',count=0,busy=0;
 const signature=id=>createHmac('sha256',key).update('delete-telemetry:'+id).digest('hex');
 async function storage(endpoint,options){
  const auth=key.startsWith('sb_secret_')?{apikey:key}:{apikey:key,Authorization:'Bearer '+key};
  const response=await request(base+'/storage/v1/'+endpoint,{...options,headers:{...auth,...options.headers},signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('Telemetry storage is unavailable.');
 }
 return {enabled,async handle(req,res,url,json){
  if(url.pathname==='/api/telemetry/config'&&req.method==='GET'){json(res,200,{enabled,consentVersion});return;}
  if(!enabled){json(res,503,{error:'Telemetry sharing is not configured.'});return;}
  if(req.method!=='POST'||!['/api/telemetry','/api/telemetry/delete'].includes(url.pathname)){json(res,404,{error:'Unknown telemetry endpoint.'});return;}
  const stamp=now(),ip=req.socket?.remoteAddress||'local';
  for(const [k,v]of limits)if(stamp-v.at>3600000)limits.delete(k);
  const limit=limits.get(ip)||{at:stamp,count:0};limits.set(ip,limit);
  if(++limit.count>12||limits.size>5000||busy>=2){json(res,429,{error:'Please try sharing later.'});return;}
  busy++;
  try{
   let bytes=0,chunks=[];for await(const chunk of req){bytes+=Buffer.byteLength(chunk);if(bytes>8_000_000){json(res,413,{error:'Recording too large.'});return;}chunks.push(chunk);}
   const data=JSON.parse(Buffer.concat(chunks.map(c=>Buffer.from(c))).toString()||'{}');
   if(url.pathname.endsWith('/delete')){
    if(!/^[a-f0-9-]{36}$/.test(data.id)||!/^[a-f0-9]{64}$/.test(data.token)||!timingSafeEqual(Buffer.from(signature(data.id)),Buffer.from(data.token))){json(res,403,{error:'Invalid deletion receipt.'});return;}
    await storage('object/'+bucket,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefixes:['recordings/'+data.id+'.json.gz']})});json(res,200,{ok:true});return;
   }
   const today=new Date(stamp).toISOString().slice(0,10);if(day!==today){day=today;count=0;}
   if(count>=50){json(res,429,{error:'Today’s collection limit has been reached.'});return;}
   if(data.consentVersion!==consentVersion){json(res,400,{error:'Opt-in is required.'});return;}
   const recording=sharedRecording(data.recording),id=randomUUID();
   count++;
   const compressed=await compress(JSON.stringify({...recording,receivedAt:new Date(stamp).toISOString(),consentVersion}));
   await storage('object/'+bucket+'/recordings/'+id+'.json.gz',{method:'POST',headers:{'Content-Type':'application/gzip','x-upsert':'false'},body:compressed});
   json(res,201,{id,token:signature(id)});
  }catch{json(res,400,{error:'Recording could not be shared. Your game is unaffected.'});}finally{busy--;}
 }};
}
