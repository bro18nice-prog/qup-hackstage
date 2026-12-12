# Declarații (cerute de regulamentul HACKSTAGE)

Actualizați fișierul pe parcurs, cu tot ce folosiți.

## Unelte AI

| Unealtă | Cont | La ce a fost folosită |
|---|---|---|
| Claude (Anthropic) | contul echipei | Structura proiectului și prima versiune a codului din `web/`, `python/`, `supabase/`, `tests/`, scrise în timpul evenimentului (12 decembrie, după 10:00). Codul a fost revizuit și modificat de echipă. |
| Claude API (claude-haiku-5-5 la teste, claude-opus-5-5 la demo) | cheia echipei, în ai/.env | Concluziile din dashboard, din cifre agregate, prin ai/server.mjs. Nu primește imagini sau date personale. Cifrele sunt verificate automat. |
| Ollama + model local (opțional) | local | Generează concluziile din dashboard, din cifre agregate. Nu primește imagini sau date personale. |

## Părți generate sau asistate de AI

- `web/js/*.js`, `web/*.html`, `web/css/style.css`: generate inițial cu Claude, apoi modificate de echipă (de completat ce ați schimbat).
- `python/detect.py`: generat inițial cu Claude.
- Concluziile afișate în dashboard: generate la rulare de LLM-ul local și verificate automat față de date.

## Biblioteci și componente open-source

| Componentă | Licență | Folosire |
|---|---|---|
| @supabase/supabase-js (prin esm.sh) | MIT | Vot în timp real |
| Ultralytics YOLO | AGPL-3.0 | Detecția persoanelor pe video real |
| OpenCV (opencv-python) | Apache-2.0 | Citire video, zone, previzualizare |
| NumPy | BSD-3-Clause | Calcule pentru poligoane |
| Ollama | MIT | Rularea LLM-ului local |

## Seturi de date

- Simularea folosește date generate (fictive). Nu se folosesc date personale reale.
- Video pentru demo-ul de detecție: de completat (sursă și licență).
- Artiștii și piesele din demo sunt fictive.

## Cod scris înainte de eveniment

Niciunul. Tot codul din repo a fost scris după începerea perioadei de construit.
