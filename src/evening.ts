import { URGENCY, pairings, windowFor, type Window } from './logic';
import type { Cellar, Color, Tasting, Wine } from './types';

/** « Ce soir » : quelle bouteille ouvrir. Tout vient de la garde, des accords du guide et du carnet ; rien n'est deviné. Voir docs/ce-soir.md. */

export interface Filters { color: Color | ''; level: '' | 'simple' | 'belle'; /** Prix payé, en euros, à partir duquel c'est une belle occasion. */ limit: number }
export const noFilter: Filters = { color: '', level: '', limit: 20 };
/** Prix saisi à la main, ou `null` si ce n'est pas un nombre. */
export function priceOf(s: string): number | null { const n = parseFloat(s.replace(/[\s€]/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; }

/** `guide` : accord écrit dans la source, pour la couleur de ce vin. `liked` : le même plat vous avait plu avec ce vin. `last` : votre dernier avis sur ce vin. */
export interface Choice { w: Wine; x: Window; guide: boolean; liked: Tasting | null; last: Tasting | null }
const good = (t: Tasting) => t.again !== false && (t.stars >= 4 || t.again === true);
const bad = (t: Tasting) => t.again === false || (t.stars > 0 && t.stars <= 2);
const past = (c: Cellar, id: string) => c.tastings.filter(t => t.wineId === id).sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
const suits = (w: Wine, x: Window, notes: Tasting[], food: string) => ({ guide: !!food && !!x.entry && pairings(x.entry, w.color).foods.includes(food), liked: (food && notes.find(t => t.food === food && good(t))) || null });

/** Vins en cave, du plus au moins indiqué : urgence, puis votre avis, puis fin de période. Avec un plat, seulement ceux qui vont avec. */
export function choices(c: Cellar, year: number, food: string, f: Filters = noFilter): Choice[] {
  const mood = (p: Choice) => (p.liked ? 0 : !p.last ? 2 : good(p.last) ? 1 : bad(p.last) ? 3 : 2);
  const due = ({ x }: Choice) => (x.young ? 0 : x.status === 'garder' ? x.from! : x.to ?? 9999);
  const fits = (w: Wine) => { const n = priceOf(w.price); return (!f.color || w.color === f.color) && (!f.level || (n !== null && (f.level === 'belle') === n >= f.limit)); };
  return c.wines.filter(w => w.qty > 0 && fits(w)).map(w => { const x = windowFor(w, year), notes = past(c, w.id); return { w, x, ...suits(w, x, notes, food), last: notes[0] ?? null }; })
    .filter(p => !food || p.guide || p.liked)
    .sort((a, b) => URGENCY.indexOf(a.x.status) - URGENCY.indexOf(b.x.status) || mood(a) - mood(b) || due(a) - due(b));
}
/** Vins sans aucun accord connu (absents du guide, ou source muette pour leur couleur), que rien ne permet donc de proposer pour ce plat. */
export const outside = (c: Cellar, food: string) => (food ? c.wines.filter(w => { const x = windowFor(w, 0); return w.qty > 0 && !(x.entry && pairings(x.entry, w.color).foods.length) && !suits(w, x, past(c, w.id), food).liked; }).length : 0);
/** Prête à boire, d'après la garde. */
export const ready = (p: Choice) => p.x.status === 'vite' || p.x.status === 'boire';
const open = (p: Choice) => p.x.status !== 'garder';
/** Trois idées, jamais un vin à garder. Sans plat, une par couleur d'abord, parmi les bouteilles prêtes. */
export function suggest(all: Choice[], food: string): Choice[] {
  const l = all.filter(open), seen = new Set<Color | null>(), first = food ? [] : l.filter(p => ready(p) && !seen.has(p.w.color) && seen.add(p.w.color));
  return [...first, ...l.filter(p => !first.includes(p))].slice(0, 3);
}

// --- Repas complet ---
export type Stage = 'entree' | 'plat' | 'fromage' | 'dessert';
export type Meal = Record<Stage, string>;
export const STAGES: Record<Stage, { name: string; foods: string[] }> = {
  entree: { name: 'Entrée', foods: ['charcuterie', 'foie-gras', 'fruits-de-mer', 'poisson', 'champignons'] },
  plat: { name: 'Plat', foods: ['boeuf', 'agneau', 'porc', 'volaille', 'viande-blanche', 'gibier', 'plats-mijotes', 'grillades', 'poisson', 'fruits-de-mer', 'champignons', 'cuisine-epicee'] },
  fromage: { name: 'Fromage', foods: ['fromage'] }, dessert: { name: 'Dessert', foods: ['dessert'] },
};
export const ORDER = Object.keys(STAGES) as Stage[];
/** Une bouteille par étape. L'étape qui a le moins de choix est servie d'abord ; un vin ne revient que s'il n'y en a pas d'autre. `turn` : nombre de fois où une autre idée a été demandée. */
export function course(c: Cellar, year: number, meal: Meal, turn: Partial<Record<Stage, number>> = {}, f: Filters = noFilter): Partial<Record<Stage, { pick: Choice | null; count: number }>> {
  const used = new Set<string>(), out: ReturnType<typeof course> = {};
  const lists = ORDER.filter(s => meal[s]).map(s => ({ s, l: choices(c, year, meal[s], f).filter(open) })).sort((a, b) => a.l.length - b.l.length);
  for (const { s, l } of lists) {
    const free = l.filter(p => !used.has(p.w.id)), from = free.length ? free : l, pick = from[(turn[s] ?? 0) % from.length] ?? null;
    if (pick) used.add(pick.w.id); out[s] = { pick, count: from.length };
  }
  return out;
}
/** Une seule bouteille pour tout le repas : les trois premières de celles qui vont avec le plus d'étapes. */
export function forAll(c: Cellar, year: number, meal: Meal, f: Filters = noFilter): { best: number; list: { pick: Choice; fits: Stage[] }[] } {
  const on = ORDER.filter(s => meal[s]);
  const all = choices(c, year, '', f).filter(open).map(pick => { const notes = past(c, pick.w.id); return { pick, fits: on.filter(s => { const m = suits(pick.w, pick.x, notes, meal[s]); return m.guide || m.liked; }) }; });
  const best = Math.max(0, ...all.map(x => x.fits.length));
  return { best, list: best ? all.filter(x => x.fits.length === best).slice(0, 3) : [] };
}
