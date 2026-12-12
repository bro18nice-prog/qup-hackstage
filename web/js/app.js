// Dashboard-ul: leagă simularea, indicatorii, votul și concluziile.
import { H, W, CAMERAS, ZONES, ARTISTS, SETTINGS, MODE_NAMES, THRESHOLD } from './config.js';
import { createSim } from './sim.js';
import { snapshot, createMetrics } from './metrics.js';
import { ruleInsights, llmInsights, claudeInsights, CATEGORY_LABELS } from './insights.js';
import { createVotes, topSongs } from './votes.js';
import { currentAct, nextAct, crowdTarget, activeIncidents, modifiersAt, toMinute } from './schedule.js';
import { MODE_ARTIST, POI_TYPES, POIS_DEFAULT, WHATIF_MINUTES } from './config.js';
import { whatIf } from './whatif.js';
import { drawMap, drawTimeline, fitCanvas, heat } from './render.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString('ro-RO');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const sim = createSim({ count: 120, speed: 2 });
let auto = true;
const metrics = createMetrics();
let lastSnap = null;
let tally = {};
let votes = null;

const map = $('map'), mapCtx = map.getContext('2d');
const tl = $('timeline'), tlCtx = tl.getContext('2d');

function resize() {
  fitCanvas(map, H / W);
  fitCanvas(tl, 0.28);
  drawTimeline(tlCtx, tl, metrics.hist);
}
window.addEventListener('resize', resize);

// Controalele.
function markMode(mode) {
  document.querySelectorAll('[data-mode]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.mode === mode)));
}
function setAuto(on) {
  auto = on;
  $('auto').checked = on;
  if (!on) { sim.setModifiers({}); }
}
// Un buton apăsat de mână oprește programul automat (pentru demo controlat).
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
  setAuto(false);
  sim.setMode(b.dataset.mode);
  markMode(b.dataset.mode);
}));
$('auto').addEventListener('change', (e) => setAuto(e.target.checked));
$('speed').addEventListener('input', (e) => { sim.speed = +e.target.value; $('speedVal').textContent = sim.speed + 'x'; });
$('crowd').addEventListener('input', (e) => { setAuto(false); sim.setCount(+e.target.value); $('crowdVal').textContent = fmt(+e.target.value * 50); });
$('restart').addEventListener('click', () => location.reload());

// Programul automat: actul curent, numărul de oameni și incidentele de test.
function applySchedule() {
  if (!auto) return;
  const act = currentAct(sim.minute);
  if (act.mode !== sim.mode) { sim.setMode(act.mode); markMode(act.mode); }
  sim.setModifiers(modifiersAt(sim.minute));
  sim.approachCount(crowdTarget(sim.minute));
}

function updateProgram() {
  const next = nextAct(sim.minute);
  $('next').textContent = auto ? (next ? `Urmează la ${next.at}: ${next.label}` : 'Ultimul act al serii') : 'Control manual';
  const inc = auto ? activeIncidents(sim.minute) : [];
  $('incident').hidden = !inc.length;
  $('incidentText').textContent = inc.map((i) => i.label).join(' · ');
  $('crowd').value = sim.agents.length;
  $('crowdVal').textContent = fmt(sim.agents.length * 50);
}
$('runInsights').addEventListener('click', () => runInsights(true));

// Lista camerelor, construită o singură dată.
$('cameras').innerHTML = CAMERAS.map((c, i) => `
  <div class="cam">
    <div class="cam-top"><span class="cam-name">${esc(c.n)}</span><span class="cam-zone">${esc(ZONES[c.z].n)}</span><span class="cam-val" id="camv${i}">–</span></div>
    <div class="track"><div class="fill" id="camb${i}"></div></div>
  </div>`).join('');

