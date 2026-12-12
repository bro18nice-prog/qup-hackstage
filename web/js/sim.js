// Simularea mulțimii și camerele virtuale. Nu depinde de browser, deci se poate testa în Node.
import { ZONES, MODES, CAMERAS, MODE_ARTIST, ARTISTS } from './config.js';

// Este punctul (x, y) în câmpul vizual al camerei?
export function inCone(c, x, y) {
  const dx = x - c.x, dy = y - c.y;
  if (Math.hypot(dx, dy) > c.r) return false;
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  const diff = ((angle - c.a + 540) % 360) - 180;
  return Math.abs(diff) <= c.f / 2;
}

export function createSim(opts = {}) {
  const rng = opts.rng || Math.random;
  const sim = {
    agents: [],
    mode: 'normal',
    // Modificatori din incidente: { zona: { mul, add } }.
    modifiers: {},
    speed: opts.speed ?? 2,
    // Minutul festivalului: o secundă reală la viteza 1 = un minut.
    minute: opts.startMinute ?? 20 * 60,
  };

  const pointIn = (z) => {
    const s = ZONES[z].spot;
    return [s[0] + rng() * s[2], s[1] + rng() * s[3]];
  };

  const pickZone = () => {
    const base = MODES[sim.mode];
    const w = {};
    let total = 0;
    for (const k in base) {
      const m = sim.modifiers[k];
      w[k] = Math.max(0, base[k] * (m ? m.mul : 1) + (m ? m.add : 0));
      total += w[k];
    }
    let r = rng() * total;
    for (const k in w) { r -= w[k]; if (r <= 0) return k; }
    return 'main';
  };

  const dwellFor = (z) => {
    const artist = ARTISTS.find((x) => x.id === MODE_ARTIST[sim.mode]);
    if (artist && z === artist.stage) {
      const m = sim.modifiers[z];
      // Dacă la scenă e o problemă, oamenii stau mai puțin.
      return (m && m.mul < 1 ? 3 + rng() * 6 : 15 + rng() * 25);
    }
    if (sim.mode === 'P' && (z === 'food' || z === 'bar')) return 6 + rng() * 8;
    return 3 + rng() * 6;
  };

  const add = (n) => {
    for (let i = 0; i < n; i++) {
      const [x, y] = pointIn('ent');
      sim.agents.push({ x, y, tx: x, ty: y, zone: 'ent', dwell: rng() * 6, moving: false, speed: 22 + rng() * 25 });
    }
  };

  sim.setCount = (n) => {
    if (n > sim.agents.length) add(n - sim.agents.length);
    else sim.agents.length = n;
  };

  sim.setMode = (m) => {
    if (!MODES[m]) return;
    sim.mode = m;
    // O parte din oameni reacționează imediat la schimbarea programului.
    for (const a of sim.agents) if (!a.moving && rng() < 0.7) a.dwell = Math.min(a.dwell, rng() * 3);
  };

  // Aplică modificatorii incidentelor; o parte din oameni reacționează imediat.
  sim.setModifiers = (mods) => {
    const key = JSON.stringify(mods);
    if (key === sim._modsKey) return;
    sim._modsKey = key;
    sim.modifiers = mods;
    for (const a of sim.agents) if (!a.moving && rng() < 0.5) a.dwell = Math.min(a.dwell, rng() * 4);
  };

  // Schimbă treptat numărul de oameni (sosiri pe la intrare, plecări aleatoare).
  sim.approachCount = (target, maxStep = 2) => {
    const diff = Math.round(target) - sim.agents.length;
    if (diff > 0) add(Math.min(diff, maxStep));
    else if (diff < 0) for (let i = 0; i < Math.min(-diff, maxStep); i++) sim.agents.splice(Math.floor(rng() * sim.agents.length), 1);
  };

  sim.step = (dt) => {
    const k = dt * sim.speed;
    for (const a of sim.agents) {
      if (a.moving) {
        const dx = a.tx - a.x, dy = a.ty - a.y, d = Math.hypot(dx, dy), stepLen = a.speed * k;
        if (d <= stepLen) { a.x = a.tx; a.y = a.ty; a.moving = false; a.dwell = dwellFor(a.zone); }
        else { a.x += dx / d * stepLen; a.y += dy / d * stepLen; }
      } else {
        a.dwell -= k;
        if (a.dwell <= 0) {
          a.zone = pickZone();
          [a.tx, a.ty] = pointIn(a.zone);
          a.moving = true;
        }
      }
    }
    sim.minute += k;
  };

  // Ce numără fiecare cameră: doar punctele din conul ei.
  sim.countCameras = () => CAMERAS.map((c) => {
    let n = 0;
    for (const a of sim.agents) if (inCone(c, a.x, a.y)) n++;
    return n;
  });

  add(opts.count ?? 240);
  return sim;
}
