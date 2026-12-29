import {homeworkMark,homeworkState} from '../academic-management.mjs?v=1';
export const ROUTES=Object.freeze({home:'Dashboard',exams:'Test Centre',homework:'Homework',resources:'Study Material & Syllabus',progress:'Test Performance',attendance:'Attendance',notices:'Notices & Updates',fees:'Fee Status',doubts:'Ask Doubt'});
const targets={'dash-found-content':'home','mp-test-centre':'exams','panel-upcoming-tests':'exams','student-homework':'homework','panel-homework':'homework','panel-study-material':'resources','panel-performance':'progress','panel-daily':'attendance','panel-notices':'notices','panel-fees':'fees','smart-doubts-student':'doubts'};
export function routeForTarget(id,insideExam=false){return insideExam?'exams':Object.hasOwn(targets,id)?targets[id]:null;}
export function homeworkView(items,student,today,filter='open'){
 const rows=(Array.isArray(items)?items:[]).map(h=>({...h,mark:homeworkMark(student,h.id),label:homeworkState(h,student,today)}));
 const open=rows.filter(h=>h.mark!=='done'),overdue=open.filter(h=>/^\d{4}-\d{2}-\d{2}$/.test(h.dueDate||'')&&h.dueDate<today),done=rows.filter(h=>h.mark==='done');
 return {open:open.length,overdue:overdue.length,done:done.length,rows:filter==='all'?rows:filter==='done'?done:filter==='overdue'?overdue:open};
}
export function searchResources(items,query=''){
 const term=String(query).trim().toLowerCase();
 return (Array.isArray(items)?items:[]).filter(n=>n&&[n.title,n.subject,n.topic].some(v=>String(v||'').toLowerCase().includes(term)));
}
export function singleFlight(){
 let key,pending;
 return {run(next,work){if(pending&&key===next)return pending;key=next;const job=Promise.resolve().then(work);pending=job;job.finally(()=>{if(pending===job)pending=null;}).catch(()=>{});return job;},reset(){key=undefined;pending=null;}};
}
export function mountStudentPortal(root){
 const byId=id=>root.querySelector('#'+id);
 const more=byId('portal-more'),menu=byId('portal-more-menu'),title=byId('portal-route-title'),routeBar=byId('portal-route-bar');
 let route='home',ready=false;
 const primary=['home','exams','homework','progress'];
 const gridRoutes=['exams','homework','resources','progress','attendance','notices','fees'];
 function resizeChart(){if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>window.scoreChartInstance?.resize?.());}
 function toggleMore(show){menu.hidden=!show;more.setAttribute('aria-expanded',String(show));}
 function sync(){
   root.dataset.portalRoute=route;root.dataset.portalReady=String(ready);
   root.querySelectorAll('[data-portal-home]').forEach(el=>el.classList.toggle('mp-portal-inactive',!ready||route!=='home'));
   // Home is a complete dashboard, not an empty route. Dedicated tabs remain focused views.
   const overview=route==='home';
   root.querySelectorAll('[data-portal-section]').forEach(el=>el.classList.toggle('mp-portal-inactive',!ready||(!overview&&el.dataset.portalSection!==route)));
   const test=byId('mp-test-centre');if(test)test.classList.toggle('mp-portal-inactive',!ready||(!overview&&route!=='exams'));
   const grid=root.querySelector('.student-main-grid');if(grid)grid.classList.toggle('mp-portal-inactive',!ready||(!overview&&!gridRoutes.includes(route)));
   routeBar.hidden=!ready||route==='home';title.textContent=ROUTES[route];
   for(const btn of root.querySelectorAll('.mp-dash-side-links [data-dash-target],.mp-dash-mobile-nav [data-dash-target],#portal-more-menu [data-dash-target]')){
     const current=routeForTarget(btn.dataset.dashTarget)===route;
     btn.classList.toggle('is-active',current);if(current)btn.setAttribute('aria-current','page');else btn.removeAttribute('aria-current');
     btn.disabled=!ready;
   }
   more.disabled=!ready;more.classList.toggle('is-active',!primary.includes(route));
   if(!ready)toggleMore(false);
 }
 function go(next,{scroll=true,target=null}={}){
   if(!ready||!Object.hasOwn(ROUTES,next))return false;
   route=next;toggleMore(false);sync();
   if(scroll){
    const aim=target|| (next==='home'?byId('dash-found-content'):routeBar);
    aim?.scrollIntoView({block:'start',behavior:'auto'});
   }
   if(next==='progress'||next==='home')resizeChart();
   return true;
 }
 root.addEventListener('click',event=>{
   const el=event.target.closest('[data-dash-target],[data-scroll-target]');
   if(!el||!root.contains(el))return;
   const id=el.dataset.dashTarget||el.dataset.scrollTarget,target=document.getElementById(id);
   if(!target||!root.contains(target))return;
   const next=routeForTarget(id,!!target.closest('#mp-test-centre'));
   if(!next||!go(next,{scroll:false}))return;
   if(target.matches('.spark-review-card')){
     target.closest('.spark-tests')?.dispatchEvent(new Event('mp-show-results'));
     const filter=target.querySelector('.mistakes-filter');if(filter){filter.checked=el.id==='result-mistakes';filter.dispatchEvent(new Event('change'));}
     const details=target.querySelector('details');if(details){details.open=true;details.querySelector('summary')?.focus({preventScroll:true});}
     target.scrollIntoView({block:'start',behavior:'auto'});
   }else (next==='home'?byId('dash-found-content'):routeBar).scrollIntoView({block:'start',behavior:'auto'});
 });
 more.onclick=()=>toggleMore(menu.hidden);
 menu.addEventListener('keydown',ev=>{if(ev.key==='Escape'){toggleMore(false);more.focus();}});
 document.addEventListener('click',ev=>{if(!menu.hidden&&!menu.contains(ev.target)&&!more.contains(ev.target))toggleMore(false);});
 function setReady(value){const wasReady=ready;ready=!!value;sync();if(ready&&!wasReady&&(route==='home'||route==='progress'))resizeChart();}
 function reset(){ready=false;route='home';toggleMore(false);sync();const h=byId('portal-homework-filter'),q=byId('portal-resource-search');if(h)h.value='open';if(q)q.value='';}
 sync();
 return {setReady,reset,sync,go};
}
