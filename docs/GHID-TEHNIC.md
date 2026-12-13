# Ghid tehnic · Qup (HACKSTAGE 2026)

Toate detaliile de rulare, configurare și demo. Prezentarea generală e în [README](../README.md).

Analiză anonimă a mulțimii la festivaluri: camere care numără oamenii pe zone (fără fețe, fără identificare, fără imagini stocate), un dashboard live pentru organizatori, votul publicului pentru setul DJ-ului (înainte de set; DJ-ul vede clasamentul) și concluzii scrise de un LLM local.

Tema: **Live & Festivals**.

## Scurtături pe desktop (Windows)

**Pentru demo: dublu-click pe „Qup DEMO”.** Ia ultima versiune de pe GitHub, pornește serverul paginilor, serverul AI (dacă există cheia) și analiza video pe toate camerele (`python\cameras.json`), apoi deschide ecranul de start în Chrome, ca aplicație. Ferestrele minimizate rămân deschise cât ține demo-ul.

O singură dată: dublu-click pe `start\creeaza-scurtaturi.bat`. Pe desktop apar, în ordinea demo-ului:
- **Qup DEMO**: tot demo-ul dintr-un click (vezi mai sus)
- **Qup 0 - Toate ecranele**: pagina de start, cu scenariul demo-ului
- **Qup 1 - Prezentare**: slide-urile
- **Qup 2 - Simulare camere**: dashboard-ul cu simularea și măsurile
- **Qup 3 - Analiza video**: analiza pe video real (calea clipului în `python\video\sursa.txt`), pagina pe portul 5174
- **Qup 4 - Panoul lui Shelly**: panoul organizatorului
- **Qup 5 - ENCORE**: votul pentru ultima piesă

Fiecare pornește singur serverul paginilor (și serverul AI, dacă există `ai\.env`). Pe orice pagină, butonul „☰ Ecrane” din colțul din stânga jos duce la ecranele de demo.

**Cheia Claude:** dublu-click pe `start\cheie-claude.bat`, lipești cheia în Notepad după `ANTHROPIC_API_KEY=`, salvezi. Fișierul `ai\.env` nu se urcă pe GitHub. Pentru demo-ul în fața juriului, schimbă `QUP_CONCLUZII_MODEL` în `claude-opus-5-5`.

**Demo-ul, pe scurt:** Slide-uri → 1 Camere: simulare și măsuri → 2 Camere: video real → 3 Panoul organizatorului → 4 Vot pentru DJ (înainte de set).

## Pornire rapidă (2 minute)

Nu e nevoie de `npm install`. Totul rulează direct în browser.

```bash
git clone https://github.com/bro18nice-prog/qup-hackstage
cd qup-hackstage
python3 -m http.server 5173 --directory web     # pe Windows: py -m http.server 5173 --directory web
```

Deschideți:
- **Dashboard:** http://localhost:5173
- **Vot (telefon):** http://localhost:5173/vote.html
- **Ecranul mare:** http://localhost:5173/screen.html?artist=a

Fără Supabase, votul merge local: deschideți pagina de vot și dashboard-ul în același browser, în taburi diferite.

## Demo cu telefoanele juraților (serverul QUP)

Votul publicului pentru DJ (înainte de set) și „Aprob” de pe telefon au nevoie de serverul comun (`server/server.mjs`, fără `npm install`):

```bash
npm run server            # sau: node server/server.mjs   (portul 5173; oprește întâi „py -m http.server”)
```

- Laptopul și telefoanele în aceeași rețea (cel mai sigur: hotspotul unui telefon). Serverul tipărește adresa pentru telefoane, de ex. `http://192.168.x.x:5173`.
- Pe laptop: `/artist.html` (panoul DJ-ului: lista de 10–20 piese, votul, clasamentul), `/scena.html` (clasamentul pe proiector; codul QR duce telefoanele la adresa din rețea), `/panou.html` (Shelly), `/slides.html`.
- Pe telefoane: scanează codul de pe scenă; pentru aprobare, `/aprobare.html`.
- Comenzile (votul, agentul) merg fără cheie de pe laptop; de pe alt aparat cer cheia tipărită la pornire.
- Altă adresă în QR: `QUP_ADRESA=http://IP:5173`. Alt port: `PORT=5174`.
- Totul stă în memorie: repornirea serverului golește voturile. Fără server (`py -m http.server`), paginile merg ca înainte, între taburile aceluiași browser (fără rețea).

