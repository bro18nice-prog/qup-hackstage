// Serverul pentru „Întreabă”: ține cheia Claude, nu datele. Panoul trimite conversația,
// serverul adaugă promptul și funcțiile fixe și întoarce răspunsul lui Claude. Funcțiile
// le rulează panoul, unde sunt datele.
// Pornire: cd ai && npm install && npm start   (cheia: ANTHROPIC_API_KEY în ai/.env, fișier ignorat de git)
import http from 'node:http';
import Anthropic from '@anthropic-ai/sdk';
import { TOOLS, SYSTEM } from '../web/js/panou/tools.js';
import { SYSTEM_PROMPT as CONCLUZII_PROMPT } from '../web/js/insights.js';

const PORT = +process.env.PORT || 8787;
const MODEL = process.env.QUP_MODEL || 'claude-opus-5-5';
// Concluziile din dashboard: Haiku pentru teste (aproape gratuit), Opus pentru demo-ul în fața juriului.
const CONCLUZII_MODEL = process.env.QUP_CONCLUZII_MODEL || 'claude-haiku-5-5';
const ORIGINS = (process.env.QUP_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(',');
const HAS_KEY = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
if (!HAS_KEY) console.warn('Atenție: lipsește ANTHROPIC_API_KEY (pune-o în ai/.env). Panoul va răspunde din șablon.');
const client = new Anthropic({ timeout: 15000, maxRetries: 1 });
const TOOL_NAMES = new Set(TOOLS.map((t) => t.name));
// Fallback pe server (la refuz) doar unde e disponibil; Haiku nu are.
const FALLBACK = /^claude-(opus-5|fable-5|sonnet-5-5)/.test(MODEL) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {};

const send = (res, code, body) => { res.statusCode = code; res.setHeader('content-type', 'application/json; charset=utf-8'); res.end(JSON.stringify(body)); };

// Acceptăm doar o conversație scurtă, care începe cu întrebarea, iar funcțiile cerute sunt doar ale noastre.
function valid(messages) {
  if (!Array.isArray(messages) || !messages.length || messages.length > 9) return false;
  if (messages[0].role !== 'user' || typeof messages[0].content !== 'string' || messages[0].content.length > 500) return false;
  for (const m of messages) {
    if (!['user', 'assistant'].includes(m.role)) return false;
    if (m.role === 'assistant' && Array.isArray(m.content) && m.content.some((b) => b.type === 'tool_use' && !TOOL_NAMES.has(b.name))) return false;
  }
  return true;
}

// Concluziile pentru dashboard-ul Crowd Pulse: primește doar cifre agregate, întoarce textul JSON.
// Cifrele sunt verificate în browser (insights.js): ce nu există în date se aruncă.
async function concluzii(req, res) {
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 60_000) return send(res, 413, { eroare: 'prea mare' }); }
  let body;
  try { body = JSON.parse(raw); } catch { return send(res, 400, { eroare: 'JSON greșit' }); }
  if (!body || typeof body.facts !== 'object' || body.facts === null) return send(res, 400, { eroare: 'lipsesc datele' });
  if (!HAS_KEY) return send(res, 401, { eroare: 'cheia Claude lipsește' });
  try {
    const r = await client.messages.create({
      model: CONCLUZII_MODEL,
      max_tokens: 1500,
      system: CONCLUZII_PROMPT,
      messages: [{ role: 'user', content: 'Datele festivalului (JSON):\n' + JSON.stringify(body.facts) }],
    });
    const text = r.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    send(res, 200, { text, model: r.model });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return send(res, 401, { eroare: 'cheia Claude lipsește sau nu e bună' });
    if (e instanceof Anthropic.RateLimitError) return send(res, 429, { eroare: 'prea multe cereri' });
    console.error('Claude (concluzii):', e.message);
    send(res, 502, { eroare: 'Claude nu răspunde' });
  }
}

http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (ORIGINS.includes(origin)) {
    res.setHeader('access-control-allow-origin', origin);
    res.setHeader('access-control-allow-headers', 'content-type');
    res.setHeader('access-control-allow-methods', 'POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  if (req.method === 'GET' && req.url === '/api/ai/stare') return send(res, HAS_KEY ? 200 : 503, { ok: HAS_KEY, model: MODEL });
  if (req.method === 'POST' && req.url === '/api/ai/concluzii') return concluzii(req, res);
  if (req.method !== 'POST' || req.url !== '/api/ai/intreaba') return send(res, 404, { eroare: 'nu există' });

  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 200_000) return send(res, 413, { eroare: 'prea mare' }); }
  let body;
  try { body = JSON.parse(raw); } catch { return send(res, 400, { eroare: 'JSON greșit' }); }
  if (!valid(body.messages)) return send(res, 400, { eroare: 'conversație nevalidă' });

  try {
    const r = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 2000,
      system: SYSTEM,
      tools: TOOLS,
      output_config: { effort: 'low' },
      messages: body.messages,
      ...FALLBACK,
    });
    send(res, 200, { content: r.content, stop_reason: r.stop_reason, model: r.model });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return send(res, 401, { eroare: 'cheia Claude lipsește sau nu e bună' });
    if (e instanceof Anthropic.RateLimitError) return send(res, 429, { eroare: 'prea multe cereri, încearcă imediat' });
    if (e instanceof Anthropic.APIError) return send(res, 502, { eroare: `Claude a răspuns ${e.status}` });
    console.error('Claude:', e.message);
    send(res, HAS_KEY ? 502 : 401, { eroare: HAS_KEY ? 'Claude nu răspunde' : 'cheia Claude lipsește' });
  }
}).listen(PORT, () => console.log(`Întreabă: http://localhost:${PORT} · model ${MODEL} · concluzii ${CONCLUZII_MODEL}`));
