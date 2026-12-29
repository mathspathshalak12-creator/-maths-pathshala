const $ = id => document.getElementById(id);
const form = document.querySelector('form');
const submit = $('publish');
const chapters = [];
let catalog = [];

let autoTitle = '';
function fileInfo() {
  const file = $('file').files[0];
  $('filename').textContent = file?.name || 'Choose a file or drop it here';
  $('size').textContent = file ? (file.size/1048576).toFixed(2)+' MB · Tap to change' : 'PDF or JPG · Up to 20 MB';
  if (!$('title').value || $('title').value === autoTitle) {
    autoTitle = file ? file.name.replace(/\.(pdf|jpe?g)$/i,'').replace(/_/g,' ').trim().slice(0,80) : '';
    $('title').value = autoTitle;
  }
  updateSummary();
}
function updateSummary() {
  $('summary').textContent = $('file').files.length ? $('title').value.trim() || 'Enter a notes title' : 'No file selected';
}
function clearStatus() {
  if (submit.disabled) return;
  $('status').className = '';
  $('status').textContent = '';
}
form.addEventListener('input', clearStatus);
$('title').oninput = updateSummary;
$('file').onchange = fileInfo;
const drop = $('drop');
drop.ondragover = event => { event.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = event => {
  event.preventDefault();
  drop.classList.remove('over');
  if (submit.disabled) return;
  if (event.dataTransfer.files.length !== 1) {
    $('status').className = 'error';
    $('status').textContent = 'Drop one file at a time.';
    drop.querySelector('span').textContent = 'Drop one file at a time.';
    return;
  }
  clearStatus();
  $('file').files = event.dataTransfer.files;
  fileInfo();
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
  $('count').textContent = files.length;
  $('course').textContent = 'Class '+$('grade').value+' · '+$('subject').value;
  $('destination').textContent = $('chapter').selectedOptions[0]?.textContent || '';
  $('student').href = './?chapter='+encodeURIComponent($('chapter').value)+'#notes';
  $('current').replaceChildren(...files.map(file => {
    const li = document.createElement('li');
    li.textContent = file.title + ' · ' + file.path.split('.').pop().toUpperCase();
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
  $('search').disabled = false;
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

async function encode(file) {
  if (!file.size || file.size > 20*1024*1024) throw Error('Choose a non-empty file up to 20 MB.');
  const head = new Uint8Array(await file.slice(0,5).arrayBuffer());
  const pdf = /\.pdf$/i.test(file.name) && String.fromCharCode(...head) === '%PDF-';
  const jpg = /\.jpe?g$/i.test(file.name) && head[0]===255 && head[1]===216 && head[2]===255;
  if (!pdf && !jpg) throw Error('Choose a valid PDF or JPEG file.');
  const content = await new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(Error('Could not read this file.'));
    reader.readAsDataURL(file);
  });
  return {content,ext:pdf?'pdf':'jpg'};
}

form.onsubmit = async event => {
  event.preventDefault();
  if (submit.disabled) return;
  closeSearch();
  clearStatus();
  const title = $('title').value.trim();
  const chapter = $('chapter').value;
  const file = $('file').files[0];
  const status = $('status');
  const controls = [...form.elements];
  controls.forEach(el => el.disabled=true);
  try {
    if (!title || !chapter) throw Error('Choose a chapter and enter a title.');
    if (!$('key').value.trim().startsWith('github_pat_')) throw Error('Use a fine-grained GitHub token.');
    status.textContent = 'Checking file and current notes…';
    const {content,ext} = await encode(file);
    const head = await github('commits/main');
    const previous = await github('contents/notes/catalog.json?ref='+head.sha);
    const bytes = Uint8Array.from(atob(previous.content),c => c.charCodeAt(0));
    const entries = JSON.parse(new TextDecoder().decode(bytes));
    if (entries.some(f => f.chapter===chapter && f.title.toLowerCase()===title.toLowerCase()))
      throw Error('This title already exists in this chapter. Use a different title.');
    const path = 'notes/uploads/'+crypto.randomUUID()+'.'+ext;
    status.textContent = 'Uploading '+file.name+'…';
    const blob = await github('git/blobs','POST',{encoding:'base64',content});
    entries.push({chapter,title,path});
    // One commit makes the file and catalog visible together. Never force a stale ref.
    const tree = await github('git/trees','POST',{base_tree:head.commit.tree.sha,tree:[
      {path,mode:'100644',type:'blob',sha:blob.sha},
      {path:'notes/catalog.json',mode:'100644',type:'blob',content:JSON.stringify(entries,null,2)+'\n'}
    ]});
    const commit = await github('git/commits','POST',{message:'Add chapter material for '+chapter,tree:tree.sha,parents:[head.sha]});
    await github('git/refs/heads/main','PATCH',{sha:commit.sha,force:false});
    catalog = entries;
    showFiles();
    $('title').value = $('file').value = '';
    fileInfo();
    status.textContent = 'Saved “'+title+'”. GitHub Pages is updating. Check the student view in a few minutes.';
  } catch (error) {
    status.className = 'error';
    status.textContent = error instanceof TypeError ? 'Connection interrupted. Check the student view before retrying.' : error.message;
  } finally {
    controls.forEach(el => el.disabled=false);
  }
};
