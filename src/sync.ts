import type { Cellar, Opened, Rack, Wine } from './types';
import { emptyCellar, validOpened, validRack, validWine } from './store';

export type Home = { racks: Rack[]; lastBackup: string };
export type Col = 'wines' | 'opened';
export type Op = { col: Col | 'home'; id: string; data: object | null };
/** Dernier état connu du compte, sous forme de texte comparable. */
export interface Known { home: string; wines: Map<string, string>; opened: Map<string, string> }

const canon = (x: unknown): string => JSON.stringify(x, (_k, v) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v as object).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
const homeOf = (c: Cellar): Home => ({ racks: c.racks, lastBackup: c.lastBackup });
const WINE_KEYS = ['id', 'producer', 'cuvee', 'appellation', 'vintage', 'color', 'alcohol', 'format', 'qty', 'slots', 'notes', 'price', 'photo', 'lwin', 'origin', 'from', 'to', 'addedAt'] as const;
const OPENED_KEYS = ['id', 'wineId', 'title', 'date', 'note'] as const;
const only = (o: object, keys: readonly string[]) => Object.fromEntries(keys.map(k => [k, (o as Record<string, unknown>)[k]]));
const clean = (col: Col, x: Wine | Opened) => only(x, col === 'wines' ? WINE_KEYS : OPENED_KEYS);

export const nothingKnown = (): Known => ({ home: '', wines: new Map(), opened: new Map() });
let seq = 0;
export const openedId = () => `${Date.now().toString().padStart(14, '0')}-${(seq++).toString().padStart(4, '0')}-${crypto.randomUUID().slice(0, 8)}`;
/** Les anciennes entrées d'historique n'avaient pas d'identifiant. */
export function ensureIds(c: Cellar) { [...c.opened].reverse().forEach(o => { o.id ||= openedId(); }); }

/** Ce qui a changé depuis le dernier état connu : seules ces fiches partent en ligne. */
export function diff(known: Known, c: Cellar): Op[] {
  ensureIds(c);
  const ops: Op[] = [];
  if (canon(homeOf(c)) !== known.home) ops.push({ col: 'home', id: '', data: homeOf(c) });
  for (const col of ['wines', 'opened'] as const) {
    const ids = new Set<string>();
    for (const x of c[col]) { const data = clean(col, x); ids.add(x.id!); if (canon(data) !== known[col].get(x.id!)) ops.push({ col, id: x.id!, data }); }
    for (const id of known[col].keys()) if (!ids.has(id)) ops.push({ col, id, data: null });
  }
  return ops;
}
export function remember(known: Known, ops: Op[]) {
  for (const o of ops) {
    if (o.col === 'home') known.home = canon(o.data);
    else if (o.data) known[o.col].set(o.id, canon(o.data)); else known[o.col].delete(o.id);
  }
}
/** Applique une collection reçue. Les fiches gardent leur identité en mémoire, pour ne pas casser un écran ouvert. Renvoie vrai si quelque chose change. */
export function receive(known: Known, c: Cellar, col: Col, docs: unknown[]): boolean {
  const ok = docs.filter(col === 'wines' ? validWine : validOpened) as (Wine | Opened)[];
  const before = canon(c[col].map(x => clean(col, x)));
  known[col] = new Map(ok.map(x => [x.id!, canon(clean(col, x))]));
  const mine = new Map((c[col] as (Wine | Opened)[]).map(x => [x.id, x]));
  const next = ok.map(x => (mine.has(x.id) ? Object.assign(mine.get(x.id)!, x) : x));
  if (col === 'wines') { const pos = new Map(c.wines.map((w, i) => [w.id, i])); c.wines = (next as Wine[]).sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9) || a.addedAt.localeCompare(b.addedAt) || a.id.localeCompare(b.id)); }
  else c.opened = (next as Opened[]).sort((a, b) => b.date.localeCompare(a.date) || b.id!.localeCompare(a.id!));
  return canon(c[col].map(x => clean(col, x))) !== before;
}
export function receiveHome(known: Known, c: Cellar, d: unknown): boolean {
  const x = d as Home, before = canon(homeOf(c));
  if (!x || !Array.isArray(x.racks) || !x.racks.every(validRack)) return false;
  c.racks = x.racks.length ? x.racks : emptyCellar().racks; c.lastBackup = typeof x.lastBackup === 'string' ? x.lastBackup : '';
  known.home = canon(x);
  return canon(homeOf(c)) !== before;
}
/** Ajoute la cave de l'appareil au compte. Dans un compte déjà rempli, les bouteilles arrivent « à ranger » pour éviter deux vins à la même place. */
export function adopt(account: Cellar, local: Cellar) {
  const fresh = !account.wines.length && !account.opened.length;
  if (fresh) { account.racks = local.racks; account.wines = local.wines; account.opened = local.opened; account.lastBackup = local.lastBackup; return; }
  const ids = new Set(account.wines.map(w => w.id));
  for (const w of local.wines) if (!ids.has(w.id)) account.wines.push({ ...w, slots: [] });
  ensureIds(local); const seen = new Set(account.opened.map(o => o.id));
  account.opened.push(...local.opened.filter(o => !seen.has(o.id)));
}
