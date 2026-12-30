import {mkdir,access,writeFile,rename} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';

// Developer-only: never included in the website. Only reads remote storage.
export async function syncTelemetry({env=process.env,request=fetch,directory=fileURLToPath(new URL('./.telemetry-cache/',import.meta.url)),limit=100}={}){
 const base=String(env.SUPABASE_URL||'').trim().replace(/\/$/,''),key=String(env.SUPABASE_SECRET_KEY||env.SUPABASE_SERVICE_ROLE_KEY||'').trim(),bucket=env.TELEMETRY_BUCKET||'driving-telemetry';
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base)||!key||!/^[a-z0-9-]+$/.test(bucket))throw Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY in .env.telemetry first.');
 const headers=key.startsWith('sb_secret_')?{apikey:key}:{apikey:key,Authorization:'Bearer '+key};
 async function get(endpoint,options={}){
  let response;
  try{response=await request(base+'/storage/v1/'+endpoint,{...options,headers:{...headers,...options.headers},redirect:'error',signal:AbortSignal.timeout(30000)});}catch{throw Error('Cannot reach Supabase. Check network access and project availability.');}
  if(!response.ok)throw Error('Supabase request failed (HTTP '+response.status+'). Check the server key and private bucket.');
  return response;
 }
 await mkdir(directory,{recursive:true});
 let downloaded=0,existing=0,skipped=0;
 for(let offset=0;downloaded<limit;offset+=100){
  const response=await get('object/list/'+bucket,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefix:'recordings',limit:100,offset,sortBy:{column:'name',order:'asc'}})});
  const items=await response.json();if(!Array.isArray(items))throw Error('Unexpected storage listing.');
  for(const item of items){
   if(!/^[a-f0-9-]{36}\.json\.gz$/.test(item.name)){skipped++;continue;}
   const destination=path.join(directory,item.name.replace(/\.gz$/,''));
   try{await access(destination);existing++;continue;}catch{}
   const data=await get('object/authenticated/'+bucket+'/recordings/'+item.name);
   let size=0;const chunks=[];
   for await(const chunk of data.body){size+=chunk.length;if(size>8_000_000)throw Error('Recording exceeds download size limit.');chunks.push(chunk);}
   const raw=gunzipSync(Buffer.concat(chunks),{maxOutputLength:32_000_000});
   const recording=JSON.parse(raw.toString());
   if(recording.version!==5||!Array.isArray(recording.columns)||!Array.isArray(recording.samples))throw Error('Unsupported downloaded recording.');
   await writeFile(destination+'.tmp',raw);await rename(destination+'.tmp',destination);downloaded++;
   if(downloaded>=limit)break;
  }
  if(items.length<100)break;
 }
 return {downloaded,existing,skipped,directory};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 try{console.log(JSON.stringify(await syncTelemetry()));}catch(error){console.error(error.message);process.exitCode=1;}
}
