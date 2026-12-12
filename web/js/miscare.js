// Mișcarea comună a panourilor, după Delfi (ziua-delfi/app/static/app.js): cifrele urcă, cardurile apar pe rând,
// lumina de pe carduri urmărește mouse-ul. Merge cu css/miscare.css.
//
//   import { porneste, urca, seteaza } from './js/miscare.js';
//   porneste();                         // o dată, după primul render: apariții + [data-urca] + lumina de pe .stral
//   seteaza(el, 1234, { zec: 0 });      // la fiecare actualizare: cifra trece lin de la valoarea veche la cea nouă
//   urca(el);                           // cifra din text urcă de la 0 (ex. după ce schimbi fila)
//
// Formatul e românesc: 12.345,6. Textul din jurul cifrei (ex. „%”, „ pers”) rămâne.

const REDUS = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const NUM = /-?\d{1,3}(?:\.\d{3})+(?:,\d+)?|-?\d+(?:,\d+)?/;
const ease = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)); // ca în Delfi: pornește repede, se așază încet
const cadre = new WeakMap(); // un singur rAF pe element: o actualizare nouă o oprește pe cea veche
const valori = new WeakMap(); // ultima valoare țintă, ca seteaza() să pornească de unde a rămas

export function scrie(v, zec = 0, grupat = true) {
  let [i, d] = Math.abs(v).toFixed(zec).split('.');
  if (grupat) i = i.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (v < 0 && Math.abs(v) >= 0.5 * Math.pow(10, -zec) ? '-' : '') + i + (d ? ',' + d : '');
}

function citeste(txt) {
  const m = String(txt).match(NUM);
  if (!m) return null;
  return { m, v: parseFloat(m[0].replace(/\./g, '').replace(',', '.')), zec: (m[0].split(',')[1] || '').length, grupat: m[0].includes('.') || Math.abs(parseFloat(m[0].replace(/\./g, ''))) >= 1000 };
}

function anim(el, de, la, { zec = 0, grupat = true, durata = 700, inainte = '', dupa = '' } = {}) {
  cancelAnimationFrame(cadre.get(el));
  valori.set(el, la);
  const final = inainte + scrie(la, zec, grupat) + dupa;
  if (REDUS() || de === la || !el.isConnected) { el.textContent = final; return; }
  // lățimea fixă cât urcă, ca textul din jur să nu se miște (min-width cere inline-block la un <span>)
  const inline = getComputedStyle(el).display === 'inline';
  if (inline) el.style.display = 'inline-block';
  el.style.minWidth = el.getBoundingClientRect().width + 'px';
  el.textContent = inainte + scrie(de, zec, grupat) + dupa; // fără cadrul cu valoarea finală înainte de pornire
  const t0 = performance.now();
  const pas = (t) => {
    const p = Math.max(0, Math.min(1, (t - t0) / durata)); // rAF poate da un timp puțin înainte de t0
    el.textContent = p < 1 ? inainte + scrie(de + (la - de) * ease(p), zec, grupat) + dupa : final;
    if (p < 1) cadre.set(el, requestAnimationFrame(pas));
    else { el.style.minWidth = ''; if (inline) el.style.display = ''; }
  };
  cadre.set(el, requestAnimationFrame(pas));
}

/** Cifra scrisă deja în el urcă de la 0 până la ea. */
export function urca(el, opt = {}) {
  const c = citeste(el.textContent);
  if (!c) return;
  const txt = el.textContent;
  anim(el, 0, c.v, { zec: c.zec, grupat: c.grupat, inainte: txt.slice(0, c.m.index), dupa: txt.slice(c.m.index + c.m[0].length), ...opt });
}

/** Pune valoarea nouă și o face să treacă lin de la cea veche (prima dată: de la 0). */
export function seteaza(el, valoare, opt = {}) {
  if (!el) return;
  // aceeași țintă cât cifra încă urcă: o lăsăm să termine, nu sare la final
  if (valori.has(el) && valori.get(el) === (Number(valoare) || 0)) return;
  const veche = valori.has(el) ? valori.get(el) : (opt.dinZero === false ? valoare : 0);
  anim(el, veche, Number(valoare) || 0, { durata: valori.has(el) ? 450 : 700, ...opt });
}

// lumina de pe carduri: o singură ascultare pentru toată pagina
let luminaPornita = false;
function lumina() {
  if (luminaPornita) return;
  luminaPornita = true;
  document.addEventListener('pointermove', (e) => {
    const c = e.target.closest && e.target.closest('.stral');
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty('--mx', e.clientX - r.left + 'px');
    c.style.setProperty('--my', e.clientY - r.top + 'px');
  }, { passive: true });
}

/** Pornește aparițiile pe rând (.mx-apare), cifrele [data-urca] și lumina de pe .stral. Se poate chema din nou după un render nou. */
export function porneste(rad = document) {
  lumina();
  const html = document.documentElement;
  const noi = [...rad.querySelectorAll('.mx-apare:not(.vazut)')];
  const cifre = [...rad.querySelectorAll('[data-urca]:not([data-urcat])')];
  cifre.forEach((el) => el.setAttribute('data-urcat', ''));
  if (REDUS() || !('IntersectionObserver' in window)) { noi.forEach((el) => el.classList.add('vazut')); return; }
  html.classList.add('mx-anim');
  // ce e deja sub marginea ecranului la deschidere apare direct, fără așteptare la derulare
  const sub = (el) => el.getBoundingClientRect().top > innerHeight;
  noi.filter(sub).forEach((el) => el.classList.add('vazut'));
  const pornesteCifre = (el) => cifre.filter((c) => !c._mx && (el === null || el.contains(c))).forEach((c) => { c._mx = 1; urca(c); });
  const io = new IntersectionObserver((intrari) => {
    let k = 0;
    for (const e of intrari) {
      if (!e.isIntersecting) continue;
      e.target.style.setProperty('--d', Math.min(k++, 6) * 50 + 'ms');
      e.target.classList.add('vazut');
      io.unobserve(e.target);
      pornesteCifre(e.target);
    }
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.08 });
  noi.filter((el) => !el.classList.contains('vazut')).forEach((el) => io.observe(el));
  // cifrele care nu stau într-un card care apare pornesc imediat
  cifre.filter((c) => !c.closest('.mx-apare:not(.vazut)')).forEach((c) => { c._mx = 1; urca(c); });
}
