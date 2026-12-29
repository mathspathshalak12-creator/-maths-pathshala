import {initializeApp} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {getAuth, onAuthStateChanged} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
  const firebaseConfig = {
    apiKey: "AIzaSyB3fzWzwiTxHJi1M3OQI3hgZJpi6lq-eww",
    authDomain: "maths-pathshala.firebaseapp.com",
    projectId: "maths-pathshala",
    storageBucket: "maths-pathshala.firebasestorage.app",
    messagingSenderId: "848136078985",
    appId: "1:848136078985:web:385a3d6602550de113e858",
    measurementId: "G-T8T96LLPQZ"
  };


import {getFirestore,doc,getDocFromServer,runTransaction} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
const app=initializeApp(firebaseConfig,'MathsPathshalaAdmin');
const db=getFirestore(app);
const ref=doc(db,'siteSettings','services');
let active=false;
onAuthStateChanged(getAuth(app),async user=>{
  if(user?.email?.toLowerCase()!=='mathspathshala.k12@gmail.com'){
    if(active) location.reload();
    document.querySelector('#session').textContent='Sign in as the website admin first.';
    return;
  }
  active=true;
  try {
    const [{mount},snapshot,response]=await Promise.all([import('./manager.mjs?v=3'),getDocFromServer(ref),fetch('index.html',{cache:'no-store'})]);
    if(!response.ok) throw Error('Homepage could not load.');
    const read=s=>s.exists()?s.data():{};
    await mount(await response.text(),read(snapshot), (version,draft,previous)=>
      runTransaction(db,async tx=>{
        const current=read(await tx.get(ref));
        if((current.version||0)!==version) throw Error('Another tab published changes. Reload before editing.');
        tx.set(ref,{...current,...draft,previous,version:version+1,updatedAt:Date.now()});
      }));
    document.querySelector('#access').hidden=true;
    document.querySelector('main').hidden=false;
  } catch(error){
    document.querySelector('#session').textContent='Unable to open settings. '+error.message+' Refresh to retry.';
  }
});
