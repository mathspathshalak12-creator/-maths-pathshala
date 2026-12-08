import { readServices } from '../services.mjs';

export function mountServicesEditor(db, api) {
  const form = document.getElementById('services-editor');
  const status = document.getElementById('services-message');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      const name = form.elements.serviceName.value.trim();
      const description = form.elements.serviceDescription.value.trim();
      if (!name || !description) throw new Error('Enter the name and description.');
      const ref = api.doc(db, 'siteSettings', 'services');
      const defaults = await readServices(db, api);
      await api.runTransaction(db, async transaction => {
        const current = await transaction.get(ref);
        const items = current.exists() ? current.data().items : defaults;
        if (items.some(item => item.name.toLowerCase() === name.toLowerCase())) {
          throw new Error('A service with this name already exists.');
        }
        transaction.set(ref, { items:[...items, { id:crypto.randomUUID(), name, description }] });
      });
      form.reset();
      status.textContent = 'Published on the homepage and admission form.';
    } catch (error) {
      status.textContent = error.message || 'Could not publish the service.';
    } finally {
      button.disabled = false;
    }
  });
}
