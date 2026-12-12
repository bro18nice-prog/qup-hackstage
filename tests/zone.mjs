// Echilibrarea zonelor: regula agentului, pragul anti-spam, prioritatea alertei de siguranță și
// mutarea oamenilor în simulare după aprobare (seed 42, fără browser).
// Rulare: node tests/zone.mjs
import assert from 'node:assert/strict';
import { createFestival, capacity, walkMin, comparable } from '../web/js/panou/data.js';
import { createAgent, arrowTo, inOrdine } from '../web/js/panou/agent.js';
import { toMinute } from '../web/js/schedule.js';

const pct = (f, z) => Math.round(f.now().zones[z].people / capacity(z) * 100);

// Panoul: festivalul + agentul chemat o dată pe minut de festival.
function setup() {
  const box = { f: createFestival({ seed: 42 }) };
  const agent = createAgent(() => box.f);
  let last = -1;
  box.until = (min) => {
    while (box.f.sim.minute < min) {
      box.f.tick();
      const m = box.f.now()?.m;
      if (m != null && m !== last) { last = m; agent.step(); }
    }
  };
  return { box, agent };
}
const balances = (agent) => agent.proposals.filter((p) => p.tip === 'echilibreaza');

// 1) Fără aprobare, simularea e aceeași: seed 42 dă exact aceleași cifre, fără nicio mutare.
{
  const a = createFestival({ seed: 42 }), b = createFestival({ seed: 42 });
  a.runTo(toMinute('23:30')); b.runTo(toMinute('23:30'));
  assert.equal(JSON.stringify(a.minutes), JSON.stringify(b.minutes), 'seed 42 trebuie să fie determinist');
  assert.equal(a.sim.flows.length, 0, 'fără aprobare nu există nicio mutare');
  console.log('Determinist: OK (', a.minutes.length, 'minute identice )');
}

// Ajutoarele: zone comparabile, săgeată, minute de mers.
assert.ok(comparable('main', 's2') && comparable('bar', 'food') && !comparable('main', 'bar'), 'doar zone comparabile');
assert.equal(arrowTo('main', 's2'), '→'); assert.equal(arrowTo('bar', 'food'), '←');
assert.ok(walkMin('main', 's2') >= 1 && walkMin('main', 's2') <= 5);

// 2) Regula: la 22:25 Bar central e plin (~100%), Food court aproape gol → „Echilibrează”.
{
  const { box, agent } = setup();
  box.until(toMinute('22:27'));
  const p = balances(agent).find((x) => x.rec.from === 'bar');
  assert.ok(p, 'agentul trebuie să propună echilibrarea barului');
  assert.equal(p.rec.to, 'food');
  assert.ok(p.rec.fromPct >= 80 && p.rec.toPct < 40, `prag: ${p.rec.fromPct}% → ${p.rec.toPct}%`);
  assert.equal(p.status, 'asteapta');
  assert.match(p.ecran.text, /Food court: loc liber, \d min pe jos/);
  assert.ok(p.parghii.some((x) => /Ofertă -15%/.test(x)), 'în zona goală de consum vine și o ofertă');
  assert.match(p.pred.text, /Bar central sub 80% în 10 min/);
  console.log('Regula:', p.ce, '·', p.deCe);

  // 3) Anti-spam: refuzată, aceeași pereche nu mai apare 15 minute, deși regula ar vrea s-o propună.
  agent.decide(p.id, 'refuz', 'Nu acum');
  const key = p.key, n0 = agent.proposals.filter((x) => x.key === key).length;
  let wanted = 0;
  for (let i = 1; i <= 14; i++) { box.until(p.m + i + 0.5); if (box.f.zoneBalance().some((r) => r.from === 'bar' && r.to === 'food')) wanted++; }
  assert.equal(agent.proposals.filter((x) => x.key === key).length, n0, 'nu mai des de o dată la 15 min pe pereche');
  assert.ok(wanted > 0, 'în fereastră regula ar fi vrut să propună din nou');
  console.log(`Anti-spam (simulare): ${wanted} minute cu barul plin lângă food court gol, 0 propuneri noi`);
}

// 3b) Anti-spam pe o perechă care rămâne mereu dezechilibrată: o propunere la 0, 15, 30 min.
{
  let m = 0;
  const zones = { bar: { name: 'Bar central', people: 3400 }, food: { name: 'Food court', people: 400 } };
  const pair = { from: 'bar', to: 'food', fromN: 'Bar central', toN: 'Food court', fromPeople: 3400, toPeople: 400, fromPct: 97, toPct: 10, move: 900, walk: 4 };
  const fake = { now: () => ({ m, clock: String(m), zones }), zoneBalance: () => [pair], recommendations: () => [], posStats: () => [], pos: [] };
  const agent = createAgent(() => fake);
  const at = [];
  for (m = 0; m <= 44; m++) { const n = agent.proposals.length; agent.step(); if (agent.proposals.length > n) at.push(m); }
  assert.deepEqual(at, [0, 15, 30], `propuneri la minutele ${at}`);
  console.log('Anti-spam (pereche fixă): propuneri la minutele', at.join(', '));
}