## Demo online (Vercel + Supabase) — varianta folosită la pitch

Wi-Fi-ul sălii nu lasă telefoanele să ajungă la laptop, așa că demo-ul rulează online: paginile pe Vercel, datele în Supabase. Jurații votează și aprobă pe **date mobile**.

1. Supabase → SQL Editor: rulați `supabase/schema.sql` și `supabase/qup.sql` (se pot rula de mai multe ori).
2. În `web/js/config.js`: `supabaseUrl` și cheia publică (`supabaseAnonKey`, „anon” sau „publishable”). Paginile trec singure pe Supabase.
3. Vercel: importați repo-ul cu **Root Directory = `web`**.
4. Cheia de admin (votul, agentul): `select admin_key from public.qup_secret;` în Supabase, apoi o scrieți o dată în pagina „Înainte de pitch” (`/demo.html`) sau în panoul DJ-ului. Nu o puneți în repo.
5. Înainte de pitch: `/demo.html` → toate bifele verzi → „Resetează tot demo-ul” → deschideți panoul lui Shelly.

Ordinea modurilor: paginile servite de `server/server.mjs` → serverul de pe laptop; altfel, cu cheile Supabase → Supabase; altfel → local (taburile aceluiași browser).

## Concluziile AI: Claude (recomandat), Ollama sau reguli

Dashboard-ul încearcă, în ordine: **Claude** prin serverul din `ai/`, apoi **Ollama** local, apoi **regulile**.

**Claude (cheia stă doar pe server, niciodată în browser sau în repo):**
1. Creați o cheie în Claude Console (platform.claude.com → API Keys). Încărcarea minimă e 5 $.
2. Puneți-o în `ai/.env` (fișier ignorat de git): `ANTHROPIC_API_KEY=...`
3. `cd ai && npm install && npm start`
4. Implicit, concluziile folosesc `claude-haiku-5-5` (aproape gratuit, pentru teste). Pentru demo-ul în fața juriului: `QUP_CONCLUZII_MODEL=claude-opus-5-5` în `ai/.env`, apoi reporniți serverul.
5. După hackathon, ștergeți cheia din Console.

## Ollama (gratuit, local, fără internet)

1. Instalați Ollama de pe ollama.com.
2. `ollama pull llama3.1:8b` (sau alt model; atunci schimbați `ollamaModel` în `web/js/config.js`).
3. Lăsați Ollama pornit. Dashboard-ul îl apelează la `http://localhost:11434` la fiecare 30 de secunde și la butonul „Analizează acum”.

Dacă browserul blochează cererea (CORS), porniți Ollama cu `OLLAMA_ORIGINS=*`.
Dacă Ollama nu răspunde, dashboard-ul trece automat pe concluzii din reguli, ca demo-ul să meargă oricum.

**Cum evităm cifrele inventate:** Python/JS calculează toate cifrele, LLM-ul doar le interpretează. Fiecare concluzie e verificată automat: dacă are o cifră care nu există în date, e respinsă și dashboard-ul arată câte au fost respinse.

## Votul de pe telefoane (Supabase, opțional)

1. Creați un proiect gratuit pe supabase.com.
2. SQL Editor → rulați `supabase/schema.sql`.
3. Project Settings → API: copiați URL-ul și cheia `anon` în `web/js/config.js` (`supabaseUrl`, `supabaseAnonKey`).
4. Publicați folderul `web/` (de exemplu pe Vercel sau Netlify) ca telefoanele să poată deschide `vote.html`.

Baza de date limitează la 3 voturi per telefon și artist.

## Detecția pe video real (Python)

```bash
cd python
python3 -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python detect.py --source video/demo.mp4 --no-preview    # sau --source 0 pentru cameră USB/webcam
```

- Zonele se desenează în `python/zones.json`, în coordonate relative (0–1) peste imagine.
- Scriptul scrie numărătorile în `web/data/live_counts.json` și o imagine estompată în `web/data/live_frame.jpg`; pagina `video.html` le afișează.
- Fără YOLO instalat, folosește detectorul de persoane din OpenCV (merge fără internet). Pentru precizie mai bună: `pip install ultralytics`.
- Fereastra de previzualizare arată doar câte un punct per persoană și zonele. Nimic nu se salvează.
- Nu filmați participanți fără acordul lor (regula hackathonului). Folosiți un video public cu licență potrivită sau doar membrii echipei.

## Structura

