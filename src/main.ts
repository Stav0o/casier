import './style.css';
import { firstFree, layoutRack, usage } from './cabinet';
import { BOTTLE_ART, STAR, flask, ic, type Icon } from './icons';
import { CAPSULE, Cellar3D } from './cellar3d';
import { FOODS, STATUS, findGuide, guide, indexLwin, matchLwin, occupied, pairings, resizeRack, sharedList, slotKey, timeline, title, URGENCY, windowFor, windowText, type LwinIndex, type Status, type Window } from './logic';
import { ORDER, STAGES, choices, course, forAll, noFilter, outside, priceOf, ready, suggest, type Choice, type Meal, type Stage } from './evening';
import { conflicts, findSame, groupSlots, mergeInto, openBottle, placeAll, putBack, unplace, type Exit } from './moves';
import { DISH_MAX, TEXT_MAX, isBlank, journal, keepNotes, rebuy, removeNote, setNote, type Draft, type Entry } from './notes';
import { listModels, pickRows, readLabel, shrink, shrinkTo } from './scan';
import { GAPS, NO_VINTAGE, apply, candidates, missing, open, places, propose, recognized, respell, type Proposal } from './check';
import { inao, nearName, officialName } from './inao';
import { firebaseConfig } from './firebase-config';
import { adopt } from './sync';
import { lwinDetail } from './lwin-fr';
import { PHOTO_MAX, RACKS_MAX, dropShelved, emptyCellar, exportCellar, forgetAi, forgetHeld, getFlag, moveAi, shelved, loadAi, loadCellar, loadHeld, loadLwin, lwinCount, parseBackup, parseLwin, saveAi, saveCellar, saveLwin, setFlag, shelveCellar, unshelveWine, type AiSettings } from './store';
import type { Session, SyncState, User } from './cloud';
import { COLORS, type Cellar, type Color, type Rack, type Wine } from './types';

type View = 'cave' | 'boire' | 'scan' | 'carnet' | 'reglages';
const app = document.querySelector<HTMLDivElement>('#app')!;
/** Sans projet Firebase configuré, l'app fonctionne comme avant, sur l'appareil seulement. */
const cloud = firebaseConfig.apiKey || import.meta.env.VITE_EMULATOR === '1' ? await import('./cloud') : null;
let user: User | null = null, session: Session | null = null, stale = false, busy = false;
let cellar = emptyCellar(), ai = await loadAi(), lwinTotal = await lwinCount(), lwinReady: Promise<LwinIndex> | null = null;
const lwinIndex = () => (lwinReady ??= loadLwin().then(indexLwin).catch(() => { lwinReady = null; return { rows: [], hay: [] }; }));
let view: View = 'cave', placing: string | null = null, highlight: string | null = null, layer = 0, list = false, food = '', query = '';
let scene: Cellar3D | null = null;
/** Vue Cave : casier cadré (null = tous), porte ouverte, repère mis en valeur, dernier vin visé. */
let focus: string | null = null, door = false, mark: 'boire' | 'vite' | null = null, aimed = '';
/** Ce soir : repas complet ou plat seul, une bouteille par étape ou une seule, filtres, et position de leur barre. */
const evening = { full: false, one: false, meal: { entree: '', plat: '', fromage: '', dessert: '' } as Meal, turn: {} as Partial<Record<Stage, number>>, filters: { ...noFilter, limit: +((await getFlag('belle-occasion')) ?? 0) || noFilter.limit }, slide: 0 };
/** Carnet : filtre choisi et nombre de bouteilles affichées. */
let pages: { only: 'tout' | 'notees' | 'racheter'; shown: number } = { only: 'tout', shown: 30 };
/** Dernière place touchée pour ranger : le reste du carton continue à partir d'elle. */
let touched: string | null = null;
const year = new Date().getFullYear();
const today = () => new Date().toLocaleDateString('sv');
const h = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const $ = <T extends HTMLElement>(s: string, root: ParentNode = document) => root.querySelector<T>(s)!;
const newId = () => crypto.randomUUID();
const save = async () => { if (session) { session.save(); return; } try { await saveCellar(cellar); } catch { toast('Enregistrement impossible : la mémoire de l’appareil est peut-être pleine.'); } };
const stock = () => cellar.wines.filter(w => w.qty > 0);
/** Grand écran : pages à gauche, liste des vins toujours visible à côté de l'armoire. */
const wide = matchMedia('(min-width:900px)');
wide.addEventListener('change', () => { if (document.querySelector('nav')) { stale = true; refresh(); } });

/** Message bref. Avec des boutons, il reste plus longtemps. `ok` : quelque chose vient d'être fait. */
function toast(t: string, acts: [string, () => void][] = [], ok = acts.length > 0) {
  document.querySelector('.toast')?.remove();
  const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.innerHTML = `${ok ? `<i class="tick">${ic('ok', 20, 2.6)}</i>` : ''}<span>${h(t)}</span>${acts.length ? `<div>${acts.map(([n]) => `<button>${n}</button>`).join('')}</div>` : ''}`; document.body.append(d); setTimeout(() => d.remove(), acts.length ? 10000 : 5000);
  d.querySelectorAll('button').forEach((b, i) => (b.onclick = () => { d.remove(); acts[i]![1](); })); lift();
}
const success = (t: string, acts: [string, () => void][] = []) => toast(t, acts, true);
/** Quand les boutons principaux sont en bas de l'écran, le message passe au-dessus de l'armoire pour ne pas les couvrir. */
function lift() {
  const t = document.querySelector<HTMLElement>('.toast'), at = wide.matches ? null : document.querySelector('.deck.keep')?.previousElementSibling; if (!t) return;
  t.style.inset = at ? `${Math.max(8, at.getBoundingClientRect().top + 6)}px 16px auto` : '';
}
/** `leave` : demandé avant de fermer par le bouton, le fond ou la touche Échap. */
function sheet(html: string, cls = '', leave = () => true) {
  const d = document.createElement('dialog'); d.className = `sheet ${cls}`; d.innerHTML = `<button class="close" aria-label="Fermer">Fermer</button>${html}`;
  document.body.append(d); d.addEventListener('close', () => { d.remove(); setTimeout(refresh); }); $('.close', d).onclick = () => { if (leave()) d.close(); };
  d.addEventListener('cancel', e => { if (!leave()) e.preventDefault(); });
  d.addEventListener('click', e => { if (e.target === d && leave()) d.close(); }); d.showModal(); return d;
}
const ring = (s: Status) => (s === 'vite' || s === 'boire' ? `<i class="ring ${s}"></i>` : '');
const dot = (c: Color | null) => `<i class="dot" style="background:${CAPSULE[c ?? 'inconnue']}"></i>`;
/** `f` : plat choisi dans « Ce soir ». Le vin s'ouvre alors sur sa fiche de service. */
function row(w: Wine, f?: string) {
  const x = windowFor(w, year);
  return `<button class="row" ${f === undefined ? `data-wine="${h(w.id)}"` : `data-serve="${h(w.id)}" data-with="${f}"`}>${dot(w.color)}<span><b>${h(title(w))}</b><small>${h([w.appellation, w.vintage].filter(Boolean).join(' · '))}</small></span><span class="when ${x.status}">${h(windowText(x))}<small>${w.qty} bout.</small></span></button>`;
}
const bindRows = () => document.querySelectorAll<HTMLElement>('[data-wine]').forEach(b => (b.onclick = () => showWine(b.dataset.wine!)));

/** Un autre appareil a modifié la cave : on réaffiche, sauf si une saisie est en cours. */
function refresh() {
  if (!stale || busy || document.querySelector('dialog') || document.activeElement?.matches('input,select,textarea')) return;
  render();
}
const SYNC: Record<SyncState, string> = { chargement: 'Chargement de la cave…', ok: 'Cave enregistrée dans votre compte.', attente: 'Envoi en cours. Sans réseau, il reprendra tout seul.', 'hors-ligne': 'Hors ligne. Vos changements partiront au retour du réseau.' };
const showSync = () => { const e = document.querySelector('#sync'); if (e && session) e.textContent = SYNC[session.state()]; };

function render() {
  if (view !== 'cave' || (list && !placing && !wide.matches)) { scene?.dispose(); scene = null; }
  stale = false;
  const tabs: [View & Icon, string][] = [['cave', 'Cave'], ['boire', 'Ce soir'], ['scan', 'Scanner'], ['carnet', 'Carnet'], ['reglages', 'Réglages']];
  app.innerHTML = `<main class="${view}"></main><nav aria-label="Pages">${tabs.map(([v, t]) => `<button data-v="${v}" ${v === view ? 'aria-current="page"' : ''}><span>${ic(v)}</span>${t}</button>`).join('')}</nav>`;
  document.querySelectorAll<HTMLElement>('nav button').forEach(b => (b.onclick = () => { view = b.dataset.v as View; placing = null; highlight = null; mark = null; render(); scrollTo(0, 0); }));
  ({ cave, boire, scan, carnet, reglages })[view](); bindRows(); lift();
}

const many = (n: number, one: string, more = one + 's') => `${n} ${n > 1 ? more : one}`;
const RANGS = (depth: number) => (depth === 1 ? ['Devant'] : depth === 2 ? ['Devant', 'Au fond'] : ['Devant', ...Array.from({ length: depth - 2 }, (_, i) => (depth === 3 ? 'Au milieu' : `Rang ${i + 2}`)), 'Au fond']);
/** Rangée en toutes lettres, comptée depuis le haut. */
function line(id: string, row: number, depth: number, place = '') {
  const r = cellar.racks.find(x => x.id === id), rank = r && RANGS(r.depth)[depth]; if (!r) return '';
  return `${cellar.racks.length > 1 ? `${r.name}, ` : ''}rangée ${row + 1}${place}${r.depth > 1 && rank ? `, ${rank.toLowerCase()}` : ''}`;
}
/** Emplacement en toutes lettres, compté depuis le haut à gauche. */
function where(slot: string) { const [id, col, row, d] = slot.split(':'); return line(id!, +row!, +d!, `, place ${+col! + 1}`); }
/** Amène sous les yeux le vin cherché, ou une place libre pour le vin à ranger. */
function aim() {
  const key = placing ? `ranger ${placing}` : highlight ? `voir ${highlight}` : '', seen = cellar.racks.filter(r => !focus || r.id === focus), taken = occupied(cellar);
  if (placing) {
    const free = seen.some(r => { const d = Math.min(layer, r.depth - 1); for (let c = 0; c < r.cols; c++) for (let j = 0; j < r.rows; j++) if (!taken.has(slotKey(r.id, c, j, d))) return true; return false; });
    if (key !== aimed || !free) { const f = (free ? firstFree(cellar, seen) : null) ?? firstFree(cellar); if (f) { focus = cellar.racks.length > 1 ? f.rack.id : null; layer = f.depth; } }
  } else if (highlight && key !== aimed) {
    const [id, , , d] = (cellar.wines.find(w => w.id === highlight)?.slots[0] ?? '').split(':');
    if (id) { focus = cellar.racks.length > 1 ? id : null; layer = +d!; }
  }
  aimed = key;
}
function show() {
  const lit = highlight ? new Set([highlight]) : mark ? new Set(stock().filter(w => windowFor(w, year).status === mark).map(w => w.id)) : null;
  scene?.update(cellar, { placing: !!placing, layer, highlight: placing ? null : lit, focus, open: door || !!placing });
}

