// Configurarea festivalului: zone, camere, artiști și setări.
// Coordonatele sunt pe o hartă logică de 680 x 400.

export const W = 680;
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
  s2:    { n: 'Scena 2',          spot: [500, 140, 95, 80],  m2: 1500,  kind: 'stage',   boxes: [[600, 140, 60, 80, 'Scena 2']] },
  st:    { n: 'Tarabe',           spot: [95, 100, 45, 120],  m2: 900,  kind: 'vendor',  boxes: [[20, 100, 70, 30, 'Taraba 1'], [20, 145, 70, 30, 'Taraba 2'], [20, 190, 70, 30, 'Taraba 3']] },
  food:  { n: 'Food court',       spot: [20, 330, 130, 30],  m2: 1600,  kind: 'service', boxes: [[20, 282, 130, 40, 'Food court']] },
  bar:   { n: 'Bar central',      spot: [470, 250, 140, 28], m2: 1400,  kind: 'service', boxes: [[480, 286, 120, 38, 'Bar central']] },
  ent:   { n: 'Intrare',          spot: [270, 330, 140, 28], m2: 600,  kind: 'gate',    boxes: [[270, 362, 140, 30, 'Intrare']] },
  chill: { n: 'Zona chill',       spot: [200, 232, 110, 55], m2: 1200,  kind: 'leisure', boxes: [] },
  wc:    { n: 'Toalete',          spot: [600, 330, 70, 24],  m2: 300,  kind: 'service', boxes: [[615, 362, 55, 30, 'Toalete']] },
};

// Ponderile de atracție ale zonelor în fiecare scenariu.
export const MODES = {
  normal: { main: 3,  s2: 2,  st: 2,  food: 2, bar: 2.5, ent: 0.3, chill: 0.4, wc: 0.8 },
  A:      { main: 14, s2: 1,  st: 0.6, food: 1, bar: 1.5, ent: 0.1, chill: 0.2, wc: 0.5 },
  B:      { main: 2,  s2: 10, st: 0.6, food: 1, bar: 1.5, ent: 0.1, chill: 0.2, wc: 0.5 },
  P:      { main: 1,  s2: 1,  st: 2,  food: 5, bar: 6,   ent: 0.2, chill: 0.8, wc: 2.5 },
};

export const MODE_NAMES = { normal: 'Program normal', A: 'Concert Artist A', B: 'Concert Artist B', P: 'Pauză' };

// Ce artist cântă în fiecare scenariu de concert.
export const MODE_ARTIST = { A: 'a', B: 'b' };

// O cameră virtuală: poziție, direcție (grade), unghi de vedere, rază și zona pe care o acoperă.
// Pentru un festival nou se schimbă doar lista asta.
export const CAMERAS = [
  { n: 'Cam 1', z: 'main',  x: 340, y: 205, a: -90, f: 140, r: 185 },
  { n: 'Cam 2', z: 's2',    x: 548, y: 250, a: -90, f: 120, r: 122, lx: -50, ly: 1 },
  { n: 'Cam 3', z: 'st',    x: 200, y: 160, a: 180, f: 100, r: 125, lx: -14, ly: 16 },
  { n: 'Cam 4', z: 'food',  x: 172, y: 345, a: 180, f: 70,  r: 160 },
  { n: 'Cam 5', z: 'bar',   x: 634, y: 264, a: 180, f: 40,  r: 175 },
  { n: 'Cam 6', z: 'ent',   x: 460, y: 344, a: 180, f: 40,  r: 200 },
  { n: 'Cam 7', z: 'chill', x: 255, y: 305, a: -90, f: 140, r: 80 },
];

// Artiști și piese fictive (regulamentul cere permisiune pentru nume și muzică reale).
export const ARTISTS = [
  { id: 'a', name: 'Artist A', stage: 'main', songs: ['Piesa 1', 'Piesa 2', 'Piesa 3', 'Piesa 4', 'Piesa 5', 'Piesa 6'] },
  { id: 'b', name: 'Artist B', stage: 's2',   songs: ['Piesa 1', 'Piesa 2', 'Piesa 3', 'Piesa 4', 'Piesa 5'] },
  { id: 'c', name: 'Artist C', stage: 'main', songs: ['Piesa 1', 'Piesa 2', 'Piesa 3', 'Piesa 4'] },
];

export const VOTES_PER_ARTIST = 3;

export const SETTINGS = {
  // LLM local (Ollama). Schimbați modelul cu cel descărcat pe laptop.
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.1:8b',
  insightEverySec: 30,
  llmTimeoutSec: 60,

  // Supabase pentru votul de pe telefoane. Gol = vot local (doar pe acest laptop).
  supabaseUrl: '',
  supabaseAnonKey: '',

  // Fișierul scris de python/detect.py (detecție pe video real).
  liveCountsUrl: 'data/live_counts.json',
};
