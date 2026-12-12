// Vremea reală de la Beach, Please! 2026 (Costinești, 8–12 iulie 2026) pentru panoul lui Shelly.
// Sursa: Open-Meteo (gratuit, fără cheie API, CC BY 4.0). Arhiva (ERA5) dă temperatura, ploaia,
// vântul și umiditatea; UV-ul nu e în arhivă, așa că îl luăm din istoricul prognozelor Open-Meteo.
// Fără rețea (sau după 3 s) folosim copia salvată în web/data/vreme-bp-2026.json.
// Alerta vine din reguli scrise aici, fără AI.

export const LOC = { nume: 'Costinești (Beach, Please! 2026)', lat: 43.95, lon: 28.64 };
export const ZILE_FESTIVAL = ['2026-07-08', '2026-07-09', '2026-07-10', '2026-07-11', '2026-07-12'];
export const ORE_SEARA = ['18:00', '19:00', '20:00', '21:00', '22:00', '23:00', '00:00', '01:00', '02:00'];

const TZ = 'Europe%2FBucharest';
const ARHIVA = 'https://archive-api.open-meteo.com/v1/archive';
const ISTORIC_PROGNOZE = 'https://historical-forecast-api.open-meteo.com/v1/forecast';
const ZI_DUPA = '2026-07-13'; // seara de 12 iulie ține până la 02:00 pe 13

export function urlArhiva(loc = LOC) {
  return `${ARHIVA}?latitude=${loc.lat}&longitude=${loc.lon}&start_date=${ZILE_FESTIVAL[0]}&end_date=${ZI_DUPA}`
    + '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,apparent_temperature_max'
    + `&hourly=temperature_2m,relative_humidity_2m,apparent_temperature&timezone=${TZ}`;
}

export function urlUv(loc = LOC) {
  return `${ISTORIC_PROGNOZE}?latitude=${loc.lat}&longitude=${loc.lon}&start_date=${ZILE_FESTIVAL[0]}`
    + `&end_date=${ZILE_FESTIVAL[ZILE_FESTIVAL.length - 1]}&daily=uv_index_max&timezone=${TZ}`;
}

// ---- Reguli de alertă (fără AI) -------------------------------------------------------------
// Pragurile sunt simple și se citesc dintr-o privire; prima regulă potrivită de la roșu în jos câștigă.
export const PRAGURI = {
  aparenta: { galben: 32, portocaliu: 35, rosu: 40 }, // °C resimțite
  uv: { galben: 8, portocaliu: 11 },
  vant: { galben: 50, portocaliu: 70 },              // km/h, rafale pentru scenă și corturi
  ploaie: { galben: 10, portocaliu: 25 },            // mm pe zi
};

const RANG = { galben: 1, portocaliu: 2, rosu: 3 };

/** Alerta pentru o zi: `zi` din `zile`, `ore` = seara acelei zile. Întoarce null dacă e liniște. */
export function alertaDin(zi, ore = []) {
  if (!zi) return null;
  const aparenta = Math.max(
    Number.isFinite(zi.aparenta_max) ? zi.aparenta_max : -Infinity,
    ...ore.map((o) => (Number.isFinite(o.aparenta) ? o.aparenta : -Infinity)),
  );
  const motive = [];
  const P = PRAGURI;
  if (aparenta >= P.aparenta.rosu) motive.push(['rosu', `căldură extremă (${fmt(aparenta)} °C resimțite): opriți intrările în zona de lângă scenă, apă și puncte de răcire la fiecare 50 m`]);
  else if (aparenta >= P.aparenta.portocaliu) motive.push(['portocaliu', `caniculă (${fmt(aparenta)} °C resimțite): apă gratuită la intrări, umbră, echipaj medical lângă scenă`]);
  else if (aparenta >= P.aparenta.galben) motive.push(['galben', `cald (${fmt(aparenta)} °C resimțite): apă gratuită + umbră`]);
  if (Number.isFinite(zi.uv)) {
    if (zi.uv >= P.uv.portocaliu) motive.push(['portocaliu', `UV extrem (${fmt(zi.uv)}): mutați cozile la umbră, cremă de soare la intrări`]);
    else if (zi.uv >= P.uv.galben) motive.push(['galben', `UV foarte mare (${fmt(zi.uv)}): umbră la cozi și cremă de soare`]);
  }
  if (Number.isFinite(zi.vant_kmh)) {
    if (zi.vant_kmh >= P.vant.portocaliu) motive.push(['portocaliu', `vânt puternic (${fmt(zi.vant_kmh)} km/h): verificați structurile scenei și corturile`]);
    else if (zi.vant_kmh >= P.vant.galben) motive.push(['galben', `vânt (${fmt(zi.vant_kmh)} km/h): fixați bannerele și corturile`]);
  }
  if (Number.isFinite(zi.ploaie_mm)) {
    if (zi.ploaie_mm >= P.ploaie.portocaliu) motive.push(['portocaliu', `ploaie multă (${fmt(zi.ploaie_mm)} mm): pelerine la intrări, verificați cablurile`]);
    else if (zi.ploaie_mm >= P.ploaie.galben) motive.push(['galben', `ploaie (${fmt(zi.ploaie_mm)} mm): pelerine la intrări`]);
  }
  if (!motive.length) return null;
  motive.sort((a, b) => RANG[b[0]] - RANG[a[0]]);
  const text = motive.map((m) => m[1]).join('; ');
  return { nivel: motive[0][0], text: text[0].toUpperCase() + text.slice(1) };
}

