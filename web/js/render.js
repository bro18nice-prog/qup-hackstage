// Desenarea hărții festivalului (plajă, scene, tarabe, oameni, camere) și a graficului pe ore.
import { W, H, ZONES, CAMERAS, THRESHOLD, POI_TYPES, SUN } from './config.js';
import { poiSpot } from './sim.js';
import { toMinute } from './schedule.js';

export const heat = (d) => (d > THRESHOLD ? '#ff5470' : d > 1.5 ? '#ffb547' : '#2ee6a6');

const SEA_X = 690;

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Generator determinist, ca decorul să arate la fel la fiecare desenare.
function prng(seed) {
  let a = seed;
  return () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
}

export function fitCanvas(canvas, ratio) {
  const w = canvas.parentElement.clientWidth || W;
  const d = window.devicePixelRatio || 1;
  const h = w * ratio;
  canvas.width = Math.round(w * d);
  canvas.height = Math.round(h * d);
  canvas.style.height = h + 'px';
  return { w, h, d };
}

// ---------- Decorul static (desenat o singură dată pe dimensiune) ----------

function palm(ctx, x, y, s = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = 'rgba(0,0,0,.25)';
  ctx.beginPath(); ctx.ellipse(4, 3, 13, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#6b4f2a';
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(3, -9, 1, -18); ctx.stroke();
  ctx.fillStyle = '#1f6f4a';
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    ctx.beginPath();
    ctx.ellipse(1 + Math.cos(a) * 7, -18 + Math.sin(a) * 4, 8, 2.6, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#2b8a5e';
  ctx.beginPath(); ctx.arc(1, -18, 3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function tent(ctx, x, y, w, h, c1, c2) {
  ctx.fillStyle = 'rgba(0,0,0,.3)';
  rr(ctx, x + 2, y + 3, w, h, 3); ctx.fill();
  const stripes = 6;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 ? c1 : c2;
    ctx.fillRect(x + (w / stripes) * i, y, w / stripes + 0.5, h * 0.55);
  }
  ctx.fillStyle = '#2a2320';
  ctx.fillRect(x, y + h * 0.55, w, h * 0.45);
  ctx.fillStyle = 'rgba(255,214,150,.55)';
  ctx.fillRect(x + 4, y + h * 0.62, w - 8, h * 0.18);
}

function truck(ctx, x, y, color) {
  ctx.fillStyle = 'rgba(0,0,0,.3)'; rr(ctx, x + 2, y + 3, 34, 16, 4); ctx.fill();
  ctx.fillStyle = color; rr(ctx, x, y, 34, 16, 4); ctx.fill();
  ctx.fillStyle = '#1b1b24'; ctx.fillRect(x + 26, y + 3, 6, 6);
  ctx.fillStyle = 'rgba(255,230,180,.8)'; ctx.fillRect(x + 4, y + 4, 18, 5);
  ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(x + 8, y + 16, 2.5, 0, 7); ctx.arc(x + 27, y + 16, 2.5, 0, 7); ctx.fill();
}

function drawStatic(ctx) {
  const r = prng(7);

  // Nisipul, mai deschis spre mare.
  const sand = ctx.createLinearGradient(0, 0, SEA_X, 0);
  sand.addColorStop(0, '#2a241b');
  sand.addColorStop(1, '#3b3224');
  ctx.fillStyle = sand;
  rr(ctx, 0, 0, W, H, 14); ctx.fill();
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = r() > 0.5 ? 'rgba(255,230,190,.05)' : 'rgba(0,0,0,.08)';
    ctx.fillRect(r() * SEA_X, r() * H, 1.4, 1.4);
  }

  // Marea.
  const sea = ctx.createLinearGradient(SEA_X - 20, 0, W, 0);
  sea.addColorStop(0, '#1b4f6b');
  sea.addColorStop(1, '#0b2235');
  ctx.save();
  rr(ctx, 0, 0, W, H, 14); ctx.clip();
  ctx.fillStyle = sea;
  ctx.beginPath();
  ctx.moveTo(SEA_X, 0);
  for (let y = 0; y <= H; y += 10) ctx.lineTo(SEA_X + Math.sin(y / 23) * 6, y);
  ctx.lineTo(W, H); ctx.lineTo(W, 0); ctx.closePath(); ctx.fill();
  ctx.restore();

  // Aleile, din bătătură.
  ctx.lineCap = 'round';
  const paths = [
    [[340, 392], [340, 300], [340, 205]], [[340, 205], [340, 160]],
    [[340, 300], [200, 300], [120, 330]], [[340, 300], [470, 300], [560, 290]],
    [[340, 205], [200, 190], [140, 160]], [[340, 205], [470, 205], [520, 190]],
    [[560, 290], [640, 340]], [[120, 330], [95, 220]],
  ];
  for (const [w, c] of [[18, 'rgba(18,14,10,.55)'], [12, 'rgba(70,58,42,.55)']]) {
    ctx.lineWidth = w; ctx.strokeStyle = c;
    for (const p of paths) { ctx.beginPath(); p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); }
  }

  // Gardul festivalului.
  ctx.setLineDash([2, 5]);
  ctx.strokeStyle = 'rgba(200,190,170,.35)';
  ctx.lineWidth = 1.5;
  rr(ctx, 8, 6, SEA_X - 22, H - 12, 10); ctx.stroke();
  ctx.setLineDash([]);

  // Palmieri.
  for (const [x, y, s] of [[30, 40, 1], [52, 60, .8], [610, 40, 1], [650, 70, .9], [24, 255, 1], [175, 395, .9], [470, 392, 1], [520, 385, .8], [640, 235, .9], [160, 250, .7]]) palm(ctx, x, y, s);

  // Tarabele: corturi în dungi.
  const st = ZONES.st.boxes;
  tent(ctx, st[0][0], st[0][1], st[0][2], st[0][3], '#e8603c', '#f4e7d3');
  tent(ctx, st[1][0], st[1][1], st[1][2], st[1][3], '#3b82c4', '#f4e7d3');
  tent(ctx, st[2][0], st[2][1], st[2][2], st[2][3], '#2bb07f', '#f4e7d3');

  // Food court: food trucks și mese.
  truck(ctx, 24, 286, '#d9643b'); truck(ctx, 66, 286, '#c9a227'); truck(ctx, 108, 286, '#3e8ed0');
  ctx.fillStyle = 'rgba(120,90,60,.8)';
  for (let i = 0; i < 4; i++) { ctx.fillRect(34 + i * 30, 366, 16, 6); }

  // Barul: tejghea și scaune.
  const b = ZONES.bar.boxes[0];
  ctx.fillStyle = 'rgba(0,0,0,.35)'; rr(ctx, b[0] + 2, b[1] + 4, b[2], b[3], 8); ctx.fill();
  ctx.fillStyle = '#3a2418'; rr(ctx, b[0], b[1], b[2], b[3], 8); ctx.fill();
  ctx.fillStyle = '#5b3a26'; rr(ctx, b[0] + 6, b[1] + 6, b[2] - 12, 8, 4); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(b[0] + 12 + i * 12, b[1] - 3, 2.4, 0, 7); ctx.fill(); }

  // Intrarea: arcadă și turnicheți.
  const e = ZONES.ent.boxes[0];
  ctx.fillStyle = '#26262f'; rr(ctx, e[0], e[1] + 8, e[2], e[3] - 8, 4); ctx.fill();
  ctx.strokeStyle = '#8b93b8'; ctx.lineWidth = 2;
  for (let i = 1; i < 7; i++) { ctx.beginPath(); ctx.moveTo(e[0] + i * 20, e[1] + 10); ctx.lineTo(e[0] + i * 20, e[1] + e[3]); ctx.stroke(); }
  ctx.strokeStyle = '#ff4fa3'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(e[0] - 4, e[1] + e[3]); ctx.lineTo(e[0] - 4, e[1]); ctx.lineTo(e[0] + e[2] + 4, e[1]); ctx.lineTo(e[0] + e[2] + 4, e[1] + e[3]); ctx.stroke();

  // Toaletele: cabine.
  const t = ZONES.wc.boxes[0];
  for (let i = 0; i < 4; i++) { ctx.fillStyle = i % 2 ? '#2f6f8f' : '#3b85a8'; rr(ctx, t[0] + i * 13.5, t[1] + 4, 12, t[3] - 4, 2); ctx.fill(); }

  // Zona de relaxare: șezlonguri pe nisip.
  const c = ZONES.chill.spot;
  ctx.fillStyle = 'rgba(240,225,200,.22)';
  for (let i = 0; i < 6; i++) { rr(ctx, c[0] + 10 + (i % 3) * 32, c[1] + 10 + Math.floor(i / 3) * 24, 18, 8, 2); ctx.fill(); }
}

