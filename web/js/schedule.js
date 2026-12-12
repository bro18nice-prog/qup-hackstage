// Programul automat al serii: ce cântă acum, ce urmează, câți oameni sunt pe teren, ce incidente sunt active.
import { SCHEDULE, CROWD_CURVE, INCIDENTS } from './config.js';

// '22:45' -> 1365 minute. Orele de dimineață (înainte de 12:00) sunt după miezul nopții.
export function toMinute(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const v = h * 60 + m;
  return h < 12 ? v + 1440 : v;
}

const acts = SCHEDULE.map((a) => ({ ...a, start: toMinute(a.at) })).sort((x, y) => x.start - y.start);
const curve = CROWD_CURVE.map(([t, n]) => [toMinute(t), n]);
const incidents = INCIDENTS.map((i) => ({ ...i, start: toMinute(i.at), end: toMinute(i.at) + i.minutes }));

export function currentAct(minute) {
  let cur = acts[0];
  for (const a of acts) if (a.start <= minute) cur = a;
  return cur;
}

export function nextAct(minute) {
  const n = acts.find((a) => a.start > minute);
  return n ? { label: n.label, at: n.at, inMinutes: Math.round(n.start - minute) } : null;
}

export function crowdTarget(minute) {
  if (minute <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [t1, n1] = curve[i], [t0, n0] = curve[i - 1];
    if (minute <= t1) return n0 + (n1 - n0) * (minute - t0) / (t1 - t0);
  }
  return curve[curve.length - 1][1];
}

export function activeIncidents(minute) {
  return incidents.filter((i) => minute >= i.start && minute < i.end);
}

// Combină efectele incidentelor active într-un singur set de modificatori pentru simulare.
export function modifiersAt(minute) {
  const mods = {};
  for (const inc of activeIncidents(minute)) {
    for (const [zone, e] of Object.entries(inc.effect)) {
      const m = (mods[zone] ??= { mul: 1, add: 0 });
      if (e.mul != null) m.mul *= e.mul;
      if (e.add != null) m.add += e.add;
    }
  }
  return mods;
}
