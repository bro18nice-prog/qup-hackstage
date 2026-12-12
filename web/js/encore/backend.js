// Unde stau datele comune (agentul, cozile, energia, codul QR). Trei moduri, alese singure:
//  - „server”:   paginile sunt servite de server/server.mjs (rețeaua locală / hotspot)
//  - „supabase”: cheile din js/config.js (SETTINGS.supabaseUrl + supabaseAnonKey); paginile pot sta pe Vercel
//  - „local”:    nimic din cele de sus; totul între taburile aceluiași browser
// Funcțiile din Supabase sunt în supabase/qup.sql. Fără SDK: apeluri simple la /rest/v1/rpc/…
import { ENCORE } from './settings.js';
import { SETTINGS } from '../config.js';

// Planul B (fără internet, fără server): `?mod=local` pe orice pagină trece acest browser pe modul taburi
// și ține minte alegerea; `?mod=auto` revine la alegerea singură. Panoul DJ-ului arată modul.
const hasLS = typeof localStorage !== 'undefined';
if (hasLS && typeof location !== 'undefined') {
  const m = new URLSearchParams(location.search).get('mod');
  if (m === 'local') localStorage.setItem('qup-mod', 'local'); else if (m === 'auto') localStorage.removeItem('qup-mod');
}
export const FORCED_LOCAL = hasLS && localStorage.getItem('qup-mod') === 'local';
const SRV = !FORCED_LOCAL && ENCORE.serverUrl ? ENCORE.serverUrl.replace(/\/$/, '') : '';
const SB = !FORCED_LOCAL && !SRV && SETTINGS.supabaseUrl && SETTINGS.supabaseAnonKey ? { url: SETTINGS.supabaseUrl.replace(/\/$/, ''), key: SETTINGS.supabaseAnonKey } : null;
export const MODE = SRV ? 'server' : SB ? 'supabase' : 'local';

// Cheia de admin (runda, agentul, cozile): pe laptop, salvată o dată în panoul artistului.
export const adminKey = () => localStorage.getItem('qup-admin-key') || '';

// Pe date mobile o cerere se poate agăța minute întregi: după TIMEOUT_MS renunțăm și reîncercăm la următorul pas.
export const TIMEOUT_MS = 8000;
export const timeout = (ms = TIMEOUT_MS) => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined);

export async function rpc(fn, args = {}, signal) {
  const r = await fetch(`${SB.url}/rest/v1/rpc/${fn}`, {
    method: 'POST', signal: signal || timeout(), cache: 'no-store',
    // Cheia veche „anon” e un JWT și merge și în Authorization; cea nouă („sb_publishable_…”) doar în apikey.
    headers: { apikey: SB.key, ...(SB.key.startsWith('eyJ') ? { authorization: `Bearer ${SB.key}` } : {}), 'content-type': 'application/json' },
    body: JSON.stringify(args),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.message || `Supabase ${r.status}`);
  return j;
}
const get = (p) => fetch(SRV + p, { cache: 'no-store', signal: timeout() }).then((r) => r.json());
const send = (method, p, body, headers = {}) => fetch(SRV + p, { method, signal: timeout(), headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }).then((r) => r.json());

// null în modul local: paginile rămân pe localStorage + BroadcastChannel.
export const api = MODE === 'local' ? null : {
  // { cod, adresa? }: adresa la care trimite codul QR (în Supabase, chiar pagina, de ex. pe Vercel).
  async qr(zona) { return SB ? { ...(await rpc('qup_qr', { p_zona: zona })), adresa: location.origin + location.pathname.replace(/\/[^/]*$/, '') } : get('/api/qr?zona=' + encodeURIComponent(zona)); },
  agentPut: (snap) => (SB ? rpc('qup_agent_put', { p_key: adminKey(), p_snap: snap }) : send('PUT', '/api/agent/stare', snap, { 'x-admin-key': adminKey() })),
  agentGet: () => (SB ? rpc('qup_agent_get') : get('/api/agent/stare')),
  decide: (d) => (SB ? rpc('qup_decide', { p_id: d.id, p_decizie: d.decizie, p_motiv: d.motiv || '' }) : send('POST', '/api/agent/decizie', d)),
  decisions: (after) => (SB ? rpc('qup_decisions_after', { p_dupa: after }) : get('/api/agent/decizii?dupa=' + after)),
  coziPut: (snap) => (SB ? rpc('qup_cozi_put', { p_key: adminKey(), p_snap: snap }) : send('PUT', '/api/cozi', snap, { 'x-admin-key': adminKey() })),
  coziGet: () => (SB ? rpc('qup_cozi_get') : get('/api/cozi')),
  eventsAdd: (list) => (SB ? rpc('qup_events_add', { p_list: list }) : send('POST', '/api/evenimente', list)),
  energie: () => (SB ? rpc('qup_energie') : get('/api/energie')),
  adminCheck: () => (SB ? rpc('qup_admin_check', { p_key: adminKey() }) : fetch(SRV + '/api/admin/verifica', { headers: { 'x-admin-key': adminKey() }, cache: 'no-store' }).then((r) => r.json())),
  resetDemo: () => (SB ? rpc('qup_reset_demo', { p_key: adminKey() }) : send('POST', '/api/admin/reset-demo', {}, { 'x-admin-key': adminKey() })),
};
