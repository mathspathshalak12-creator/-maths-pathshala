import { defaultServices } from '../services.mjs';

export function mountServicesEditor(db, api) {
  const form = document.getElementById('services-editor');
  const status = document.getElementById('services-message');
  const button = form.querySelector('button');
  const {existing,serviceName,serviceDescription} = form.elements;
  const ref = api.doc(db,'siteSettings','services');
  let services = [];
  function display(items) {
    services = items;
    existing.replaceChildren(new Option('Add a new service',''),...items.map(s => new Option(s.name,s.id)));
    existing.onchange();
  }
  existing.onchange = () => {
    const item = services.find(s => s.id === existing.value);
    serviceName.value = item?.name || '';
    serviceDescription.value = item?.description || '';
    button.textContent = item ? 'Save changes' : 'Publish Service';
    status.textContent = '';
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const original = services.find(s => s.id === existing.value);
    const name = serviceName.value.trim(), description = serviceDescription.value.trim();
    const id = original?.id || crypto.randomUUID();
    const fields = [...form.elements];
    fields.forEach(el => el.disabled = true);
    try {
      if (!name || !description) throw Error('Enter the name and description.');
      const updated = await api.runTransaction(db, async transaction => {
        const current = await transaction.get(ref);
        const items = current.exists() ? current.data().items : defaultServices;
        if (original && !items.some(s => s.id===id && s.name===original.name && s.description===original.description))
          throw Error('Service has changed. Reload before editing.');
        if (items.some(s => s.id!==id && s.name.toLowerCase()===name.toLowerCase()))
          throw Error('A service with this name already exists.');
        const next = original ? items.map(s => s.id===id ? {...s,name,description} : s) : [...items,{id,name,description}];
        transaction.set(ref,{items:next});
        return next;
      });
      display(updated);
      status.textContent = 'Published on the homepage and admission form.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      fields.forEach(el => el.disabled = false);
    }
  };
  return async () => {
    try {
      const snap = await api.getDoc(ref);
      display(snap.exists() ? snap.data().items : defaultServices);
    } catch {
      status.textContent = 'Could not load services. Refresh to retry.';
    }
  };
}
