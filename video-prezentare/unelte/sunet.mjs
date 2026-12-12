// Face vocea (pe scene) și efectele sonore pentru film.html cu ElevenLabs.
// node sunet.mjs <voice_id> <folder_iesire> [doar=s1,s5|sfx|voce]
// Cheia se citește din ~/.elevenlabs-key (nu se afișează nicăieri).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const [voiceId, out, doar = ''] = process.argv.slice(2);
const ENVF = path.join(os.homedir(), 'Videos/both-of-you/.env');
const KEY = (fs.readFileSync(ENVF, 'utf8').match(/^ELEVENLABS_API_KEY\s*=\s*["']?([^"'\r\n]+)/m) || [])[1]?.trim();
if (!KEY) throw new Error('nu găsesc ELEVENLABS_API_KEY');
const FFPROBE = process.env.FFPROBE || 'ffprobe';
const MODEL = process.env.MODEL || 'eleven_multilingual_v2';
const SPEED = +(process.env.SPEED || 1.08);
const LANG = process.env.LANG_VOCE || 'ro';
fs.mkdirSync(out, { recursive: true });

const VOCE = {
  s1: 'Cincizeci de mii de oameni. Cinci scene. Și un singur om care trebuie să decidă... acum.',
  s2: 'Douăzeci și cinci de minute la coadă. O scenă plină lângă una goală. Caniculă. Și organizatorul află totul... a doua zi.',
  s3: 'Asta e QUP. Camerele numără. QUP propune. Omul aprobă.',
  s4: 'Camerele văd doar numere: câți oameni sunt și unde. Fără fețe, nimic salvat.',
  s5: 'Scena principală e plină. QUP propune un meet and greet la Scena 2. Shelly apasă „Aprob” pe telefon... și oamenii se mută singuri.',
  s6: 'Tot pe un ecran: harta festivalului, vremea, cozile și banii din fiecare zonă.',
  s7: 'La DJ, publicul votează setul de pe telefon. Fără aplicație, fără cont.',
  s8: 'A doua zi, artistul primește raportul serii: streamuri, fani noi și ce au văzut camerele.',
  s9: 'Câștigă festivalul, artistul, fanul și sponsorul.',
  s10: 'Merge azi, cap-coadă. Fără instalare, fără fețe. Omul decide mereu. Următorul pas: un pilot cu un festival, vara viitoare.',
  s11: 'QUP. Publicul alege. Omul decide.',
};
const VOCE_EN = {
  s1: 'Fifty thousand people. Five stages. And one person who has to decide... right now.',
  s2: 'Twenty-five minute queues. One stage packed next to an empty one. A heatwave. And the organizer finds out... the next day.',
  s3: 'This is QUP. Cameras count. QUP suggests. A human approves.',
  s4: 'The cameras only see numbers: how many people, and where. No faces, nothing stored.',
  s5: 'The main stage is full. QUP suggests a meet and greet at Stage 2. Shelly taps Approve on her phone... and people move on their own.',
  s6: 'All on one screen: the festival map, the weather, queues and money in every zone.',
  s7: 'For the DJ, the crowd votes the set from their phones. No app, no account.',
  s8: 'The next day, the artist gets the report: streams, new fans, and what the cameras saw.',
  s9: 'The festival wins. So do the artist, the fan and the sponsor.',
  s10: 'It works today, end to end. No install, no faces. A human always decides. Next step: a pilot with a festival, next summer.',
  s11: 'QUP. The crowd chooses. People decide.',
};
const SFX = {
  tranzitie: ['quick soft cinematic air whoosh transition, clean, modern', 0.8],
  public: ['festival crowd cheering and clapping, short excited swell, outdoor', 2.5],
  impact: ['deep cinematic bass hit with subtle bright shimmer, logo reveal', 1.6],
  alerta: ['soft modern app notification ping, two gentle tones', 0.8],
  tap: ['crisp smartphone screen tap click, short', 0.5],
  succes: ['bright positive app success chime, short and clean', 1.0],
};
const MUZICA = ['upbeat minimal electronic festival background music loop, 124 bpm, warm synth bass, soft hi-hats, no vocals, unobtrusive', 22];

async function post(url, body, file) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch('https://api.elevenlabs.io' + url, { method: 'POST', headers: { 'xi-api-key': KEY, 'content-type': 'application/json', accept: 'audio/mpeg' }, body: JSON.stringify(body) });
    if (r.ok) { fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); return; }
    const t = await r.text();
    if (r.status === 429 || r.status >= 500) { await new Promise(s => setTimeout(s, 3000)); continue; }
    throw new Error(`${r.status} ${t.slice(0, 300)}`);
  }
  throw new Error('prea multe încercări');
}
const ms = f => Math.round(+execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString() * 1000);

const manPath = path.join(out, LANG === 'en' ? 'sunet-en.json' : 'sunet.json');
const man = fs.existsSync(manPath) ? JSON.parse(fs.readFileSync(manPath, 'utf8')) : { voce: {}, sfx: {} };
const vrea = k => !doar || doar.split(',').some(d => d === k || (d === 'voce' && /^s\d+$/.test(k)) || (d === 'sfx' && !/^s\d+$/.test(k)));

const TXT = LANG === 'en' ? VOCE_EN : VOCE;
const ids = Object.keys(TXT);
for (const [i, id] of ids.entries()) {
  if (!vrea(id)) continue;
  const f = `voce-${LANG}-${id}.mp3`;
  await post(`/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
    text: TXT[id], model_id: MODEL,
    previous_text: TXT[ids[i - 1]] || undefined, next_text: TXT[ids[i + 1]] || undefined,
    voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true, speed: SPEED },
  }, path.join(out, f));
  man.voce[id] = { f, ms: ms(path.join(out, f)) };
  console.log('voce', id, man.voce[id].ms, 'ms');
}
for (const [name, [text, d]] of Object.entries(SFX)) {
  if (!vrea(name)) continue;
  const f = `sfx-${name}.mp3`;
  await post('/v1/sound-generation', { text, duration_seconds: d, prompt_influence: 0.5 }, path.join(out, f));
  man.sfx[name] = { f, ms: ms(path.join(out, f)) };
  console.log('sfx', name);
}
if (vrea('muzica')) {
  await post('/v1/sound-generation', { text: MUZICA[0], duration_seconds: MUZICA[1], prompt_influence: 0.4, loop: true }, path.join(out, 'muzica.mp3'));
  man.muzica = { f: 'muzica.mp3', vol: 0.14, ms: ms(path.join(out, 'muzica.mp3')) };
  console.log('muzica');
}
man.vocea = voiceId; man.model = MODEL;
fs.writeFileSync(manPath, JSON.stringify(man, null, 2));
console.log('gata', manPath);
