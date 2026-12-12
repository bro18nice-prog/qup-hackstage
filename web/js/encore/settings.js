// Setările momentului encore (partea „scenă”). Separat de js/config.js, ca să nu ne călcăm pe fișiere.
export const PRODUCT = 'QUP';

export const ENCORE = {
  // Adresa serverului partenerului (contractul din shared/). Gol = mod local:
  // totul merge între taburile aceluiași browser (bun pentru lucru și pentru demo pe un laptop).
  serverUrl: '', aiUrl: 'http://localhost:8787',
  // Cât durează votul, în secunde (se poate schimba din panoul artistului).
  voteSeconds: 20,
  // Un vot dat la timp, dar ajuns mai târziu (fără semnal), mai e primit atâtea secunde după închidere.
  lateGraceSec: 120,
  // Telefoanele întreabă rezultatul o dată la atâtea secunde.
  pollSec: 3,
  // Retrimiterea voturilor rămase netrimise.
  retrySec: 5,
  // Sponsorul momentului (demo).
  sponsor: 'Sponsor demo',
};
