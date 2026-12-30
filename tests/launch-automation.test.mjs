import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignMode,verifiedSeat,launchWarnings} from '../js/launch-automation.mjs';
import {registrationState} from '../js/public-launches.mjs';
import {resolveBatchRegistration,makeBatchApplication} from '../js/batch-registration.mjs';
import {settings} from '../js/website.mjs';
const now=Date.parse('2027-03-30T12:00:00+05:30');
const c={id:'launch1',title:'Class 10',summary:'New batch',status:'published',sourceType:'batch',sourceId:'batch1',registration:'batch',registrationStart:'2027-04-01T09:00',registrationEnd:'2027-04-10T09:00'};
const raw={items:[{id:'offline',name:'Offline Small Batch',enabled:true}],forms:{admission:{enabled:true}},launches:[c]};
const stats={seatCountVerified:true,batchStats:[{id:'batch1',name:'Rankers',class:'10',capacity:8,filled:8}]};
test('unverified, malformed and full summaries never invent seats',()=>{
 assert.deepEqual(verifiedSeat({...stats,seatCountVerified:false},'batch1'),{known:false});
 assert.equal(verifiedSeat(stats,'batch1').remaining,0);
 assert.equal(verifiedSeat({...stats,batchStats:[{id:'batch1',capacity:8,filled:-1}]},'batch1').known,false);
});
test('IST launch boundaries, opt-in early interest, waiting list and close',()=>{
 assert.equal(campaignMode(c,stats,now),'coming');
 assert.equal(campaignMode({...c,preRegistration:true},stats,now),'interest');
 const opens=Date.parse('2027-04-01T09:00:00+05:30');
 assert.equal(campaignMode(c,stats,opens),'waitlist');
 assert.equal(campaignMode({...c,waitlist:false},stats,opens),'full');
 assert.equal(campaignMode(c,stats,Date.parse('2027-04-10T09:00:00+05:30')),'closed');
 assert.ok(launchWarnings({...c,end:'2027-03-31T12:00'},stats,now).includes('Promotion expires within 48 hours'));
});
test('batch application rechecks campaign and saves waiting list intent in existing admission schema',()=>{
 const opens=Date.parse('2027-04-01T09:00:00+05:30');
 assert.equal(registrationState(c,settings(raw),opens,stats).label,'Join waiting list');
 const context=resolveBatchRegistration(raw,stats,'batch1',opens,'launch1');
 const payload=makeBatchApplication(context,{studentName:'Example',contact:'9000000000',subjects:['Mathematics','Physics']},'stamp');
 assert.equal(payload.source,'Batch Waiting List');
 assert.match(payload.academicContext,/Launch ID: launch1/);
 assert.throws(()=>resolveBatchRegistration(raw,stats,'batch1',now,'launch1'));
 assert.throws(()=>resolveBatchRegistration(raw,stats,'batch1',opens,'bad'));
});