```
web/
  index.html        dashboard
  vote.html         pagina de vot (telefon)
  screen.html       ecranul mare cu cea mai cerută piesă
  css/style.css
  js/config.js      zone, camere, artiști, setări  ← aici se configurează un festival nou
  js/sim.js         simularea mulțimii + camerele virtuale
  js/schedule.js    programul automat al serii, numărul de oameni, incidentele de test
  js/whatif.js      testarea unei măsuri: aceeași seară cu și fără măsură
  js/metrics.js     indicatorii (densitate, vârfuri, retenție, fluxuri, cozi)
  js/insights.js    LLM local + verificarea cifrelor + reguli de rezervă
  js/votes.js       vot (Supabase sau local)
  js/render.js      harta și graficul
  js/app.js         leagă totul
python/
  detect.py         detecție pe video real, numărare pe zone
  zones.json
supabase/schema.sql
tests/smoke.mjs     node tests/smoke.mjs
```

## Programul automat și incidentele de test

Seara rulează singură de la 20:00 (`SCHEDULE` în `config.js`): Artist C 20:30, pauză 21:15, Artist B 21:40, pauză 22:20, Artist A 22:45. Numărul de oameni crește pe parcursul serii (`CROWD_CURVE`).

Trei incidente de test (`INCIDENTS`), pe care AI-ul NU le primește și trebuie să le descopere din cifre:
- 20:50 val de sosiri la intrare → alertă la Intrare
- 21:50 happy hour la bar → coadă la Bar central
- 23:10 problemă de sunet la Scena principală → retenția la Artist A scade, flux spre bar

Un buton de scenariu apăsat de mână trece pe control manual. „Reia seara de la 20:00” repornește tot.

## Testează o măsură (ce-ar fi dacă)

Deasupra hărții: Tarabă, Bar nou, Food truck, Zonă de umbră, Punct de apă, Stand sponsor. Alegi un tip și dai click pe hartă.
Sistemul rulează seara de 10 ori cu măsura și de 10 ori fără, pe următoarele 30 de minute (`whatif.js`), și arată diferența: densitatea pe zone, coada la bar/food court, minutele peste prag și câți oameni ajung la punctul nou.
Un bar nou sau o tarabă preiau o parte din cererea locului aglomerat (aglomerarea și vârfurile scad, publicul se echilibrează). Zona de relaxare e expusă la soare (`SUN` în `config.js`), deci e evitată; umbrelele puse acolo o fac din nou atractivă. Contează unde îl pui: lângă o scenă adaugă oameni acolo.
Punctele de la început sunt în `POIS_DEFAULT` (`config.js`).

## Momente de demo

Butoanele „Sari la” (sau `?t=23:07` în adresă) derulează seara până la momentul ales, cu tot istoricul: 20:47 val la intrare, 21:48 happy hour, 22:43 headliner, 23:07 problemă de sunet.

## Formatul datelor (simulare → dashboard → LLM)

Un instantaneu pe minut de festival:

```json
{
  "minute": 1290, "clock": "21:30", "mode": "A", "modeName": "Concert Artist A", "totalPeople": 12000,
  "zones": { "main": { "name": "Scena principală", "camera": "Cam 1", "people": 10250, "density": 2.85, "m2": 3600 } }
}
```

Din istoricul instantaneelor, `metrics.facts()` produce faptele trimise LLM-ului: cea mai aglomerată/goală zonă, alerte peste prag (cu minute), flux în ultimele 10 minute, cozi estimate, setul curent (vârf, retenție), seturile încheiate, voturile.

## Împărțirea pe echipă

| Ștefan Onofrei | Emilian Cojocariu |
|---|---|
| `sim.js`, `metrics.js`, `insights.js`, `python/` | `index.html`, `render.js`, `app.js`, `vote.html`, `screen.html`, `style.css`, Supabase |

Toate uneltele, bibliotecile și părțile generate cu AI sunt declarate în `DECLARATII.md`.

## Scenariul de demo (4 minute)

1. Problema: festivalurile decid aglomerarea, programul și amplasarea barurilor după intuiție.
2. Dashboard-ul pe program normal: harta, camerele, indicatorii.
3. „Concert Artist A”: mulțimea se mută, Cam 1 trece peste prag, apare alerta.
4. Votul de pe telefon: piesa cea mai cerută apare pe ecranul mare.
5. „Pauză”: cozi la bar și food court, flux detectat, concluzii LLM cu acțiuni.
6. 20–30 de secunde de detecție pe video real.
7. Confidențialitate + următorul pas: pilot plătit pe o ediție, licență pe festival.