function updatePanel(snap, f) {
  $('clock').textContent = snap.clock;
  $('scenario').textContent = MODE_NAMES[sim.mode];
  $('kTotal').textContent = fmt(snap.totalPeople);
  $('kBusy').textContent = f.busiest.density.toFixed(2).replace('.', ',') + ' /m²';
  $('kBusySub').textContent = f.busiest.zone;
  $('kEmpty').textContent = f.emptiest.density.toFixed(2).replace('.', ',') + ' /m²';
  $('kEmptySub').textContent = f.emptiest.zone;
  $('kAlerts').textContent = f.alerts.length;
  $('kAlertsSub').textContent = f.alerts.length ? f.alerts.map((a) => a.zone).join(', ') : 'Totul sub prag';
  $('kAlertsCard').classList.toggle('danger', f.alerts.length > 0);

  CAMERAS.forEach((c, i) => {
    const z = snap.zones[c.z];
    $('camv' + i).textContent = `${fmt(z.people)} · ${z.density.toFixed(2).replace('.', ',')}/m²`;
    const bar = $('camb' + i);
    bar.style.width = Math.min(100, z.density / 4 * 100) + '%';
    bar.style.background = heat(z.density);
  });

  renderArtists(withVotes(f));
}

function renderArtists(f) {
  const sets = metrics.sets();
  $('artists').innerHTML = ARTISTS.map((a) => {
    const live = f.currentSet && f.currentSet.artist === a.name ? f.currentSet : null;
    const done = [...sets].reverse().find((s) => s.artist === a.name);
    const top = topSongs(tally, a, 1)[0];
    let status = '<span class="pill">Urmează</span>', peak = '–', ret = '–';
    if (live) { status = '<span class="pill live">Live</span>'; peak = fmt(live.peakPeople); ret = live.retentionPct + '%'; }
    else if (done) { status = '<span class="pill">Încheiat</span>'; peak = fmt(done.peakPeople); ret = done.retentionPct + '%'; }
    return `<tr><td><strong>${esc(a.name)}</strong><div class="muted">${esc(ZONES[a.stage].n)}</div></td>
      <td>${status}</td><td>${peak}</td><td>${ret}</td>
      <td>${top && top.votes ? esc(top.song) + ` <span class="muted">(${top.votes})</span>` : '<span class="muted">fără voturi</span>'}</td></tr>`;
  }).join('');
}

async function refreshVotes() {
  if (!votes) return;
  tally = await votes.tally();
  $('votesMode').textContent = votes.mode === 'supabase' ? 'Live, de pe telefoane' : 'Local, pe acest laptop';
  $('votes').innerHTML = ARTISTS.map((a) => {
    const top = topSongs(tally, a, 3);
    const max = Math.max(1, ...top.map((t) => t.votes));
    return `<div class="vote-artist"><div class="vote-head">${esc(a.name)}</div>${top.map((t) => `
      <div class="vote-row"><span>${esc(t.song)}</span><span class="muted">${t.votes}</span></div>
      <div class="track"><div class="fill" style="width:${t.votes / max * 100}%;background:#a78bfa"></div></div>`).join('')}</div>`;
  }).join('');
  if (lastSnap) renderArtists(withVotes(metrics.facts()));
}

// Contextul pe care îl știe și organizatorul: programul și voturile. Incidentele de test NU intră aici.
function withVotes(f) {
  if (!f) return f;
  f.votes = ARTISTS.map((a) => ({ artist: a.name, topSongs: topSongs(tally, a, 3).filter((t) => t.votes > 0) }));
  f.pointsOfInterest = poiCounts.map((p) => ({ name: p.name, people: p.dots * 50 }));
  f.environment = Object.entries(ZONES).filter(([, z]) => z.sunny).map(([k, z]) => ({
    zone: z.n, exposedToSun: true, shadeGroups: sim.shadeIn(k), sunAttractionPct: Math.round(sim.sunFactor(k) * 100),
  }));
  if (auto) {
    const next = nextAct(sim.minute);
    f.program = { now: currentAct(sim.minute).label, next };
  }
  return f;
}

// Concluziile.
let insightsBusy = false;
let lastInsightAt = 0;

