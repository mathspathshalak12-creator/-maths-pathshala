// Small schema-driven public forms, backed by the existing admissions collection.
// No arbitrary HTML, scripts, file uploads, passwords or payment fields.
export const MAX_CUSTOM_FORMS=8, MAX_CUSTOM_FIELDS=5;
export const customFormId=id=>/^custom-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(id||''));
const questionId=id=>/^q-[0-9a-f-]{36}$/.test(String(id||''));
const text=(v,max)=>typeof v==='string'&&v.length<=max;
const schedule=v=>!v||(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'+05:30')));
export const choiceOptions=value=>String(value||'').split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
export function validateCustomForms(items){
  if(!Array.isArray(items)||items.length>MAX_CUSTOM_FORMS)throw Error('Use at most '+MAX_CUSTOM_FORMS+' custom forms.');
  const ids=new Set(),titles=new Set();
  for(const form of items){
    if(!form||!customFormId(form.id)||ids.has(form.id))throw Error('A form has an invalid or duplicate ID.');
    ids.add(form.id);
    if(!text(form.title,90)||!form.title.trim()||titles.has(form.title.trim().toLowerCase()))throw Error('Each custom form needs a unique title (90 characters maximum).');
    titles.add(form.title.trim().toLowerCase());
    if(!text(form.description||'',600)||!text(form.closed||'',180)||!text(form.buttonLabel||'',50)||!schedule(form.start)||!schedule(form.end)||(form.start&&form.end&&form.start>=form.end))throw Error('Check the title, description, button label and opening/closing times for '+form.title+'.');
    if(typeof form.enabled!=='boolean'||typeof form.homepage!=='boolean')throw Error('Choose form visibility and status.');
    if(!Array.isArray(form.fields)||form.fields.length>MAX_CUSTOM_FIELDS)throw Error('Use at most '+MAX_CUSTOM_FIELDS+' additional questions per form.');
    const seen=new Set(),labels=new Set();
    for(const field of form.fields){
      if(!field||!questionId(field.id)||seen.has(field.id)||!text(field.label,60)||!field.label.trim()||labels.has(field.label.trim().toLowerCase())||!['text','textarea','choice'].includes(field.type)||typeof field.required!=='boolean')throw Error('Check unique question names, type and required setting for '+form.title+'.');
      seen.add(field.id);labels.add(field.label.trim().toLowerCase());
      if(field.type==='choice'){
        const choices=choiceOptions(field.options);
        if(choices.length<2||choices.length>6||choices.some(v=>v.length>60)||new Set(choices).size!==choices.length)throw Error('Choice questions need 2–6 distinct options, one per line.');
      }
    }
  }
  return true;
}
// Discard invalid records on the public side rather than opening a malformed form.
export function readCustomForms(items){
  if(!Array.isArray(items))return [];
  const good=[];
  for(const item of items.slice(0,MAX_CUSTOM_FORMS)){
    try{validateCustomForms([...good,item]);good.push(item);}catch{}
  }
  return good;
}
export function customFormSignature(form){
  return JSON.stringify(form.fields.map(f=>[f.id,f.label,f.type,f.required,f.type==='choice'?choiceOptions(f.options):[]]));
}
export function collectCustomAnswers(form,read){
  const values=[];
  for(const f of form.fields){
    const value=String(read(f.id)||'').trim();
    if(f.required&&!value)throw Error('Please answer: '+f.label);
    if(f.type==='choice'&&value&&!choiceOptions(f.options).includes(value))throw Error('Select a valid option for '+f.label+'.');
    if(value.length>120)throw Error('Keep each answer within 120 characters.');
    if(value)values.push(f.label+': '+value);
  }
  const summary=values.join('\n');
  if(summary.length>900)throw Error('Please shorten your answers.');
  return summary;
}
export function renderCustomFields(root,form,{preview=false}={}){
  const doc=root.ownerDocument;
  root.replaceChildren();
  for(const f of form.fields){
    const label=doc.createElement('label');label.className='field';
    label.textContent=f.label+(f.required?' *':'');
    const input=doc.createElement(f.type==='choice'?'select':f.type==='textarea'?'textarea':'input');
    if(f.type==='choice'){
      const placeholder=doc.createElement('option');placeholder.value='';placeholder.textContent='Choose an option';input.append(placeholder);
      for(const value of choiceOptions(f.options)){const option=doc.createElement('option');option.value=value;option.textContent=value;input.append(option);}
    }else{input.maxLength=120;if(f.type==='textarea')input.rows=3;else input.type='text';}
    input.name=f.id;input.required=f.required;input.disabled=preview;
    label.append(input);root.append(label);
  }
}
