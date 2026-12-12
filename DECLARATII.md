# Declarații (cerute de regulamentul HACKSTAGE)

Actualizați fișierul pe parcurs, cu tot ce folosiți.

## Unelte AI

| Unealtă | Cont | La ce a fost folosită |
|---|---|---|
| Claude (Anthropic), prin Claude Code | conturile membrilor echipei | Structura proiectului și prima versiune a codului din `web/`, `server/`, `supabase/`, `ai/`, `python/`, `tests/`, scrise în timpul evenimentului (12 decembrie, după 10:00). Commit-urile scrise cu Claude au în mesaj linia `Co-Authored-By: Claude`. Codul a fost revizuit, testat și modificat de echipă. |
| Claude API | — | Pregătit în `ai/server.mjs` (concluziile din dashboard și „Întreabă” din panoul lui Shelly), dar **nefolosit la demo: echipa nu are cheie**. Fără cheie, concluziile vin din reguli și din Ollama (dacă rulează local), iar „Întreabă” răspunde din șablon, cu cifrele exacte. Lista pentru votul dinainte de set o pune DJ-ul (10–20 de piese); clasamentul e simplă numărare de voturi, fără niciun model AI. |
| Ollama + model local (opțional) | local | Generează concluziile din dashboard, din cifre agregate. Nu primește imagini sau date personale. |

## Părți generate sau asistate de AI

- `web/css/tema-noapte.css`, `web/css/miscare.css`, `web/js/miscare.js` (paleta, butoanele comune, mișcarea): generate cu Claude, verificate de echipă.
- `web/js/*.js`, `web/*.html`, `web/css/style.css`: generate inițial cu Claude, apoi modificate de echipă (de completat ce ați schimbat).
- `python/detect.py`: generat inițial cu Claude.
- `server/server.mjs`, `supabase/qup.sql`: serverul comun (votul publicului pentru DJ înainte de set, agentul, cozile) pe laptop și varianta lui în Supabase, generate cu Claude.
- `web/encore.html`, `web/scena.html`, `web/artist.html`, `web/energometru.html`, `web/panou.html`, `web/aprobare.html`, `web/zona.html`, `web/echipa.html`, `web/slides.html`, `web/demo.html`, `web/js/encore/`, `web/js/panou/`, `web/css/encore.css`, `web/css/panou-delfi.css`: generate cu Claude, apoi testate și ajustate de echipă (inclusiv pe telefoane reale, pe date mobile).
- Agentul din panoul lui Shelly (`web/js/panou/agent.js`) lucrează după reguli scrise în cod, nu cu AI; omul aprobă fiecare propunere.
- Concluziile afișate în dashboard: generate la rulare de LLM-ul local (dacă rulează) sau din reguli, și verificate automat față de date.

## Biblioteci și componente open-source

| Componentă | Licență | Folosire |
|---|---|---|
| @supabase/supabase-js (prin esm.sh) | MIT | Vot în timp real |
| Ultralytics YOLO | AGPL-3.0 | Detecția persoanelor pe video real |
| OpenCV (opencv-python) | Apache-2.0 | Citire video, zone, previzualizare |
| NumPy | BSD-3-Clause | Calcule pentru poligoane |
| Ollama | MIT | Rularea LLM-ului local |
| qrcode (node-qrcode, prin esm.sh) | MIT | Codurile QR de pe ecranul de scenă și de pe slide-ul 4 |
| @anthropic-ai/sdk | MIT | `ai/server.mjs` (nefolosit la demo, fără cheie) |
| Archivo (font, în `web/fonts/`) | SIL Open Font License 1.1 | Singurul font, pe toate ecranele |

## Servicii folosite

| Serviciu | Plan | Folosire |
|---|---|---|
| Supabase | gratuit | Baza de date pentru votul de pe telefoane pentru DJ, agent și cozi (`supabase/qup.sql`, `supabase/schema.sql`). Fără date personale: doar piesa aleasă și un cod aleator al telefonului. |
| Vercel | gratuit | Găzduirea paginilor din `web/` (adresa publică pentru telefoanele juraților) |
| GitHub | — | Codul echipei |
| ElevenLabs (elevenlabs.io) | plan Starter | Vocea (română: „Antonio”; engleză: „Charlie”), efectele sonore și muzica de fundal din video-ul de prezentare `web/film.html` (`web/film/audio/`), generate o dată, înainte de pitch, cu Text to Speech și Sound Effects. Textul vocii e scris de echipă. Nu rulează în timpul demo-ului. |
| Open-Meteo (open-meteo.com) | gratuit, fără cheie API | Vremea reală de la Beach, Please! 2026 (Costinești, 8–12 iulie) în panoul lui Shelly: `archive-api` (ERA5) și `historical-forecast-api` (pentru UV). |

## Seturi de date

- Simularea folosește date generate (fictive), în afară de vreme (mai jos). Nu se folosesc date personale reale.
- Video pentru demo-ul de detecție (`python/cameras.json`, 3 clipuri cu mulțimi): de pe **Pexels** (pexels.com), sub licența Pexels (folosire gratuită, fără atribuire obligatorie). Nu sunt filmați participanți la eveniment. Clipurile nu sunt în repo.
- Vremea de la Beach, Please! 2026 (Costinești, 8–12 iulie): date reale de la Open-Meteo.com, licență **CC BY 4.0**, atribuire „Weather data by Open-Meteo.com”. Copie salvată în `web/data/vreme-bp-2026.json`, ca demo-ul să meargă fără rețea. Alertele de vreme vin din reguli scrise în `web/js/panou/vreme.js`, nu din AI.
- Artiștii și piesele din demo sunt fictive.
- Harta locului (NIBIRU, Costinești) din `web/data/harta-bp-2026.json` (folosită de `web/js/panou/harta.js`): date © OpenStreetMap contributors, licența ODbL (openstreetmap.org/copyright), extrase o dată pe 12.12.2026 prin Overpass API (overpass-api.de) și simplificate; desen SVG propriu, fără tile-uri. Poziția scenelor, a barului și a food court-ului e orientativă.

## Cod scris înainte de eveniment

Niciunul. Tot codul din repo a fost scris după începerea perioadei de construit.

## Adăugate în noaptea de 12 decembrie
| Ce | Pentru ce | Licență |
|---|---|---|
| QRCode for JavaScript (Kazuhiko Arase), din pachetul npm qrcode-terminal, în `web/js/qr.js` | codul QR pentru camera telefonului | MIT / Apache-2.0 |
| MobileNet-SSD (chuanqi305/MobileNet-SSD), descărcat la prima pornire în `python/models` | camera live: oameni din orice unghi | MIT |
| Detectoarele Haar incluse în OpenCV (față, cap și umeri) | camera live: acoperirea fețelor | BSD (OpenCV) |
| Certificat HTTPS auto-semnat în `python/certs` | camera telefonului cere HTTPS; doar pentru demo, în rețeaua locală | — |
