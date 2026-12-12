// Votul pentru piese. Cu Supabase configurat: vot de pe orice telefon, în timp real.
// Fără Supabase: vot local, sincronizat între taburile aceluiași browser (bun pentru demo pe un laptop).
import { VOTES_PER_ARTIST } from './config.js';

const LOCAL_KEY = 'qup-votes';
const DEVICE_KEY = 'qup-device';

function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) { id = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)); localStorage.setItem(DEVICE_KEY, id); }
    return id;
  } catch { return 'anon-' + String(Math.random()).slice(2); }
}

function tallyRows(rows) {
  const t = {};
  for (const r of rows) {
    t[r.artist_id] ??= {};
    t[r.artist_id][r.song] = (t[r.artist_id][r.song] || 0) + 1;
  }
  return t;
}

function createLocal() {
  const me = deviceId();
  const listeners = new Set();
  const read = () => { try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]'); } catch { return []; } };
  const notify = () => listeners.forEach((cb) => cb());
  let channel = null;
  try { channel = new BroadcastChannel('qup-votes'); channel.onmessage = notify; } catch { /* browser vechi */ }
  window.addEventListener('storage', (e) => { if (e.key === LOCAL_KEY) notify(); });

  return {
    mode: 'local',
    deviceId: me,
    async myVotes(artistId) { return read().filter((r) => r.device_id === me && r.artist_id === artistId).map((r) => r.song); },
    async vote(artistId, songs) {
      const rows = read();
      const mine = rows.filter((r) => r.device_id === me && r.artist_id === artistId);
      if (mine.length + songs.length > VOTES_PER_ARTIST) return { ok: false, error: `Ai doar ${VOTES_PER_ARTIST} voturi pentru acest artist.` };
      for (const s of songs) if (!mine.some((r) => r.song === s)) rows.push({ device_id: me, artist_id: artistId, song: s, created_at: new Date().toISOString() });
      localStorage.setItem(LOCAL_KEY, JSON.stringify(rows));
      channel?.postMessage('vote');
      notify();
      return { ok: true };
    },
    async tally() { return tallyRows(read()); },
    onChange(cb) { listeners.add(cb); },
    async reset() { localStorage.removeItem(LOCAL_KEY); channel?.postMessage('reset'); notify(); },
  };
}

async function createRemote(settings) {
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  const db = createClient(settings.supabaseUrl, settings.supabaseAnonKey);
  const me = deviceId();
  const listeners = new Set();
  db.channel('votes-live')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'votes' }, () => listeners.forEach((cb) => cb()))
    .subscribe();

  return {
    mode: 'supabase',
    deviceId: me,
    async myVotes(artistId) {
      const { data } = await db.from('votes').select('song').eq('device_id', me).eq('artist_id', artistId);
      return (data || []).map((r) => r.song);
    },
    async vote(artistId, songs) {
      const rows = songs.map((song) => ({ device_id: me, artist_id: artistId, song }));
      const { error } = await db.from('votes').insert(rows);
      if (error) return { ok: false, error: error.message.includes('limit') ? `Ai doar ${VOTES_PER_ARTIST} voturi pentru acest artist.` : 'Votul nu a mers. Încearcă din nou.' };
      return { ok: true };
    },
    async tally() {
      const { data } = await db.from('votes').select('artist_id, song');
      return tallyRows(data || []);
    },
    onChange(cb) { listeners.add(cb); },
    async reset() { /* resetarea se face din Supabase, nu din aplicație */ },
  };
}

export async function createVotes(settings) {
  if (settings.supabaseUrl && settings.supabaseAnonKey) {
    try { return await createRemote(settings); } catch (e) { console.warn('Supabase indisponibil, trec pe vot local', e); }
  }
  return createLocal();
}

// Primele piese ale unui artist, după voturi.
export function topSongs(tally, artist, n = 5) {
  const t = tally[artist.id] || {};
  return artist.songs.map((s) => ({ song: s, votes: t[s] || 0 })).sort((a, b) => b.votes - a.votes).slice(0, n);
}
