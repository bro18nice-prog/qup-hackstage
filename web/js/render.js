// Desenarea hărții festivalului și a graficului pe ore.
import { W, H, ZONES, CAMERAS, THRESHOLD, POI_TYPES } from './config.js';
import { poiSpot } from './sim.js';

export const heat = (d) => (d > THRESHOLD ? '#ff5470' : d > 1.5 ? '#ffb547' : '#2ee6a6');

const ZONE_FILL = {
  stage: 'rgba(139,92,246,.35)', vendor: 'rgba(255,128,80,.28)', service: 'rgba(255,128,80,.28)',
  gate: 'rgba(148,163,184,.25)', leisure: 'rgba(148,163,184,.18)',
};

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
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

export function drawMap(ctx, canvas, sim, snap, opts = {}) {
  const s = canvas.width / W;
  ctx.setTransform(s, 0, 0, s, 0, 0);
  ctx.clearRect(0, 0, W, H);

  rr(ctx, 1, 1, W - 2, H - 2, 14);
  ctx.fillStyle = '#0d1326';
  ctx.fill();

  ctx.font = '600 11px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const t = (opts.time ?? 0) / 1000;

  // Pete de căldură: cu cât e mai aglomerat, cu atât pata e mai mare și mai caldă.
  if (snap) {
    for (const k in ZONES) {
      const d = snap.zones[k]?.density;
      if (!d || d < 0.4) continue;
      const sp = ZONES[k].spot, cx = sp[0] + sp[2] / 2, cy = sp[1] + sp[3] / 2;
      const r = 30 + Math.sqrt(d) * 55;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, heat(d) + '55');
      g.addColorStop(1, heat(d) + '00');
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
  }

  // Zonele, colorate după densitatea măsurată de camera lor.
  for (const k in ZONES) {
    const z = ZONES[k], sp = z.spot;
    const d = snap?.zones[k]?.density;
    rr(ctx, sp[0], sp[1], sp[2], sp[3], 6);
    if (d != null) {
      ctx.fillStyle = heat(d) + '1f';
      ctx.fill();
      ctx.strokeStyle = heat(d);
    } else {
      ctx.strokeStyle = 'rgba(148,163,184,.35)';
    }
    const alert = d != null && d > THRESHOLD;
    ctx.setLineDash(alert ? [] : [4, 3]);
    ctx.lineWidth = alert ? 2 + Math.sin(t * 6) * 1.2 : 1.2;
    if (alert) ctx.strokeStyle = `rgba(255,84,112,${0.65 + Math.sin(t * 6) * 0.35})`;
    ctx.stroke();
    ctx.setLineDash([]);
    const live = opts.live && opts.live.zone === k;
    for (const b of z.boxes) {
      if (live) {
        ctx.save();
        ctx.shadowColor = '#a78bfa';
        ctx.shadowBlur = 18 + Math.sin(t * 3) * 8;
        rr(ctx, b[0], b[1], b[2], b[3], 6);
        ctx.fillStyle = 'rgba(167,139,250,.55)';
        ctx.fill();
        ctx.restore();
      } else {
        rr(ctx, b[0], b[1], b[2], b[3], 6);
        ctx.fillStyle = ZONE_FILL[z.kind];
        ctx.fill();
      }
      ctx.fillStyle = '#e8ecff';
      if (live && b[2] > 120) {
        ctx.fillText(b[4], b[0] + b[2] / 2, b[1] + b[3] / 2 - 7);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 10px Inter, system-ui, sans-serif';
        ctx.fillText('● LIVE · ' + opts.live.artist, b[0] + b[2] / 2, b[1] + b[3] / 2 + 8);
        ctx.font = '600 11px Inter, system-ui, sans-serif';
      } else if (live) {
        ctx.fillText(b[4], b[0] + b[2] / 2, b[1] + b[3] / 2 - 7);
        ctx.font = '700 10px Inter, system-ui, sans-serif';
        ctx.fillText('● LIVE', b[0] + b[2] / 2, b[1] + b[3] / 2 + 8);
        ctx.font = '600 11px Inter, system-ui, sans-serif';
      } else {
        ctx.fillText(b[4], b[0] + b[2] / 2, b[1] + b[3] / 2);
      }
    }
    if (!z.boxes.length) {
      ctx.fillStyle = 'rgba(232,236,255,.6)';
      ctx.fillText(z.n, sp[0] + sp[2] / 2, sp[1] + sp[3] / 2);
    }
  }

  // Câmpul vizual al camerelor.
  if (opts.showCones !== false) {
    for (const c of CAMERAS) {
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.arc(c.x, c.y, c.r, (c.a - c.f / 2) * Math.PI / 180, (c.a + c.f / 2) * Math.PI / 180);
      ctx.closePath();
      ctx.fillStyle = 'rgba(46,230,166,.07)';
      ctx.fill();
    }
  }

  // Punctele de interes (tarabe, baruri, umbră...), fiecare cu camera și vizitatorii lui.
  for (const p of sim.pois) {
    const t = POI_TYPES[p.type], sp = poiSpot(p);
    const fresh = opts.highlightPoi === p.id;
    rr(ctx, sp[0], sp[1], sp[2], sp[3], 6);
    ctx.fillStyle = t.color + (fresh ? '55' : '2e');
    ctx.fill();
    ctx.strokeStyle = t.color;
    ctx.lineWidth = fresh ? 2 + Math.sin(t0(opts) * 5) : 1.2;
    ctx.stroke();
    ctx.fillStyle = t.color;
    ctx.beginPath(); ctx.arc(sp[0] + sp[2] - 3, sp[1] + 3, 3, 0, Math.PI * 2); ctx.fill();
    ctx.font = '600 10px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#e8ecff';
    ctx.fillText(p.name, p.x, sp[1] - 8);
    const v = opts.poiCounts?.find((c) => c.id === p.id);
    if (v) { ctx.fillStyle = 'rgba(232,236,255,.7)'; ctx.fillText(v.dots * 50 + ' pers', p.x, sp[1] + sp[3] + 9); }
  }
  ctx.font = '600 11px Inter, system-ui, sans-serif';

  // Previzualizarea punctului care urmează să fie pus.
  if (opts.placing && opts.cursor) {
    const t = POI_TYPES[opts.placing], sp = poiSpot(opts.cursor);
    rr(ctx, sp[0], sp[1], sp[2], sp[3], 6);
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = t.color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = t.color;
    ctx.fillText(t.label, opts.cursor.x, sp[1] - 8);
  }

  // Oamenii: puncte anonime.
  for (const a of sim.agents) {
    ctx.beginPath();
    ctx.arc(a.x, a.y, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = a.moving ? '#a78bfa' : 'rgba(203,213,225,.75)';
    ctx.fill();
  }

  // Camerele.
  ctx.font = '600 10px Inter, system-ui, sans-serif';
  for (const c of CAMERAS) {
    ctx.fillStyle = '#2ee6a6';
    rr(ctx, c.x - 6, c.y - 5, 12, 10, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(46,230,166,.9)';
    ctx.textAlign = 'left';
    ctx.fillText(c.n, c.x + (c.lx ?? 9), c.y + (c.ly ?? (c.a === 180 ? -11 : 14)));
  }
  ctx.textAlign = 'center';
}

const t0 = (opts) => (opts.time ?? 0) / 1000;

const SERIES = [['main', '#a78bfa'], ['s2', '#2ee6a6'], ['bar', '#ffb547'], ['food', '#ff8050']];

export function drawTimeline(ctx, canvas, hist) {
  const d = window.devicePixelRatio || 1;
  const w = canvas.width / d, h = canvas.height / d;
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const pl = 30, pb = 20, pt = 8, max = 4;
  const y = (v) => h - pb - (Math.min(v, max) / max) * (h - pb - pt);
  ctx.font = '11px Inter, system-ui, sans-serif';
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
