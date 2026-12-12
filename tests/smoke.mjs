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
