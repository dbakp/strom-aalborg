import { createRequire } from 'module'; import fs from 'fs'; const { chromium } = createRequire('/opt/npm-tools/node_modules/')('playwright');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), cx = await b.newContext({ viewport: { width: 666, height: 402 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 }), p = await cx.newPage();
p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,600))});
await p.goto('http://localhost:8172/index.html?still&lang=en&q='+(process.argv[2]||'phone')); await p.waitForFunction('window.__ready', null, { timeout: 400000 });
await p.evaluate(()=>{document.getElementById('who').hidden=true;STROM.start({ type: 'race', quick: 1, track: 'harbour', alt: 0 })}); await p.waitForFunction("STROM.state==='race'", null, { timeout: 400000 }); await p.waitForTimeout(2500);
await p.addStyleTag({ content: '#veil{display:none!important}' });
console.log(await p.evaluate(()=>{const S=STROM;for(let k=0;k<20;k++)S.frame(1/30);const v=S.views.find(v=>v.lod===0||v.near)||S.views[0];return JSON.stringify({night:S.tr.cfg.night,uN:S.U.uNight.value,st:v.st,lods:S.views.map(v=>v.lod+v.id+(v.human||'')),vis:v.m.root.visible,mats:v.m.materials.length,bk:S.g.mOut.uniforms.bk.value})}));
for (const [k,cmd] of [['a',''],['b','brake']]) { fs.writeFileSync('/tmp/race_'+k+'.jpg',Buffer.from((await p.evaluate(()=>{for(let k=0;k<30;k++)STROM.frame(1/30);return STROM.g.r.domElement.toDataURL('image/jpeg',.93)})).split(',')[1],'base64')); }
await b.close();
