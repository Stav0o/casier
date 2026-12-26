import guideData from './guide.json';
import type { Cellar, Color, LwinRow, Rack, Wine } from './types';

export type Garde = [number, number | null] | 'jeune';
export interface GuideEntry {
  name: string; url: string; garde: Partial<Record<Color, Garde>>;
  temp: Partial<Record<string, [number, number]>>; foods: string[]; note: string;
  /** Accords d'une source qui nomme la couleur. Ils passent avant `foods`, donnés pour toute l'appellation. */
  colors?: Partial<Record<Color, string[]>>; sources?: Source[];
  /** La fiche mélange les couleurs sans dire laquelle : ses plats ne sont pas repris. */
  split?: boolean;
}
export interface Source { name: string; url: string }
export const guide = guideData as unknown as GuideEntry[];

/** Sans prototype : un plat inconnu, même nommé « constructor », donne `undefined`. */
export const FOODS: Record<string, string> = Object.assign(Object.create(null), {
  boeuf: 'Bœuf et viandes rouges', agneau: 'Agneau', porc: 'Porc et jambon', volaille: 'Volaille',
  'viande-blanche': 'Veau et viandes blanches', gibier: 'Gibier', 'plats-mijotes': 'Plats mijotés',
  grillades: 'Grillades', poisson: 'Poisson', 'fruits-de-mer': 'Fruits de mer', charcuterie: 'Charcuterie',
  'foie-gras': 'Foie gras', champignons: 'Champignons et truffe', fromage: 'Fromage', dessert: 'Desserts',
  'cuisine-epicee': 'Cuisine épicée', aperitif: 'Apéritif',
});

export const norm = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe')
    .replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte').replace(/[^a-z0-9]+/g, ' ').trim();

export const cleanAppellation = (s: string) =>
  norm(s).replace(/\b(appellation|origine|protegee|controlee|aoc|aop|igp|indication geographique|d)\b/g, ' ')
    .replace(/\b1er cru\b/g, 'premier cru').replace(/\s+/g, ' ').trim();
const byName = new Map(guide.map(g => [cleanAppellation(g.name), g]));

/** Correspondance exacte seulement : une appellation voisine n'est jamais devinée.
 *  Un premier cru prend sa propre fiche si elle existe, sinon celle de son appellation. */
export function findGuide(appellation: string): GuideEntry | null {
  const a = cleanAppellation(appellation);
  return byName.get(a) ?? byName.get(a.replace(/\b(premier cru)\b.*$/, '$1')) ?? byName.get(a.replace(/\s*\bpremier cru\b.*$/, '')) ?? null;
}

export type Status = 'garder' | 'boire' | 'vite' | 'depasse' | 'inconnu';
export const STATUS: Record<Status, string> = {
  garder: 'À garder', boire: 'À boire', vite: 'À boire vite', depasse: 'Repère dépassé', inconnu: 'Non renseigné',
};
export interface Window {
  status: Status; from: number | null; to: number | null; source: 'vous' | 'guide' | null; entry: GuideEntry | null; young: boolean;
}
function statusFor(from: number | null, to: number | null, year: number): Status {
  if (from !== null && year < from) return 'garder';
  if (to !== null && year > to) return 'depasse';
  if (to !== null && year >= to - 1 && from !== to) return 'vite';
  return 'boire';
}
export function windowFor(w: Pick<Wine, 'appellation' | 'vintage' | 'color' | 'from' | 'to'>, year: number): Window {
  const entry = findGuide(w.appellation);
  if (w.from !== null || w.to !== null)
    return { status: statusFor(w.from, w.to, year), from: w.from, to: w.to, source: 'vous', entry, young: false };
  const none: Window = { status: 'inconnu', from: null, to: null, source: null, entry, young: false };
  const g = entry && w.color ? entry.garde[w.color] : undefined;
  if (!g) return none;
  if (g === 'jeune') return { status: 'boire', from: null, to: null, source: 'guide', entry, young: true };
  if (!w.vintage) return none;
  const from = w.vintage + g[0], to = g[1] === null ? null : w.vintage + g[1];
  return { status: statusFor(from, to, year), from, to, source: 'guide', entry, young: false };
}
export function windowText(x: Window): string {
  if (x.young) return 'À boire jeune';
  if (x.from !== null && x.to !== null) return `${x.from} à ${x.to}`;
  if (x.from !== null) return `À partir de ${x.from}`;
  if (x.to !== null) return `Jusqu’en ${x.to}`;
  return 'Non renseigné';
}
/** Années à dessiner sur la fiche, regroupées par état avec la même règle que le reste de l'app. `null` : rien à dessiner sans l'inventer. */
export function timeline(x: Window, vintage: number | null, year: number): { start: number; end: number; endless: boolean; parts: { status: Status; years: number }[] } | null {
  if (x.from === null && x.to === null) return null;
  const known = [x.from, x.to, year].filter(n => n !== null), endless = x.to === null;
  const start = Math.min(vintage ?? year, ...known), end = Math.max(...known) + (endless ? 5 : 0), parts: { status: Status; years: number }[] = [];
  if (end - start > 1000) return null; // Années impossibles : ne pas figer l'app.
  for (let y = start; y <= end; y++) { const status = statusFor(x.from, x.to, y), last = parts.at(-1); if (last?.status === status) last.years++; else parts.push({ status, years: 1 }); }
  return { start, end, endless, parts };
}
/** Du plus pressé au moins pressé. */
export const URGENCY: Status[] = ['vite', 'boire', 'depasse', 'inconnu', 'garder'];
/** Pourquoi il n'y a pas d'accord : `color` type de vin à préciser, `source` la source ne le dit pas pour cette couleur, `none` aucun accord dans la source. */
export interface Pairings { foods: string[]; sources: Source[]; gap: '' | 'color' | 'source' | 'none' }
/** Accords d'un vin de cette couleur. Rien n'est repris d'une autre couleur ni déduit. */
export function pairings(e: GuideEntry, color: Color | null): Pairings {
  const own = color && e.colors?.[color], hachette = [{ name: `Hachette Vins, ${e.name}`, url: e.url }];
  if (own) return { foods: own, sources: e.sources ?? hachette, gap: '' };
  const known = [...Object.keys(e.garde), ...Object.keys(e.temp)], covered = !color || !known.length || known.includes(color);
  if (e.foods.length && covered) return { foods: e.foods, sources: hachette, gap: '' };
  return { foods: [], sources: hachette, gap: !color && e.colors ? 'color' : e.foods.length || e.split || e.colors ? 'source' : 'none' };
}
/** La source donne une seule liste pour toutes les couleurs de l'appellation. */
export const sharedList = (e: GuideEntry, color: Color | null) => !(color && e.colors?.[color]) && new Set([...Object.keys(e.garde), ...Object.keys(e.temp)].map(c => (c === 'moelleux' || c === 'effervescent' ? 'blanc' : c))).size > 1;

