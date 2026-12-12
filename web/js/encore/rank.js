// Clasamentul animat, folosit de ecranul de scenă, panoul DJ-ului și telefon.
// Rândurile sunt păstrate (cheie = numele piesei), nu redesenate: bara crește lin (transform: scaleX),
// iar o piesă care urcă sau coboară alunecă la noul loc (FLIP, doar transform). Dacă vin voturi noi
// în mijlocul unei mișcări, rândul pleacă din locul în care se vede acum, fără salt.
const reduce = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOVE_MS = 520, EASE = 'cubic-bezier(.22, 1, .36, 1)';

// items: [{ key, pct (0–100), cls, html }] în ordinea clasamentului. html = conținutul rândului (fără bară).
export function syncRank(box, items, { tag = 'li' } = {}) {
  // Aceleași date = nimic de făcut (paginile reîmprospătează des; o mișcare în curs nu se repornește).
  const sig = JSON.stringify(items);
  if (box._rkSig === sig) return;
  box._rkSig = sig;
  const motion = !reduce();
  const old = new Map();
  for (const el of box.children) if (el.dataset.k != null) old.set(el.dataset.k, el);
  // Unde se văd acum rândurile (cu tot cu o mișcare neterminată).
  const before = new Map();
  if (motion) for (const [k, el] of old) before.set(k, el.getBoundingClientRect().top);

  const keep = new Set();
  let prev = null;
  for (const it of items) {
    let el = old.get(it.key), fresh = false;
    if (!el) {
      el = document.createElement(tag); el.dataset.k = it.key; fresh = true;
      el.innerHTML = '<i class="bar" aria-hidden="true"></i><span class="rk-c"></span>';
      const b0 = el.querySelector('.bar'); b0.style.transform = 'scaleX(0)'; b0._go = false;
    }
    keep.add(it.key);
    const cls = 'rk ' + (it.cls || '');
    if (el.className !== cls) el.className = cls;
    const c = el.querySelector('.rk-c');
    if (c.innerHTML !== it.html) c.innerHTML = it.html;
    // Elementul e pus la locul lui doar dacă nu e deja acolo (altfel s-ar reporni tranziția).
    const want = prev ? prev.nextSibling : box.firstChild;
    if (want !== el) box.insertBefore(el, want);
    prev = el;
    const bar = el.querySelector('.bar'), s = `scaleX(${Math.max(0, Math.min(100, it.pct)) / 100})`;
    bar._want = s; // ultima valoare cerută (un cadru întârziat nu pune o valoare veche)
    if (fresh && motion) { el.classList.add('rk-in'); requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transform = bar._want; bar._go = true; })); }
    else if ((!fresh && bar._go !== false) || !motion) { if (bar.style.transform !== s) bar.style.transform = s; }
  }
  // Ce nu mai e în listă: dispare (ex. o piesă iese din primele 6).
  for (const [k, el] of old) if (!keep.has(k)) el.remove();
  for (const el of [...box.children]) if (el.dataset.k == null) el.remove();

  if (!motion) return;
  for (const [k, top] of before) {
    const el = old.get(k);
    if (!keep.has(k)) continue;
    el.style.transition = 'none'; el.style.transform = '';
    const dy = top - el.getBoundingClientRect().top;
    if (Math.abs(dy) < 1) continue;
    el.style.transform = `translateY(${dy}px)`;
    el.getBoundingClientRect(); // aplică poziția veche, apoi pornește spre cea nouă
    el.style.transition = `transform ${MOVE_MS}ms ${EASE}`;
    el.style.transform = '';
  }
}