let bgCache = null;
function background(width) {
  if (bgCache && bgCache.w === width) return bgCache.canvas;
  const c = document.createElement('canvas');
  c.width = width;
  c.height = Math.round(width * H / W);
  const x = c.getContext('2d');
  x.setTransform(width / W, 0, 0, width / W, 0, 0);
  drawStatic(x);
  bgCache = { w: width, canvas: c };
  return c;
}

// ---------- Elementele care se schimbă ----------

function stage(ctx, b, live, t, vertical) {
  const [x, y, w, h] = b;
  ctx.fillStyle = 'rgba(0,0,0,.4)'; rr(ctx, x + 3, y + 4, w, h, 6); ctx.fill();
  ctx.fillStyle = '#15131f'; rr(ctx, x, y, w, h, 6); ctx.fill();
  // Boxele.
  ctx.fillStyle = '#05050a';
  if (vertical) { ctx.fillRect(x + 4, y - 6, w - 8, 8); ctx.fillRect(x + 4, y + h - 2, w - 8, 8); }
  else { ctx.fillRect(x - 8, y + 4, 10, h - 8); ctx.fillRect(x + w - 2, y + 4, 10, h - 8); }
  // Ecranul LED.
  const sx = vertical ? x + 8 : x + 18, sy = vertical ? y + 10 : y + 6, sw = vertical ? 14 : w - 36, sh = vertical ? h - 20 : 14;
  if (live) {
    const g = ctx.createLinearGradient(sx, sy, sx + sw, sy + sh);
    const p = (Math.sin(t * 2) + 1) / 2;
    g.addColorStop(0, `hsl(${265 + p * 40},90%,62%)`);
    g.addColorStop(1, `hsl(${170 + p * 30},85%,55%)`);
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = '#25223a';
  }
  ctx.fillRect(sx, sy, sw, sh);
  // Lumini de scenă.
  if (live) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const a = Math.sin(t * 1.5 + i) * 0.5;
      const ox = vertical ? x : x + 25 + i * ((w - 50) / 3), oy = vertical ? y + 10 + i * ((h - 20) / 3) : y + h;
      const dir = vertical ? Math.PI + a : Math.PI / 2 + a;
      const len = 120;
      const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, len);
      const hue = (i * 70 + t * 40) % 360;
      g.addColorStop(0, `hsla(${hue},90%,65%,.32)`);
      g.addColorStop(1, `hsla(${hue},90%,65%,0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.arc(ox, oy, len, dir - 0.18, dir + 0.18); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}

function umbrella(ctx, x, y, r, c1, c2) {
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(x + 3, y + 4, r, r * 0.8, 0, 0, 7); ctx.fill();
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? c1 : c2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r, (i / 8) * Math.PI * 2, ((i + 1) / 8) * Math.PI * 2); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 1.4, 0, 7); ctx.fill();
}

function drawPoi(ctx, p, t, fresh, count) {
  const type = POI_TYPES[p.type], sp = poiSpot(p);
  if (fresh) {
    ctx.strokeStyle = type.color; ctx.lineWidth = 2;
    ctx.globalAlpha = 0.5 + Math.sin(t * 5) * 0.4;
    ctx.beginPath(); ctx.arc(p.x, p.y, 26 + Math.sin(t * 5) * 3, 0, 7); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  if (p.type === 'umbra') {
    umbrella(ctx, p.x - 12, p.y - 4, 9, '#2ee6a6', '#f4e7d3');
    umbrella(ctx, p.x + 11, p.y - 6, 8, '#ff8050', '#f4e7d3');
    umbrella(ctx, p.x, p.y + 8, 8, '#60a5fa', '#f4e7d3');
  } else if (p.type === 'taraba' || p.type === 'sponsor') {
    tent(ctx, p.x - 18, p.y - 10, 36, 20, p.type === 'sponsor' ? '#8b5cf6' : '#e8603c', '#f4e7d3');
  } else if (p.type === 'food') {
    truck(ctx, p.x - 17, p.y - 9, '#d9643b');
  } else if (p.type === 'bar') {
    ctx.fillStyle = '#3a2418'; rr(ctx, sp[0], sp[1] + 4, sp[2], sp[3] - 8, 5); ctx.fill();
    ctx.fillStyle = '#ffb547'; rr(ctx, sp[0] + 5, sp[1] + 8, sp[2] - 10, 4, 2); ctx.fill();
  } else if (p.type === 'apa') {
    ctx.fillStyle = '#60a5fa';
    ctx.beginPath(); ctx.moveTo(p.x, p.y - 10); ctx.quadraticCurveTo(p.x + 8, p.y + 1, p.x, p.y + 6); ctx.quadraticCurveTo(p.x - 8, p.y + 1, p.x, p.y - 10); ctx.fill();
  }
  ctx.font = `600 ${LBL}px Archivo, system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const label = p.name + (count != null ? ` · ${count * 50}` : '');
  const tw = ctx.measureText(label).width + LBL, bh = LBL * 1.45;
  const ly = free(p.x, sp[1] - 6 - bh / 2, tw, bh);
  later.push(() => {
    ctx.font = `600 ${LBL}px Archivo, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(10,12,24,.75)'; rr(ctx, p.x - tw / 2, ly - bh / 2, tw, bh, bh / 2); ctx.fill();
    ctx.fillStyle = type.color; ctx.fillText(label, p.x, ly);
  });
}

// Mărimea etichetelor de pe hartă, în unitățile hărții: cât să iasă 14px pe ecran,
// oricât de mică sau mare e harta (pe telefon, plafonată ca să nu acopere toată harta).
let LBL = 14;

// Etichetele deja puse în cadrul curent. O etichetă care s-ar suprapune peste alta
// coboară sau urcă un rând (cea mai apropiată poziție liberă).
let placed = [];
// Etichetele se desenează la sfârșit, peste oameni și peste lumina de seară, ca să nu treacă nimic peste ele.
let later = [];
function free(x, y, w, h) {
  const hit = (cy) => placed.some((b) => Math.abs(b.x - x) < (b.w + w) / 2 + 2 && Math.abs(b.y - cy) < (b.h + h) / 2 + 2);
  let best = y;
  for (const k of [0, -1, 1, -2, 2, -3, 3]) {
    const cy = y + k * (h + 3);
    if (cy - h / 2 < 0 || cy + h / 2 > H) continue;
    if (!hit(cy)) { best = cy; break; }
  }
  placed.push({ x, y: best, w, h });
  return best;
}

function pill(ctx, x, y, text, color) {
  ctx.font = `600 ${LBL}px Archivo, system-ui, sans-serif`;
  const tw = ctx.measureText(text).width + LBL * 1.2, bh = LBL * 1.45;
  y = free(x, y, tw, bh);
  later.push(() => {
    ctx.font = `600 ${LBL}px Archivo, system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(10,12,24,.72)'; rr(ctx, x - tw / 2, y - bh / 2, tw, bh, bh / 2); ctx.fill();
    ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y);
  });
}

