const slots = [...document.querySelectorAll('#notes [data-chapter]')];
const status = document.querySelector('#chapter-status');
const savedOnly = document.querySelector('#saved-only');
const saved = new Set();
try {
  const stored = JSON.parse(localStorage.getItem('mp-saved-notes') || '[]');
  if (Array.isArray(stored)) stored.forEach(path=>saved.add(path));
} catch { /* Bookmarks can still be used in this tab. */ }
let temporary = false;
function bookmark(file) {
  const button = document.createElement('button');
  button.className = 'bookmark';
  button.type = 'button';
  function paint() {
    const active = saved.has(file.path);
    button.textContent = active ? '★ Saved' : '☆ Save';
    button.setAttribute('aria-pressed',String(active));
    button.setAttribute('aria-label',(active?'Unsave ':'Save ')+file.title);
  }
  paint();
  button.onclick = () => {
    if (saved.has(file.path)) saved.delete(file.path);
    else saved.add(file.path);
    try { localStorage.setItem('mp-saved-notes',JSON.stringify([...saved])); }
    catch { temporary = true; }
    paint();
    filterNotes();
  };
  return button;
}
for (const slot of slots) slot.textContent = 'Loading…';
try {
  const response = await fetch('notes/catalog.json', {cache:'no-cache'});
  if (!response.ok) throw Error();
  const entries = await response.json();
  for (const slot of slots) {
    const files = entries.filter(f => f.chapter === slot.dataset.chapter &&
      /^notes\/uploads\/[a-f0-9-]+\.(pdf|jpg)$/.test(f.path));
    slot.textContent = files.length ? '' : 'Coming soon';
    for (const file of files) {
      const row = document.createElement('div');
      row.className = 'file-line';
      const label = document.createElement('span');
      const ext = file.path.split('.').pop();
      label.className = 'file-info';
      label.textContent = file.title;
      const meta = document.createElement('small');
      const size = file.bytes && (file.bytes < 1048576 ? Math.ceil(file.bytes/1024)+' KB' : (file.bytes/1048576).toFixed(1)+' MB');
      meta.textContent = [file.kind||'Notes',ext.toUpperCase(),size].filter(Boolean).join(' · ');
      label.append(meta);
      row.dataset.path = file.path;
      const view = document.createElement('a');
      view.href = file.path;
      view.className = 'note-dl';
      view.textContent = 'View';
      const save = view.cloneNode();
      save.textContent = 'Download';
      save.download = file.title + '.' + ext;
      view.target = '_blank';
      view.rel = 'noopener';
      for (const action of [view,save]) action.setAttribute('aria-label', action.textContent+' '+file.title);
      row.append(label,view,save,bookmark(file));
      slot.append(row);
    }
  }
} catch {
  status.textContent = 'Notes could not load. Refresh this page to retry.';
  for (const slot of slots) slot.textContent = 'Unavailable';
}

const query = document.querySelector('#find-note');
const available = document.querySelector('#available-only');
const failed = status.textContent;
function filterNotes() {
  const term = query.value.trim().toLowerCase();
  const active = document.querySelector('#notes .chapter-panel.active');
  let count = 0;
  for (const list of active.querySelectorAll('.chapter-list')) {
    let visible = 0;
    for (const row of list.querySelectorAll('.chapter-row')) {
      const chapterMatch = row.querySelector('.chapter-name').textContent.toLowerCase().includes(term);
      const files = [...row.querySelectorAll('.file-line')];
      for (const line of files) {
        const matches = chapterMatch || line.querySelector('.file-info').textContent.toLowerCase().includes(term);
        line.hidden = !matches || (savedOnly.checked && !saved.has(line.dataset.path));
      }
      row.hidden = files.length ? files.every(line=>line.hidden) : (!chapterMatch || available.checked || savedOnly.checked);
      if (!row.hidden) visible++;
    }
    list.hidden = list.previousElementSibling.hidden = !visible;
    count += visible;
  }
  status.textContent = failed || (count ? (temporary?'Saved for this tab only. Browser storage is unavailable.':'') : term ? 'No matches in this class. Try a different name.' : savedOnly.checked ? 'No saved files for this class. Use ☆ Save beside a file to bookmark it.' : 'No files published for this class yet.');
}
query.oninput = filterNotes;
available.onchange = savedOnly.onchange = filterNotes;
for (const tab of document.querySelectorAll('#notes .notes-tab')) {
  tab.addEventListener('click', () => {
    query.value = '';
    queueMicrotask(filterNotes);
  });
}
const requested = new URLSearchParams(location.search).get('chapter');
const selected = slots.find(slot => slot.dataset.chapter === requested);
if (selected) {
  const grade = selected.closest('.chapter-panel').id.slice(6);
  document.querySelector('.notes-tab[data-class="'+grade+'"]').click();
  selected.closest('.chapter-row').classList.add('selected-note');
  query.value = selected.closest('.chapter-row').querySelector('.chapter-name').textContent;
}
filterNotes();
