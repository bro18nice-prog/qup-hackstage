// Configurarea festivalului: zone, camere, artiști și setări.
// Coordonatele sunt pe o hartă logică de 680 x 400.

export const W = 740;
export const H = 400;

// Câte persoane reale reprezintă un punct din simulare.
export const SCALE = 50;

// Pragul de siguranță, în persoane pe m².
export const THRESHOLD = 2.5;

// spot = zona în care stau oamenii (x, y, lățime, înălțime)
// m2 = suprafața zonei, folosită pentru densitate
// boxes = construcțiile desenate (scene, tarabe), doar vizual
export const ZONES = {
  main:  { n: 'Scena principală', spot: [220, 70, 240, 90],  m2: 3600, kind: 'stage',   boxes: [[230, 16, 220, 40, 'Scena principală']] },
  s2:    { n: 'Scena 2',          spot: [500, 140, 95, 80],  m2: 3000,  kind: 'stage',   boxes: [[600, 140, 60, 80, 'Scena 2']] },
  st:    { n: 'Tarabe',           spot: [95, 100, 45, 120],  m2: 500,  kind: 'vendor',  boxes: [[20, 100, 70, 30, 'Taraba 1'], [20, 145, 70, 30, 'Taraba 2'], [20, 190, 70, 30, 'Taraba 3']] },
  food:  { n: 'Food court',       spot: [20, 330, 130, 30],  m2: 1600,  kind: 'service', boxes: [[20, 282, 130, 40, 'Food court']] },
  bar:   { n: 'Bar central',      spot: [470, 250, 140, 28], m2: 1400,  kind: 'service', boxes: [[480, 286, 120, 38, 'Bar central']] },
  ent:   { n: 'Intrare',          spot: [270, 330, 140, 28], m2: 600,  kind: 'gate',    boxes: [[270, 362, 140, 30, 'Intrare']] },
  chill: { n: 'Zona de relaxare', spot: [200, 232, 110, 55], m2: 1200,  kind: 'leisure', boxes: [], sunny: true },
  wc:    { n: 'Toalete',          spot: [600, 330, 70, 24],  m2: 300,  kind: 'service', boxes: [[615, 362, 55, 30, 'Toalete']] },
};

// Ponderile de atracție ale zonelor în fiecare scenariu.
export const MODES = {
  normal: { main: 3,  s2: 2,  st: 2,  food: 2, bar: 2.5, ent: 0.3, chill: 0.4, wc: 0.8 },
  A:      { main: 14, s2: 1,  st: 0.6, food: 1, bar: 1.5, ent: 0.1, chill: 0.2, wc: 0.5 },
  B:      { main: 2,  s2: 10, st: 0.6, food: 1, bar: 1.5, ent: 0.1, chill: 0.2, wc: 0.5 },
  C:      { main: 7,  s2: 1.5, st: 1.2, food: 1.5, bar: 2, ent: 0.2, chill: 0.4, wc: 0.6 },
  P:      { main: 1,  s2: 1,  st: 2,  food: 5, bar: 6,   ent: 0.2, chill: 0.8, wc: 2.5 },
};

export const MODE_NAMES = { normal: 'Program normal', A: 'Concert Artist A', B: 'Concert Artist B', C: 'Concert Artist C', P: 'Pauză' };

// Ce artist cântă în fiecare scenariu de concert.
export const MODE_ARTIST = { A: 'a', B: 'b', C: 'c' };

// Programul serii, rulat automat. Orele după miezul nopții continuă seara (00:30 = după 23:59).
export const SCHEDULE = [
  { at: '20:00', mode: 'normal', label: 'Porțile se deschid' },
  { at: '20:30', mode: 'C', label: 'Artist C pe Scena principală' },
  { at: '21:15', mode: 'P', label: 'Pauză' },
  { at: '21:40', mode: 'B', label: 'Artist B pe Scena 2' },
  { at: '22:20', mode: 'P', label: 'Pauză înainte de headliner' },
  { at: '22:45', mode: 'A', label: 'Artist A (headliner) pe Scena principală' },
  { at: '23:59', mode: 'normal', label: 'După concerte' },
];

// Câte puncte sunt pe teren în timpul serii (se interpolează între valori).
export const CROWD_CURVE = [['20:00', 120], ['21:00', 220], ['22:30', 320], ['23:59', 320], ['01:00', 180]];

// Incidente de test. Modifică atracția zonelor; AI-ul NU le primește, trebuie să le descopere din cifre.
// mul = înmulțește atracția zonei, add = adaugă atracție.
export const INCIDENTS = [
  { at: '20:50', minutes: 14, label: 'Val de sosiri la intrare', effect: { ent: { add: 5 } } },
  { at: '21:50', minutes: 14, label: 'Happy hour la Bar central', effect: { bar: { add: 12 } } },
  { at: '23:10', minutes: 10, label: 'Problemă de sunet la Scena principală', effect: { main: { mul: 0.3 }, bar: { add: 3 }, chill: { add: 2 } } },
];

