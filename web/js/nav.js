// Meniul „Ecrane”: un buton mic în colț, pe toate paginile, ca să treci repede dintr-un ecran în altul la demo.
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
  ['ENCORE', [
    ['artist.html', 'Panoul artistului'],
    ['scena.html', 'Ecranul de scenă'],
    ['encore.html', 'Telefonul publicului'],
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
const wrap = document.createElement('div');
wrap.setAttribute('style', 'position:fixed;left:16px;bottom:16px;z-index:9999;font-family:Inter,system-ui,sans-serif');
const btn = document.createElement('button');
btn.type = 'button';
// Iconiță desenată (trei linii), nu caracterul ☰; pe telefon rămâne doar iconița, ca butonul să acopere cât mai puțin.
btn.innerHTML = '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" style="flex:none"><path d="M3 5h12M3 9h12M3 13h12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span class="qup-nav-t">Ecrane</span>';
btn.setAttribute('aria-label', 'Ecrane');
btn.setAttribute('aria-expanded', 'false');
btn.setAttribute('style', 'display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;min-width:44px;background:#141d36;color:#e8ecff;border:1px solid rgba(167,139,250,.5);border-radius:999px;padding:10px 16px;font:500 15px/1 Inter,system-ui,sans-serif;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.4)');
const css = document.createElement('style');
css.textContent = '@media (max-width: 700px) { .qup-nav-t { display: none; } .qup-nav-b { padding: 0 !important; width: 48px; height: 48px; } .qup-nav-sp { height: 72px; } }';
btn.className = 'qup-nav-b';
const panel = document.createElement('nav');
panel.hidden = true;
panel.setAttribute('aria-label', 'Ecrane');
panel.setAttribute('style', 'position:absolute;left:0;bottom:52px;width:270px;max-height:70vh;overflow:auto;background:#0f1629;border:1px solid rgba(148,163,184,.25);border-radius:14px;padding:10px;box-shadow:0 12px 40px rgba(0,0,0,.5)');
panel.innerHTML = SCREENS.map(([group, items]) => `
  <div style="font-size:14px;color:#8b95b8;text-transform:uppercase;letter-spacing:.06em;margin:8px 6px 4px">${group}</div>
  ${items.map(([href, label]) => `<a href="${href}" style="display:block;padding:9px 10px;border-radius:8px;font-size:15px;text-decoration:none;color:${href === here ? '#a78bfa' : '#e8ecff'};background:${href === here ? 'rgba(167,139,250,.14)' : 'transparent'}">${label}</a>`).join('')}`).join('');
btn.addEventListener('click', () => {
  panel.hidden = !panel.hidden;
  btn.setAttribute('aria-expanded', String(!panel.hidden));
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); } });
wrap.append(panel, btn);
if (!PUBLIC) {
  document.head.appendChild(css);
  document.body.appendChild(wrap);
  // Pe telefon: un spațiu gol la capătul paginii, ca butonul fix să nu acopere ultimul rând de conținut.
  if (!document.body.hasAttribute('data-kiosk')) { const sp = document.createElement('div'); sp.className = 'qup-nav-sp'; sp.setAttribute('aria-hidden', 'true'); document.body.appendChild(sp); }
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
