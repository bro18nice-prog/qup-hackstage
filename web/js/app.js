// Dashboard-ul: leagă simularea, indicatorii, votul și concluziile.
import { H, W, CAMERAS, ZONES, ARTISTS, SETTINGS, MODE_NAMES, THRESHOLD } from './config.js';
import { createSim } from './sim.js';
import { snapshot, createMetrics } from './metrics.js';
import { ruleInsights, llmInsights, CATEGORY_LABELS } from './insights.js';
import { createVotes, topSongs } from './votes.js';
import { currentAct, nextAct, crowdTarget, activeIncidents, modifiersAt } from './schedule.js';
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
  $('insSource').textContent = result.source === 'llm' ? `LLM local · ${SETTINGS.ollamaModel}` : 'Reguli (LLM indisponibil)';
  $('insSource').className = 'pill ' + (result.source === 'llm' ? 'live' : '');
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
    const r = await llmInsights(f, SETTINGS);
    renderInsights(r.items.length ? r : { ...r, source: 'rules', items: ruleInsights(f) }, f);
  } catch (e) {
    console.warn('LLM indisponibil:', e.message);
    renderInsights({ source: 'rules', items: ruleInsights(f) }, f);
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
    updateProgram();
    lastSnap = snapshot(sim);
    metrics.push(lastSnap);
    updatePanel(lastSnap, metrics.facts());
    drawTimeline(tlCtx, tl, metrics.hist);
  }
  drawMap(mapCtx, map, sim, lastSnap, { showCones: $('cones').checked });
  if (!insightsBusy && now - lastInsightAt > SETTINGS.insightEverySec * 1000 && metrics.hist.length > 5) runInsights();
  requestAnimationFrame(frame);
}

(async function start() {
  $('threshold').textContent = String(THRESHOLD).replace('.', ',');
  resize();
  votes = await createVotes(SETTINGS);
  votes.onChange(refreshVotes);
  refreshVotes();
  setInterval(refreshVotes, 5000);
  setInterval(pollLive, 2000);
  lastInsightAt = performance.now() - (SETTINGS.insightEverySec - 8) * 1000;
  requestAnimationFrame(frame);
})();
