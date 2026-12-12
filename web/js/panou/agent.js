// Agentul cu aprobare. Propune, nu execută: fiecare acțiune devine o propunere care așteaptă
// „Aprob” de la un om. Gărzile stau în cod, nu în prompt: listă albă de produse, maximum 2
// propuneri de bani pe oră, alertele de siguranță nu se repetă pe aceeași zonă mai des de 15 min,
// o propunere expiră în 10 min. Fiecare propunere are o predicție care se verifică singură.
// Echilibrarea zonelor: o zonă peste 80% și una comparabilă sub 40% → „Echilibrează”, cel mult o dată
// la 15 min pentru aceeași pereche de zone; alerta de siguranță (peste 100%) vine înaintea ei.
// În zona goală agentul pornește ceva: meet & greet cu un artist (cel mult o dată pe oră) sau o
// reducere la barul ori taraba de acolo (costă bani, deci intră la plafonul de 2 pe oră); altfel doar
// anunțul. Săgeata pe ecranele zonei pline însoțește fiecare variantă. Organizatorul poate porni
// același lucru și singur, din panou („Pornește ceva aici”).
import { capacity, BALANCE, ASSUMED, LEVERS, DISCOUNT, DISCOUNT_MIN, MEET_GAP } from './data.js';
import { ZONES, ARTISTS, MODE_ARTIST } from '../config.js';
import { clock } from '../metrics.js';

export const WHITELIST = ['apă', 'limonadă', 'fresh', 'sandviș', 'pizza', 'merch', 'cafea'];
const PRODUCT = { bar: 'limonadă', food: 'apă', st: 'merch' };
const MONEY_PER_HOUR = 2, MIN_LEI = 500, ALERT_GAP = 15, BALANCE_GAP = 15, EXPIRE = 10, CHECK_AFTER = 10;
// Cum se citește fiecare rând din jurnal (panou și telefon).
export const TIP = { agent_propune: 'propune', agent_aprobat: 'aprobat', agent_executat: 'executat', agent_executat_partial: 'executat parțial',
  agent_refuzat: 'refuzat', organizator_porneste: 'pornit de organizator', agent_expirat: 'expirat', agent_inlocuit: 'înlocuit', predictie_verificata: 'predicție verificată' };
