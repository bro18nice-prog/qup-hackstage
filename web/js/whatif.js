// „Ce-ar fi dacă”: rulează aceeași seară de două ori (cu măsura și fără ea) și compară rezultatele.
import { CAMERAS, ZONES, SCALE, THRESHOLD, WHATIF_MINUTES } from './config.js';
import { cloneSim } from './sim.js';
import { currentAct, modifiersAt, crowdTarget } from './schedule.js';

function runFuture(sim, { minutes, auto, seed, poi }) {
  const s = cloneSim(sim, seed);
  if (poi) s.addPoi(poi);
  const poiId = poi ? s.pois[s.pois.length - 1].id : null;
  const end = s.minute + minutes;
  const sums = CAMERAS.map(() => 0);
  const over = CAMERAS.map(() => 0);
  let poiSum = 0, samples = 0, lastM = Math.floor(s.minute);
  s.speed = 4;
  while (s.minute < end) {
    if (auto) {
      const act = currentAct(s.minute);
      if (act.mode !== s.mode) s.setMode(act.mode);
      s.setModifiers(modifiersAt(s.minute));
      s.approachCount(crowdTarget(s.minute));
    }
    s.step(0.05);
    const m = Math.floor(s.minute);
    if (m !== lastM) {
      lastM = m;
      const c = s.countCameras();
      c.forEach((n, i) => {
        const d = n * SCALE / ZONES[CAMERAS[i].z].m2;
        sums[i] += d;
        if (d > THRESHOLD) over[i] += 1;
      });
      if (poiId) poiSum += (s.countPois().find((p) => p.id === poiId)?.dots || 0) * SCALE;
      samples++;
    }
  }
  return { density: sums.map((v) => v / samples), over, poiPeople: poiSum / samples };
}

const avg = (runs, pick) => runs.reduce((a, r) => a + pick(r), 0) / runs.length;

export function whatIf(sim, poi, { auto = true, minutes = WHATIF_MINUTES, seeds = [11, 23, 37, 41, 59] } = {}) {
  const withRuns = seeds.map((seed) => runFuture(sim, { minutes, auto, seed, poi }));
  const withoutRuns = seeds.map((seed) => runFuture(sim, { minutes, auto, seed, poi: null }));

  const zones = CAMERAS.map((c, i) => {
    const before = avg(withoutRuns, (r) => r.density[i]);
    const after = avg(withRuns, (r) => r.density[i]);
    return {
      zone: c.z, name: ZONES[c.z].n,
      before: Math.round(before * 100) / 100,
      after: Math.round(after * 100) / 100,
      changePct: before > 0.05 ? Math.round((after - before) / before * 100) : null,
      overBefore: Math.round(avg(withoutRuns, (r) => r.over[i])),
      overAfter: Math.round(avg(withRuns, (r) => r.over[i])),
    };
  });

  const changed = zones
    .filter((z) => Math.abs(z.after - z.before) >= 0.1 || (z.changePct != null && Math.abs(z.changePct) >= 15))
    .sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before))
    .slice(0, 4);

  const queue = (k) => {
    const z = zones.find((x) => x.zone === k);
    return z && (z.before > 1.5 || z.after > 1.5) ? { name: z.name, before: Math.round(Math.max(0, z.before) * 4), after: Math.round(Math.max(0, z.after) * 4) } : null;
  };

  return {
    minutes,
    poiPeople: Math.round(avg(withRuns, (r) => r.poiPeople) / 50) * 50,
    changed,
    overBefore: zones.reduce((a, z) => a + z.overBefore, 0),
    overAfter: zones.reduce((a, z) => a + z.overAfter, 0),
    queues: ['bar', 'food'].map(queue).filter(Boolean),
  };
}
