import './style.css';
import { CAPSULE, Cellar3D } from './cellar3d';
import { FOODS, STATUS, findGuide, guide, indexLwin, matchLwin, mixedColors, occupied, openBottle, pairings, resizeRack, title, windowFor, windowText, type LwinIndex, type Status } from './logic';
import { listModels, readLabel, shrink } from './scan';
import { exportCellar, loadAi, loadCellar, loadLwin, lwinCount, parseBackup, parseLwin, saveAi, saveCellar, saveLwin } from './store';
import { COLORS, type Color, type Rack, type Wine } from './types';

type View = 'cave' | 'boire' | 'scan' | 'accords' | 'reglages';
const app = document.querySelector<HTMLDivElement>('#app')!;
let cellar = await loadCellar(), ai = await loadAi(), lwinTotal = await lwinCount(), lwinReady: Promise<LwinIndex> | null = null;
const lwinIndex = () => (lwinReady ??= loadLwin().then(indexLwin).catch(() => { lwinReady = null; return { rows: [], hay: [] }; }));
let view: View = 'cave', placing: string | null = null, highlight: string | null = null, layer = 0, list = false, food = '', query = '';
let scene: Cellar3D | null = null;
const year = new Date().getFullYear();
const today = () => new Date().toLocaleDateString('sv');
const h = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const $ = <T extends HTMLElement>(s: string, root: ParentNode = document) => root.querySelector<T>(s)!;
const newId = () => crypto.randomUUID();
const save = async () => { try { await saveCellar(cellar); } catch { toast('Enregistrement impossible : la mémoire de l’iPhone est peut-être pleine.'); } };
const stock = () => cellar.wines.filter(w => w.qty > 0);

function toast(t: string) {
  document.querySelector('.toast')?.remove();
  const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.textContent = t; document.body.append(d); setTimeout(() => d.remove(), 5000);
}
function sheet(html: string, cls = '') {
  const d = document.createElement('dialog'); d.className = `sheet ${cls}`; d.innerHTML = `<button class="close" aria-label="Fermer">Fermer</button>${html}`;
  document.body.append(d); d.addEventListener('close', () => d.remove()); $('.close', d).onclick = () => d.close();
  d.addEventListener('click', e => { if (e.target === d) d.close(); }); d.showModal(); return d;
}
const dot = (c: Color | null) => `<i class="dot" style="background:${CAPSULE[c ?? 'inconnue']}"></i>`;
function row(w: Wine) {
  const x = windowFor(w, year);
  return `<button class="row" data-wine="${h(w.id)}">${dot(w.color)}<span><b>${h(title(w))}</b><small>${h([w.appellation, w.vintage].filter(Boolean).join(' · '))}</small></span><span class="when ${x.status}">${h(windowText(x))}<small>${w.qty} bout.</small></span></button>`;
}
const bindRows = () => document.querySelectorAll<HTMLElement>('[data-wine]').forEach(b => (b.onclick = () => showWine(b.dataset.wine!)));

function render() {
  scene?.dispose(); scene = null;
  const tabs: [View, string][] = [['cave', 'Cave'], ['boire', 'À boire'], ['scan', 'Scanner'], ['accords', 'Accords'], ['reglages', 'Réglages']];
  app.innerHTML = `<main class="${view}"></main><nav>${tabs.map(([v, t]) => `<button data-v="${v}" ${v === view ? 'aria-current="page"' : ''}>${t}</button>`).join('')}</nav>`;
  document.querySelectorAll<HTMLElement>('nav button').forEach(b => (b.onclick = () => { view = b.dataset.v as View; placing = null; highlight = null; render(); }));
  ({ cave, boire, scan, accords, reglages })[view](); bindRows();
}

