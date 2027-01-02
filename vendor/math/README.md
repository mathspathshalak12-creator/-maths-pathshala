MathLive 0.105.3 (MIT) is loaded only when opening visual input.
KaTeX 0.16.22 (MIT) supplies CSS, WOFF2 and the renderer. The renderer includes the KaTeX mhchem adaptation. See notices here.
To reproduce render.mjs with esbuild 0.25.0, bundle the following module with --bundle --minify --format=esm --legal-comments=inline

    import katex from 'katex';
    import 'katex/contrib/mhchem';
    export default katex;
