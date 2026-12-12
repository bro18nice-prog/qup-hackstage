// Harta reală a locului Beach, Please! 2026 (NIBIRU, Costinești, 8–12 iulie 2026) pentru panoul organizatorului.
// Date: OpenStreetMap (© OpenStreetMap contributors, ODbL), luate o dată prin Overpass API și salvate simplificat
// în web/data/harta-bp-2026.json (merge fără rețea, fără cheie, fără tile-uri). Desen: SVG propriu, tema Noapte.
// Zonele festivalului (scene, bar, food court, intrare) sunt așezate ORIENTATIV în conturul real.
//
// Contract:
//   const h = await hartaFestival(el, { zone: [{ id, nume, ocupare: 0..1 }] });
//   h.actualizeaza(zone);   // recolorează zonele (live)

const SVGNS = 'http://www.w3.org/2000/svg';
const DATE_URL = new URL('../../data/harta-bp-2026.json', import.meta.url);
const ATRIBUIRE = '© OpenStreetMap contributors (ODbL)';
const ROZ = '#ff4fa3';

let cacheDate = null;
async function incarcaDate() {
  if (!cacheDate) cacheDate = fetch(DATE_URL).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
  try { return await cacheDate; } catch (e) { cacheDate = null; throw e; }
}

const CSS = `
.hr{margin:0;font-family:var(--n-font,"Archivo",system-ui,sans-serif);color:var(--n-ink,#f4f4f6);--hr-bg:var(--n-bg,#09090b);--hr-card:var(--n-card,#131316);--hr-card2:var(--n-card-2,#1b1b20);--hr-dim:var(--n-dim,#a3a3ad);--hr-faint:var(--n-faint,#8a8a95);--hr-line:var(--n-line-2,rgba(255,255,255,.14))}
.hr-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 16px;margin-bottom:10px}
.hr-tit{font-weight:650;font-size:16px;line-height:1.3}
.hr-tit small{display:block;font-weight:400;font-size:14px;color:var(--hr-dim)}
.hr-vederi{display:inline-flex;gap:4px;padding:3px;border:1px solid var(--hr-line);border-radius:999px;background:var(--hr-bg)}
.hr-vederi button{min-height:36px;padding:0 14px;border:0;border-radius:999px;background:transparent;color:var(--hr-dim);font:600 14px/1 inherit;font-family:inherit;cursor:pointer}
.hr-vederi button[aria-pressed="true"]{background:var(--hr-card2);color:var(--n-ink,#f4f4f6);box-shadow:inset 0 0 0 1px var(--hr-line)}
.hr-vederi button:focus-visible{outline:2px solid ${ROZ};outline-offset:2px}
@media (pointer:coarse){.hr-vederi button{min-height:44px}}
.hr-plan{position:relative;border:1px solid var(--hr-line);border-radius:14px;overflow:hidden;background:var(--hr-bg)}
.hr-plan svg{display:block;width:100%;height:auto;touch-action:manipulation}
.hr-z{cursor:default;outline:none}
.hr-z path{transition:fill .35s cubic-bezier(.16,1,.3,1)}
.hr-z:focus-visible path{stroke:${ROZ};stroke-width:3}
@media (prefers-reduced-motion:reduce){.hr-z path{transition:none}}
.hr-tip{position:absolute;z-index:2;pointer-events:none;min-width:150px;max-width:240px;padding:10px 12px;border-radius:10px;background:var(--hr-card2);border:1px solid var(--hr-line);box-shadow:0 12px 30px -10px rgba(0,0,0,.8);font-size:14px;line-height:1.4}
.hr-tip b{display:block;font-size:15px;font-weight:650}
.hr-tip .hr-tip-v{font-size:22px;font-weight:700;font-variant-numeric:tabular-nums}
.hr-tip span{color:var(--hr-dim)}
.hr-attr{position:absolute;right:0;bottom:0;padding:4px 8px;border-top-left-radius:8px;background:rgba(9,9,11,.82);color:var(--hr-dim);font-size:14px;line-height:1.3;text-decoration:none}
.hr-attr:hover{color:var(--n-ink,#f4f4f6);text-decoration:underline}
.hr-leg{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;margin-top:10px;font-size:14px;color:var(--hr-dim)}
.hr-leg i{display:inline-block;vertical-align:-3px;margin-right:6px}
.hr-ramp{display:inline-flex;align-items:center;gap:6px}
.hr-ramp i{width:84px;height:12px;border-radius:3px;margin:0}
.hr-sw{width:14px;height:14px;border-radius:3px}
.hr-lista{list-style:none;margin:10px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px}
.hr-lista li{display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:8px;background:var(--hr-card2);font-size:14px}
.hr-lista li b{margin-left:auto;font-variant-numeric:tabular-nums;font-weight:650}
.hr-lista .hr-nr{flex:none;width:20px;height:20px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:700;background:var(--hr-bg);border:1px solid var(--hr-line)}
.hr-scara{display:inline-flex;align-items:center;gap:6px}.hr-scara i{display:inline-block;height:6px;border:1.5px solid #a3a3ad;border-top:0;margin:0}
.hr-afara{margin:8px 0 0;font-size:14px;color:var(--hr-dim);line-height:1.45}.hr-afara:empty{display:none}
.hr-nota{margin-top:8px;font-size:13px;color:var(--hr-faint);line-height:1.45}
.hr-err{padding:16px;border:1px dashed var(--hr-line);border-radius:12px;color:var(--hr-dim);font-size:14px}
`;
function puneCss() {
  if (document.getElementById('hr-css')) return;
  const s = document.createElement('style'); s.id = 'hr-css'; s.textContent = CSS; document.head.appendChild(s);
}