function cave() {
  const m = $('main'), n = stock().reduce((a, w) => a + w.qty, 0), depth = Math.max(...cellar.racks.map(r => r.depth), 1);
  const p = placing ? cellar.wines.find(w => w.id === placing) : null, left = p ? p.qty - p.slots.length : 0;
  const loose = stock().filter(w => w.qty > w.slots.length);
  m.innerHTML = `<header><h1>${p ? `Où ranger ${h(title(p))} ?` : n ? `${n} bouteille${n > 1 ? 's' : ''}` : 'Votre cave est vide'}</h1>
    ${p ? `<p>Touchez une place verte. ${left > 1 ? `Encore ${left} bouteilles.` : 'Encore 1 bouteille.'}</p><button id="stop">Ranger plus tard</button>`
      : n ? `<button id="toggle">${list ? 'Vue 3D' : 'Liste'}</button>` : '<p>Scannez une première étiquette pour commencer.</p>'}
    ${depth > 1 && !list ? `<label>Rang <select id="layer">${Array.from({ length: depth }, (_, i) => `<option value="${i}" ${i === layer ? 'selected' : ''}>${i ? `${i + 1}e` : 'avant'}</option>`).join('')}</select></label>` : ''}
    ${highlight ? '<button id="all">Tout afficher</button>' : ''}</header>
    ${list && !p ? `<input id="q" type="search" placeholder="Chercher un vin" aria-label="Chercher un vin" value="${h(query)}"><div id="rows"></div>` : `<div id="three" role="img" aria-label="Vue 3D de la cave. La liste donne le même contenu."></div>
    ${p ? '' : `<p class="legend"><i class="ring boire"></i>à boire <i class="ring vite"></i>à boire vite</p>`}`}
    ${!p && loose.length ? `<section class="loose"><h2>À ranger</h2>${loose.map(w => `<button data-place="${h(w.id)}">${h(title(w))} (${w.qty - w.slots.length})</button>`).join('')}</section>` : ''}`;
  $('#toggle')?.addEventListener('click', () => { list = !list; render(); });
  $('#stop')?.addEventListener('click', () => { placing = null; render(); });
  $('#all')?.addEventListener('click', () => { highlight = null; render(); });
  $('#layer')?.addEventListener('change', e => { layer = +(e.target as HTMLSelectElement).value; scene?.update(cellar, { placing: !!placing, layer, highlight }); });
  m.querySelectorAll<HTMLElement>('[data-place]').forEach(b => (b.onclick = () => { placing = b.dataset.place!; list = false; render(); }));
  if (list && !p) {
    const fill = () => { const q = query.toLowerCase(); $('#rows').innerHTML = stock().filter(w => `${title(w)} ${w.appellation} ${w.vintage ?? ''}`.toLowerCase().includes(q)).map(row).join('') || '<p>Aucun vin ne correspond.</p>'; bindRows(); };
    $<HTMLInputElement>('#q').oninput = e => { query = (e.target as HTMLInputElement).value; fill(); }; fill(); return;
  }
  try { scene = new Cellar3D($('#three'), pick); scene.update(cellar, { placing: !!placing, layer, highlight }); }
  catch { $('#three').innerHTML = '<p>La vue 3D n’est pas disponible sur cet appareil. Utilisez la liste.</p>'; }
}
async function pick(slot: string, w: Wine | null) {
  if (!placing) { if (w) showWine(w.id); return; }
  const p = cellar.wines.find(x => x.id === placing);
  if (!p || w || occupied(cellar).has(slot)) { toast('Cette place est déjà prise.'); return; }
  p.slots.push(slot); if (p.slots.length >= p.qty) { placing = null; toast('Bouteille rangée.'); }
  await save(); render();
}

function boire() {
  const groups: Status[] = ['vite', 'boire', 'depasse', 'garder', 'inconnu'];
  $('main').innerHTML = `<header><h1>Que boire en ${year} ?</h1><p>Repères de garde par appellation. Ils ne tiennent compte ni de la cuvée, ni de la qualité du millésime.</p></header>` +
    (groups.map(s => { const l = stock().filter(w => windowFor(w, year).status === s).sort((a, b) => (windowFor(a, year).to ?? 9999) - (windowFor(b, year).to ?? 9999)); return l.length ? `<section><h2>${STATUS[s]}</h2>${l.map(row).join('')}</section>` : ''; }).join('') || '<p>Aucune bouteille pour l’instant. Scannez une étiquette pour commencer.</p>');
}

