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
