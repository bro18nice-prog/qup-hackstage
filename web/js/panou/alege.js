// Listă proprie, rotunjită, în locul listei native a unui <select> (care nu se poate rotunji).
// Selectul rămâne în pagină, ascuns, și ține valoarea: codul care citește sau scrie sel.value merge ca înainte;
// la alegere se trimite „change”. Clic, săgeți sus/jos, Home/End, Enter, Escape; clic în afară închide.
//   const v = alegeRotund($('speed'));   v.sync();  // după ce schimbi sel.value din cod
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let n = 0;

export function alegeRotund(sel) {
  const id = 'al' + (++n);
  const box = document.createElement('div');
  box.className = 'alege';
  const label = sel.getAttribute('aria-label') || '';
  box.innerHTML = `<button type="button" class="alege-b" aria-haspopup="listbox" aria-expanded="false"${label ? ` aria-label="${esc(label)}"` : ''}><span></span><svg viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>
    <ul class="alege-l" role="listbox" tabindex="-1"${label ? ` aria-label="${esc(label)}"` : ''}></ul>`;
  sel.before(box);
  box.prepend(sel);
  sel.classList.add('alege-sel'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
  const btn = box.querySelector('button'), txt = btn.querySelector('span'), list = box.querySelector('ul');
  let i = 0;
  const sync = () => { const t = sel.selectedOptions[0]?.textContent || ''; if (txt.textContent !== t) txt.textContent = t; if (label) btn.setAttribute('aria-label', `${label}: ${t}`); };
  const activ = (k) => {
    const m = sel.options.length; i = ((k % m) + m) % m;
    list.querySelectorAll('li').forEach((li, j) => li.classList.toggle('activ', j === i));
    list.setAttribute('aria-activedescendant', `${id}-${i}`);
  };
  const deschis = () => list.classList.contains('deschis');
  // Din tastatură (săgeți) lista apare pe loc, fără animație: o acțiune repetată nu trebuie să aștepte.
  const deschide = (tast = false) => {
    list.classList.toggle('pe-loc', tast);
    list.innerHTML = [...sel.options].map((o, j) => `<li role="option" id="${id}-${j}" data-v="${esc(o.value)}" aria-selected="${o.value === sel.value}">${esc(o.textContent)}</li>`).join('');
    list.classList.add('deschis'); btn.setAttribute('aria-expanded', 'true');
    activ(Math.max(0, sel.selectedIndex)); list.focus({ preventScroll: true });
  };
  const inchide = (focus = true) => { list.classList.remove('deschis'); btn.setAttribute('aria-expanded', 'false'); if (focus) btn.focus({ preventScroll: true }); };
  const alege = (v) => { if (v !== sel.value) { sel.value = v; sel.dispatchEvent(new Event('change')); } sync(); inchide(); };
  btn.addEventListener('click', (e) => (deschis() ? inchide() : deschide(e.detail === 0)));
  btn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); deschide(true); } });
  list.addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) alege(li.dataset.v); });
  list.addEventListener('pointermove', (e) => { const li = e.target.closest('li'); if (li) activ([...list.children].indexOf(li)); });
  list.addEventListener('keydown', (e) => {
    const k = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: -1 }[e.key];
    if (k != null) { e.preventDefault(); activ(k); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alege(sel.options[i].value); }
    else if (e.key === 'Escape' || e.key === 'Tab') inchide(e.key === 'Escape');
  });
  document.addEventListener('pointerdown', (e) => { if (deschis() && !box.contains(e.target)) inchide(false); });
  sync();
  return { sync };
}
