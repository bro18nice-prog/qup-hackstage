// Test rapid: rulează simularea fără browser și verifică indicatorii și regulile.
// Rulare: node tests/smoke.mjs
import assert from 'node:assert/strict';
import { createSim } from '../web/js/sim.js';
import { snapshot, createMetrics } from '../web/js/metrics.js';
import { ruleInsights, verifyInsight, allowedNumbers } from '../web/js/insights.js';

let seed = 42;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const sim = createSim({ count: 240, speed: 1, rng });
const metrics = createMetrics();

function run(minutes) {
  let last = -1;
  for (let i = 0; i < minutes * 20; i++) {
    sim.step(0.05);
    const m = Math.floor(sim.minute);
    if (m !== last) { last = m; metrics.push(snapshot(sim)); }
  }
}

run(15);
sim.setMode('A');
run(40);
let f = metrics.facts();
assert.ok(f.currentSet, 'setul Artist A ar trebui să fie activ');
assert.ok(f.zones.main.density > f.zones.chill.density, 'la concert, scena e mai plină decât zona chill');
console.log('Concert A:', f.busiest, 'alerte:', f.alerts.length, 'retenție:', f.currentSet.retentionPct + '%');

sim.setMode('P');
run(25);
f = metrics.facts();
assert.equal(metrics.sets().length, 1, 'setul A ar trebui să fie încheiat');
console.log('Pauză:', 'bar', f.zones.bar.density, 'food', f.zones.food.density, 'cozi:', f.queues.length, 'flux:', JSON.stringify(f.flow));

const rules = ruleInsights(f);
assert.ok(rules.length > 0, 'regulile ar trebui să producă concluzii');
const allowed = allowedNumbers(f);
for (const r of rules) assert.ok(verifyInsight(r, allowed).ok, 'regulile folosesc doar cifre din date: ' + r.dovezi);
assert.equal(verifyInsight({ titlu: 'Test', dovezi: '9876 persoane', actiune: '' }, allowed).ok, false, 'o cifră inventată trebuie respinsă');

console.log('\nConcluzii din reguli:');
for (const r of rules) console.log(`- [${r.prioritate}] ${r.titlu} | ${r.dovezi} | ${r.actiune}`);
console.log('\nToate testele au trecut.');

// Seara completă pe programul automat, cu incidentele de test.
import { currentAct, crowdTarget, modifiersAt, toMinute } from '../web/js/schedule.js';
const s2 = createSim({ count: 120, speed: 1, rng });
const m2 = createMetrics();
const seen = {};
let lastM = -1;
while (s2.minute < toMinute('00:30')) {
  const act = currentAct(s2.minute);
  if (act.mode !== s2.mode) s2.setMode(act.mode);
  s2.setModifiers(modifiersAt(s2.minute));
  s2.approachCount(crowdTarget(s2.minute));
  s2.step(0.05);
  const m = Math.floor(s2.minute);
  if (m !== lastM) {
    lastM = m;
    m2.push(snapshot(s2));
    const f2 = m2.facts();
    const at = f2.clock;
    if (['21:02', '22:05', '23:00', '23:18'].includes(at)) {
      seen[at] = {
        oameni: f2.totalPeople,
        ent: f2.zones.ent.density, bar: f2.zones.bar.density, main: f2.zones.main.density,
        alerte: f2.alerts.map((a) => a.zone).join(', ') || '-',
        set: f2.currentSet ? `${f2.currentSet.artist} ${f2.currentSet.retentionPct}%` : '-',
        flux: f2.flow ? `${f2.flow.from} -> ${f2.flow.to}` : '-',
        cozi: f2.queues.map((q) => q.zone).join(', ') || '-',
      };
    }
  }
}
console.log('\nSeara automată:');
console.table(seen);
console.log('Seturi încheiate:', m2.sets().map((x) => `${x.artist} vârf ${x.peakPeople}, retenție ${x.retentionPct}%`).join(' | '));
