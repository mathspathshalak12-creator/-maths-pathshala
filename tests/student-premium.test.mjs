import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const html=read('index.html'),css=read('css/student-premium.css'),portal=html.slice(html.indexOf('<!-- Student dashboard:'),html.indexOf('<div id="main-site"'));
test('premium visual layer is exclusive to signed-in dashboard',()=>{
 assert.match(html,/href="css\/student-premium\.css\?v=2"/);
 const cleaned=css.replace(/\/\*[\s\S]*?\*\//g,'');
 const heads=[...cleaned.matchAll(/([^{}]+)\{/g)].map(x=>x[1].trim());
 assert.ok(heads.length>60);
 for(const selector of heads){if(selector.startsWith('@media'))continue;if(['html body.student-logged-in #float-wa','html body.student-logged-in:has(#student-dashboard #portal-more-menu:not([hidden])) #float-wa'].includes(selector))continue;assert.match(selector,/^html body\.student-logged-in #student-dashboard\.study-desk/);}
 assert.doesNotMatch(css,/url\(|@import|#main-site|#admin-screen/);
 assert.equal((cleaned.match(/\{/g)||[]).length,(cleaned.match(/\}/g)||[]).length);
});
test('real KPI bindings, shortcuts, panels and insight route ownership remain intact',()=>{
 const ids=[...portal.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
 assert.equal(new Set(ids).size,ids.length);
 for(const id of ['dashboard','dash-found-content','dash-kpi-attendance','dash-kpi-latest-score','dash-kpi-streak','dash-kpi-rank','mp-v4-range','mp-v4-monthly-plot','desk-week-days','desk-week-agenda','panel-daily','panel-fees','panel-performance','portal-more-menu','portal-homework-filter','portal-resource-search'].filter(x=>x!=='dashboard'))assert.ok(ids.includes(id),id);
 assert.ok(portal.indexOf('student-kpi-grid')<portal.indexOf('student-focus'));
 assert.match(portal,/<div class="mp-premium-insights" data-portal-home>\s*<section id="mp-v4-monthly" data-portal-home/);
 assert.equal((portal.match(/class="mp-kpi-icon" aria-hidden="true"/g)||[]).length,3);
 assert.match(portal,/class="desk-week" data-portal-home/);
 assert.match(portal,/id="portal-more-menu" hidden/);
 assert.match(css,/#dash-found-content \.mp-portal-inactive[^{}]*\{display:none!important\}/);
 assert.match(css,/\.mp-premium-insights:not\(\.mp-portal-inactive\)/);
});
test('responsive breakpoints and reduced-motion preferences retained',()=>{
 for(const q of ['min-width:1050px','max-width:1200px','max-width:760px','max-width:380px','prefers-reduced-motion:reduce'])assert.ok(css.includes(q));
 assert.match(css,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)!important/);
 assert.match(css,/\.mp-dash-mobile-nav button\{min-height:49px!important/);
 assert.match(css,/\.student-hero-card:before[^{}]*\{[^}]*animation:none!important/);
});
function luminance(hex){const c=hex.match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722}
test('premium text color pairs meet normal-text WCAG AA contrast',()=>{
 for(const [fg,bg] of [['267253','e8f6ef'],['285da0','edf3ff'],['8c5e17','fcf2df'],['705397','f1edfa'],['405670','e8f6ef'],['4c6077','edf3ff'],['1e3349','ebcf94'],['dce7f4','173759'],['ffe8b7','16466a'],['1b324f','f4d69d'],['e1ebf8','142b4b'],['52657b','f7f9fc']]){
 const a=luminance(fg),b=luminance(bg);assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,fg+' on '+bg);}
});

test('signed-in mobile WhatsApp support clears the bottom nav and does not block More',()=>{
 assert.match(html,/<a[^>]*id="float-wa"/);
 assert.match(css,/@media\(max-width:760px\)\{\s*html body\.student-logged-in #float-wa\{bottom:calc\(96px \+ env\(safe-area-inset-bottom,0px\)\)!important/);
 assert.match(css,/html body\.student-logged-in:has\(#student-dashboard #portal-more-menu:not\(\[hidden\]\)\) #float-wa\{visibility:hidden!important;pointer-events:none!important\}/);
 assert.match(read('css/student-v3.css'),/\.mp-dash-mobile-nav\{[^}]*bottom:max\(8px,env\(safe-area-inset-bottom\)\)!important/);
});
