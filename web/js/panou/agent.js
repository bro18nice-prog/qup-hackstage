// Agentul cu aprobare. Propune, nu execută: fiecare acțiune devine o propunere care așteaptă
// „Aprob” de la un om. Gărzile stau în cod, nu în prompt: listă albă de produse, maximum 2
// propuneri de bani pe oră, alertele de siguranță nu se repetă pe aceeași zonă mai des de 15 min,
// o propunere expiră în 10 min. Fiecare propunere are o predicție care se verifică singură.
import { capacity } from './data.js';
import { clock } from '../metrics.js';

export const WHITELIST = ['apă', 'limonadă', 'fresh', 'sandviș', 'pizza', 'merch', 'cafea'];
const PRODUCT = { bar: 'limonadă', food: 'apă', st: 'merch' };
const MONEY_PER_HOUR = 2, MIN_LEI = 500, ALERT_GAP = 15, EXPIRE = 10, CHECK_AFTER = 10;
// Cum se citește fiecare rând din jurnal (panou și telefon).
export const TIP = { agent_propune: 'propune', agent_aprobat: 'aprobat', agent_executat: 'executat', agent_executat_partial: 'executat parțial',
  agent_refuzat: 'refuzat', agent_expirat: 'expirat', agent_inlocuit: 'înlocuit', predictie_verificata: 'predicție verificată' };
export const REFUZ_MOTIVE = ['Nu avem oameni', 'Am rezolvat altfel', 'Cifrele nu par corecte', 'Nu acum'];

// Garda pentru oferte: orice produs în afara listei albe e respins (fără alcool, niciodată).
export function checkOffer(produs) {
  return WHITELIST.includes(String(produs).toLowerCase().trim());
}

