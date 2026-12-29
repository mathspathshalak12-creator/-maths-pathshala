import assert from 'node:assert/strict';
import {archived,stage,validDate,followupState,crmMetrics,filterCrm,validateCrm,canOnboard} from '../js/admin/admission-crm.mjs';
const today='2026-12-29';
const rows=[{id:'1',studentName:'Demo One',parentPhone:'98765 43210',crm:{followupDate:'2026-12-28'}},
{id:'2',status:'Contacted',crm:{followupDate:today}},
{id:'3',status:'Discussion / Demo',crm:{followupDate:'2026-12-31'}},
{id:'4',status:'Enrolled',crm:{followupDate:'2026-12-28',linkedStudentId:'student@example.test'}},
{id:'5',status:'Closed',crm:{followupDate:today}},
{id:'6',status:'Archived'},{id:'7',archived:true,status:'New'},{id:'8',status:'Selected'}];
assert.equal(stage(rows[0]),'New');
assert.equal(archived(rows[5]),true);
assert.equal(archived(rows[6]),true);
assert.deepEqual(rows.map(a=>followupState(a,today)),['overdue','today','upcoming','inactive','inactive','inactive','inactive','unscheduled']);
assert.deepEqual(crmMetrics(rows,today),{stages:{New:1,Contacted:1,'Discussion / Demo':1,Selected:1,Enrolled:1,Closed:1,Archived:2},overdue:1,dueToday:1,unscheduled:1});
const ids=options=>filterCrm(rows,{today,...options}).map(a=>a.id);
assert.deepEqual(ids({}),['1','2','3','8','4','5']);
assert.deepEqual(ids({status:'Archived'}),['6','7']);
assert.deepEqual(ids({status:'Enrolled'}),['4']);
assert.deepEqual(ids({followup:'today'}),['2']);
assert.deepEqual(ids({search:'9876543210'}),['1']);
assert.deepEqual(ids({search:'DEMO ONE'}),['1']);
assert.deepEqual(ids({search:'student@example.test'}),['4']);
assert.equal(validDate('2024-02-29'),true);
assert.equal(validDate('2026-02-29'),false);
assert.equal(validDate('2026-13-01'),false);
assert.deepEqual(validateCrm({note:'  Called  ',demoDate:today}),{followupDate:'',demoDate:today,testStatus:'Not scheduled',note:'Called'});
assert.throws(()=>validateCrm({followupDate:'2026-02-30'}));
assert.throws(()=>validateCrm({testStatus:'invalid'}));
assert.throws(()=>validateCrm({note:'x'.repeat(1001)}));
assert.equal(canOnboard(rows[0]),true);
assert.equal(canOnboard(rows[3]),false);
assert.equal(canOnboard(rows[4]),false);
assert.equal(canOnboard(rows[5]),false);
assert.equal(canOnboard({formType:'query'}),false);
assert.equal(canOnboard({formType:'test'}),false);
assert.equal(canOnboard({formType:'admission',serviceId:'custom-test'}),false);
assert.equal(canOnboard({crm:{linkedStudentId:'test@example.test'}}),false);
console.log('Admission CRM: 25 assertions passed');
