/* Public website release only. Admin/student previews remain separately opt-in. */
(() => {
  'use strict';
  const mode = new URL(location.href).searchParams.get('design');
  if (mode === '3' || mode === 'legacy') return;
  const root = document.documentElement;
  const body = document.body;
  if (!body) return;
  function applyPublicAppearance() {
    if (body.classList.contains('student-logged-in')) {
      // Do not apply the new appearance to the authenticated student workspace.
      delete root.dataset.mpDesign;
      delete root.dataset.mpSurface;
      delete root.dataset.mpTheme;
    } else {
      root.dataset.mpDesign = '3';
      root.dataset.mpSurface = 'website';
      root.dataset.mpTheme = 'light';
    }
  }
  applyPublicAppearance();
  new MutationObserver(applyPublicAppearance).observe(body,{attributes:true,attributeFilter:['class']});
})();