export function drawMap(ctx, canvas, sim, snap, opts = {}) {
  const s = canvas.width / W;
  LBL = Math.min(22, Math.max(10, 14 / (s / (window.devicePixelRatio || 1))));
  placed = []; later = [];
  const t = (opts.time ?? 0) / 1000;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(background(canvas.width), 0, 0);
  ctx.setTransform(s, 0, 0, s, 0, 0);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Valurile.
  ctx.strokeStyle = 'rgba(200,235,255,.35)';
  ctx.lineWidth = 1.2;
  for (let k = 0; k < 3; k++) {
    ctx.beginPath();
    const off = SEA_X + 8 + k * 14;
    for (let y = 0; y <= H; y += 6) {
      const x = off + Math.sin(y / 18 + t * 1.4 + k) * 3;
      y ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  }

  // Soarele pe zonele expuse, care se stinge cu umbrelele.
  const sunset = toMinute(SUN.sunset);
  for (const k in ZONES) {
    if (!ZONES[k].sunny) continue;
    const f = sim.sunFactor(k);
    const strength = 1 - f;
    if (strength <= 0.02) continue;
    const sp = ZONES[k].spot, cx = sp[0] + sp[2] / 2, cy = sp[1] + sp[3] / 2;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 90);
    const day = sim.minute < sunset;
    g.addColorStop(0, `rgba(255,${day ? 200 : 150},80,${0.38 * strength})`);
    g.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 90, cy - 90, 180, 180);
    pill(ctx, cx, cy, day ? '☀ Soare puternic, fără umbră' : '☀ Nisip încins, fără umbră', '#ffcf6b');
  }

  // Pete de căldură ale mulțimii.
  if (snap) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const k in ZONES) {
      const d = snap.zones[k]?.density;
      if (!d || d < 0.4) continue;
      const sp = ZONES[k].spot, cx = sp[0] + sp[2] / 2, cy = sp[1] + sp[3] / 2;
      const r = 26 + Math.sqrt(d) * 48;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, heat(d) + '40');
      g.addColorStop(1, heat(d) + '00');
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    ctx.restore();
  }

  // Contururile zonelor, colorate după ce măsoară camera.
  for (const k in ZONES) {
    const sp = ZONES[k].spot, d = snap?.zones[k]?.density;
    const alert = d != null && d > THRESHOLD;
    rr(ctx, sp[0], sp[1], sp[2], sp[3], 8);
    ctx.setLineDash(alert ? [] : [5, 4]);
    ctx.lineWidth = alert ? 2.2 + Math.sin(t * 6) : 1;
    ctx.strokeStyle = alert ? `rgba(255,84,112,${0.65 + Math.sin(t * 6) * 0.35})` : d != null ? heat(d) + 'aa' : 'rgba(200,200,220,.3)';
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Scenele.
  const live = opts.live;
  stage(ctx, ZONES.main.boxes[0], live?.zone === 'main', t, false);
  stage(ctx, ZONES.s2.boxes[0], live?.zone === 's2', t, true);

  // Câmpul camerelor.
  if (opts.showCones !== false) {
    for (const c of CAMERAS) {
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.arc(c.x, c.y, c.r, (c.a - c.f / 2) * Math.PI / 180, (c.a + c.f / 2) * Math.PI / 180);
      ctx.closePath();
      ctx.fillStyle = 'rgba(46,230,166,.05)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(46,230,166,.16)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }

  // Punctele de interes.
  for (const p of sim.pois) {
    const c = opts.poiCounts?.find((x) => x.id === p.id);
    drawPoi(ctx, p, t, opts.highlightPoi === p.id, c ? c.dots : null);
  }

  // Previzualizarea punctului care urmează să fie pus.
  if (opts.placing && opts.cursor) {
    ctx.globalAlpha = 0.65;
    drawPoi(ctx, { ...opts.cursor, type: opts.placing, name: POI_TYPES[opts.placing].label, id: -1 }, t, false, null);
    ctx.globalAlpha = 1;
  }

  // Oamenii: puncte anonime, cu umbră.
  for (const a of sim.agents) {
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath(); ctx.arc(a.x + 0.8, a.y + 1, 2.4, 0, 7); ctx.fill();
    ctx.fillStyle = a.moving ? '#c4b5fd' : '#f1f5f9';
    ctx.beginPath(); ctx.arc(a.x, a.y, 2.2, 0, 7); ctx.fill();
  }

  // Seara: lumina scade după apus, iar turnurile de lumini se aprind.
  const minute = sim.minute;
  const night = Math.max(0, Math.min(1, (minute - sunset + 10) / 50));
  if (night > 0) {
    ctx.fillStyle = `rgba(8,10,35,${0.28 * night})`;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const [x, y] of [[200, 64], [480, 64], [260, 300], [470, 240], [150, 230]]) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, 70);
      g.addColorStop(0, `rgba(255,236,190,${0.2 * night})`);
      g.addColorStop(1, 'rgba(255,236,190,0)');
      ctx.fillStyle = g; ctx.fillRect(x - 70, y - 70, 140, 140);
    }
    ctx.restore();
  } else {
    // Lumina caldă de apus.
    ctx.fillStyle = 'rgba(255,150,60,.06)';
    ctx.fillRect(0, 0, W, H);
  }
  // Turnurile de lumini.
  for (const [x, y] of [[200, 64], [480, 64], [260, 300], [470, 240], [150, 230]]) {
    ctx.fillStyle = '#0b0b12'; ctx.fillRect(x - 3, y - 3, 6, 6);
    ctx.fillStyle = night > 0.2 ? '#fff3c4' : '#6b6b7b'; ctx.fillRect(x - 2, y - 2, 4, 4);
  }

  // Camerele.
  for (const c of CAMERAS) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.a * Math.PI / 180);
    ctx.fillStyle = '#0b1220'; rr(ctx, -7, -5, 12, 10, 2); ctx.fill();
    ctx.fillStyle = '#2ee6a6'; rr(ctx, -6, -4, 10, 8, 2); ctx.fill();
    ctx.fillStyle = '#0b1220'; ctx.fillRect(4, -2.5, 4, 5);
    ctx.restore();
    ctx.fillStyle = 'rgba(46,230,166,.95)';
    ctx.beginPath(); ctx.arc(c.x - 5, c.y - 6, 1.6 + (Math.sin(t * 4 + c.x) > 0 ? 0.6 : 0), 0, 7); ctx.fillStyle = '#ff5470'; ctx.fill();
    ctx.font = `600 ${LBL}px Archivo, system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(46,230,166,.9)';
    const cx = c.x + (c.lx ?? 0) * 0.3, cy = free(cx, c.y + 8 + LBL * 0.6, ctx.measureText(c.n).width, LBL * 1.1);
    later.push(() => {
      ctx.font = `600 ${LBL}px Archivo, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(46,230,166,.9)'; ctx.fillText(c.n, cx, cy);
    });
  }
  // Etichetele zonelor și scenelor (după camere, ca să rămână lizibile deasupra lor).
  for (const k in ZONES) {
    const z = ZONES[k], sp = z.spot, d = snap?.zones[k]?.density;
    if (k === 'main' || k === 's2' || k === 'ent') continue;
    pill(ctx, sp[0] + sp[2] / 2, sp[1] - 9 < 8 ? sp[1] + 9 : sp[1] - 9, z.n + (d != null ? ` · ${String(d).replace('.', ',')}/m²` : ''), d != null ? heat(d) : '#cbd5e1');
  }
  pill(ctx, 340, Math.max(12, LBL * 0.73 + 2), live?.zone === 'main' ? `● LIVE · ${live.artist}` : 'Scena principală', live?.zone === 'main' ? '#f0abfc' : '#e8ecff');
  pill(ctx, 630, 130, live?.zone === 's2' ? `● LIVE · ${live.artist}` : 'Scena 2', live?.zone === 's2' ? '#f0abfc' : '#e8ecff');
  pill(ctx, 340, 357, 'Intrare' + (snap ? ` · ${String(snap.zones.ent.density).replace('.', ',')}/m²` : ''), snap ? heat(snap.zones.ent.density) : '#cbd5e1');
  pill(ctx, 715, 200, 'Marea', '#9fd3f0');

  for (const f of later) f();
  ctx.textAlign = 'left';
}

