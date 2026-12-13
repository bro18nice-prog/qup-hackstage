# Qup · istoricul conversației cu AI în timpul HACKSTAGE 2026

Echipa Qup (Ștefan Onofrei, căpitan, și Emilian Cojocariu). Asistent: Claude (Anthropic), în aplicația Claude, cu acces la repo-ul GitHub și la laptopul lui Ștefan.

Despre acest fișier: conversația a fost foarte lungă (12 dec 10:00 → 13 dec 10:00), așa că aici e un **rezumat cronologic** al cererilor echipei, în cuvintele noastre (scurtate), și ce a făcut AI-ul la fiecare. Nu conține parole sau chei API. Emilian a lucrat separat, tot cu Claude (Claude Code), pe paginile web, panoul lui Shelly și ENCORE; commit-urile scrise cu AI au linia `Co-Authored-By: Claude` în git.

## Cum am lucrat

- Noi am decis ideea, ce intră în demo, ce clipuri folosim și cum arată; AI-ul a scris codul, l-a testat și a reparat ce i-am raportat de pe laptop (capturi de ecran, log-uri din terminal).
- Fiecare schimbare a fost urcată pe GitHub ca un commit separat, ca să se vadă evoluția.
- Ce a refuzat sau a schimbat AI-ul: nu a folosit muzica artiștilor de la Beach, Please! în video (drepturi de autor; a făcut un beat trap original), nu a desenat un personaj care să semene cu un artist real, nu a filmat sau analizat persoane fără acord (camera live doar pe membrii echipei).

## Cronologie

### Sâmbătă, ziua: analiza video (Crowd Analytics)
1. **„vezi dacă e ok ce face”** → OpenCV nu se instala (disc plin, OpenCV 5 fără HOG). AI-ul a fixat versiunea <5 și a instalat-o pe alt disc.
2. **Clipuri de test** (scări, festival dens, concert) → detectorul de persoane nu mergea pe mulțimi dese, așa că AI-ul a adăugat două metode noi: „de sus” (pete în mișcare) și „densitate” (textură + perspectivă), care estimează, nu numără 100%.
3. **„tot nu apare nimic”** → analiza se oprea la 17–45 s. Cauza: scurtătura omora procesele greșite, iar serverul pornea dintr-o copie veche a proiectului. AI-ul a rescris scurtăturile, a adăugat un supervizor care repornește analiza și un server propriu pe portul 5174.
4. **„fă-mi un buton care dă direct play”** → scurtăturile Qup 0–5 și „Qup DEMO” pe Desktop, care pornesc tot și deschid Chrome.
5. **„mai adaugă 2 videoclipuri de la festivaluri, să pară camere diferite, cu statistici totale”** → suport pentru mai multe camere (`python/cameras.json`), total pe tot terenul, grafic pe fiecare cameră.
6. **Calitatea clipurilor** („copacii să apară normal”, „nu apar buline pe oamenii din apropiere”) → estompare doar pe fețe/capete, claritate mai bună, zone pe fiecare cameră.

### Sâmbătă seara: prejurizarea și video-ul pentru juriu
7. **„fă-mi prezentarea pentru jurați în stilul ăsta”** (reel de la HACKSTAGE) → video v1–v5 din capturi reale ale aplicației, fără prețuri la final, cu accent pe faptul că ajută și organizatorii, și artiștii (feedback real).
8. **Feedback-ul nostru**: v2 „prea kitsch” → v3 doar cu imagini reale și tranziții serioase; apoi titluri schimbate, roz în loc de galben (culoarea din cod), final „FESTIVAL BESTIAL”, piesa noastră pe fundal.
9. **„dă-mi link public”** → pagină cu video-ul; apoi variantă 1080p a montajului nostru din CapCut, cu textul „CAMERELE ANALIZEAZĂ INTERESUL PUBLICULUI”.

### Noaptea: camera live și telefonul
10. **„vreau demo live pe camera laptopului”** → cameră live, detector de persoane MobileNet-SSD (și din spate), estompare pe capete.
11. **„se actualizează greu, e pixelat, se întrerupe”** → fir separat pentru fiecare cameră live, imaginile prin memorie (Windows bloca fișierele), afișare la fiecare cadru.
12. **„să putem intra cu camera de la telefon, cu un QR”** → pagina `telefon.html` + cod QR; prin rețeaua locală, apoi prin internet (releu Supabase, rândurile se șterg singure după o oră), pentru că Wi-Fi-ul din sală izola dispozitivele.
13. **„un buton on/off ca să nu se suprapună camerele”** → butoanele Laptop / Telefon / Oprită în pagină.
14. **„pe site-ul public nu apare cum trebuie”** → site-ul public rulează o înregistrare reală a analizei (3 camere); camera live și QR-ul rămân doar pe laptop.

### Duminică dimineața: predarea
15. **„încarcă pe link-ul de pe mail tot ce ne trebuie”** → PDF-ul prezentării (din `web/slides.html`), acest fișier, descrierea, link-urile.

## Unde e codul scris cu AI
Vezi `DECLARATII.md` din repo: lista fișierelor generate sau asistate de AI, bibliotecile (OpenCV, MobileNet-SSD, Haar cascades, generatorul QR) și serviciile (Supabase, Vercel).
