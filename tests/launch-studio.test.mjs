import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {newLaunch,sortedLaunches,launchWindow,countdownParts,batchSeatState,registrationHref,validateLaunches,publicLaunchSnapshot,hasLocalLaunches} from '../js/launch-studio.mjs';
import {settings} from '../js/website.mjs';
import {changedGroups} from '../js/admin/cms-visuals.mjs';
const at=s=>Date.parse(s+'+05:30');
const config=settings({items:[{id:'offline',name:'Offline Small Batch'}],forms:{admission:{enabled:true}}});
test('new launch stays a draft and publication lifecycle uses IST and expiry boundaries',()=>{
 const draft=newLaunch('example');assert.equal(draft.status,'draft');
 const item={...draft,status:'published',start:'2027-03-15T09:00',end:'2027-04-02T00:00',registrationStart:'2027-03-20T09:00',registrationEnd:'2027-04-01T00:00',countdownAt:'2027-04-01T00:00'};
 assert.equal(launchWindow(item,at('2027-03-15T08:59')),'Scheduled');
 assert.equal(launchWindow(item,at('2027-03-15T09:00')),'Coming soon');
 assert.equal(launchWindow(item,at('2027-03-20T09:00')),'Live');
 assert.equal(launchWindow(item,at('2027-04-01T00:00')),'Registration closed');
 assert.equal(launchWindow(item,at('2027-04-02T00:00')),'Expired');
 assert.equal(launchWindow({...item,status:'archived'},Date.now()),'Archived');
 assert.deepEqual(countdownParts(item.countdownAt,at('2027-03-31T23:59')),[0,0,1,0]);
 assert.deepEqual(countdownParts(item.countdownAt,at('2027-04-02T00:00')),[0,0,0,0]);
});
test('seats reflect configured batch and confirmed summary, never invent unavailable filled counts',()=>{
 const batch={id:'b',capacity:8};assert.deepEqual(batchSeatState(batch,[]),{known:false,capacity:8});
 assert.equal(batchSeatState(batch,[{id:'b',filled:7}]).remaining,1);
 assert.equal(batchSeatState(batch,[{id:'b',filled:8}]).full,true);
 assert.equal(batchSeatState(batch,[{id:'b',filled:9}]).remaining,0);
});
test('registration links reuse existing admission routes and validate linked records before publication',()=>{
 const c={...newLaunch('a'),title:'New maths',summary:'Example',status:'published',sourceType:'batch',sourceId:'abc?x',registration:'batch'};
 assert.equal(registrationHref(c,config),'admission.html?service=offline&batch=abc%3Fx');
 validateLaunches([c],config,[{id:'abc?x'}]);
 assert.throws(()=>validateLaunches([c],config,[]),/existing batch/);
 assert.throws(()=>validateLaunches([{...c,priority:11}],config,[{id:'abc?x'}]),/Priority/);
 assert.throws(()=>validateLaunches([{...c,imageUrl:'javascript:alert(1)'}],config,[{id:'abc?x'}]),/HTTPS/);
 assert.throws(()=>validateLaunches([{...c,start:'2027-04-01T00:00',end:'2027-03-01T00:00'}],config,[{id:'abc?x'}]),/expiry/);
 assert.throws(()=>validateLaunches([{...c,sourceType:'standalone'}],config),/registration destination/);
 assert.deepEqual(sortedLaunches([{id:'a',priority:1},{id:'b',priority:10}]).map(x=>x.id),['b','a']);
});
test('campaign configuration is included in versioned settings and does not alter original services',()=>{
 const item=newLaunch('x'),after=settings({...config,launches:[item]});
 assert.deepEqual(after.items,config.items);
 assert.deepEqual(after.launches,[item]);
 assert.deepEqual(changedGroups(config,after),['Launch Studio']);
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('website-admin.html'),/data-tab="launches"/);
 assert.match(read('admin.html'),/website-admin\.html\?tab=launches/);
 assert.match(read('js/admin/manager.mjs'),/validateLaunches\(publicLaunchSnapshot\(draft\).launches/);
 assert.match(read('js/admin/manager-auth.mjs'),/getDocsFromServer\(collection\(db,'batches'\)\)/);
 assert.doesNotMatch(read('js/admin/launch-editor.mjs'),/setDoc\(|deleteDoc\(|addDoc\(/);
});

test('unpublished and archived campaigns never enter the public settings document',()=>{
 const draft={...config,launches:[newLaunch('d'),{...newLaunch('p'),status:'published'},{...newLaunch('a'),status:'archived'}]};
 assert.equal(hasLocalLaunches(draft),true);
 assert.deepEqual(publicLaunchSnapshot(draft).launches.map(x=>x.id),['p']);
 assert.equal(draft.launches.length,3);
 const manager=readFileSync(new URL('../js/admin/manager.mjs',import.meta.url),'utf8');
 assert.match(manager,/await save\(version,publicDraft,published\)/);
});
