# Contractul dintre `web/` și server (QUP)

> **Propus de partea web, 12.12. De confirmat împreună.** Orice schimbare aici se face doar cu acordul amândurora.
> **Implementat în `server/server.mjs` (12.12)**, fără pachete, totul în memorie. Pornit cu `npm run server`, servește și paginile; atunci `web/js/encore/env.js` primește adresa serverului și paginile trec singure în mod server. Cu `py -m http.server` rămân în **mod local** (taburile aceluiași browser).

## Evenimentul comun
`{ zona, ora (ISO), tip, valoare, sursa: "real" | "simulat" }`
Tipuri: `vot`, `energie`, `intrare`, `iesire`, `coada`, `vanzare`, `vreme`, `alerta`, `agent_propune`, `agent_aprobat`, `agent_refuzat`, `agent_executat`, `predictie_verificata`.

## Runda de encore (ce așteaptă paginile web)
```json
{
  "id": "uuid", "kind": "encore | planB", "title": "", "artist": "Artist A",
  "options": ["Piesa 1", "Piesa 2", "Piesa 3"], "reasons": { "Piesa 1": "motivul" },
  "sponsor": "Sponsor demo",
  "phase": "pregatit | vot | inchis | dezvaluit",
  "seconds": 20, "startedAt": 0, "endsAt": 0, "revealAt": 0,
  "lights": { "pattern": "win | pulse", "startAt": 0 }
}
```
Orele sunt milisecunde, după ceasul serverului. `revealAt` = momentul în care ecranul termină numărătoarea 3-2-1 (acum + 3,5 s). `lights.startAt` = acum + 4 s sau mai mult (telefoanele întreabă la 3 s).

## Adresele
| Adresa | Cerere | Răspuns |
|---|---|---|
| `GET /api/time` | — | `{ now }` |
| `GET /api/qr?zona=sala` | — | `{ cod, adresa, schimbaLa }`; `cod` se schimbă la 30 s (HMAC) și e primit 90 s; `adresa` = adresa laptopului în rețea, pentru codul QR |
| `POST /api/ticket` | `{ zona, cod }` | `{ ok, bilet }`, semnat: zona + ora serverului; ține 3 ore (telefonul îl ia imediat după scanare) |
| `POST /api/vote` | `{ voteId, round, option, device, castAt, ticket }` | `{ ok }` sau `{ ok:false, error }`. Același `voteId` = numărat o dată. Un vot pe `device` pe rundă, max 30 pe adresă IP pe rundă. Bilet obligatoriu. Ora = a serverului la sosire; un vot care ajunge după `endsAt` + 2 s e primit doar dacă `castAt` ≤ `endsAt` și ajunge până la `endsAt` + 120 s |
| `GET /api/results` | — | `{ state, counts: { opțiune: n }, total, winner? }` (`winner` după `dezvaluit`). **În faza `vot`, `counts` poate fi gol** (ecranul arată doar `total`); complet după `dezvaluit`. `Cache-Control: max-age=3` |
| `GET /api/stream` (SSE) | — | evenimente `stare`, `total`, `dezvaluire`, `lumini`, `alerta`, `propunere`, `puls` (la 15 s) |
| `POST /api/admin/runda` | de pe laptopul cu serverul, sau cu antetul `x-admin-key` (cheia se tipărește la pornire); `{ actiune: pregateste | porneste | opreste | dezvaluie | lumini | simuleaza | reset, ...date }` | `{ ok, state }`. `pregateste` primește `kind, title, artist, options, reasons, seconds, sponsor` |
| `POST /api/ai/variante` | `{ artist, piese }` | `{ variante: [{ piesa, motiv, tip }], citit }` în max 4 s; doar piese din lista primită. **Încă neimplementat (503)**: panoul artistului folosește regula simplă |
| `POST /api/evenimente` | `[eveniment, …]` | `{ ok }` (ultimele 20.000 în memorie) |
| `GET /api/energie` | — | `{ evenimente }`: energia din ultimele 10 minute (energometrul poate fi pe alt laptop) |
| `PUT` / `GET /api/cozi` | instantaneul cozilor (PUT doar de pe laptop) | `{ snap }` pentru `zona.html` pe alte aparate |
| `GET /api/admin/verifica` · `POST /api/admin/reset-demo` | cheia de admin (sau de pe laptop) | `{ ok }`; resetarea șterge runda, voturile, lucky, agentul, deciziile, cozile și energia (în Supabase: `qup_admin_check`, `qup_reset_demo`) |
| `POST /api/norocos` | `{ device }` | `{ ok, code }` doar pentru telefonul ales ca lucky winner (în Supabase: `qup_lucky_me`) |
| `GET /api/panou/acum`, `/artisti`, `/tarabe` | — | nefolosite: panoul calculează singur |
| `POST /api/intreaba` | — | nefolosit: „Întreabă” merge prin serverul din `ai/` (port 8787) |

## Paginile web (partea „scenă”)
- `web/encore.html`: telefonul (votul, salvat întâi pe telefon și retrimis singur).
- `web/scena.html?z=sala`: ecranul de scenă (QR, numărătoare, dezvăluire).
- `web/artist.html`: panoul artistului (variante, pornește/oprește/dezvăluie, Planul B, demo).

## Agentul cu aprobare (propus, 12.12)
Acum rulează local: panoul (`panou.html`) ține agentul și publică starea în `localStorage['qup-agent']` + BroadcastChannel `qup-agent`; telefonul (`aprobare.html`) trimite deciziile pe același canal (`{type:'decizie', id, decizie:'aprob'|'refuz', motiv}`) și în `localStorage['qup-agent-decizie']`.
Cu serverul pornit, merge și de pe telefonul juratului (implementat):

| Metodă | Cale | Ce face |
|---|---|---|
| PUT | `/api/agent/stare` | panoul (doar de pe laptop) trimite instantaneul agentului (propuneri, jurnal, scor) |
| GET | `/api/agent/stare` (+ SSE `agent`) | `{ snap }`; telefonul citește propunerile la 1,5 s |
| POST | `/api/agent/decizie` | `{id, decizie, motiv}`; primit doar pentru o propunere care încă așteaptă |
| GET | `/api/agent/decizii?dupa=N` | `{ decizii: [{seq, id, decizie, motiv, la}], ultim }`; panoul le preia o dată pe secundă și execută |

Evenimentele din jurnal: `agent_propune`, `agent_aprobat`, `agent_refuzat`, `agent_executat`, `agent_expirat`, `agent_inlocuit`, `predictie_verificata`.
