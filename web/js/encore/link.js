// Legătura dintre telefoane, ecranul de scenă și panoul DJ-ului (votul pentru DJ, înainte de set).
// Runda: DJ-ul pune 10–20 piese (pregatit) → deschide votul (vot) → începe setul și închide votul (inchis).
// Golden ticket: doar la artiștii parteneri (state.partener); un votant de pe telefon, tras la întâmplare.
// Mod local (fără server): stare în localStorage + BroadcastChannel între taburi.
// Mod server: adresele din contract (shared/contract.md). Același API în ambele moduri.
import { ENCORE } from './settings.js';
import { MODE, rpc, adminKey } from './backend.js';

const STATE_KEY = 'qup-encore-state';
const VOTES_KEY = 'qup-encore-votes';
const OUTBOX_KEY = 'qup-encore-outbox';
// ?tel=2 în adresă = alt „telefon” în același browser (pentru test cu mai multe taburi).
const TEL = typeof location !== 'undefined' ? (new URLSearchParams(location.search).get('tel') || '').replace(/[^a-z0-9]/gi, '').slice(0, 8) : '';
const DEVICE_KEY = 'qup-device' + (TEL ? '-' + TEL : '');

const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2));
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export function deviceId() {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) { id = uuid(); localStorage.setItem(DEVICE_KEY, id); }
  return id;
}

// Faza reală a rundei. Votul pentru DJ n-are cronometru (endsAt rămâne gol până la start),
// dar dacă există un endsAt trecut, votul se vede „închis”.
export function phaseOf(state, now = Date.now()) {
  if (!state) return 'gol';
  if (state.phase === 'vot' && state.endsAt && now >= state.endsAt) return 'inchis';
  return state.phase;
}

// Clasamentul: după voturi; la egalitate, ordinea din lista DJ-ului.
export function ranked(counts = {}, state = null) {
  const idx = (o) => (state?.options || []).indexOf(o);
  return Object.entries(counts).sort((a, b) => b[1] - a[1] || idx(a[0]) - idx(b[0]));
}

// Procente întregi care dau exact 100 (cele mai mari resturi primesc punctele rămase).
export function percents(rows, total) {
  const pct = Object.fromEntries(rows.map(([o, n]) => [o, total ? Math.floor(n / total * 100) : 0]));
  if (total > 0) {
    let rest = 100 - Object.values(pct).reduce((a, b) => a + b, 0);
    rows.slice().sort((x, y) => (y[1] / total * 100 % 1) - (x[1] / total * 100 % 1)).forEach(([o]) => { if (rest > 0) { pct[o]++; rest--; } });
  }
  return pct;
}

// Cine primește golden ticket-ul: un vot real (nu simulat), de preferat dintre cei care au ales piesa de pe primul loc.
export function drawLucky(state, votes, rnd = Math.random) {
  const real = votes.filter((v) => v.round === state.id && !v.sim);
  if (!real.length) return null;
  const win = ranked(tally(state, real).counts, state)[0]?.[0];
  const pool = real.some((v) => v.option === win) ? real.filter((v) => v.option === win) : real;
  return pool[Math.floor(rnd() * pool.length)];
}

export const MIN_SONGS = 2, MAX_SONGS = 20;

export function tally(state, votes) {
  const counts = Object.fromEntries((state?.options || []).map((o) => [o, 0]));
  let total = 0;
  for (const v of votes) {
    if (!state || v.round !== state.id || !(v.option in counts)) continue;
    counts[v.option]++; total++;
  }
  return { counts, total };
}