function accords() {
  const hits = food ? stock().filter(w => pairings(w).includes(food)) : [];
  $('main').innerHTML = `<header><h1>Que mangez-vous ?</h1></header><div class="chips">${Object.entries(FOODS).map(([k, t]) => `<button data-f="${k}" aria-pressed="${k === food}">${t}</button>`).join('')}</div>
    ${food ? `<section><h2>Dans votre cave</h2>${hits.map(row).join('') || '<p>Aucune bouteille de votre cave n’a cet accord dans le guide.</p>'}</section>${hits.length ? '<p class="fine">Accords donnés par appellation. Pour celles qui existent en plusieurs couleurs, la source ne précise pas toujours laquelle : ouvrez la fiche pour vérifier.</p>' : ''}` : ''}`;
  document.querySelectorAll<HTMLElement>('[data-f]').forEach(b => (b.onclick = () => { food = food === b.dataset.f ? '' : b.dataset.f!; render(); }));
}

function scan() {
  $('main').innerHTML = `<header><h1>Scanner une bouteille</h1><p>Cadrez l’étiquette de près, sans reflet. La contre-étiquette aide si l’appellation est au dos.</p></header>
    <label class="shot">Photographier l’étiquette<input id="front" type="file" accept="image/*" capture="environment"></label>
    <label class="alt">Choisir une ou deux photos<input id="files" type="file" accept="image/*" multiple></label>
    <button id="manual">Saisir à la main</button>
    ${ai.key ? '<p class="fine">La photo est envoyée à Gemini pour lire le texte.</p>' : '<p class="notice">Il manque votre clé Gemini. Ajoutez-la dans les réglages pour utiliser le scan.</p>'}`;
  const go = async (files: File[]) => {
    if (!files.length) return; const m = $('main');
    m.innerHTML = '<header><h1>Lecture de l’étiquette…</h1><p>Quelques secondes.</p></header>';
    let photo = '';
    try {
      photo = await shrink(files[0]!, 420, 0.75);
      const label = await readLabel(await Promise.all(files.slice(0, 2).map(f => shrink(f, 1400))), ai);
      if (view === 'scan') { render(); edit({ ...blank(), ...label, photo, origin: 'scan' }, true); }
    } catch (e) { if (view === 'scan') { render(); toast((e as Error).message); if (photo) edit({ ...blank(), photo }, true); } }
  };
  for (const s of ['#front', '#files']) $<HTMLInputElement>(s).onchange = e => go([...((e.target as HTMLInputElement).files ?? [])]);
  $('#manual').onclick = () => edit(blank(), true);
}
const blank = (): Wine => ({ id: newId(), producer: '', cuvee: '', appellation: '', vintage: null, color: null, alcohol: '', format: '', qty: 1, slots: [], notes: '', price: '', photo: '', lwin: '', origin: 'manuel', from: null, to: null, addedAt: today() });