const SERIES = [['main', '#ff4fa3'], ['s2', '#d4d4d8'], ['bar', '#ffb547'], ['food', '#ff8050']];

export function drawTimeline(ctx, canvas, hist) {
  const d = window.devicePixelRatio || 1;
  const w = canvas.width / d, h = canvas.height / d;
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const pl = 30, pb = 20, pt = 8, max = 4;
  const y = (v) => h - pb - (Math.min(v, max) / max) * (h - pb - pt);
  ctx.font = '14px Archivo, system-ui, sans-serif';
  ctx.fillStyle = 'rgba(203,213,225,.6)';
  ctx.strokeStyle = 'rgba(148,163,184,.2)';
  ctx.lineWidth = 1;
  for (const v of [0, 1, 2, 3, 4]) {
    ctx.beginPath(); ctx.moveTo(pl, y(v)); ctx.lineTo(w, y(v)); ctx.stroke();
    ctx.fillText(String(v), 8, y(v) + 4);
  }
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = '#ff5470';
  ctx.beginPath(); ctx.moveTo(pl, y(THRESHOLD)); ctx.lineTo(w, y(THRESHOLD)); ctx.stroke();
  ctx.setLineDash([]);

  const pts = hist.slice(-90);
  if (pts.length < 2) return;
  const dx = (w - pl) / 89;
  for (const [k, color] of SERIES) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    pts.forEach((p, i) => { const X = pl + i * dx, Y = y(p.zones[k].density); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(203,213,225,.6)';
  ctx.fillText(pts[0].clock, pl, h - 5);
  ctx.textAlign = 'right';
  ctx.fillText(pts[pts.length - 1].clock, w - 2, h - 5);
  ctx.textAlign = 'left';
}
