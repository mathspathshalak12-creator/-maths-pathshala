import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {settings} from '../js/website.mjs';
import {changedGroups,cmsSummary,previewWidth,fieldMatches,preparePublicPreview} from '../js/admin/cms-visuals.mjs';
test('draft changes are categorized across all public setting fields, no key-order false positives',()=>{
 const old=settings(),next=structuredClone(old);
 assert.deepEqual(changedGroups(old,next),[]);
 next.text={hello:'new'};next.hidden={hero:true};next.items[0].enabled=false;next.forms.query={enabled:true};next.order.reverse();next.notice='Demo day';
 assert.deepEqual(changedGroups(old,next),['Homepage content','Section visibility','Services','Forms & test links','Section order','Announcements & activities']);
 assert.deepEqual(changedGroups({...old,text:{a:'A',b:'B'}},{...old,text:{b:'B',a:'A'}}),[]);
});
test('published availability uses existing IST boundaries, disabled services and links',()=>{
 const config=settings({items:[{id:'offline',enabled:true,start:'2026-12-30T10:00',end:'2026-12-30T11:00'}],forms:{admission:{enabled:true},query:{enabled:true},exam:{enabled:true,url:'http://invalid'}},hidden:{hero:true},blocks:[{enabled:false}]});
 const pre=cmsSummary(config,Date.parse('2026-12-30T09:59:00+05:30'));
 assert.equal(pre.services,0);assert.equal(pre.forms,1);assert.equal(pre.hidden,1);assert.equal(pre.activities,0);
 const open=cmsSummary(config,Date.parse('2026-12-30T10:00:00+05:30'));
 assert.equal(open.services,1);assert.equal(open.forms,2);
 const closed=cmsSummary(config,Date.parse('2026-12-30T11:00:00+05:30'));
 assert.equal(closed.services,0);assert.equal(closed.forms,1);
});
test('preview dimensions and field search behave predictably',()=>{
 assert.deepEqual(['desktop','tablet','mobile','unknown'].map(previewWidth),[1280,768,390,1280]);
 assert.equal(fieldMatches('KANPUR','Headline','Class 10','Kanpur'),true);
 assert.equal(fieldMatches('finance','Headline','Maths','Kanpur'),false);
 assert.equal(fieldMatches(' ','Headline','Text'),true);
});
test('public preview sets released theme without script execution',()=>{
 const links=[],doc={documentElement:{dataset:{}},head:{append:n=>links.push(n)},createElement:()=>({}),querySelector:()=>null};
 preparePublicPreview(doc);
 assert.deepEqual(doc.documentElement.dataset,{mpDesign:'3',mpSurface:'website',mpTheme:'light',mpHomepage:'2'});
 assert.match(links[0].href,/homepage-v3\.css/);
});
test('CMS retains auth/session isolation, sandbox and version-checked transaction',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const html=read('website-admin.html'),manager=read('js/admin/manager.mjs'),auth=read('js/admin/manager-auth.mjs'),admin=read('admin.html');
 assert.match(html,/sandbox="allow-same-origin"/);assert.doesNotMatch(html,/sandbox="[^"]*allow-scripts/);
 for(const id of ['cms-version','cms-draft-state','cms-services','cms-forms','cms-preview-mode','cms-preview-size','cms-field-search'])assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(manager,/const previewTemplate=template\.cloneNode\(true\)/);
 assert.match(manager,/renderPreview\(mode\.value==='published'\?published:draft\)/);
 assert.match(manager,/await save\(version,publicDraft,published\)/);
 assert.match(auth,/if\(\(current\.version\|\|0\)!==version\)/);
 assert.match(auth,/if\(!stillOwner\(\)\)throw Error/);
 assert.match(admin,/website-admin\.html\?tab=pages&amp;area=hero/);
 assert.match(manager,/form\.fields\.length>=MAX_CUSTOM_FIELDS/);
});
