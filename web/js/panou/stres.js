// Date de test pentru panouri, NUMAI cu ?stres=1 în adresă: un festival mare (20 de puncte de vânzare,
// 6 scene), un artist cu 15 piese și nume foarte lungi. Schimbă configurația doar în memoria paginii,
// înainte să pornească simularea; js/config.js rămâne neatins. Fără parametru nu face nimic.
import { ZONES, MODES, CAMERAS, MODE_ARTIST, MODE_NAMES, ARTISTS, SCHEDULE } from '../config.js';

const on = typeof location !== 'undefined' && new URLSearchParams(location.search).get('stres') === '1';

export const STRES = on ? apply() : null;

function apply() {
  // Patru scene în plus (în colțurile hărții), fiecare cu camera ei.
  const extra = [
    ['s3', 'Scena 3 · Cortul de pe plajă', [30, 20, 80, 50]],
    ['s4', 'Scena 4 · Terasa de nord', [620, 20, 90, 60]],
    ['s5', 'Scena 5 · Pontonul', [330, 180, 60, 40]],
    ['s6', 'Scena 6 · Clubul de după', [440, 340, 90, 30]],
  ];
  for (const [id, n, spot] of extra) {
    ZONES[id] = { n, spot, m2: 1500, kind: 'stage', boxes: [] };
    CAMERAS.push({ n: 'Cam ' + id, z: id, x: spot[0] + spot[2] / 2, y: spot[1] + spot[3] / 2, a: 0, f: 360, r: 90 });
    for (const m of Object.values(MODES)) m[id] = 0.6;
  }
  // Artiștii: nume lungi, unul fără spații, iar Artist A are 15 piese cu titluri lungi.
  ARTISTS[0].name = 'Artist A și Orchestra Filarmonică de Vară a Litoralului (set aniversar)';
  ARTISTS[0].songs = Array.from({ length: 15 }, (_, i) => i === 3
    ? 'PiesaCuUnTitluFoarteLungFaraNiciunSpatiuCareNuSePoateRupe'
    : `Piesa ${i + 1}: o baladă foarte lungă despre marea de la miezul nopții, varianta extinsă`);
  ARTISTS[1].name = 'ArtistBCuNumeLipitFaraSpatiiDeLaInceputPanaLaSfarsit';
  const more = [
    ['d', 'Artistul D cu un nume de afiș foarte lung', 's3'],
    ['e', 'E', 's4'],
    ['f', 'Formația F de pe Ponton și invitații lor speciali', 's5'],
    ['g', 'DJ G', 's6'],
  ];
  for (const [id, name, stage] of more) {
    const mode = id.toUpperCase();
    ARTISTS.push({ id, name, stage, songs: ['Piesa 1', 'Piesa 2', 'Piesa 3'] });
    MODE_ARTIST[mode] = id;
    MODE_NAMES[mode] = 'Concert ' + name;
    MODES[mode] = { ...MODES.normal, [stage]: 12 };
  }
  // Programul: pauzele devin seturi pe scenele noi, plus unul după miezul nopții.
  SCHEDULE.splice(0, SCHEDULE.length,
    { at: '20:00', mode: 'normal', label: 'Porțile se deschid' },
    { at: '20:10', mode: 'D', label: 'Artistul D pe Scena 3' },
    { at: '20:30', mode: 'C', label: 'Artist C pe Scena principală' },
    { at: '21:15', mode: 'E', label: 'E pe Scena 4' },
    { at: '21:40', mode: 'B', label: 'Artist B pe Scena 2' },
    { at: '22:20', mode: 'F', label: 'Formația F pe Scena 5' },
    { at: '22:45', mode: 'A', label: 'Artist A (headliner) pe Scena principală' },
    { at: '23:59', mode: 'G', label: 'DJ G pe Scena 6' },
    { at: '00:40', mode: 'normal', label: 'După concerte' });

  // Încă 10 puncte de vânzare, cu nume lungi, ca să fie 20.
  const pos = [
    ['b5', 'Bar 5 · Terasa de pe plajă lângă intrarea de nord', 'bar', 3],
    ['b6', 'Bar 6', 'bar', 2],
    ['b7', 'Bar 7 · Cocktailuri fără alcool', 'bar', 2],
    ['b8', 'BarulDeLangaScena3FaraSpatii', 'bar', 1],
    ['f4', 'Food 4 · Pizza la felie', 'food', 2],
    ['f5', 'Food 5 · Vegan', 'food', 1],
    ['f6', 'Food 6 · Clătite și cafea până dimineața', 'food', 2],
    ['t4', 'Taraba 4 · Merch oficial al festivalului', 'st', 2],
    ['t5', 'Taraba 5', 'st', 1],
    ['t6', 'Taraba 6 · Brățări și încărcătoare', 'st', 1],
  ].map(([id, n, zone, staff], i) => ({ id, n, zone, staff, m: 25 + i * 9, w: 0.8 }));
  return { pos };
}