// ---------- mod local ----------
export function createLocal() {
  const listeners = new Set();
  let channel = null;
  const notify = () => listeners.forEach((cb) => cb());
  try { channel = new BroadcastChannel('qup-encore'); channel.onmessage = notify; } catch { /* browser vechi */ }
  window.addEventListener('storage', (e) => { if ([STATE_KEY, VOTES_KEY].includes(e.key)) notify(); });
  const changed = () => { channel?.postMessage('x'); notify(); };

  const api = {
    mode: 'local',
    async state() { return read(STATE_KEY, null); },
    async results() {
      const state = read(STATE_KEY, null);
      const t = tally(state, Object.values(read(VOTES_KEY, {})));
      return { state, ...t, ...(state?.phase === 'inchis' ? { winner: ranked(t.counts, state)[0]?.[0] } : {}) };
    },
    on(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    async serverNow() { return Date.now(); },
    async ticket() { const s = read(STATE_KEY, null); return s ? { round: s.id, local: true } : null; },
    async luckyMe(device) { const l = read(STATE_KEY, null)?.lucky; return l && l.device === device ? { ok: true, code: l.code } : { ok: false }; },
    // Primește un vot din coada telefonului. Același voteId nu se numără de două ori.
    async submit(v) {
      const state = read(STATE_KEY, null);
      if (!state || v.round !== state.id) return { ok: false, final: true, error: 'Runda s-a schimbat.' };
      if (!state.options.includes(v.option)) return { ok: false, final: true, error: 'Opțiune necunoscută.' };
      if (!state.startedAt || v.castAt < state.startedAt) return { ok: false, final: true, error: 'Votul nu începuse.' };
      if (state.endsAt && (v.castAt > state.endsAt || Date.now() > state.endsAt + ENCORE.lateGraceSec * 1000)) return { ok: false, final: true, error: 'Votul s-a închis.' };
      const votes = read(VOTES_KEY, {});
      const dup = Object.values(votes).some((x) => x.round === v.round && x.device === v.device && x.voteId !== v.voteId);
      if (dup) return { ok: false, final: true, error: 'Ai votat deja.' };
      if (!votes[v.voteId]) { votes[v.voteId] = v; write(VOTES_KEY, votes); changed(); }
      return { ok: true };
    },
    async admin(action, p = {}) {
      let s = read(STATE_KEY, null);
      const now = Date.now();
      if (action === 'pregateste') {
        const opts = [...new Set((p.options || []).map((o) => String(o).trim().slice(0, 80)).filter(Boolean))];
        if (opts.length < MIN_SONGS || opts.length > MAX_SONGS) return { ok: false, error: `Alege între ${MIN_SONGS} și ${MAX_SONGS} piese.` };
        s = { id: uuid(), kind: 'dj', artist: p.artist || '', artistId: p.artistId || '', partener: !!p.partener, options: opts, phase: 'pregatit' };
      } else if (!s) {
        return { ok: false, error: 'Nu e nicio rundă pregătită.' };
      } else if (action === 'porneste') {
        if (s.phase !== 'pregatit') return { ok: false, error: 'Votul a fost deja deschis. Pregătește o listă nouă.' };
        s = { ...s, phase: 'vot', startedAt: now, endsAt: null };
      } else if (action === 'opreste') {
        if (s.phase !== 'vot') return { ok: false, error: 'Votul nu e deschis.' };
        s = { ...s, phase: 'inchis', endsAt: now };
        // Setul începe: la partener se trage singur golden ticket-ul (dacă a votat cineva de pe telefon).
        if (s.partener) { const pick = drawLucky(s, Object.values(read(VOTES_KEY, {}))); if (pick) s.lucky = { code: String(1000 + Math.floor(Math.random() * 9000)), at: now, device: pick.device }; }
      } else if (action === 'norocos') {
        if (!s.partener) return { ok: false, error: 'Golden ticket doar la artiștii parteneri.' };
        if (s.phase !== 'inchis') return { ok: false, error: 'Golden ticket-ul se trage după ce începe setul.' };
        const pick = drawLucky(s, Object.values(read(VOTES_KEY, {})));
        if (!pick) return { ok: false, error: 'Nimeni n-a votat încă de pe telefon.' };
        s = { ...s, lucky: { code: String(1000 + Math.floor(Math.random() * 9000)), at: now, device: pick.device } };
      } else if (action === 'reset') {
        localStorage.removeItem(STATE_KEY); localStorage.removeItem(VOTES_KEY); changed();
        return { ok: true };
      } else if (action === 'simuleaza') {
        if (s.phase !== 'vot') return { ok: false, error: 'Votul nu e deschis.' };
        const votes = read(VOTES_KEY, {});
        const w = s.options.map((_, i) => 1 / (i + 1.4));
        const sum = w.reduce((a, b) => a + b, 0);
        for (let i = 0; i < (p.n || 200); i++) {
          let r = Math.random() * sum, k = 0;
          while (r > w[k]) r -= w[k++];
          const id = uuid();
          votes[id] = { voteId: id, round: s.id, option: s.options[k], device: 'sim-' + id, castAt: now, sim: true };
        }
        write(VOTES_KEY, votes); changed();
        return { ok: true };
      } else {
        return { ok: false, error: 'Comandă necunoscută.' };
      }
      write(STATE_KEY, s); changed();
      return { ok: true, state: s };
    },
  };
  return api;
}

// ---------- mod server (contractul din shared/contract.md) ----------
function createRemote(base, live) {
  const listeners = new Set();
  let last = null, offset = 0;
  const notify = () => listeners.forEach((cb) => cb());
  const get = (p) => fetch(base + p, { cache: 'no-store' }).then((r) => r.json());
  const post = (p, body, headers = {}) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }).then((r) => r.json());
  // Ecranele mari: SSE. Telefoanele: întreabă la câteva secunde (mai ieftin pentru server).
  if (live && 'EventSource' in window) {
    try {
      const es = new EventSource(base + '/api/stream');
      es.onmessage = notify;
      ['stare', 'total'].forEach((t) => es.addEventListener(t, notify));
    } catch { /* rămâne întrebarea periodică */ }
  }
  setInterval(notify, ENCORE.pollSec * 1000);
  return {
    mode: 'server',
    // Ora serverului (după serverNow), ca votul să poarte ora corectă chiar dacă ceasul telefonului e decalat.
    now() { return Date.now() + offset; },
    async state() { last = (await get('/api/results')).state; return last; },
    async results() { const r = await get('/api/results'); last = r.state; return r; },
    on(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    async serverNow() {
      // 3 cereri scurte; o păstrăm pe cea mai rapidă (cea mai mică întârziere).
      let best = null;
      for (let i = 0; i < 3; i++) {
        const t0 = Date.now(); const { now } = await get('/api/time'); const t1 = Date.now();
        if (!best || t1 - t0 < best.rtt) best = { rtt: t1 - t0, off: now - (t0 + t1) / 2 };
      }
      offset = best.off; return Date.now() + offset;
    },
    async ticket() {
      const p = new URLSearchParams(location.search);
      return post('/api/ticket', { zona: p.get('z') || 'sala', cod: p.get('c') || '' });
    },
    async luckyMe(device) { return post('/api/norocos', { device }); },
    async submit(v) {
      try { const r = await post('/api/vote', v); return r.ok ? { ok: true } : { ok: false, final: true, error: r.error || 'Vot respins.' }; }
      catch { return { ok: false, final: false, error: 'Fără semnal' }; }
    },
    async admin(action, p = {}) {
      return post('/api/admin/runda', { actiune: action, ...p }, { 'x-admin-key': adminKey() });
    },
  };
}

