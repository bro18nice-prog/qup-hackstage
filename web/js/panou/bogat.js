// Panoul lui Shelly, partea „bogată” (ca în Delfi): bara din stânga cu cifrele festivalului și
// secțiunile de sub propunerile agentului (istoricul deciziilor, bani pe zone, siguranță, vremea,
// transport, sponsori). Ce vine din simulare (oameni, cozi, vânzări, decizii) e la fel ca în restul
// panoului; ce nu are încă o sursă (parcări, taxiuri, pază, sponsori, „ieri”) e inventat plauzibil,
// cu seed fix, și e marcat „Simulat” pe ecran. Vremea vine din js/panou/vreme.js (date reale), dacă există.
import { capacity, HOURS } from './data.js';
import { ZONES } from '../config.js';
import { clock } from '../metrics.js';

// Generator cu seed (mulberry32): aceleași cifre la fiecare repetiție a pitch-ului.
const rng = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hourOf = (m) => +clock(m).slice(0, 2);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// Diferența față de aceeași oră de ieri (seed fix). bun: +1 = creșterea e bună, -1 = scăderea e bună.
const r0 = rng(2026);
const IERI = {
  oameni: 0.04 + r0() * 0.05, intrati: 0.03 + r0() * 0.05, bani: 0.09 + r0() * 0.06, coadaMed: -(0.16 + r0() * 0.08),
  coadaMax: -(0.07 + r0() * 0.08), alerte: 0.18 + r0() * 0.1, aprobate: 0.12 + r0() * 0.1, energie: 0.02 + r0() * 0.05,
  medical: -(0.24 + r0() * 0.08), apa: 0.26 + r0() * 0.1,
};

const STAGE_IDS = Object.keys(ZONES).filter((z) => ZONES[z].kind === 'stage');
const MONEY = [['bar', 'Bar'], ['food', 'Food court'], ['st', 'Merch și tarabe'], ['sp', 'Sponsori']];
const r1 = rng(4242);
const SPONSOR_H = HOURS.map(() => Math.round((3400 + r1() * 1900) / 10) * 10); // lei pe oră de activare
const SPONSORS = [
  { n: 'Sponsor băuturi', zona: 'bar', ecran: 0.34, tinta: 40000 },
  { n: 'Sponsor telecom', zona: 'chill', ecran: 0.26, tinta: 22000 },
  { n: 'Sponsor bancă', zona: 'ent', ecran: 0.22, tinta: 30000 },
  { n: 'Sponsor auto', zona: 'st', ecran: 0.18, tinta: 12000 },
];
const AID = [['Prim ajutor 1', 'lângă Scena principală', 0.42], ['Prim ajutor 2', 'lângă Scena 2', 0.27], ['Prim ajutor 3', 'Food court', 0.18], ['Punct mobil', 'intrare', 0.13]];
const GATES = [['Poarta A', 0.5], ['Poarta B', 0.32], ['Poarta C (VIP)', 0.18]];
const PARK = [['P1 · VIP', 450, 1.1], ['P2 · Nord', 1800, 0.95], ['P3 · Sud', 1400, 0.8]];

