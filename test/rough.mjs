// Races with ramps, roadworks and ways round: does everybody get through, and what does it cost or give?
import fs from 'fs';import {Track,Race,Car,Fake,DRIVE} from '../js/sim.js';import {TRACKS,ORDER} from '../js/config.js';
const J=JSON.parse(fs.readFileSync('data/tracks.json')).tracks,I=Object.keys(DRIVE);
for(const id of ORDER)for(const rev of [0,1]){const T=new Track(id,J[id],TRACKS[id],rev),tot={jump:0,land:0,air:0,cones:0,cut:0,cutEnd:0,stuck:0,wall:0,hum:{}};const tm={};
 for(const f of [0,1])for(const seed of [3,8,21]){const cs=I.concat('lyn').map((q,i)=>new Car(i,i===3?'lyn':q,i===3?{human:true,pl:0,easy:true,help:1}:{}));const r=new Race(T,cs,{level:'normal',seed,feats:f,traffic:1}),k=new Fake(.75,seed),me=cs[3];let slow=new Float32Array(6);
  r.onEv=(c,e,v)=>{if(!f)return;if(e in tot)tot[e]++;if(c.human&&(e in tot))tot.hum[e]=(tot.hum[e]||0)+1;if(e==='land')tot.air=Math.max(tot.air,v);if(e==='bumpHard')tot.wall++;};
  while(!r.over&&r.t<300){r.step([me.done?{steer:0}:k.read(r,me)]);cs.forEach((c,i)=>{if(!c.done&&r.t>6&&c.v<4){slow[i]+=1/120;if(slow[i]>3){tot.stuck++;slow[i]=-1e9;console.log('  STUCK',id,rev,c.i,c.id,'s',c.s|0,'d',c.d.toFixed(1),'tk',!!c.tk,'h',c.h,'v',c.v.toFixed(1),'t',r.t|0)}}else slow[i]=Math.max(0,slow[i]);});}
  (tm[f]??=[]).push(me.time,Math.min(...cs.filter(c=>!c.human).map(c=>c.time)));}
 const av=(a,o)=>a.filter((_,i)=>i%2===o).reduce((x,y)=>x+y,0)/3;console.log(id,rev,'me',av(tm[0],0).toFixed(1),'->',av(tm[1],0).toFixed(1),'best rival',av(tm[0],1).toFixed(1),'->',av(tm[1],1).toFixed(1),JSON.stringify(tot));}
