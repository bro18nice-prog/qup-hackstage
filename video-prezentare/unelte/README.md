# Unelte pentru film.html

- `sunet.mjs` face vocea (pe scene), efectele și muzica cu ElevenLabs în `web/film/audio/`.
  Cheia se citește din `~/Videos/both-of-you/.env` (`ELEVENLABS_API_KEY`), nu din repo.
  `node sunet.mjs <voice_id> web/film/audio [voce|sfx|muzica|s5,...]`; `LANG_VOCE=en` pentru engleză, `SPEED=1.15`.
  Voci folosite: RO Antonio `lxlrpFjnztiUHCrwbOCt`, EN Charlie `IKne3meq5aSn9XLyUdCD`.
- `captura.mjs` exportă MP4 cu sunet: pornește `npm start` (port 5173), apoi
  `node captura.mjs "http://localhost:5173/film.html?rec" out.mp4 <ffmpeg> web` (adaugă `&voce=en` pentru engleză).
  Are nevoie de `puppeteer-core` și Chrome instalat.
- `capturi-panouri.mjs` refă pozele din `web/film/*.webp` din panourile live, cu numele festivalului real înlocuite (filmul e pentru orice festival): `node capturi-panouri.mjs http://localhost:5173/ web/film`.
