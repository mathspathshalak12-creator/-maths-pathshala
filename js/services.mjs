export const defaultServices = [
  { id:'offline', name:'Offline Small Batch', description:'Kalyanpur, Kanpur · Classes 9–10 PCM · Classes 11–12 Maths' },
  { id:'online', name:'Online Live Maths', description:'Classes 9–12 · Available across India' },
  { id:'home', name:'Home Tuition', description:'Classes 1–8 all subjects · Classes 9–10 Maths, Physics and Chemistry' },
];

export async function readServices(db, { doc, getDoc }) {
  try {
    const snapshot = await getDoc(doc(db, 'siteSettings', 'services'));
    return snapshot.exists() && Array.isArray(snapshot.data().items)
      ? snapshot.data().items
      : defaultServices;
  } catch (error) {
    console.warn('Using the default programmes.', error);
    return defaultServices;
  }
}

export function setupProgrammeLinks(container, services) {
  container.replaceChildren(...services.map(service => {
    const link = document.createElement('a');
    link.className = 'mp-programme-link';
    link.href = 'admission.html?service=' + encodeURIComponent(service.id);
    const title = document.createElement('strong');
    title.textContent = service.name;
    const summary = document.createElement('span');
    summary.textContent = service.description;
    link.append(title, summary);
    return link;
  }));
}

export function setupProgrammeOptions(container, services, selected, onChange) {
  container.replaceChildren(...services.map(service => {
    const choice = document.createElement('div');
    choice.className = 'choice';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'serviceMode';
    radio.id = 'service-' + service.id;
    radio.value = service.name;
    radio.checked = service.id === selected;
    radio.addEventListener('change', onChange);
    const label = document.createElement('label');
    label.htmlFor = radio.id;
    const title = document.createElement('strong');
    title.textContent = service.name;
    const summary = document.createElement('small');
    summary.textContent = service.description;
    label.append(title, summary);
    choice.append(radio, label);
    return choice;
  }));
}
