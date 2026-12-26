import { del, get, set, update } from 'idb-keyval';
import { FOODS } from './logic';
import { COLORS, type Cellar, type Color, type LwinRow, type Rack, type Tasting, type Wine } from './types';

export const emptyCellar = (): Cellar => ({
  version: 1, racks: [{ id: 'a', name: 'Casier A', cols: 6, rows: 5, depth: 1 }], wines: [], opened: [], tastings: [], lastBackup: '',
});
/** Une cave enregistrée avant le carnet n'a pas de notes. */
export const loadCellar = async (): Promise<Cellar> => ({ ...emptyCellar(), ...(await get<Cellar>('cellar')) });
export const saveCellar = (c: Cellar) => set('cellar', c);
/** Pendant un transfert, l'ancienne cave locale est gardée de côté jusqu'à ce que le serveur confirme l'avoir reçue. */
export interface Shelf { uid: string; cellar: Cellar }
const SHELF = 'cellar-avant-compte';
export const shelveCellar = async (uid: string, c: Cellar) => { await set(SHELF, { uid, cellar: c } satisfies Shelf); await del('cellar'); };
/** La copie n'est visible que pour le compte qui l'a transférée. */
export const shelved = async (uid: string) => { const s = await get<Shelf>(SHELF); return s?.uid === uid ? s : null; };
export const dropShelved = async (uid: string) => { if (await shelved(uid)) await del(SHELF); };
/** Un vin supprimé par l'utilisateur n'a plus à être confirmé par le serveur. */
export async function unshelveWine(uid: string, id: string) {
  const s = await shelved(uid); if (s) { s.cellar.wines = s.cellar.wines.filter(w => w.id !== id); await set(SHELF, s); }
}
export const getFlag = (k: string) => get<string>(k);
export const setFlag = (k: string, v: string) => set(k, v);
/** La base est gardée en texte brut et lue seulement au premier besoin. */
export const loadLwin = async (): Promise<LwinRow[]> => { const t = await get<string>('lwin-text'); return t ? parseLwin(t) : []; };
export const lwinCount = async () => (await get<number>('lwin-count')) ?? 0;
export const saveLwin = async (text: string, count: number) => { await set('lwin-text', text); await set('lwin-count', count); };
export interface AiSettings { key: string; model: string }
const aiKey = (uid: string) => (uid ? `ai-${uid}` : 'ai');
/** Copie locale de la clé IA, une par compte ; l'original est dans le compte. Une clé saisie sans compte n'est donnée à un compte qu'avec l'accord de l'utilisateur. */
export const loadAi = async (uid = ''): Promise<AiSettings> => (await get<AiSettings>(aiKey(uid))) ?? { key: '', model: 'gemini-3.5-flash-lite' };
export async function moveAi(uid: string) { await set(aiKey(uid), await loadAi()); await del('ai'); }
export const saveAi = (a: AiSettings, uid = '') => set(aiKey(uid), a);
export const forgetAi = (uid: string) => del(aiKey(uid));

/** Notes du carnet écrites ici et pas encore confirmées par le compte. Chaque accès est une seule opération, pour que deux onglets ne s'effacent rien. */
type Held = Record<string, Tasting>;
const heldKey = (uid: string) => `carnet-${uid}`;
export const loadHeld = async (uid: string) => Object.values((await get<Held>(heldKey(uid))) ?? {});
export const hold = (uid: string, t: Tasting) => update<Held>(heldKey(uid), m => ({ ...m, [t.id]: t }));
/** Avec `at`, une version plus récente écrite entre-temps est gardée. */
export const release = (uid: string, id: string, at = Infinity) => update<Held>(heldKey(uid), m => { const n = { ...m }; if (n[id] && n[id].at <= at) delete n[id]; return n; });
export const forgetHeld = (uid: string) => del(heldKey(uid));

/** La clé IA est stockée à part et n'entre jamais dans la sauvegarde. */
export const exportCellar = (c: Cellar) => JSON.stringify({ app: 'casier', ...c });
const rec = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const yearOrNull = (x: unknown) => x === null || Number.isInteger(x);
const TEXT = ['id', 'producer', 'cuvee', 'appellation', 'alcohol', 'format', 'notes', 'price', 'photo', 'lwin', 'addedAt'];
export const validRack = (r: unknown) => rec(r) && typeof r.id === 'string' && typeof r.name === 'string'
  && [r.cols, r.rows, r.depth].every(n => Number.isInteger(n) && (n as number) > 0 && (n as number) <= 30);
