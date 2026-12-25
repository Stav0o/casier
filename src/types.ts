export type Color = 'rouge' | 'blanc' | 'rosé' | 'moelleux' | 'effervescent';
export const COLORS: Color[] = ['rouge', 'blanc', 'rosé', 'moelleux', 'effervescent'];

export interface Label {
  producer: string; cuvee: string; appellation: string;
  vintage: number | null; color: Color | null; alcohol: string; format: string;
}
export interface Wine extends Label {
  id: string; qty: number; slots: string[]; notes: string; price: string; photo: string;
  lwin: string; origin: 'scan' | 'manuel';
  /** Années saisies par l'utilisateur : prioritaires sur le guide. */
  from: number | null; to: number | null; addedAt: string;
}
export interface Rack { id: string; name: string; cols: number; rows: number; depth: number }
export interface Opened { id?: string; wineId: string; title: string; date: string; note: string }
export interface Cellar { version: 1; racks: Rack[]; wines: Wine[]; opened: Opened[]; lastBackup: string }
export interface LwinRow { id: string; name: string; producer: string; region: string; color: string }
