// Datele panoului lui Selly. Folosește simularea partenerului (sim.js + programul serii) și adaugă
// peste ea vânzările, cozile la puncte și măsurile pe artiști. Totul e SIMULAT, cu seed fix:
// aceleași cifre la fiecare repetiție a pitch-ului.
// stres.js întâi: cu ?stres=1 schimbă configurația în memorie înainte ca simularea să o citească.
import { STRES } from './stres.js';
import { createSim } from '../sim.js';
import { snapshot, clock } from '../metrics.js';
import { currentAct, crowdTarget, modifiersAt, toMinute } from '../schedule.js';
import { ZONES, THRESHOLD, ARTISTS, SCHEDULE, MODE_ARTIST, SCALE } from '../config.js';

// Tot ce nu e public stă aici și se arată pe ecran ca „presupus”.
export const ASSUMED = {
  basket: { bar: 38, food: 45, st: 30 },          // coșul mediu, lei
  rate: { bar: 1.5, food: 1.0, st: 0.8 },         // clienți serviți pe minut de un om
  buy: { bar: 0.010, food: 0.007, st: 0.006 },    // cât din zonă intră la coadă pe minut
  balkMin: 10,                                    // peste atâtea minute de așteptat, o parte renunță
  balkShare: 0.35,                                // cât renunță
};

// m = metri de la ecranul zonei (presupus, pentru „~2 min · 50 m”).
export const POS = [
  { id: 'b1', m: 20, n: 'Bar 1', zone: 'bar', staff: 4, w: 1 },
  { id: 'b2', m: 45, n: 'Bar 2', zone: 'bar', staff: 4, w: 1 },
  { id: 'b3', m: 80, n: 'Bar 3', zone: 'bar', staff: 3, w: 0.7 },
  { id: 'b4', m: 30, n: 'Bar 4', zone: 'bar', staff: 4, w: 1.3 },
  { id: 'f1', m: 15, n: 'Food 1', zone: 'food', staff: 3, w: 1 },
  { id: 'f2', m: 40, n: 'Food 2', zone: 'food', staff: 3, w: 1 },
  { id: 'f3', m: 70, n: 'Food 3', zone: 'food', staff: 2, w: 0.6 },
  { id: 't1', m: 10, n: 'Taraba 1', zone: 'st', staff: 2, w: 1 },
  { id: 't2', m: 35, n: 'Taraba 2', zone: 'st', staff: 2, w: 1 },
  { id: 't3', m: 60, n: 'Taraba 3', zone: 'st', staff: 1, w: 0.8 },
  ...(STRES ? STRES.pos : []),
];

const STAGES = Object.keys(ZONES).filter((z) => ZONES[z].kind === 'stage');
export const capacity = (z) => Math.round(ZONES[z].m2 * THRESHOLD);

// Echilibrarea zonelor: oamenii se mută doar între zone comparabile (scenă ↔ scenă, consum ↔ consum).
export const BALANCE = { hot: 0.8, cold: 0.4 };
export const ZONE_GROUPS = [['main', 's2'], ['bar', 'food', 'st']];
export const comparable = (a, b) => a !== b && ZONE_GROUPS.some((g) => g.includes(a) && g.includes(b));
// Minute de mers între zone, din distanța pe hartă (presupus: ~1 px = 0,6 m, 70 m pe minut).
export const walkMin = (a, b) => {
  const c = (z) => { const s = ZONES[z].spot; return [s[0] + s[2] / 2, s[1] + s[3] / 2]; };
  const [x1, y1] = c(a), [x2, y2] = c(b);
  return Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) * 0.6 / 70));
};
const START = toMinute('20:00');
export const HOURS = [20, 21, 22, 23, 0, 1];
const hourOf = (m) => Math.floor((m % 1440) / 60);