export function createAgent(fest) {
  // run: un semn nou la fiecare pornire (reîncărcare, „Reia”). Fără el, P1 de după o reîncărcare ar primi
  // decizia veche a lui P1 (serverul și Supabase păstrează deciziile), adică o aprobare fără om.
  const a = { proposals: [], journal: [], seq: 0, screens: [], run: Math.random().toString(36).slice(2, 6) };
  const f = () => fest();
  const log = (tip, p, extra = '') => a.journal.unshift({ tip, id: p.id, ora: f().now().clock, text: `${p.ce}${extra}` });

  const add = (p) => {
    p.id = `P${++a.seq}-${a.run}`;
    p.status = 'asteapta';
    p.m = f().now().m;
    p.ora = clock(p.m);
    a.proposals.unshift(p);
    log('agent_propune', p);
  };
  const recentMoney = (m) => a.proposals.filter((p) => p.bani && m - p.m < 60 && ['asteapta', 'aprobat'].includes(p.status)).length;
  const pendingFor = (key) => a.proposals.find((p) => p.key === key && p.status === 'asteapta');

  // Se cheamă o dată pe minut de festival.
  a.step = () => {
    const fx = f(), now = fx.now(); if (!now) return;
    const m = now.m;
    // 1) expirarea și verificarea predicțiilor
    for (const p of a.proposals) {
      if (p.status === 'asteapta' && m - p.m >= EXPIRE) { p.status = 'expirat'; log('agent_expirat', p); }
      if (p.status === 'aprobat' && !p.verificat && m >= p.pred.la) {
        const real = p.pred.citeste();
        p.verificat = { real, nimerit: p.pred.ok(real) };
        log('predictie_verificata', p, ` → prezis ${p.pred.text}, real ${real}${p.pred.unit}: ${p.verificat.nimerit ? 'a nimerit' : 'a ratat'}`);
      }
    }
    // 2) siguranța: zona peste capacitate (fără plafon, dar nu mai des de 15 min pe zonă)
    for (const [z, d] of Object.entries(now.zones)) {
      const fill = d.people / capacity(z);
      const last = a.proposals.find((p) => p.key === 'zona:' + z);
      if (fill >= 1 && (!last || m - last.m >= ALERT_GAP)) {
        add({ key: 'zona:' + z, tip: 'alerta_zona', bani: false, zona: d.name,
          ce: `Alertă ${d.name}: oprește accesul spre zonă și deschide culoarul lateral`,
          deCe: `${d.name} are ${Math.round(fill * 100)}% din capacitatea sigură (${d.people.toLocaleString('ro-RO')} oameni).`,
          risc: 'Siguranță: aglomerație peste prag', ecran: { zona: z, text: `${d.name} e plină. Folosiți culoarul lateral.` },
          pred: { text: 'sub 100% în 10 min', unit: '%', la: m + CHECK_AFTER, citeste: () => Math.round((f().now().zones[z]?.people || 0) / capacity(z) * 100), ok: (v) => v < 100 } });
      }
    }
    // 3) banii: candidați din mutări de personal și oferte pe ecran; cel mai mare întâi
    const cands = [];
    for (const r of fx.recommendations()) {
      const key = 'muta:' + r.to;
      if (pendingFor(key) || a.proposals.some((p) => p.key === key && m - p.m < 15)) continue;
      const target = Math.max(5, Math.round(r.wait / 2));
      cands.push({ key, tip: 'muta_personal', bani: true, zona: r.toN, rec: r,
        ce: `Mută ${r.n} ${r.n > 1 ? 'oameni' : 'om'} din ${r.fromN} la ${r.toN}`,
        deCe: `${r.toN} are ${r.wait} min de așteptat, iar ${r.fromN} are sub 3 min.`,
        lei: r.lostHour,
        pred: { text: `≤ ${target} min în 10 min`, unit: ' min', la: m + CHECK_AFTER, citeste: () => Math.round(f().pos.find((p) => p.id === r.to).wait), ok: (v) => v <= target } });
    }
    const st = fx.posStats();
    for (const hot of st.filter((p) => p.wait > 12)) {
      if (cands.some((c) => c.key === 'muta:' + hot.id) || pendingFor('muta:' + hot.id)) continue;
      const free = st.filter((p) => p.zone === hot.zone && p.id !== hot.id && p.wait < 4).sort((x, y) => x.wait - y.wait)[0];
      const key = 'oferta:' + hot.id;
      if (!free || a.proposals.some((p) => p.key === key && m - p.m < 30)) continue;
      const produs = PRODUCT[hot.zone];
      if (!checkOffer(produs)) continue;
      const goal = Math.round(hot.wait * 0.7);
      cands.push({ key, tip: 'oferta', bani: true, zona: free.n, produs, from: hot.id, to: free.id,
        ce: `Ofertă pe ecranul zonei: -15% la ${produs} la ${free.n}`,
        deCe: `${hot.n} are ${Math.round(hot.wait)} min de așteptat, ${free.n} doar ${Math.round(free.wait)} min.`,
        lei: Math.round(hot.lostHour * 0.5), ecran: { zona: hot.zone, text: `${free.n}: fără coadă. -15% la ${produs}.` },
        pred: { text: `${hot.n} ≤ ${goal} min în 10 min`, unit: ' min', la: m + CHECK_AFTER, citeste: () => Math.round(f().pos.find((p) => p.id === hot.id).wait), ok: (v) => v <= goal } });
    }
    // Plafonul: maximum 2 propuneri de bani pe oră (în așteptare sau aprobate). Una de cel puțin
    // 2 ori mai mare înlocuiește cea mai mică propunere de bani încă neaprobată.
    for (const c of cands.filter((x) => x.lei >= MIN_LEI).sort((x, y) => y.lei - x.lei)) {
      if (recentMoney(m) < MONEY_PER_HOUR) { add(c); continue; }
      const weakest = a.proposals.filter((p) => p.bani && p.status === 'asteapta').sort((x, y) => x.lei - y.lei)[0];
      if (weakest && c.lei >= 2 * weakest.lei) { weakest.status = 'inlocuit'; log('agent_inlocuit', weakest); add(c); }
    }
  };

  // „Aprob” execută cod, nu un nou apel la AI: e instant.
  a.decide = (id, decizie, motiv = '') => {
    const p = a.proposals.find((x) => x.id === id);
    if (!p || p.status !== 'asteapta') return false;
    if (decizie === 'refuz') { p.status = 'refuzat'; p.motiv = motiv; log('agent_refuzat', p, motiv ? ` (${motiv})` : ''); return true; }
    p.status = 'aprobat';
    p.pred.la = f().now().m + CHECK_AFTER;
    log('agent_aprobat', p);
    if (p.tip === 'muta_personal') {
      // Se execută exact ce scrie pe card; dacă între timp punctul sursă are mai puțini oameni,
      // lăsăm măcar unul acolo.
      const from = f().pos.find((x) => x.id === p.rec.from);
      const n = Math.max(0, Math.min(p.rec.n, from.staff - 1));
      if (n > 0) f().approve({ ...p.rec, n });
      if (n !== p.rec.n) log('agent_executat_partial', p, ` (doar ${n})`);
    }
    if (p.tip === 'oferta') {
      const fx = f(), hot = fx.pos.find((x) => x.id === p.from), free = fx.pos.find((x) => x.id === p.to);
      const shift = Math.min(0.6, hot.w * 0.5); hot.w -= shift; free.w += shift; // o parte din lume merge unde e oferta
    }
    if (p.ecran) a.screens.unshift({ ...p.ecran, ora: f().now().clock, pana: f().now().m + 20 });
    log('agent_executat', p);
    return true;
  };

  a.score = () => {
    const v = a.proposals.filter((p) => p.verificat);
    return { verificate: v.length, nimerite: v.filter((p) => p.verificat.nimerit).length };
  };

  // Ce se trimite pe alte ecrane (telefonul cu cardul de aprobare): fără funcții.
  a.snapshot = () => ({
    ora: f().now()?.clock,
    proposals: a.proposals.slice(0, 12).map(({ pred, rec, ...p }) => ({ ...p, predictie: pred.text })),
    journal: a.journal.slice(0, 30),
    score: a.score(),
    screens: a.screens.filter((s) => s.pana > (f().now()?.m || 0)),
  });

  return a;
}
