const $ = id => document.getElementById(id);
const form = document.querySelector('form');
const submit = $('publish');
const chapters = [];
let catalog = [];

const pending = [];
const MB = 1048576;
const total = files => files.reduce((sum,item) => sum+item.file.size,0);
const sizeText = bytes => bytes < MB ? Math.ceil(bytes/1024)+' KB' : (bytes/MB).toFixed(1)+' MB';

function clearStatus() {
  if (submit.disabled) return;
  $('status').className = '';
  $('status').textContent = '';
}
form.addEventListener('input', clearStatus);

function updateSummary() {
  const n = pending.length;
  const count = n+' file'+(n===1?'':'s');
  $('summary').textContent = n ? count+' · '+sizeText(total(pending))+(n===1?' · '+pending[0].title:'') : 'No files selected';
  submit.textContent = n ? 'Publish '+count+' →' : 'Publish notes →';
}
function refreshQueue() {
  $('queue').replaceChildren(...pending.map(item => item.card));
  updateSummary();
}
function removeItem(item) {
  URL.revokeObjectURL(item.url);
  pending.splice(pending.indexOf(item),1);
  $('feedback').textContent = '';
  clearStatus();
  refreshQueue();
}
function addItem(file,ext) {
  const title = file.name.replace(/\.(pdf|jpe?g)$/i,'').replace(/_/g,' ').trim().slice(0,80);
  const card = document.createElement('article');
  const url = URL.createObjectURL(file.slice(0,file.size,ext==='pdf'?'application/pdf':'image/jpeg'));
  const item = {file,ext,title,url,card,kind:'Notes'};
  card.innerHTML = '<div class="file-meta"><strong></strong><span></span><a target="_blank" rel="noopener">Preview ↗</a><button type="button">Remove</button></div>'+
    '<div class="file-fields"><label>Notes title<input required maxlength="80"></label><label>Type<select><option>Notes</option><option>Worksheet</option><option>Formula sheet</option><option>Practice paper</option><option>Solutions</option></select></label></div>';
  const badge = card.querySelector('strong');
  badge.textContent = ext.toUpperCase();
  badge.className = ext;
  card.querySelector('span').textContent = file.name+' · '+sizeText(file.size);
  card.querySelector('a').href = url;
  card.querySelector('button').onclick = () => removeItem(item);
  const input = card.querySelector('input');
  input.value = title;
  input.oninput = () => { item.title = input.value.trim(); updateSummary(); };
  card.querySelector('select').onchange = event => { item.kind = event.target.value; };
  pending.push(item);
}
async function addFiles(list) {
  if (submit.disabled || !list.length) return;
  const files = Array.from(list);
  clearStatus();
  $('feedback').textContent = '';
  submit.disabled = $('file').disabled = true;
  try {
    if (pending.length+files.length>10 || total(pending)+files.reduce((s,f)=>s+f.size,0)>50*MB)
      throw Error('Select up to 10 files totalling 50 MB per batch.');
    const accepted = [];
    for (const file of files) {
      try {
        const ext = await checkType(file);
        if ([...pending,...accepted].some(x => x.file.name===file.name && x.file.size===file.size && x.file.lastModified===file.lastModified))
          throw Error('Already selected.');
        accepted.push({file,ext});
      } catch (err) {
        throw Error(file.name+' — '+err.message);
      }
    }
    for (const {file,ext} of accepted) addItem(file,ext);
    refreshQueue();
  } catch (err) {
    $('feedback').textContent = 'No new files added. '+err.message;
  } finally {
    $('file').value = '';
    submit.disabled = $('file').disabled = false;
  }
}
$('file').onchange = () => addFiles($('file').files);
const drop = $('drop');
drop.ondragover = event => { event.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = event => {
  event.preventDefault();
  drop.classList.remove('over');
  addFiles(event.dataTransfer.files);
};
$('copy').onclick = async () => {
  const link = $('student').href;
  try {
    await navigator.clipboard.writeText(link);
    $('copy-result').textContent = 'Chapter link copied. Paste it into WhatsApp or a message.';
  } catch {
    $('copy-result').textContent = link;
  }
};
const results = $('matches');
function closeSearch() {
  results.hidden = true;
  results.replaceChildren();
  $('search').value = '';
}
$('search').oninput = () => {
  const terms = $('search').value.trim().toLowerCase().split(/\s+/);
  if (!terms[0]) return closeSearch();
  results.hidden = false;
  results.replaceChildren();
  for (const c of chapters) {
    const text = ('class '+c.grade+' '+c.subject+' '+c.name).toLowerCase();
    if (!terms.every(term => text.includes(term))) continue;
    const choice = document.createElement('button');
    choice.type = 'button';
    const subtitle = document.createElement('span');
    subtitle.textContent = 'Class '+c.grade+' · '+c.subject;
    choice.append(subtitle,c.name);
    choice.onclick = () => {
      $('grade').value = c.grade;
      chooseGrade();
      $('subject').value = c.subject;
      chooseSubject();
      $('chapter').value = c.id;
      showFiles();
      closeSearch();
      $('chapter').focus();
    };
    results.append(choice);
  }
  if (!results.childElementCount) results.textContent = 'No matches. Try a shorter chapter name.';
};
$('search').onkeydown = event => {
  if (event.key === 'Escape') closeSearch();
  if (event.key === 'Enter' || event.key === 'ArrowDown') {
    event.preventDefault();
    const first = results.querySelector('button');
    if (event.key === 'Enter') first?.click();
    else first?.focus();
  }
};
document.addEventListener('click', event => {
  if (!event.target.closest('.picker')) closeSearch();
});

function options(id, rows) {
  $(id).replaceChildren(...rows.map(([value,text]) => new Option(text,value)));
}
function showFiles() {
  const files = catalog.filter(f => f.chapter === $('chapter').value);
  $('copy-result').textContent = '';
  $('count').textContent = files.length;
  $('course').textContent = 'Class '+$('grade').value+' · '+$('subject').value;
  $('destination').textContent = $('chapter').selectedOptions[0]?.textContent || '';
  $('student').href = './?chapter='+encodeURIComponent($('chapter').value)+'#notes';
  $('current').replaceChildren(...files.map(file => {
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.textContent = file.title+' ↗';
    if (/^notes\/uploads\/[a-f0-9-]+\.(pdf|jpg)$/.test(file.path)) link.href = file.path;
    link.target = '_blank';
    link.rel = 'noopener';
    const meta = document.createElement('span');
    meta.textContent = [file.kind || 'Notes',file.path.split('.').pop().toUpperCase(),file.bytes && sizeText(file.bytes)].filter(Boolean).join(' · ');
    li.append(link,meta);
    return li;
  }));
}
function chooseSubject() {
  options('chapter',chapters.filter(c => c.grade === $('grade').value && c.subject === $('subject').value)
    .map(c => [c.id,c.name]));
  showFiles();
}
function chooseGrade() {
  const subjects = chapters.filter(c => c.grade === $('grade').value).map(c => c.subject);
  options('subject',[...new Set(subjects)].map(s => [s,s]));
  chooseSubject();
}
$('grade').onchange = chooseGrade;
$('subject').onchange = chooseSubject;
$('chapter').onchange = showFiles;
window.addEventListener('pagehide', () => { $('key').value = ''; });

async function load() {
  const [page,list] = await Promise.all(['index.html','notes/catalog.json'].map(path => fetch(path,{cache:'no-cache'})));
  if (!page.ok || !list.ok) throw Error();
  const dom = new DOMParser().parseFromString(await page.text(),'text/html');
  for (const slot of dom.querySelectorAll('#notes [data-chapter]')) {
    const row = slot.closest('.chapter-row');
    chapters.push({
      grade:row.closest('.chapter-panel').id.slice(6),
      subject:row.closest('.chapter-list').previousElementSibling.textContent,
      id:slot.dataset.chapter,
      name:row.querySelector('.chapter-num').textContent+' · '+row.querySelector('.chapter-name').textContent
    });
  }
  if (!chapters.length) throw Error();
  catalog = await list.json();
  options('grade',[...new Set(chapters.map(c => c.grade))].map(g => [g,g]));
  chooseGrade();
  $('status').textContent = '';
  $('copy').disabled = $('search').disabled = $('file').disabled = false;
  submit.disabled = false;
}
load().catch(() => { $('status').textContent = 'Cannot load the chapter list. Refresh to retry.'; });

async function github(path, method='GET', body) {
  const response = await fetch('https://api.github.com/repos/mathspathshalak12-creator/-maths-pathshala/'+path,{
    method,cache:'no-store',redirect:'error',headers:{
      Authorization:'Bearer '+$('key').value.trim(),
      Accept:'application/vnd.github+json','Content-Type':'application/json'
    },body:body && JSON.stringify(body)
  });
  if (!response.ok) {
    if ([401,403,404].includes(response.status)) throw Error('Check token expiry, repository selection and Contents write access. GitHub '+response.status);
    throw Error('Publish failed. Check for recent changes and refresh before retrying. GitHub '+response.status);
  }
  return response.json();
}

async function checkType(file) {
  if (!file.size || file.size > 20*1024*1024) throw Error('Choose a non-empty file up to 20 MB.');
  const head = new Uint8Array(await file.slice(0,5).arrayBuffer());
  const pdf = /\.pdf$/i.test(file.name) && String.fromCharCode(...head) === '%PDF-';
  const jpg = /\.jpe?g$/i.test(file.name) && head[0]===255 && head[1]===216 && head[2]===255;
  if (!pdf && !jpg) throw Error('Choose a valid PDF or JPEG file.');
  return pdf?'pdf':'jpg';
}
async function encode(file) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(Error('Could not read this file.'));
    reader.readAsDataURL(file);
  });

}

