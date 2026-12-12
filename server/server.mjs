// Serverul comun QUP (contractul din shared/contract.md). Fără pachete, fără bază de date: totul în memorie.
// Servește și paginile din web/, ca telefoanele din sală să deschidă http://IP-laptop:5173.
// Pornire: node server/server.mjs   (sau: npm run server)
// Setări (opționale): PORT=5173 · QUP_ADMIN_KEY=... (altfel se generează una) · QUP_SECRET=... (semnătura codurilor)
import http from 'node:http';
import crypto from 'node:crypto';
import os from 'node:os';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
const PORT = +process.env.PORT || 5173;
// Secretul rămâne același la repornire (fișier ignorat de git), ca biletele de pe telefoane să rămână valabile.
const SECRET_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '.qup-secret');
const SECRET = process.env.QUP_SECRET || (() => {
  try { return fsSync.readFileSync(SECRET_FILE, 'utf8').trim(); } catch { const s = crypto.randomBytes(32).toString('hex'); try { fsSync.writeFileSync(SECRET_FILE, s); } catch { } return s; }
})();
const ADMIN_KEY = process.env.QUP_ADMIN_KEY || crypto.randomBytes(4).toString('hex');
const LATE_GRACE = 120_000;      // un vot dat la timp, ajuns mai târziu (fără semnal)
const QR_WINDOW = 30_000;        // codul de pe ecran se schimbă la 30 s
const QR_VALID_WINDOWS = 3;      // codul e primit încă 2 ferestre (până la 90 s)
const TICKET_TTL = 3 * 3600_000; // biletul de sală ține 3 ore
const MAX_VOTES_PER_IP = 30;     // pe rundă; un hotspot dă câte o adresă fiecărui telefon

// ---------- adresele laptopului în rețea (pentru codul QR și pentru „e cerere de pe laptop”) ----------
const lanAddrs = () => Object.values(os.networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);
const ownAddrs = () => new Set(['127.0.0.1', '::1', ...lanAddrs()]);
const clientIp = (req) => (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
// Comenzile (runda, agentul, cozile) vin de pe laptop sau cu cheia de admin.
const isAdmin = (req) => ownAddrs().has(clientIp(req)) || req.headers['x-admin-key'] === ADMIN_KEY;
function publicBase(req) {
  const host = req.headers.host || `localhost:${PORT}`;
  if (process.env.QUP_ADRESA) return process.env.QUP_ADRESA.replace(/\/$/, '');
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host)) return `http://${host}`;
  // Preferăm rețeaua Wi-Fi/hotspot (192.168.x / 10.x) în locul plăcilor virtuale (172.x de la WSL/Hyper-V).
  const ips = lanAddrs(), ip = ips.find((a) => /^(192\.168|10)\./.test(a)) || ips[0];
  return ip ? `http://${ip}:${PORT}` : `http://${host}`;
}

// ---------- semnături ----------
const sign = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('hex');
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const cleanZone = (z) => String(z || 'sala').replace(/[^a-z0-9_-]/gi, '').slice(0, 20) || 'sala';
const qrCode = (zona, w) => sign(`qr|${zona}|${w}`).slice(0, 10);
const qrValid = (zona, cod) => { const w = Math.floor(Date.now() / QR_WINDOW); for (let k = 0; k < QR_VALID_WINDOWS; k++) if (same(cod, qrCode(zona, w - k))) return true; return false; };
const makeTicket = (zona) => { const t = Date.now(); return `${zona}.${t}.${sign(`bilet|${zona}|${t}`).slice(0, 24)}`; };
function ticketValid(b) {
  const [zona, t, s] = String(b || '').split('.');
  return !!(zona && t && s) && Date.now() - +t < TICKET_TTL && same(s, sign(`bilet|${zona}|${t}`).slice(0, 24));
}

