// „Întreabă”: Selly întreabă în română, răspunsul vine doar din funcțiile fixe din tools.js.
// Cu server AI: Claude alege funcțiile, panoul le rulează aici (datele stau în panou), iar
// răspunsul trece numai dacă fiecare cifră din el apare în rezultatele funcțiilor.
// Fără server, fără net sau peste 8 s: răspunsul din șablon, cu aceleași cifre.
import { capacity, HOURS } from './data.js';

const R = (x) => Math.round(x);
const hh = (h) => String(h).padStart(2, '0') + ':00';
const fmt = (n) => R(n).toLocaleString('ro-RO');

export function createAsk({ fest, real, aiUrl, deadlineMs = 8000 }) {
  // ---- funcțiile, calculate din datele panoului ----
  const run = (name, input = {}) => {
    const f = fest();
    const st = f.posStats();
    switch (name) {
      case 'cozi': {
        const n = Math.max(1, Math.min(10, input.top || 5));
        const rows = [...st].sort((a, b) => b.wait - a.wait).slice(0, n).map((p) => ({ punct: p.n, minute: R(p.wait), la_coada: p.queue, oameni_la_casa: p.staff }));
        return { sursa: 'SIMULAT', interval: `acum (${f.now().clock})`, date: rows, grafic: { titlu: 'Minute de așteptat', unitate: 'min', rows: rows.map((r) => [r.punct, r.minute]) } };
      }
      case 'vanzari': {
        const heat = f.heat();
        const rows = f.pos.map((p, i) => ({ punct: p.n, lei_pe_ora: Object.fromEntries(HOURS.map((h, j) => [hh(h), heat[i][j]]).filter((x) => x[1] != null)), lei_pe_ora_acum: R(st[i].perHour) }));
        return { sursa: 'SIMULAT', interval: `20:00–${f.now().clock}`, date: rows, grafic: { titlu: 'Lei pe oră, acum', unitate: 'lei', rows: [...rows].sort((a, b) => b.lei_pe_ora_acum - a.lei_pe_ora_acum).map((r) => [r.punct, r.lei_pe_ora_acum]) } };
      }
      case 'pierderi': {
        const total = f.pos.reduce((s, p) => s + Object.values(p.lost).reduce((a, b) => a + b, 0), 0);
        const rows = [...st].sort((a, b) => b.lostHour - a.lostHour).map((p) => ({ punct: p.n, pierdut_ultima_ora_lei: R(p.lostHour), coada_acum_minute: R(p.wait) }));
        return { sursa: 'SIMULAT', interval: `pe oră, la ritmul ultimei ore; totalul de la 20:00 la ${f.now().clock}`, date: { total_seara_lei: R(total), pe_puncte: rows }, grafic: { titlu: 'Pierdut pe oră, la ritmul de acum (estimat)', unitate: 'lei', rows: rows.filter((r) => r.pierdut_ultima_ora_lei > 0).slice(0, 6).map((r) => [r.punct, r.pierdut_ultima_ora_lei]) } };
      }
      case 'zone': {
        const rows = Object.entries(f.now().zones).map(([z, d]) => ({ zona: d.name, oameni: d.people, procent_din_capacitate: R(d.people / capacity(z) * 100) })).sort((a, b) => b.procent_din_capacitate - a.procent_din_capacitate);
        return { sursa: 'SIMULAT', interval: `acum (${f.now().clock})`, date: rows, grafic: { titlu: '% din capacitate', unitate: '%', rows: rows.map((r) => [r.zona, r.procent_din_capacitate]) } };
      }
      case 'sosiri': {
        const rows = HOURS.map((h) => {
          const ms = f.minutes.filter((x) => Math.floor((x.m % 1440) / 60) === h);
          if (!ms.length) return null;
          return { ora: hh(h), in_festival_la_final_de_ora: ms[ms.length - 1].total, varf_in_ora: Math.max(...ms.map((x) => x.total)), au_intrat: ms.reduce((s, x) => s + x.arrived, 0) };
        }).filter(Boolean);
        return { sursa: 'SIMULAT', interval: `20:00–${f.now().clock}`, date: rows, grafic: { titlu: 'Oameni în festival, la final de oră', unitate: '', rows: rows.map((r) => [r.ora, r.in_festival_la_final_de_ora]) } };
      }
      case 'artisti': {
        const rows = f.artists().map((a) => a.state === 'urmeaza' ? { artist: a.artist.name, ora: a.at, stare: 'urmează' }
          : { artist: a.artist.name, ora: a.at, stare: a.state === 'acum' ? 'cântă acum' : 'terminat', energie_medie: a.energyAvg, ramasi_la_final_procent: R(a.stay * 100), fani_noi: a.fans, barurile_in_set_procent: a.barIndex == null ? null : R(a.barIndex * 100) });
        return { sursa: 'SIMULAT', interval: 'seturile de azi', date: rows, grafic: { titlu: 'Energia medie pe set', unitate: '', rows: rows.filter((r) => r.energie_medie != null).map((r) => [r.artist, r.energie_medie]) } };
      }
      case 'sala_reala': {
        const r = real();
        return { sursa: 'REAL', interval: 'sala de azi', date: { energometru_pornit: r.energyNow != null, energie_acum: r.energyNow, energie_medie: r.energyAvg, voturi_encore: r.votes, pe_optiuni: r.counts },
          grafic: { titlu: 'Voturi pe opțiuni', unitate: '', rows: Object.entries(r.counts || {}).sort((a, b) => b[1] - a[1]).slice(0, 5) } };
      }
      default: return { eroare: 'funcție necunoscută' };
    }
  };

  // ---- răspunsurile din șablon (merg și fără net) ----
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const ROUTES = [
    ['pierderi', /pierd|pierz|bani|pierdut/],
    ['cozi', /coad|cozi|astept/],
    ['artisti', /artist|cine a tinut|set|fan|concert|cel mai bine/],
    ['sosiri', /pleac|vine|veni|sosi|intra|cand|ora|lumea/],
    ['zone', /zon|aglomer|capacit|plin|densit|scena/],
    ['sala_reala', /sala|vot|encore|aplauz|energometru|juriu/],
    ['vanzari', /vand|vanz|incas|lei|tarab|bar|mancare|food/],
  ];
  const route = (q) => (ROUTES.find(([, re]) => re.test(norm(q))) || [null])[0];

  const template = (name, res) => {
    const d = res.date;
    switch (name) {
      case 'pierderi': {
        const top = d.pe_puncte[0];
        return top.pierdut_ultima_ora_lei > 0
          ? `Cel mai mult pierzi la ${top.punct}: ~${fmt(top.pierdut_ultima_ora_lei)} lei pe oră la ritmul de acum, cu o coadă de ${top.coada_acum_minute} min acum. În total, seara asta: ~${fmt(d.total_seara_lei)} lei pierduți (SIMULAT, estimat).`
          : `În ultima oră nu s-au pierdut bani din cauza cozilor. Total pe seară: ~${fmt(d.total_seara_lei)} lei (SIMULAT, estimat).`;
      }
      case 'cozi': { const t = d[0]; return `Cea mai lungă coadă e la ${t.punct}: ${t.minute} min, ${t.la_coada} oameni, ${t.oameni_la_casa} la casă. ${d.filter((x) => x.minute > 10).length} puncte trec acum de 10 minute (SIMULAT).`; }
      case 'vanzari': { const r = [...d].sort((a, b) => b.lei_pe_ora_acum - a.lei_pe_ora_acum); return `Cel mai bine vinde acum ${r[0].punct}: ${fmt(r[0].lei_pe_ora_acum)} lei pe oră. Cel mai slab: ${r[r.length - 1].punct}, ${fmt(r[r.length - 1].lei_pe_ora_acum)} lei pe oră (SIMULAT).`; }
      case 'zone': return `Cea mai plină zonă e ${d[0].zona}: ${fmt(d[0].oameni)} oameni, ${d[0].procent_din_capacitate}% din capacitate. ${d.filter((x) => x.procent_din_capacitate >= 80).length} zone trec de 80% (SIMULAT).`;
      case 'sosiri': {
        if (!d.length) return 'Încă nu am date despre sosiri.';
        const peak = [...d].sort((a, b) => b.varf_in_ora - a.varf_in_ora)[0], most = [...d].sort((a, b) => b.au_intrat - a.au_intrat)[0], last = d[d.length - 1];
        const drop = d.find((x, i) => i > 0 && x.in_festival_la_final_de_ora < d[i - 1].in_festival_la_final_de_ora);
        return `Cei mai mulți au intrat între ${most.ora} și ora următoare: ${fmt(most.au_intrat)}. Vârful a fost la ${peak.ora}, cu ${fmt(peak.varf_in_ora)} în festival. ${drop ? `Lumea pleacă în ora de la ${drop.ora}: la final rămăseseră ${fmt(drop.in_festival_la_final_de_ora)}.` : `Încă n-a început plecarea: la ${last.ora} erau ${fmt(last.in_festival_la_final_de_ora)}.`} (SIMULAT)`;
      }
      case 'artisti': {
        const done = d.filter((x) => x.energie_medie != null);
        if (!done.length) return 'Niciun set nu a început încă.';
        const best = [...done].sort((a, b) => b.energie_medie - a.energie_medie)[0];
        const bars = [...done].filter((x) => x.barurile_in_set_procent != null).sort((a, b) => a.barurile_in_set_procent - b.barurile_in_set_procent)[0];
        const held = bars && bars.barurile_in_set_procent < 0 ? ` La ${bars.artist} barurile au vândut cu ${-bars.barurile_in_set_procent}% mai puțin decât în minutele fără concert, deci setul a ținut lumea în fața scenei.` : '';
        return `${best.artist} a avut cea mai mare energie: ${best.energie_medie} din 100, cu ${best.fani_noi} fani noi.${held} (SIMULAT)`;
      }
      case 'sala_reala': return `${d.energometru_pornit ? `Energia sălii acum: ${d.energie_acum}, media ${d.energie_medie}.` : 'Energometrul e oprit.'} ${d.voturi_encore ? `La encore au votat ${fmt(d.voturi_encore)} oameni (REAL).` : 'Nimeni n-a votat încă la encore de pe telefon (REAL).'}`;
    }
    return '';
  };

  // ---- verificarea cifrelor ----
  const nums = (s) => (String(s).match(/\d+(?:[.,]\d+)*/g) || []).map((t) => {
    if (/^\d{1,3}(\.\d{3})+$/.test(t)) return +t.replace(/\./g, '');
    return +t.replace(/\./g, '').replace(',', '.');
  }).filter((n) => Number.isFinite(n));
  const verify = (text, allowedText) => {
    const allowed = nums(allowedText);
    const bad = nums(text).filter((n) => !allowed.some((a) => Math.abs(a - n) <= Math.max(0.5, Math.abs(a) * 0.01)));
    return { ok: bad.length === 0, bad };
  };

  // ---- Claude prin serverul nostru (cheia stă doar acolo) ----
  async function viaAI(q) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), deadlineMs);
    const messages = [{ role: 'user', content: q }];
    const used = [];
    try {
      for (let i = 0; i < 4; i++) {
        const r = await fetch(aiUrl.replace(/\/$/, '') + '/api/ai/intreaba', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages }), signal: ctrl.signal });
        if (!r.ok) throw new Error('server ' + r.status);
        const res = await r.json();
        messages.push({ role: 'assistant', content: res.content });
        if (res.stop_reason === 'tool_use') {
          const results = res.content.filter((b) => b.type === 'tool_use').map((b) => {
            const out = run(b.name, b.input);
            used.push({ name: b.name, out });
            return { type: 'tool_result', tool_use_id: b.id, content: JSON.stringify({ sursa: out.sursa, interval: out.interval, date: out.date }) };
          });
          messages.push({ role: 'user', content: results });
          continue;
        }
        if (res.stop_reason === 'refusal') throw new Error('refuz');
        const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join(' ').trim();
        if (!text) throw new Error('gol');
        return { text, used };
      }
      throw new Error('prea multe pași');
    } finally { clearTimeout(timer); }
  }

  // Întoarce: { text, sursa, din: 'ai'|'sablon'|'fara-date', used: [{name,out}], motiv }
  async function ask(q) {
    const name = route(q);
    // Înainte de primul minut al serii nu există încă cifre simulate (doar sala reală poate avea).
    if (!fest().now() && name !== 'sala_reala') return { text: 'Seara încă n-a început, deci n-am cifre de arătat. Primele apar după primul minut de la deschiderea porților: pornește ceasul sau sari la 22:50.', din: 'fara-date', used: [] };
    if (aiUrl) {
      try {
        const { text, used } = await viaAI(q);
        if (!used.length && !nums(text).length) return { text, din: 'ai', used, sursa: null };
        const v = verify(text, JSON.stringify(used.map((u) => u.out.date)) + ' ' + q);
        if (v.ok) return { text, din: 'ai', used, sursa: used.map((u) => u.out.sursa) };
        if (name) { const out = run(name); return { text: template(name, out), din: 'sablon', used: [{ name, out }], motiv: `Claude a scris cifre care nu sunt în date (${v.bad.join(', ')}), așa că arăt răspunsul din șablon.` }; }
      } catch (e) {
        if (name) { const out = run(name); return { text: template(name, out), din: 'sablon', used: [{ name, out }], motiv: e.name === 'AbortError' ? 'Claude n-a răspuns în 8 s.' : 'Serverul AI nu răspunde.' }; }
      }
    }
    if (!name) return { text: 'Nu am date despre asta. Pot răspunde despre vânzări, cozi, bani pierduți, zone, sosiri, artiști și sala de azi.', din: 'fara-date', used: [] };
    const out = run(name);
    return { text: template(name, out), din: 'sablon', used: [{ name, out }] };
  }

  return { ask, run, route, template, verify };
}
