import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {launchDate,countdownParts} from '../js/launch-studio.mjs';
import {verifiedSeat,campaignMode,campaignFormAllowed} from '../js/launch-automation.mjs';
import {registrationState,updateCountdowns} from '../js/public-launches.mjs';
import {fetchPublicDocument} from '../js/launch-network.mjs';
import {settings} from '../js/website.mjs';
const now=Date.parse('2027-04-01T10:00:00+05:30');
test('IST date parsing rejects dates that JavaScript would silently normalize',()=>{
 assert.ok(Number.isNaN(launchDate('2027-02-29T12:00')));
 assert.ok(Number.isNaN(launchDate('2027-04-31T12:00')));
 assert.ok(Number.isNaN(launchDate('2027-01-01T24:00')));
 assert.equal(launchDate('2028-02-29T12:00'),Date.parse('2028-02-29T12:00:00+05:30'));
 assert.deepEqual(countdownParts('2027-04-01T10:01',now),[0,0,1,0]);
});
test('malformed seat counts fail safely and invalid opening dates cannot pre-register',()=>{
 assert.deepEqual(verifiedSeat({seatCountVerified:true,batchStats:{}},'b'),{known:false});
 assert.deepEqual(verifiedSeat({seatCountVerified:true,batchStats:[null]},'b'),{known:false});
 assert.equal(campaignMode({status:'published',registration:'batch',preRegistration:true,registrationStart:'2027-02-30T12:00'},null,now),'closed');
});
test('scheduled linked service closes every campaign registration path',()=>{
 const c={id:'c',status:'published',title:'Test',sourceType:'service',sourceId:'offline',registration:'query'};
 const cfg=settings({launches:[c],items:[{id:'offline',enabled:true,start:'2027-04-02T00:00'}],forms:{query:{enabled:true}}});
 assert.equal(campaignFormAllowed(cfg,'c','query',now),false);
 assert.equal(registrationState(c,cfg,now).href,'');
 cfg.items[0].start='2027-03-31T00:00';
 assert.equal(campaignFormAllowed(cfg,'c','query',now),true);
 assert.match(registrationState(c,cfg,now).href,/launch=c/);
});
test('expired countdown hides instead of leaving permanent zeros',()=>{
 const expired={dataset:{launchCountdown:'2020-01-01T00:00'},hidden:false,querySelectorAll:()=>[]};
 updateCountdowns({querySelectorAll:()=>[expired]});
 assert.equal(expired.hidden,true);
});
test('public document request handles rejection, JSON and bounded timeout',async()=>{
 const response={ok:true,json:async()=>({fields:{}})};
 const result=await fetchPublicDocument('stats/public',{fetcher:async(url,{signal})=>{assert.match(url,/stats\/public$/);assert.equal(signal.aborted,false);return response;}});
 assert.equal(result.response,response);
 await assert.rejects(fetchPublicDocument('stats/public',{timeoutMs:10,fetcher:(url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('timed out'))))}),/timed out/);
});
test('new assets and responsive affordances wired on all launch pages',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('index.html'),/public-launches.mjs\?v=4/);
 assert.match(read('launch.html'),/public-launches.css\?v=3/);
 assert.match(read('admission.html'),/batch-registration.mjs\?v=4/);
 assert.match(read('css/public-launches.css'),/mp-launch-dialog-head\{position:sticky/);
 assert.match(read('js/admin/launch-editor.mjs'),/Publication checks/);
 assert.match(read('website-admin.html'),/manager-auth.mjs\?v=latest-2/);
});
