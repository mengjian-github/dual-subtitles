// The site's own visual recipe. PageRenderer links it in every page's <head>.
// The page's geometry is the platform's layout kit (app/frame.css); the site's
// look is this recipe and the styles its engineer writes here.
export const recipeStyles: string = `
:root{--background:#6B1226;--surface:#17100F;--surface-2:#241A19;--surface-3:#4A0C1A;--text:#FFF4EA;--text-dim:#F0BFC6;--accent:#FFC53D;--accent-press:#E9AE20;--on-accent:#17100F;--line:#8E3143;--line-soft:#5C1B2B;--radius:14px;--radius-sm:10px;--radius-ctl:8px;--font-heading:'Sora',system-ui,sans-serif;--font-body:'Albert Sans',system-ui,sans-serif;--font-mono:'JetBrains Mono',ui-monospace,monospace}
html,body{background:var(--background);color:var(--text)}
body{font-family:var(--font-body);font-size:17px;line-height:1.62;-webkit-font-smoothing:antialiased;margin:0}
h1,h2,h3,h4{font-family:var(--font-heading);font-weight:600;letter-spacing:-0.01em;text-wrap:balance;color:var(--text)}
p{text-wrap:pretty}
a{color:var(--text)}
.ss-skip{position:absolute;left:8px;top:-60px;z-index:60;background:var(--accent);color:var(--on-accent);padding:10px 16px;border-radius:var(--radius-ctl);font-weight:700;text-decoration:none;transition:top .15s}
.ss-skip:focus{top:8px}
.ss-tool{background:var(--surface);border:2px solid var(--line);border-radius:var(--radius);color:var(--text)}
.ss-tool-part+.ss-tool-part{border-top:0}
.ss-drop,.ss-dropzone{background:var(--surface-2);border:2px dashed var(--line);border-radius:var(--radius-sm)}
.ss-drop:hover,.ss-dropzone:hover,.ss-drop.is-dragover{background:#33201F;border-color:var(--accent)}
.ss-field-control input,.ss-field-control select,.ss-field-control textarea{background:var(--surface-2);border:2px solid #7E4250;border-radius:var(--radius-ctl);color:var(--text);min-height:46px;font:inherit;padding:10px 12px}
.ss-field-control input:hover,.ss-field-control select:hover{border-color:var(--accent)}
.ss-field-control input:focus-visible,.ss-field-control select:focus-visible,.ss-field-control textarea:focus-visible,button:focus-visible,summary:focus-visible,a:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.ss-primary{min-height:52px;background:var(--accent);color:var(--on-accent);border:2px solid var(--accent);border-radius:var(--radius-ctl);font-weight:700;font-family:var(--font-heading);cursor:pointer;padding:0 20px;font-size:17px}
.ss-primary:hover{background:var(--accent-press);border-color:var(--accent-press)}
.ss-primary:active{transform:scale(0.98);background:#D89F12}
.ss-primary[aria-disabled='true']{background:#7A5A16;border-color:#7A5A16;color:#E8DCC0;cursor:not-allowed}
.ss-secondary{min-height:46px;background:var(--surface-2);border:2px solid var(--line);border-radius:var(--radius-ctl);color:var(--text);font-weight:600;cursor:pointer;padding:0 18px;font-size:16px}
.ss-secondary:hover{background:#33201F;border-color:var(--accent)}
.ss-secondary:active{background:#3d2624}
.mono{font-family:var(--font-mono);font-variant-numeric:tabular-nums}
.ow-band{background:var(--surface-3);border-radius:var(--radius);padding:24px}

/* Nested page blocks align to their parent's edge (no 20px inset) */
.ds-compare .ds-section,.ds-compare .ds-pricing-head{width:auto;max-width:none;margin-left:0;margin-right:0;padding-left:0;padding-right:0}

/* Site chrome (SiteChrome.tsx) */
.site-header{background:var(--surface);color:var(--text);position:relative;z-index:20}
.site-header-inner{width:min(var(--ss-feature,1200px),calc(100% - 2 * var(--ss-gutter,20px)));margin:0 auto;min-height:66px;display:flex;align-items:center;gap:28px;padding:8px 0;box-sizing:border-box}
.site-brand{display:inline-flex;align-items:center;gap:10px;min-height:44px;text-decoration:none;color:var(--text);font-family:var(--font-heading);font-weight:600;font-size:19px;line-height:1.2;flex:0 1 auto;min-width:0}
.site-brand:hover{color:var(--accent)}
.brand-logo{width:32px;height:32px;display:block;border-radius:8px;flex:none}
.site-brand-name{overflow-wrap:anywhere}
.site-nav{display:flex;align-items:center;gap:28px;flex-wrap:nowrap}
.site-nav-link{display:inline-flex;align-items:center;min-height:44px;text-decoration:none;font-weight:500;color:var(--text);opacity:.9;white-space:nowrap}
.site-nav-link:hover{opacity:1;text-decoration:underline;text-underline-offset:4px}
.site-nav-link[aria-current="page"]{color:var(--accent);opacity:1}
.site-header-end{margin-left:auto;display:flex;align-items:center;gap:12px;flex:none}
.site-account{display:flex;align-items:center}
.site-menu-toggle{display:none;align-items:center;justify-content:center;min-height:44px;min-width:44px;padding:0 14px;border-radius:var(--radius-ctl);background:var(--surface-2);border:2px solid var(--line);color:var(--text);font-family:var(--font-heading);font-weight:600;font-size:15px;cursor:pointer}
.site-menu-toggle:hover{border-color:var(--accent);background:#33201F}
.site-drawer{background:var(--surface-2);padding:8px 20px 18px}
.site-drawer[hidden]{display:none}
.site-drawer-nav{display:grid}
.site-drawer-nav a{display:flex;align-items:center;min-height:48px;padding:0 4px;text-decoration:none;color:var(--text);font-family:var(--font-heading);font-weight:600;font-size:16px}
.site-drawer-nav a[aria-current="page"]{color:var(--accent)}
.site-drawer-account{display:flex;margin-top:10px;padding-top:10px}
.site-footer{width:min(var(--ss-feature,1200px),calc(100% - 2 * var(--ss-gutter,20px)));margin:56px auto 0;padding:28px 0 44px;color:var(--text-dim)}
.site-footer-inner{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:28px}
.site-footer-brand{display:grid;gap:10px;align-content:start}
.site-footer-note{font-size:14px;line-height:1.6;margin:0;max-width:60ch;color:var(--text-dim)}
.site-footer-built{margin:0;font-size:13px}
.site-footer-built a{color:var(--text-dim);text-decoration:underline;text-underline-offset:3px}
.site-footer-groups{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}
.site-footer-heading{font-size:15px;font-family:var(--font-heading);font-weight:600;margin:0 0 8px;color:var(--text)}
.site-footer-group ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.site-footer-group a{display:inline-flex;min-height:40px;align-items:center;color:var(--text);text-decoration:none}
.site-footer-group a:hover{text-decoration:underline;text-underline-offset:3px}
@media (max-width:860px){
  .site-nav{display:none}
  .site-account{display:none}
  .site-menu-toggle{display:inline-flex}
  .site-header-inner{gap:12px}
  .site-footer-inner{grid-template-columns:1fr}
}
@media (max-width:640px){
  .site-brand{font-size:17px;gap:8px}
  .brand-logo{width:28px;height:28px}
  .site-brand-name{max-width:min(50vw,190px)}
  .site-drawer{padding:8px 14px 18px}
  .site-footer{padding:24px 0 36px;margin-top:40px}
  .site-footer-groups{grid-template-columns:1fr 1fr}
}
@media (max-width:380px){
  .site-footer-groups{grid-template-columns:1fr}
}

/* Chrome */
.ds-header{width:min(1200px,calc(100% - 2 * var(--ss-gutter)));margin:0 auto;padding:16px 0 8px;display:flex;align-items:center;gap:28px;flex-wrap:wrap}
.ds-brand{display:inline-flex;align-items:center;gap:10px;text-decoration:none;font-family:var(--font-heading);font-weight:600;font-size:19px;line-height:1.2;max-width:min(260px,60vw)}
.ds-brand img{width:34px;height:34px;display:block;border-radius:8px;flex:none}
.ds-brand span{overflow-wrap:anywhere}
.ds-nav{display:flex;align-items:center;gap:28px;flex-wrap:wrap}
.ds-nav a{display:inline-flex;align-items:center;min-height:44px;text-decoration:none;font-weight:500;color:var(--text);opacity:.88}
.ds-nav a:hover{opacity:1;text-decoration:underline;text-underline-offset:4px}
.ds-nav a[aria-current="page"]{color:var(--accent);opacity:1}
.ds-header-right{margin-left:auto;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.ds-footer{width:min(1200px,calc(100% - 2 * var(--ss-gutter)));margin:56px auto 0;padding:32px 0 40px;color:var(--text-dim)}
.ds-footer-cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px}
.ds-footer h2{font-size:15px;margin:0 0 10px;color:var(--text)}
.ds-footer ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.ds-footer a{display:inline-flex;min-height:40px;align-items:center;color:var(--text);text-decoration:none}
.ds-footer a:hover{text-decoration:underline;text-underline-offset:3px}
.ds-footer-note{font-size:14px;line-height:1.6;margin:24px 0 0;max-width:78ch}
.ds-footer-note a{min-height:0;text-decoration:underline}

/* Home layout */
.ds-wrap{width:100%;max-width:none;margin:0}
.ds-tool-hero{padding:20px 0 0}
.ds-tool-title{font-size:clamp(26px,3vw,36px);line-height:1.15;margin:0 0 16px}
.ds-tool-lede{font-size:17px;color:var(--text-dim);max-width:68ch;margin:16px 0 0}
.ds-cta-row{display:flex;gap:12px;flex-wrap:wrap;margin:14px 0 0}
.ds-btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 20px;border-radius:var(--radius-ctl);font-family:var(--font-heading);font-weight:600;font-size:16px;text-decoration:none;cursor:pointer}
.ds-btn-primary{background:var(--accent);color:var(--on-accent);border:2px solid var(--accent)}
.ds-btn-primary:hover{background:var(--accent-press);border-color:var(--accent-press)}
.ds-btn-primary:active{background:#D89F12}
.ds-btn-quiet{background:var(--surface-2);color:var(--text);border:2px solid var(--line)}
.ds-btn-quiet:hover{border-color:var(--accent);background:#33201F}
.ds-home-body{padding-top:8px}
.ds-back-row{padding:8px 0 0}
.ds-back{display:inline-flex;align-items:center;min-height:44px;color:var(--accent);text-decoration:underline;text-underline-offset:3px;font-family:var(--font-heading);font-weight:600}
.ds-back:hover{color:var(--text)}
main p a,main li a,main dd a,main td a{text-decoration:underline;text-underline-offset:3px}
.ds-prose a,.ds-legal a,.ds-section p a,.ds-card p a,.ds-section li a{color:var(--accent);text-decoration:underline;text-underline-offset:3px}
.ds-prose a:hover,.ds-legal a:hover,.ds-section p a:hover{color:var(--text)}

/* Hero + bench */
.ss-hero{width:min(var(--ss-feature,1200px),calc(100% - 2 * var(--ss-gutter,20px)));margin:0 auto;padding:8px 0 0}
.ss-hero-head h1{font-size:clamp(26px,3.2vw,36px);line-height:1.2;margin:0}
.ss-hero-tool{margin-top:16px}
.ss-hero-intro{margin-top:18px;max-width:72ch}
.ss-hero-intro p{margin:0 0 10px}
.ds-bench{background:var(--surface);border:2px solid var(--line);border-radius:var(--radius);padding:20px;display:grid;gap:14px}
.ds-inputs{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.ds-sample-row{display:flex;justify-content:flex-end;margin:0}
.ds-drop{position:relative;display:flex;flex-direction:column;gap:8px;padding:14px;border-radius:var(--radius-sm);background:var(--surface-2);border:2px dashed var(--line);min-height:112px;transition:border-color .15s,background .15s}
.ds-drop.is-dragover{border-color:var(--accent);background:#33201F}
.ds-drop label,.ds-drop .ds-drop-label{font-family:var(--font-heading);font-weight:600;font-size:15px;color:var(--text)}
.ds-drop input[type=file]{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.ds-drop-hint{font-size:14px;color:var(--text-dim);line-height:1.45}
.ds-choose{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 16px;border-radius:var(--radius-ctl);background:var(--surface);color:var(--text);font-weight:700;font-family:var(--font-heading);cursor:pointer;align-self:flex-start;border:2px solid var(--text)}
.ds-choose:hover{background:var(--text);color:var(--on-accent);border-color:var(--text)}
.ds-drop.has-file{border-style:solid;border-color:var(--line)}
.ds-file{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:15px}
.ds-file-name{font-weight:600;overflow-wrap:anywhere;max-width:100%;color:var(--text)}
.ds-file-meta{color:var(--text-dim);font-size:14px}
.ds-actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.ds-run{flex:1 1 100%;min-height:54px;font-size:18px}
.ds-link{border:0;background:none;color:var(--text);text-decoration:underline;text-underline-offset:3px;cursor:pointer;font:inherit;min-height:44px;padding:0 4px}
.ds-link:hover{color:var(--accent)}
.ds-status{font-size:15px;color:var(--text-dim);min-height:22px;line-height:1.45;margin:0}
.ds-status[data-tone="error"]{color:#FFD7A8}
.ds-status[data-tone="ok"]{color:var(--text)}
.ds-progress{height:8px;border-radius:999px;background:var(--surface-2);overflow:hidden}
.ds-progress span{display:block;height:100%;width:40%;background:var(--accent);border-radius:999px;animation:ds-slide 1.1s ease-in-out infinite}
@keyframes ds-slide{0%{transform:translateX(-100%)}100%{transform:translateX(260%)}}
.ds-options{border:0;border-top:1px solid var(--line-soft);padding-top:10px}
.ds-options>summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font-weight:600;font-family:var(--font-heading);color:var(--text)}
.ds-options-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 16px;padding-top:8px}
.ds-field{display:grid;gap:4px}
.ds-field label{font-size:14px;font-weight:600;color:var(--text)}
.ds-field input,.ds-field select{min-height:46px;background:var(--surface-2);border:2px solid #7E4250;border-radius:var(--radius-ctl);color:var(--text);font:inherit;padding:8px 10px;width:100%;box-sizing:border-box;appearance:none;-webkit-appearance:none}
.ds-field select{background-image:linear-gradient(45deg,transparent 50%,var(--text) 50%),linear-gradient(135deg,var(--text) 50%,transparent 50%);background-position:calc(100% - 18px) 20px,calc(100% - 12px) 20px;background-size:6px 6px;background-repeat:no-repeat;padding-right:34px}
.ds-field input:hover,.ds-field select:hover{border-color:var(--accent)}
.ds-field small{font-size:13px;color:var(--text-dim);line-height:1.4}
.ds-result{display:grid;gap:12px;border-top:1px solid var(--line-soft);padding-top:14px;animation:ds-in .22s ease-out both}
@keyframes ds-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.ds-result-head{display:flex;justify-content:space-between;gap:12px;align-items:baseline;flex-wrap:wrap}
.ds-result-head h2{font-size:19px;margin:0}
.ds-counts{font-size:14px;color:var(--text-dim)}
.ds-counts strong{color:var(--text);font-variant-numeric:tabular-nums}
.ds-downloads{display:flex;gap:10px;flex-wrap:wrap}
.ds-downloads .ss-primary{flex:1 1 160px;min-height:48px;font-size:16px}
.ds-downloads .ss-secondary{flex:1 1 140px;min-height:48px}
.ds-player{border-radius:var(--radius-sm);background:#0E0908;overflow:hidden;border:1px solid var(--line-soft)}
.ds-player video{display:block;width:100%;max-height:320px;background:#0E0908}
.ds-caption{min-height:64px;padding:10px 12px;display:grid;gap:2px;align-content:center}
.ds-caption .l1{color:var(--text);font-size:16px;line-height:1.35}
.ds-caption .l2{color:var(--accent);font-size:16px;line-height:1.35}
.ds-caption .tc{font-family:var(--font-mono);font-size:12px;color:var(--text-dim);font-variant-numeric:tabular-nums}
.ds-caption-empty{color:var(--text-dim);font-size:14px;padding:14px 12px;margin:0}
.ds-playbar{display:flex;align-items:center;gap:12px;padding:10px 12px;border-top:1px solid var(--line-soft);flex-wrap:wrap}
.ds-playbar button{min-height:44px;min-width:96px}
.ds-scrub{flex:1 1 160px;accent-color:var(--accent);min-width:120px;height:32px}
.ds-cues{list-style:none;margin:0;padding:0;display:grid;gap:8px;max-height:340px;overflow:auto;padding-right:4px}
.cue{background:var(--surface-2);border-radius:var(--radius-sm);padding:12px 14px;display:grid;gap:4px;grid-template-columns:auto 1fr;align-items:start}
.cue .tc{font-family:var(--font-mono);font-size:13px;color:var(--text-dim);font-variant-numeric:tabular-nums}
.cue .l1{color:var(--text)}
.cue .l2{color:var(--accent)}
.cue.is-current{background:var(--accent);color:var(--on-accent)}
.cue.is-current .tc{color:#4A3208}
.cue.is-current .l2{color:var(--on-accent)}
.cue.is-unpaired{border:2px dashed #7E4250}
.cue .flag{font-family:var(--font-heading);font-size:13px;font-weight:600;color:var(--text-dim)}
.ds-merged-lines{grid-column:1/-1;display:grid;gap:2px}

/* Sections below the tool */
.ds-main{display:block}
.ds-section{width:100%;max-width:none;margin:0;padding:36px 0 0}
.ds-wrap > .ds-section,.ds-home-body .ds-section,.ds-compare > .ds-section,.ds-compare .ds-pricing-head{width:auto;max-width:none;margin-left:0;margin-right:0;padding-left:0;padding-right:0}
.ds-section h2{font-size:clamp(22px,2.4vw,28px);line-height:1.25;margin:0 0 14px}
.ds-section h3{font-size:18px;margin:0 0 6px}
.ds-prose{max-width:70ch}
.ds-prose p{margin:0 0 14px}
.ds-band{background:var(--surface-3);border-radius:var(--radius);padding:26px}
.ds-band-inner{width:min(var(--ss-feature,1200px),calc(100% - 2 * var(--ss-gutter,20px)));margin:0 auto}
.ds-steps{list-style:none;counter-reset:ds-step;margin:0;padding:0;display:grid;gap:18px}
.ds-steps li{counter-increment:ds-step;display:grid;grid-template-columns:36px 1fr;gap:10px;align-items:start}
.ds-steps li::before{content:counter(ds-step);font-family:var(--font-heading);font-weight:600;color:var(--accent);font-size:19px;line-height:1.4;font-variant-numeric:tabular-nums}
.ds-steps p{margin:0;color:var(--text-dim);max-width:64ch}
.ds-cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 32px}
.ds-card{display:grid;gap:6px}
.ds-card h3{font-size:18px;margin:0}
.ds-card p{margin:0;color:var(--text-dim);max-width:56ch}
.ds-cols{display:grid;grid-template-columns:1fr 1fr;gap:32px}
.ds-media{margin:0}
.ds-media img{display:block;width:100%;height:auto;border-radius:10px;aspect-ratio:4/5;object-fit:cover}
.ds-media figcaption{font-size:14px;color:var(--text-dim);margin-top:10px;line-height:1.5}
.ds-faq{display:grid;gap:0}
.ds-faq details{border:0;border-bottom:1px solid var(--line-soft)}
.ds-faq summary{min-height:48px;font-family:var(--font-heading);font-weight:600;cursor:pointer;display:flex;align-items:center;padding:4px 0}
.ds-faq details p{margin:0 0 16px;max-width:72ch;color:var(--text-dim)}
.ds-closing{background:var(--surface-3);border-radius:var(--radius);padding:28px;display:grid;gap:14px;justify-items:start}
.ds-closing h2{font-size:24px;margin:0}
.ds-closing p{margin:0;max-width:64ch}
.ds-closing a.ss-primary{display:inline-flex;align-items:center;text-decoration:none}
.ds-scroll{overflow-x:auto;max-width:100%;border-radius:var(--radius-sm)}
.ds-table{width:100%;border-collapse:collapse;min-width:520px;font-size:15px}
.ds-table caption{text-align:left;font-family:var(--font-heading);font-weight:600;font-size:17px;padding:0 0 10px}
.ds-table th,.ds-table td{text-align:left;padding:10px 12px}
.ds-table thead th{font-family:var(--font-heading);font-weight:600;color:var(--text);background:var(--surface);border-bottom:2px solid var(--line)}
.ds-table tbody tr:nth-child(odd){background:rgba(23,16,15,.45)}
.ds-table td{border-bottom:1px solid var(--line-soft);color:var(--text)}
.ds-table td:first-child{color:var(--text-dim)}
.ds-checked{font-size:14px;color:var(--text-dim);margin-top:8px}

/* Legal pages */
.ds-legal{width:min(820px,100%);margin:0 auto;padding:20px 0 0}
.ds-legal h1{font-size:clamp(28px,3.4vw,38px);line-height:1.15;margin:0 0 12px}
.ds-legal .ds-lede{font-size:18px;color:var(--text-dim);max-width:68ch;margin:0 0 28px}
.ds-legal section{padding:18px 0 0;border-top:1px solid var(--line-soft);margin-top:22px}
.ds-legal section h2{font-size:22px;margin:0 0 10px}
.ds-legal section p{margin:0 0 12px;max-width:70ch}
.ds-legal section ul{margin:0 0 12px;padding-left:20px;display:grid;gap:8px;max-width:70ch}
.ds-legal section li{color:var(--text-dim)}
.ds-legal section li strong{color:var(--text)}
.ds-legal .ds-lede a,.ds-legal section p a{color:var(--accent);text-decoration:underline;text-underline-offset:3px}
.ds-legal-toc{display:flex;flex-wrap:wrap;gap:8px 18px;margin:0 0 8px}
.ds-legal-toc a{display:inline-flex;min-height:40px;align-items:center;color:var(--text);text-decoration:underline;text-underline-offset:3px}
.ds-back{display:inline-flex;min-height:44px;align-items:center;margin-top:26px;color:var(--accent)}

/* Pricing */
.ds-pricing-head{width:100%;max-width:none;margin:0;padding:14px 0 0}
.ds-pricing-head h1{font-size:clamp(28px,3.4vw,38px);margin:0 0 10px;line-height:1.15}
.ds-pricing-head p{max-width:68ch;color:var(--text-dim);margin:0}
.ds-toggle{display:inline-flex;gap:4px;background:var(--surface);border:2px solid var(--line);border-radius:999px;padding:4px;margin:20px 0 0}
.ds-toggle button{min-height:44px;padding:0 20px;border-radius:999px;border:0;background:transparent;color:var(--text);font-weight:600;font-family:var(--font-heading);cursor:pointer;font-size:15px}
.ds-toggle button[aria-pressed="true"]{background:var(--accent);color:var(--on-accent)}
.ds-toggle button[aria-pressed="false"]:hover{background:var(--surface-2)}
.ds-plans{width:100%;max-width:none;margin:20px 0 0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;align-items:stretch}
.ds-plan{background:var(--surface);border:2px solid var(--line);border-radius:var(--radius);padding:22px;display:flex;flex-direction:column;gap:12px}
.ds-plan[data-recommended="true"]{border-color:var(--accent)}
.ds-plan h2{font-size:20px;margin:0;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ds-badge{font-size:13px;font-family:var(--font-heading);font-weight:600;background:var(--accent);color:var(--on-accent);padding:3px 8px;border-radius:999px}
.ds-price{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}
.ds-price strong{font-family:var(--font-heading);font-size:40px;line-height:1.05;font-variant-numeric:tabular-nums}
.ds-price span{color:var(--text-dim);font-size:15px}
.ds-plan-terms{font-size:14px;color:var(--text-dim);margin:0;line-height:1.5}
.ds-plan ul{list-style:none;margin:0;padding:0;display:grid;gap:8px;font-size:15px;color:var(--text-dim)}
.ds-plan ul li{display:grid;grid-template-columns:18px 1fr;gap:6px}
.ds-plan ul li::before{content:"";width:8px;height:8px;margin-top:8px;border-radius:2px;background:var(--accent)}
.ds-plan-cta{margin-top:auto;display:grid;gap:8px}
.ds-plan-cta a.ss-primary,.ds-plan-cta button.ss-primary{display:inline-flex;align-items:center;justify-content:center;text-decoration:none;width:100%;box-sizing:border-box}
.ds-plan-note{font-size:14px;color:var(--text-dim);margin:0}
.ds-compare{width:100%;max-width:none;margin:32px 0 0}

/* Contact */
.ds-contact{width:min(760px,100%);margin:0 auto;padding:14px 0 0}
.ds-contact h1{font-size:clamp(28px,3.4vw,38px);margin:0 0 10px;line-height:1.15}
.ds-contact .ds-lede{color:var(--text-dim);max-width:66ch;margin:0 0 20px}
.ds-contact-card{background:var(--surface);border:2px solid var(--line);border-radius:var(--radius);padding:22px}
.ds-form{display:grid;gap:14px}
.ds-form .ds-field input,.ds-form .ds-field textarea{min-height:48px}
.ds-form textarea{min-height:160px;resize:vertical;background:var(--surface-2);border:2px solid #7E4250;border-radius:var(--radius-ctl);color:var(--text);font:inherit;padding:10px 12px;width:100%;box-sizing:border-box}
.ds-form textarea:hover{border-color:var(--accent)}
.ds-form-status{margin:0;min-height:24px;font-size:15px;color:var(--text-dim)}
.ds-form-status[data-tone="ok"]{color:var(--text)}
.ds-form-status[data-tone="error"]{color:#FFD7A8}

@media (max-width:900px){
  .ds-plans{grid-template-columns:1fr}
  .ds-cols{grid-template-columns:1fr}
  .ds-footer-cols{grid-template-columns:1fr 1fr}
}
@media (max-width:640px){
  .ds-header{gap:12px;padding:12px 0 6px}
  .ds-nav{gap:18px}
  .ds-inputs{grid-template-columns:1fr}
  .ds-options-grid{grid-template-columns:1fr}
  .ds-cards{grid-template-columns:1fr}
  .ds-footer-cols{grid-template-columns:1fr}
  .ds-bench{padding:14px}
  .ds-hero{width:min(1200px,calc(100% - 2 * var(--ss-gutter)));margin-inline:auto}
  .ds-downloads .ss-primary,.ds-downloads .ss-secondary{flex:1 1 100%}
}
/* Plan period sets: one Free card shared, both paid sets in the HTML */
.ds-plan-set{display:contents}
.ds-plan-set[hidden]{display:none}
.ds-plan-was s{color:var(--text-dim);text-decoration:line-through}
.ds-plan-save{font-size:13px;font-weight:600;color:var(--accent)}
.ds-visually-plain{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

/* Result timeline and caption preview */
.ds-timeline{margin:12px 0 8px}
.ds-timeline-track{position:relative;height:34px;background:var(--surface-2);border-radius:8px;overflow:hidden}
.ds-timeline-cue{position:absolute;top:8px;height:18px;background:rgba(255,255,255,.55);border-radius:2px}
.ds-timeline-cue.is-unpaired{background:rgba(255,197,61,.55)}
.ds-timeline-head{position:absolute;top:0;bottom:0;width:2px;background:var(--accent)}
.ds-timeline-ticks{position:relative;height:18px;margin-top:2px}
.ds-timeline-ticks span{position:absolute;top:0;transform:translateX(-50%);font-size:11px;color:var(--text-dim);font-family:var(--font-mono)}
.ds-caption{position:relative;padding:10px 12px;border-radius:10px;background:#120E0E;color:#fff;font-weight:600;text-align:center;line-height:1.35;min-height:58px;display:grid;align-content:end;gap:2px}
.ds-caption .tc{font-family:var(--font-mono);font-size:11px;color:var(--accent);justify-self:end}
.ds-caption .l1{font-size:18px}
.ds-caption .l2{font-size:15px;color:#F3E7C9}
.ds-caption.ds-preview-small .l1{font-size:15px}
.ds-caption.ds-preview-small .l2{font-size:13px}
.ds-caption.ds-preview-large .l1{font-size:22px}
.ds-caption.ds-preview-large .l2{font-size:18px}
.ds-caption.ds-tone-white{color:#fff}
.ds-caption.ds-tone-white .l2{color:#F3E7C9}
.ds-caption.ds-tone-yellow{color:var(--accent)}
.ds-caption.ds-tone-yellow .l2{color:#FFE9A8}
.ds-caption.ds-tone-soft{color:#F7E9D2}
.ds-caption.ds-tone-soft .l2{color:#D9C6A6}
.ds-caption-empty{margin:0;font-size:14px;color:var(--text-dim);text-align:center}
.ds-playbar{display:flex;align-items:center;gap:10px;margin-top:8px;flex-wrap:wrap}
.ds-scrub{flex:1 1 160px;min-width:0;accent-color:var(--accent)}

@media (prefers-reduced-motion:reduce){*{animation:none !important;transition:none !important}}
`;