function edit(w: Wine, isNew: boolean) {
  const f = (k: keyof Wine, t: string, x = '') => `<label>${t}<input name="${k}" value="${h(w[k])}" ${x}></label>`;
  const d = sheet(`<h2>${isNew ? (w.origin === 'scan' ? 'Vérifiez ce que l’IA a lu' : 'Nouveau vin') : 'Modifier'}</h2>${w.photo ? `<img class="photo" src="${h(w.photo)}" alt="Étiquette">` : ''}
    <form>${f('producer', 'Domaine ou château')}${f('cuvee', 'Cuvée')}${f('appellation', 'Appellation', 'list="apps"')}<datalist id="apps">${guide.map(g => `<option>${h(g.name)}</option>`).join('')}</datalist>
    <div class="two">${f('vintage', 'Millésime', `type="number" inputmode="numeric" min="1850" max="${year}"`)}<label>Type<select name="color"><option value="">À préciser</option>${COLORS.map(c => `<option ${c === w.color ? 'selected' : ''}>${c}</option>`).join('')}</select></label></div>
    <div id="lwin"></div>
    <div class="two">${f('qty', 'Quantité', 'type="number" inputmode="numeric" min="1" max="999" required')}${f('price', 'Prix payé', 'inputmode="decimal"')}</div>
    <details ${w.from || w.to ? 'open' : ''}><summary>Mes propres dates d’ouverture</summary><div class="two">${f('from', 'À partir de', 'type="number" inputmode="numeric" min="1850" max="2200"')}${f('to', 'Jusqu’en', 'type="number" inputmode="numeric" min="1850" max="2200"')}</div></details>
    <label>Notes<textarea name="notes" rows="2">${h(w.notes)}</textarea></label><p class="error" role="alert"></p><button class="primary">${isNew ? 'Confirmer et ranger' : 'Enregistrer'}</button></form>`);
  const form = $<HTMLFormElement>('form', d), val = (k: string) => (form.elements.namedItem(k) as HTMLInputElement).value.trim(); let code = w.lwin;
  const look = async () => {
    const box = $('#lwin', d); if (!lwinTotal) return;
    if (!box.innerHTML) box.innerHTML = '<p class="fine">Recherche dans LWIN…</p>';
    const base = await lwinIndex(); if (!d.isConnected) return;
    const r = matchLwin(base, { producer: val('producer'), cuvee: val('cuvee'), appellation: val('appellation') });
    if (code && !r.some(x => x.id === code)) code = '';
    box.innerHTML = r.length ? `<fieldset><legend>Trouvé dans LWIN</legend>${r.map(x => `<label class="pick"><input type="radio" name="lw" value="${h(x.id)}" ${x.id === code ? 'checked' : ''}>${h(x.name)} <small>${h([x.region, x.color].filter(Boolean).join(' · '))}</small></label>`).join('')}</fieldset>` : '<p class="fine">Non trouvé dans LWIN. Vous pouvez l’enregistrer quand même.</p>';
    box.querySelectorAll<HTMLInputElement>('[name=lw]').forEach(i => (i.onchange = () => { code = i.value; }));
  };
  void look(); for (const k of ['producer', 'cuvee', 'appellation']) (form.elements.namedItem(k) as HTMLInputElement).onchange = look;
  form.onsubmit = async e => {
    e.preventDefault(); const num = (k: string) => (val(k) ? +val(k) : null), err = $('.error', d);
    if (!val('producer') && !val('cuvee') && !val('appellation')) { err.textContent = 'Indiquez au moins un domaine, une cuvée ou une appellation.'; return; }
    if (num('from') && num('to') && num('from')! > num('to')!) { err.textContent = 'La première année doit précéder la dernière.'; return; }
    Object.assign(w, { producer: val('producer'), cuvee: val('cuvee'), appellation: val('appellation'), vintage: num('vintage'), color: (val('color') || null) as Color | null, qty: num('qty') ?? 1, price: val('price'), notes: val('notes'), from: num('from'), to: num('to'), lwin: code });
    w.slots = w.slots.slice(0, w.qty); if (isNew) cellar.wines.push(w); await save(); d.close();
    if (w.qty > w.slots.length) placing = w.id; if (isNew) { list = false; view = 'cave'; highlight = null; } else if (view !== 'cave') placing = null; render();
  };
}

