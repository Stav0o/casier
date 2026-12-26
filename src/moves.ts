import { cleanAppellation, norm, slotKey, title } from './logic';
import { removeNote } from './notes';
import { openedId } from './sync';
import type { Cellar, Rack, Wine } from './types';

/** Entrées et sorties : ranger plusieurs bouteilles, retrouver un vin déjà en cave, sortir une bouteille et annuler. */

// --- Ranger ---
interface Cell { slot: string; row: number; i: number }
/** Places libres d'un rang de bouteilles, dans le sens de lecture. */
function freeCells(r: Rack, depth: number, taken: ReadonlySet<string>): Cell[] {
  const out: Cell[] = [];
  for (let row = 0; row < r.rows; row++) for (let col = 0; col < r.cols; col++) { const slot = slotKey(r.id, col, row, depth); if (!taken.has(slot)) out.push({ slot, row, i: row * r.cols + col }); }
  return out;
}
/** Suite de `n` places libres qui se touchent, sur le moins de rangées possible. */
function run(cells: Cell[], n: number): Cell[] | null {
  let best: Cell[] | null = null, least = Infinity;
  for (let k = 0; k + n <= cells.length; k++) {
    const a = cells[k]!, b = cells[k + n - 1]!;
    if (b.i - a.i === n - 1 && b.row - a.row < least) { least = b.row - a.row; best = cells.slice(k, k + n); }
  }
  return best;
}
/** Choisit jusqu'à `n` places libres : à la suite de `after` si elle est donnée, sinon côte à côte si possible, sinon les premières libres.
 *  `racks` et `depth` : casiers et rang affichés, servis en premier. */
export function plan(c: Cellar, n: number, o: { racks?: Rack[]; depth?: number; after?: string | null } = {}): string[] {
  const taken = new Set(c.wines.flatMap(w => w.slots)), near = o.racks ?? c.racks;
  const layers = (racks: Rack[]) => racks.flatMap(r => { const d = Math.min(o.depth ?? 0, r.depth - 1); return [d, ...Array.from({ length: r.depth }, (_, i) => i).filter(i => i !== d)].map(depth => ({ id: r.id, depth, cells: freeCells(r, depth, taken) })); });
  const mine = layers(near), all = [...mine, ...layers(c.racks.filter(r => !near.includes(r)))];
  const list = (ls: typeof all) => ls.flatMap(l => l.cells.map(x => x.slot));
  if (o.after) {
    const [id, col, row, d] = o.after.split(':'), r = c.racks.find(x => x.id === id), here = all.find(l => l.id === id && l.depth === +d!);
    if (r && here) {
      const from = +row! * r.cols + +col!, next = here.cells.filter(x => x.i > from), back = here.cells.filter(x => x.i < from).reverse();
      return [...next, ...back].map(x => x.slot).concat(list(all.filter(l => l !== here))).slice(0, n);
    }
  }
  for (const group of [mine, all]) {
    for (const l of group) { const s = run(l.cells, n); if (s) return s.map(x => x.slot); }
    const s = list(group); if (s.length >= n) return s.slice(0, n);
  }
  return list(all);
}
/** Range toutes les bouteilles en attente d'un vin, tant qu'il y a de la place. Renvoie les places prises. */
export function placeAll(c: Cellar, id: string, o: Parameters<typeof plan>[2] = {}): string[] {
  const w = c.wines.find(x => x.id === id), n = w ? w.qty - w.slots.length : 0; if (!w || n < 1) return [];
  const slots = plan(c, n, o); w.slots.push(...slots); return slots;
}
export function unplace(c: Cellar, id: string, slots: string[]): void {
  const w = c.wines.find(x => x.id === id), gone = new Set(slots); if (w) w.slots = w.slots.filter(s => !gone.has(s));
}
/** Places regroupées par rangée, triées par casier, rang de profondeur, rangée puis colonne. */
export function groupSlots(slots: string[], racks: Rack[] = []): { rack: string; depth: number; row: number; cols: number[] }[] {
  const out = new Map<string, { rack: string; depth: number; row: number; cols: number[] }>();
  for (const s of slots) {
    const [rack, col, row, depth] = s.split(':'), k = `${rack}:${depth}:${row}`, g = out.get(k) ?? { rack: rack!, depth: +depth!, row: +row!, cols: [] };
    g.cols.push(+col!); out.set(k, g);
  }
  const pos = (id: string) => racks.findIndex(r => r.id === id);
  return [...out.values()].map(g => ({ ...g, cols: g.cols.sort((a, b) => a - b) })).sort((a, b) => pos(a.rack) - pos(b.rack) || a.depth - b.depth || a.row - b.row);
}