// ---------- starea în memorie ----------
let round = null;                 // runda de encore (forma din contract)
let votes = new Map();            // voteId -> vot
let byDevice = new Map();         // `${round}|${device}` -> voteId
let perIp = new Map();            // `${round}|${ip}` -> număr
const events = [];                // ultimele evenimente (energie, intrări, …)
let agent = null;                 // instantaneul agentului, trimis de panou
const decisions = [];             // deciziile de pe telefoane: { seq, id, decizie, motiv, la }
let decSeq = 0;
let queues = null;                // cozile pentru ecranele de zonă
let lucky = null;                 // lucky winner: { round, device, code } (doar pe server)

const uuid = () => crypto.randomUUID();
const phaseOf = (s, now = Date.now()) => (!s ? 'gol' : s.phase === 'vot' && s.endsAt && now >= s.endsAt ? 'inchis' : s.phase);
function tally() {
  const counts = Object.fromEntries((round?.options || []).map((o) => [o, 0]));
  let total = 0;
  for (const v of votes.values()) if (round && v.round === round.id && v.option in counts) { counts[v.option]++; total++; }
  return { counts, total };
}
function results() {
  const { counts, total } = tally();
  const out = { state: round, counts, total };
  // La egalitate de voturi decid aplauzele (duelul de la energometru), apoi ordinea din listă.
  if (round?.phase === 'dezvaluit') { const aw = round.applause?.winner; out.winner = Object.entries(counts).sort((a, b) => b[1] - a[1] || (b[0] === aw) - (a[0] === aw))[0]?.[0]; }
  return out;
}

// ---------- SSE ----------
const clients = new Set();
function emit(type, data) {
  const msg = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) res.write(msg);
}
let totalTimer = null;
const emitTotal = () => { if (!totalTimer) totalTimer = setTimeout(() => { totalTimer = null; emit('total', { total: tally().total }); }, 300); };
setInterval(() => emit('puls', { now: Date.now() }), 15_000);

// ---------- runda ----------
function admin(a, p) {
  const now = Date.now();
  if (a === 'pregateste') {
    if (!Array.isArray(p.options) || p.options.length < 2 || p.options.length > 6) return { ok: false, error: 'Alege între 2 și 6 piese.' };
    round = {
      id: uuid(), kind: p.kind === 'planB' ? 'planB' : 'encore', title: String(p.title || '').slice(0, 120), artist: String(p.artist || '').slice(0, 80),
      options: p.options.map((o) => String(o).slice(0, 80)), reasons: p.reasons && typeof p.reasons === 'object' ? p.reasons : {},
      sponsor: p.sponsor == null ? 'Sponsor demo' : String(p.sponsor).slice(0, 60), phase: 'pregatit', seconds: Math.min(120, Math.max(5, +p.seconds || 20)),
    };
  } else if (a === 'reset') {
    round = null; votes = new Map(); byDevice = new Map(); perIp = new Map();
    emit('stare', results()); return { ok: true };
  } else if (!round) {
    return { ok: false, error: 'Nu e nicio rundă pregătită.' };
  } else if (a === 'porneste') {
    const sec = Math.min(120, Math.max(5, +p.seconds || round.seconds));
    round = { ...round, phase: 'vot', startedAt: now, endsAt: now + sec * 1000, lights: null };
  } else if (a === 'opreste') {
    round = { ...round, phase: 'inchis', endsAt: Math.min(round.endsAt || now, now) };
  } else if (a === 'dezvaluie') {
    round = { ...round, phase: 'dezvaluit', revealAt: now + 3500, lights: { pattern: 'win', startAt: now + 3500 + 4000 } };
    emit('dezvaluire', results());
  } else if (a === 'lumini') {
    round = { ...round, lights: { pattern: ['win', 'pulse', 'val'].includes(p.pattern) ? p.pattern : 'pulse', startAt: now + 4000 } };
    emit('lumini', round.lights);
  } else if (a === 'simuleaza') {
    const w = round.options.map((_, i) => 1 / (i + 1.4)), sum = w.reduce((x, y) => x + y, 0);
    for (let i = 0; i < Math.min(5000, +p.n || 200); i++) {
      let r = Math.random() * sum, k = 0;
      while (r > w[k]) r -= w[k++];
      const id = uuid();
      votes.set(id, { voteId: id, round: round.id, option: round.options[k], device: 'sim-' + id, castAt: now, sim: true });
    }
    emitTotal();
  } else if (a === 'duel') {
    if (p.piesa == null) round = { ...round, duel: null };
    else if (!round.options.includes(p.piesa)) return { ok: false, error: 'Piesa nu e în rundă.' };
    else round = { ...round, duel: { piesa: p.piesa, startAt: now, endsAt: now + 1000 * Math.min(20, Math.max(3, +p.secunde || 8)) } };
  } else if (a === 'aplauze') {
    if (!round.options.includes(p.piesa)) return { ok: false, error: 'Piesa nu e în rundă.' };
    round = { ...round, duel: null, applause: { winner: p.piesa, scores: p.scores && typeof p.scores === 'object' ? p.scores : {} } };
  } else if (a === 'norocos') {
    // Un om care a votat de pe telefon (nu simulat), de preferat dintre cei care au ales câștigătoarea.
    const real = [...votes.values()].filter((v) => v.round === round.id && !v.sim);
    if (!real.length) return { ok: false, error: 'Nimeni n-a votat încă de pe telefon.' };
    const win = results().winner, pool = real.some((v) => v.option === win) ? real.filter((v) => v.option === win) : real;
    const pick = pool[crypto.randomInt(pool.length)];
    lucky = { round: round.id, device: pick.device, code: String(crypto.randomInt(1000, 10000)) };
    round = { ...round, lucky: { code: lucky.code, at: now } };
  } else {
    return { ok: false, error: 'Comandă necunoscută.' };
  }
  emit('stare', results());
  return { ok: true, state: round };
}