// Săgeata de pe ecranul zonei pline, spre zona cu loc liber (după poziția pe harta festivalului).
export function arrowTo(from, to) {
  if (!ZONES[from] || !ZONES[to]) return '→';
  const c = (z) => { const s = ZONES[z].spot; return [s[0] + s[2] / 2, s[1] + s[3] / 2]; };
  const [x1, y1] = c(from), [x2, y2] = c(to);
  const i = Math.round(Math.atan2(y2 - y1, x2 - x1) / (Math.PI / 4));
  return ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'][(i + 8) % 8];
}
// Artistul pentru meet & greet: unul care nu cântă acum; întâi cel de pe scena zonei goale.
function artistFor(fest, zone) {
  const playing = MODE_ARTIST[fest.sim.mode];
  const free = ARTISTS.filter((x) => x.id !== playing);
  return free.find((x) => x.stage === zone) || free[0] || ARTISTS[0];
}
// Pârghia pentru o pereche: meet & greet dacă n-a fost unul în ultima oră; altfel reducere, dacă zona
// goală are bar sau tarabă și plafonul de bani mai permite; altfel anunțul.
export function pickLever(fest, r, moneyFree) {
  if (fest.canMeet()) return 'meet';
  if (!r.real && fest.posIn(r.to) && moneyFree) return 'reducere';
  return 'anunt';
}
// Ce face concret fiecare pârghie: textul cardului, ce apare pe ecrane, cât costă.
export function leverPlan(fest, r, kind, m) {
  const sageata = r.real ? '→' : arrowTo(r.from, r.to);
  const arrowLine = `Săgeată pe ecranele din ${r.fromN}: „${r.toN}: loc liber, ${r.walk} min pe jos”`;
  const stage = !r.real && ZONES[r.from]?.kind === 'stage';
  if (kind === 'meet') {
    const art = artistFor(fest, r.to), ora = clock(m + 10);
    return { kind, sageata, ce: `Meet & greet cu ${art.name} la ${r.toN}, la ${ora}`,
      cum: `Meet & greet cu ${art.name} în ${r.toN}, la ${ora} (nu pe scenă), 20 de minute`,
      parghii: [`Meet & greet cu ${art.name} în ${r.toN}, la ${ora}, nu pe scenă`, arrowLine, ...(stage ? [`Anunț pe ecranul de la ${r.fromN}, între piese`] : [])],
      ecran: { zona: r.from, spre: r.to, sageata, text: `${sageata} ${r.toN}: meet & greet cu ${art.name} la ${ora}, ${r.walk} min pe jos` },
      ecranGol: { zona: r.to, text: `Meet & greet cu ${art.name} aici, la ${ora}.` }, bani: false };
  }
  if (kind === 'reducere') {
    const pos = fest.posIn(r.to), produs = PRODUCT[r.to];
    // Costul estimat: clienții în plus din zona goală cât ține reducerea × coșul mediu × 20%.
    const clients = Math.round((r.move || 0) * (ASSUMED.buy[r.to] || 0.008) * DISCOUNT_MIN);
    const cost = Math.round(clients * (ASSUMED.basket[r.to] || 40) * DISCOUNT / 10) * 10;
    return { kind, sageata, ce: `Reducere -${DISCOUNT * 100}% la ${pos.n} (${r.toN}), doar ${DISCOUNT_MIN} min`,
      cum: `-${DISCOUNT * 100}% la ${produs} la ${pos.n}, doar ${DISCOUNT_MIN} min`,
      parghii: [`-${DISCOUNT * 100}% la ${produs} la ${pos.n}, doar ${DISCOUNT_MIN} min (fără alcool)`, arrowLine],
      ecran: { zona: r.from, spre: r.to, sageata, text: `${sageata} ${r.toN}: -${DISCOUNT * 100}% la ${produs} la ${pos.n}, ${r.walk} min pe jos` },
      ecranGol: { zona: r.to, text: `${pos.n}: -${DISCOUNT * 100}% la ${produs}, doar ${DISCOUNT_MIN} min. Fără coadă.` },
      bani: true, cost, produs };
  }
  return { kind: 'anunt', sageata, ce: `Echilibrează: ${r.fromN} → ${r.toN}`, cum: 'săgeată pe ecrane',
    parghii: [arrowLine, ...(stage ? [`Anunț pe ecranul de la ${r.fromN}, între piese`] : [])],
    ecran: { zona: r.from, spre: r.to, sageata, text: `${sageata} ${r.toN}: loc liber, ${r.walk} min pe jos` }, bani: false };
}
// Ordinea pe ecran: siguranța întâi, apoi echilibrarea zonelor, apoi banii; în fiecare grup, cea mai veche sus.
const RANG = { alerta_zona: 0, echilibreaza: 1 };
export const inOrdine = (list) => [...list].sort((x, y) => (RANG[x.tip] ?? 2) - (RANG[y.tip] ?? 2) || x.m - y.m || (x.seq ?? 0) - (y.seq ?? 0));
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
    p.seq = a.seq;
    p.status = 'asteapta';
    p.m = f().now().m;
    p.ora = clock(p.m);
    a.proposals.unshift(p);
    log('agent_propune', p);
  };
  // Propunerea de echilibrare; pred = 'hot' (zona plină sub 80%) sau 'cold' (zona goală crește cu 10
  // puncte, pentru ce pornește organizatorul singur, când zona plină poate fi încă sub 80%).
  const balanceProposal = (key, r, kind, m, pred) => {
    const pl = leverPlan(f(), r, kind, m);
    const goal = Math.min(70, r.toPct + 10);
    return { key, tip: 'echilibreaza', parghie: pl.kind, bani: pl.bani, zona: r.fromN, rec: r, parghii: pl.parghii, real: r.real,
      flux: { from: r.from, to: r.to, fromN: r.fromN, toN: r.toN, fromPct: r.fromPct, toPct: r.toPct, move: r.move, walk: r.walk, sageata: pl.sageata, parghie: pl.kind },
      ce: pl.ce,
      deCe: `${r.fromN} are ${r.fromPct}% din capacitate (${r.fromPeople.toLocaleString('ro-RO')} oameni), ${r.toN} doar ${r.toPct}%${r.real ? ', după camerele din sală' : ''}. Mutăm treptat ~${r.move.toLocaleString('ro-RO')} oameni, la ${r.walk} min de mers.`,
      risc: pl.cost ? `Reducerea costă ~${pl.cost.toLocaleString('ro-RO')} lei (estimat)` : 'Zonă plină lângă una goală', cost: pl.cost,
      ecran: pl.ecran, oferta: pl.ecranGol,
      pred: pred === 'hot'
        ? { text: `${r.fromN} sub ${Math.round(BALANCE.hot * 100)}% în 10 min`, unit: '%', la: m + CHECK_AFTER, citeste: () => f().fillPct(r.from), ok: (v) => v < BALANCE.hot * 100 }
        : { text: `${r.toN} peste ${goal}% în 10 min`, unit: '%', la: m + CHECK_AFTER, citeste: () => f().fillPct(r.to), ok: (v) => v >= goal } };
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
    // 2b) echilibrarea: zonă plină → zonă comparabilă cu loc liber. Cheia perechii nu ține cont de
    // sens, ca agentul să nu împingă oamenii înapoi imediat după o mutare.
    for (const r of fx.zoneBalance()) {
      const key = 'echilibru:' + [r.from, r.to].sort().join('-');
      if (a.proposals.some((p) => p.key === key && (p.status === 'asteapta' || m - p.m < BALANCE_GAP))) continue;
      // Un singur meet & greet propus odată (dacă așteaptă unul, celelalte perechi primesc altă pârghie).
      const meetPending = a.proposals.some((p) => p.status === 'asteapta' && p.parghie === 'meet');
      let kind = pickLever(fx, r, recentMoney(m) < MONEY_PER_HOUR);
      if (kind === 'meet' && meetPending) kind = !r.real && fx.posIn(r.to) && recentMoney(m) < MONEY_PER_HOUR ? 'reducere' : 'anunt';
      add(balanceProposal(key, r, kind, m, 'hot'));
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
    if (p.tip === 'echilibreaza') {
      // Oamenii pornesc treptat spre zona goală; cifrele de acum (nu cele de pe card) decid câți încap.
      const fx = f(), h = fx.zoneInfo(p.rec.from), c = fx.zoneInfo(p.rec.to);
      // Meet & greet aprobat după ce s-a făcut deja unul în ultima oră: trece pe anunț (scris în jurnal).
      let kind = p.parghie;
      if (kind === 'meet' && !fx.canMeet()) { kind = 'anunt'; log('agent_executat_partial', p, ' (fără meet & greet: a fost deja unul în ultima oră)'); }
      fx.balance({ ...p.rec, fromPeople: h?.people ?? p.rec.fromPeople, toPeople: c?.people ?? p.rec.toPeople }, kind);
    }
    if (p.ecran) a.screens.unshift({ ...p.ecran, ora: f().now().clock, pana: f().now().m + 20 });
    if (p.oferta) a.screens.unshift({ zona: p.oferta.zona, text: p.oferta.text, ora: f().now().clock, pana: f().now().m + 15 });
    log('agent_executat', p);
    return true;
  };

  // „Pornește ceva aici” din panou: organizatorul alege meet & greet sau reducere pe o zonă goală.
  // E decizia lui, deci se execută pe loc (apare în jurnal ca „pornit de organizator”). Oamenii vin
  // din zona asemănătoare cea mai plină.
  a.porneste = (zone, kind) => {
    const fx = f(), now = fx.now(); if (!now) return { ok: false, motiv: 'Seara n-a început încă.' };
    if (kind === 'meet' && !fx.canMeet()) return { ok: false, motiv: `Meet & greet se poate o dată pe oră (ultimul la ${clock(fx.lastMeet())}).` };
    if (kind === 'reducere' && !fx.posIn(zone)) return { ok: false, motiv: 'Aici nu e niciun bar sau tarabă deschisă.' };
    const src = fx.groups().find((g) => g.includes(zone))?.filter((z) => z !== zone && fx.zoneInfo(z))
      .sort((x, y) => fx.fillPct(y) - fx.fillPct(x))[0];
    if (!src) return { ok: false, motiv: 'Nu e nicio zonă asemănătoare de unde să vină lumea.' };
    const r = fx.pair(src, zone);
    if (!r.move) r.move = r.real ? 1 : 50;
    const p = balanceProposal('manual:' + zone + ':' + now.m, r, kind, now.m, 'cold');
    p.manual = true;
    add(p);
    a.journal[0].tip = 'organizator_porneste';
    a.decide(p.id, 'aprob');
    return { ok: true, p };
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