export interface LwinIndex { rows: LwinRow[]; hay: string[] }
/** Normalise la base une seule fois : chaque recherche ne fait ensuite que comparer du texte. */
export const indexLwin = (rows: LwinRow[]): LwinIndex => ({ rows, hay: rows.map(r => ` ${norm(`${r.name} ${r.producer} ${r.region}`)} `) });
export function matchLwin({ rows, hay }: LwinIndex, q: { producer: string; cuvee: string; appellation: string }, limit = 5): LwinRow[] {
  const skip = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'et', 'vin', 'chateau', 'domaine']);
  const words = (s: string) => [...new Set(norm(s).split(' ').filter(t => t && !skip.has(t)))];
  const main = words(q.producer || q.cuvee), extra = words(`${q.cuvee} ${q.appellation}`);
  if (!main.length) return [];
  const scored: { r: LwinRow; s: number }[] = [];
  // « Château Margaux » en tête de nom l'emporte sur les autres vins de Margaux.
  const full = ` ${norm(q.producer || q.cuvee)} `;
  const share = (list: string[], text: string) => list.filter(t => text.includes(` ${t} `)).length / list.length;
  for (let i = 0; i < rows.length; i++) {
    const text = hay[i]!, hit = share(main, text);
    if (hit < 0.6) continue;
    scored.push({ r: rows[i]!, s: hit * 3 + (extra.length ? share(extra, text) : 0) + (text.startsWith(full) ? 2 : text.includes(full) ? 1 : 0) - text.length / 600 });
  }
  return scored.sort((a, b) => b.s - a.s).slice(0, limit).map(x => x.r);
}

export const title = (w: Pick<Wine, 'producer' | 'cuvee' | 'appellation'>) =>
  [w.producer, w.cuvee].filter(Boolean).join(', ') || w.appellation || 'Vin sans nom';
export const slotKey = (rack: string, c: number, r: number, d: number) => `${rack}:${c}:${r}:${d}`;
export const occupied = (c: Cellar) => new Map(c.wines.flatMap(w => w.slots.map(s => [s, w] as const)));

/** Une place supprimée remet la bouteille en attente de rangement, sans la perdre. */
export function resizeRack(c: Cellar, rack: Rack): void {
  const i = c.racks.findIndex(r => r.id === rack.id);
  if (i < 0) c.racks.push(rack); else c.racks[i] = rack;
  for (const w of c.wines) w.slots = w.slots.filter(s => {
    const [id, col, row, d] = s.split(':');
    return id !== rack.id || (+col! < rack.cols && +row! < rack.rows && +d! < rack.depth);
  });
}
