// Testul modulului de vreme (fără rețea): forma rezultatului din rezerva JSON + regulile de alertă.
// Rulează: node tests/vreme.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { vremeFestival, alertaDin, ZILE_FESTIVAL, ORE_SEARA } from '../web/js/panou/vreme.js';

const rezerva = JSON.parse(readFileSync(new URL('../web/data/vreme-bp-2026.json', import.meta.url), 'utf8'));
const faraRetea = () => { throw new Error('testul nu are voie să folosească rețeaua'); };
let n = 0;
const ok = (msg) => { n++; console.log('ok', n, msg); };

// 1. Forma rezultatului, din rezervă
const r = await vremeFestival({ offline: true, rezerva, fetch: faraRetea });
assert.equal(r.sursa, 'rezervă offline');
assert.equal(typeof r.loc.nume, 'string');
assert.ok(Number.isFinite(r.loc.lat) && Number.isFinite(r.loc.lon));
assert.equal(r.zile.length, 5);
assert.deepEqual(r.zile.map((z) => z.data), ZILE_FESTIVAL);
for (const z of r.zile) {
  for (const k of ['tmax', 'tmin', 'ploaie_mm', 'vant_kmh']) assert.ok(Number.isFinite(z[k]), `${z.data}.${k}`);
  assert.ok(z.uv === null || Number.isFinite(z.uv), `${z.data}.uv`);
  assert.ok(z.tmax >= z.tmin, `${z.data}: tmax >= tmin`);
}
assert.deepEqual(r.ore.map((o) => o.ora), ORE_SEARA);
for (const o of r.ore) {
  for (const k of ['temp', 'umiditate', 'aparenta']) assert.ok(Number.isFinite(o[k]), `${o.ora}.${k}`);
}
assert.ok(r.alerta === null || (['galben', 'portocaliu', 'rosu'].includes(r.alerta.nivel) && r.alerta.text));
ok('forma rezultatului din rezerva offline');

// 2. Ziua aleasă: index sau dată
const r3 = await vremeFestival({ offline: true, rezerva, zi: 2 });
assert.equal(r3.zi, '2026-07-10');
const r3b = await vremeFestival({ offline: true, rezerva, zi: '2026-07-10' });
assert.deepEqual(r3b.ore, r3.ore);
assert.notDeepEqual(r3.ore, r.ore);
ok('opt.zi alege seara potrivită');

// 3. Rețeaua picată → rezerva (fetch care aruncă pentru Open-Meteo)
const picat = async (url) => {
  if (String(url).includes('open-meteo')) throw new Error('fără rețea');
  throw new Error('nu trebuia citit fișierul, rezerva e dată');
};
const rp = await vremeFestival({ rezerva, fetch: picat, timeoutMs: 50 });
assert.equal(rp.sursa, 'rezervă offline');
ok('fără rețea cade pe rezervă');

// 4. Datele reale salvate: 8 iulie 2026 a fost cald (33 °C resimțite) → galben
assert.equal(r.alerta?.nivel, 'galben');
ok('alerta reală din 8 iulie e galbenă');

// 5. Regulile de alertă
const zi = (x = {}) => ({ data: '2026-07-08', tmax: 25, tmin: 18, ploaie_mm: 0, vant_kmh: 10, uv: 5, aparenta_max: 25, ...x });
const ora = (aparenta) => [{ ora: '18:00', temp: 25, umiditate: 50, aparenta }];
assert.equal(alertaDin(zi(), ora(25)), null);
assert.equal(alertaDin(zi({ aparenta_max: 31.9 }), ora(25)), null);
assert.equal(alertaDin(zi({ aparenta_max: 32 })).nivel, 'galben');
assert.match(alertaDin(zi({ aparenta_max: 32 })).text, /apă gratuită \+ umbră/);
assert.equal(alertaDin(zi(), ora(33)).nivel, 'galben', 'seara caldă contează');
assert.equal(alertaDin(zi({ aparenta_max: 35 })).nivel, 'portocaliu');
assert.equal(alertaDin(zi({ aparenta_max: 40 })).nivel, 'rosu');
assert.equal(alertaDin(zi({ uv: 8 })).nivel, 'galben');
assert.equal(alertaDin(zi({ uv: 11 })).nivel, 'portocaliu');
assert.equal(alertaDin(zi({ uv: null })), null);
assert.equal(alertaDin(zi({ vant_kmh: 55 })).nivel, 'galben');
assert.equal(alertaDin(zi({ ploaie_mm: 30 })).nivel, 'portocaliu');
const mixt = alertaDin(zi({ aparenta_max: 33, uv: 11 }));
assert.equal(mixt.nivel, 'portocaliu', 'cel mai mare nivel câștigă');
assert.match(mixt.text, /UV/);
assert.match(mixt.text, /33 °C/);
assert.equal(alertaDin(null), null);
ok('regulile de alertă');

console.log(`vreme: ${n} verificări trecute`);
