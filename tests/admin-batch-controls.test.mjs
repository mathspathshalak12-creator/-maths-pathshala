import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../admin.html',import.meta.url),'utf8');
test('syllabus tracker is no longer hidden by extras and batch controls are discoverable',()=>{
 const cleanup=html.match(/<style id="mp-admin-cleanup">([\s\S]*?)<\/style>/)[1];
 assert.doesNotMatch(cleanup,/academic-syllabus-admin/);
 assert.match(html,/href="#academic-syllabus-admin" data-admin-route><strong>Publish batch syllabus/);
 assert.match(html,/href="#batches-section" data-admin-route><strong>Batches &amp; visitor popup/);
 assert.match(html,/Visitor popup ON' : ' · Visitor popup OFF/);
});
test('batch picker includes configured and legacy enrolled batches and publish verifies server roster',()=>{
 const group=html.slice(html.indexOf('function refreshSyllabusGroups'),html.indexOf('function renderAcademicRoster'));
 assert.match(group,/for\(const b of batchesCache\)/);
 assert.match(group,/for\(const s of allStudentsCache\)/);
 const publish=html.slice(html.indexOf("academicById('academic-syllabus-save').onclick"),html.indexOf('function refreshHomeworkChoices'));
 assert.match(publish,/if\(!academicLoadOK\)/);
 assert.match(publish,/getDocsFromServer\(collection\(db,'students'\)\)/);
 assert.match(publish,/batch.update\(d.ref,\{academicSyllabus:chapters\}\)/);
 assert.doesNotMatch(publish,/deleteDoc\(|setDoc\(/);
});