function vote(v, ip) {
  const now = Date.now();
  if (!v || typeof v.voteId !== 'string' || v.voteId.length > 80) return { ok: false, error: 'Vot greșit.' };
  if (votes.has(v.voteId)) return { ok: true };                         // același vot retrimis: numărat o dată
  if (!round || v.round !== round.id) return { ok: false, error: 'Runda s-a schimbat.' };
  if (!round.options.includes(v.option)) return { ok: false, error: 'Opțiune necunoscută.' };
  if (!ticketValid(v.ticket)) return { ok: false, error: 'Scanează codul de pe ecran ca să votezi.' };
  if (!round.startedAt || now < round.startedAt) return { ok: false, error: 'Votul nu începuse.' };
  // Ora votului: cea a serverului când ajunge; doar un vot întârziat (fără semnal) se judecă după ora lui.
  const late = now > round.endsAt + 2000;
  if (late && (now > round.endsAt + LATE_GRACE || !(+v.castAt <= round.endsAt + 1000))) return { ok: false, error: 'Votul s-a închis.' };
  const dev = `${round.id}|${String(v.device || '').slice(0, 80)}`;
  if (!v.device || byDevice.has(dev)) return { ok: false, error: 'Ai votat deja.' };
  const ipKey = `${round.id}|${ip}`;
  if ((perIp.get(ipKey) || 0) >= MAX_VOTES_PER_IP) return { ok: false, error: 'Prea multe voturi din aceeași rețea.' };
  votes.set(v.voteId, { voteId: v.voteId, round: round.id, option: v.option, device: v.device, castAt: +v.castAt || now, at: now });
  byDevice.set(dev, v.voteId); perIp.set(ipKey, (perIp.get(ipKey) || 0) + 1);
  emitTotal();
  return { ok: true };
}

// ---------- HTTP ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.txt': 'text/plain; charset=utf-8' };
const json = (res, code, body, extra = {}) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra }); res.end(JSON.stringify(body)); };
async function readBody(req, max = 256_000) {
  let raw = '';
  for await (const c of req) { raw += c; if (raw.length > max) throw Object.assign(new Error('prea mare'), { code: 413 }); }
  try { return raw ? JSON.parse(raw) : {}; } catch { throw Object.assign(new Error('JSON greșit'), { code: 400 }); }
}

