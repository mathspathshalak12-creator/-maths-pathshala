// Admin shell: department routing only. Existing feature elements stay mounted
// so their handlers, form drafts and Firebase lifecycle remain unchanged.
export const DEPARTMENTS = Object.freeze({
  overview:{title:'Command Centre',sections:['command-centre'],description:'Daily overview and work queues'},
  website:{title:'Website Management',sections:['website-controls','youtube-section'],description:'Homepage, forms, services and videos'},
  admissions:{title:'Admission Management',sections:['admissions-section'],description:'Enquiries and admission records'},
  students:{title:'Student Management',sections:['student-directory','student-profile-editor','batches-section','attendance-calendar-section','batch-insights-card'],description:'Profiles, batches and attendance'},
  academics:{title:'Academic Management',sections:['academic-resources','academic-syllabus-admin','homework-section','notes-management-section','smart-doubts-admin','students-section','communication-section'],description:'Syllabus, resources and communication'},
  exams:{title:'Examination Management',sections:['exam-centre'],description:'Open the existing Test Studio and results tools'},
  accounts:{title:'Accounts Management',sections:['collections-section'],description:'Monthly fee records and status'},
  system:{title:'System Management',sections:['system-management','branding-section'],description:'Report settings and system status'}
});
const aliases={'overview':'command-centre','monthly-att-report':'attendance-calendar-section','teacher-note-form':'students-section','notice-section':'students-section','form-heading':'student-profile-editor','fees-section':'collections-section','attendance-section':'exam-centre','notes-admin':'academic-resources'};
export function resolveAdminRoute(hash='') {
  let key;
  try{key=decodeURIComponent(String(hash).replace(/^#/,''));}catch{key='';}
  if(Object.hasOwn(DEPARTMENTS,key))return {department:key,target:DEPARTMENTS[key].sections[0]};
  const target=Object.hasOwn(aliases,key)?aliases[key]:key;
  for(const [department,entry] of Object.entries(DEPARTMENTS)){
    if(entry.sections.includes(target))return {department,target};
  }
  return {department:'overview',target:'command-centre'};
}
export function mountAdminWorkspace({root,onDepartment=()=>{},onRefresh=async()=>{}}) {
  const byId=id=>root.querySelector('#'+id);
  const nav=byId('mp-admin-nav'), toggle=byId('mp-nav-toggle'), title=byId('mp-department-title'), subtitle=byId('mp-department-description'), tabs=byId('mp-department-tabs');
  const main=root.querySelector('.admin-main');
  const sectionNodes=new Map();
  for(const [department,entry] of Object.entries(DEPARTMENTS)){
    for(const id of entry.sections){
      const node=byId(id);
      if(!node)throw Error('Missing admin department section: '+id);
      node.dataset.mpSection=department;sectionNodes.set(id,node);
    }
  }
  // Reorder existing nodes without recreating them; DOM IDs and listeners survive.
  for(const node of sectionNodes.values()) main.append(node);
  let current='',active=false;
  function collapse(){nav.dataset.expanded='false';toggle.setAttribute('aria-expanded','false');}
  function show(hash,{scroll=false}={}){
    const {department,target}=resolveAdminRoute(hash),entry=DEPARTMENTS[department];
    const changed=current!==department;
    current=department;
    for(const [id,node] of sectionNodes){node.hidden=!entry.sections.includes(id);}
    root.dataset.department=department;
    title.textContent=entry.title;subtitle.textContent=entry.description;
    for(const a of nav.querySelectorAll('[data-admin-route]')){
      if(resolveAdminRoute(a.getAttribute('href')).department===department)a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    }
    tabs.replaceChildren();
    for(const id of entry.sections){
      if(entry.sections.length===1)break;
      const node=sectionNodes.get(id);
      const a=document.createElement('a');a.href='#'+id;a.dataset.adminRoute='';
      a.textContent=node.dataset.mpLabel||node.querySelector('h2,h3')?.textContent||id;
      if(target===id)a.setAttribute('aria-current','location');
      tabs.append(a);
    }
    tabs.hidden=!tabs.childElementCount;
    if(scroll){
      const requested=String(hash).replace(/^#/,'');
      const destination=Object.hasOwn(aliases,requested)&&byId(requested)?.closest('[data-mp-section]')===sectionNodes.get(target)?byId(requested):sectionNodes.get(target);
      if(requested==='monthly-att-report'&&destination)destination.open=true;
      if(changed&&target===entry.sections[0]&&requested===target) main.scrollIntoView({block:'start',behavior:'auto'});
      else destination?.scrollIntoView({block:'start',behavior:'auto'});
    }
    if(changed&&active)onDepartment(department);
    collapse();
  }
  function navigate(hash){
    if(!active)return;
    if(location.hash!==hash) history.pushState(null,'',hash);
    show(hash,{scroll:true});
  }
  toggle.addEventListener('click',()=>{const expanded=nav.dataset.expanded!=='true';nav.dataset.expanded=String(expanded);toggle.setAttribute('aria-expanded',String(expanded));});
  root.addEventListener('click',event=>{
    const a=event.target.closest('a[data-admin-route]');
    if(!active||!a||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return;
    event.preventDefault();navigate(a.getAttribute('href'));
  });
  window.addEventListener('popstate',()=>{if(active)show(location.hash,{scroll:true});});
  window.addEventListener('hashchange',()=>{if(active)show(location.hash,{scroll:true});});
  byId('mp-command-refresh').addEventListener('click',async()=>{
    const button=byId('mp-command-refresh');button.disabled=true;
    try{await onRefresh();}finally{button.disabled=false;}
  });
  function metric(id,value){
    const node=byId(id);if(node)node.textContent=value===null||value===undefined?'—':String(value);
  }
  function setStatus(value){byId('mp-command-status').textContent=value;}
  function resetMetrics(){
    for(const id of ['stat-total','stat-due','stat-present-today','stat-absent-today','stat-low-attendance','mp-stat-batches','mp-stat-enquiries','mp-stat-doubts','mp-stat-homework'])metric(id,null);
  }
  return {
    activate(){if(active)return;active=true;current='';root.classList.add('mp-admin-v2');resetMetrics();show(location.hash,{scroll:Boolean(location.hash)});},
    deactivate(){active=false;current='';resetMetrics();setStatus('Sign in to load records.');collapse();},
    navigate,metric,setStatus,resetMetrics
  };
}