form.onsubmit = async event => {
  event.preventDefault();
  if (submit.disabled) return;
  closeSearch();
  clearStatus();
  const progress = $('progress');
  const chapter = $('chapter').value;

  const status = $('status');
  const controls = [...form.elements];
  controls.forEach(el => el.disabled=true);
  try {
    if (!pending.length) { $('file').focus(); throw Error('Choose at least one file.'); }
    if (!chapter || pending.some(item=>!item.title)) throw Error('Choose a chapter and enter a title.');
    if (!$('key').value.trim().startsWith('github_pat_')) throw Error('Use a fine-grained GitHub token.');
    status.textContent = 'Checking file and current notes…';

    const head = await github('commits/main');
    const previous = await github('contents/notes/catalog.json?ref='+head.sha);
    const bytes = Uint8Array.from(atob(previous.content),c => c.charCodeAt(0));
    const entries = JSON.parse(new TextDecoder().decode(bytes));
    const titles = new Set(entries.filter(f=>f.chapter===chapter).map(f=>f.title.toLowerCase()));
    for (const item of pending) {
      const name = item.title.toLowerCase();
      if (titles.has(name)) throw Error('“'+item.title+'” already exists in this chapter or selection. Change the title.');
      titles.add(name);
    }
    const changes = [];
    progress.hidden = false;
    progress.max = pending.length+1;
    progress.value = 0;
    for (const {file,title,kind,ext} of pending) {
      status.textContent = 'Uploading '+(changes.length+1)+' of '+pending.length+' · '+file.name;
      const path = 'notes/uploads/'+crypto.randomUUID()+'.'+ext;
      const blob = await github('git/blobs','POST',{encoding:'base64',content:await encode(file)});
      changes.push({path,mode:'100644',type:'blob',sha:blob.sha});
      entries.push({chapter,title,path,kind,bytes:file.size});
      progress.value = changes.length;
    }
    status.textContent = 'Publishing the chapter…';
    // One commit exposes all files together, even if a prior upload failed.
    const tree = await github('git/trees','POST',{base_tree:head.commit.tree.sha,tree:[
      ...changes,
      {path:'notes/catalog.json',mode:'100644',type:'blob',content:JSON.stringify(entries,null,2)+'\n'}
    ]});
    const commit = await github('git/commits','POST',{message:'Add chapter material for '+chapter,tree:tree.sha,parents:[head.sha]});
    await github('git/refs/heads/main','PATCH',{sha:commit.sha,force:false});
    catalog = entries;
    showFiles();
    for (const item of pending.splice(0)) URL.revokeObjectURL(item.url);
    refreshQueue();
    status.textContent = 'Saved '+changes.length+' file(s). Check Student view after the site updates in a few minutes.';
  } catch (error) {
    status.className = 'error';
    status.textContent = error instanceof TypeError ? 'Connection interrupted. Check the student view before retrying.' : error.message;
  } finally {
    progress.hidden = true;
    controls.forEach(el => el.disabled=false);
  }
};