async function serveStatic(req, res, pathname) {
  // Paginile citesc de aici dacă sunt servite de server (mod server); cu py -m http.server rămâne fișierul gol (mod local).
  if (pathname === '/js/encore/env.js') { res.writeHead(200, { 'content-type': MIME['.js'], 'cache-control': 'no-store' }); return res.end('export const SERVER = location.origin;\n'); }
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return json(res, 400, { error: 'cale greșită' }); }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(ROOT, '.' + rel);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return json(res, 403, { error: 'interzis' });
  try {
    const data = await fs.readFile(file);
    // no-cache: după fiecare modificare, telefoanele și proiectorul iau fișierul nou (fără Ctrl+F5).
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch { json(res, 404, { error: 'nu există' }); }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname, m = req.method;
  try {
    if (!p.startsWith('/api/')) return m === 'GET' || m === 'HEAD' ? serveStatic(req, res, p) : json(res, 405, { error: 'metodă' });

    if (m === 'GET' && p === '/api/time') return json(res, 200, { now: Date.now() });
    if (m === 'GET' && p === '/api/results') return json(res, 200, results(), { 'cache-control': 'max-age=1' });
    if (m === 'GET' && p === '/api/qr') {
      const zona = cleanZone(url.searchParams.get('zona'));
      return json(res, 200, { cod: qrCode(zona, Math.floor(Date.now() / QR_WINDOW)), adresa: publicBase(req), schimbaLa: (Math.floor(Date.now() / QR_WINDOW) + 1) * QR_WINDOW });
    }
    if (m === 'POST' && p === '/api/ticket') {
      const b = await readBody(req, 2000), zona = cleanZone(b.zona);
      if (!qrValid(zona, String(b.cod || ''))) return json(res, 200, { ok: false, error: 'Codul a expirat. Scanează din nou codul de pe ecran.' });
      return json(res, 200, { ok: true, bilet: makeTicket(zona) });
    }
    if (m === 'POST' && p === '/api/vote') return json(res, 200, vote(await readBody(req, 4000), clientIp(req)));
    if (m === 'GET' && p === '/api/stream') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write(`retry: 2000\nevent: stare\ndata: ${JSON.stringify(results())}\n\n`);
      clients.add(res); req.on('close', () => clients.delete(res));
      return;
    }
    if (m === 'POST' && p === '/api/admin/runda') {
      if (!isAdmin(req)) return json(res, 403, { ok: false, error: 'Cheia de admin lipsește sau e greșită.' });
      const b = await readBody(req, 20_000);
      return json(res, 200, admin(String(b.actiune || ''), b));
    }
    // Înainte de pitch: cheia e bună? și resetarea completă a demo-ului.
    if (m === 'GET' && p === '/api/admin/verifica') return json(res, 200, { ok: isAdmin(req) });
    if (m === 'POST' && p === '/api/admin/reset-demo') {
      if (!isAdmin(req)) return json(res, 403, { ok: false, error: 'Cheia de admin lipsește sau e greșită.' });
      round = null; votes = new Map(); byDevice = new Map(); perIp = new Map(); lucky = null;
      agent = null; queues = null; decisions.length = 0; events.length = 0;
      emit('stare', results());
      return json(res, 200, { ok: true });
    }
    if (m === 'POST' && p === '/api/evenimente') {
      const b = await readBody(req, 64_000);
      const list = (Array.isArray(b) ? b : [b]).slice(0, 200);
      for (const e of list) if (e && typeof e.tip === 'string') events.push({ zona: cleanZone(e.zona), ora: String(e.ora || new Date().toISOString()), tip: e.tip.slice(0, 30), valoare: typeof e.valoare === 'number' ? e.valoare : null, sursa: e.sursa === 'real' ? 'real' : 'simulat' });
      while (events.length > 20_000) events.shift();
      return json(res, 200, { ok: true });
    }
    // Energia sălii din ultimele 10 minute (energometrul poate fi pe alt laptop decât panoul).
    if (m === 'GET' && p === '/api/energie') {
      const since = Date.now() - 600_000;
      return json(res, 200, { evenimente: events.filter((e) => e.tip === 'energie' && Date.parse(e.ora) >= since) });
    }
    // Lucky winner: telefonul întreabă „eu sunt?”; răspunsul îl primește doar telefonul ales.
    if (m === 'POST' && p === '/api/norocos') {
      const b = await readBody(req, 2000);
      const me = lucky && round && lucky.round === round.id && typeof b.device === 'string' && b.device === lucky.device;
      return json(res, 200, me ? { ok: true, code: lucky.code } : { ok: false });
    }
    if (m === 'POST' && p === '/api/ai/variante') return json(res, 503, { error: 'AI-ul pentru variante nu e pe acest server; panoul folosește regula simplă.' });

    // Agentul: panoul (laptopul) publică starea; telefoanele o citesc și trimit decizii; panoul le preia.
    if (p === '/api/agent/stare' && m === 'PUT') { if (!isAdmin(req)) return json(res, 403, { ok: false }); agent = await readBody(req); emit('agent', { t: Date.now() }); return json(res, 200, { ok: true }); }
    if (p === '/api/agent/stare' && m === 'GET') return json(res, 200, { snap: agent });
    if (p === '/api/agent/decizie' && m === 'POST') {
      const b = await readBody(req, 4000);
      if (typeof b.id !== 'string' || !['aprob', 'refuz'].includes(b.decizie)) return json(res, 400, { ok: false, error: 'decizie greșită' });
      if (!agent?.proposals?.some((x) => x.id === b.id && x.status === 'asteapta')) return json(res, 200, { ok: false, error: 'Propunerea nu mai așteaptă.' });
      if (decisions.some((d) => d.id === b.id)) return json(res, 200, { ok: true });
      decisions.push({ seq: ++decSeq, id: b.id, decizie: b.decizie, motiv: String(b.motiv || '').slice(0, 120), la: Date.now() });
      while (decisions.length > 500) decisions.shift();
      emit('decizie', { seq: decSeq });
      return json(res, 200, { ok: true });
    }
    if (p === '/api/agent/decizii' && m === 'GET') { const after = +url.searchParams.get('dupa') || 0; return json(res, 200, { decizii: decisions.filter((d) => d.seq > after), ultim: decSeq }); }
    if (p === '/api/cozi' && m === 'PUT') { if (!isAdmin(req)) return json(res, 403, { ok: false }); queues = await readBody(req); return json(res, 200, { ok: true }); }
    if (p === '/api/cozi' && m === 'GET') return json(res, 200, { snap: queues });

    return json(res, 404, { error: 'nu există' });
  } catch (e) {
    if (!res.headersSent) json(res, e.code === 413 || e.code === 400 ? e.code : 500, { ok: false, error: e.code ? e.message : 'eroare pe server' });
    if (!e.code) console.error(e);
  }
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`\nPortul ${PORT} e ocupat (poate un „py -m http.server” pornit înainte). Oprește-l sau pornește cu alt port:\n  PowerShell: $env:PORT=5174; node server/server.mjs\n`);
  else console.error(e);
  process.exit(1);
});
// „::” ascultă și pe IPv4, și pe IPv6, ca „localhost” să nu ajungă la alt server de pe același port.
server.listen(PORT, '::', () => {
  console.log(`\nQUP pornit pe portul ${PORT}.`);
  console.log(`  Pe laptop:     http://localhost:${PORT}/artist.html  ·  /scena.html  ·  /panou.html`);
  for (const ip of lanAddrs()) console.log(`  Pe telefoane:  http://${ip}:${PORT}  (aceeași rețea)`);
  console.log(`  Cheia de admin (doar dacă dai comenzi de pe alt aparat): ${ADMIN_KEY}\n`);
});