function showWine(id: string) {
  const w = cellar.wines.find(x => x.id === id); if (!w) return;
  const x = windowFor(w, year), g = findGuide(w.appellation), t = g?.temp[w.color === 'moelleux' || w.color === 'effervescent' ? 'blanc' : w.color ?? ''];
  const src = g ? `<a href="${h(g.url)}" target="_blank" rel="noopener noreferrer">Source : Hachette Vins, ${h(g.name)}</a>` : '';
  const why = x.source === 'vous' ? 'Saisi par vous.' : x.source === 'guide' ? `Repère d’appellation. ${h(g!.note)} ${src}` : !g ? 'Cette appellation n’est pas dans le guide. Vous pouvez saisir vos propres dates.' : !w.color ? 'Précisez le type de vin pour obtenir un repère.' : !w.vintage && g.garde[w.color] ? 'Précisez le millésime pour obtenir un repère.' : `La source ne donne pas de garde pour ce type de vin. ${src}`;
  const d = sheet(`${w.photo ? `<img class="photo" src="${h(w.photo)}" alt="Étiquette">` : ''}<h2>${h(title(w))}</h2><p>${dot(w.color)} ${h([w.appellation, w.vintage, w.color].filter(Boolean).join(' · '))}</p>
    <section class="open ${x.status}"><h3>${STATUS[x.status]}</h3><p class="years">${h(windowText(x))}</p><p class="fine">${why}</p></section>
    <section><h3>Avec quoi</h3>${g?.foods.length ? `<p>${g.foods.map(f => FOODS[f]).join(', ')}.</p><p class="fine">${mixedColors(g) ? 'Accords de l’appellation, toutes couleurs confondues. ' : ''}${src}</p>` : '<p>Non renseigné</p>'}${t ? `<p>Servir ${t[0] === t[1] ? `à ${t[0]}` : `entre ${t[0]} et ${t[1]}`} °C.</p>` : ''}</section>
    <section><h3>Bouteilles</h3><p>${w.qty} en cave, ${w.slots.length} rangée${w.slots.length > 1 ? 's' : ''}.${w.price ? ` Payé ${h(w.price)} €.` : ''}</p>${w.notes ? `<p>${h(w.notes)}</p>` : ''}<p class="fine">${w.origin === 'scan' ? 'Lu sur l’étiquette et confirmé par vous.' : 'Saisi par vous.'} ${w.lwin ? `LWIN ${h(w.lwin)}.` : ''}</p></section>
    <div class="actions">${w.qty ? '<button class="primary" id="open">J’ai ouvert cette bouteille</button>' : ''}${w.slots.length ? '<button id="where">Voir dans la cave</button><button id="move">Déplacer</button>' : ''}<button id="edit">Modifier</button><button id="del" class="danger">Supprimer</button></div>`);
  const on = (s: string, f: () => void) => d.querySelector(s)?.addEventListener('click', () => { d.close(); f(); });
  on('#open', async () => { openBottle(cellar, w.id, today()); await save(); render(); toast('Bouteille retirée de la cave.'); });
  on('#where', () => { highlight = w.id; view = 'cave'; list = false; render(); });
  on('#move', () => { w.slots = []; placing = w.id; view = 'cave'; list = false; void save(); render(); });
  on('#edit', () => edit(w, false));
  on('#del', async () => { if (!confirm(`Supprimer ${title(w)} et ses ${w.qty} bouteille(s) ?`)) return; cellar.wines = cellar.wines.filter(y => y !== w); await save(); render(); });
}