function cave() {
  if (focus && !cellar.racks.some(r => r.id === focus)) focus = null;
  if (highlight && !cellar.wines.some(w => w.id === highlight && w.slots.length)) highlight = null;
  aim();
  const m = $('main'), n = stock().reduce((a, w) => a + w.qty, 0), racks = cellar.racks, seen = racks.filter(r => !focus || r.id === focus), depth = Math.max(...seen.map(r => r.depth), 1);
  layer = Math.min(layer, depth - 1);
  const p = placing ? cellar.wines.find(w => w.id === placing) : null, left = p ? p.qty - p.slots.length : 0, after = p && touched && p.slots.includes(touched) ? touched : null, hl = !p && highlight ? cellar.wines.find(w => w.id === highlight)! : null;
  const loose = stock().filter(w => w.qty > w.slots.length), sizes = racks.map(r => ({ r, ...usage(cellar, r) })), free = sizes.reduce((a, x) => a + x.total - x.used, 0);
  const flat = list && !p && !wide.matches, only = seen.length === 1 ? seen[0]! : null, shape = only && layoutRack(only);
  const marks = (['vite', 'boire'] as const).map(s => ({ s, n: cellar.wines.reduce((a, w) => a + (windowFor(w, year).status === s ? w.slots.length : 0), 0) })).filter(x => x.n);
  if (mark && !marks.some(x => x.s === mark)) mark = null;
  const head = p
    ? `<div class="what"><h1>Où ranger ${h(title(p))} ?</h1><p>${free ? `Touchez une place verte${left > 1 ? ', ou rangez tout' : ''}. Encore ${many(left, 'bouteille')}.` : 'Toutes les places sont prises. Agrandissez un casier ou rangez plus tard.'}</p></div>`
    : hl ? `<div class="what"><h1>${h(title(hl))}</h1><p>${h(hl.slots.slice(0, 2).map(where).filter(Boolean).join(' ; '))}${hl.slots.length > 2 ? ` et ${many(hl.slots.length - 2, 'autre')}` : ''}</p></div>`
    : `<div class="what"><h1>${n ? many(n, 'bouteille') : 'Votre cave est vide'}</h1><p>${n ? (free ? many(free, 'place libre', 'places libres') : 'Aucune place libre') : 'Scannez une première étiquette pour commencer.'}</p></div>
      ${n && !wide.matches ? `<div class="seg" role="group" aria-label="Affichage"><button id="toggle" aria-pressed="${!list}">Cave</button><button id="aslist" aria-pressed="${list}">Liste</button></div>` : ''}`;
  const find = `<label class="find">${ic('loupe', 22)}<input id="q" type="search" placeholder="Chercher un vin" aria-label="Chercher un vin" value="${h(query)}"></label><div id="rows" class="rows"></div>`;
  const waiting = !p && !hl && loose.length ? `<div class="loose" role="group" aria-label="À ranger">${loose.map(w => `<button data-place="${h(w.id)}">${dot(w.color)}<span><small>À ranger</small><b>${h(title(w))}</b></span><em>${w.qty - w.slots.length}</em>${ic('fleche', 22, 2.2)}</button>`).join('')}</div>` : '';
  const ranks = depth > 1 ? `<div class="seg" role="group" aria-label="Rang de bouteilles affiché">${RANGS(depth).map((t, i) => `<button data-layer="${i}" aria-pressed="${i === layer}">${t}</button>`).join('')}</div>` : '';
  const tool = (id: string, i: Icon, t: string) => `<button id="${id}" class="tool"><span>${ic(i, 22)}</span>${t}</button>`, tools = only && !p && !hl ? tool('door', 'porte', door ? 'Fermer la porte' : 'Ouvrir la porte') + tool('tune', 'taille', 'Régler le casier') : '';
  // Une armoire haute laisse la place aux réglages à sa droite ; une armoire large les garde dessous.
  const side = !!tools && !wide.matches && shape!.width / shape!.height < 1.15;
  const deck = p
    ? `${free ? (left > 1 ? `<button id="rest" class="primary">${free < left ? `Ranger ${many(free, 'bouteille')} sur ${left}` : after ? `Ranger les ${left} autres` : `Ranger les ${left} bouteilles`}</button>` : '<button id="auto" class="primary">Première place libre</button>') : only ? '<button id="tune" class="primary">Régler le casier</button>' : ''}<button id="stop" class="quiet">Ranger plus tard</button>`
    : hl ? '<button id="all">Tout afficher</button>'
    : `${marks.length ? `<div class="marks" role="group" aria-label="Repères de garde">${marks.map(x => `<button data-mark="${x.s}" aria-pressed="${mark === x.s}">${ring(x.s)}<span>${STATUS[x.s]}</span> <small>${x.n}</small></button>`).join('')}</div>` : ''}${waiting}${n ? '' : `<button id="first" class="primary">${ic('scan', 22)}Scanner une bouteille</button>`}`;
  m.classList.toggle('flat', flat);
  m.innerHTML = `<div class="wall"><header class="top">${head}</header>${!flat && racks.length > 1 ? `<div class="tabs" role="group" aria-label="Casiers"><button data-focus="" aria-pressed="${!focus}">Tous</button>${sizes.map(x => `<button data-focus="${h(x.r.id)}" aria-pressed="${focus === x.r.id}">${h(x.r.name)} <small>${x.used}/${x.total}</small></button>`).join('')}</div>` : ''}</div>
    ${flat ? `<div class="leaf">${waiting}${find}</div>` : `<div class="room ${side ? 'side' : ''}">
    <div id="stage"><div id="three" role="img" aria-label="${h(`Cave à vin en 3D. ${sizes.filter(x => seen.includes(x.r)).map(x => `${x.r.name} : ${x.used} ${x.used > 1 ? 'places prises' : 'place prise'} sur ${x.total}`).join('. ')}. La liste donne le même contenu.`)}"></div><button id="center" hidden>Recentrer</button></div>
    ${ranks || tools ? `<div class="gear">${ranks}${tools}</div>` : ''}</div>
    <section class="deck ${p ? 'keep' : ''}" aria-label="Actions">${deck}${!wide.matches ? '' : n ? find : `<div class="empty"><span>${ic('cave', 32)}</span><p>Vos vins s’afficheront ici.</p></div>`}</section>`}`;
  m.querySelector('.tabs [aria-pressed=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  const on = (s: string, f: () => void) => m.querySelector(s)?.addEventListener('click', f), each = (s: string, f: (b: HTMLElement) => void) => m.querySelectorAll<HTMLElement>(s).forEach(b => (b.onclick = () => f(b)));
  on('#toggle', () => { list = false; render(); }); on('#aslist', () => { list = true; mark = null; render(); });
  on('#stop', () => { placing = null; render(); }); on('#all', () => { highlight = null; render(); });
  on('#auto', () => { const f = firstFree(cellar, seen) ?? firstFree(cellar); if (f) { layer = f.depth; if (focus) focus = f.rack.id; void pick(f.slot, null); } });
  on('#rest', () => void fillUp(p!, seen, after));
  on('#door', () => { door = !door; render(); }); on('#center', () => scene?.frame(true)); on('#tune', () => rack(only!));
  on('#first', () => { view = 'scan'; render(); });
  each('[data-focus]', b => { focus = b.dataset.focus || null; render(); }); each('[data-layer]', b => { layer = +b.dataset.layer!; render(); });
  each('[data-mark]', b => { const s = b.dataset.mark as 'boire' | 'vite'; mark = mark === s ? null : s; render(); });
  each('[data-place]', b => { placing = b.dataset.place!; list = false; mark = null; render(); });
  if (flat || (wide.matches && n)) {
    const fill = () => { const q = query.toLowerCase(); $('#rows').innerHTML = stock().filter(w => `${title(w)} ${w.appellation} ${w.vintage ?? ''}`.toLowerCase().includes(q)).map(w => row(w)).join('') || '<p>Aucun vin ne correspond.</p>'; bindRows(); };
    $<HTMLInputElement>('#q').oninput = e => { query = (e.target as HTMLInputElement).value; fill(); }; fill(); if (flat) return;
  }
  try {
    scene ??= new Cellar3D(pick); $('#three').append(scene.host);
    scene.onMove = moved => { const b = document.querySelector<HTMLElement>('#center'); if (b) b.hidden = !moved; };
    scene.onRestore = () => { scene?.dispose(); scene = null; if (view === 'cave') render(); };
    $('#center').hidden = !scene.moved; show();
  } catch { scene?.dispose(); scene = null; $('#three').innerHTML = `<p>La vue 3D n’est pas disponible sur cet appareil. ${p ? `Utilisez le bouton « ${left > 1 ? 'Ranger' : 'Première place libre'} ».` : 'Utilisez la liste.'}</p>`; }
}
async function pick(slot: string, w: Wine | null) {
  if (!placing) { if (w) showWine(w.id, slot); return; }
  const p = cellar.wines.find(x => x.id === placing);
  if (!p || w || occupied(cellar).has(slot)) { toast('Cette place est déjà prise.'); return; }
  p.slots.push(slot); touched = slot; if (p.slots.length >= p.qty) { placing = null; success(p.qty > 1 ? 'Toutes les bouteilles sont rangées.' : 'Bouteille rangée.'); }
  await save(); render();
}
/** Range d'un coup toutes les bouteilles en attente, ou celles qui tiennent. */
async function fillUp(p: Wine, seen: Rack[], after: string | null) {
  const slots = placeAll(cellar, p.id, { racks: seen, depth: layer, after }); if (!slots.length) return;
  const left = p.qty - p.slots.length, [id, , , d] = slots[0]!.split(':'), rows = groupSlots(slots, cellar.racks);
  layer = +d!; if (focus) focus = rows.every(g => g.rack === id) ? id! : null;
  if (!left) placing = null;
  await save(); render();
  const at = rows.length === 1 ? ` : ${line(id!, rows[0]!.row, +d!)}` : '';
  toast(left ? `${many(slots.length, 'bouteille rangée', 'bouteilles rangées')}. ${left > 1 ? `Les ${left} autres restent` : 'La dernière reste'} dans « À ranger ».` : `${many(slots.length, 'bouteille rangée', 'bouteilles rangées')}${at}.`,
    [['Annuler', async () => { unplace(cellar, p.id, slots); if (cellar.wines.some(w => w.id === p.id)) { placing = p.id; view = 'cave'; } await save(); render(); }]]);
}
/** Sort une bouteille précise, en retenant le plat `f` choisi pour elle, puis laisse le temps de la noter ou d'annuler. */
async function take(w: Wine, slot: string | null, f = '') {
  const x = openBottle(cellar, w.id, today(), slot, f);
  if (!x) { render(); toast('Cette bouteille n’est plus à cet endroit. Rien n’a été changé.'); return; }
  await save(); render(); toast(`Bouteille sortie${slot ? ` : ${where(slot)}` : ''}.`, [['Noter', () => note(x.openedId, () => void restore(x))], ['Annuler', () => void restore(x)]]);
}
async function restore(x: Exit) {
  if (cellar.tastings.some(t => t.id === x.openedId) && !confirm('Remettre la bouteille en cave ? Votre note sur cette bouteille sera effacée.')) return;
  const r = putBack(cellar, x); if (r === 'ok' || r === 'a-ranger') await save(); render();
  (r === 'ok' || r === 'a-ranger' ? success : toast)(r === 'ok' ? `C’est annulé. La bouteille est de retour${x.slot ? ` : ${where(x.slot)}` : ''}.` : r === 'a-ranger' ? 'C’est annulé. Sa place n’est plus libre : la bouteille est dans « À ranger ».'
    : r === 'supprime' ? 'Impossible d’annuler : ce vin a été supprimé de la cave.' : 'Cette sortie n’est plus dans l’historique. Rien n’a été changé.');
}
/** Demande quelle bouteille sort, seulement s'il y a un choix à faire. */
function choose(w: Wine, f = '') {
  const loose = w.qty > w.slots.length; if (w.slots.length + +loose < 2) { void take(w, w.slots[0] ?? null, f); return; }
  const d = sheet(`<h2>Laquelle sortez-vous ?</h2><p>${dot(w.color)} ${h([title(w), w.vintage].filter(Boolean).join(' · '))}</p>${groupSlots(w.slots, cellar.racks).map(g => { const t = line(g.rack, g.row, g.depth); return `<section class="spots"><h3>${h(t[0]?.toUpperCase() + t.slice(1))}</h3><div class="chips">${g.cols.map(c => `<button data-slot="${h(slotKey(g.rack, c, g.row, g.depth))}" aria-label="${h(where(slotKey(g.rack, c, g.row, g.depth)))}">Place ${c + 1}</button>`).join('')}</div></section>`; }).join('')}${loose ? '<button data-slot="">Une bouteille pas encore rangée</button>' : ''}`);
  d.querySelectorAll<HTMLElement>('[data-slot]').forEach(b => (b.onclick = () => { d.close(); void take(w, b.dataset.slot || null, f); }));
}

/** Les raisons d'une idée, toutes vérifiables : garde, carnet, guide. */
function why(p: Choice, f: string) {
  const { x, last, liked } = p, li = (icon: string, t: string, cls = '') => `<li class="${cls}">${icon}<span>${h(t)}</span></li>`, state = x.status === 'inconnu' ? 'Garde non renseignée' : STATUS[x.status];
  const memory = liked ? `Vous l’aviez aimé avec : ${(liked.dish || FOODS[f]!).toLowerCase()}, le ${brief(liked.date)}` : last?.again === false ? 'Vous aviez noté : à ne pas racheter' : last?.stars ? `Votre note : ${last.stars} sur 5, le ${brief(last.date)}${last.food || last.dish ? `, avec : ${(last.dish || FOODS[last.food!] || '').toLowerCase()}` : ''}` : '';
  return `<ul class="why">${li(ring(x.status) || ic('ok', 18, 2.4), `${state}${x.young ? ', se boit jeune' : x.to !== null ? (x.status === 'depasse' ? ` depuis ${x.to}` : `, jusqu’en ${x.to}`) : ''}`, x.status)}${memory ? li(STAR, memory, 'loved') : ''}${f && p.guide ? li(ic('plat', 18, 2), `${FOODS[f]} : accord donné pour ${x.entry!.name}${sharedList(x.entry!, p.w.color) ? ', toutes couleurs' : p.w.color ? ` ${p.w.color}` : ''}`) : ''}</ul>`;
}
const vial = (w: Wine) => flask(CAPSULE[w.color ?? 'inconnue']);
const named = (w: Wine) => `<b>${h(title(w))}</b><small>${h([w.appellation, w.vintage].filter(Boolean).join(' · '))}</small>`;
const pickButton = (w: Wine, f: string) => `<button data-serve="${h(w.id)}" data-with="${f}" aria-label="${h(`Choisir ${title(w)}`)}">Choisir</button>`;
/** Couleurs et prix payé. La barre garde sa position quand la page se redessine. */
function sieve() {
  const colors = COLORS.filter(c => stock().some(w => w.color === c)), blind = stock().filter(w => priceOf(w.price) === null).length, { color, level, limit } = evening.filters;
  return `<div class="sieve" role="group" aria-label="Filtres">${([['simple', 'Simple'], ['belle', 'Belle occasion']] as const).map(([k, t]) => `<button data-level="${k}" aria-pressed="${level === k}">${t}</button>`).join('')}${colors.length > 1 ? colors.map(c => `<button data-color="${c}" aria-pressed="${color === c}">${dot(c)}${c[0]!.toUpperCase()}${c.slice(1)}</button>`).join('') : ''}</div>
    ${level ? `<div class="limit"><p class="fine">Bouteilles payées ${level === 'belle' ? `${limit} € et plus` : `moins de ${limit} €`}.${blind ? ` ${many(blind, 'vin')} sans prix payé, donc pas ${blind > 1 ? 'proposés' : 'proposé'} ici.` : ''}</p><button id="limit" aria-label="Changer le montant">Changer</button></div>` : ''}`;
}
/** « Ce soir » : trois idées et leurs raisons, puis le reste de la cave ; ou un repas complet. */
function boire() {
  const E = evening, dish = FOODS[food], any = stock().length > 0; if (E.filters.color && !stock().some(w => w.color === E.filters.color)) E.filters.color = '';
  const chip = ([k, t]: [string, string]) => `<button data-f="${k}" aria-pressed="false">${t}</button>`, dishes = Object.entries(FOODS);
  const plates = food ? `<div class="chips" role="group" aria-label="Plat"><button data-f="" aria-pressed="true" aria-label="${dish}, retirer ce plat">${dish}${ic('non', 18, 2.4)}</button></div>` : `<div class="dishes" role="group" aria-label="Plat"><div>${[0, 1].map(k => `<div>${dishes.filter((_, i) => i % 2 === k).map(chip).join('')}</div>`).join('')}</div></div>`;
  $('main').innerHTML = `<div class="wall"><header><h1>Ce soir, j’ouvre quoi ?</h1></header>${any ? `<div class="seg" role="group" aria-label="Pour"><button data-full="" aria-pressed="${!E.full}">Un plat</button><button data-full="1" aria-pressed="${E.full}">Un repas complet</button></div>${E.full ? '' : plates}` : ''}</div>
    <div class="leaf">${!any ? `<section class="empty"><span>${ic('boire', 32)}</span><p>Aucune bouteille pour l’instant. Scannez une étiquette pour commencer.</p></section>` : `${E.full ? supper() : ideas()}<p class="fine">Repères de garde et accords donnés par appellation. Ils ne tiennent compte ni de la cuvée, ni de la qualité du millésime.</p>`}</div>`;
  const each = (s: string, f: (b: HTMLElement) => void) => document.querySelectorAll<HTMLElement>(s).forEach(b => (b.onclick = () => f(b))), again = () => { render(); scrollTo(0, 0); };
  const bar = document.querySelector('.sieve'); if (bar) { bar.scrollLeft = E.slide; bar.addEventListener('scroll', () => { E.slide = bar.scrollLeft; }); }
  each('[data-f]', b => { food = b.dataset.f!; again(); });
  each('[data-full]', b => { E.full = !!b.dataset.full; if (E.full && food && !ORDER.some(s => E.meal[s])) { const s = ORDER.find(k => k !== 'entree' && STAGES[k].foods.includes(food)) ?? (STAGES.entree.foods.includes(food) ? 'entree' : null); if (s) E.meal[s] = food; } again(); });
  each('[data-color]', b => { const c = b.dataset.color as Color; E.filters.color = E.filters.color === c ? '' : c; render(); });
  each('[data-level]', b => { const l = b.dataset.level as 'simple' | 'belle'; E.filters.level = E.filters.level === l ? '' : l; render(); });
  each('[data-serve]', b => serve(b.dataset.serve!, b.dataset.with!)); each('#limit', askLimit); each('#luck', () => luck());
  each('[data-one]', b => { E.one = !!b.dataset.one; render(); }); each('[data-stage]', b => askStage(b.dataset.stage as Stage)); each('[data-drop]', b => { E.meal[b.dataset.drop as Stage] = ''; render(); });
  each('[data-next]', b => { const s = b.dataset.next as Stage; E.turn[s] = (E.turn[s] ?? 0) + 1; render(); }); each('#together', serveAll);
}
function ideas() {
  const all = choices(cellar, year, food, evening.filters), top = suggest(all, food), rest = all.filter(p => !top.includes(p)), out = outside(cellar, food), { color, level } = evening.filters;
  const heads: Record<Status, string> = { ...STATUS, inconnu: 'Garde non renseignée', garder: 'À garder, mieux vaut attendre' };
  const none = all.length ? 'Les bouteilles qui conviennent sont encore à garder.' : color || level ? 'Aucune bouteille ne correspond à vos filtres.' : 'Aucune bouteille de votre cave n’a cet accord dans le guide.';
  return `${sieve()}<section class="ideas"><div class="lead"><h2>${['Pas d’idée pour ce soir', 'Une idée', 'Deux idées', 'Trois idées'][top.length]}</h2>${all.filter(ready).length > 1 ? `<button id="luck">${ic('de', 22, 2)}Surprenez-moi</button>` : ''}</div>
    ${top.map(p => `<article class="idea">${vial(p.w)}<div>${named(p.w)}${why(p, food)}${pickButton(p.w, food)}</div></article>`).join('') || `<p>${none}</p>`}
    ${top.length ? '<details><summary>Comment ces idées sont choisies</summary><p>D’abord les bouteilles à boire vite. Puis celles que vous aviez aimées. Puis celles dont la période finit le plus tôt. Un vin à garder n’est jamais proposé.</p><p>Sans plat choisi, les idées sont de couleurs différentes si possible. La garde vient du guide Hachette. Les accords viennent du guide Hachette ou des sites officiels des vignobles, pour la couleur de votre vin. Votre avis vient du carnet.</p></details>' : ''}</section>
    ${URGENCY.map(s => ({ s, l: rest.filter(p => p.x.status === s) })).filter(g => g.l.length).map(({ s, l }) => `<section><h2>${ring(s)}${heads[s]}</h2><div class="rows">${l.map(p => row(p.w, food)).join('')}</div></section>`).join('')}
    ${out ? `<p class="fine">${out > 1 ? `${out} vins de votre cave n’ont pas d’accord vérifié : ils ne sont pas proposés ici.` : '1 vin de votre cave n’a pas d’accord vérifié : il n’est pas proposé ici.'}</p>` : ''}`;
}
/** Bouteilles différentes du repas, avec les étapes qu'elles accompagnent. */
function bottles() {
  const plan = course(cellar, year, evening.meal, evening.turn, evening.filters), out: { w: Wine; stages: Stage[] }[] = [];
  for (const s of ORDER) { const w = plan[s]?.pick?.w; if (!w) continue; const same = out.find(b => b.w === w); if (same) same.stages.push(s); else out.push({ w, stages: [s] }); }
  return { plan, out };
}
function supper() {
  const { meal, one, filters } = evening, on = ORDER.filter(s => meal[s]), { plan, out } = bottles();
  const step = (s: Stage) => {
    const { name, foods } = STAGES[s], f = meal[s], p = plan[s]?.pick, twin = p && out.find(b => b.w === p.w)!.stages[0] !== s ? out.find(b => b.w === p.w)!.stages[0]! : null;
    return `<li class="${f ? '' : 'off'}"><div class="stage">${f && foods.length < 2 ? `<p><b>${name}</b></p>` : `<button data-stage="${s}"><small>${name}</small><b>${f ? FOODS[f] : 'Ajouter'}</b>${ic(f ? 'bas' : 'plus', 20, 2.2)}</button>`}${f ? `<button class="quiet" data-drop="${s}" aria-label="Retirer : ${name}">${ic('non', 20, 2.2)}</button>` : ''}</div>
      ${!f || one ? '' : p ? `<div class="with">${vial(p.w)}<div>${named(p.w)}${twin ? `<p class="fine">La même bouteille que pour : ${STAGES[twin].name.toLowerCase()}. Votre cave n’en a pas d’autre qui convienne.</p>` : ''}${why(p, f)}<div class="duo">${pickButton(p.w, f)}${plan[s]!.count > 1 ? `<button data-next="${s}" class="quiet">Autre idée</button>` : ''}</div></div></div>` : `<p class="fine none">${filters.color || filters.level ? 'Aucune bouteille ne convient avec vos filtres.' : 'Aucune bouteille à boire n’a cet accord dans le guide.'}</p>`}</li>`;
  };
  let end = '';
  if (!on.length) end = '<p>Ajoutez au moins une étape.</p>';
  else if (!one) end = out.length > 1 ? `<button id="together" class="primary">Préparer les ${out.length} bouteilles</button>` : '';
  else {
    const { best, list } = forAll(cellar, year, meal, filters), main = meal.plat || meal[on[0]!];
    end = `<section class="ideas"><h2>${!best ? 'Aucune bouteille ne convient' : best < on.length ? 'Aucune ne va avec tout' : list.length > 1 ? 'Elles vont avec tout' : 'Elle va avec tout'}</h2>${best === on.length ? '' : `<p>${best ? `${list.length > 1 ? 'Les plus proches vont' : 'La plus proche va'} avec ${many(best, 'étape')} sur ${on.length}.` : 'Changez une étape ou retirez un filtre.'}</p>`}
      ${list.map(({ pick: p, fits }) => `<article class="idea">${vial(p.w)}<div>${named(p.w)}<ul class="why">${on.map(s => `<li class="${fits.includes(s) ? 'boire' : 'miss'}">${ic(fits.includes(s) ? 'ok' : 'non', 18, 2.6)}<span>${FOODS[meal[s]]}${fits.includes(s) ? '' : ' : pas dans le guide'}</span></li>`).join('')}</ul>${why(p, '')}${pickButton(p.w, meal.plat && fits.includes('plat') ? main : meal[fits[0]!])}</div></article>`).join('')}</section>`;
  }
  return `<div class="seg pale" role="group" aria-label="Bouteilles"><button data-one="" aria-pressed="${!one}">Une par étape</button><button data-one="1" aria-pressed="${one}">Une seule pour tout</button></div>${sieve()}<ol class="menu">${ORDER.map(step).join('')}</ol>${end}`;
}
function askStage(s: Stage) {
  const { name, foods } = STAGES[s], set = (f: string) => { evening.meal[s] = f; evening.turn[s] = 0; render(); }; if (foods.length < 2) { set(foods[0]!); return; }
  const d = sheet(`<h2>${name}</h2><div class="grid">${foods.map(f => `<button data-pick="${f}" aria-pressed="${evening.meal[s] === f}">${FOODS[f]}</button>`).join('')}</div>`);
  d.querySelectorAll<HTMLElement>('[data-pick]').forEach(b => (b.onclick = () => { d.close(); set(b.dataset.pick!); }));
}
function askLimit() {
  const d = sheet(`<h2>Une belle occasion, c’est à partir de…</h2><form><label>Prix payé, en euros<input name="limit" type="number" inputmode="numeric" min="1" max="9999" value="${evening.filters.limit}" required></label><button class="primary">Enregistrer</button></form><p class="fine">En dessous, la bouteille est « simple ». Seul le prix que vous avez saisi compte. Ce montant est retenu sur cet appareil.</p>`);
  $('form', d).onsubmit = e => { e.preventDefault(); evening.filters.limit = +$<HTMLInputElement>('[name=limit]', d).value; void setFlag('belle-occasion', String(evening.filters.limit)); d.close(); render(); };
}
/** Tirage à chances égales parmi les bouteilles prêtes à boire. `not` : celle qui vient de sortir du chapeau. */
function luck(not = '') {
  const pool = choices(cellar, year, food, evening.filters).filter(ready), others = pool.filter(p => p.w.id !== not), l = others.length ? others : pool, p = l[Math.floor(Math.random() * l.length)]; if (!p) { render(); return; }
  const d = sheet(`<div class="wall draw"><h2>Ce sera…</h2><div class="spin">${vial(p.w)}</div><p class="name">${h(title(p.w))}</p><p>${dot(p.w.color)} ${h([p.w.appellation, p.w.vintage].filter(Boolean).join(' · '))}</p></div><div class="leaf">${why(p, food)}<div class="actions"><button class="primary" id="take">Choisir celle-ci</button>${pool.length > 1 ? '<button id="redraw">Tirer une autre bouteille</button>' : ''}</div><p class="fine">Tirage au hasard parmi ${many(pool.length, 'vin')} à boire${food ? `, pour : ${FOODS[food]!.toLowerCase()}` : ''}${evening.filters.color || evening.filters.level ? ', avec vos filtres' : ''}.</p></div>`, 'full');
  $('#take', d).onclick = () => { d.close(); serve(p.w.id, food); }; $('#redraw', d)?.addEventListener('click', () => { d.close(); luck(p.w.id); });
}
/** Température de service du guide pour ce vin, ou vide. */
function heat(w: Wine) { const t = findGuide(w.appellation)?.temp[w.color === 'moelleux' || w.color === 'effervescent' ? 'blanc' : w.color ?? '']; return t ? (t[0] === t[1] ? `${t[0]} °C` : `${t[0]} à ${t[1]} °C`) : ''; }
/** Fiche de service : où prendre la bouteille, à quelle température, avec quel plat. */
function serve(id: string, f: string) {
  const w = cellar.wines.find(x => x.id === id); if (!w || w.qty < 1) { render(); toast('Cette bouteille n’est plus en cave.'); return; }
  const slot = w.slots[0] ?? null, t = heat(w), g = findGuide(w.appellation), more = w.qty - 1, fact = (i: Icon, name: string, html: string) => `<li>${ic(i)}<div><small>${name}</small>${html}</div></li>`;
  const d = sheet(`<div class="wall"><h2>${h(title(w))}</h2><p>${dot(w.color)} ${h([w.appellation, w.vintage].filter(Boolean).join(' · '))}</p></div>${slot ? '<div class="preview" aria-hidden="true"></div>' : ''}<div class="leaf"><ul class="facts">
    ${fact('lieu', 'Où la prendre', `<b>${slot ? h(where(slot)) : 'Pas encore rangée'}</b>${more ? '<button id="other" class="quiet">En prendre une autre</button>' : ''}`)}
    ${fact('temp', 'Température de service', t ? `<b>${t}</b><small><a href="${h(g!.url)}" target="_blank" rel="noopener noreferrer">Source : Hachette Vins, ${h(g!.name)}</a></small>` : '<b>Non renseignée</b>')}
    ${f ? fact('plat', 'Avec', `<b>${FOODS[f]}</b>`) : ''}</ul>
    <div class="do"><button class="primary" id="out">Sortir cette bouteille</button><div class="duo">${slot ? '<button id="where">Voir dans la cave</button>' : ''}<button id="card">Fiche du vin</button></div></div></div>`, 'full wine serve');
  if (slot) try {
    const small = new Cellar3D(() => {}), [r, , , depth] = slot.split(':'); d.addEventListener('close', () => small.dispose()); $('.preview', d).append(small.host);
    small.update(cellar, { placing: false, layer: +depth!, highlight: new Set([w.id]), focus: r!, open: false });
  } catch { $('.preview', d).remove(); }
  const on = (s: string, go: () => void) => d.querySelector(s)?.addEventListener('click', () => { d.close(); go(); });
  on('#out', () => void take(w, slot, f)); on('#other', () => choose(w, f)); on('#card', () => showWine(w.id)); on('#where', () => { highlight = w.id; mark = null; view = 'cave'; list = false; render(); scrollTo(0, 0); });
}
/** Toutes les bouteilles du repas : où les prendre, à quelle température, puis les sortir ensemble. */
function serveAll() {
  const l = bottles().out.map(b => ({ ...b, slot: b.w.slots[0] ?? null })); if (!l.length) return;
  const d = sheet(`<h2>${many(l.length, 'bouteille')}</h2><ul class="line">${l.map(({ w, stages, slot }) => `<li>${vial(w)}<div><small>${stages.map(s => (STAGES[s].foods.length > 1 ? `${STAGES[s].name} : ${FOODS[evening.meal[s]]!.toLowerCase()}` : STAGES[s].name)).join(' ; ')}</small>${named(w)}<small>${ic('lieu', 18)}${slot ? h(where(slot)) : 'Pas encore rangée'}</small><small>${ic('temp', 18)}${heat(w) || 'Température non renseignée'}</small></div></li>`).join('')}</ul><div class="actions"><button class="primary" id="go">Sortir ${l.length > 1 ? `les ${l.length} bouteilles` : 'cette bouteille'}</button></div>`);
  $('#go', d).onclick = async () => {
    const out = l.map(({ w, slot, stages }) => openBottle(cellar, w.id, today(), slot, evening.meal[stages.includes('plat') ? 'plat' : stages[0]!])).filter(x => x !== null); d.close(); await save(); render();
    if (!out.length) { toast('Ces bouteilles ne sont plus à cet endroit. Rien n’a été changé.'); return; }
    toast(`${many(out.length, 'bouteille sortie', 'bouteilles sorties')}${out.length < l.length ? ` sur ${l.length} : les autres ont changé de place` : ''}. Vous pourrez donner votre avis dans « Carnet ».`, [['Annuler', () => void restoreAll(out)]]);
  };
}
async function restoreAll(out: Exit[]) {
  if (cellar.tastings.some(t => out.some(x => x.openedId === t.id)) && !confirm('Remettre les bouteilles en cave ? Vos notes sur ces bouteilles seront effacées.')) return;
  const r = [...out].reverse().map(x => putBack(cellar, x)), back = r.filter(x => x === 'ok' || x === 'a-ranger').length, loose = r.filter(x => x === 'a-ranger').length; if (back) await save(); render();
  (back ? success : toast)(back ? `C’est annulé. ${many(back, 'bouteille est de retour', 'bouteilles sont de retour')}${loose ? `, dont ${loose} dans « À ranger »` : ''}.` : 'Ces sorties ne sont plus dans l’historique. Rien n’a été changé.');
}

const day = (s: string) => { const d = new Date(`${s}T12:00`); return Number.isNaN(+d) ? s : d.toLocaleDateString('fr', { day: 'numeric', month: 'long', year: 'numeric' }); };
/** Date courte : l'année seulement si ce n'est pas la nôtre. */
const brief = (s: string) => (s.startsWith(String(year)) ? day(s).replace(` ${year}`, '') : day(s));
const stars = (n: number) => (n ? `<span class="stars" role="img" aria-label="${n} ${n > 1 ? 'étoiles' : 'étoile'} sur 5">${[1, 2, 3, 4, 5].map(i => (i <= n ? STAR : STAR.replace('<svg', '<svg class="off"'))).join('')}</span>` : '');
/** Une bouteille ouverte et sa note. Sur la fiche du vin (`own`), le nom est déjà affiché. */
function entry(e: Entry, own = false) {
  const n = e.note;
  return `<article class="card entry">${n?.photo ? `<img src="${h(n.photo)}" alt="Photo de la dégustation" loading="lazy">` : ''}<div>${own ? '' : `<b>${h(e.title)}</b>`}<small>Ouverte le ${h(day(e.date))}</small>${n ? `${stars(n.stars)}${n.dish || n.food ? `<p>Avec : ${h((n.dish || FOODS[n.food!] || '').toLowerCase())}</p>` : ''}${n.text ? `<p class="said">${h(n.text)}</p>` : ''}${n.again === null ? '' : `<p class="again ${n.again ? 'yes' : ''}">${n.again ? 'À racheter' : 'À ne pas racheter'}</p>`}` : ''}</div>
    <div class="foot">${!own && cellar.wines.some(w => w.id === e.wineId) ? `<button data-wine="${h(e.wineId)}" class="quiet">Fiche du vin</button>` : ''}<button data-note="${h(e.id)}">${n ? 'Modifier la note' : 'Ajouter une note'}</button></div></article>`;
}
const LOCAL_NOTES = 'Vos notes sont gardées sur cet appareil seulement, pour l’instant. Elles rejoindront votre compte après la prochaine mise en ligne de Casier.';
function carnet() {
  const all = journal(cellar), lists = { tout: all, notees: all.filter(e => e.note), racheter: rebuy(cellar) }, l = lists[pages.only];
  const names = { tout: 'Toutes', notees: 'Notées', racheter: 'À racheter' }, empty = { tout: '', notees: 'Aucune note pour l’instant. Touchez « Toutes », puis « Ajouter une note ».', racheter: 'Aucun vin à racheter pour l’instant. Répondez « Oui » à « À racheter ? » dans une note.' };
  $('main').innerHTML = `<div class="wall"><header><h1>Carnet</h1>${all.length ? `<p>${many(all.length, 'bouteille ouverte', 'bouteilles ouvertes')}</p>` : ''}</header>
    ${all.length ? `<div class="chips" role="group" aria-label="Afficher">${(['tout', 'notees', 'racheter'] as const).map(k => `<button data-only="${k}" aria-pressed="${pages.only === k}">${names[k]} <small>${lists[k].length}</small></button>`).join('')}</div>` : ''}</div>
    <div class="leaf">${session?.refused() && session.unsent() ? `<p class="notice">${LOCAL_NOTES}</p>` : ''}<section class="cards ${l.length ? '' : 'empty'}">${l.slice(0, pages.shown).map(e => entry(e)).join('') || `<span>${ic('carnet', 32)}</span><p>${all.length ? empty[pages.only] : 'Les bouteilles que vous sortez de la cave arrivent ici. Vous pourrez y noter votre avis.'}</p>`}</section>${l.length > pages.shown ? '<button id="more">Afficher la suite</button>' : ''}</div>`;
  document.querySelectorAll<HTMLElement>('[data-only]').forEach(b => (b.onclick = () => { pages = { only: b.dataset.only as keyof typeof lists, shown: 30 }; render(); }));
  document.querySelectorAll<HTMLElement>('[data-note]').forEach(b => (b.onclick = () => note(b.dataset.note!)));
  $('#more')?.addEventListener('click', () => { pages.shown += 30; render(); });
}
/** Note d'une bouteille ouverte. `undo` : la sortie vient d'avoir lieu et peut encore être annulée. */
function note(id: string, undo?: () => void) {
  const e = journal(cellar).find(x => x.id === id); if (!e) { render(); toast('Cette sortie n’est plus dans l’historique.'); return; }
  const old = e.note, draft: Draft = { stars: old?.stars ?? 0, text: old?.text ?? '', photo: old?.photo ?? '', again: old?.again ?? null, food: old ? old.food ?? '' : e.served, dish: old?.dish ?? '' }, first = JSON.stringify(draft);
  let ended = false, reading = false;
  const d = sheet(`<h2>Votre avis</h2><p>${h(e.title)}<br><span class="fine">Ouverte le ${h(day(e.date))}. Tout est facultatif.</span></p>
    <form><div class="rate" role="group" aria-label="Étoiles">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-star="${n}" aria-label="${n} ${n > 1 ? 'étoiles' : 'étoile'} sur 5">${STAR}</button>`).join('')}</div>
    <label>Servi avec<select name="food"><option value="">Non précisé</option>${Object.entries(FOODS).map(([k, t]) => `<option value="${k}" ${k === draft.food ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label>Le plat en quelques mots<input name="dish" maxlength="${DISH_MAX}" autocomplete="off" value="${h(draft.dish)}"></label>
    <label>Quelques mots sur le vin<textarea name="text" rows="3" maxlength="${TEXT_MAX}">${h(draft.text)}</textarea></label>
    <div id="shot"></div>
    <div class="ask" role="group" aria-label="À racheter ?"><span>À racheter ?</span><button type="button" data-again="1">Oui</button><button type="button" data-again="">Non</button></div>
    <p class="error" role="alert"></p><button class="primary">Enregistrer</button></form>${old ? '<button id="wipe" class="danger">Effacer la note</button>' : ''}`, '', () => (!reading && JSON.stringify(draft) === first) || confirm('Quitter sans enregistrer votre note ?'));
  const err = $('.error', d), ok = $<HTMLButtonElement>('form .primary', d);
  const paint = () => {
    d.querySelectorAll<HTMLElement>('[data-star]').forEach(b => { const n = +b.dataset.star!; b.classList.toggle('on', n <= draft.stars); b.setAttribute('aria-pressed', String(n === draft.stars)); });
    d.querySelectorAll<HTMLElement>('[data-again]').forEach(b => b.setAttribute('aria-pressed', String(draft.again === !!b.dataset.again)));
  };
  const frame = () => {
    $('#shot', d).innerHTML = `${draft.photo ? `<img class="photo" src="${h(draft.photo)}" alt="Votre photo">` : ''}<label class="alt">${reading ? 'Lecture de la photo…' : draft.photo ? 'Changer la photo' : 'Ajouter une photo'}<input type="file" accept="image/*"></label>${draft.photo ? '<button type="button" id="nophoto" class="danger">Retirer la photo</button>' : ''}`;
    ok.disabled = reading; $('#nophoto', d)?.addEventListener('click', () => { draft.photo = ''; frame(); });
    $<HTMLInputElement>('#shot input', d).onchange = async ev => {
      const f = (ev.target as HTMLInputElement).files?.[0]; if (!f || reading) return;
      reading = true; err.textContent = ''; frame();
      try { draft.photo = await shrinkTo(f, PHOTO_MAX); } catch (er) { err.textContent = (er as Error).message; }
      reading = false; frame();
    };
  };
  paint(); frame();
  d.querySelectorAll<HTMLElement>('[data-star]').forEach(b => (b.onclick = () => { const n = +b.dataset.star!; draft.stars = draft.stars === n ? 0 : n; paint(); }));
  d.querySelectorAll<HTMLElement>('[data-again]').forEach(b => (b.onclick = () => { const v = !!b.dataset.again; draft.again = draft.again === v ? null : v; paint(); }));
  $<HTMLTextAreaElement>('[name=text]', d).oninput = ev => { draft.text = (ev.target as HTMLTextAreaElement).value; };
  $<HTMLSelectElement>('[name=food]', d).onchange = ev => { draft.food = (ev.target as HTMLSelectElement).value; }; $<HTMLInputElement>('[name=dish]', d).oninput = ev => { draft.dish = (ev.target as HTMLInputElement).value; };
  const end = async (t: string) => { ended = true; d.close(); await save(); render(); success(t, undo ? [['Annuler la sortie', undo]] : []); };
  $('form', d).onsubmit = ev => {
    ev.preventDefault(); if (reading) return;
    draft.text = draft.text.trim(); draft.dish = draft.dish!.trim();
    if (isBlank(draft)) { err.textContent = old ? 'La note est vide. Pour la supprimer, touchez « Effacer la note ».' : 'Mettez au moins des étoiles, un plat, un mot, une photo ou une réponse à « À racheter ? ».'; return; }
    if (!setNote(cellar, id, draft)) { ended = true; d.close(); render(); toast('Cette sortie n’est plus dans l’historique. La note n’a pas été enregistrée.'); return; }
    void end(session?.refused() ? 'Note enregistrée sur cet appareil.' : 'Note enregistrée.');
  };
  $('#wipe', d)?.addEventListener('click', () => { if (!confirm('Effacer votre avis et votre photo ? La bouteille reste dans le carnet.')) return; removeNote(cellar, id); void end('Note effacée.'); });
  // Refermer sans noter ne doit pas faire perdre la possibilité d'annuler la sortie.
  if (undo) d.addEventListener('close', () => { if (!ended) toast('Bouteille sortie. Vous pourrez la noter plus tard dans « Carnet ».', [['Annuler la sortie', undo]]); });
}

function scan() {
  $('main').innerHTML = `<div class="wall"><header><h1>Scanner une bouteille</h1><p>Cadrez l’étiquette de près, sans reflet. La contre-étiquette aide si l’appellation est au dos.</p></header></div>
    <div class="room">${BOTTLE_ART}</div>
    <section class="deck keep" aria-label="Actions"><label class="shot">${ic('scan', 22)}Photographier l’étiquette<input id="front" type="file" accept="image/*" capture="environment"></label>
    <div class="duo"><label class="alt">Choisir une ou deux photos<input id="files" type="file" accept="image/*" multiple></label><button id="manual">Saisir à la main</button></div>
    ${ai.key ? '<p class="fine">La photo est envoyée à Gemini pour lire le texte.</p>' : '<p class="notice">Il manque votre clé Gemini. Ajoutez-la dans les réglages pour utiliser le scan.</p>'}</section>`;
  const go = async (files: File[]) => {
    if (!files.length) return; const m = $('main');
    m.innerHTML = `<div class="wall"><header role="status"><h1>Lecture de l’étiquette…</h1><p>Quelques secondes.</p></header></div><div class="room reading">${BOTTLE_ART}</div>`;
    let photo = ''; busy = true;
    try {
      photo = await shrink(files[0]!, 420, 0.75);
      const label = await readLabel(await Promise.all(files.slice(0, 2).map(f => shrink(f, 1400))), ai);
      if (view === 'scan') { render(); edit({ ...blank(), ...label, photo, origin: 'scan' }, true); }
    } catch (e) { if (view === 'scan') { render(); toast((e as Error).message); if (photo) edit({ ...blank(), photo }, true); } }
    finally { busy = false; }
  };
  for (const s of ['#front', '#files']) $<HTMLInputElement>(s).onchange = e => go([...((e.target as HTMLInputElement).files ?? [])]);
  $('#manual').onclick = () => edit(blank(), true);
}
const blank = (): Wine => ({ id: newId(), producer: '', cuvee: '', appellation: '', vintage: null, color: null, alcohol: '', format: '', qty: 1, slots: [], notes: '', price: '', photo: '', lwin: '', origin: 'manuel', from: null, to: null, addedAt: today() });

/** `fill` : valeurs lues ailleurs, montrées dans le formulaire mais enregistrées seulement avec lui. */
function edit(w: Wine, isNew: boolean, fill: Partial<Wine> = {}) {
  const v = { ...w, ...fill }, f = (k: keyof Wine, t: string, x = '') => `<label>${t}<input name="${k}" value="${h(v[k])}" ${x}></label>`;
  const d = sheet(`<h2>${isNew ? (w.origin === 'scan' ? 'Vérifiez ce que l’IA a lu' : 'Nouveau vin') : 'Modifier'}</h2>${w.photo ? `<img class="photo" src="${h(w.photo)}" alt="Étiquette">` : ''}
    <form>${f('producer', 'Domaine ou château')}${f('cuvee', 'Cuvée')}${f('appellation', 'Appellation', 'list="apps"')}<datalist id="apps">${[...guide.map(g => g.name).filter(n => !officialName(n)), ...inao.map(x => x[0])].map(n => `<option>${h(n)}</option>`).join('')}</datalist><div id="near"></div>
    <div class="two">${f('vintage', 'Millésime', `type="number" inputmode="numeric" min="1850" max="${year}"`)}<label>Type<select name="color"><option value="">À préciser</option>${COLORS.map(c => `<option ${c === v.color ? 'selected' : ''}>${c}</option>`).join('')}</select></label></div>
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
    box.innerHTML = r.length ? `<fieldset><legend>Trouvé dans LWIN</legend>${r.map(x => `<label class="pick"><input type="radio" name="lw" value="${h(x.id)}" ${x.id === code ? 'checked' : ''}>${h(x.name)} <small>${h(lwinDetail(x))}</small></label>`).join('')}</fieldset>` : '<p class="fine">Non trouvé dans LWIN. Vous pouvez l’enregistrer quand même.</p>';
    box.querySelectorAll<HTMLInputElement>('[name=lw]').forEach(i => (i.onchange = () => { code = i.value; }));
  };
  /** Met le nom officiel si c'est le même à l'écriture près. À une ou deux lettres près, il est seulement proposé. */
  const spell = async () => {
    const i = form.elements.namedItem('appellation') as HTMLInputElement, box = $('#near', d); if (officialName(i.value)) i.value = officialName(i.value);
    const near = nearName(i.value) && nearName(i.value, places(await lwinIndex())); if (!d.isConnected) return;
    box.innerHTML = near ? `<p class="fine">Nom officiel proche, d’après l’INAO : <b>${h(near)}</b></p><button type="button">Utiliser ce nom</button>` : '';
    const b = box.querySelector('button'); if (b) b.onclick = () => { i.value = near; box.innerHTML = ''; i.focus(); void look(); };
  };
  void look(); void spell(); for (const k of ['producer', 'cuvee', 'appellation']) (form.elements.namedItem(k) as HTMLInputElement).onchange = () => { if (k === 'appellation') void spell(); void look(); };
  form.onsubmit = async e => {
    e.preventDefault(); const num = (k: string) => (val(k) ? +val(k) : null), err = $('.error', d);
    if (!val('producer') && !val('cuvee') && !val('appellation')) { err.textContent = 'Indiquez au moins un domaine, une cuvée ou une appellation.'; return; }
    if (num('from') && num('to') && num('from')! > num('to')!) { err.textContent = 'La première année doit précéder la dernière.'; return; }
    Object.assign(w, { producer: val('producer'), cuvee: val('cuvee'), appellation: val('appellation'), vintage: num('vintage'), color: (val('color') || null) as Color | null, qty: num('qty') ?? 1, price: val('price'), notes: val('notes'), from: num('from'), to: num('to'), lwin: code });
    if (isNew) { const same = findSame(cellar, w); if (same.length) { already(w, same, () => { d.close(); void create(); }, () => d.close()); return; } }
    d.close(); await create();
  };
  const create = async () => {
    w.slots = w.slots.slice(0, w.qty); if (isNew) cellar.wines.push(w); await save();
    if (w.qty > w.slots.length) placing = w.id; if (isNew) { list = false; view = 'cave'; highlight = null; } else if (view !== 'cave') placing = null; render();
  };
  return d;
}
/** Le même vin est déjà connu : proposer sa fiche. Fermer cet écran ramène à la saisie. */
function already(n: Wine, same: Wine[], create: () => void, done: () => void) {
  const stocked = same.some(w => w.qty > 0), radio = (i: number, k: string, legend: string, old: string, now: string, take: boolean) => `<fieldset><legend>${legend}</legend><label class="pick"><input type="radio" name="${k}${i}" value="" ${take ? '' : 'checked'}>Garder ${h(old)}</label><label class="pick"><input type="radio" name="${k}${i}" value="1" ${take ? 'checked' : ''}>Mettre ${h(now)}</label></fieldset>`;
  const euro = (s: string) => `${s.replace(/\s*€\s*$/, '')} €`, span = (w: Wine) => windowText({ ...windowFor(w, year), from: w.from, to: w.to, young: false }).toLowerCase();
  const d = sheet(`<h2>${stocked ? 'Vous avez déjà ce vin' : 'Vous avez déjà eu ce vin'}</h2>${same.map((w, i) => {
    const x = conflicts(w, n), places = groupSlots(w.slots, cellar.racks).slice(0, 2).map(g => line(g.rack, g.row, g.depth)).join(' et ');
    return `<section class="known"><p><b>${h(title(w))}</b><br>${dot(w.color)} ${h([w.appellation, w.vintage, w.color, w.format].filter(Boolean).join(' · '))}</p><p class="fine">${w.qty ? `${w.qty} en cave${places ? `, ${h(places)}` : ''}.` : 'Plus aucune bouteille en cave.'}${w.price ? ` Payé ${h(euro(w.price))}.` : ''}</p>
      ${x.price ? radio(i, 'price', 'Prix payé', euro(w.price), euro(n.price), !w.qty) : ''}${x.dates ? radio(i, 'dates', 'Vos dates d’ouverture', span(w), span(n), !w.qty) : ''}
      <button class="primary" data-join="${i}">${w.qty ? `Ajouter ${many(n.qty, 'bouteille')} : ${w.qty + n.qty} en tout` : `Reprendre cette fiche avec ${many(n.qty, 'bouteille')}`}</button></section>`; }).join('')}<button id="apart">Créer une fiche séparée</button>`);
  $('#apart', d).onclick = () => { d.close(); create(); };
  d.querySelectorAll<HTMLElement>('[data-join]').forEach(b => (b.onclick = async () => {
    const i = +b.dataset.join!, w = same[i]!, on = (k: string) => !!d.querySelector<HTMLInputElement>(`[name=${k}${i}]:checked`)?.value;
    if (!cellar.wines.includes(w)) { d.close(); toast('Cette fiche vient d’être supprimée. Confirmez à nouveau.'); return; }
    mergeInto(w, n, { price: on('price'), dates: on('dates') }); d.close(); done(); await save();
    placing = w.id; list = false; view = 'cave'; highlight = null; mark = null; render(); success(`${many(n.qty, 'bouteille ajoutée', 'bouteilles ajoutées')} : ${w.qty} en cave.`);
  }));
}

/** Frise de garde : à garder, à boire, à boire vite, et l'année en cours. Elle dit la même chose que les années écrites au-dessus. */
function band(x: Window, vintage: number | null) {
  const t = timeline(x, vintage, year); if (!t) return '';
  const n = t.end - t.start + 1, at = (y: number) => ((y - t.start) / n) * 100, now = at(year + 0.5), last = x.to === null ? 100 : at(x.to + 1);
  const side = now < 6 ? 'left:0;transform:none' : now > 94 ? 'left:auto;right:0;transform:none' : `left:${now}%`;
  return `<div class="band" role="img" aria-label="${h(`${windowText(x)}. Nous sommes en ${year}.`)}"><span class="now" style="${side}">${year}</span><div class="${t.endless ? 'endless' : ''}">${t.parts.map(p => `<i class="${p.status}" style="flex:${p.years}"></i>`).join('')}</div><span class="pin" style="left:${now}%"></span>
    ${last >= 28 ? `<span style="left:0">${t.start}</span>` : ''}${x.from !== null && at(x.from) >= 13 && at(x.from) <= last - 28 ? `<span style="left:${at(x.from)}%">${x.from}</span>` : ''}${x.to !== null ? `<span style="right:${100 - last}%">${x.to}</span>` : ''}</div>`;
}
/** Accords pour la couleur de ce vin, avec leurs sources. S'il n'y en a pas, dit pourquoi. */
function meals(g: ReturnType<typeof findGuide>, w: Wine) {
  if (!g) return '<p>Non renseigné</p>';
  const { foods, sources, gap } = pairings(g, w.color), from = `${sources.length > 1 ? 'Sources' : 'Source'} : ${sources.map(s => `<a href="${h(s.url)}" target="_blank" rel="noopener noreferrer">${h(s.name)}</a>`).join(' ; ')}`;
  if (gap === 'color') return '<p>Précisez le type de vin pour voir ses accords.</p>';
  if (gap) return `<p>${gap === 'none' ? 'Non renseigné par la source.' : `Aucun accord vérifié pour ${w.color ? 'cette couleur' : 'ce vin'}.`}</p>${gap === 'source' ? `<p class="fine">Le guide ne dit pas quels plats vont avec ${w.color ? 'cette couleur' : 'chaque couleur'} : l’app préfère ne rien proposer. ${from}</p>` : ''}`;
  return `<ul class="foods">${foods.map(f => `<li>${FOODS[f]}</li>`).join('')}</ul><p class="fine">${sharedList(g, w.color) ? 'Accords donnés pour toutes les couleurs de l’appellation. ' : ''}${from}</p>`;
}
/** `slot` : la bouteille touchée dans l'armoire. C'est elle qui sort, sans autre question. */
function showWine(id: string, slot: string | null = null) {
  const w = cellar.wines.find(x => x.id === id); if (!w) return;
  const x = windowFor(w, year), g = findGuide(w.appellation), t = heat(w);
  const past = journal(cellar).filter(e => e.wineId === w.id);
  const src = g ? `<a href="${h(g.url)}" target="_blank" rel="noopener noreferrer">Source : Hachette Vins, ${h(g.name)}</a>` : '';
  const why = x.source === 'vous' ? 'Saisi par vous.' : x.source === 'guide' ? `Repère d’appellation. ${h(g!.note)} ${src}` : !g ? 'Cette appellation n’est pas dans le guide. Vous pouvez saisir vos propres dates.' : !w.color ? 'Précisez le type de vin pour obtenir un repère.' : !w.vintage && g.garde[w.color] ? 'Précisez le millésime pour obtenir un repère.' : `La source ne donne pas de garde pour ce type de vin. ${src}`;
  const d = sheet(`<div class="wall">${w.photo ? `<img class="photo" src="${h(w.photo)}" alt="Étiquette">` : ''}<h2>${h(title(w))}</h2><p>${dot(w.color)} ${h([w.appellation, w.vintage, w.color].filter(Boolean).join(' · '))}</p></div><div class="leaf">
    <section class="open ${x.status}"><h3>${ring(x.status)}${STATUS[x.status]}</h3>${x.status === 'inconnu' ? '' : `<p class="years">${h(windowText(x))}</p>${band(x, w.vintage)}`}<p class="fine">${why}</p></section>
    <section><h3>Avec quoi</h3>${meals(g, w)}${t ? `<p>Température de service : ${t}.</p>` : ''}</section>
    <section><h3>Bouteilles</h3><p>${w.qty} en cave, ${w.slots.length} rangée${w.slots.length > 1 ? 's' : ''}.${w.price ? ` Payé ${h(w.price)} €.` : ''}</p>${w.notes ? `<p>${h(w.notes)}</p>` : ''}<p class="fine">${w.origin === 'scan' ? 'Lu sur l’étiquette et confirmé par vous.' : 'Saisi par vous.'} ${w.lwin ? `LWIN ${h(w.lwin)}.` : ''}</p></section>
    ${past.length ? `<section class="past"><h3>Vos avis</h3>${past.map(e => entry(e, true)).join('')}</section>` : ''}
    ${w.qty ? `<div class="do">${slot ? `<p class="fine">Bouteille touchée : ${h(where(slot))}.</p>` : ''}<button class="primary" id="open">${slot || w.qty === 1 ? 'J’ai ouvert cette bouteille' : 'J’ai ouvert une bouteille'}</button></div>` : ''}
    <div class="actions"><div class="duo">${w.slots.length ? '<button id="where">Voir dans la cave</button><button id="move">Déplacer</button>' : ''}<button id="edit">Modifier</button></div><button id="del" class="danger">Supprimer</button></div></div>`, 'full wine');
  d.querySelectorAll<HTMLElement>('[data-note]').forEach(b => (b.onclick = () => { d.close(); note(b.dataset.note!); }));
  const on = (s: string, f: () => void) => d.querySelector(s)?.addEventListener('click', () => { d.close(); f(); });
  on('#open', () => { if (slot) void take(w, slot); else choose(w); });
  on('#where', () => { highlight = w.id; mark = null; view = 'cave'; list = false; render(); });
  on('#move', () => { w.slots = []; placing = w.id; view = 'cave'; list = false; void save(); render(); });
  on('#edit', () => edit(w, false));
  on('#del', async () => { if (!confirm(`Supprimer ${title(w)} et ses ${w.qty} bouteille(s) ?`)) return; cellar.wines = cellar.wines.filter(y => y !== w); await save(); if (user) await unshelveWine(user.uid, w.id); render(); });
}

async function fetchLwin() {
  const r = await fetch('./lwin.json').catch(() => null);
  if (!r?.ok) throw new Error('Téléchargement impossible. Vérifiez votre connexion et réessayez.');
  return r.text();
}
async function keepLwin(t: string) { const n = parseLwin(t).length; await saveLwin(t, n); lwinTotal = n; lwinReady = null; }

/** Contrôle de la cave : repère les fiches incomplètes, propose, et n'écrit rien sans validation. */
async function control() {
  const d = sheet('<h2>Contrôle de la cave</h2><div class="control"><p role="status">Préparation de la base de vins…</p></div>'), box = $('.control', d), found = new Map<string, Proposal[]>(), ticks = new Map<string, boolean>();
  const todo = () => stock().filter(w => missing(w).length), at = (id: string) => cellar.wines.find(w => w.id === id);
  /** Propositions encore utiles : la fiche a pu être remplie depuis. */
  const offers = (w: Wine) => (found.get(w.id) ?? []).filter(p => open(w, p));
  let base = await lwinIndex(), warn = '';
  const lacking = (w: Wine) => missing(w).filter(g => (g === 'appellation' || g === 'color') && !offers(w).some(p => p.field === g));
  async function search() {
    const l = todo(), say = (t: string) => { box.innerHTML = `<p role="status">${t}</p>`; }; warn = '';
    for (const [i, w] of l.entries()) {
      if (i % 5 === 0) { say(`Recherche dans la base de vins… ${i + 1} sur ${l.length}`); await new Promise(r => setTimeout(r)); if (!d.isConnected) return; }
      found.set(w.id, propose(w, base));
    }
    for (const w of stock()) if (!missing(w).length) found.set(w.id, respell(w, base));
    const ask = ai.key ? l.filter(w => lacking(w).length).map(w => ({ w, rows: candidates(w, base) })).filter(x => x.rows.length) : [];
    for (let i = 0; i < ask.length; i += 8) {
      say(`L’IA compare vos étiquettes à la base… ${Math.min(i + 8, ask.length)} sur ${ask.length}`); const part = ask.slice(i, i + 8);
      try {
        const ids = await pickRows(part.map(({ w, rows }) => ({ photo: w.photo, text: [w.producer, w.cuvee, w.appellation, w.vintage, w.color].filter(Boolean).join(', '), rows: rows.map(r => ({ id: r.id, text: `${r.name} (${lwinDetail(r)})` })) })), ai);
        part.forEach(({ w, rows }, k) => { const r = rows.find(x => x.id === ids[k]); if (r) found.set(w.id, recognized(w, r, base)); });
      } catch (e) { warn = `L’IA n’a pas pu tout regarder. ${(e as Error).message}`; break; }
      if (!d.isConnected) return;
    }
    draw();
  }
  const names = (w: Wine) => `<b>${h(title(w))}</b>${w.vintage ? ` <small>${w.vintage}</small>` : ''}`, thumb = (w: Wine) => (w.photo ? `<img src="${h(w.photo)}" alt="Étiquette">` : w.color ? dot(w.color) : '');
  const gaps = (l: string[]) => l.map(g => GAPS[g as keyof typeof GAPS]).join(', ');
  function draw(said = '', undo?: () => void) {
    const l = todo(), ready = stock().filter(w => offers(w).length), odd = ready.filter(w => !missing(w).length).length, rest = l.filter(w => !offers(w).length), blind = stock().filter(w => !missing(w).length && !findGuide(w.appellation)).length;
    for (const w of ready) if (!ticks.has(w.id)) ticks.set(w.id, offers(w).every(p => p.sure));
    box.innerHTML = `${said ? `<div class="notice" role="status"><p>${h(said)}</p>${undo ? '<button id="undo">Annuler</button>' : ''}</div>` : ''}${warn ? `<p class="notice" role="status">${h(warn)}</p>` : ''}
      <p>${l.length ? `${many(l.length, 'fiche incomplète', 'fiches incomplètes')} sur ${stock().length}.` : stock().length ? 'Toutes vos fiches sont complètes.' : 'Votre cave est vide.'}${odd ? ` ${many(odd, 'appellation semble mal écrite', 'appellations semblent mal écrites')}.` : ''}</p>
      ${l.length && !lwinTotal ? '<div class="notice"><p>La base de vins n’est pas chargée sur cet appareil. Sans elle, l’app trouve beaucoup moins de choses. Environ 5 Mo, de préférence en Wi-Fi.</p><button id="base">Charger LWIN</button></div>' : ''}
      ${ready.length ? `<section><h3>À valider</h3><p class="fine">Les fiches sûres sont déjà cochées. Pour les autres, comparez avec votre bouteille avant de cocher.</p>${ready.map(w => { const o = offers(w), left = missing(w).filter(g => !o.some(p => p.field === g)); return `<label class="pick gap"><input type="checkbox" data-tick="${h(w.id)}" ${ticks.get(w.id) ? 'checked' : ''}><span>${names(w)}${o.map(p => `<span>${p.field === 'color' ? 'Type' : 'Appellation'} : ${p.was ? `${h(p.was)} devient ` : ''}<strong>${h(p.value)}</strong><small>${p.sure ? 'Sûr, ' : 'À vérifier, '}${h(p.source)}</small></span>`).join('')}${left.length ? `<small>Il manquera encore : ${gaps(left)}.</small>` : ''}</span>${thumb(w)}</label>`; }).join('')}<button class="primary" id="valid"></button></section>` : ''}
      ${rest.length ? `<section><h3>Encore ${rest.length > 1 ? 'incomplètes' : 'incomplète'} : ${rest.length}</h3><p class="fine">L’app n’a rien trouvé de sûr. Le millésime se lit seulement sur la bouteille.</p>${rest.map(w => { const m = missing(w); return `<div class="gap"><div><span>${names(w)}<small>Il manque : ${gaps(m)}.</small></span>${thumb(w)}</div><div class="duo"><button data-fix="${h(w.id)}">Compléter</button>${ai.key ? `<label class="alt">Reprendre une photo<input type="file" accept="image/*" capture="environment" data-shot="${h(w.id)}"></label>` : ''}${m.includes('vintage') ? `<button data-nv="${h(w.id)}">Sans millésime</button>` : ''}${(w.producer || w.cuvee) && m.some(g => g !== 'vintage') ? `<a class="alt" href="https://www.google.com/search?q=${encodeURIComponent(['vin', w.producer, w.cuvee, w.appellation].filter(Boolean).join(' '))}" target="_blank" rel="noopener noreferrer">Chercher sur Google</a>` : ''}</div></div>`; }).join('')}</section>` : ''}
      ${blind ? `<p class="fine">${blind > 1 ? `${blind} fiches complètes n’ont` : '1 fiche complète n’a'} pas de repère de garde ni d’accords : l’appellation n’est pas dans le guide.</p>` : ''}`;
    const on = (s: string, f: (b: HTMLElement) => void) => box.querySelectorAll<HTMLElement>(s).forEach(b => (b.onclick = () => f(b)));
    const count = () => { const b = box.querySelector<HTMLButtonElement>('#valid'); if (!b) return; const n = ready.filter(w => ticks.get(w.id)).length; b.disabled = !n; b.textContent = n ? `Valider ${n > 1 ? `les ${n} fiches cochées` : 'la fiche cochée'}` : 'Cochez les fiches à valider'; };
    box.querySelectorAll<HTMLInputElement>('[data-tick]').forEach(i => (i.onchange = () => { ticks.set(i.dataset.tick!, i.checked); count(); })); count();
    on('#undo', async () => { undo!(); await save(); draw('Annulé. Vos fiches sont comme avant.'); });
    on('#base', async b => { (b as HTMLButtonElement).disabled = true; b.textContent = 'Téléchargement…'; try { await keepLwin(await fetchLwin()); base = await lwinIndex(); ticks.clear(); if (d.isConnected) await search(); } catch (e) { warn = (e as Error).message; draw(); } });
    on('#valid', async () => {
      const back: (() => void)[] = []; for (const { id } of ready) { const w = at(id); if (w && ticks.get(id)) back.push(apply(w, offers(w))); }
      await save(); const n = back.length, left = todo().length;
      draw(`${many(n, 'fiche corrigée', 'fiches corrigées')}. ${left ? `Attention, ${many(left, 'fiche reste incomplète', 'fiches restent incomplètes')}.` : 'Toutes vos fiches sont complètes.'}`, () => back.forEach(f => f()));
    });
    on('[data-nv]', async b => { const w = at(b.dataset.nv!); if (!w) return draw(); const old = w.notes; w.notes = [old, NO_VINTAGE].filter(Boolean).join('\n'); const now = w.notes; await save(); draw(`${title(w)} : « ${NO_VINTAGE} » est noté sur sa fiche.`, () => { if (w.notes === now) w.notes = old; }); });
    const fix = (w: Wine, fill: Partial<Wine> = {}) => edit(w, false, fill).addEventListener('close', () => { found.set(w.id, propose(w, base)); ticks.delete(w.id); setTimeout(() => d.isConnected && draw()); });
    on('[data-fix]', b => { const w = at(b.dataset.fix!); if (w) fix(w); });
    box.querySelectorAll<HTMLInputElement>('[data-shot]').forEach(i => (i.onchange = async () => {
      const w = at(i.dataset.shot!), file = i.files?.[0], b = i.parentElement!; if (!w || !file) return; b.firstChild!.textContent = 'Lecture…'; i.disabled = true;
      try {
        const x = await readLabel([await shrink(file, 1400)], ai), fill: Partial<Wine> = {}; if (!d.isConnected) return;
        for (const k of ['producer', 'cuvee', 'appellation', 'vintage', 'color'] as const) if (!w[k] && x[k]) Object.assign(fill, { [k]: x[k] });
        if (missing({ ...w, ...fill }).length < missing(w).length) { draw(); fix(w, fill); } else draw('Cette photo ne montre pas ce qui manque. Essayez l’autre côté de la bouteille.');
      } catch (e) { if (d.isConnected) draw((e as Error).message); }
    }));
    if (said) d.scrollTop = 0;
  }
  if (d.isConnected) await search();
}

function reglages() {
  $('main').innerHTML = `<div class="wall"><header><h1>Réglages</h1></header></div><div class="leaf">${accountSection()}
    <section><h2>Casiers</h2><div class="rows racks">${cellar.racks.map(r => `<button class="row" data-rack="${h(r.id)}">${ic('cave')}<span><b>${h(r.name)}</b><small>${r.cols} colonnes, ${r.rows} rangées, ${r.depth} en profondeur</small></span>${ic('fleche', 22, 2.2)}</button>`).join('')}</div><button id="addrack">Ajouter un casier</button></section>
    <section><h2>Contrôle de la cave</h2><p>${((n: number) => (!stock().length ? 'Votre cave est vide pour l’instant.' : n ? `${many(n, 'fiche incomplète', 'fiches incomplètes')} sur ${stock().length}.` : 'Toutes vos fiches sont complètes.'))(stock().filter(w => missing(w).length).length)}</p><button id="control">Contrôler ma cave</button><p class="fine">L’app repère les fiches où il manque le domaine, l’appellation, le millésime ou le type de vin, et les appellations mal écrites. Elle propose de quoi les remplir, et vous validez.${ai.key ? ' Pour reconnaître certains vins, leur fiche et leur photo sont envoyées à Gemini.' : ''}</p></section>
    <section><h2>Scan par IA</h2><label>Clé Gemini<input id="key" type="password" autocomplete="off" value="${h(ai.key)}"></label><label>Modèle<input id="model" list="models" value="${h(ai.model)}"><datalist id="models"></datalist></label><button id="test">Enregistrer et tester</button><p class="fine">${user ? 'En l’enregistrant ici, vous l’ajoutez à votre compte : elle vous suit sur tous vos appareils. Elle n’est jamais incluse dans la copie de secours.' : 'La clé reste sur cet appareil et n’est jamais incluse dans la sauvegarde.'} <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Créer une clé gratuite</a></p></section>
    <section><h2>${user ? 'Copie de secours' : 'Sauvegarde'}</h2><p>${user ? 'Facultatif : votre cave est déjà enregistrée dans votre compte.' : `${cellar.lastBackup ? `Dernière sauvegarde : ${h(cellar.lastBackup)}.` : 'Aucune sauvegarde pour l’instant.'} Le téléphone peut effacer les données locales, alors gardez une copie dans vos fichiers.`}</p><button id="export">${user ? 'Télécharger une copie' : 'Sauvegarder ma cave'}</button><label class="alt">Restaurer une sauvegarde<input id="import" type="file" accept=".json,application/json"></label></section>
    <section><h2>Base LWIN</h2><p>${lwinTotal ? `${lwinTotal.toLocaleString('fr')} vins chargés.` : 'Pas encore chargée. Le scan fonctionne sans elle, mais l’identité du vin n’est pas recoupée.'}</p><button id="getlw">${lwinTotal ? 'Recharger LWIN' : 'Charger LWIN'}</button><label class="alt">Utiliser mon propre fichier lwin.json<input id="lw" type="file" accept=".json,application/json"></label><p class="fine">LWIN, par Liv-ex, licence <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>. Modifié : colonnes réduites, spiritueux, coffrets et fiches supprimées retirés. Environ 5 Mo à télécharger, de préférence en Wi-Fi.</p></section>
    <section><h2>Appellations officielles</h2><p>${inao.length.toLocaleString('fr')} noms d’appellations de vin françaises, déjà dans l’app.</p><p class="fine">Source : <a href="https://www.data.gouv.fr/datasets/aires-et-produits-aoc-aop-et-igp/" target="_blank" rel="noopener noreferrer">INAO, liste de mars 2025</a>, Licence Ouverte 2.0. Complétée par le <a href="https://ec.europa.eu/agriculture/eambrosia/geographical-indications-register/" target="_blank" rel="noopener noreferrer">registre de l’Union européenne</a>, licence CC BY 4.0. Modifié : vins seulement, noms et couleurs regroupés.</p></section></div>`;
  bindAccount();
  document.querySelectorAll<HTMLElement>('[data-rack]').forEach(b => (b.onclick = () => rack(cellar.racks.find(r => r.id === b.dataset.rack)!)));
  $('#addrack').onclick = () => cellar.racks.length >= RACKS_MAX ? toast(`${RACKS_MAX} casiers au maximum.`) : rack({ id: newId(), name: `Casier ${String.fromCharCode(65 + cellar.racks.length)}`, cols: 6, rows: 5, depth: 1 }, true);
  $('#control').onclick = () => void control();
  $('#test').onclick = async () => {
    ai = { key: $<HTMLInputElement>('#key').value.trim(), model: $<HTMLInputElement>('#model').value.trim() }; await saveAi(ai, user?.uid); session?.saveAi(ai);
    if (!ai.key) return success('Clé effacée.');
    try { const m = await listModels(ai.key); $('#models').innerHTML = m.map(x => `<option>${h(x)}</option>`).join(''); if (m.includes(ai.model)) success('Clé valide, scan prêt.'); else toast(`Clé valide, mais modèle introuvable. Disponibles : ${m.slice(0, 4).join(', ')}`); } catch (e) { toast((e as Error).message); }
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
  read('#import', async t => { const c = parseBackup(t); if (!confirm(`Remplacer la cave actuelle par cette sauvegarde (${c.wines.length} vins) ?${cellar.tastings.length ? ' Les notes de votre carnet seront gardées.' : ''}`)) return; keepNotes(c, cellar.tastings); cellar = c; await save(); render(); success('Cave restaurée.'); });
  const useLwin = async (t: string) => { await keepLwin(t); if (view === 'reglages') render(); success('Base LWIN chargée.'); };
  read('#lw', useLwin);
  $<HTMLButtonElement>('#getlw').onclick = async e => {
    const b = e.currentTarget as HTMLButtonElement, label = b.textContent; b.disabled = true; b.textContent = 'Téléchargement…';
    try {
      await useLwin(await fetchLwin());
    } catch (er) { toast(er instanceof Error ? er.message : 'Chargement impossible.'); b.disabled = false; b.textContent = label; }
  };
}
/** Réglage d'un casier : l'armoire dessinée au-dessus change en même temps que les chiffres. */
function rack(r: Rack, isNew = false) {
  const n = (k: 'cols' | 'rows' | 'depth', t: string, max: number) => `<div class="step"><label for="r-${k}">${t}</label><button type="button" data-step="${k}:-1" aria-label="${t} : enlever">−</button><input id="r-${k}" name="${k}" type="number" inputmode="numeric" min="1" max="${Math.max(max, r[k])}" value="${r[k]}" required><button type="button" data-step="${k}:1" aria-label="${t} : ajouter">+</button></div>`;
  const d = sheet(`<div class="wall"><h2>${isNew ? 'Nouveau casier' : h(r.name)}</h2></div><div class="preview" aria-hidden="true"></div><div class="leaf"><p class="sum" role="status"></p><form>${n('cols', 'Bouteilles par rangée', 20)}${n('rows', 'Rangées', 20)}${n('depth', 'Bouteilles en profondeur', 3)}<label>Nom<input name="name" value="${h(r.name)}" required maxlength="40"></label><button class="primary">Enregistrer</button></form>${!isNew && cellar.racks.length > 1 ? '<button id="rm" class="danger">Supprimer ce casier</button>' : ''}</div>`, 'full tune');
  const form = $<HTMLFormElement>('form', d), field = (k: string) => form.elements.namedItem(k) as HTMLInputElement;
  const draft = (): Rack | null => (['cols', 'rows', 'depth'].every(k => field(k).value && field(k).checkValidity()) ? { id: r.id, name: field('name').value.trim() || r.name, cols: +field('cols').value, rows: +field('rows').value, depth: +field('depth').value } : null);
  let small: Cellar3D | null = null;
  try { small = new Cellar3D(() => {}); $('.preview', d).append(small.host); } catch { $('.preview', d).remove(); }
  d.addEventListener('close', () => small?.dispose());
  const look = () => {
    const x = draft(); if (!x) return;
    const c: Cellar = { ...cellar, racks: cellar.racks.map(y => ({ ...y })), wines: cellar.wines.map(w => ({ ...w, slots: [...w.slots] })) }, count = () => c.wines.reduce((a, w) => a + w.slots.length, 0), was = count();
    resizeRack(c, x); const out = was - count(), total = x.cols * x.rows * x.depth;
    $('.sum', d).innerHTML = `${many(total, 'place')}, ${many(layoutRack(x).bays.length, 'clayette')}.${out ? ` <b>${out > 1 ? `${out} bouteilles repasseront` : '1 bouteille repassera'} dans « À ranger ».</b>` : ''}`;
    small?.update({ ...c, racks: [x] }, { placing: false, layer: 0, highlight: null, focus: null, open: false });
  };
  form.addEventListener('input', look); look();
  d.querySelectorAll<HTMLElement>('[data-step]').forEach(b => (b.onclick = () => { const [k, by] = b.dataset.step!.split(':'), i = field(k!); i.value = String(Math.min(+i.max, Math.max(1, (+i.value || 1) + +by!))); look(); }));
  form.onsubmit = async e => { e.preventDefault(); const x = draft(); if (!x) return; resizeRack(cellar, x); if (focus || isNew) focus = cellar.racks.length > 1 ? x.id : null; await save(); d.close(); render(); };
  d.querySelector('#rm')?.addEventListener('click', async () => { resizeRack(cellar, { ...r, cols: 0 }); cellar.racks = cellar.racks.filter(x => x.id !== r.id); await save(); d.close(); render(); });
}

function accountSection() {
  if (!cloud) return '';
  if (!user) return '<section><h2>Compte</h2><p>Cette cave est seulement sur cet appareil.</p><button id="login" class="primary">Créer un compte ou se connecter</button></section>';
  return `<section><h2>Compte</h2><div class="account"><span>${ic('ok', 22, 2.4)}</span><div><b>${h(user.email)}</b><p id="sync" class="fine" role="status"></p></div></div>${user.emailVerified ? '' : '<div id="mail"><p class="notice">Votre adresse n’est pas encore vérifiée. Ouvrez le lien reçu par e-mail, en regardant aussi dans les indésirables. Une adresse juste vous permettra de retrouver votre cave si vous oubliez votre mot de passe.</p><button id="verify">Renvoyer l’e-mail de vérification</button></div>'}<div class="duo"><button id="logout">Se déconnecter</button><button id="leave" class="danger">Supprimer mon compte</button></div></section>`;
}
function bindAccount() {
  showSync();
  $('#login')?.addEventListener('click', async () => { await setFlag('sans-compte', ''); welcome(); });
  $('#verify')?.addEventListener('click', async e => {
    const b = e.target as HTMLButtonElement; b.disabled = true;
    try { await cloud!.sendCheck(); success(`E-mail envoyé à ${user!.email}. Regardez aussi les indésirables.`); } catch (er) { toast(cloud!.explain(er)); }
    b.disabled = false;
  });
  if (user && !user.emailVerified) cloud!.checked().then(ok => { if (ok) $('#mail')?.remove(); }).catch(() => { /* hors ligne : la demande reste affichée */ });
  $('#logout')?.addEventListener('click', async () => {
    if (!(await cloud!.allSent()) && !confirm('Des changements ne sont pas encore envoyés et seront perdus. Se déconnecter quand même ?')) return;
    const kept = (await loadHeld(user!.uid)).length;
    if (kept && !confirm(`${kept > 1 ? `${kept} notes du carnet sont seulement sur cet appareil et seront perdues` : 'Une note du carnet est seulement sur cet appareil et sera perdue'}. Pour ne rien perdre, annulez, puis touchez « Télécharger une copie » dans les réglages. Se déconnecter quand même ?`)) return;
    const uid = user!.uid; session?.stop();
    try { await leave(uid, await cloud!.logOut()); } catch (e) { toast(cloud!.explain(e)); await enter(user!); }
  });
  $('#leave')?.addEventListener('click', () => {
    const d = sheet(`<h2>Supprimer votre compte ?</h2><p>Votre cave, vos photos, votre historique, votre carnet et votre clé Gemini seront effacés définitivement, sur tous vos appareils.</p><form><label>Mot de passe<input name="pw" type="password" autocomplete="current-password" required></label><p class="error" role="alert"></p><button class="primary">Supprimer définitivement</button></form>`);
    $('form', d).onsubmit = async e => {
      e.preventDefault(); const b = $<HTMLButtonElement>('form button', d), uid = user!.uid; b.disabled = true;
      try { await leave(uid, await cloud!.removeAccount($<HTMLInputElement>('[name=pw]', d).value)); }
      catch (er) { $('.error', d).textContent = cloud!.explain(er); b.disabled = false; }
    };
  });
}

const clearLocal = async (uid: string) => { await forgetAi(uid); await forgetHeld(uid); await dropShelved(uid); };
/** Efface de l'appareil tout ce qui appartient au compte. */
async function leave(uid: string, wiped: boolean) {
  session?.stop(); cellar = emptyCellar(); await clearLocal(uid);
  if (!wiped) alert('La copie de votre cave n’a pas encore pu être effacée de cet appareil. Fermez les autres onglets de Casier, puis rouvrez l’app : l’effacement se terminera tout seul.');
  location.reload();
}
/** Écran d'accueil : créer un compte, se connecter, ou continuer sans compte. */
function welcome(mode: 'creer' | 'entrer' = 'creer', email = '') {
  scene?.dispose(); scene = null; const make = mode === 'creer';
  app.innerHTML = `<main class="welcome"><div class="wall"><header><img src="./icon-192.png" alt="" width="64" height="64"><h1>${make ? 'Votre cave, sur tous vos appareils' : 'Retrouver votre cave'}</h1><p>${make ? 'Avec un compte, chaque bouteille est enregistrée automatiquement.' : 'Connectez-vous avec l’e-mail de votre compte.'}</p></header></div>
    <div class="leaf"><form><label>E-mail<input name="email" type="email" autocomplete="username" autocapitalize="none" required value="${h(email)}"></label>
    <label>Mot de passe<input name="pw" type="password" autocomplete="${make ? 'new-password' : 'current-password'}" required minlength="${make ? 8 : 1}">${make ? '<small>8 caractères au minimum.</small>' : ''}</label>
    <p class="error" role="alert"></p><button class="primary">${make ? 'Créer mon compte' : 'Me connecter'}</button></form>
    <button id="swap">${make ? 'J’ai déjà un compte' : 'Créer un compte'}</button>${make ? '' : '<button id="forgot" class="quiet">Mot de passe oublié</button>'}<button id="alone" class="quiet">Continuer sans compte</button>
    ${make ? '<p class="fine">Votre e-mail, votre cave et votre clé Gemini, si vous en ajoutez une, sont enregistrés chez Google Firebase. Les autres utilisateurs n’y ont pas accès, mais la personne qui gère Casier peut techniquement les consulter. Vous pouvez supprimer votre compte à tout moment dans les réglages.</p>' : ''}</div></main>`;
  const mail = $<HTMLInputElement>('[name=email]'), err = $('.error');
  $('#swap').onclick = () => welcome(make ? 'entrer' : 'creer', mail.value);
  $('#alone').onclick = async () => { await setFlag('sans-compte', '1'); cellar = await loadCellar(); ai = await loadAi(); view = 'cave'; render(); };
  $('#forgot')?.addEventListener('click', async () => {
    if (!mail.value || !mail.checkValidity()) { err.textContent = 'Indiquez d’abord votre e-mail.'; mail.focus(); return; }
    try { await cloud!.resetPassword(mail.value); toast('Si un compte existe avec cet e-mail, un lien vient d’être envoyé. Regardez aussi les indésirables.'); } catch (e) { err.textContent = cloud!.explain(e); }
  });
  $('form').onsubmit = async e => {
    e.preventDefault(); const b = $<HTMLButtonElement>('form button'), pw = $<HTMLInputElement>('[name=pw]').value;
    if (make && pw.length < 8) { err.textContent = 'Choisissez un mot de passe d’au moins 8 caractères.'; return; }
    b.disabled = true; err.textContent = '';
    try { await enter(await (make ? cloud!.signUp(mail.value, pw) : cloud!.signIn(mail.value, pw))); }
    catch (er) { err.textContent = cloud!.explain(er); b.disabled = false; }
  };
}
async function enter(u: User) {
  user = u; cellar = emptyCellar(); ai = await loadAi(u.uid); view = 'cave';
  app.innerHTML = '<main class="wait"><div class="wall"><header><h1>Chargement de votre cave…</h1><p>La première fois sur un appareil, une connexion à Internet est nécessaire.</p></header></div></main>';
  cloud!.watch(u.uid, async () => { session?.stop(); cellar = emptyCellar(); await clearLocal(u.uid); location.reload(); });
  session = await cloud!.connect(u.uid, () => cellar, { ready: () => { render(); void offerLocal(u.uid).then(() => offerKey(u.uid)); void settleTransfer(u.uid); }, ai: a => void receiveAi(u.uid, a), change: () => { stale = true; refresh(); }, state: showSync, error: toast });
}
/** Une clé saisie quand elle restait sur l'appareil ne part dans le compte qu'avec l'accord de l'utilisateur. */
let keyUnsent = false;
async function offerKey(uid: string) {
  const flag = `cle-${uid}`; if (!keyUnsent || !ai.key || document.querySelector('dialog') || (await getFlag(flag))) return;
  keyUnsent = false;
  const d = sheet('<h2>Ajouter votre clé Gemini à votre compte ?</h2><p>Elle est pour l’instant sur cet appareil seulement. Dans votre compte, elle vous suivra sur tous vos appareils.</p><p class="fine">Elle sera enregistrée chez Google Firebase. Les autres utilisateurs n’y ont pas accès, mais la personne qui gère Casier peut techniquement la consulter.</p><div class="actions"><button class="primary" id="yes">Ajouter à mon compte</button><button id="no">Garder sur cet appareil</button></div>');
  $('#yes', d).onclick = () => { session?.saveAi(ai); d.close(); success('Clé ajoutée à votre compte.'); };
  $('#no', d).onclick = async () => { await setFlag(flag, 'non'); d.close(); };
}
/** La clé du compte prime. */
async function receiveAi(uid: string, a: AiSettings | null) {
  if (!a) { keyUnsent = true; if (session!.state() !== 'chargement') void offerKey(uid); return; }
  keyUnsent = false;
  if (a.key === ai.key && a.model === ai.model) return;
  ai = a; await saveAi(a, uid); if (session!.state() !== 'chargement') { stale = true; refresh(); }
}
/** Supprime la copie mise de côté, une fois tous ses vins confirmés par le serveur. */
async function settleTransfer(uid: string) {
  const old = await shelved(uid); if (!old) return;
  try { if (await cloud!.received(uid, old.cellar.wines.map(w => w.id))) await dropShelved(uid); } catch { /* hors ligne : nouvel essai au prochain démarrage */ }
}
/** Une cave créée sans compte existe sur cet appareil : proposer de l'ajouter, une seule fois par compte. */
async function offerLocal(uid: string) {
  const local = await loadCellar(), n = local.wines.reduce((a, w) => a + w.qty, 0), flag = `transfert-${uid}`;
  const hasKey = !!(await loadAi()).key && !ai.key;
  if ((!local.wines.length && !hasKey) || (await getFlag(flag))) return;
  const d = sheet(`<h2>${local.wines.length ? 'Ajouter la cave de cet appareil ?' : 'Utiliser la clé Gemini de cet appareil ?'}</h2>${local.wines.length ? `<p>${n} bouteille${n > 1 ? 's' : ''} enregistrée${n > 1 ? 's' : ''} ici avant la création du compte. ${cellar.wines.length ? 'Elles arriveront dans « À ranger », car ce compte contient déjà des vins.' : 'Leurs emplacements seront conservés.'}</p>` : ''}${hasKey ? '<p>La clé Gemini saisie ici sera ajoutée à votre compte et vous suivra sur tous vos appareils.</p>' : ''}<p class="fine">N’acceptez que si cet appareil est le vôtre.</p><div class="actions"><button class="primary" id="yes">Ajouter à mon compte</button><button id="no">Ne pas ajouter</button></div>`);
  $('#yes', d).onclick = async () => {
    if (hasKey) { await moveAi(uid); ai = await loadAi(uid); session?.saveAi(ai); }
    if (local.wines.length) { adopt(cellar, structuredClone(local)); await shelveCellar(uid, local); await save(); void settleTransfer(uid); }
    d.close(); render(); success('C’est ajouté à votre compte.');
  };
  $('#no', d).onclick = async () => { await setFlag(flag, 'non'); d.close(); };
}

void navigator.storage?.persist?.();
document.addEventListener('focusout', () => setTimeout(refresh));
const begin = cloud ? await cloud.start(clearLocal) : null;
if (begin?.user && !begin.clean) {
  app.innerHTML = '<main class="welcome"><div class="wall"><h1>Encore un onglet ouvert</h1><p>La cave du compte précédent n’est pas encore effacée de cet appareil. Fermez les autres onglets de Casier, puis réessayez.</p></div><div class="leaf"><button class="primary" id="again">Réessayer</button></div></main>';
  $('#again').onclick = () => location.reload();
} else if (begin?.user) await enter(begin.user);
else if (cloud && !(await getFlag('sans-compte'))) welcome();
else { cellar = await loadCellar(); render(); }