function fmt(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}

// ---- Transformarea răspunsului Open-Meteo în forma panoului ---------------------------------

/** Ziua festivalului: acceptă '2026-07-09', un index 0–4 sau nimic (prima zi). */
export function alegeZi(zi) {
  if (typeof zi === 'number' && ZILE_FESTIVAL[zi]) return ZILE_FESTIVAL[zi];
  if (typeof zi === 'string' && ZILE_FESTIVAL.includes(zi)) return zi;
  return ZILE_FESTIVAL[0];
}

function ziUrmatoare(data) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Toate cele 5 zile + serile fiecărei zile (18:00–02:00), din răspunsurile Open-Meteo. */
export function dinOpenMeteo(arhiva, uvRasp = null) {
  const d = arhiva.daily;
  const uvPeZi = {};
  (uvRasp?.daily?.time || []).forEach((t, i) => { uvPeZi[t] = uvRasp.daily.uv_index_max[i]; });
  const zile = ZILE_FESTIVAL.map((data) => {
    const i = d.time.indexOf(data);
    if (i < 0) throw new Error(`Open-Meteo nu are ziua ${data}`);
    return {
      data,
      tmax: d.temperature_2m_max[i],
      tmin: d.temperature_2m_min[i],
      ploaie_mm: d.precipitation_sum[i],
      vant_kmh: d.wind_speed_10m_max[i],
      uv: Number.isFinite(uvPeZi[data]) ? uvPeZi[data] : null,
      aparenta_max: d.apparent_temperature_max?.[i] ?? null,
    };
  });
  const h = arhiva.hourly;
  const peOra = {};
  h.time.forEach((t, i) => { peOra[t] = i; });
  const ore_pe_zi = {};
  for (const data of ZILE_FESTIVAL) {
    const urm = ziUrmatoare(data);
    ore_pe_zi[data] = ORE_SEARA.map((ora) => {
      const i = peOra[`${ora < '12:00' ? urm : data}T${ora}`];
      if (i === undefined || h.temperature_2m[i] == null) throw new Error(`Open-Meteo nu are ora ${ora} pentru ${data}`);
      return { ora, temp: h.temperature_2m[i], umiditate: h.relative_humidity_2m[i], aparenta: h.apparent_temperature[i] };
    });
  }
  return { zile, ore_pe_zi };
}

/** Forma finală cerută de panou, pentru ziua aleasă. */
export function rezultat(sursa, { zile, ore_pe_zi }, zi, loc = LOC) {
  const data = alegeZi(zi);
  const ore = ore_pe_zi[data] || [];
  return {
    sursa,
    loc: { nume: loc.nume, lat: loc.lat, lon: loc.lon },
    zi: data,
    zile,
    ore,
    ore_pe_zi,
    alerta: alertaDin(zile.find((z) => z.data === data), ore),
  };
}

// ---- Rețea cu timeout + rezervă offline -----------------------------------------------------

async function cuTimeout(url, ms, fetchFn) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetchFn(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

export const URL_REZERVA = new URL('../../data/vreme-bp-2026.json', import.meta.url);

/**
 * opt.zi        '2026-07-09' sau 0–4 (implicit prima zi)
 * opt.timeoutMs implicit 3000
 * opt.offline   true = sari direct la rezervă
 * opt.rezerva   obiectul din vreme-bp-2026.json (dacă îl ai deja; altfel îl citim)
 * opt.fetch     pentru teste
 */
export async function vremeFestival(opt = {}) {
  const fetchFn = opt.fetch || globalThis.fetch?.bind(globalThis);
  const ms = opt.timeoutMs ?? 3000;
  if (!opt.offline && fetchFn) {
    try {
      const [arhiva, uv] = await Promise.all([
        cuTimeout(urlArhiva(), ms, fetchFn),
        cuTimeout(urlUv(), ms, fetchFn).catch(() => null), // UV e opțional
      ]);
      return rezultat('Open-Meteo', dinOpenMeteo(arhiva, uv), opt.zi);
    } catch { /* cădem pe rezervă */ }
  }
  let rez = opt.rezerva;
  if (!rez) {
    if (!fetchFn) throw new Error('Fără fetch și fără opt.rezerva');
    const r = await fetchFn(URL_REZERVA);
    rez = await r.json();
  }
  const ore_pe_zi = rez.ore_pe_zi || { [rez.zi || ZILE_FESTIVAL[0]]: rez.ore };
  return rezultat('rezervă offline', { zile: rez.zile, ore_pe_zi }, opt.zi, rez.loc || LOC);
}
