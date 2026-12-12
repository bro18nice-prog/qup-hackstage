// Concluziile: LLM local (Ollama) cu verificarea cifrelor, plus reguli simple ca rezervă.

const CATEGORIES = ['siguranta', 'program', 'operatiuni', 'sponsori', 'artisti'];
export const CATEGORY_LABELS = { siguranta: 'Siguranță', program: 'Program', operatiuni: 'Operațiuni', sponsori: 'Sponsori', artisti: 'Artiști' };

// Cifre în format românesc: 2,85 și 10.500.
const d = (v) => String(v).replace('.', ',');
const p = (v) => Math.round(v).toLocaleString('ro-RO');
const PRIORITY_ORDER = { mare: 0, medie: 1, mica: 2 };

// Reguli deterministe: merg mereu, și când Ollama nu e pornit.
export function ruleInsights(f) {
  if (!f) return [];
  const out = [];
  for (const a of f.alerts) {
    out.push({
      categorie: 'siguranta', prioritate: 'mare',
      titlu: `${a.zone} e peste pragul de siguranță`,
      dovezi: `${d(a.density)} pers/m², peste pragul de ${d(f.thresholdPerM2)}, de ${a.minutesOverThreshold} min (ora ${f.clock}).`,
      actiune: a.kind === 'stage' ? 'Deschide culoarul lateral și trimite 2 agenți în fața scenei.' : `Redirecționează fluxul spre alte zone și trimite un agent la ${a.zone}.`,
    });
  }
  if (f.currentSet) {
    const s = f.currentSet;
    out.push({
      categorie: 'artisti', prioritate: s.retentionPct < 80 ? 'medie' : 'mica',
      titlu: `${s.artist}: ${s.retentionPct}% din vârful setului`,
      dovezi: `${p(s.peopleNow)} persoane acum la ${s.stage}, vârf de ${p(s.peakPeople)} la ${s.peakClock}.`,
      actiune: s.retentionPct < 80 ? 'Publicul pleacă: verifică sunetul și ce se întâmplă la bar.' : 'Setul ține publicul: păstrează-l în prime time.',
    });
  }
  if (f.flow) {
    out.push({
      categorie: 'operatiuni', prioritate: 'medie',
      titlu: `Flux de la ${f.flow.from} spre ${f.flow.to}`,
      dovezi: `În ultimele ${f.flow.windowMinutes} min, ${f.flow.from} a pierdut ${p(f.flow.lostPeople)} persoane, iar ${f.flow.to} a câștigat ${p(f.flow.gainedPeople)}.`,
      actiune: `Pregătește personal în plus la ${f.flow.to}.`,
    });
  }
  for (const q of f.queues) {
    out.push({
      categorie: 'operatiuni', prioritate: 'medie',
      titlu: `Coadă probabilă la ${q.zone}`,
      dovezi: `${d(q.density)} pers/m², așteptare estimată ${q.waitMinutes} min; ${q.otherServiceZone} e la ${d(q.otherDensity)} pers/m².`,
      actiune: q.otherDensity < 1 ? `Mută personal de la ${q.otherServiceZone}.` : 'Deschide încă un punct de servire.',
    });
  }
  const sunny = (f.environment || []).find((e) => e.zone === f.emptiest.zone && e.shadeGroups === 0);
  if (sunny) {
    out.push({
      categorie: 'operatiuni', prioritate: 'medie',
      titlu: `${f.emptiest.zone} e evitată: e expusă la soare`,
      dovezi: `${d(f.emptiest.density)} pers/m² la ora ${f.clock}, fără nicio umbrelă în zonă.`,
      actiune: `Pune umbrele în ${f.emptiest.zone} ca publicul să o folosească și să descongestioneze restul.`,
    });
    return sortInsights(out).slice(0, 5);
  }
  out.push({
    categorie: 'sponsori', prioritate: 'mica',
    titlu: `${f.emptiest.zone} e cea mai goală zonă`,
    dovezi: `${d(f.emptiest.density)} pers/m² la ora ${f.clock}.`,
    actiune: 'Nu e potrivită pentru un stand de sponsor; semnalizeaz-o sau mut-o pe un traseu circulat.',
  });
  return sortInsights(out).slice(0, 5);
}

function sortInsights(items) {
  return items.sort((a, b) => (PRIORITY_ORDER[a.prioritate] ?? 3) - (PRIORITY_ORDER[b.prioritate] ?? 3));
}