// 4) Prioritate: la 23:10 Scena principală trece de 100% → alerta de siguranță e propusă înaintea echilibrării.
{
  const { box, agent } = setup();
  box.until(toMinute('23:12'));
  const alert = agent.proposals.find((x) => x.key === 'zona:main');
  const bal = balances(agent).find((x) => x.rec.from === 'main');
  assert.ok(alert && bal, 'și alerta, și echilibrarea');
  // Echilibrarea vine de la 80%, deci de obicei înaintea alertei; pe ecran alerta stă totuși prima.
  const order = inOrdine([bal, alert, ...agent.proposals.filter((x) => x.bani)]);
  assert.equal(order[0], alert, 'alerta de siguranță e prima pe panou și pe telefon');
  assert.equal(order[1], bal, 'echilibrarea vine imediat după');
  assert.equal(bal.rec.to, 's2');
  console.log('Prioritate: alerta', alert.ora, 'apoi', bal.ce);
}

// 5) Mutarea după aprobare: treptat, zona plină scade, cea goală crește, predicția iese.
{
  const run = (approve) => {
    const { box, agent } = setup();
    box.until(toMinute('22:27'));
    const p = balances(agent).find((x) => x.rec.from === 'bar');
    const start = box.f.now().m, t0 = { bar: pct(box.f, 'bar'), food: pct(box.f, 'food') };
    if (approve) agent.decide(p.id, 'aprob');
    const trail = [];
    for (let i = 1; i <= 11; i++) { box.until(start + i + 0.5); trail.push(pct(box.f, 'bar')); }
    return { p, t0, trail, food: pct(box.f, 'food'), box, agent };
  };
  const yes = run(true), no = run(false);
  assert.equal(yes.box.f.sim.flows.length, 1, 'aprobarea pornește mutarea');
  assert.equal(no.box.f.sim.flows.length, 0, 'fără aprobare, nimic nu se mută');
  // Treptat: în primul minut zona nu se golește dintr-odată.
  assert.ok(yes.t0.bar - yes.trail[0] < 15, `nu dintr-odată: ${yes.t0.bar}% → ${yes.trail[0]}%`);
  assert.ok(yes.trail[9] < 80, `după 10 min barul sub 80%: ${yes.trail.join(' ')}`);
  assert.ok(yes.food > yes.t0.food + 15, `food court crește: ${yes.t0.food}% → ${yes.food}%`);
  assert.ok(no.trail[9] > yes.trail[9] + 20, `fără aprobare barul rămâne plin: ${no.trail[9]}% față de ${yes.trail[9]}%`);
  assert.ok(yes.p.verificat, 'predicția s-a verificat singură după 10 min');
  assert.equal(yes.p.verificat.nimerit, true, `predicția: ${yes.p.pred.text}, real ${yes.p.verificat.real}%`);
  assert.ok(yes.agent.snapshot().screens.some((s) => s.zona === 'bar' && /loc liber/.test(s.text)), 'ecranul barului arată săgeata');
  assert.ok(yes.agent.snapshot().screens.some((s) => s.zona === 'food' && /-15%/.test(s.text)), 'ecranul food court arată oferta');
  console.log('Mutare: bar', yes.t0.bar + '% →', yes.trail.join(' '), '| fără aprobare:', no.trail.join(' '));
}

// 6) Butonul de demo: „Scena principală plină” declanșează regula în câteva minute, iar după
// aprobare (chiar cu 3 minute de festival de gândire) predicția iese.
{
  const { box, agent } = setup();
  box.until(toMinute('20:30'));
  box.f.demoFull('main');
  let p = null;
  for (let i = 1; i <= 15 && !p; i++) { box.until(toMinute('20:30') + i); p = balances(agent).find((x) => x.rec.from === 'main'); }
  assert.ok(p, 'demo: regula trebuie să se declanșeze în 15 minute');
  assert.equal(p.rec.to, 's2');
  assert.ok(p.parghii.some((x) => /Anunț pe ecranul/.test(x)), 'la scenă vine și anunțul pe ecranul scenei');
  box.until(p.m + 3.5);
  assert.equal(p.status, 'asteapta');
  agent.decide(p.id, 'aprob');
  box.until(p.pred.la + 1);
  assert.ok(p.verificat, 'predicția demo s-a verificat');
  console.log('Demo: propus la', p.ora, `(${p.rec.fromPct}% → ${p.rec.toPct}%), verificat: real ${p.verificat.real}%,`, p.verificat.nimerit ? 'a nimerit' : 'a ratat');
  assert.equal(p.verificat.nimerit, true, 'demo: Scena principală sub 80% la 10 min după aprobare');
}

console.log('tests/zone.mjs: toate verificările au trecut.');
