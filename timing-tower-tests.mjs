import assert from 'node:assert/strict';
import {TimingTower} from './timing-tower.js';
function node(){
 return {children:[],append(child){this.children.push(child)},replaceChildren(...kids){this.children=kids}};
}
globalThis.document={createElement:node};
const el=node(),tower=new TimingTower();
const drivers=[{id:'you',name:'You',progress:15,car:{stint:{id:'soft'}}},{id:'ai',name:'Alex',progress:2,car:{}}];
tower.draw(el,drivers,'you',1,5891,8);
assert.equal(el.children[1].children[1].textContent,'You [S]');
assert.equal(el.children[2].children[1].textContent,'Alex');
drivers[0].car.pit={phase:'Changing tyres'};
tower.draw(el,drivers,'you',2,5891,8);
assert.equal(el.children[1].children[2].textContent,'PIT');
drivers[0].car.pit=null;drivers[0].car.stint.id='hard';
tower.draw(el,drivers,'you',3,5891,8);
assert.equal(el.children[1].children[1].textContent,'You [H]');
assert.equal(el.children[1].children[2].textContent,'Leader');
console.log('PASS: timing tower compounds, legacy drivers and live pit status');