// ---------- mod Supabase (funcțiile din supabase/qup.sql) ----------
// Fără conexiune deschisă: ecranele mari întreabă la 1 s, telefoanele la `pollSec`.
function createSupabase(live) {
  const listeners = new Set();
  let offset = 0;
  const notify = () => listeners.forEach((cb) => cb());
  setInterval(notify, live ? 1000 : ENCORE.pollSec * 1000);
  return {
    mode: 'supabase',
    now() { return Date.now() + offset; },
    async state() { return (await rpc('qup_results')).state; },
    async results() { return rpc('qup_results'); },
    on(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    async serverNow() {
      let best = null;
      for (let i = 0; i < 3; i++) {
        const t0 = Date.now(); const { now } = await rpc('qup_time'); const t1 = Date.now();
        if (!best || t1 - t0 < best.rtt) best = { rtt: t1 - t0, off: now - (t0 + t1) / 2 };
      }
      offset = best.off; return Date.now() + offset;
    },
    async ticket() {
      const p = new URLSearchParams(location.search);
      return rpc('qup_ticket', { p_zona: p.get('z') || 'sala', p_cod: p.get('c') || '' });
    },
    async luckyMe(device) { return rpc('qup_lucky_me', { p_device: device }); },
    async submit(v) {
      try { const r = await rpc('qup_vote', { p_vot: v }); return r.ok ? { ok: true } : { ok: false, final: true, error: r.error || 'Vot respins.' }; }
      catch { return { ok: false, final: false, error: 'Fără semnal' }; }
    },
    async admin(action, p = {}) {
      try { const r = await rpc('qup_admin', { p_key: adminKey(), p_actiune: action, p_date: p }); notify(); return r; }
      catch (e) { return { ok: false, error: e.message }; }
    },
  };
}

// live = true pentru ecranele mari (scena, panoul artistului), false pentru telefoane.
export function createLink({ live = false } = {}) {
  if (MODE === 'server') return createRemote(ENCORE.serverUrl.replace(/\/$/, ''), live);
  if (MODE === 'supabase') return createSupabase(live);
  return createLocal();
}

// ---------- coada telefonului: votul se scrie întâi aici, apoi se trimite ----------
export function createOutbox(link, onUpdate = () => {}) {
  const list = () => read(OUTBOX_KEY, []);
  async function flush() {
    const items = list();
    if (!items.length) return;
    const keep = [];
    for (const v of items) {
      const r = await link.submit(v);
      if (r.ok) onUpdate({ voteId: v.voteId, status: 'trimis' });
      else if (r.final) onUpdate({ voteId: v.voteId, status: 'respins', error: r.error });
      else keep.push(v);
    }
    write(OUTBOX_KEY, keep);
    onUpdate({ pending: keep.length });
  }
  window.addEventListener('online', flush);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) flush(); });
  setInterval(() => { if (list().length) flush(); }, ENCORE.retrySec * 1000);
  flush();
  return {
    pending: () => list().length,
    async cast(round, option, ticket) {
      const v = { voteId: uuid(), round, option, device: deviceId(), castAt: link.now ? link.now() : Date.now(), ticket };
      write(OUTBOX_KEY, [...list(), v]);
      onUpdate({ voteId: v.voteId, status: 'salvat' });
      await flush();
      return v;
    },
  };
}
