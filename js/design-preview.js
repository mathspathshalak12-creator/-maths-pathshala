/* Phase 1: opt-in presentation only. No Firebase, auth, forms or application handlers. */
(function(){
  'use strict';
  const script=document.currentScript;
  const surface=script?.dataset.surface||'website';
  const address=new URL(window.location.href);
  if(surface!=='studio'&&address.searchParams.get('design')!=='3')return;
  const root=document.documentElement;
  const theme=address.searchParams.get('theme')==='dark'?'dark':'light';
  root.dataset.mpDesign='3';
  root.dataset.mpSurface=surface;
  root.dataset.mpTheme=theme;
  const assets=new URL('../',script.src);
  if(!document.querySelector('link[data-mp-design-css]')){
    const css=document.createElement('link');
    css.rel='stylesheet';css.href=new URL('css/design-v3.css?v=1',assets).href;
    css.dataset.mpDesignCss='true';document.head.append(css);
  }
  function setTheme(next){
    root.dataset.mpTheme=next==='dark'?'dark':'light';
    const url=new URL(window.location.href);
    url.searchParams.set('theme',root.dataset.mpTheme);
    try{window.history.replaceState(window.history.state,'',url.href);}catch{}
    document.querySelectorAll('[data-mp-theme-choice]').forEach(button=>{
      button.setAttribute('aria-pressed',String(button.dataset.mpThemeChoice===root.dataset.mpTheme));
    });
    document.querySelectorAll('a[data-mp-preview-link]').forEach(link=>{
      const destination=new URL(link.href,document.baseURI);
      destination.searchParams.set('theme',root.dataset.mpTheme);link.href=destination.href;
    });
  }
  function initialize(){
    if(surface!=='studio'){
      const toolbar=document.createElement('div');toolbar.className='mp-v3-preview-toolbar';toolbar.setAttribute('role','region');toolbar.setAttribute('aria-label','Design preview controls');
      const label=document.createElement('span');label.className='mp-v3-preview-label';label.textContent='Design preview · 3.0';toolbar.append(label);
      const controls=document.createElement('div');controls.className='mp-v3-preview-controls';
      for(const [key,text] of [['light','Light'],['dark','Dark']]){
        const button=document.createElement('button');button.type='button';button.dataset.mpThemeChoice=key;button.textContent=text;controls.append(button);
      }
      const gallery=document.createElement('a');gallery.href=new URL('design-preview.html',assets).href;gallery.dataset.mpPreviewLink='true';gallery.textContent='Preview gallery';
      const exit=document.createElement('a'),original=new URL(window.location.href);
      original.searchParams.delete('design');original.searchParams.delete('theme');exit.href=original.href;exit.textContent='Exit preview';
      controls.append(gallery,exit);toolbar.append(controls);document.body.prepend(toolbar);
    }
    document.querySelectorAll('[data-mp-theme-choice]').forEach(button=>button.addEventListener('click',()=>setTheme(button.dataset.mpThemeChoice)));
    const tabs=[...document.querySelectorAll('[data-mp-sample]')];
    function select(tab,focus=false){
      tabs.forEach(button=>{
        const current=button===tab;button.setAttribute('aria-selected',String(current));button.tabIndex=current?0:-1;
        const panel=document.getElementById(button.getAttribute('aria-controls'));if(panel)panel.hidden=!current;
      });
      if(focus)tab.focus();
    }
    if(tabs.length){
      for(const tab of tabs){
        tab.addEventListener('click',()=>select(tab));
        tab.addEventListener('keydown',event=>{
          const i=tabs.indexOf(tab),next=event.key==='ArrowRight'?(i+1)%tabs.length:event.key==='ArrowLeft'?(i+tabs.length-1)%tabs.length:event.key==='Home'?0:event.key==='End'?tabs.length-1:-1;
          if(next>=0){event.preventDefault();select(tabs[next],true);}
        });
      }
      select(tabs[0]);
    }
    setTheme(theme);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initialize,{once:true});else initialize();
})();
