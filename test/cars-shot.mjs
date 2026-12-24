// node test/cars-shot.mjs out.png "query" [out2.png "query2" ...] : stills of test/cars.html (w and h go in the query)
import {createRequire} from 'module';const {chromium}=createRequire('/opt/npm-tools/node_modules/')('playwright');
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const a=process.argv.slice(2);for(let i=0;i<a.length;i+=2){const s=new URLSearchParams(a[i+1]);const p=await b.newPage({viewport:{width:+(s.get('w')||960),height:+(s.get('h')||540)}});p.on('console',m=>{const t=m.text();if(!/GPU stall|GL Driver|404/.test(t))console.log(t.slice(0,900))});p.on('pageerror',e=>console.log('ERR',e.message,e.stack?.slice(0,300)));
await p.goto('http://localhost:'+(process.env.PORT||8124)+'/test/cars.html?'+a[i+1]);await p.waitForFunction('window.DONE',null,{timeout:50000}).catch(()=>console.log('timeout'));console.log(await p.evaluate('window.INFO'));await p.screenshot({path:a[i]});await p.close()}
await b.close();
