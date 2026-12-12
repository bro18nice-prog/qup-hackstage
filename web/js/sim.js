// Simularea mulțimii și camerele virtuale. Nu depinde de browser, deci se poate testa în Node.
import { ZONES, MODES, CAMERAS, MODE_ARTIST, ARTISTS, POI_TYPES, SUN } from './config.js';
import { toMinute } from './schedule.js';

// Generator de numere aleatoare cu sămânță, ca o simulare să poată fi repetată identic.
export function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Zona în care stau oamenii la un punct de interes.
export const poiSpot = (p) => [p.x - 22, p.y - 13, 44, 26];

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
    // Puncte de interes adăugate pe hartă: { id, type, x, y, name }.
    pois: [],
    _nextPoi: 1,
    speed: opts.speed ?? 2,
    // Minutul festivalului: o secundă reală la viteza 1 = un minut.
    minute: opts.startMinute ?? 20 * 60,
    // Echilibrarea aprobată: { from, to, share, until }. Goală = simularea merge exact ca înainte
    // (generatorul aleator nu e atins), deci seed 42 dă aceleași cifre fără aprobare.
    flows: [],
  };

  const pointIn = (z) => {
    if (z.startsWith('poi:')) {
      const p = sim.pois.find((x) => 'poi:' + x.id === z);
      if (p) { const s = poiSpot(p); return [s[0] + rng() * s[2], s[1] + rng() * s[3]]; }
      z = 'main';
    }
    const s = ZONES[z].spot;
    return [s[0] + rng() * s[2], s[1] + rng() * s[3]];
  };

  const pickZone = () => {
    const w = sim.weights();
    let total = 0;
    for (const k in w) total += w[k];
    let r = rng() * total;
    for (const k in w) { r -= w[k]; if (r <= 0) return redirect(k); }
    return redirect('main');
  };

  // Cine ar alege zona plină o ocolește, cu probabilitatea share, spre zona cu loc liber.
  const activeFlows = () => sim.flows.filter((fl) => sim.minute < fl.until);
  const redirect = (k) => {
    for (const fl of activeFlows()) if (k === fl.from && rng() < fl.share) return fl.to;
    return k;
  };

  // Mutarea aprobată: îndemnul de pe ecrane prinde treptat (în ~4 minute), apoi o parte din cei
  // din zona plină (sau în drum spre ea) pornesc spre cea goală. Nu toți deodată: rata e pe minut.
  // sim.endFlow oprește mesajul când zonele s-au echilibrat.
  // max = câți oameni simulați se mută cel mult (cât încape în zona goală), ca să n-o umple pe ea.
  sim.addFlow = ({ from, to, share = 0.8, rate = 0.2, minutes = 15, max = Infinity }) => {
    const fl = { from, to, share, rate, max, moved: 0, start: sim.minute, until: sim.minute + minutes };
    sim.flows.push(fl);
    return fl;
  };
  sim.endFlow = (fl) => { fl.until = Math.min(fl.until, sim.minute); };
  const nudge = (k) => {
    for (const fl of activeFlows()) {
      const ramp = Math.min(1, (sim.minute - fl.start) / 4);
      const p = fl.rate * ramp * k;
      if (p <= 0) continue;
      for (const a of sim.agents) {
        if (fl.moved >= fl.max) break;
        if (a.zone !== fl.from || rng() >= p) continue;
        fl.moved++;
        a.zone = fl.to;
        [a.tx, a.ty] = pointIn(a.zone);
        a.moving = true;
      }
    }
  };

  // Atracția fiecărei zone acum: programul, incidentele și punctele de interes.
  sim.weights = () => {
    const base = MODES[sim.mode];
    const w = {};
    for (const k in base) {
      const m = sim.modifiers[k];
      w[k] = Math.max(0, base[k] * (m ? m.mul : 1) + (m ? m.add : 0)) * sim.sunFactor(k);
    }
    const concert = Boolean(MODE_ARTIST[sim.mode]);
    for (const p of sim.pois) {
      const t = POI_TYPES[p.type];
      let v = 0;
      if (t.split) {
        const take = w[t.split.zone] * t.split.share;
        w[t.split.zone] -= take;
        v += take;
      }
      if (t.add) v += t.add * (concert ? 0.4 : 1);
      w['poi:' + p.id] = v;
    }
    return w;
  };

  // Câte grupuri de umbrele sunt într-o zonă.
  sim.shadeIn = (k) => {
    const sp = ZONES[k].spot;
    return sim.pois.filter((p) => POI_TYPES[p.type].shade && p.x >= sp[0] - 12 && p.x <= sp[0] + sp[2] + 12 && p.y >= sp[1] - 12 && p.y <= sp[1] + sp[3] + 12).length;
  };
  // Cât de mult reduce soarele atracția unei zone (1 = deloc).
  sim.sunFactor = (k) => {
    if (!ZONES[k].sunny) return 1;
    const base = sim.minute < toMinute(SUN.sunset) ? SUN.penaltyDay : SUN.penaltyEvening;
    return Math.min(1, base + sim.shadeIn(k) * SUN.shadeGain);
  };

  const dwellFor = (z) => {
    if (z.startsWith('poi:')) {
      const p = sim.pois.find((x) => 'poi:' + x.id === z);
      const d = p ? POI_TYPES[p.type].dwell : [3, 6];
      return d[0] + rng() * (d[1] - d[0]);
    }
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

  // Oameni care apar direct într-o zonă (scenariul de demo „zonă plină”).
  sim.addIn = (z, n) => {
    for (let i = 0; i < n; i++) {
      const [x, y] = pointIn(z);
      sim.agents.push({ x, y, tx: x, ty: y, zone: z, dwell: dwellFor(z), moving: false, speed: 22 + rng() * 25 });
    }
  };

  sim.addPoi = (poi) => {
    const p = { id: sim._nextPoi++, name: POI_TYPES[poi.type].label, ...poi };
    sim.pois.push(p);
    return p;
  };
  sim.removePoi = (id) => { sim.pois = sim.pois.filter((p) => p.id !== id); };

  // Câți oameni sunt la fiecare punct de interes (fiecare punct are camera lui).
  sim.countPois = () => sim.pois.map((p) => {
    const s = poiSpot(p);
    let n = 0;
    for (const a of sim.agents) if (a.x >= s[0] - 6 && a.x <= s[0] + s[2] + 6 && a.y >= s[1] - 6 && a.y <= s[1] + s[3] + 6) n++;
    return { id: p.id, name: p.name, type: p.type, dots: n };
  });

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
    if (sim.flows.length) nudge(k);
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

// O copie a simulării, cu propriul generator aleator: folosită pentru „ce-ar fi dacă”.
export function cloneSim(src, seed) {
  const c = createSim({ count: 0, rng: seededRng(seed), startMinute: src.minute, speed: 1 });
  c.agents = src.agents.map((a) => ({ ...a }));
  c.mode = src.mode;
  c.modifiers = src.modifiers;
  c._modsKey = src._modsKey;
  c.pois = src.pois.map((p) => ({ ...p }));
  c._nextPoi = src._nextPoi;
  c.flows = (src.flows || []).map((fl) => ({ ...fl }));
  return c;
}
