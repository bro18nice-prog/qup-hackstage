# Contractul dintre `web/` și server (QUP)

> **Propus de partea web, 12.12. De confirmat împreună.** Orice schimbare aici se face doar cu acordul amândurora.
> Până există serverul, paginile merg în **mod local** (taburile aceluiași browser). Când serverul e gata, se pune adresa lui în `web/js/encore/settings.js` → `serverUrl`.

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
| `GET /api/qr?zona=sala` | — | `{ cod }`, se schimbă la 30 s, semnat HMAC |
| `POST /api/ticket` | `{ zona, cod }` | `{ bilet }`, semnat: runda + zona + ora serverului |
| `POST /api/vote` | `{ voteId, round, option, device, castAt, ticket }` | `{ ok }` sau `{ ok:false, error }`. Același `voteId` = numărat o dată. Un vot pe `device` pe rundă. Acceptat dacă `ticket` e valid și votul ajunge până la `endsAt` + 120 s |
| `GET /api/results` | — | `{ state, counts: { opțiune: n }, total }`. **În faza `vot`, `counts` poate fi gol** (ecranul arată doar `total`); complet după `dezvaluit`. `Cache-Control: max-age=3` |
| `GET /api/stream` (SSE) | — | evenimente `stare`, `total`, `dezvaluire`, `lumini`, `alerta`, `propunere`, `puls` (la 15 s) |
| `POST /api/admin/runda` | antet `x-admin-key`; `{ actiune: pregateste | porneste | opreste | dezvaluie | lumini | simuleaza | reset, ...date }` | `{ ok, state }`. `pregateste` primește `kind, title, artist, options, reasons, seconds, sponsor` |
| `POST /api/ai/variante` | `{ artist, piese }` | `{ variante: [{ piesa, motiv, tip }], citit }` în max 4 s; doar piese din lista primită |
| `POST /api/evenimente` | `[eveniment, …]` | `{ ok }` |
| `GET /api/panou/acum`, `/artisti`, `/tarabe` | — | de stabilit |
| `POST /api/intreaba` | `{ intrebare }` | `{ raspuns, cifre, sursa }`, max 8 s |
| `POST /api/agent/aproba`, `/respinge` | `{ id }` | `{ ok }` |

## Paginile web (partea „scenă”)
- `web/encore.html`: telefonul (votul, salvat întâi pe telefon și retrimis singur).
- `web/scena.html?z=sala`: ecranul de scenă (QR, numărătoare, dezvăluire).
- `web/artist.html`: panoul artistului (variante, pornește/oprește/dezvăluie, Planul B, demo).

## Agentul cu aprobare (propus, 12.12)
Acum rulează local: panoul (`panou.html`) ține agentul și publică starea în `localStorage['qup-agent']` + BroadcastChannel `qup-agent`; telefonul (`aprobare.html`) trimite deciziile pe același canal (`{type:'decizie', id, decizie:'aprob'|'refuz', motiv}`) și în `localStorage['qup-agent-decizie']`.
Ca să meargă de pe telefonul juratului, serverul ar trebui să aibă:

| Metodă | Cale | Ce face |
|---|---|---|
| PUT | `/api/agent/stare` | panoul trimite instantaneul agentului (propuneri, jurnal, scor) |
| GET | `/api/agent/stare` (+ SSE `agent`) | telefonul citește propunerile |
| POST | `/api/agent/decizie` | `{id, decizie, motiv}`; panoul le preia și execută |

Evenimentele din jurnal: `agent_propune`, `agent_aprobat`, `agent_refuzat`, `agent_executat`, `agent_expirat`, `agent_inlocuit`, `predictie_verificata`.