export const validOpened = (o: unknown) => rec(o) && ['wineId', 'title', 'date', 'note'].every(k => typeof o[k] === 'string') && (o.id === undefined || typeof o.id === 'string');
export const PHOTO_MAX = 250000;
const photo = (p: unknown) => typeof p === 'string' && (p === '' || p.startsWith('data:image/'));
export const validTasting = (t: unknown) => rec(t) && ['id', 'wineId', 'title', 'date', 'text'].every(k => typeof t[k] === 'string') && photo(t.photo)
  && Number.isInteger(t.stars) && (t.stars as number) >= 0 && (t.stars as number) <= 5 && (t.again === null || typeof t.again === 'boolean') && Number.isInteger(t.at)
  && [t.food, t.dish].every(x => x === undefined || typeof x === 'string');
export const validWine = (w: unknown) => rec(w) && TEXT.every(k => typeof w[k] === 'string') && [w.vintage, w.from, w.to].every(yearOrNull)
  && (w.color === null || COLORS.includes(w.color as Color)) && (w.origin === 'scan' || w.origin === 'manuel')
  && Number.isInteger(w.qty) && (w.qty as number) >= 0 && Array.isArray(w.slots) && w.slots.every(s => typeof s === 'string')
  && photo(w.photo);
/** Mêmes limites que `firestore.rules` : une sauvegarde acceptée ici doit pouvoir partir dans le compte. */
export const RACKS_MAX = 20;
const plausible = (y: number | null) => y === null || (y >= 1800 && y <= 2300);
const sane = (w: Wine) => w.qty <= 999 && [w.vintage, w.from, w.to].every(plausible);
/** La place existe-t-elle dans un des casiers ? */
function fits(slot: string, racks: Rack[]) {
  const [id, ...at] = slot.split(':'), r = racks.find(x => x.id === id); if (!r || at.length !== 3 || !at.every(n => /^\d+$/.test(n))) return false;
  return +at[0]! < r.cols && +at[1]! < r.rows && +at[2]! < r.depth;
}
export function parseBackup(text: string): Cellar {
  let d: unknown;
  try { d = JSON.parse(text); } catch { throw new Error('Ce fichier n’est pas une sauvegarde lisible.'); }
  const ok = rec(d) && d.app === 'casier' && d.version === 1 && Array.isArray(d.racks) && Array.isArray(d.wines) && Array.isArray(d.opened)
    && d.racks.length <= RACKS_MAX && d.racks.every(validRack)
    && typeof d.lastBackup === 'string' && d.wines.every(validWine) && (d.wines as Wine[]).every(sane)
    && d.opened.every(validOpened) && (d.tastings === undefined || (Array.isArray(d.tastings) && d.tastings.every(validTasting)));
  if (!ok) throw new Error('Ce fichier ne vient pas de Casier ou il est abîmé.');
  const { app: _app, ...c } = d as unknown as Cellar & { app: string };
  const racks = c.racks.map(({ id, name, cols, rows, depth }) => ({ id, name, cols, rows, depth }));
  // Une place hors des casiers remet la bouteille « à ranger ». Un plat inconnu est retiré, la note reste.
  const wines = c.wines.map(w => ({ ...w, slots: w.slots.filter(s => fits(s, racks)) }));
  const tastings = (c.tastings ?? []).map(({ food, ...t }) => (food && FOODS[food] ? { ...t, food } : t));
  return { ...c, racks, wines, tastings };
}
export function parseLwin(text: string): LwinRow[] {
  let d: unknown;
  try { d = JSON.parse(text); } catch { throw new Error('Fichier LWIN illisible. Choisissez le fichier lwin.json converti.'); }
  if (!Array.isArray(d) || !d.length || !d.every(r => Array.isArray(r) && r.length === 5)) throw new Error('Fichier LWIN non reconnu. Utilisez le fichier lwin.json converti.');
  return d.map(r => { const [id, name, producer, region, color] = r.map(String) as [string, string, string, string, string]; return { id, name, producer, region, color }; });
}
