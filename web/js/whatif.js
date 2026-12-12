// „Ce-ar fi dacă”: rulează aceeași seară de două ori (cu măsura și fără ea) și compară rezultatele.
import { CAMERAS, ZONES, SCALE, THRESHOLD, WHATIF_MINUTES, POI_TYPES } from './config.js';
import { cloneSim } from './sim.js';
import { currentAct, modifiersAt, crowdTarget } from './schedule.js';

function runFuture(sim, { minutes, auto, seed, poi }) {
  const s = cloneSim(sim, seed);
  if (poi) s.addPoi(poi);
  const poiId = poi ? s.pois[s.pois.length - 1].id : null;
  const end = s.minute + minutes;
  const sums = CAMERAS.map(() => 0);
  const sq = CAMERAS.map(() => 0);
  const peak = CAMERAS.map(() => 0);
  let spread = 0;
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
      const ds = c.map((n, i) => n * SCALE / ZONES[CAMERAS[i].z].m2);
      ds.forEach((d, i) => {
        sums[i] += d;
        sq[i] += d * d;
        if (d > peak[i]) peak[i] = d;
        if (d > THRESHOLD) over[i] += 1;
      });
      // Dezechilibrul între zone: abaterea standard a densităților (fără intrare).
      const zs = ds.filter((_, i) => CAMERAS[i].z !== 'ent');
      const mean = zs.reduce((a, v) => a + v, 0) / zs.length;
      spread += Math.sqrt(zs.reduce((a, v) => a + (v - mean) ** 2, 0) / zs.length);
      if (poiId) poiSum += (s.countPois().find((p) => p.id === poiId)?.dots || 0) * SCALE;
      samples++;
    }
  }
  return {
    density: sums.map((v) => v / samples),
    fluct: sums.map((v, i) => Math.sqrt(Math.max(0, sq[i] / samples - (v / samples) ** 2))),
    peak, over, poiPeople: poiSum / samples, spread: spread / samples,
  };
}

const avg = (runs, pick) => runs.reduce((a, r) => a + pick(r), 0) / runs.length;

export function whatIf(sim, poi, { auto = true, minutes = WHATIF_MINUTES, seeds = [11, 23, 37, 41, 59, 67, 73, 89, 97, 101] } = {}) {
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
      fluctBefore: Math.round(avg(withoutRuns, (r) => r.fluct[i]) * 100) / 100,
      fluctAfter: Math.round(avg(withRuns, (r) => r.fluct[i]) * 100) / 100,
      peakBefore: Math.round(avg(withoutRuns, (r) => r.peak[i]) * 100) / 100,
      peakAfter: Math.round(avg(withRuns, (r) => r.peak[i]) * 100) / 100,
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

  // Zona cea mai legată de măsură: cea din care preia public sau cea în care e pusă.
  const t = POI_TYPES[poi.type];
  let focusZone = t.split ? t.split.zone : null;
  if (!focusZone) for (const k in ZONES) { const sp = ZONES[k].spot; if (poi.x >= sp[0] - 12 && poi.x <= sp[0] + sp[2] + 12 && poi.y >= sp[1] - 12 && poi.y <= sp[1] + sp[3] + 12) focusZone = k; }
  const focus = zones.find((z) => z.zone === focusZone) || null;

  return {
    minutes,
    focus,
    spreadBefore: Math.round(avg(withoutRuns, (r) => r.spread) * 100) / 100,
    spreadAfter: Math.round(avg(withRuns, (r) => r.spread) * 100) / 100,
    poiPeople: Math.round(avg(withRuns, (r) => r.poiPeople) / 50) * 50,
    changed,
    overBefore: zones.reduce((a, z) => a + z.overBefore, 0),
    overAfter: zones.reduce((a, z) => a + z.overAfter, 0),
    queues: ['bar', 'food'].map(queue).filter(Boolean),
  };
}
