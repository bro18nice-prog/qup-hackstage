# Qup · Crowd Analytics pentru festivaluri

**Festivalul vede ce face publicul.** Qup le arată organizatorilor, în timp real, unde se aglomerează lumea. Camerele estimează mulțimea pe zone fără să recunoască fețe, iar harta simulează efectul unei măsuri (un bar nou, o intrare în plus, umbrele) înainte să coste ceva. AI-ul propune ce e de făcut, dar decizia rămâne la un om.

> Proiect realizat la **HACKSTAGE 2026** (12–13 decembrie 2026, HALO Events Center, București), tema **Live & Festivals**, de echipa **Qup**.

| | |
|---|---|
| **Demo online** | [qup-hackstage-web.vercel.app](https://qup-hackstage-web.vercel.app) |
| **Video de prezentare** | [youtu.be/Uh-KJy-V-Ok](https://youtu.be/Uh-KJy-V-Ok) |
| **Prezentarea (PDF)** | [docs/Qup-prezentare-HACKSTAGE-2026.pdf](docs/Qup-prezentare-HACKSTAGE-2026.pdf) |
| **Ghid tehnic complet** | [docs/GHID-TEHNIC.md](docs/GHID-TEHNIC.md) |
| **Declarații AI și licențe** | [DECLARATII.md](DECLARATII.md) |

![Dashboard-ul Crowd Analytics](web/prezentare-ecrane/index.webp)

## Problema

Un festival mare are sute de mii de participări într-o ediție, iar aglomerarea, cozile și amplasarea barurilor se decid azi după intuiție. Aplicațiile festivalurilor sunt ghiduri: program, hartă, bilete. Niciuna nu spune ce se întâmplă acum în mulțime, așa că organizatorul află de o problemă când e deja vizibilă.

## Soluția

| Modul | Ce face |
|---|---|
| **Crowd Analytics** (produsul principal) | Harta festivalului cu densitatea pe zone, minut cu minut, alerte peste prag, cozi estimate și fluxuri între zone. |
| **Testează o măsură** | Pui pe hartă un bar, o tarabă, umbrele sau un punct de apă. Seara e simulată de 10 ori cu măsura și de 10 ori fără, iar diferența se vede înainte de orice cheltuială. |
| **Analiză video reală** | Mai multe camere deodată (clipuri reale, camera laptopului, camera unui telefon prin cod QR), cu un total pentru tot terenul. |
| **Concluzii AI** | Din cifrele agregate, AI-ul scrie ce se întâmplă și ce e de făcut (Claude, Ollama local sau reguli, în această ordine). |
| **Panoul organizatorului** | Agentul propune o acțiune (de exemplu, o ofertă la barul gol), iar un om o aprobă din telefon. |
| **Extra: votul publicului** | Publicul votează piesele de pe telefon (ENCORE), iar artistul primește feedback real, nu doar aplauze. |

## Confidențialitate

- Camerele numără și estimează oameni, nu îi recunosc: fețele și capetele sunt estompate în imagine.
- Nu se stochează imagini și nu se identifică nimeni. AI-ul primește doar cifre agregate.
- Votul nu cere cont, doar un cod aleator al telefonului.
- Camera live a fost folosită la demo doar pe membrii echipei.

## Cum funcționează

```
camere (video / laptop / telefon) ──► python/detect.py ──► densitate pe zone ──┐
                                      (MobileNet-SSD, densitate,              │
                                       estompare fețe)                         ▼
simularea serii (web/js/sim.js) ─────────────────────────────────────► dashboard (web/)
                                                                      │  hartă, alerte, „ce-ar fi dacă”
                                                                      ▼
                                              concluzii AI (ai/server.mjs → Claude / Ollama / reguli)
                                                                      │
                                                                      ▼
                                      panoul organizatorului → aprobare pe telefon (Supabase)
```

## Pornire rapidă

Nu e nevoie de `npm install`. Paginile rulează direct în browser:

```bash
git clone https://github.com/bro18nice-prog/qup-hackstage
cd qup-hackstage
python3 -m http.server 5173 --directory web
# deschide http://localhost:5173
```

Pentru analiza video reală (Python 3 + OpenCV < 5):

```bash
pip install -r python/requirements.txt
python python/detect.py --cameras python/cameras.json
# deschide http://127.0.0.1:5174/video.html
```

Pe Windows, `start\Qup DEMO.bat` pornește tot dintr-un click. Detaliile (Supabase, Vercel, cheia Claude, telefoanele, scenariul de demo) sunt în [docs/GHID-TEHNIC.md](docs/GHID-TEHNIC.md).

## Structura proiectului

| Folder | Conținut |
|---|---|
| `web/` | Aplicația web: dashboard, simulare, analiza video, panoul organizatorului, vot, slide-uri (publicată pe Vercel) |
| `python/` | Analiza video: `detect.py`, configurarea camerelor, zonele, clipurile de demo |
| `ai/` | Serverul pentru concluziile AI (cheia stă doar aici, în `ai/.env`, ignorat de git) |
| `server/` | Serverul local comun: vot, agent, aprobări |
| `supabase/` | Schema bazei de date pentru varianta online |
| `start/` | Scurtături Windows pentru demo |
| `tests/` | Teste rapide (`npm test`) |
| `docs/` | Prezentarea PDF, ghidul tehnic, istoricul conversației cu AI |
| `video-prezentare/` | Uneltele pentru capturile din filmul de prezentare |

## Tehnologii

JavaScript (fără framework), HTML și CSS · Python, OpenCV, MobileNet-SSD · Supabase · Vercel · Claude (Anthropic) pentru concluzii și ca asistent de programare · Ollama (opțional). Lista completă, cu licențe și ce a fost generat cu AI, este în [DECLARATII.md](DECLARATII.md).

## Echipa Qup

- **Ștefan Onofrei** ([@bro18nice-prog](https://github.com/bro18nice-prog)): căpitan; analiza video, camerele live, simularea și concluziile, prezentarea
- **Emilian Cojocariu** ([@cojocariuemilian73](https://github.com/cojocariuemilian73)): interfața, panoul organizatorului, votul publicului, site-ul online

## Următorul pas

Un pilot pe o ediție de festival, cu camerele existente ale organizatorului.
