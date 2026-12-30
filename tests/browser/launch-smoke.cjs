// Run locally: node tests/browser/launch-smoke.cjs
// Uses actual HTML/JS plus synthetic campaigns, with ALL external calls mocked/blocked.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const root=path.resolve(__dirname,'../..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const date=ms=>new Date(ms+19800000).toISOString().slice(0,16);
const now=Date.now(),campaign={id:'qa-launch',status:'published',sourceType:'batch',sourceId:'qa-batch',category:'New batch',title:'Class 10 · Mathematics and science small batch',summary:'A sample campaign for testing the public registration flow. '.repeat(4),details:'Sample details',className:'Class 10',subjects:'Mathematics, Physics, Chemistry',fee:'₹1,000',priority:10,featured:true,popup:true,alert:true,notification:true,start:date(now-3600000),end:date(now+86400000),registrationStart:date(now-3600000),registrationEnd:date(now+86400000),countdownAt:date(now+3600000),registration:'batch',buttonText:'Register now',imageUrl:'https://qa.invalid/poster.png',videoUrl:'',waitlist:true,preRegistration:false};
let config={items:[{id:'offline',name:'Offline Small Batch',enabled:true}],forms:{admission:{enabled:true}},launches:[campaign,{...campaign,id:'qa-other',title:'Scholarship test',priority:1,sourceType:'standalone',sourceId:'',registration:'none'}]};
let stats={seatCountVerified:true,batchStats:[{id:'qa-batch',name:'QA Rankers',class:'10',capacity:8,filled:3,timing:'Evening'}]};
const enc=v=>Array.isArray(v)?{arrayValue:{values:v.map(enc)}}:v&&typeof v==='object'?{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,enc(x)]))}}:typeof v==='boolean'?{booleanValue:v}:typeof v==='number'?{integerValue:String(v)}:{stringValue:String(v)};
const fixture=()=>'<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/css/public-launches.css">'+html.slice(html.indexOf('<div id="mp-launch-bar"'),html.indexOf('<section class="hero conversion-hero'))+html.match(/<section id="mp-launch-featured"[\s\S]*?<\/section>/)[0]+html.match(/<dialog id="mp-launch-dialog"[\s\S]*?<\/dialog>/)[0]+'<script type="module">import {mountPublicLaunches} from "/js/public-launches.mjs";import {settings} from "/js/website.mjs";window.controller=mountPublicLaunches();controller.update(settings('+JSON.stringify(config)+'));controller.setBatchStats('+JSON.stringify(stats)+');controller.setSignedIn(false);</script>';
const editorFixture=()=>'<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/css/manager.css"><link rel="stylesheet" href="/css/launch-studio.css"><div id="studio"></div><script type="module">import {mountLaunchEditor} from "/js/admin/launch-editor.mjs";const data='+JSON.stringify(config)+';const editor=mountLaunchEditor(document.getElementById("studio"),{getDraft:()=>data,changed:()=>{},loadSources:async()=>({batches:'+JSON.stringify(stats.batchStats)+',stats:'+JSON.stringify(stats.batchStats)+',known:true,stamp:"QA"})});editor.draw();editor.refresh();</script>';
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost'),p=url.pathname;
 if(p==='/__qa-home'||p==='/__qa-editor'){res.setHeader('Content-Type','text/html');return res.end(p==='/__qa-home'?fixture():editorFixture());}
 const file=path.join(root,p);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end();}
 res.setHeader('Content-Type',p.endsWith('.mjs')?'text/javascript':p.endsWith('.css')?'text/css':p.endsWith('.html')?'text/html':'application/octet-stream');res.end(fs.readFileSync(file));
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:360,height:740}}),page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',async route=>{
  const u=route.request().url();
  if(u.startsWith(base))return route.continue();
  if(u.includes('firestore.googleapis.com/v1/projects/'))return route.fulfill({contentType:'application/json',body:JSON.stringify({fields:enc(u.endsWith('stats/public')?stats:config).mapValue.fields}),headers:{'access-control-allow-origin':'*'}});
  if(u.includes('firebase-app.js'))return route.fulfill({contentType:'text/javascript',body:'export const initializeApp=()=>({});',headers:{'access-control-allow-origin':'*'}});
  if(u.includes('firebase-firestore.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`export const getFirestore=()=>({}),doc=(db,...p)=>p.join('/'),collection=doc,serverTimestamp=()=>0;export const getDocFromServer=async p=>({exists:()=>true,data:()=>p==='stats/public'?${JSON.stringify(stats)}:${JSON.stringify(config)},metadata:{fromCache:false,hasPendingWrites:false}});export const onSnapshot=()=>()=>{};export const addDoc=async(p,data)=>{window.__qaWrite={p,data};return {id:'qa-test-record'};};`});
  if(u.includes('email.min.js'))return route.fulfill({contentType:'text/javascript',body:'window.emailjs={init(){},send(){return Promise.resolve()}};'});
  return route.abort();
 });
 try{
  for(const width of [320,390,768,1440]){
   await page.setViewportSize({width,height:width<400?680:900});
   await page.goto(base+'/__qa-home');await page.evaluate(()=>sessionStorage.clear());await page.reload();
   await page.locator('#mp-launch-dialog[open]').waitFor();
   assert.equal(await page.locator('#mp-launch-slide .mp-launch-status').textContent(),'Registration open');
   assert.match(await page.locator('#mp-launch-slide .mp-launch-seat').textContent(),/5 of 8/);
   const close=page.locator('#mp-launch-close');await page.locator('#mp-launch-dialog').evaluate(el=>el.scrollTop=el.scrollHeight);
   const rect=await close.boundingBox();assert.ok(rect.y>=0&&rect.y+rect.height<=page.viewportSize().height);
   await page.locator('#mp-launch-next').click();assert.match(await page.locator('#mp-launch-slide h2').textContent(),/Scholarship/);
   await close.click();await page.locator('#mp-launch-notice-toggle').click();await page.locator('#mp-launch-notices').waitFor();await page.getByRole('button',{name:'Close',exact:true}).click();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await page.evaluate(()=>controller.setBatchStats({seatCountVerified:true,batchStats:[{id:'qa-batch',capacity:8,filled:8}]}));
   assert.match(await page.locator('#mp-launch-grid .mp-launch-primary').first().textContent(),/Join waiting list/);
   await page.evaluate(()=>controller.setSignedIn(true));assert.equal(await page.locator('#mp-launch-featured').isVisible(),false);
   console.log('Homepage promotion surfaces OK:',width);
  }
  await page.setViewportSize({width:360,height:740});
  await page.goto(base+'/launch.html?id=qa-launch&via=popup');
  await page.getByRole('heading',{name:campaign.title}).waitFor();await page.getByText('5 of 8 seats available').waitFor();
  const href=await page.locator('.mp-launch-primary').getAttribute('href');assert.match(href,/batch=qa-batch&launch=qa-launch&via=popup/);
  await page.locator('.mp-launch-primary').click();await page.locator('#batch-registration').waitFor();
  await page.locator('[name=studentName]').fill('Synthetic QA Student');await page.locator('[name=contact]').fill('9000000000');
  await page.locator('[value=Mathematics]').check();await page.locator('[value=Physics]').check();
  await page.locator('#batch-registration button[type=submit]').click();await page.getByText(/Registration received. Reference/).waitFor();
  const write=await page.evaluate(()=>window.__qaWrite);
  assert.equal(write.p,'admissions');assert.equal(write.data.subject,'Mathematics, Physics');assert.match(write.data.academicContext,/Launch ID: qa-launch \| Launch channel: popup/);
  console.log('Detail → actual admission page → mocked Firestore write OK');
  stats.batchStats[0].filled=8;
  await page.goto(base+'/admission.html?batch=qa-batch&launch=qa-launch&via=card');await page.getByRole('button',{name:'Join waiting list'}).waitFor();
  await page.locator('[name=studentName]').fill('Synthetic QA Student');await page.locator('[name=contact]').fill('9000000000');await page.locator('[value=Mathematics]').check();
  await page.getByRole('button',{name:'Join waiting list'}).click();await page.getByText(/Waiting list request received/).waitFor();
  assert.equal(await page.evaluate(()=>window.__qaWrite.data.source),'Batch Waiting List');
  console.log('Full batch waiting-list path OK');
  await page.goto(base+'/__qa-editor');await page.getByText('Publication checks').waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  console.log('Mobile Launch Studio preview and checks OK');
  assert.deepEqual(errors,[]);
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
