import { createRequire } from 'module'; import fs from 'fs'; const { chromium } = createRequire('/opt/npm-tools/node_modules/')('playwright');
const css=fs.readFileSync('style.css','utf8'), ui=fs.readFileSync('js/ui.js','utf8'); const inner=/e\.innerHTML = '(.*?)';/s.exec(ui);
const h=/--h/.exec(ui)?[...ui.matchAll(/.{0,120}--h.{0,120}/g)].map(m=>m[0]):[]; console.log(h[0]||'h set elsewhere');
const b=await chromium.launch(); 
for(const [w,ht] of [[1470,776],[2340,1236],[1280,720],[844,390],[932,430],[667,375],[390,844],[768,1024],[1024,768]]) for(const mir of [0,1]){
 const p=await b.newPage({viewport:{width:w,height:ht}});
 await p.setContent(`<style>${css}</style><div id="huds"><div class="hud p0 solo" style="position:fixed;left:0;top:0;width:${w}px;height:${ht}px"><div class="task h2">2680 m to go</div><div class="heat"><i></i></div></div></div><div id="mir" ${mir?'':'hidden'}></div>`);
 const r=await p.evaluate(()=>{const R=document.createRange();R.selectNodeContents(document.querySelector('.task'));const t=R.getBoundingClientRect(),h=document.querySelector('.heat').getBoundingClientRect();return [getComputedStyle(document.querySelector('.task')).fontSize,Math.round(t.top),Math.round(t.bottom),Math.round(h.top),Math.round(h.bottom)]});
 console.log(w+'x'+ht,mir?'mirror':'      ',r.join(' '),r[3]>=r[2]-1?'ok':'OVERLAP'); await p.close();}
await b.close();
