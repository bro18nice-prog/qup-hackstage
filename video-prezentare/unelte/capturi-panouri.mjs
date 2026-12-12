import puppeteer from 'puppeteer-core';
const [base, outdir] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--hide-scrollbars'] });
const p = await b.newPage();
await p.setViewport({ width: 1600, height: 1000, deviceScaleFactor: 1.5 });
const hide = () => p.addStyleTag({ content: '#qup-nav, .qn-btn, [class*="nav-ecrane"], button[aria-label*="Ecrane"]{display:none!important} *{transition:none!important}' });
// Fără numele festivalului real: filmul e pentru orice festival
const generic = () => p.evaluate(() => {
  const R = [[/Sursa: Open-Meteo.*$/s, 'Sursa: Open-Meteo, date reale pentru locul festivalului.'],
    [/Vremea, BP 2026 \(date reale\)/g, 'Vremea (date reale)'], [/\s*BP 2026/g, ''],
    [/NIBIRU,?\s*Costinești\s*·?\s*/g, ''], [/Beach,? Please!?( \d{4})?( \d+–\d+ iulie \d{4})?/gi, 'Festival de vară · 3 zile'],
    [/Nibiru Parking/gi, 'Parcare'], [/Gara Costinești/g, 'Gară'], [/Locul NIBIRU/g, 'Locul festivalului'],
    [/Costinești/g, 'oraș'], [/NIBIRU/gi, 'festival']];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) { let t = n.nodeValue; for (const [a, c] of R) t = t.replace(a, c); if (t !== n.nodeValue) n.nodeValue = t; }
  const rest = document.body.innerText.match(/.{0,30}(beach|nibiru|costine|BP 20).{0,30}/gi); return rest;
});
const shot = async (sel, name) => { const el = await p.$(sel); await el.scrollIntoView(); await new Promise(r => setTimeout(r, 1500)); console.log(name, 'rămase:', await generic()); await el.screenshot({ path: `${outdir}/${name}.webp`, type: 'webp', quality: 88 }); };
await p.goto(base + 'panou.html?mod=local', { waitUntil: 'networkidle2' }); await hide();
await new Promise(r => setTimeout(r, 2000));
await p.click('#jump'); await new Promise(r => setTimeout(r, 1500));
await p.click('#full'); await new Promise(r => setTimeout(r, 5000));
await p.evaluate(() => scrollTo(0, 0)); await new Promise(r => setTimeout(r, 800));
console.log('sus rămase:', await generic());
await p.screenshot({ path: `${outdir}/panou-sus.webp`, type: 'webp', quality: 88 });
await shot('#secHarta', 'panou-harta');
await shot('#secVreme', 'panou-vreme');
await p.goto(base + 'echipa.html?a=a', { waitUntil: 'networkidle2' }); await hide();
await new Promise(r => setTimeout(r, 4000));
console.log('echipa rămase:', await generic());
await p.screenshot({ path: `${outdir}/echipa-sus.webp`, type: 'webp', quality: 88 });
await shot('#sCamere', 'echipa-camere');
await b.close();
