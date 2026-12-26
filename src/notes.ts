import { ensureIds } from './sync';
import { FOODS } from './logic';
import type { Cellar, Tasting } from './types';

/** Carnet de dégustation : une note facultative par bouteille ouverte. */
/** `served` : plat choisi dans « Ce soir » quand la bouteille est sortie, ou vide. */
export interface Entry { id: string; wineId: string; title: string; date: string; served: string; note: Tasting | null }
export type Draft = Pick<Tasting, 'stars' | 'text' | 'photo' | 'again' | 'food' | 'dish'>;
export const TEXT_MAX = 2000, DISH_MAX = 200;

/** Bouteilles ouvertes, la plus récente d'abord. Une note dont la sortie a disparu de l'historique reste visible. */
export function journal(c: Cellar): Entry[] {
  ensureIds(c);
  const notes = new Map(c.tastings.map(t => [t.id, t])), known = new Set(c.opened.map(o => o.id));
  const all: Entry[] = c.opened.map(o => ({ id: o.id!, wineId: o.wineId, title: o.title, date: o.date, served: Object.hasOwn(FOODS, o.note) ? o.note : '', note: notes.get(o.id!) ?? null }));
  for (const t of c.tastings) if (!known.has(t.id)) all.push({ id: t.id, wineId: t.wineId, title: t.title, date: t.date, served: '', note: t });
  return all.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}
/** Vins à racheter : pour chaque vin, la réponse donnée pour la bouteille ouverte le plus récemment compte. */
export function rebuy(c: Cellar): Entry[] {
  const seen = new Set<string>();
  return journal(c).filter(e => { if (e.note?.again == null || seen.has(e.wineId)) return false; seen.add(e.wineId); return e.note.again; });
}
export const isBlank = (d: Draft) => !d.stars && !d.text.trim() && !d.photo && d.again === null && !d.food && !d.dish?.trim();
/** Remplace le contenu d'une note. Un plat effacé doit disparaître, pas rester de l'ancienne version. Une note en attente d'envoi peut être remplacée par elle-même : ne rien effacer. */
export function replaceNote(old: Tasting, t: Tasting): Tasting { if (old === t) return old; delete old.food; delete old.dish; return Object.assign(old, t); }
/** Enregistre ou remplace la note d'une bouteille ouverte. Renvoie faux si elle n'existe plus. */
export function setNote(c: Cellar, id: string, d: Draft, now = Date.now()): boolean {
  const e = journal(c).find(x => x.id === id); if (!e) return false;
  const t: Tasting = { id, wineId: e.wineId, title: e.title, date: e.date, stars: d.stars, text: d.text, photo: d.photo, again: d.again, at: Math.max(now, (e.note?.at ?? 0) + 1) };
  if (d.food) t.food = d.food; if (d.dish) t.dish = d.dish;
  if (e.note) replaceNote(e.note, t); else c.tastings.push(t);
  return true;
}
/** Reprend les notes `from` absentes de la cave `c`, ou plus récentes. */
export function keepNotes(c: Cellar, from: Tasting[]): void {
  const all = new Map(c.tastings.map(t => [t.id, t]));
  for (const t of from) if (!all.has(t.id) || all.get(t.id)!.at < t.at) all.set(t.id, t);
  c.tastings = [...all.values()];
}
export function removeNote(c: Cellar, id: string): void { c.tastings = c.tastings.filter(t => t.id !== id); }
