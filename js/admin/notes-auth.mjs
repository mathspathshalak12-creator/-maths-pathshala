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


const auth = getAuth(initializeApp(firebaseConfig, "MathsPathshalaAdmin"));
onAuthStateChanged(auth, async user => {
  const allowed = user?.email?.toLowerCase() === "mathspathshala.k12@gmail.com";
  document.querySelector('#access').hidden = allowed;
  document.querySelector('main').hidden = !allowed;
  document.querySelector('#key').value = '';
  if (allowed) await import('./publish-notes.mjs?v=3');
  else document.getElementById('session').textContent = 'Sign in as admin, then open Chapter Notes from the menu.';
});
