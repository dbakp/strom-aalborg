// node test/place-shot.mjs name "query" [name "query" ...]
import {createRequire} from 'module';const require=createRequire('/opt/npm-tools/node_modules/');const {chromium}=require('playwright');
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});const a=process.argv.slice(2);
for(let i=0;i<a.length;i+=2){const p=await b.newPage({viewport:{width:960,height:540}});p.on('console',m=>{if(m.type()=='error'||m.type()=='warning')console.log(m.text().slice(0,900))});p.on('pageerror',e=>console.log('ERR',e.stack.slice(0,600)));await p.goto('http://localhost:'+(process.env.PORT||8124)+'/test/place.html?'+a[i+1]);try{await p.waitForFunction('window.done',null,{timeout:90000});console.log(a[i],JSON.stringify(await p.evaluate('info')));await p.screenshot({path:`shots/place/${a[i]}.png`})}catch(e){console.log('fail',a[i],String(e).slice(0,200))}await p.close()}
await b.close();
