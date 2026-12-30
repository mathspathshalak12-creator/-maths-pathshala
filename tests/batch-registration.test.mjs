import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolveBatchRegistration,makeBatchApplication,batchSubjects} from '../js/batch-registration.mjs';
const raw={items:[{id:'offline',name:'Offline Small Batch',enabled:true}],forms:{admission:{enabled:true}}};
const stats={batchStats:[{id:'sample-10',class:'10',name:'Rankers',timing:'Evening'},{id:'sample-12',class:'12',name:'Maths'}]};
test('batch-specific admission respects server-published availability and exact batch ID',()=>{
 const context=resolveBatchRegistration(raw,stats,'sample-10');
 assert.equal(context.batch.name,'Rankers');
 assert.deepEqual(context.subjects,['Mathematics','Physics','Chemistry']);
 assert.deepEqual(batchSubjects('12'),['Mathematics']);
 assert.throws(()=>resolveBatchRegistration(raw,stats,'deleted'));
 assert.throws(()=>resolveBatchRegistration({...raw,forms:{admission:{enabled:false}}},stats,'sample-10'));
 assert.throws(()=>resolveBatchRegistration({...raw,forms:{admission:{enabled:true,batchRegistration:'off'}}},stats,'sample-10'));
 assert.throws(()=>resolveBatchRegistration({...raw,items:[{id:'offline',enabled:false}]},stats,'sample-10'));
});
test('multi-subject choices and batch info are saved using the existing admissions schema',()=>{
 const context=resolveBatchRegistration(raw,stats,'sample-10');
 const payload=makeBatchApplication(context,{studentName:'Example',contact:'9000000000',subjects:['Physics','Mathematics']},'timestamp');
 assert.equal(payload.subject,'Mathematics, Physics');
 assert.equal(payload.preferredBatch,'Rankers');
 assert.equal(payload.academicContext,'Batch ID: sample-10');
 assert.equal(payload.formType,'admission');
 assert.equal(payload.status,'New');
 assert.equal(payload.serviceId,'offline');
 assert.throws(()=>makeBatchApplication(context,{studentName:'Example',contact:'9000000000',subjects:[]},'timestamp'));
 assert.throws(()=>makeBatchApplication(context,{studentName:'Example',contact:'9000000000',subjects:['Biology']},'timestamp'));
});
test('existing general admission and admin configuration remain connected',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('admission.html'),/mountBatchRegistration/);
 assert.match(read('admission.html'),/: mountForms\(/);
 assert.match(read('index.html'),/admission\.html\?service=offline&amp;batch=/);
 assert.match(read('js/admin/manager.mjs'),/Batch-specific short registration/);
 assert.match(read('admin.html'),/\['subject','Selected Subjects'\]/);
});