// ---------- ajutoare ----------
const el = (tag, attrs = {}, parinte) => {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v);
  if (parinte) parinte.appendChild(n);
  return n;
};
const cale = (pts, inchis) => 'M' + pts.map((p) => p.join(' ')).join('L') + (inchis ? 'Z' : '');
const centru = (pol) => { // centroidul poligonului
  let a = 0, x = 0, y = 0;
  for (let i = 0; i < pol.length; i++) {
    const [x0, y0] = pol[i], [x1, y1] = pol[(i + 1) % pol.length], f = x0 * y1 - x1 * y0;
    a += f; x += (x0 + x1) * f; y += (y0 + y1) * f;
  }
  return a ? [x / (3 * a), y / (3 * a)] : pol[0];
};
const arie = (pol) => Math.abs(pol.reduce((s, a, i) => { const b = pol[(i + 1) % pol.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const km = (m) => (m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
const clamp01 = (v) => (Number.isFinite(+v) ? Math.min(1, Math.max(0, +v)) : null);
const stare = (o) => (o >= 0.85 ? 'plin' : o >= 0.6 ? 'aglomerat' : o >= 0.3 ? 'normal' : 'liber');
// Ocupare → gri secvențial (o singură nuanță, mai deschis = mai plin); rozul doar pe zona cea mai plină.
const griOcupare = (o) => `hsl(240 6% ${Math.round(20 + 46 * o)}%)`;
const ALIAS = { intrare: 'ent', intrarea: 'ent', scenaprincipala: 'main', mainstage: 'main', scena2: 's2', barcentral: 'bar', bar: 'bar', foodcourt: 'food' };

// ---------- funcția principală ----------
export async function hartaFestival(gazda, opt = {}) {
  puneCss();
  gazda.innerHTML = '';
  let j;
  try { j = opt.date || await incarcaDate(); } catch (e) {
    gazda.innerHTML = `<div class="hr-err">Harta locului nu s-a putut încărca acum. Restul panoului merge normal.</div>`;
    return { actualizeaza() {} };
  }

  const fig = document.createElement('figure'); fig.className = 'hr';
  const uid = 'hr' + Math.random().toString(36).slice(2, 8);
  fig.innerHTML = `
    <div class="hr-bar">
      <div class="hr-tit" id="${uid}-t">Harta locului<small>NIBIRU, Costinești · Beach, Please! 8–12 iulie 2026</small></div>
      <div class="hr-vederi" role="group" aria-label="Vedere hartă">
        <button type="button" data-v="festival" aria-pressed="true">Festivalul</button>
        <button type="button" data-v="imprejurimi" aria-pressed="false">Împrejurimi</button>
      </div>
    </div>
    <div class="hr-plan">
      <div class="hr-tip" role="tooltip" id="${uid}-tip" hidden></div>
      <a class="hr-attr" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">${ATRIBUIRE}</a>
    </div>
    <p class="hr-afara"></p>
    <div class="hr-leg"></div>
    <ol class="hr-lista" aria-label="Zonele festivalului și ocuparea"></ol>
    <p class="hr-nota">Contur, intrări, parcări, drumuri, gară și stații: date reale OpenStreetMap (extrase ${String(j.osm_la || '').slice(0, 10)}). Scenele, barul și food court-ul sunt așezate orientativ în conturul real.</p>`;
  gazda.appendChild(fig);
  const plan = fig.querySelector('.hr-plan'), tip = fig.querySelector('.hr-tip');

  const svg = el('svg', { role: 'img', 'aria-labelledby': `${uid}-t`, preserveAspectRatio: 'xMidYMid meet' });
  plan.insertBefore(svg, tip);
  const defs = el('defs', {}, svg);
  const hasura = el('pattern', { id: `${uid}-h`, width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
  el('line', { x1: 0, y1: 0, x2: 0, y2: 8, stroke: 'rgba(255,255,255,.10)', 'stroke-width': 3 }, hasura);

  const nss = { 'vector-effect': 'non-scaling-stroke' };
  const gHarta = el('g', {}, svg);

  // marea: linia de coastă (uscatul la stânga, marea la dreapta, spre est) închisă spre est
  const coasta = [];
  for (const c of [...j.coasta].sort((a, b) => b.linie[0][1] - a.linie[0][1])) coasta.push(...c.linie);
  if (coasta.length > 1) {
    const sud = coasta[0], nord = coasta[coasta.length - 1];
    el('path', { d: cale([...coasta, [nord[0] + 5000, nord[1] - 5000], [sud[0] + 5000, sud[1] + 5000]], true), fill: 'rgba(110,140,190,.09)' }, gHarta);
    el('path', { d: cale(coasta), fill: 'none', stroke: 'rgba(150,175,215,.35)', 'stroke-width': 1.2, ...nss }, gHarta);
  }
  for (const p of j.plaja) el('path', { d: cale(p.poligon, true), fill: `url(#${uid}-h)` }, gHarta);

  // drumuri: grosime după importanță, gri recesiv
  const STIL = {
    secondary: [3.2, '#4a4a54'], tertiary: [3, '#45454f'], unclassified: [2.2, '#3c3c45'], residential: [1.8, '#34343c'],
    living_street: [1.6, '#34343c'], service: [1.3, '#2f2f37'], pedestrian: [1.4, '#3a3a44'], footway: [1, '#2c2c33'], track: [1.1, '#2f2f37', '4 3'],
  };
  const ordine = ['footway', 'track', 'service', 'pedestrian', 'living_street', 'residential', 'unclassified', 'tertiary', 'secondary'];
  for (const tipD of ordine) for (const d of j.drumuri.filter((x) => x.tip === tipD)) {
    const [w, c, dash] = STIL[tipD] || [1.2, '#33333a'];
    el('path', { d: cale(d.linie), fill: 'none', stroke: c, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-dasharray': dash, ...nss }, gHarta);
  }
  for (const r of j.cale_ferata) el('path', { d: cale(r.linie), fill: 'none', stroke: '#5c5c66', 'stroke-width': 1.6, 'stroke-dasharray': '7 4', ...nss }, gHarta);

  // parcări și camping
  for (const p of j.parcari) {
    const t = el('path', { d: cale(p.poligon, true), fill: 'rgba(255,255,255,.07)', stroke: '#6a6a75', 'stroke-width': 1, ...nss }, gHarta);
    el('title', {}, t).textContent = `${p.operator || p.nume} (OSM ${p.osm})`;
  }
  for (const c of j.camping) {
    const t = el('path', { d: cale(c.poligon, true), fill: 'rgba(255,255,255,.03)', stroke: '#5c5c66', 'stroke-width': 1, 'stroke-dasharray': '5 4', ...nss }, gHarta);
    el('title', {}, t).textContent = `${c.nume} (OSM ${c.osm})`;
  }

  // locul festivalului
  const contur = el('path', { d: cale(j.contur.puncte, true), fill: '#131316', stroke: '#a3a3ad', 'stroke-width': 1.6, 'stroke-linejoin': 'round', ...nss }, gHarta);
  el('title', {}, contur).textContent = `NIBIRU — locul Beach, Please! 2026 (OSM ${j.contur.osm})`;
  for (const g of j.gradini) el('path', { d: cale(g.poligon, true), fill: 'rgba(255,255,255,.035)' }, gHarta);
  for (const c of j.cladiri) el('path', { d: cale(c.poligon, true), fill: '#26262d' }, gHarta);
  // aleile din interiorul locului, desenate din nou peste grădini
  for (const d of j.drumuri.filter((x) => (x.tip === 'pedestrian' || x.tip === 'service') && x.linie.some((p) => Math.abs(p[0]) < 380 && Math.abs(p[1]) < 320))) {
    el('path', { d: cale(d.linie), fill: 'none', stroke: '#3a3a44', 'stroke-width': 1.2, 'stroke-linecap': 'round', ...nss }, gHarta);
  }

  // zonele festivalului
  const gZone = el('g', {}, svg);
  const zone = j.zone_festival.zone.map((z, i) => {
    const g = el('g', { class: 'hr-z', tabindex: 0, role: 'img', 'aria-describedby': `${uid}-tip` }, gZone);
    const path = el('path', { d: cale(z.poligon, true), fill: 'rgba(255,255,255,.06)', stroke: 'rgba(244,244,246,.55)', 'stroke-width': 1.5, 'stroke-dasharray': '5 4', 'stroke-linejoin': 'round', ...nss }, g);
    return { ...z, nr: i + 1, g, path, c: centru(z.poligon), ocupare: null, numeAfisat: z.nume };
  });

  const gSus = el('g', {}, svg); // etichete, simboluri, scară (desenate în pixeli de ecran)

  // ---------- starea ----------
  let vedere = 'festival';
  let k = 1; // metri pe pixel de ecran
  let max = null;

  function aplicaZone(lista) {
    if (Array.isArray(lista)) {
      for (const z of zone) z.ocupare = null;
      for (const d of lista) {
        if (!d) continue;
        const z = zone.find((x) => x.id === d.id) || zone.find((x) => x.id === ALIAS[norm(d.id)] || x.id === ALIAS[norm(d.nume)] || norm(x.nume) === norm(d.nume));
        if (!z) continue;
        z.ocupare = clamp01(d.ocupare);
        if (d.nume) z.numeAfisat = d.nume;
      }
    }
    const cuDate = zone.filter((z) => z.ocupare != null);
    max = cuDate.length ? cuDate.reduce((a, b) => (b.ocupare > a.ocupare ? b : a)) : null;
    for (const z of zone) {
      const o = z.ocupare;
      if (o == null) {
        z.path.setAttribute('fill', 'rgba(255,255,255,.06)');
        z.path.setAttribute('stroke-dasharray', '5 4');
        z.path.setAttribute('stroke', 'rgba(244,244,246,.55)');
      } else {
        z.path.setAttribute('fill', z === max && o > 0 ? ROZ : griOcupare(o));
        z.path.removeAttribute('stroke-dasharray');
        z.path.setAttribute('stroke', '#09090b'); // 2 px de fundal între zonă și teren
      }
      z.g.setAttribute('aria-label', `${z.numeAfisat}: ${o == null ? 'fără date' : `ocupare ${Math.round(o * 100)}%, ${stare(o)}`}${z === max ? ', cea mai plină' : ''}`);
    }
    // lista de sub hartă = vederea tabel (culoarea nu e singura informație)
    const ol = fig.querySelector('.hr-lista');
    ol.innerHTML = zone.map((z) => `<li><span class="hr-nr" aria-hidden="true">${z.nr}</span>${z.numeAfisat}<b>${z.ocupare == null ? '—' : Math.round(z.ocupare * 100) + '%'}</b></li>`).join('');
    legenda();
    deseneazaSus();
  }

  function legenda() {
    const leg = fig.querySelector('.hr-leg');
    const sw = (fill, extra = '') => `<i class="hr-sw" style="background:${fill};${extra}"></i>`;
    const ramp = `<span class="hr-ramp">Ocupare 0%<i style="background:linear-gradient(90deg,${griOcupare(0)},${griOcupare(1)})"></i>100%</span>`;
    leg.innerHTML = [
      ramp,
      max ? `<span>${sw(ROZ)}Cea mai plină</span>` : '',
      `<span>${sw('#131316', 'border:1.5px solid #a3a3ad')}Locul NIBIRU</span>`,
      `<span><i aria-hidden="true">${mini('intrare')}</i>Intrare</span>`,
      `<span><i aria-hidden="true">${mini('P')}</i>Parcare</span>`,
      `<span><i aria-hidden="true">${mini('T')}</i>Gară</span>`,
      `<span><i aria-hidden="true">${mini('B')}</i>Stație autobuz</span>`,
      j.prim_ajutor.length ? `<span><i aria-hidden="true">${mini('+')}</i>Prim ajutor</span>` : `<span><i aria-hidden="true">${mini('+')}</i>Farmacie (prim ajutor nu e în OSM)</span>`,
      `<span class="hr-scara"></span>`,
    ].filter(Boolean).join('');
  }
  function mini(lit) {
    if (lit === 'intrare') return `<svg width="16" height="16" viewBox="-8 -8 16 16"><circle r="6.5" fill="#f4f4f6" stroke="#09090b" stroke-width="2"/><path d="M-2.5 -3 L3 0 L-2.5 3Z" fill="#09090b"/></svg>`;
    return `<svg width="18" height="18" viewBox="-9 -9 18 18"><rect x="-8" y="-8" width="16" height="16" rx="4" fill="#1b1b20" stroke="#8a8a95"/><text y="4.5" text-anchor="middle" font-size="12" font-weight="700" fill="#f4f4f6" font-family="Archivo,system-ui,sans-serif">${lit}</text></svg>`;
  }

  // ---------- stratul de sus (pixeli de ecran) ----------
  const cadru = () => j.cadre[vedere];
  function laEcran(g, [x, y]) { g.setAttribute('transform', `translate(${x} ${y}) scale(${k})`); return g; }
  function text(g, s, x, y, o = {}) {
    const t = el('text', { x, y, 'font-size': o.size || 14, 'font-weight': o.weight || 500, fill: o.fill || '#f4f4f6', 'text-anchor': o.anchor || 'start', 'font-family': 'Archivo, system-ui, sans-serif', 'paint-order': 'stroke', stroke: '#09090b', 'stroke-width': 4, 'stroke-linejoin': 'round', 'font-style': o.italic ? 'italic' : null }, g);
    t.textContent = s; return t;
  }
  const latime = (s, size = 14) => s.length * size * 0.56;
  let ocupat = [];
  const liber = (r) => !ocupat.some((o) => r.x < o.x + o.w && r.x + r.w > o.x && r.y < o.y + o.h && r.y + r.h > o.y);

  // pune o etichetă lângă un punct (în metri), pe prima poziție liberă
  function eticheta(p, s, o = {}) {
    const W = latime(s, o.size), H = (o.size || 14) * 1.25, d = o.dist ?? 12;
    const pos = o.pos || ['r', 'l', 'b', 't'];
    const [fx, fy, fw, fh] = cadru();
    for (const ps of pos) {
      const off = { r: [d, -H / 2], l: [-d - W, -H / 2], t: [-W / 2, -d - H], b: [-W / 2, d], c: [-W / 2, -H / 2] }[ps];
      const r = { x: p[0] / k + off[0], y: p[1] / k + off[1], w: W, h: H };
      if (ps === 'b' || ps === 't') { // centrată sub/peste punct, dar împinsă înăuntru lângă margini
        const x = Math.min(Math.max(r.x, fx / k + 6), (fx + fw) / k - 6 - W);
        off[0] += x - r.x; r.x = x;
      }
      const inCadru = r.x >= fx / k + 4 && r.x + r.w <= (fx + fw) / k - 4 && r.y >= fy / k + 4 && r.y + r.h <= (fy + fh) / k - 4;
      if (!inCadru || !liber(r)) continue;
      ocupat.push(r);
      const g = laEcran(el('g', {}, gSus), p);
      text(g, s, off[0] + (o.anchor === 'middle' ? W / 2 : 0), off[1] + H * 0.78, { ...o, anchor: o.anchor === 'middle' ? 'middle' : 'start' });
      return true;
    }
    return false;
  }
  function insigna(p, lit, titlu) {
    const g = laEcran(el('g', {}, gSus), p);
    el('rect', { x: -10, y: -10, width: 20, height: 20, rx: 5, fill: '#1b1b20', stroke: '#8a8a95', 'stroke-width': 1.2 }, g);
    const t = el('text', { y: 5, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: '#f4f4f6', 'font-family': 'Archivo, system-ui, sans-serif' }, g);
    t.textContent = lit;
    if (titlu) el('title', {}, g).textContent = titlu;
    ocupat.push({ x: p[0] / k - 12, y: p[1] / k - 12, w: 24, h: 24 });
  }
  function intrareSimbol(p, titlu) {
    const g = laEcran(el('g', {}, gSus), p);
    el('circle', { r: 9, fill: '#f4f4f6', stroke: '#09090b', 'stroke-width': 2.5 }, g);
    const dir = centru(j.contur.puncte), a = Math.atan2(dir[1] - p[1], dir[0] - p[0]) * 180 / Math.PI;
    el('path', { d: 'M-3.5 -4.5 L4.5 0 L-3.5 4.5Z', fill: '#09090b', transform: `rotate(${a.toFixed(0)})` }, g);
    el('title', {}, g).textContent = titlu;
    ocupat.push({ x: p[0] / k - 11, y: p[1] / k - 11, w: 22, h: 22 });
  }
  const inCadru = ([x, y], m = 0) => { const [fx, fy, fw, fh] = cadru(); return x >= fx + m && x <= fx + fw - m && y >= fy + m && y <= fy + fh - m; };
  // punctul de pe marginea cadrului în direcția țintei (din centrul cadrului)
  function peMargine(tinta) {
    const [fx, fy, fw, fh] = cadru(), m = 22 * k;
    const c = [fx + fw / 2, fy + fh / 2], dx = tinta[0] - c[0], dy = tinta[1] - c[1];
    const t = Math.min(dx ? (dx > 0 ? (fx + fw - m - c[0]) / dx : (fx + m - c[0]) / dx) : Infinity, dy ? (dy > 0 ? (fy + fh - m - c[1]) / dy : (fy + m - c[1]) / dy) : Infinity);
    return [c[0] + dx * t, c[1] + dy * t];
  }
  // săgeată pe marginea cadrului spre ceva din afara lui (p = locul săgeții, deja depărtat de celelalte)
  function margine(tinta, s, p) {
    const dx = tinta[0] - p[0], dy = tinta[1] - p[1], a = Math.atan2(dy, dx) * 180 / Math.PI;
    const g = laEcran(el('g', {}, gSus), p);
    el('path', { d: 'M-6 -7 L8 0 L-6 7 L-2 0Z', fill: '#a3a3ad', transform: `rotate(${a.toFixed(0)})` }, g);
    ocupat.push({ x: p[0] / k - 10, y: p[1] / k - 10, w: 20, h: 20 });
    const sus = dy < 0 && Math.abs(dy) > Math.abs(dx), jos = dy > 0 && Math.abs(dy) > Math.abs(dx);
    return eticheta(p, s, { fill: '#c9c9d1', pos: jos ? ['t', 'l', 'r'] : sus ? ['b', 'l', 'r'] : dx > 0 ? ['l', 'b', 't'] : ['r', 'b', 't'], dist: 14 });
  }
  const dinIntrare = (p) => Math.min(...j.intrari.map((e) => dist(e.p, p)));

  function deseneazaSus() {
    gSus.replaceChildren();
    ocupat = [];
    const [fx, fy, fw, fh] = cadru();
    const fest = vedere === 'festival';
    const lat = plan.clientWidth || 600;
    const numeInHarta = fest && lat >= 520;

    // zonele: număr sau nume + procent, în centrul zonei
    for (const z of zone) {
      if (!fest) continue;
      const o = z.ocupare, pr = o == null ? '' : `${Math.round(o * 100)}%`;
      const g = laEcran(el('g', { 'pointer-events': 'none' }, gSus), z.c);
      const fill = z === max ? '#160410' : '#f4f4f6';
      const pe = z === max ? 'none' : '#09090b';
      if (numeInHarta) {
        const t1 = text(g, z.numeAfisat, 0, pr ? -2 : 5, { anchor: 'middle', weight: 650, fill }); t1.setAttribute('stroke', pe);
        if (pr) { const t2 = text(g, pr, 0, 16, { anchor: 'middle', weight: 700, fill }); t2.setAttribute('stroke', pe); }
        const W = Math.max(latime(z.numeAfisat), 40);
        ocupat.push({ x: z.c[0] / k - W / 2, y: z.c[1] / k - 18, w: W, h: 38 });
      } else {
        el('circle', { r: 11, fill: '#09090b', stroke: z === max ? '#09090b' : '#a3a3ad', 'stroke-width': 1.2 }, g);
        const t = el('text', { y: 5, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: '#f4f4f6', 'font-family': 'Archivo, system-ui, sans-serif' }, g);
        t.textContent = z.nr;
        ocupat.push({ x: z.c[0] / k - 12, y: z.c[1] / k - 12, w: 24, h: 24 });
      }
    }

    // intrările reale ale festivalului
    for (const e of j.intrari) {
      intrareSimbol(e.p, `${e.nume} (OSM ${e.osm})`);
    }
    for (const e of j.intrari) {
      const scurt = /faleza/i.test(e.nume) ? 'Intrare Faleza' : /parcare/i.test(e.nume) ? 'Intrare Parcare' : e.nume;
      eticheta(e.p, scurt, { weight: 600, pos: fest ? ['l', 'r', 'b', 't'] : ['r', 'l', 'b', 't'], dist: 14 });
    }

    // parcări: o insignă P pe parcările mari din cadru
    const nibiru = j.parcari.filter((p) => /nibiru/i.test(p.operator || ''));
    for (const p of j.parcari) {
      const c = centru(p.poligon);
      if (!inCadru(c, 15 * k) || (arie(p.poligon) < 900 && !fest)) continue;
      insigna(c, 'P', `${p.operator || p.nume} (OSM ${p.osm})`);
    }
    // gări
    for (const t of j.transport) if (inCadru(t.p, 15 * k)) { insigna(t.p, 'T', `Gara ${t.nume} (OSM ${t.osm})`); }
    for (const s of j.statii_autobuz) if (inCadru(s.p, 15 * k)) insigna(s.p, 'B', `${s.nume} (OSM ${s.osm})`);
    for (const a of j.prim_ajutor) if (inCadru(a.p, 15 * k)) insigna(a.p, '+', `${a.nume} (OSM ${a.osm})`);
    if (!fest) for (const f of j.farmacii) if (inCadru(f.p, 15 * k)) insigna(f.p, '+', `${f.nume} (OSM ${f.osm})`);

    // etichete în vederea „împrejurimi”
    if (!fest) {
      const cN = centru(j.contur.puncte);
      const vest = j.contur.puncte.reduce((a, b) => (b[0] < a[0] ? b : a));
      eticheta([vest[0], cN[1]], 'NIBIRU · Beach, Please!', { weight: 650, pos: ['l', 'b'], dist: 10 });
      if (nibiru.length) {
        const pts = nibiru.flatMap((p) => p.poligon), c = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
        eticheta([c[0], Math.max(...pts.map((p) => p[1]))], `Nibiru Parking · ${km(dinIntrare(c))}`, { pos: ['b', 't'], dist: 6 });
      }
      for (const t of j.transport) if (inCadru(t.p, 15 * k)) eticheta(t.p, `Gara ${t.nume} · ${km(dinIntrare(t.p))}`, { pos: ['l', 'r', 'b'], dist: 16 });
      const bp = j.camping.find((c) => /beach/i.test(c.nume));
      if (bp) eticheta(centru(bp.poligon), 'Camping BP', { fill: '#c9c9d1', pos: ['t', 'r', 'b'], dist: 8 });
      eticheta([fx + fw - 260 * k, fy + fh * 0.62], 'Marea Neagră', { fill: '#9fb0cc', italic: true, pos: ['c'] });
    }

    // ce e în afara cadrului: săgeată pe margine cu distanța de la cea mai apropiată intrare
    const afara = [];
    if (nibiru.length) {
      const c = centru(nibiru.reduce((a, b) => (arie(b.poligon) > arie(a.poligon) ? b : a)).poligon);
      if (!inCadru(c)) afara.push([c, `Nibiru Parking · ${km(dinIntrare(c))}`]);
    }
    const gara = j.transport.slice().sort((a, b) => dinIntrare(a.p) - dinIntrare(b.p))[0];
    if (gara && !inCadru(gara.p)) afara.push([gara.p, `Gara ${gara.nume} · ${km(dinIntrare(gara.p))}`]);
    const sa = j.statii_autobuz.slice().sort((a, b) => dinIntrare(a.p) - dinIntrare(b.p))[0];
    if (sa && !inCadru(sa.p)) afara.push([sa.p, `Stații autobuz · ${km(dinIntrare(sa.p))}`]);
    // scara (în legendă) și nordul (dreapta sus)
    const pasi = [50, 100, 200, 250, 500, 1000];
    const m = pasi.find((v) => v / k >= 70) || 1000;
    const sc = fig.querySelector('.hr-scara');
    if (sc) sc.innerHTML = `<i style="width:${Math.round(m / k)}px"></i>${m >= 1000 ? `${m / 1000} km` : `${m} m`}`;

    // săgețile de pe margine: depărtate între ele cu cel puțin 130 px pe aceeași margine
    const neincaput = [];
    const puse = [...j.parcari.map((p) => centru(p.poligon)), ...j.transport.map((t) => t.p), ...j.statii_autobuz.map((s) => s.p)].filter((p) => inCadru(p));
    for (const [t, s] of afara) {
      let p = peMargine(t);
      const [fx2, fy2, fw2, fh2] = cadru();
      for (let i = 0; i < 6; i++) {
        const prea = puse.find((q) => dist(q, p) / k < 130);
        if (!prea) break;
        const peOriz = Math.abs(p[1] - fy2) < 30 * k || Math.abs(p[1] - (fy2 + fh2)) < 30 * k;
        if (peOriz) p = [Math.min(fx2 + fw2 - 30 * k, Math.max(fx2 + 30 * k, p[0] + (p[0] >= prea[0] ? 130 : -130) * k)), p[1]];
        else p = [p[0], Math.min(fy2 + fh2 - 30 * k, Math.max(fy2 + 30 * k, p[1] + (p[1] >= prea[1] ? 130 : -130) * k))];
      }
      puse.push(p);
      if (!margine(t, s, p)) neincaput.push(s);
    }
    fig.querySelector('.hr-afara').textContent = neincaput.length ? `În afara hărții (săgețile de pe margine): ${neincaput.join(' · ')}` : '';
    const gn = laEcran(el('g', { 'aria-hidden': 'true' }, gSus), [fx + fw - 20 * k, fy + 22 * k]);
    el('path', { d: 'M0 -12 L6 4 L0 0 L-6 4Z', fill: '#a3a3ad' }, gn);
    text(gn, 'N', 0, 20, { anchor: 'middle', fill: '#a3a3ad', size: 14, weight: 700 });
  }

  // ---------- dimensiuni și vedere ----------
  function aplicaCadru() {
    const [fx, fy, fw, fh] = cadru();
    svg.setAttribute('viewBox', `${fx} ${fy} ${fw} ${fh}`);
    svg.style.aspectRatio = `${fw} / ${fh}`;
    masoara(true);
  }
  let latAnt = 0;
  function masoara(fortat) {
    const w = svg.clientWidth || plan.clientWidth;
    if (!w || (!fortat && Math.abs(w - latAnt) < 1)) return;
    latAnt = w;
    k = cadru()[2] / w;
    deseneazaSus();
  }
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => masoara(false)) : null;
  ro?.observe(svg);

  fig.querySelectorAll('.hr-vederi button').forEach((b) => b.addEventListener('click', () => {
    vedere = b.dataset.v;
    fig.querySelectorAll('.hr-vederi button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    ascundeTip();
    aplicaCadru();
  }));

  // ---------- tooltip pe zone (hover și focus) ----------
  function arataTip(z, px, py) {
    const o = z.ocupare;
    tip.innerHTML = `<b>${z.numeAfisat}</b>${o == null ? '<span>Fără date de ocupare</span>' : `<div class="hr-tip-v">${Math.round(o * 100)}%</div><span>ocupare · ${stare(o)}${z === max ? ' · cea mai plină' : ''}</span>`}<br><span>Așezare orientativă</span>`;
    tip.hidden = false;
    const W = plan.clientWidth, H = plan.clientHeight, tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = px + 14, y = py - th - 10;
    if (x + tw > W - 6) x = px - tw - 14;
    if (x < 6) x = 6;
    if (y < 6) y = py + 16;
    if (y + th > H - 6) y = H - th - 6;
    tip.style.left = `${x}px`; tip.style.top = `${y}px`;
  }
  function ascundeTip() { tip.hidden = true; }
  const laPlan = (p) => { // metri → pixeli în .hr-plan
    const [fx, fy] = cadru(); const r = svg.getBoundingClientRect(), rp = plan.getBoundingClientRect();
    return [(p[0] - fx) / k + r.left - rp.left, (p[1] - fy) / k + r.top - rp.top];
  };
  for (const z of zone) {
    z.g.addEventListener('pointermove', (e) => { const rp = plan.getBoundingClientRect(); arataTip(z, e.clientX - rp.left, e.clientY - rp.top); });
    z.g.addEventListener('pointerleave', ascundeTip);
    z.g.addEventListener('focus', () => { const [x, y] = laPlan(z.c); arataTip(z, x, y); });
    z.g.addEventListener('blur', ascundeTip);
  }
  fig.addEventListener('keydown', (e) => { if (e.key === 'Escape') ascundeTip(); });

  aplicaCadru();
  aplicaZone(opt.zone || null);

  return {
    actualizeaza(lista) { aplicaZone(lista); },
  };
}

export default hartaFestival;