// Seturile din program, cu ora de început și de sfârșit.
const acts = SCHEDULE.map((a) => ({ ...a, start: toMinute(a.at) })).sort((x, y) => x.start - y.start);
export const SETS = acts.filter((a) => MODE_ARTIST[a.mode]).map((a) => {
  const next = acts.find((b) => b.start > a.start);
  const artist = ARTISTS.find((x) => x.id === MODE_ARTIST[a.mode]);
  return { artist, mode: a.mode, stage: artist.stage, at: a.at, start: a.start, end: next ? next.start : a.start + 60 };
});

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createFestival({ seed = 42 } = {}) {
  const rng = mulberry32(seed);
  const poisson = (l) => {
    if (l <= 0) return 0;
    if (l > 30) return Math.max(0, Math.round(l + Math.sqrt(l) * (rng() + rng() + rng() - 1.5) * 2));
    let k = 0, p = 1; const L = Math.exp(-l);
    do { k++; p *= rng(); } while (p > L);
    return k - 1;
  };
  const sim = createSim({ rng, count: 120, speed: 1, startMinute: START });
  const DT = 0.25;
  const f = {
    sim, seed,
    pos: POS.map((p) => ({ ...p, queue: 0, wait: 0, rev: {}, lost: {}, slow: 1 })),
    minutes: [],      // un rând pe minut de festival
    moves: [],        // mutările aprobate
    balances: [],     // echilibrările de zone aprobate
    demo: null,       // scenariul de demo „zonă plină”: { zone, from, until, extra }
  };
  let lastMin = Math.floor(sim.minute), prevTotal = sim.agents.length;

  function minuteDone(m) {
    const snap = snapshot(sim);
    // Echilibrarea se oprește singură când zona plină a coborât la 72% sau cea goală a urcat la 60% (cei deja pe drum mai ajung).
    for (const b of f.balances) {
      if (sim.minute >= b.until) continue;
      const pf = (snap.zones[b.from]?.people || 0) / capacity(b.from), pt = (snap.zones[b.to]?.people || 0) / capacity(b.to);
      if (pf <= 0.72 || pt >= 0.6) { sim.endFlow(b.flow); b.until = sim.minute; b.oprit = clock(m); }
    }
    const arrived = Math.max(0, sim.agents.length - prevTotal); prevTotal = sim.agents.length;
    for (const z of ['bar', 'food', 'st']) {
      const here = f.pos.filter((p) => p.zone === z);
      const sumW = here.reduce((s, p) => s + p.w, 0);
      const people = snap.zones[z]?.people || 0;
      for (const p of here) {
        let arrivals = poisson(people * ASSUMED.buy[z] * p.w / sumW);
        if (p.wait > ASSUMED.balkMin) {
          const gone = Math.round(arrivals * ASSUMED.balkShare);
          arrivals -= gone;
          p.lost[m] = gone * ASSUMED.basket[z];
        }
        p.queue += arrivals;
        const cap = ASSUMED.rate[z] * p.staff * p.slow;
        const served = Math.min(p.queue, Math.round(cap + (rng() - 0.5)));
        p.queue -= served;
        // Peste ~25 de minute de așteptat, oamenii pleacă din coadă: tot vânzare pierdută.
        const maxQ = Math.ceil(cap * 25);
        if (p.queue > maxQ) { p.lost[m] = (p.lost[m] || 0) + (p.queue - maxQ) * ASSUMED.basket[z]; p.queue = maxQ; }
        p.rev[m] = served * ASSUMED.basket[z];
        p.wait = cap > 0 ? p.queue / cap : 99;
      }
    }
    const stageEnergy = {};
    // Toate scenele din configurație (main și s2 primele, ca seed-ul 42 să dea aceleași cifre).
    for (const s of STAGES) {
      const z = snap.zones[s];
      stageEnergy[s] = z ? Math.round(Math.min(1, z.density / THRESHOLD) * 85 + rng() * 15) : 0;
    }
    f.minutes.push({ m, clock: clock(m), mode: sim.mode, total: snap.totalPeople, arrived: arrived * 50, zones: snap.zones, energy: stageEnergy,
      barRev: f.pos.filter((p) => p.zone === 'bar').reduce((s, p) => s + (p.rev[m] || 0), 0) });
  }

  f.tick = () => {
    const act = currentAct(sim.minute);
    if (act.mode !== sim.mode) sim.setMode(act.mode);
    const mods = modifiersAt(sim.minute);
    const demo = f.demo && sim.minute < f.demo.until ? f.demo : null;
    // Demo: în primele 4 minute un val de ~110 oameni simulați intră direct în zonă (au venit pentru
    // ea), apoi zona rămâne puțin mai atractivă. Ei nu sunt scoși de curba de public cât ține demo-ul.
    if (demo) {
      const z = (mods[demo.zone] ??= { mul: 1, add: 0 }); z.add = (z.add || 0) + 2;
      if (sim.minute - demo.from < 4 && demo.extra < 110) { sim.addIn(demo.zone, 7); demo.extra += 7; }
    }
    sim.setModifiers(mods);
    if (demo) sim.approachCount(crowdTarget(sim.minute) + demo.extra);
    else sim.approachCount(crowdTarget(sim.minute));
    sim.step(DT);
    const m = Math.floor(sim.minute);
    if (m !== lastMin) { lastMin = m; minuteDone(m); }
  };
  f.ticksPerMinute = 1 / DT;
  f.runTo = (minute) => { while (sim.minute < minute) f.tick(); };

  // Scenariul pentru demo: un bar rămâne cu un singur om la casă.
  f.slowBar = (id) => { const p = f.pos.find((x) => x.id === id); p.staff = 1; };

  // Scenariul de demo: o zonă se umple pe loc (val de lume direct în zonă), ca regula de echilibrare
  // să se declanșeze în fața juriului. Ține 40 de minute de festival.
  f.demoFull = (zone = 'main') => { f.demo = { zone, from: sim.minute, until: sim.minute + 40, extra: 0 }; };

  // Perechile zonă plină → zonă cu loc liber, din ultimul minut. Cea mai plină întâi; pentru fiecare
  // zonă plină, zona comparabilă cea mai goală.
  f.zoneBalance = () => {
    const now = f.now(); if (!now) return [];
    const fill = (z) => (now.zones[z]?.people || 0) / capacity(z);
    const zs = Object.keys(now.zones).filter((z) => ZONE_GROUPS.some((g) => g.includes(z)));
    const out = [];
    for (const hot of zs.filter((z) => fill(z) >= BALANCE.hot).sort((a, b) => fill(b) - fill(a))) {
      const cold = zs.filter((z) => comparable(hot, z) && fill(z) < BALANCE.cold).sort((a, b) => fill(a) - fill(b))[0];
      if (!cold) continue;
      const hp = now.zones[hot].people, cp = now.zones[cold].people;
      // Câți ar trebui să plece ca zona plină să ajungă la ~70%, fără ca cea goală să treacă de 70%.
      const move = Math.max(0, Math.min(hp - Math.round(capacity(hot) * 0.7), Math.round(capacity(cold) * 0.7) - cp));
      out.push({ from: hot, to: cold, fromN: ZONES[hot].n, toN: ZONES[cold].n, fromPeople: hp, toPeople: cp,
        fromPct: Math.round(fill(hot) * 100), toPct: Math.round(fill(cold) * 100), move: Math.round(move / 50) * 50, walk: walkMin(hot, cold) });
    }
    return out;
  };
  // „Aprob” pe echilibrare: oamenii pornesc treptat din zona plină spre cea goală, 15 minute.
  f.balance = (r) => {
    // Cel mult cât încape în zona goală până la 65% (oamenii simulați: 1 punct = SCALE oameni).
    const room = Math.max(1, Math.round((capacity(r.to) * 0.65 - r.toPeople) / SCALE));
    const fl = sim.addFlow({ from: r.from, to: r.to, minutes: 15, max: room });
    f.balances.push({ ...r, at: clock(sim.minute), m: Math.floor(sim.minute), until: fl.until, flow: fl });
  };
  f.activeBalances = () => f.balances.filter((b) => sim.minute < b.until);

  f.now = () => f.minutes[f.minutes.length - 1];
  const lastN = (n) => f.minutes.slice(-n);

  // Lei pe ultima oră și pierderea estimată pe ultima oră, pentru fiecare punct.
  f.posStats = () => {
    const ms = lastN(60).map((x) => x.m);
    return f.pos.map((p) => ({
      ...p,
      perHour: ms.reduce((s, m) => s + (p.rev[m] || 0), 0) * 60 / Math.max(1, ms.length),
      lostHour: ms.reduce((s, m) => s + (p.lost[m] || 0), 0) * 60 / Math.max(1, ms.length),
    }));
  };

  // Harta punct × oră, în lei pe oră (orele începute se scalează la o oră întreagă).
  f.heat = () => f.pos.map((p) => HOURS.map((h) => {
    const ms = f.minutes.filter((x) => hourOf(x.m) === h);
    if (!ms.length) return null;
    return Math.round(ms.reduce((s, x) => s + (p.rev[x.m] || 0), 0) * 60 / ms.length);
  }));

  // Recomandarea: un punct cu peste 10 min și unul de același fel cu sub 3 min și cel puțin 2 oameni.
  f.recommendations = () => {
    const st = f.posStats();
    const out = [];
    const m = Math.floor(sim.minute);
    // După o mutare, punctul primește 10 minute să-și golească coada înainte de altă propunere.
    const recent = new Set(f.moves.filter((x) => m - x.m < 10).map((x) => x.to));
    for (const a of st.filter((p) => p.wait > 10 && !recent.has(p.id)).sort((x, y) => y.lostHour - x.lostHour)) {
      const b = st.filter((p) => p.zone === a.zone && p.wait < 3 && p.staff >= 2).sort((x, y) => x.wait - y.wait)[0];
      if (!b) continue;
      const n = b.staff >= 4 ? 2 : 1;
      out.push({ from: b.id, fromN: b.n, to: a.id, toN: a.n, n, lostHour: Math.round(a.lostHour), wait: Math.round(a.wait) });
    }
    return out;
  };
  f.approve = (r) => {
    const a = f.pos.find((p) => p.id === r.to), b = f.pos.find((p) => p.id === r.from);
    b.staff -= r.n; a.staff += r.n;
    f.moves.push({ ...r, at: clock(sim.minute), m: Math.floor(sim.minute) });
  };

  // Măsurile pe artist, calculate pe fereastra setului.
  f.artists = () => {
    const off = f.minutes.filter((x) => !MODE_ARTIST[x.mode]);
    const base = off.reduce((s, x) => s + x.barRev, 0) / Math.max(1, off.length);
    return SETS.map((s) => {
      const ms = f.minutes.filter((x) => x.m >= s.start && x.m < s.end);
      if (!ms.length) return { ...s, state: 'urmeaza' };
      const ppl = ms.map((x) => x.zones[s.stage]?.people || 0);
      const peak = Math.max(...ppl);
      const energy = ms.map((x) => x.energy[s.stage] || 0);
      const barMin = ms.reduce((t, x) => t + x.barRev, 0) / ms.length;
      return {
        ...s,
        state: f.now().m < s.end - 1 ? 'acum' : 'gata',
        energy, energyAvg: Math.round(energy.reduce((a, b) => a + b, 0) / energy.length),
        stay: peak ? ppl[ppl.length - 1] / peak : 0,
        barIndex: base ? barMin / base - 1 : null,
        fans: Math.round(peak * 0.004 * (0.6 + energy.reduce((a, b) => a + b, 0) / energy.length / 100)),
      };
    });
  };

  return f;
}