export function createBogat({ N, esc, fmt, patch, swap, badge }) {
  const sgn = (p) => `${p >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(p * 100))}%`;
  const delta = (p, bun = 1, fata = '') => `<span class="${p * bun >= 0 ? 'up' : 'dn'}"><b>${sgn(p)}</b></span>${fata ? ' ' + fata : ''}`;

  // ——— cifrele comune (bara din stânga le folosește, secțiunile la fel) ———
  function cifre(f, agent, eNow) {
    const now = f.now(), ms = f.minutes;
    const st = f.posStats().filter((p) => p.staff > 0);
    const oameniOre = sum(ms.map((x) => x.total)) / 60; // oameni × ore de la deschidere
    const medical = Math.round(oameniOre / 1000 * 0.9);
    const dec = agent.proposals.filter((p) => p.status !== 'asteapta');
    const aprob = dec.filter((p) => p.status === 'aprobat');
    const last5 = ms.slice(-5);
    return {
      now, oameniOre, medical,
      // intrați azi: cel puțin vârful de până acum, plus cei care au plecat deja (~6%)
      intrati: Math.max(sum(ms.map((x) => x.arrived)), Math.round(Math.max(0, ...ms.map((x) => x.total)) * 1.06 / 10) * 10),
      bani: sum(f.pos.map((p) => sum(Object.values(p.rev)))),
      coadaMed: st.length ? sum(st.map((p) => p.wait)) / st.length : 0,
      worst: [...st].sort((a, b) => b.wait - a.wait)[0],
      alerte: aprob.length + agent.proposals.filter((p) => p.verificat?.nimerit).length + Math.floor(ms.length / 19),
      aprob: aprob.length, decise: dec.length,
      energie: eNow ?? (last5.length ? Math.round(sum(last5.map((x) => x.energy[STAGE_IDS[0]] || 0)) / last5.length) : 0),
      energieReal: eNow != null,
      apa: Math.round(oameniOre * 0.11 / 10) * 10,
    };
  }

  // ——— cifrele mari ale festivalului (cardul „Festivalul azi”), cu ▲/▼ față de ieri ———
  function lat(box, f, agent, eNow) {
    if (!f.now()) {
      swap(box, `<div class="empty"><b>Seara n-a început încă</b><span>Cifrele festivalului apar după primul minut de la deschiderea porților.</span></div>`);
      return;
    }
    const c = cifre(f, agent, eNow);
    const rows = [
      ['Oameni în festival acum', N(c.now.total), delta(IERI.oameni)],
      ['Intrați azi', N(c.intrati), delta(IERI.intrati)],
      ['Încasări la bar și tarabe', `${N(c.bani)}<span class="u">lei</span>`, delta(IERI.bani)],
      ['Timp mediu la coadă', `${N(c.coadaMed, 1)}<span class="u">min</span>`, delta(IERI.coadaMed, -1)],
      ['Cea mai lungă coadă', c.worst ? `${N(c.worst.wait)}<span class="u">min</span>` : '—', c.worst ? `${delta(IERI.coadaMax, -1)} · la ${esc(c.worst.n)}` : 'nicio casă deschisă'],
      ['Alerte rezolvate', N(c.alerte), delta(IERI.alerte)],
      ['Propuneri aprobate', `${N(c.aprob)}<span class="u">din ${c.decise}</span>`, c.decise ? delta(IERI.aprobate) : 'nicio propunere decisă încă'],
      [`Energia sălii${c.energieReal ? ' · REAL' : ' (scenă)'}`, `${N(c.energie)}<span class="u">/ 100</span>`, delta(IERI.energie)],
      ['Cazuri medicale', N(c.medical), delta(IERI.medical, -1, 'față de BP 2026')],
      ['Apă gratuită împărțită', `${N(c.apa)}<span class="u">litri</span>`, delta(IERI.apa)],
    ];
    patch(box, rows.map(([l, v, d]) => `<div class="tile stral"><div class="l">${l}</div><div class="v num">${v}</div><div class="d">${d}</div></div>`).join(''));
  }

  // ——— istoricul deciziilor: propus → aprobat/refuzat → efect măsurat ———
  const DEC = { aprobat: ['Aprobat', 'goodTxt'], refuzat: ['Refuzat', 'dim'], expirat: ['A expirat', 'dim'], inlocuit: ['Înlocuit de una mai mare', 'dim'] };
  function istoric(box, sumBox, f, agent) {
    const list = agent.proposals.filter((p) => p.status !== 'asteapta').sort((a, b) => b.m - a.m);
    const MAXR = 8;
    const v = list.filter((p) => p.verificat), hit = v.filter((p) => p.verificat.nimerit);
    swap(sumBox, list.length ? `decise: ${list.length} · aprobate: ${list.filter((p) => p.status === 'aprobat').length} · refuzate: ${list.filter((p) => p.status === 'refuzat').length} · ${v.length ? `a nimerit ${hit.length} din ${v.length}` : 'nicio predicție verificată încă'}` : '');
    if (!list.length) {
      patch(box, `<div class="empty"><b>Nicio decizie încă în seara asta</b><span>Fiecare propunere a agentului apare aici cu ce ai hotărât și cu efectul măsurat la 10 minute după aprobare.</span><div class="btns"><button class="n-btn-2" data-act="jump">Sari la 23:00</button></div></div>`);
      return;
    }
    const nowM = f.now()?.m ?? 0;
    patch(box, `<div class="scroll"><table class="bg-ist"><thead><tr><th>Ora</th><th>Propus</th><th>Decizia</th><th>Efect măsurat</th></tr></thead><tbody>${list.slice(0, MAXR).map((p) => {
      const [dt, dc] = DEC[p.status] || [p.status, 'dim'];
      const ef = p.verificat ? `<span class="${p.verificat.nimerit ? 'goodTxt' : 'warnTxt'}">${p.verificat.nimerit ? '✓ a nimerit' : '✗ a ratat'}</span> · prezis ${esc(p.pred.text)}, real ${esc(String(p.verificat.real))}${esc(p.pred.unit)}`
        : p.status === 'aprobat' ? `<span class="dim">se măsoară la ${clock(p.pred.la)}${p.pred.la > nowM ? ` (în ${p.pred.la - nowM} min)` : ''}</span>` : '<span class="dim">—</span>';
      return `<tr><td class="num">${esc(p.ora)}</td><td>${esc(p.ce)}</td><td class="${dc}">${dt}${p.motiv ? ': ' + esc(p.motiv) : ''}</td><td>${ef}</td></tr>`;
    }).join('')}</tbody></table></div>${list.length > MAXR ? `<p class="note">Cele mai noi ${MAXR}; încă ${list.length - MAXR} mai vechi sunt în jurnalul agentului.</p>` : ''}`);
  }

  // ——— bani pe zone, pe ore (grafice mici, aceeași scară; ora în curs mai deschisă) ———
  function bani(box, totBox, f) {
    const now = f.now(); if (!now) return;
    const hNow = hourOf(now.m);
    const byH = HOURS.map((h) => f.minutes.filter((x) => hourOf(x.m) === h));
    const cell = MONEY.map(([z]) => HOURS.map((h, i) => {
      const ms = byH[i]; if (!ms.length) return null;
      if (z === 'sp') return Math.round(SPONSOR_H[i] * ms.length / 60);
      return Math.round(sum(f.pos.filter((p) => p.zone === z).map((p) => sum(ms.map((x) => p.rev[x.m] || 0)))));
    }));
    const max = Math.max(1, ...cell.flat().filter((x) => x != null));
    const tot = cell.map((r) => sum(r.filter((x) => x != null)));
    const all = sum(tot);
    const hourTot = HOURS.map((_, i) => sum(cell.map((r) => r[i] || 0)));
    const best = hourTot.indexOf(Math.max(...hourTot));
    const hh = (h) => String(h).padStart(2, '0') + ':00';
    swap(totBox, `Total în seara asta: <b class="num">${fmt(all)} lei</b> · cea mai bună oră până acum: ${hh(HOURS[best])}`);
    patch(box, MONEY.map(([z, n], k) => `<div class="bg-mrow"><span class="bg-mn">${n}${z === 'sp' ? ' <span class="dim">(tarif inventat)</span>' : ''}</span><div class="bg-mbars" role="img" aria-label="${esc(n)}: ${fmt(tot[k])} lei în seara asta">${cell[k].map((v, i) => v == null
      ? `<i class="later" title="${hh(HOURS[i])}: ora n-a început"></i>`
      : `<i class="${HOURS[i] === hNow ? 'cur' : ''}" title="${esc(n)} · ${hh(HOURS[i])}${HOURS[i] === hNow ? ' (în curs)' : ''}: ${fmt(v)} lei"><b style="height:${Math.max(2, v / max * 100).toFixed(1)}%"></b></i>`).join('')}</div><span class="bg-mt num">${N(tot[k])} lei</span></div>`).join('')
      + `<div class="bg-mrow bg-maxis" aria-hidden="true"><span></span><div class="bg-mbars">${HOURS.map((h) => `<span>${hh(h)}</span>`).join('')}</div><span></span></div>`);
  }

  // ——— siguranța ———
  function siguranta(box, f, agent) {
    const now = f.now(); if (!now) return;
    const c = cifre(f, agent, null);
    const zs = Object.entries(now.zones).map(([z, d]) => [z, d.name, d.density]).sort((a, b) => b[2] - a[2]);
    const SC = 6, PLAF = 5;
    const dens = zs.map(([z, n, d]) => {
      const cls = d >= PLAF ? 'crit' : d >= 4 ? 'warn' : '';
      return `<div class="hb" title="${esc(n)}: ${d.toFixed(1).replace('.', ',')} oameni/m²"><span>${esc(n)}</span><div class="track"><div class="fill mx-bara ${cls}" style="width:${clamp(d / SC * 100, 0, 100)}%"></div><div class="mark" style="left:${PLAF / SC * 100}%"></div></div><span class="r num"><b class="${cls === 'crit' ? 'badTxt' : cls ? 'warnTxt' : ''}">${N(d, 1)}</b> / m²</span></div>`;
    }).join('');
    const m = now.m, hrs = (m - (f.minutes[0]?.m ?? m)) / 60;
    const tura = hourOf(m) >= 14 || hourOf(m) < 2 ? ['Tura 2', '14:00–02:00', '02:00'] : ['Tura 3', '02:00–10:00', '10:00'];
    const paza = Math.round(48 + now.total / 900);
    const caz = AID.map(([n, loc, w], i) => [n, loc, Math.round(c.medical * w), (m + i * 7) % 23 < 4]);
    patch(box, `<div class="bars">${dens}</div><p class="note">Linia = plafonul de 5 oameni/m². Densitatea vine din camere (oameni / suprafața zonei).</p>
      <div class="bg-mini">
        <div><span class="l">Ture de pază</span><b class="num">${N(paza)}<span class="u">agenți la post</span></b><span class="d">${tura[0]} (${tura[1]}) · schimbul la ${tura[2]}</span></div>
        <div><span class="l">Cazuri medicale azi</span><b class="num">${N(c.medical)}</b><span class="d"><span class="up"><b>${sgn(IERI.medical)}</b></span> față de BP 2026 · ${hrs.toFixed(1).replace('.', ',')} ore de la deschidere</span></div>
      </div>
      <ul class="bg-aid">${caz.map(([n, loc, k, busy]) => `<li><b>${esc(n)}</b><span>${esc(loc)}</span><span class="num">${N(k)} cazuri</span><span class="${busy ? 'warnTxt' : 'goodTxt'}">${busy ? '▲ ocupat acum' : '● liber'}</span></li>`).join('')}</ul>`);
  }

  // ——— transport și parcări (totul SIMULAT, legat de sosirile din simulare) ———
  const r2 = rng(777);
  const TAXI = HOURS.map(() => 0.85 + r2() * 0.3);
  function transport(box, f) {
    const now = f.now(); if (!now) return;
    const intrati = Math.max(sum(f.minutes.map((x) => x.arrived)), Math.max(0, ...f.minutes.map((x) => x.total)));
    const auto = intrati * 0.22 / 2.6; // 22% vin cu mașina, 2,6 oameni pe mașină
    const park = PARK.map(([n, cap, w]) => [n, clamp(auto * w / 3 / cap, 0.03, 0.98)]);
    const m = now.m, hNow = hourOf(m);
    const pleaca = (h) => h >= 20 || h < 2 ? (h === 0 ? 1 : h === 1 ? 1.6 : h - 19) : 0.4;
    const taxi = HOURS.map((h, i) => {
      const ms = f.minutes.filter((x) => hourOf(x.m) === h);
      return ms.length ? Math.round(now.total / 1000 * 9 * pleaca(h) * TAXI[i] * ms.length / 60) : null;
    });
    const tmax = Math.max(1, ...taxi.filter((x) => x != null));
    const ent = now.zones.ent?.people || 0;
    const shuttleIn = 12 - (m % 12);
    const curse = Math.floor(f.minutes.length / 12);
    patch(box, `<div class="bg-sub"><h3>Parcări ocupate</h3><div class="bars">${park.map(([n, p]) => {
      const cls = p >= 0.95 ? 'crit' : p >= 0.85 ? 'warn' : '';
      return `<div class="hb"><span>${esc(n)}</span><div class="track"><div class="fill mx-bara ${cls}" style="width:${(p * 100).toFixed(1)}%"></div></div><span class="r num"><b class="${cls === 'crit' ? 'badTxt' : cls ? 'warnTxt' : ''}">${N(p * 100)}%</b></span></div>`;
    }).join('')}</div></div>
      <div class="bg-sub"><h3>Cozi la intrare, pe porți</h3><div class="bars">${GATES.map(([n, w]) => {
        const min = ent * w / (n.includes('VIP') ? 40 : 55);
        const cls = min > 20 ? 'crit' : min > 10 ? 'warn' : '';
        return `<div class="hb"><span>${esc(n)}</span><div class="track"><div class="fill mx-bara ${cls}" style="width:${clamp(min / 30 * 100, 0, 100)}%"></div><div class="mark" style="left:${10 / 30 * 100}%"></div></div><span class="r num"><b class="${cls === 'crit' ? 'badTxt' : cls ? 'warnTxt' : ''}">${N(min)}</b> min</span></div>`;
      }).join('')}</div></div>
      <div class="bg-mini">
        <div><span class="l">Shuttle spre oraș</span><b class="num">${N(shuttleIn)}<span class="u">min până pleacă</span></b><span class="d">${N(curse)} curse azi · ~${N(Math.round(48 + (now.total % 7)))} oameni pe cursă</span></div>
        <div><span class="l">Taxiuri pe oră</span><div class="bg-taxi" role="img" aria-label="Taxiuri pe oră">${taxi.map((v, i) => v == null ? `<i class="later" title="${String(HOURS[i]).padStart(2, '0')}:00: ora n-a început"></i>` : `<i class="${HOURS[i] === hNow ? 'cur' : ''}" title="${String(HOURS[i]).padStart(2, '0')}:00: ${fmt(v)} taxiuri"><b style="height:${Math.max(3, v / tmax * 100).toFixed(1)}%"></b></i>`).join('')}</div><span class="d">${HOURS.map((h) => String(h).padStart(2, '0')).join(' · ')}</span></div>
      </div>`);
  }

  // ——— sponsori: expunere pe ecrane și oameni trecuți prin zona lor ———
  const zoneSeen = {}; // oameni-minute pe zonă, din simulare
  function sponsori(box, f) {
    const now = f.now(); if (!now) return;
    const minEcrane = f.minutes.length * 0.6; // 60% din timp ecranele arată reclame
    for (const s of SPONSORS) zoneSeen[s.zona] = sum(f.minutes.map((x) => x.zones[s.zona]?.people || 0)) / 8; // ~8 min stă un om în zonă
    patch(box, `<div class="scroll"><table><thead><tr><th>Sponsor</th><th class="n">Min. pe ecrane</th><th>Zona</th><th class="n">Oameni prin zonă</th><th class="n">Din țintă</th></tr></thead><tbody>${SPONSORS.map((s) => {
      const om = zoneSeen[s.zona], p = om / s.tinta;
      return `<tr><td>${esc(s.n)}</td><td class="n">${N(minEcrane * s.ecran)}</td><td class="dim">${esc(ZONES[s.zona]?.n || s.zona)}</td><td class="n">${N(om)}</td><td class="n ${p >= 1 ? 'goodTxt' : ''}">${N(p * 100)}%</td></tr>`;
    }).join('')}</tbody></table></div>`);
  }

  // ——— vremea, BP 2026 (date reale, din js/panou/vreme.js) ———
  let vreme = null, vremeErr = false;
  async function incarcaVremea() {
    try {
      const mod = await import('./vreme.js');
      vreme = await mod.vremeFestival();
    } catch { vremeErr = true; }
  }
  const zi = (d) => { const x = new Date(d); return isNaN(x) ? esc(d) : x.toLocaleDateString('ro-RO', { weekday: 'short', day: 'numeric', month: 'short' }); };
  const ora = (o) => { const s = String(o); const m = s.match(/T?(\d{2}:\d{2})/); return m ? m[1] : s; };
  const n1 = (x) => (Math.round(x * 10) / 10).toString().replace('.', ',');
  function vremeCard(box, badgeBox) {
    if (!vreme) {
      swap(badgeBox, '<span class="badge">REAL</span>');
      swap(box, `<div class="empty"><b>Vremea se încarcă</b><span>${vremeErr ? 'Datele meteo nu sunt încă în panou. Restul panoului merge normal; cardul se umple singur când apar.' : 'Caut temperaturile din zilele BP 2026…'}</span></div>`);
      return;
    }
    const v = vreme, ore = (v.ore || []).filter((o) => typeof o.aparenta === 'number');
    swap(badgeBox, badge(true));
    let chart = '';
    if (ore.length > 1) {
      const W = 600, H = 140, lo = Math.floor(Math.min(...ore.map((o) => o.aparenta)) - 2), hi = Math.ceil(Math.max(...ore.map((o) => o.aparenta)) + 2);
      const x = (i) => i / (ore.length - 1) * W, y = (t) => H - 6 - (t - lo) / (hi - lo) * (H - 12);
      const pts = ore.map((o, i) => `${x(i).toFixed(1)},${y(o.aparenta).toFixed(1)}`).join(' ');
      const imax = ore.reduce((b, o, i) => o.aparenta > ore[b].aparenta ? i : b, 0);
      const hot = 32;
      const step = W / ore.length;
      chart = `<div class="bg-vg"><div class="bg-vmax">Cel mai cald în orele de mai jos: <b class="num">${n1(ore[imax].aparenta)} °C</b> resimțit, la ${esc(ora(ore[imax].ora))}</div>
        <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Temperatura resimțită pe ore, între ${lo} și ${hi} grade">
          ${hot > lo && hot < hi ? `<line x1="0" x2="${W}" y1="${y(hot)}" y2="${y(hot)}" stroke="rgba(251,191,36,.6)" stroke-width="1" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>` : ''}
          <polyline points="${pts}" fill="none" stroke="#d4d4da" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
          ${ore.map((o, i) => `<rect x="${(x(i) - step / 2).toFixed(1)}" y="0" width="${step.toFixed(1)}" height="${H}" fill="transparent"><title>${esc(ora(o.ora))}: resimțit ${n1(o.aparenta)} °C · aer ${n1(o.temp)} °C · umiditate ${Math.round(o.umiditate)}%</title></rect>`).join('')}
        </svg>
        <div class="eaxis"><span>${esc(ora(ore[0].ora))}</span><span>${hot > lo && hot < hi ? 'linia punctată = 32 °C resimțit' : ''}</span><span>${esc(ora(ore[ore.length - 1].ora))}</span></div></div>`;
    }
    const al = v.alerta;
    const alerta = al ? `<div class="alert warn"><span class="what"><b>Alertă meteo${al.nivel ? ' · ' + esc(al.nivel) : ''}</b> <span class="act">${esc(al.text)}${/apă gratuită/i.test(al.text) ? '' : ' → <b>apă gratuită + umbră</b>'}: dublează punctele de apă și deschide corturile de umbră; vezi Siguranța.</span></span></div>`
      : '<div class="ok">Fără alertă meteo. Punctele de apă gratuită rămân deschise ca de obicei.</div>';
    const zile = (v.zile || []).slice(0, 5);
    swap(box, `${alerta}${chart}${zile.length ? `<div class="scroll"><table><thead><tr><th>Ziua</th><th class="n">Max / min</th><th class="n">Ploaie</th><th class="n">Vânt</th><th class="n">UV</th></tr></thead><tbody>${zile.map((d) => `<tr><td>${zi(d.data)}</td><td class="n">${n1(d.tmax)}° / ${n1(d.tmin)}°</td><td class="n">${n1(d.ploaie_mm)} mm</td><td class="n">${Math.round(d.vant_kmh)} km/h</td><td class="n ${d.uv >= 8 ? 'warnTxt' : ''}">${n1(d.uv)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <p class="note">Sursa: ${esc(v.sursa || 'Open-Meteo')}${v.loc?.nume ? ' · ' + esc(v.loc.nume) : ''}. Datele sunt din zilele BP 2026, nu de azi.</p>`);
  }

  // ——— harta reală a festivalului (OpenStreetMap, din js/panou/harta.js, dacă există) ———
  // Contract: hartaFestival(el, { zone: [{ id, nume, ocupare: 0..1 }] }) → { actualizeaza(zone) }.
  let harta = null, hartaStare = 'incarca', hartaMin = null;
  const zoneHarta = (f) => { const now = f.now(); return Object.keys(ZONES).map((id) => ({ id, nume: ZONES[id].n, ocupare: now?.zones[id] ? clamp(now.zones[id].people / capacity(id), 0, 1) : 0 })); };
  async function incarcaHarta(el, f) {
    try {
      const mod = await import('./harta.js');
      el.innerHTML = '';
      harta = await mod.hartaFestival(el, { zone: zoneHarta(f) });
      hartaStare = 'gata'; hartaMin = f.now()?.m ?? null;
    } catch {
      hartaStare = 'lipsa';
      el.innerHTML = '<div class="empty"><b>Harta se încarcă</b><span>Harta reală a festivalului nu e încă în panou. Restul panoului merge normal; echilibrul zonelor de mai sus are aceleași cifre.</span></div>';
    }
  }
  function hartaTick(f) {
    const m = f.now()?.m;
    if (hartaStare !== 'gata' || m == null || m === hartaMin) return;
    hartaMin = m;
    try { harta?.actualizeaza?.(zoneHarta(f)); } catch { }
  }

  return { incarcaHarta, hartaTick, lat, istoric, bani, siguranta, transport, sponsori, vremeCard, incarcaVremea, cifre };
}
