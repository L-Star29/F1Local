// Five elastic supports across a 30 cm wide, 18 cm long tyre footprint.
// A fixed load/deflection keeps a flat surface unchanged and shares support
// progressively across a kerb edge; sample count never multiplies tyre grip.
const footprint=[[0,0,.4],[-.15,-.09,.15],[.15,-.09,.15],[-.15,.09,.15],[.15,.09,.15]];
export function tyreContact(road,kerbs,ground,x,z,y,yaw,detailed=true){
 const heights=[],grips=[],weights=[],drags=[],contact={};const sin=Math.sin(yaw),cos=Math.cos(yaw);
 for(let i=0;i<(detailed?5:1);i++){
  const [lat,long,w]=footprint[i],px=x+cos*lat+sin*long,pz=z-sin*lat+cos*long;
  const rh=road.height(px,pz),kh=kerbs?.height(px,pz);
  const kerb=kh!=null&&Math.abs(kh-y)<.3;
  contact.kind='other';
  const h=kerb?Math.max(kh,rh??kh):rh??ground.height(px,pz,contact)??y;
  const kind=Math.abs(h-y)<.45?contact.kind:'other';
  heights.push(Math.abs(h-y)<.45?h:y);
  grips.push(rh!=null?1:kerb?.9:kind==='grass'?.48:kind==='gravel'?.58:kind==='paved'?.98:.9);
  drags.push(kind==='grass'?.052:kind==='gravel'?.24:0);
  weights.push(detailed?w:1);
 }
 if(!detailed)return {height:heights[0],grip:grips[0],drag:drags[0]};
 // Solve parallel unilateral springs under a constant reference deflection.
 const compression=.012;let base=Math.min(...heights)-compression;
 for(let pass=0;pass<5;pass++){
  let sum=0,weight=0;for(let i=0;i<5;i++)if(heights[i]>base){sum+=heights[i]*weights[i];weight+=weights[i];}
  const next=(sum-compression)/weight;if(Math.abs(next-base)<1e-9)break;base=next;
 }
 let load=0,grip=0,drag=0;for(let i=0;i<5;i++){const force=Math.max(0,heights[i]-base)*weights[i];load+=force;grip+=force*grips[i];drag+=force*drags[i];}
 return {height:base+compression,grip:load>0?grip/load:1,drag:load>0?drag/load:0};
}
