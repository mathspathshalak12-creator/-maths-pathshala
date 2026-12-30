import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../admin.html',import.meta.url),'utf8');
const load=html.slice(html.indexOf('async function loadStudentList(){'),html.indexOf('function updateFinanceOverview()'));
const render=html.slice(html.indexOf('function renderStudentList(){'),html.indexOf("document.getElementById('export-csv-btn').addEventListener"));
test('student registry requires a fresh server read, and never displays a partial cache as complete',()=>{
 assert.match(load,/getDocsFromServer\(collection\(db, "students"\)\)/);
 assert.match(load,/snap\.metadata\?\.fromCache \|\| snap\.metadata\?\.hasPendingWrites/);
 assert.ok(load.indexOf('nextStudents.push')<load.indexOf('allStudentsCache=nextStudents'));
 assert.match(load,/if\(!isCurrent\(\)\)return/);
 assert.match(load,/Student count not verified/);
 assert.doesNotMatch(load,/deleteDoc\(|setDoc\(|updateDoc\(/);
});
test('student registry distinguishes filtered count from full server count and offers a clear-filter refresh',()=>{
 assert.match(html,/id="student-record-count"/);
 assert.match(render,/Showing '\+filtered.length\+' of '\+allStudentsCache.length/);
 assert.match(render,/student-show-all-btn/);
 assert.match(render,/student-filter'\)\.value='all'/);
 assert.match(render,/student-search'\)\.value=''/);
});