export const SYSTEM_PROMPT = `Ești analistul de operațiuni al unui festival de muzică. Primești doar cifre agregate și anonime, calculate de sistem din camere (nicio imagine, nicio persoană identificabilă).

Scrie concluzii utile pentru echipele festivalului, nu banalități. O concluzie bună leagă cel puțin două fapte (de exemplu: scena se golește în timp ce barul se umple), explică ce înseamnă și spune exact ce trebuie făcut, de cine și unde.

Reguli stricte:
1. Folosește NUMAI cifrele care apar în date. Nu calcula, nu rotunji și nu inventa cifre noi.
2. Cauza o formulezi ca ipoteză („probabil”, „posibil”), niciodată ca fapt.
3. Nu repeta aceeași idee în două concluzii.
4. Maximum 4 concluzii, ordonate după importanță.
5. Scrie în limba română.

Răspunde DOAR cu JSON, în formatul:
{"concluzii":[{"categorie":"siguranta|program|operatiuni|sponsori|artisti","prioritate":"mare|medie|mica","titlu":"max 12 cuvinte","dovezi":"cifrele din date care susțin concluzia","cauza_probabila":"ipoteză scurtă","actiune":"ce se face, de cine, unde","pentru":"echipa vizată"}]}`;

// Toate cifrele permise: cele din date, plus câteva constante evidente.
export function allowedNumbers(facts) {
  const nums = new Set();
  const walk = (v) => {
    if (typeof v === 'number') nums.add(v);
    else if (typeof v === 'string') extractNumbers(v).forEach((n) => nums.add(n));
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(facts);
  [1, 2, 3, 4].forEach((n) => nums.add(n));
  return [...nums];
}

// Recunoaște și „10.500” (mii, în stil românesc) și „2,85” (zecimale).
export function extractNumbers(text) {
  const re = /\d{1,3}(?:[.\u00a0 ]\d{3})+(?![\d,])|\d+(?:[.,]\d+)?/g;
  return (String(text).match(re) || []).map((s) => (/^\d{1,3}(?:[.\u00a0 ]\d{3})+$/.test(s) ? parseInt(s.replace(/[.\u00a0 ]/g, ''), 10) : parseFloat(s.replace(',', '.'))));
}

// O concluzie trece doar dacă fiecare cifră din ea există în date.
export function verifyInsight(item, allowed) {
  const text = [item.titlu, item.dovezi, item.cauza_probabila, item.actiune].join(' ');
  const bad = extractNumbers(text).filter((n) => !allowed.some((a) => Math.abs(a - n) <= Math.max(0.011, Math.abs(a) * 0.005)));
  return { ok: bad.length === 0, bad };
}

// Verifică răspunsul unui LLM (text JSON) și păstrează doar concluziile cu cifre reale.
export function parseAndVerify(content, facts) {
  const text = String(content || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '');
  const parsed = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1) || '{}');
  const raw = Array.isArray(parsed.concluzii) ? parsed.concluzii : [];
  const allowed = allowedNumbers(facts);
  const kept = [], dropped = [];
  for (const item of raw) {
    if (!item || !item.titlu) continue;
    if (!CATEGORIES.includes(item.categorie)) item.categorie = 'operatiuni';
    const v = verifyInsight(item, allowed);
    (v.ok ? kept : dropped).push({ ...item, cifreInventate: v.bad });
  }
  return { items: sortInsights(kept).slice(0, 4), dropped };
}

// Claude, prin serverul din ai/ (cheia stă doar acolo, niciodată în browser).
export async function claudeInsights(facts, settings) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(settings.aiServerUrl + '/api/ai/concluzii', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({ facts }),
    });
    if (!res.ok) throw new Error('serverul AI a răspuns ' + res.status);
    const data = await res.json();
    return { source: 'claude', model: data.model, ...parseAndVerify(data.text, facts) };
  } finally {
    clearTimeout(timer);
  }
}

export async function llmInsights(facts, settings) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), settings.llmTimeoutSec * 1000);
  try {
    const res = await fetch(settings.ollamaUrl + '/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        model: settings.ollamaModel,
        stream: false,
        format: 'json',
        options: { temperature: 0.2 },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: 'Datele festivalului (JSON):\n' + JSON.stringify(facts) },
        ],
      }),
    });
    if (!res.ok) throw new Error('Ollama a răspuns ' + res.status);
    const data = await res.json();
    return { source: 'llm', model: settings.ollamaModel, ...parseAndVerify(data.message?.content, facts) };
  } finally {
    clearTimeout(timer);
  }
}
