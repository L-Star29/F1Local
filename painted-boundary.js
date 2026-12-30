import {nearest} from './tracks.js';
import {copseWhiteLines} from './data/copse-white-lines.js';
const regions=new WeakMap();
// null means no verified painted boundary is installed for this location.
export function paintedRoadContains(track,x,z,margin=0){
 if(track?.id!=='gb-1948')return null;
 let bounds=regions.get(track);
 if(!bounds){const pts=track.pts.filter(p=>p.s>=2790&&p.s<=3210);bounds={minX:Math.min(...pts.map(p=>p.x))-25,maxX:Math.max(...pts.map(p=>p.x))+25,minZ:Math.min(...pts.map(p=>p.z))-25,maxZ:Math.max(...pts.map(p=>p.z))+25};regions.set(track,bounds);}
 if(x<bounds.minX||x>bounds.maxX||z<bounds.minZ||z>bounds.maxZ)return null;
 const p=nearest(track,x,z),index=p.s-2800;
 if(index<0||index>400)return null;
 const i=Math.min(399,Math.floor(index)),f=index-i,a=copseWhiteLines[i],b=copseWhiteLines[i+1];
 const left=a[0]+(b[0]-a[0])*f,right=a[1]+(b[1]-a[1])*f;
 return p.offset>=left-margin&&p.offset<=right+margin;
}
