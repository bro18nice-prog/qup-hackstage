// Votul pentru DJ + golden ticket: logica din link.js și o rundă cap-coadă pe serverul local.
// Rulat din smoke.mjs (npm test) sau singur: node tests/dj.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ranked, percents, tally, drawLucky } from '../web/js/encore/link.js';
import { ARTISTS } from '../web/js/config.js';
import { readFileSync } from 'node:fs';
import { MODE, FORCED_LOCAL } from '../web/js/encore/backend.js';

// ---------- configurația: 10–20 piese, cel puțin un partener și unul fără ----------
for (const a of ARTISTS) {
  assert.ok(a.songs.length >= 10 && a.songs.length <= 20, `${a.name}: între 10 și 20 de piese (are ${a.songs.length})`);
  assert.equal(new Set(a.songs).size, a.songs.length, `${a.name}: fără piese dublate`);
  assert.equal(typeof a.partener, 'boolean', `${a.name}: comutatorul partener e true/false`);
}
assert.ok(ARTISTS.some((a) => a.partener) && ARTISTS.some((a) => !a.partener), 'cel puțin un partener și unul fără');

// ---------- clasament, procente, tragere ----------
const st = { id: 'r1', options: ['X', 'Y', 'Z'] };
assert.deepEqual(ranked({ X: 2, Y: 5, Z: 2 }, st).map((r) => r[0]), ['Y', 'X', 'Z'], 'la egalitate rămâne ordinea DJ-ului');
const p = percents([['A', 1], ['B', 1], ['C', 1]], 3);
assert.equal(Object.values(p).reduce((a, b) => a + b, 0), 100, 'procentele dau exact 100');
const votes = [
  { round: 'r1', option: 'Y', device: 'tel-1' }, { round: 'r1', option: 'X', device: 'tel-2' }, { round: 'r1', option: 'Y', device: 'tel-4' },
  { round: 'r1', option: 'Y', device: 'sim-1', sim: true }, { round: 'r1', option: 'Y', device: 'sim-2', sim: true },
];
assert.equal(tally(st, votes).total, 5);
for (let i = 0; i < 20; i++) assert.notEqual(drawLucky(st, votes).device.slice(0, 3), 'sim', 'voturile simulate nu intră la golden ticket');
assert.equal(drawLucky(st, votes, () => 0).device, 'tel-1', 'de preferat dintre cei care au ales primul loc');
assert.equal(drawLucky(st, votes.filter((v) => v.sim)), null, 'fără voturi reale, nu se trage nimeni');
console.log('DJ: logica de clasament și golden ticket e în regulă.');

// ---------- paginile: fără scris sub 14px pe telefon și pe scenă; telefonul fără cod nu arată butoane ----------
assert.equal(FORCED_LOCAL, false, 'fără ?mod=local, modul se alege singur');
assert.ok(['local', 'server', 'supabase'].includes(MODE));
for (const f of ['encore.html', 'scena.html']) {
  const html = readFileSync(new URL(`../web/${f}`, import.meta.url), 'utf8');
  const tiny = [...html.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].filter((m) => +m[1] < 14);
  assert.deepEqual(tiny.map((m) => m[0]), [], `${f}: niciun font-size fix sub 14px`);
}
const ph = readFileSync(new URL('../web/encore.html', import.meta.url), 'utf8');
assert.match(ph, /needScan\(\)/, 'telefonul are ecranul „Scanează codul QR”');
const css = readFileSync(new URL('../web/css/encore.css', import.meta.url), 'utf8');
for (const sel of ['.ph-top', '.opt small', '.ph-foot', '.lights-hint']) {
  const m = css.match(new RegExp(sel.replace('.', '\\.') + '\\s*\\{[^}]*font-size:\\s*(\\d+)px'));
  assert.ok(m && +m[1] >= 14, `encore.css ${sel}: cel puțin 14px`);
}
console.log('DJ: paginile (14px, ecranul fără cod) sunt în regulă.');