function renderInsights(result, f) {
  const items = result.items;
  if (items[0]) {
    addLog(f.clock, `Concluzie ${result.source === 'rules' ? 'reguli' : 'AI'}: ${items[0].titlu}`, 'ai');
    if (result.source !== 'rules' && items[0].prioritate === 'mare') toast(`AI: ${items[0].titlu}`, 'ai');
  }
  $('insSource').textContent = result.source === 'claude' ? `Claude · ${result.model || ''}` : result.source === 'llm' ? `LLM local · ${result.model || SETTINGS.ollamaModel}` : 'Reguli (AI indisponibil)';
  $('insSource').className = 'pill ' + (result.source === 'rules' ? '' : 'live');
  $('insTime').textContent = 'Generat la ' + f.clock;
  $('insDropped').textContent = result.dropped?.length ? `${result.dropped.length} concluzii respinse: conțineau cifre care nu există în date.` : '';
  $('insights').innerHTML = items.map((i) => `
    <article class="ins ${esc(i.prioritate)}">
      <div class="ins-top"><span class="tag ${esc(i.prioritate)}">${esc(CATEGORY_LABELS[i.categorie] || i.categorie)}</span><span class="muted">prioritate ${esc(i.prioritate === 'mica' ? 'mică' : i.prioritate)}</span></div>
      <h4>${esc(i.titlu)}</h4>
      <p class="ev">${esc(i.dovezi)}</p>
      ${i.cauza_probabila ? `<p class="muted">Cauză probabilă: ${esc(i.cauza_probabila)}</p>` : ''}
      <p class="act">→ ${esc(i.actiune)}</p>
    </article>`).join('') || '<p class="muted">Încă nu sunt destule date.</p>';
}

async function runInsights(manual = false) {
  const f = withVotes(metrics.facts());
  if (!f || insightsBusy) return;
  insightsBusy = true;
  lastInsightAt = performance.now();
  $('runInsights').disabled = true;
  $('runInsights').textContent = 'Analizez…';
  try {
    // Ordinea: Claude (prin serverul ai/), apoi Ollama local, apoi regulile.
    let r = null;
    for (const attempt of [claudeInsights, llmInsights]) {
      try { r = await attempt(f, SETTINGS); if (r.items.length) break; } catch (e) { console.warn('AI indisponibil:', e.message); r = null; }
    }
    renderInsights(r && r.items.length ? r : { ...(r || {}), source: 'rules', items: ruleInsights(f) }, f);
  } finally {
    insightsBusy = false;
    $('runInsights').disabled = false;
    $('runInsights').textContent = 'Analizează acum';
  }
}

