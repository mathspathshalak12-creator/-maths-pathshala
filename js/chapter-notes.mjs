const slots = [...document.querySelectorAll('#notes [data-chapter]')];
const status = document.querySelector('#chapter-status');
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
      label.textContent = file.title + ' · ' + ext.toUpperCase();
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
      row.append(label,view,save);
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
      const names = [...row.querySelectorAll('.chapter-name,.file-line span')].map(el => el.textContent).join(' ');
      row.hidden = !names.toLowerCase().includes(term) || (available.checked && !row.querySelector('.file-line'));
      if (!row.hidden) visible++;
    }
    list.hidden = list.previousElementSibling.hidden = !visible;
    count += visible;
  }
  status.textContent = failed || (count ? '' : term ? 'No matches in this class. Try a different name.' : 'No files published for this class yet.');
}
query.oninput = filterNotes;
available.onchange = filterNotes;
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
