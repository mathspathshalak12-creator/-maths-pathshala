import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readLaunchReference,withLaunchReference,normalizeChannel,withChannel} from '../js/launch-attribution.mjs';
import {applicationChannel,campaignCatalogue,filterLaunchRecords,launchSummary,duplicateCandidates,appendCrmActivity,followupMessage} from '../js/admin/launch-crm.mjs';
const today='2026-12-30';
const rows=[
 {id:'1',studentName:'Sample One',parentPhone:'9000000000',className:'10',preferredBatch:'Rankers',academicContext:withLaunchReference('Batch ID: b','launch-a','popup'),source:'Batch Waiting List',crm:{followupDate:today}},
 {id:'2',studentName:'sample one',parentPhone:'919000000000',className:'Class 10',academicContext:'Batch ID: b | Launch ID: launch-a',status:'Enrolled',crm:{linkedStudentId:'test@example.test'}},
 {id:'3',studentName:'Sibling',parentPhone:'9000000000',className:'11',concern:withLaunchReference('Question','launch-b','alert'),source:'Batch Pre-registration',crm:{followupDate:'2026-12-29'}},
 {id:'4',studentName:'Direct',className:'12',status:'Archived'},
 {id:'5',studentName:'Direct two',className:'12'}
];
test('existing application content, historical launch IDs and direct forms stay compatible',()=>{
 assert.equal(withLaunchReference('existing','',null),'existing');
 assert.deepEqual(readLaunchReference(rows[0]),{id:'launch-a',channel:'popup'});
 assert.deepEqual(readLaunchReference(rows[1]),{id:'launch-a',channel:'unknown'});
 assert.equal(readLaunchReference(rows[2]).id,'launch-b');
 assert.equal(applicationChannel(rows[4]),'Direct / untracked');
 assert.equal(normalizeChannel('__proto__'),'detail');
 assert.equal(withChannel('admission.html?launch=a','card'),'admission.html?launch=a&via=card');
});
test('campaign AND class/channel filters and meaningful conversion counts',()=>{
 assert.deepEqual([...campaignCatalogue(rows,[{id:'launch-a',title:'Class 10'}])],[['launch-a','Class 10'],['launch-b','Previous launch · launch-b']]);
 assert.deepEqual(filterLaunchRecords(rows,{campaign:'launch-a',grade:'10',channel:'popup'}).map(a=>a.id),['1']);
 assert.deepEqual(filterLaunchRecords(rows,{campaign:'@direct'}).map(a=>a.id),['4','5']);
 assert.deepEqual(launchSummary(rows,today),{total:4,archived:1,newCount:3,enrolled:1,linked:1,conversion:25,waiting:1,early:1,due:2});
 assert.equal(launchSummary([],today).conversion,null);
});
test('repeat flags do not merge siblings; activity is bounded; WhatsApp is draft only',()=>{
 assert.deepEqual([...duplicateCandidates(rows)].sort(),['1','2']);
 let crm={activity:[]};for(let i=0;i<35;i++)crm.activity=appendCrmActivity(crm,{type:'Follow-up',at:i,detail:'Note '+i});
 assert.equal(crm.activity.length,30);assert.equal(crm.activity[0].at,5);
 assert.match(followupMessage(rows[0]),/^https:\/\/wa.me\/919000000000\?text=/);
 assert.equal(followupMessage({parentPhone:'123'}),'');
});
test('all registration paths carry verified launch attribution and CRM reads complete server list',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('admission.html'),/const attribution=await verifyOpen\(\);if\(attribution\)/);
 assert.match(read('js/site-forms.mjs'),/withLaunchReference\(concern,launchId,channel\)/);
 assert.match(read('js/batch-registration.mjs'),/withLaunchReference\('Batch ID: '/);
 assert.match(read('admin.html'),/getDocsFromServer\(collection\(db,'admissions'\)\)/);
 assert.match(read('admin.html'),/crm-launch-breakdown/);
});