// Detecția pe video real (scrisă de python/detect.py), dacă rulează.
// Când fișierul lipsește, verificăm mai rar, ca să nu umplem consola.
let liveMissSince = 0;
async function pollLive() {
  if (liveMissSince && Date.now() - liveMissSince < 15000) return;
  try {
    const res = await fetch(SETTINGS.liveCountsUrl + '?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error();
    const d = await res.json();
    const age = (Date.now() / 1000) - (d.timestamp || 0);
    if (age > 15) throw new Error();
    liveMissSince = 0;
    $('liveBox').hidden = false;
    $('liveInfo').textContent = `${d.source || 'video'} · actualizat acum ${Math.round(age)} s`;
    $('liveZones').innerHTML = Object.entries(d.zones || {}).map(([k, z]) => `
      <div class="vote-row"><span>${esc(z.name || k)}</span><span>${fmt(z.people)} pers${z.density != null ? ' · ' + String(z.density).replace('.', ',') + '/m²' : ''}</span></div>`).join('');
  } catch {
    liveMissSince = Date.now();
    $('liveBox').hidden = true;
  }
}

// Jurnalul live și notificările.
const log = [];
function addLog(clock, text, kind = 'info') {
  log.unshift({ clock, text, kind });
  if (log.length > 40) log.pop();
  $('log').innerHTML = log.slice(0, 14).map((e) => `<li class="log-${e.kind}"><span class="log-time">${esc(e.clock)}</span>${esc(e.text)}</li>`).join('');
}
function toast(text, kind = 'info') {
  if (fastForwarding) return;
  const el = document.createElement('div');
  el.className = 'toast toast-' + kind;
  el.textContent = text;
  $('toasts').appendChild(el);
  setTimeout(() => el.classList.add('out'), 5200);
  setTimeout(() => el.remove(), 5800);
}

let prevAct = null, prevAlerts = new Set(), prevFlowKey = '', prevQueues = new Set(), lastFlowMinute = -99, droppedSet = '';
const queueLogged = {};
function detectEvents(snap, f) {
  const act = auto ? currentAct(sim.minute).label : MODE_NAMES[sim.mode];
  if (act !== prevAct) { if (prevAct !== null) { addLog(snap.clock, act, 'act'); toast(`${snap.clock} · ${act}`, 'act'); } prevAct = act; }
  const alerts = new Set(f.alerts.map((a) => a.zone));
  for (const z of alerts) if (!prevAlerts.has(z)) {
    const a = f.alerts.find((x) => x.zone === z);
    addLog(snap.clock, `Alertă: ${z} a trecut de ${String(THRESHOLD).replace('.', ',')} pers/m² (${String(a.density).replace('.', ',')})`, 'alert');
    toast(`Alertă de aglomerare: ${z}`, 'alert');
  }
  for (const z of prevAlerts) if (!alerts.has(z)) addLog(snap.clock, `${z} a revenit sub prag`, 'ok');
  prevAlerts = alerts;
  // Fluxurile se notează doar când sunt mari și nu s-au repetat în ultimele 15 minute.
  const fk = f.flow ? f.flow.from + '>' + f.flow.to : '';
  if (fk && f.flow.lostPeople >= 1000 && (fk !== prevFlowKey || snap.minute - lastFlowMinute > 15)) {
    addLog(snap.clock, `Flux: ~${fmt(f.flow.lostPeople)} persoane de la ${f.flow.from} spre ${f.flow.to}`, 'flow');
    prevFlowKey = fk;
    lastFlowMinute = snap.minute;
  }
  if (f.currentSet) {
    const key = f.currentSet.artist + f.currentSet.start;
    if (f.currentSet.retentionPct < 80 && droppedSet !== key) {
      droppedSet = key;
      addLog(snap.clock, `${f.currentSet.artist} pierde publicul: ${f.currentSet.retentionPct}% din vârful setului`, 'alert');
      toast(`${f.currentSet.artist} pierde publicul (${f.currentSet.retentionPct}% din vârf)`, 'alert');
    }
  }
  const q = new Set(f.queues.map((x) => x.zone));
  for (const z of q) if (!prevQueues.has(z) && snap.minute - (queueLogged[z] ?? -99) > 15) {
    const x = f.queues.find((y) => y.zone === z);
    queueLogged[z] = snap.minute;
    addLog(snap.clock, `Coadă estimată la ${z}: ~${x.waitMinutes} min`, 'flow');
  }
  prevQueues = q;
}

function liveInfo() {
  const id = MODE_ARTIST[sim.mode];
  const a = ARTISTS.find((x) => x.id === id);
  return a ? { zone: a.stage, artist: a.name } : null;
}

// Un minut nou de festival: instantaneu, indicatori, evenimente.
function onMinute() {
  updateProgram();
  poiCounts = sim.countPois();
  if (!fastForwarding) renderPois();
  lastSnap = snapshot(sim);
  metrics.push(lastSnap);
  const f = metrics.facts();
  detectEvents(lastSnap, f);
  updatePanel(lastSnap, f);
  drawTimeline(tlCtx, tl, metrics.hist);
}

// „Sari la”: derulează simularea rapid până la ora aleasă, cu tot istoricul.
let fastForwarding = false;
function fastForward(hhmm) {
  const target = toMinute(hhmm);
  if (target <= sim.minute) { location.href = location.pathname + '?t=' + hhmm; return; }
  fastForwarding = true;
  setAuto(true);
  const saved = sim.speed;
  sim.speed = 4;
  while (sim.minute < target) {
    applySchedule();
    sim.step(0.05);
    const m = Math.floor(sim.minute);
    if (m !== lastMinute) { lastMinute = m; onMinute(); }
  }
  sim.speed = saved;
  fastForwarding = false;
  lastInsightAt = performance.now() - SETTINGS.insightEverySec * 1000;
}
document.querySelectorAll('[data-jump]').forEach((b) => b.addEventListener('click', () => fastForward(b.dataset.jump)));

// Măsuri pe hartă: puncte de interes și „ce-ar fi dacă”.
let placing = null, cursor = null, highlightPoi = null, poiCounts = [];
POIS_DEFAULT.forEach((p) => sim.addPoi(p));

$('poiTools').innerHTML = Object.entries(POI_TYPES).map(([k, t]) =>
  `<button data-poi="${k}" aria-pressed="false"><i class="dot" style="background:${t.color}"></i>+ ${esc(t.label)}</button>`).join('');
document.querySelectorAll('[data-poi]').forEach((b) => b.addEventListener('click', () => {
  placing = placing === b.dataset.poi ? null : b.dataset.poi;
  document.querySelectorAll('[data-poi]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.poi === placing)));
  map.classList.toggle('placing', Boolean(placing));
  $('placeHint').textContent = placing ? `Dă click pe hartă unde vrei să pui: ${POI_TYPES[placing].label}. Contează unde îl pui: lângă o scenă adaugă oameni acolo.` : 'Alege un tip, apoi dă click pe hartă.';
}));

function mapPoint(e) {
  const r = map.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
map.addEventListener('mousemove', (e) => { cursor = placing ? mapPoint(e) : null; });
map.addEventListener('mouseleave', () => { cursor = null; });
map.addEventListener('click', (e) => {
  if (!placing) return;
  const pt = mapPoint(e);
  const type = placing;
  const label = POI_TYPES[type].label;
  const count = sim.pois.filter((p) => p.type === type).length + 1;
  const poi = { type, x: Math.round(pt.x), y: Math.round(pt.y), name: count > 1 ? `${label} ${count}` : label };
  const result = whatIf(sim, poi, { auto });
  const added = sim.addPoi(poi);
  highlightPoi = added.id;
  setTimeout(() => { if (highlightPoi === added.id) highlightPoi = null; }, 8000);
  placing = null;
  map.classList.remove('placing');
  document.querySelectorAll('[data-poi]').forEach((x) => x.setAttribute('aria-pressed', 'false'));
  $('placeHint').textContent = 'Alege un tip, apoi dă click pe hartă.';
  renderImpact(added, result);
  renderPois();
  const clock = lastSnap ? lastSnap.clock : '';
  addLog(clock, `Măsură: ${added.name} adăugat${result.changed[0] ? ` · ${result.changed[0].name} ${pct(result.changed[0])}` : ''}`, 'ok');
  toast(`${added.name} adăugat · efectul e calculat pe următoarele ${WHATIF_MINUTES} min`, 'act');
});

const dec = (v) => String(v).replace('.', ',');
const pct = (z) => (z.changePct == null ? '' : (z.changePct > 0 ? '+' : '') + z.changePct + '%');

function renderImpact(poi, r) {
  const rows = r.changed.map((z) => {
    const good = z.after < z.before ? (z.zone === 'chill' || z.zone === 'st' ? false : true) : (z.zone === 'chill' || z.zone === 'st');
    return `<div class="imp-row"><span>${esc(z.name)}</span><span>${dec(z.before)} → <strong>${dec(z.after)}</strong> pers/m²</span><span class="${good ? 'up' : 'down'}">${pct(z)}</span></div>`;
  }).join('') || '<p class="muted">Nicio zonă nu se schimbă vizibil. Încearcă alt loc.</p>';
  const queues = r.queues.map((q) => `<div class="imp-row"><span>Coadă ${esc(q.name)}</span><span>${q.before} → <strong>${q.after}</strong> min</span><span class="${q.after < q.before ? 'up' : q.after > q.before ? 'down' : ''}">${q.after - q.before > 0 ? '+' : ''}${q.after - q.before} min</span></div>`).join('');
  const fz = r.focus;
  const focus = fz ? `
    <div class="imp-row"><span>Vârf de aglomerare · ${esc(fz.name)}</span><span>${dec(fz.peakBefore)} → <strong>${dec(fz.peakAfter)}</strong> pers/m²</span><span class="${(fz.zone === 'chill') === (fz.peakAfter > fz.peakBefore) ? 'up' : 'down'}">${fz.peakAfter - fz.peakBefore > 0 ? '+' : ''}${dec(Math.round((fz.peakAfter - fz.peakBefore) * 100) / 100)}</span></div>` : '';
  const spread = `<div class="imp-row"><span>Dezechilibru între zone (mai mic = public mai uniform)</span><span>${dec(r.spreadBefore)} → <strong>${dec(r.spreadAfter)}</strong></span><span class="${r.spreadAfter < r.spreadBefore ? 'up' : r.spreadAfter > r.spreadBefore ? 'down' : ''}">${r.spreadAfter - r.spreadBefore > 0 ? '+' : ''}${dec(Math.round((r.spreadAfter - r.spreadBefore) * 100) / 100)}</span></div>`;
  const over = `<div class="imp-row"><span>Minute peste prag (toate zonele)</span><span>${r.overBefore} → <strong>${r.overAfter}</strong></span><span class="${r.overAfter < r.overBefore ? 'up' : r.overAfter > r.overBefore ? 'down' : ''}">${r.overAfter - r.overBefore > 0 ? '+' : ''}${r.overAfter - r.overBefore}</span></div>`;
  $('impact').innerHTML = `
    <div class="imp-head"><strong>${esc(poi.name)}</strong> <span class="muted">· următoarele ${r.minutes} min, cu măsura față de fără ea (media a 10 rulări)</span></div>
    <div class="imp-big">~${fmt(r.poiPeople)} <span>persoane în medie la ${esc(poi.name)}</span></div>
    ${rows}${focus}${queues}${spread}${over}`;
}

function renderPois() {
  $('poiList').innerHTML = sim.pois.map((p) => {
    const c = poiCounts.find((x) => x.id === p.id);
    return `<li><i class="dot" style="background:${POI_TYPES[p.type].color}"></i><span>${esc(p.name)}</span><span class="muted">${c ? fmt(c.dots * 50) + ' pers' : ''}</span><button class="x" data-remove="${p.id}" aria-label="Șterge ${esc(p.name)}">×</button></li>`;
  }).join('');
  $('poiList').querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => { sim.removePoi(+b.dataset.remove); renderPois(); }));
}

// Bucla principală.
let last = performance.now(), lastMinute = -1;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  applySchedule();
  sim.step(dt);
  const minute = Math.floor(sim.minute);
  if (minute !== lastMinute) {
    lastMinute = minute;
    onMinute();
  }
  drawMap(mapCtx, map, sim, lastSnap, { showCones: $('cones').checked, live: liveInfo(), time: now, placing, cursor, highlightPoi, poiCounts });
  if (!insightsBusy && now - lastInsightAt > SETTINGS.insightEverySec * 1000 && metrics.hist.length > 5) runInsights();
  requestAnimationFrame(frame);
}

const clockStart = () => '20:00';

(async function start() {
  $('threshold').textContent = String(THRESHOLD).replace('.', ',');
  resize();
  votes = await createVotes(SETTINGS);
  votes.onChange(refreshVotes);
  refreshVotes();
  setInterval(refreshVotes, 5000);
  setInterval(pollLive, 2000);
  lastInsightAt = performance.now() - (SETTINGS.insightEverySec - 8) * 1000;
  addLog(clockStart(), 'Porțile se deschid', 'act');
  const jump = new URLSearchParams(location.search).get('t');
  if (jump && /^\d\d:\d\d$/.test(jump)) fastForward(jump);
  requestAnimationFrame(frame);
})();
