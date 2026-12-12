// Votul pentru DJ (fără premiu, fără tragere la sorți): logica din link.js și o rundă cap-coadă pe serverul local.
// Rulat din smoke.mjs (npm test) sau singur: node tests/dj.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as LINK from '../web/js/encore/link.js';
import { ARTISTS } from '../web/js/config.js';
import { readFileSync } from 'node:fs';
import { MODE, FORCED_LOCAL } from '../web/js/encore/backend.js';

const { ranked, percents, tally } = LINK;
// Premiul de la vot (un votant tras la întâmplare) a fost scos de tot. Cuvintele lui, scrise așa ca să nu apară în căutări:
const PREMIU = /g[o]lden|l[u]cky|norocos/i;

// ---------- configurația: 10–20 piese, fără comutatorul de artist partener ----------
for (const a of ARTISTS) {
  assert.ok(a.songs.length >= 10 && a.songs.length <= 20, `${a.name}: între 10 și 20 de piese (are ${a.songs.length})`);
  assert.equal(new Set(a.songs).size, a.songs.length, `${a.name}: fără piese dublate`);
  assert.ok(!('partener' in a), `${a.name}: fără comutatorul partener`);
}
assert.deepEqual(Object.keys(LINK).filter((k) => /draw|noroc|l[u]cky/i.test(k)), [], 'link.js nu mai trage pe nimeni la sorți');

// ---------- clasament, procente ----------
const st = { id: 'r1', options: ['X', 'Y', 'Z'] };
assert.deepEqual(ranked({ X: 2, Y: 5, Z: 2 }, st).map((r) => r[0]), ['Y', 'X', 'Z'], 'la egalitate rămâne ordinea DJ-ului');
const p = percents([['A', 1], ['B', 1], ['C', 1]], 3);
assert.equal(Object.values(p).reduce((a, b) => a + b, 0), 100, 'procentele dau exact 100');
const votes = [
  { round: 'r1', option: 'Y', device: 'tel-1' }, { round: 'r1', option: 'X', device: 'tel-2' }, { round: 'r1', option: 'Y', device: 'tel-4' },
  { round: 'r1', option: 'Y', device: 'sim-1', sim: true }, { round: 'r1', option: 'Y', device: 'sim-2', sim: true },
];
assert.equal(tally(st, votes).total, 5);
assert.deepEqual(tally(st, votes).counts, { X: 1, Y: 4, Z: 0 });
console.log('DJ: logica de clasament e în regulă.');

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
// Nicio urmă a premiului în paginile votului, în serverul local și în SQL (acolo doar ștergerea funcției vechi).
for (const f of ['web/encore.html', 'web/scena.html', 'web/artist.html', 'web/echipa.html', 'web/demo.html', 'web/start.html', 'web/slides.html', 'web/js/encore/link.js', 'web/js/config.js', 'server/server.mjs', 'shared/contract.md']) {
  const txt = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.equal(txt.match(PREMIU)?.[0], undefined, `${f}: fără premiul de la vot`);
}
const sql = readFileSync(new URL('../supabase/qup.sql', import.meta.url), 'utf8').split('\n').filter((l) => PREMIU.test(l));
assert.ok(sql.every((l) => /^drop function if exists /.test(l)), 'qup.sql: doar ștergerea funcției vechi');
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
  for (const art of ARTISTS.slice(0, 2)) {
    const L = createLocal();
    assert.equal((await L.admin('pregateste', { artist: art.name, artistId: art.id, partener: true, options: art.songs })).ok, true);
    assert.ok(!('partener' in (await L.state())), 'local: runda nu mai ține minte „partener”');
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
    assert.deepEqual(Object.keys(r.state).sort(), ['artist', 'artistId', 'endsAt', 'id', 'kind', 'options', 'phase', 'startedAt'], 'local: la start nu se adaugă niciun cod');
    assert.ok(Object.keys(L).every((k) => !PREMIU.test(k)), 'local: telefonul nu mai are pe cine întreba „eu sunt?”');
    assert.equal((await L.admin('norocos')).ok, false, 'local: comanda veche de tragere e necunoscută');
    await L.admin('reset');
  }
  // Coada telefonului: trimiteri pornite deodată (online + revenire în pagină + reîncercare) trimit votul o singură dată,
  // iar un vot fără semnal rămâne în coadă și pleacă la revenire.
  {
    globalThis.document = { addEventListener() {}, hidden: false };
    const { createOutbox } = await import('../web/js/encore/link.js');
    let calls = 0, online = false;
    const seen = [];
    const fake = { submit: async (v) => { calls++; await new Promise((r) => setTimeout(r, 5)); return online ? { ok: true } : { ok: false, final: false }; } };
    const SI = globalThis.setInterval; globalThis.setInterval = () => 0; // reîncercarea periodică ar ține testul pornit
    const ob = createOutbox(fake, (u) => u.status && seen.push(u.status));
    globalThis.setInterval = SI;
    const { sent } = ob.cast('r1', 'X', null);
    await sent;
    assert.equal(ob.pending(), 1, 'fără semnal: votul rămâne pe telefon');
    online = true; calls = 0;
    await Promise.all([ob.flush(), ob.flush(), ob.flush()]);
    assert.equal(calls, 1, 'trei trimiteri deodată = un singur vot trimis');
    assert.equal(ob.pending(), 0);
    assert.ok(seen.includes('trimis'));
    delete globalThis.document;
  }
  // Cereri de rezultate: cel mult una pe drum + una la rând; răspunsurile vin în ordine.
  {
    const { coalesce } = await import('../web/js/encore/link.js');
    let n = 0, live = 0, maxLive = 0;
    const slow = coalesce(async () => { live++; maxLive = Math.max(maxLive, live); const k = ++n; await new Promise((r) => setTimeout(r, 10)); live--; return k; });
    const got = await Promise.all([slow(), slow(), slow(), slow()]);
    assert.equal(maxLive, 1, 'niciodată două cereri deodată');
    assert.deepEqual(got, [1, 2, 2, 2], 'cererile cerute în timpul uneia primesc răspunsul următor, nu unul vechi');
  }
  delete globalThis.window; globalThis.BroadcastChannel = BC;
  console.log('DJ: modul local (taburi), coada telefonului și cererile fără suprapunere sunt în regulă.');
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
    assert.equal((await admin('pregateste', { artist: artist.name, artistId: artist.id, options: ['Unu'] })).ok, false, 'o singură piesă e refuzată');
    const r = await admin('pregateste', { artist: artist.name, artistId: artist.id, partener: true, options: artist.songs });
    assert.ok(!('partener' in r.state), 'serverul nu mai ține minte „partener”');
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

  for (const artist of ARTISTS.slice(0, 2)) {
    const { res } = await round(artist);
    assert.deepEqual(Object.keys(res.state).sort(), ['artist', 'artistId', 'endsAt', 'id', 'kind', 'options', 'phase', 'startedAt'], 'la start nu se trage niciun cod');
    assert.equal((await admin('norocos')).ok, false, 'comanda veche de tragere e necunoscută');
    const old = await fetch(base + '/api/norocos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device: 'tel-1' }) });
    assert.equal(old.status, 404, 'adresa veche „eu sunt?” nu mai există');
  }
  assert.ok((await admin('reset')).ok);
  console.log(`DJ: rundă pe server cu ${ARTISTS[0].name} și ${ARTISTS[1].name}, fără premiu și fără tragere, în regulă.`);
} finally {
  const gone = new Promise((ok) => srv.once('exit', ok));
  srv.kill();
  await gone;
}
