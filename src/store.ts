import { get, set } from 'idb-keyval';
import type { Cellar, LwinRow } from './types';

export const emptyCellar = (): Cellar => ({
  version: 1, racks: [{ id: 'a', name: 'Casier A', cols: 6, rows: 5, depth: 1 }], wines: [], opened: [], lastBackup: '',
});
export const loadCellar = async () => (await get<Cellar>('cellar')) ?? emptyCellar();
export const saveCellar = (c: Cellar) => set('cellar', c);
export const loadLwin = async () => (await get<LwinRow[]>('lwin')) ?? [];
export const saveLwin = (rows: LwinRow[]) => set('lwin', rows);
export interface AiSettings { key: string; model: string }
export const loadAi = async (): Promise<AiSettings> => (await get<AiSettings>('ai')) ?? { key: '', model: 'gemini-3.5-flash-lite' };
export const saveAi = (a: AiSettings) => set('ai', a);

/** La clé IA est stockée à part et n'entre jamais dans la sauvegarde. */
export const exportCellar = (c: Cellar) => JSON.stringify({ app: 'casier', ...c });
const rec = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
export function parseBackup(text: string): Cellar {
  let d: unknown;
  try { d = JSON.parse(text); } catch { throw new Error('Ce fichier n’est pas une sauvegarde lisible.'); }
  const ok = rec(d) && d.app === 'casier' && d.version === 1 && Array.isArray(d.racks) && Array.isArray(d.wines) && Array.isArray(d.opened)
    && d.racks.every(r => rec(r) && typeof r.id === 'string' && [r.cols, r.rows, r.depth].every(n => Number.isInteger(n) && (n as number) > 0 && (n as number) <= 30))
    && d.wines.every(w => rec(w) && typeof w.id === 'string' && Number.isInteger(w.qty) && Array.isArray(w.slots) && typeof w.appellation === 'string'
      && (w.photo === '' || (typeof w.photo === 'string' && w.photo.startsWith('data:image/'))));
  if (!ok) throw new Error('Ce fichier ne vient pas de Casier ou il est abîmé.');
  const { app: _app, ...c } = d as unknown as Cellar & { app: string };
  return c;
}
export function parseLwin(text: string): LwinRow[] {
  const d: unknown = JSON.parse(text);
  if (!Array.isArray(d) || !d.length || !d.every(r => Array.isArray(r) && r.length === 5)) throw new Error('Fichier LWIN non reconnu. Utilisez le fichier lwin.json converti.');
  return d.map(r => { const [id, name, producer, region, color] = r.map(String) as [string, string, string, string, string]; return { id, name, producer, region, color }; });
}
