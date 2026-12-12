// Harta reală a locului Beach, Please! 2026 (NIBIRU, Costinești), date OpenStreetMap salvate în web/data/harta-bp-2026.json.
// Verifică: JSON-ul are contur, intrări și parcări reale (cu ID OSM), atribuirea ODbL, iar zonele festivalului
// au poligoane valide (≥ 3 colțuri, fără autointersecții, arie > 0, în interiorul conturului) și ID-urile din config.js.
// Rulare: node tests/harta.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ZONES } from '../web/js/config.js';

const j = JSON.parse(readFileSync(new URL('../web/data/harta-bp-2026.json', import.meta.url), 'utf8'));

const isPt = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const area = (pol) => pol.reduce((s, a, i) => { const b = pol[(i + 1) % pol.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
const inside = ([x, y], pol) => {
  let c = false;
  for (let i = 0, k = pol.length - 1; i < pol.length; k = i++) {
    const [xi, yi] = pol[i], [xk, yk] = pol[k];
    if ((yi > y) !== (yk > y) && x < (xk - xi) * (y - yi) / (yk - yi) + xi) c = !c;
  }
  return c;
};
const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const segX = (a, b, c, d) => cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
const simple = (pol) => {
  const n = pol.length;
  for (let i = 0; i < n; i++) for (let k = i + 2; k < n; k++) {
    if (i === 0 && k === n - 1) continue; // laturi vecine prin închidere
    if (segX(pol[i], pol[(i + 1) % n], pol[k], pol[(k + 1) % n])) return false;
  }
  return true;
};
const validPoly = (pol, cine) => {
  assert.ok(Array.isArray(pol) && pol.length >= 3, `${cine}: cel puțin 3 colțuri`);
  assert.ok(pol.every(isPt), `${cine}: colțuri numerice [x, y]`);
  assert.ok(Math.abs(area(pol)) > 1, `${cine}: arie > 0`);
  assert.ok(simple(pol), `${cine}: laturile nu se intersectează`);
};

// 1) Sursa și atribuirea
assert.match(j.licenta, /© OpenStreetMap contributors \(ODbL\)/);
assert.match(j.sursa, /Overpass/);
assert.ok(j.osm_la, 'data extragerii din OSM');

// 2) Conturul locului (way-ul real „Nibiru”)
assert.match(j.contur.osm, /^way\/\d+$/);
validPoly(j.contur.puncte, 'contur');
assert.ok(Math.abs(area(j.contur.puncte)) > 100_000, 'conturul are peste 10 ha');

// 3) Intrări, parcări, transport (date reale, cu ID OSM)
assert.ok(j.intrari.length >= 1, 'are intrări');
for (const e of j.intrari) {
  assert.match(e.osm, /^node\/\d+$/); assert.ok(isPt(e.p)); assert.ok(e.nume);
  const lang = j.contur.puncte.some(([x, y]) => Math.hypot(x - e.p[0], y - e.p[1]) < 40);
  assert.ok(lang, `intrarea ${e.nume} e pe conturul locului`);
}
assert.ok(j.parcari.length >= 1, 'are parcări');
for (const p of j.parcari) { assert.match(p.osm, /^(way|relation)\/\d+$/); validPoly(p.poligon, `parcarea ${p.osm}`); }
assert.ok(j.parcari.some((p) => /nibiru/i.test(p.operator || '')), 'parcarea Nibiru');
assert.ok(j.drumuri.length > 10 && j.drumuri.every((d) => d.linie.length >= 2 && d.linie.every(isPt)), 'drumuri');
assert.ok(Array.isArray(j.statii_autobuz) && Array.isArray(j.prim_ajutor), 'chei pentru stații și prim ajutor');
assert.ok(j.transport.some((t) => t.tip === 'gară'), 'gara din apropiere');
assert.ok(j.coasta.length >= 1, 'linia de coastă');

// 4) Cadrele de vizualizare
for (const k of ['festival', 'imprejurimi']) {
  const c = j.cadre[k];
  assert.ok(c.length === 4 && c.every(Number.isFinite) && c[2] > 0 && c[3] > 0, `cadrul ${k}`);
}

// 5) Zonele festivalului: poligoane valide, în interiorul conturului, fără suprapuneri, ID-uri din config.js
const zone = j.zone_festival.zone;
assert.deepEqual(zone.map((z) => z.id).sort(), ['bar', 'ent', 'food', 'main', 's2']);
for (const z of zone) {
  assert.ok(ZONES[z.id], `zona ${z.id} există în config.js`);
  validPoly(z.poligon, `zona ${z.id}`);
  for (const p of z.poligon) assert.ok(inside(p, j.contur.puncte), `zona ${z.id}: colțul ${p} e în contur`);
}
for (let a = 0; a < zone.length; a++) for (let b = a + 1; b < zone.length; b++) {
  const A = zone[a].poligon, B = zone[b].poligon;
  const over = A.some((p) => inside(p, B)) || B.some((p) => inside(p, A));
  assert.ok(!over, `zonele ${zone[a].id} și ${zone[b].id} nu se suprapun`);
}

// 6) Fișierul rămâne mic (se încarcă în panou fără rețea grea)
assert.ok(JSON.stringify(j).length < 120_000, 'JSON sub 120 KB');

console.log(`harta: OK — contur ${j.contur.puncte.length} colțuri, ${j.intrari.length} intrări, ${j.parcari.length} parcări, ${j.statii_autobuz.length} stații autobuz, ${j.drumuri.length} drumuri, ${zone.length} zone`);