function reglages() {
  $('main').innerHTML = `<header><h1>Réglages</h1></header>
    <section><h2>Casiers</h2>${cellar.racks.map(r => `<button class="row" data-rack="${h(r.id)}"><span><b>${h(r.name)}</b><small>${r.cols} colonnes, ${r.rows} rangées, ${r.depth} en profondeur</small></span></button>`).join('')}<button id="addrack">Ajouter un casier</button></section>
    <section><h2>Scan par IA</h2><label>Clé Gemini<input id="key" type="password" autocomplete="off" value="${h(ai.key)}"></label><label>Modèle<input id="model" list="models" value="${h(ai.model)}"><datalist id="models"></datalist></label><button id="test">Enregistrer et tester</button><p class="fine">La clé reste sur cet appareil et n’est jamais incluse dans la sauvegarde. <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Créer une clé gratuite</a></p></section>
    <section><h2>Sauvegarde</h2><p>${cellar.lastBackup ? `Dernière sauvegarde : ${h(cellar.lastBackup)}.` : 'Aucune sauvegarde pour l’instant.'} iOS peut effacer les données locales, alors gardez une copie dans Fichiers.</p><button id="export">Sauvegarder ma cave</button><label class="alt">Restaurer une sauvegarde<input id="import" type="file" accept=".json,application/json"></label></section>
    <section><h2>Base LWIN</h2><p>${lwinTotal ? `${lwinTotal.toLocaleString('fr')} vins chargés.` : 'Pas encore chargée. Le scan fonctionne sans elle, mais l’identité du vin n’est pas recoupée.'}</p><button id="getlw">${lwinTotal ? 'Recharger LWIN' : 'Charger LWIN'}</button><label class="alt">Utiliser mon propre fichier lwin.json<input id="lw" type="file" accept=".json,application/json"></label><p class="fine">LWIN, par Liv-ex, licence <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>. Modifié : colonnes réduites, spiritueux, coffrets et fiches supprimées retirés. Environ 5 Mo à télécharger, de préférence en Wi-Fi.</p></section>
    ${cellar.opened.length ? `<section><h2>Bouteilles ouvertes</h2>${cellar.opened.slice(0, 50).map(o => `<p>${h(o.date)} : ${h(o.title)}</p>`).join('')}</section>` : ''}`;
  document.querySelectorAll<HTMLElement>('[data-rack]').forEach(b => (b.onclick = () => rack(cellar.racks.find(r => r.id === b.dataset.rack)!)));
  $('#addrack').onclick = () => rack({ id: newId(), name: `Casier ${String.fromCharCode(65 + cellar.racks.length)}`, cols: 6, rows: 5, depth: 1 }, true);
  $('#test').onclick = async () => {
    ai = { key: $<HTMLInputElement>('#key').value.trim(), model: $<HTMLInputElement>('#model').value.trim() }; await saveAi(ai);
    if (!ai.key) return toast('Clé effacée.');
    try { const m = await listModels(ai.key); $('#models').innerHTML = m.map(x => `<option>${h(x)}</option>`).join(''); toast(m.includes(ai.model) ? 'Clé valide, scan prêt.' : `Clé valide, mais modèle introuvable. Disponibles : ${m.slice(0, 4).join(', ')}`); } catch (e) { toast((e as Error).message); }
  };
  $('#export').onclick = async () => {
    const before = cellar.lastBackup; cellar.lastBackup = today();
    const file = new File([exportCellar(cellar)], `casier-${today()}.json`, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }
      await save(); render();
    } catch { cellar.lastBackup = before; }
  };
  const read = (s: string, f: (t: string) => Promise<void>) => ($<HTMLInputElement>(s).onchange = async e => { const x = (e.target as HTMLInputElement).files?.[0]; if (!x) return; try { await f(await x.text()); } catch (er) { toast((er as Error).message); } });
  read('#import', async t => { const c = parseBackup(t); if (!confirm(`Remplacer la cave actuelle par cette sauvegarde (${c.wines.length} vins) ?`)) return; cellar = c; await save(); render(); toast('Cave restaurée.'); });
  const useLwin = async (t: string) => { const n = parseLwin(t).length; await saveLwin(t, n); lwinTotal = n; lwinReady = null; if (view === 'reglages') render(); toast('Base LWIN chargée.'); };
  read('#lw', useLwin);
  $<HTMLButtonElement>('#getlw').onclick = async e => {
    const b = e.currentTarget as HTMLButtonElement, label = b.textContent; b.disabled = true; b.textContent = 'Téléchargement…';
    try {
      const r = await fetch('./lwin.json').catch(() => null);
      if (!r?.ok) throw new Error('Téléchargement impossible. Vérifiez votre connexion et réessayez.');
      await useLwin(await r.text());
    } catch (er) { toast(er instanceof Error ? er.message : 'Chargement impossible.'); b.disabled = false; b.textContent = label; }
  };
}
function rack(r: Rack, isNew = false) {
  const n = (k: 'cols' | 'rows' | 'depth', t: string, max: number) => `<label>${t}<input name="${k}" type="number" inputmode="numeric" min="1" max="${max}" value="${r[k]}" required></label>`;
  const d = sheet(`<h2>${isNew ? 'Nouveau casier' : h(r.name)}</h2><form><label>Nom<input name="name" value="${h(r.name)}" required maxlength="40"></label>${n('cols', 'Colonnes', 20)}${n('rows', 'Rangées', 20)}${n('depth', 'Bouteilles en profondeur', 3)}<button class="primary">Enregistrer</button></form>${!isNew && cellar.racks.length > 1 ? '<button id="rm" class="danger">Supprimer ce casier</button>' : ''}<p class="fine">Si une place disparaît, sa bouteille repasse dans « À ranger ».</p>`);
  $('form', d).onsubmit = async e => { e.preventDefault(); const v = new FormData(e.target as HTMLFormElement); resizeRack(cellar, { id: r.id, name: String(v.get('name')), cols: +v.get('cols')!, rows: +v.get('rows')!, depth: +v.get('depth')! }); await save(); d.close(); render(); };
  d.querySelector('#rm')?.addEventListener('click', async () => { resizeRack(cellar, { ...r, cols: 0 }); cellar.racks = cellar.racks.filter(x => x.id !== r.id); await save(); d.close(); render(); });
}
void navigator.storage?.persist?.();
render();