// O cameră virtuală: poziție, direcție (grade), unghi de vedere, rază și zona pe care o acoperă.
// Pentru un festival nou se schimbă doar lista asta.
export const CAMERAS = [
  { n: 'Cam 1', z: 'main',  x: 340, y: 205, a: -90, f: 140, r: 185 },
  { n: 'Cam 2', z: 's2',    x: 548, y: 250, a: -90, f: 120, r: 122, lx: -50, ly: -10 },
  { n: 'Cam 3', z: 'st',    x: 200, y: 160, a: 180, f: 100, r: 125, lx: -14, ly: 16 },
  { n: 'Cam 4', z: 'food',  x: 172, y: 345, a: 180, f: 70,  r: 160 },
  { n: 'Cam 5', z: 'bar',   x: 634, y: 264, a: 180, f: 40,  r: 175 },
  { n: 'Cam 6', z: 'ent',   x: 460, y: 344, a: 180, f: 40,  r: 200 },
  { n: 'Cam 7', z: 'chill', x: 255, y: 305, a: -90, f: 140, r: 80 },
];

// Artiști / DJ și piese fictive (regulamentul cere permisiune pentru nume și muzică reale).
// songs = 10–20 piese din care DJ-ul oricum poate cânta; publicul votează din ele înainte de set.
// partener = artist partener BP: doar la el apare golden ticket-ul (un votant tras la întâmplare).
export const ARTISTS = [
  { id: 'a', name: 'Artist A', stage: 'main', partener: true, songs: [
    'Neon peste oraș', 'Nopți de iulie', 'Linia de orizont', 'Ritmul din piept', 'Valuri de lumină',
    'Ultimul tren', 'Cer de cobalt', 'Inima pe repeat', 'Strada fără nume', 'Dans până dimineața',
    'Ecou în beton', 'Frecvența ta', 'Febra de vineri', 'Aripi de sticlă', 'Bas în ploaie',
    'Răsărit pe acoperiș'] },
  { id: 'b', name: 'Artist B', stage: 's2', partener: false, songs: [
    'Puls digital', 'Cartierul doarme', 'Lumini pe autostradă', 'Vibrații adânci', 'Oglinzi',
    'Noaptea e tânără', 'Drum spre mare', 'Semnal pierdut', 'Gravitație zero', 'Sub stroboscop',
    'Zori de aur', 'Pași pe ring'] },
  { id: 'c', name: 'Artist C', stage: 'main', partener: true, songs: [
    'Prima scânteie', 'Cetatea de lumini', 'Fum și laser', 'Ora de vârf', 'Orbită',
    'Ceasul fără ace', 'Tobe în noapte', 'Ploaie de vară', 'Clubul de pe colț', 'Altitudine'] },
];

export const VOTES_PER_ARTIST = 3;

export const SETTINGS = {
  // Claude, prin serverul din ai/ (pornit cu: cd ai && npm install && npm start). Se încearcă primul.
  aiServerUrl: 'http://localhost:8787',

  // LLM local (Ollama), a doua variantă. Schimbați modelul cu cel descărcat pe laptop.
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.1:8b',
  insightEverySec: 45,
  llmTimeoutSec: 60,

  // Supabase pentru votul de pe telefoane. Gol = vot local (doar pe acest laptop).
  supabaseUrl: 'https://cytksexhukecmfkdafce.supabase.co',
  supabaseAnonKey: 'sb_publishable_xXsoTWQTWAGdxmE7ruqZ1g_6gX2xxOF',

  // Fișierul scris de python/detect.py (detecție pe video real).
  liveCountsUrl: 'data/live_counts.json',
};

// Puncte pe care organizatorul le poate adăuga pe hartă, ca să testeze o măsură.
// add = atracție nouă; split = preia o parte din cererea unei zone existente (de exemplu un al doilea bar).
export const POI_TYPES = {
  taraba:  { label: 'Tarabă',        color: '#ff8050', split: { zone: 'st', share: 0.4 }, add: 0.3, dwell: [4, 9] },
  bar:     { label: 'Bar nou',       color: '#ffb547', split: { zone: 'bar', share: 0.45 }, dwell: [5, 10] },
  food:    { label: 'Food truck',    color: '#ff8050', split: { zone: 'food', share: 0.45 }, dwell: [5, 10] },
  umbra:   { label: 'Umbrele',       color: '#2ee6a6', add: 0.6, shade: true, dwell: [6, 14] },
  apa:     { label: 'Punct de apă',  color: '#60a5fa', add: 0.8, dwell: [2, 4] },
  sponsor: { label: 'Stand sponsor', color: '#a78bfa', add: 1.0, dwell: [3, 7] },
};

// Soarele: zonele marcate `sunny` sunt evitate cât e soare și cald; umbrelele puse în zonă anulează efectul.
export const SUN = {
  sunset: '20:50',
  penaltyDay: 0.15,     // atracția zonei înainte de apus (din 1)
  penaltyEvening: 0.4,  // după apus rămân căldura și nisipul încins
  shadeGain: 0.35,      // cât recuperează fiecare grup de umbrele pus în zonă
};

// Punctele care există deja la începutul serii.
export const POIS_DEFAULT = [
  { type: 'taraba', x: 160, y: 62, name: 'Merch oficial' },
  { type: 'apa', x: 430, y: 300, name: 'Punct de apă' },
];

// Cât de departe se uită simularea când testează o măsură.
export const WHATIF_MINUTES = 30;
