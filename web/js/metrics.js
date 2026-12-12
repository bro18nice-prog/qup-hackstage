// Transformă numărătorile camerelor în indicatori. Toate cifrele se calculează aici,
// iar LLM-ul doar le interpretează.
import { ZONES, CAMERAS, SCALE, THRESHOLD, ARTISTS, MODE_NAMES, MODE_ARTIST } from './config.js';

const pad = (n) => String(n).padStart(2, '0');
export const clock = (m) => {
  const x = ((Math.floor(m) % 1440) + 1440) % 1440;
  return pad(Math.floor(x / 60)) + ':' + pad(x % 60);
};
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;

// Formatul de date dintre simulare și dashboard (un instantaneu pe minut de festival).
export function snapshot(sim) {
  const counts = sim.countCameras();
  const zones = {};
  CAMERAS.forEach((c, i) => {
    const z = ZONES[c.z];
    const people = counts[i] * SCALE;
    zones[c.z] = { name: z.n, camera: c.n, kind: z.kind, people, density: r2(people / z.m2), m2: z.m2 };
  });
  return {
    minute: Math.floor(sim.minute),
    clock: clock(sim.minute),
    mode: sim.mode,
    modeName: MODE_NAMES[sim.mode],
    totalPeople: sim.agents.length * SCALE,
    zones,
  };
}

export function createMetrics() {
  const hist = [];
  const overMinutes = {};
  const sets = [];
  let current = null;

  const artistById = (id) => ARTISTS.find((a) => a.id === id);

  function closeSet(snap) {
    if (!current) return;
    const z = snap.zones[current.zone] || { people: 0 };
    current.end = snap.clock;
    current.endPeople = z.people;
    current.retentionPct = current.peakPeople ? Math.round(z.people / current.peakPeople * 100) : 0;
    current.avgDensity = current.samples ? r2(current.densitySum / current.samples) : 0;
    delete current.densitySum;
    delete current.samples;
    sets.push(current);
    current = null;
  }

  function push(snap) {
    const prev = hist[hist.length - 1];
    const dt = prev ? Math.max(0, snap.minute - prev.minute) : 0;
    for (const k in snap.zones) {
      overMinutes[k] = snap.zones[k].density > THRESHOLD ? (overMinutes[k] || 0) + dt : 0;
    }

    const artistId = MODE_ARTIST[snap.mode];
    if (!current || current.artistId !== artistId) {
      // Setul se închide cu ultimul minut în care încă rula, nu cu primul minut de după.
      if (current) closeSet(prev || snap);
      if (artistId) {
        const a = artistById(artistId);
        current = {
          artistId, artist: a.name, zone: a.stage, stage: ZONES[a.stage].n,
          start: snap.clock, peakPeople: 0, peakClock: snap.clock, peakDensity: 0,
          minutesOverThreshold: 0, densitySum: 0, samples: 0,
        };
      }
    }
    if (current) {
      const z = snap.zones[current.zone];
      if (z.people > current.peakPeople) { current.peakPeople = z.people; current.peakClock = snap.clock; current.peakDensity = z.density; }
      if (z.density > THRESHOLD) current.minutesOverThreshold += dt;
      current.densitySum += z.density;
      current.samples++;
    }

    hist.push(snap);
    if (hist.length > 240) hist.shift();
  }

  // Instantaneul cel mai recent de acum cel puțin `minutes` minute.
  function ago(minutes) {
    const now = hist[hist.length - 1];
    if (!now) return null;
    for (let i = hist.length - 1; i >= 0; i--) if (now.minute - hist[i].minute >= minutes) return hist[i];
    return null;
  }

  // Toate faptele pe care le vede dashboard-ul și LLM-ul. Cifrele sunt deja rotunjite.
  function facts() {
    const now = hist[hist.length - 1];
    if (!now) return null;
    const entries = Object.entries(now.zones);
    const byDensity = [...entries].sort((a, b) => b[1].density - a[1].density);
    // Intrarea și toaletele nu contează ca „zone evitate”: sunt de trecere.
    const candidates = byDensity.filter(([k]) => k !== 'ent' && k !== 'wc');
    const emptiestZ = candidates[candidates.length - 1][1];

    const zones = {};
    for (const [k, z] of entries) {
      let peakDensity = 0, peakClock = now.clock;
      for (const s of hist) if (s.zones[k].density > peakDensity) { peakDensity = s.zones[k].density; peakClock = s.clock; }
      const before = ago(30);
      zones[k] = {
        name: z.name, people: z.people, density: z.density, m2: z.m2,
        peakDensity: r2(peakDensity), peakClock,
        minutesOverThreshold: Math.round(overMinutes[k] || 0),
        change30minPeople: before ? z.people - before.zones[k].people : null,
      };
    }

    let flow = null;
    const old = ago(10);
    if (old) {
      const deltas = entries.map(([k, z]) => [k, z.people - old.zones[k].people]);
      const gain = deltas.reduce((m, d) => (d[1] > m[1] ? d : m));
      const loss = deltas.reduce((m, d) => (d[1] < m[1] ? d : m));
      if (gain[1] >= 300 && loss[1] <= -300) {
        flow = { windowMinutes: 10, from: ZONES[loss[0]].n, lostPeople: -loss[1], to: ZONES[gain[0]].n, gainedPeople: gain[1] };
      }
    }

    const queues = ['food', 'bar']
      .filter((k) => now.zones[k].density > 1.5)
      .map((k) => {
        const other = k === 'food' ? 'bar' : 'food';
        return { zone: ZONES[k].n, density: now.zones[k].density, waitMinutes: Math.round(now.zones[k].density * 4), otherServiceZone: ZONES[other].n, otherDensity: now.zones[other].density };
      });

    return {
      clock: now.clock,
      scenario: now.modeName,
      totalPeople: now.totalPeople,
      thresholdPerM2: THRESHOLD,
      busiest: { zone: byDensity[0][1].name, density: byDensity[0][1].density, people: byDensity[0][1].people },
      emptiest: { zone: emptiestZ.name, density: emptiestZ.density, people: emptiestZ.people },
      alerts: entries.filter(([, z]) => z.density > THRESHOLD).map(([k, z]) => ({ zone: z.name, kind: z.kind, density: z.density, minutesOverThreshold: Math.round(overMinutes[k] || 0) })),
      flow,
      queues,
      currentSet: current ? {
        artist: current.artist, stage: current.stage, start: current.start,
        peopleNow: now.zones[current.zone].people, peakPeople: current.peakPeople, peakClock: current.peakClock,
        retentionPct: current.peakPeople ? Math.round(now.zones[current.zone].people / current.peakPeople * 100) : 100,
        minutesOverThreshold: Math.round(current.minutesOverThreshold),
      } : null,
      finishedSets: sets.slice(-3).map((s) => ({
        artist: s.artist, stage: s.stage, start: s.start, end: s.end, peakPeople: s.peakPeople, peakClock: s.peakClock,
        endPeople: s.endPeople, retentionPct: s.retentionPct, avgDensity: s.avgDensity, minutesOverThreshold: Math.round(s.minutesOverThreshold),
      })),
      zones,
    };
  }

  return { hist, push, facts, sets: () => sets, current: () => current };
}

export { r1, r2 };