// ---------- modul local (taburi): aceeași rundă, cu localStorage în memorie ----------
{
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  globalThis.window = { addEventListener() {} };
  const BC = globalThis.BroadcastChannel; globalThis.BroadcastChannel = undefined; // altfel canalul ține testul pornit
  const { createLocal } = await import('../web/js/encore/link.js');
  for (const art of [ARTISTS.find((x) => x.partener), ARTISTS.find((x) => !x.partener)]) {
    const L = createLocal();
    assert.equal((await L.admin('pregateste', { artist: art.name, artistId: art.id, partener: art.partener, options: art.songs })).ok, true);
    const id = (await L.state()).id;
    const v = (device, option) => L.submit({ voteId: device + option, round: id, option, device, castAt: Date.now() });
    assert.equal((await v('t0', art.songs[0])).ok, false, 'local: înainte de deschidere, refuzat');
    await L.admin('porneste');
    assert.ok((await v('t1', art.songs[3])).ok && (await v('t2', art.songs[3])).ok);
    assert.equal((await v('t1', art.songs[4])).error, 'Ai votat deja.');
    await L.admin('simuleaza', { n: 30 });
    await L.admin('opreste');
    const r = await L.results();
    assert.equal(r.total, 32);
    assert.equal(r.winner, ranked(r.counts, r.state)[0][0]);
    const me = await Promise.all(['t1', 't2'].map((d) => L.luckyMe(d)));
    if (art.partener) assert.equal(me.filter((m) => m.ok).length, 1, 'local: partener → exact un golden ticket');
    else { assert.ok(!r.state.lucky && me.every((m) => !m.ok), 'local: fără partener → niciun golden ticket'); assert.equal((await L.admin('norocos')).ok, false); }
    await L.admin('reset');
  }
  delete globalThis.window; globalThis.BroadcastChannel = BC;
  console.log('DJ: modul local (taburi) e în regulă.');
}

// ---------- rundă cap-coadă pe server/server.mjs ----------
const PORT = 5600 + Math.floor(Math.random() * 300);
const srv = spawn(process.execPath, [fileURLToPath(new URL('../server/server.mjs', import.meta.url))], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'] });
const base = `http://localhost:${PORT}`;
try {
  await new Promise((ok, bad) => { srv.stdout.on('data', (d) => /pornit/.test(d) && ok()); srv.on('exit', () => bad(new Error('serverul s-a oprit'))); setTimeout(() => bad(new Error('serverul n-a pornit')), 8000); });
  const get = (u) => fetch(base + u).then((r) => r.json());
  const post = (u, b) => fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json());
  const admin = (actiune, b = {}) => post('/api/admin/runda', { actiune, ...b });
  const { cod } = await get('/api/qr?zona=sala');
  const { bilet } = await post('/api/ticket', { zona: 'sala', cod });
  assert.ok(bilet, 'biletul de sală');
  const vote = (round, option, device) => post('/api/vote', { voteId: device + '-' + option + '-' + round, round, option, device, ticket: bilet, castAt: Date.now() });

  async function round(artist) {
    assert.equal((await admin('pregateste', { artist: artist.name, artistId: artist.id, partener: artist.partener, options: ['Unu'] })).ok, false, 'o singură piesă e refuzată');
    const r = await admin('pregateste', { artist: artist.name, artistId: artist.id, partener: artist.partener, options: artist.songs });
    assert.ok(r.ok && r.state.phase === 'pregatit' && r.state.options.length === artist.songs.length);
    const id = r.state.id;
    assert.equal((await vote(id, artist.songs[0], 'tel-0')).ok, false, 'înainte de deschidere, votul e refuzat');
    assert.ok((await admin('porneste')).ok);
    assert.equal((await get('/api/results')).state.endsAt, null, 'votul n-are cronometru');
    assert.ok((await vote(id, artist.songs[2], 'tel-1')).ok);
    assert.ok((await vote(id, artist.songs[2], 'tel-2')).ok);
    assert.ok((await vote(id, artist.songs[5], 'tel-3')).ok);
    assert.equal((await vote(id, artist.songs[1], 'tel-1')).error, 'Ai votat deja.');
    assert.ok((await admin('simuleaza', { n: 50 })).ok);
    const closed = await admin('opreste');
    assert.ok(closed.ok && closed.state.phase === 'inchis');
    const res = await get('/api/results');
    assert.equal(res.total, 53);
    assert.equal(res.winner, ranked(res.counts, res.state)[0][0]);
    return { res, id };
  }

  const partner = ARTISTS.find((a) => a.partener), other = ARTISTS.find((a) => !a.partener);
  const a = await round(partner);
  assert.ok(a.res.state.lucky?.code, 'la partener se trage singur golden ticket-ul');
  const mine = await Promise.all(['tel-1', 'tel-2', 'tel-3'].map((d) => post('/api/norocos', { device: d })));
  assert.equal(mine.filter((m) => m.ok).length, 1, 'exact un telefon primește codul');
  assert.equal(mine.find((m) => m.ok).code, a.res.state.lucky.code);
  assert.ok((await admin('norocos')).ok, 'se poate trage din nou');

  const b = await round(other);
  assert.equal(b.res.state.lucky, undefined, 'fără partener: niciun golden ticket');
  assert.equal((await admin('norocos')).ok, false, 'fără partener: tragerea e refuzată');
  assert.equal((await post('/api/norocos', { device: 'tel-1' })).ok, false);
  assert.ok((await admin('reset')).ok);
  console.log(`DJ: rundă pe server cu ${partner.name} (golden ticket) și ${other.name} (fără), în regulă.`);
} finally {
  const gone = new Promise((ok) => srv.once('exit', ok));
  srv.kill();
  await gone;
}
