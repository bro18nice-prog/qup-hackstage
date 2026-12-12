// Funcțiile fixe pe care le poate chema AI-ul din „Întreabă”. Doar date, fără logică:
// fișierul e citit și de server (ai/server.mjs) și de panou, ca lista să fie una singură.
const obj = (properties = {}) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

export const TOOLS = [
  { name: 'cozi', description: 'Cozile de acum la baruri, mâncare și tarabe: minute de așteptat, oameni la coadă, oameni la casă. Sortat de la cea mai lungă coadă.', input_schema: obj({ top: { type: 'integer', description: 'Câte puncte să întoarcă (1-10).' } }), strict: true },
  { name: 'vanzari', description: 'Vânzările în lei pe oră, pe fiecare punct și pe fiecare oră a serii (20:00-01:00). Ora în curs e socotită la ritmul de până acum.', input_schema: obj(), strict: true },
  { name: 'pierderi', description: 'Banii pierduți estimat din cauza cozilor (oameni care renunță sau pleacă din coadă × coșul mediu): pe ultima oră, pe fiecare punct, și totalul serii.', input_schema: obj(), strict: true },
  { name: 'zone', description: 'Câți oameni sunt acum în fiecare zonă și cât la sută din capacitatea sigură (2,5 oameni/m²).', input_schema: obj(), strict: true },
  { name: 'sosiri', description: 'Câți oameni au fost în festival la fiecare oră a serii și câți au intrat în fiecare oră. Arată când vine și când pleacă lumea.', input_schema: obj(), strict: true },
  { name: 'artisti', description: 'Măsurile pe fiecare set: energia medie (0-100), câți au rămas până la final (% din vârf), fani noi peste 16 ani, vânzările barurilor în set față de minutele fără concert.', input_schema: obj(), strict: true },
  { name: 'sala_reala', description: 'Datele REALE din sala de azi: energia măsurată de energometru (acum și media) și voturile publicului pentru DJ, înainte de set.', input_schema: obj(), strict: true },
];

export const SYSTEM = `Ești asistentul de date al organizatorului unui festival de muzică.
Răspunzi în română, în cel mult 3 propoziții scurte, cu cifre.
Folosești doar rezultatele funcțiilor. Fiecare cifră din răspuns trebuie să apară exact în rezultatul unei funcții: nu aduni, nu împarți și nu rotunjești altfel.
Spui dacă datele sunt SIMULAT sau REAL, cum scrie în câmpul „sursa”.
Dacă întrebarea nu ține de vânzări, cozi, pierderi, zone, sosiri, artiști sau sala de azi, spui că nu ai date despre asta și ce poți răspunde.
Nu recomanzi publicului produse cu alcool.`;