// --- Vin déjà en cave ---
/** Contenance en millilitres, si elle est écrite en clair. Les autres noms de formats se comparent tels quels. */
function volume(s: string): string {
  const m = s.toLowerCase().match(/(\d+(?:[.,]\d+)?)\s*(ml|cl|dl|l)\b/), n = norm(s);
  if (m) return `${Math.round(+m[1]!.replace(',', '.') * { ml: 1, cl: 10, dl: 100, l: 1000 }[m[2] as 'ml'])}`;
  return n === 'magnum' ? '1500' : n;
}
/** Fiches du même vin, celles encore en cave d'abord. C'est toujours l'utilisateur qui décide ensuite. */
export function findSame(c: Cellar, n: Wine): Wine[] {
  const key = (w: Wine) => [norm(w.producer), norm(w.cuvee), cleanAppellation(w.appellation), w.vintage ?? '', w.color ?? ''].join('|'), k = key(n);
  return c.wines.filter(w => w.id !== n.id && key(w) === k && (!w.format || !n.format || volume(w.format) === volume(n.format)) && w.qty + n.qty <= 999)
    .sort((a, b) => +(b.qty > 0) - +(a.qty > 0));
}
const amount = (s: string) => { const x = s.replace(/[\s€]/g, '').replace(',', '.'); return x && !Number.isNaN(+x) ? String(+x) : norm(s); };
/** Ce que les deux fiches disent différemment, et qu'il faut donc demander. */
export const conflicts = (a: Wine, n: Wine) => ({
  price: !!a.price && !!n.price && amount(a.price) !== amount(n.price),
  dates: (a.from !== null || a.to !== null) && (n.from !== null || n.to !== null) && (a.from !== n.from || a.to !== n.to),
});
/** Ajoute les bouteilles de `n` à la fiche `a` : ce qui manque est complété, rien n'est effacé, sauf prix ou dates si `take` le demande. */
export function mergeInto(a: Wine, n: Wine, take: { price?: boolean; dates?: boolean }): void {
  a.qty += n.qty;
  if (!a.price || take.price) a.price = n.price || a.price;
  if ((a.from === null && a.to === null) || take.dates) { a.from = n.from; a.to = n.to; }
  for (const k of ['photo', 'alcohol', 'format', 'lwin'] as const) a[k] ||= n[k];
  if (n.notes && !a.notes.includes(n.notes)) { const both = a.notes ? `${a.notes}\n${n.notes}` : n.notes; if (both.length <= 5000) a.notes = both; }
}

// --- Sortir et annuler ---
/** De quoi annuler une sortie. `slot` : place quittée, ou `null` si la bouteille n'était pas rangée. */
export interface Exit { openedId: string; wineId: string; slot: string | null; index: number }
/** Sort la bouteille rangée à `slot`, ou une bouteille non rangée si `slot` est `null`. Renvoie `null`, sans rien changer, si elle n'est plus là. */
export function openBottle(c: Cellar, id: string, date: string, slot: string | null, note = ''): Exit | null {
  const w = c.wines.find(x => x.id === id), index = w && slot !== null ? w.slots.indexOf(slot) : -1;
  if (!w || w.qty < 1 || (slot === null ? w.slots.length >= w.qty : index < 0)) return null;
  if (index >= 0) w.slots.splice(index, 1);
  w.qty--;
  const o = { id: openedId(), wineId: id, title: `${title(w)}${w.vintage ? ' ' + w.vintage : ''}`, date, note };
  c.opened.unshift(o);
  return { openedId: o.id, wineId: id, slot, index };
}
/** Annule une sortie et retire sa note, en partant de l'état actuel, pour garder ce qu'un autre appareil a changé entre-temps. */
export function putBack(c: Cellar, x: Exit): 'ok' | 'a-ranger' | 'deja' | 'supprime' {
  const w = c.wines.find(y => y.id === x.wineId), i = c.opened.findIndex(o => o.id === x.openedId);
  if (i < 0) return 'deja';
  if (!w) return 'supprime';
  c.opened.splice(i, 1); removeNote(c, x.openedId); w.qty++;
  if (x.slot === null) return 'ok';
  const [id, col, row, d] = x.slot.split(':'), r = c.racks.find(y => y.id === id);
  if (!r || +col! >= r.cols || +row! >= r.rows || +d! >= r.depth || c.wines.some(y => y.slots.includes(x.slot!))) return 'a-ranger';
  w.slots.splice(x.index, 0, x.slot); return 'ok';
}
