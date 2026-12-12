// Meniul „Ecrane”: un buton în colț, pe toate paginile, ca să treci repede dintr-un ecran în altul la demo.
const SCREENS = [
  ['Pitch', [
    ['demo.html', 'Înainte de pitch · verifică și resetează'],
    ['slides.html', 'Slide-urile'],
  ]],
  ['Crowd Analytics', [
    ['start.html', 'Start · toate ecranele'],
    ['index.html', 'Simulare și măsuri'],
    ['video.html', 'Analiză pe video'],
  ]],
  ['Organizator', [
    ['panou.html', 'Panoul organizatorului'],
    ['aprobare.html', 'Aprobare pe telefon'],
    ['zona.html', 'Cozi acum'],
  ]],
  ['Vot pentru DJ', [
    ['artist.html', 'Panoul DJ-ului'],
    ['scena.html', 'Clasamentul pe ecran'],
    ['encore.html', 'Votul publicului'],
    ['energometru.html', 'Energometrul'],
    ['echipa.html', 'Raportul echipei artistului'],
  ]],
  ['Vot piese', [
    ['vote.html', 'Vot pe telefon'],
    ['screen.html', 'Ecranul mare'],
  ]],
];

// Pe paginile pentru public (<body data-public>: telefonul de vot, aprobarea, cozile) meniul nu apare deloc.
const PUBLIC = document.body.hasAttribute('data-public');
const here = location.pathname.split('/').pop() || 'index.html';
// Stilul meniului: pastilă de sticlă închisă, neutră, ca să meargă și pe paginile negre (BP), și pe cele luminoase (Delfi).
const css = document.createElement('style');
css.textContent = `
.qnav{position:fixed;left:16px;bottom:16px;z-index:9999;font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
.qnav .qnav-btn{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 18px 0 14px;border:0;border-radius:999px;cursor:pointer;
  font-family:inherit;font-size:15px;font-weight:600;line-height:1;color:#f4f4f2;background:rgba(18,18,20,.82);
  -webkit-backdrop-filter:blur(16px) saturate(1.4);backdrop-filter:blur(16px) saturate(1.4);
  box-shadow:inset 0 0 0 1px rgba(255,255,255,.16),inset 0 1px 0 rgba(255,255,255,.14),0 6px 16px -6px rgba(0,0,0,.45);
  transition:background-color .15s cubic-bezier(.23,1,.32,1),transform .15s cubic-bezier(.23,1,.32,1);touch-action:manipulation}
.qnav .qnav-btn svg{flex:none}
.qnav .qnav-btn:active:not(:disabled){transform:scale(.97)}
.qnav .qnav-btn[aria-expanded="true"]{background:rgba(40,40,44,.92)}
.qnav .qnav-btn:focus-visible,.qnav .qnav-panel a:focus-visible{outline:3px solid #7aa2ff;outline-offset:2px}
@media (hover:hover){.qnav .qnav-btn:hover:not(:disabled){background:rgba(40,40,44,.9);box-shadow:inset 0 0 0 1px rgba(255,255,255,.2),inset 0 1px 0 rgba(255,255,255,.14),0 6px 16px -6px rgba(0,0,0,.45)}.qnav .qnav-panel a:hover{background:rgba(255,255,255,.08)}}
.qnav .qnav-panel{position:absolute;left:0;bottom:56px;width:min(300px,calc(100vw - 32px));max-height:min(70vh,560px);overflow:auto;
  padding:8px;border-radius:20px;background:#121214;box-shadow:inset 0 0 0 1px rgba(255,255,255,.1),0 16px 40px -12px rgba(0,0,0,.6);
  scrollbar-width:thin;scrollbar-color:#3a3a3e transparent}
.qnav .qnav-g{margin:12px 12px 4px;font-size:14px;font-weight:600;color:#a1a1a8}
.qnav .qnav-g:first-child{margin-top:4px}
.qnav .qnav-panel a{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:44px;padding:8px 12px;border-radius:12px;
  font-size:16px;line-height:1.3;text-decoration:none;color:#f4f4f2;transition:background-color .15s cubic-bezier(.23,1,.32,1)}
.qnav .qnav-panel a[aria-current="page"]{background:rgba(255,255,255,.1);font-weight:600}
.qnav .qnav-panel a[aria-current="page"]::after{content:"";flex:none;width:8px;height:8px;border-radius:50%;background:#f4f4f2}
@media (prefers-reduced-motion:reduce){.qnav *{transition:none!important}.qnav .qnav-btn:active{transform:none}}`;
const wrap = document.createElement('div');
wrap.className = 'qnav';
const btn = document.createElement('button');
btn.type = 'button';
btn.className = 'qnav-btn';
btn.setAttribute('aria-expanded', 'false');
btn.setAttribute('aria-controls', 'qnav-panel');
btn.setAttribute('aria-label', 'Ecrane');
// Pe telefon rămâne doar iconița, ca butonul să acopere cât mai puțin.
btn.innerHTML = '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 5h12M3 9h12M3 13h12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><span class="qnav-t">Ecrane</span>';
css.textContent += '@media (max-width:700px){.qnav .qnav-t{display:none}.qnav .qnav-btn{padding:0;width:48px;height:48px;justify-content:center}.qnav-sp{height:72px}}';
const panel = document.createElement('nav');
panel.hidden = true;
panel.id = 'qnav-panel';
panel.className = 'qnav-panel';
panel.setAttribute('aria-label', 'Ecrane');
panel.innerHTML = SCREENS.map(([group, items]) => `
  <div class="qnav-g">${group}</div>
  ${items.map(([href, label]) => `<a href="${href}"${href === here ? ' aria-current="page"' : ''}>${label}</a>`).join('')}`).join('');
const setOpen = (open) => {
  panel.hidden = !open; btn.setAttribute('aria-expanded', String(open));
  if (open) panel.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
};
btn.addEventListener('click', () => setOpen(panel.hidden));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { setOpen(false); btn.focus(); } });
document.addEventListener('pointerdown', (e) => { if (!panel.hidden && !wrap.contains(e.target)) setOpen(false); });
wrap.append(panel, btn);
if (!PUBLIC) {
  document.head.appendChild(css);
  document.body.appendChild(wrap);
  // Pe telefon: un spațiu gol la capătul paginii, ca butonul fix să nu acopere ultimul rând de conținut.
  if (!document.body.hasAttribute('data-kiosk')) { const sp = document.createElement('div'); sp.className = 'qnav-sp'; sp.setAttribute('aria-hidden', 'true'); document.body.appendChild(sp); }
}

// Pe ecranele de proiector (<body data-kiosk>): butonul apare doar cât miști mouse-ul, apoi dispare după 3 s.
if (document.body.hasAttribute('data-kiosk')) {
  let t = null;
  const hide = () => { if (panel.hidden) { wrap.style.opacity = '0'; wrap.style.pointerEvents = 'none'; } };
  const show = () => { wrap.style.opacity = '1'; wrap.style.pointerEvents = ''; clearTimeout(t); t = setTimeout(hide, 3000); };
  wrap.style.transition = 'opacity .3s';
  addEventListener('mousemove', show); addEventListener('keydown', show);
  hide();
}
