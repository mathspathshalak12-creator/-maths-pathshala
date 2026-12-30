import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {shareInFlight,createChartLoader} from '../js/performance.mjs';
test('public requests coalesce only while pending, then read fresh data',async()=>{
 let calls=0;const read=shareInFlight(()=>++calls);
 const p=read();assert.equal(p,read());assert.equal(p,read());assert.equal(await p,1);
 assert.equal(await read(),2);
});
test('failed or slow public reads do not prevent a fresh retry',async()=>{
 let calls=0,late;
 const read=shareInFlight(()=>++calls===1?new Promise(r=>{late=r}):calls===2?Promise.reject(Error('offline')):'fresh',{timeoutMs:15});
 await assert.rejects(read(),/timed out/);
 await assert.rejects(read(),/offline/);
 late('stale');assert.equal(await read(),'fresh');
});
test('chart script is lazy, shared, and can retry after an error',async()=>{
 let scripts=[],chart=false;
 const document={createElement:()=>({remove(){this.removed=true}}),head:{append(s){scripts.push(s)}}};
 const load=createChartLoader({document,hasChart:()=>chart});
 assert.equal(scripts.length,0);
 const first=load();assert.equal(first,load());assert.equal(scripts.length,1);
 scripts[0].onerror();await assert.rejects(first,/could not load/);assert.ok(scripts[0].removed);
 const second=load();chart=true;scripts[1].onload();await second;
 await load();assert.equal(scripts.length,2);
});
test('entry points avoid eager charts and observer-gated visibility',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
 const index=read('index.html'),admin=read('admin.html'),css=read('css/performance-v3.css');
 for(const html of [index,admin]){assert.doesNotMatch(html,/<script[^>]*src="[^"]*chart\.umd/);assert.match(html,/performance-v3\.css\?v=1/);}
 assert.equal((index.match(/await readPublicStats\(\)/g)||[]).length,3);
 assert.doesNotMatch(index,/const revealObserver|const statObserver/);
 assert.match(index,/scoreChartGeneration\+\+/);
 assert.match(index,/if\(current\(\)\)renderScoreChart\(scores\)/);
 assert.doesNotMatch(css,/display\s*:\s*(block|grid|flex)/);
});
