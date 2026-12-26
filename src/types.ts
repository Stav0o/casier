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
/** `note` : famille du plat choisi dans « Ce soir » au moment de sortir la bouteille, sinon vide. */
export interface Opened { id?: string; wineId: string; title: string; date: string; note: string }
/** Avis sur une bouteille ouverte, facultatif. `id` : celui de la sortie (`Opened.id`). Le nom et la date sont recopiés pour rester lisibles sans elle. */
export interface Tasting {
  id: string; wineId: string; title: string; date: string;
  /** De 1 à 5, ou 0 sans étoiles. */
  stars: number; text: string; photo: string;
  /** À racheter : oui, non, ou `null` sans réponse. */
  again: boolean | null;
  /** Plat servi avec : sa famille dans le guide (`FOODS`), et le plat en toutes lettres. Absents si rien n'est noté. */
  food?: string; dish?: string;
  /** Heure de la dernière modification, en millisecondes : la plus récente l'emporte. */
  at: number;
}
export interface Cellar { version: 1; racks: Rack[]; wines: Wine[]; opened: Opened[]; tastings: Tasting[]; lastBackup: string }
export interface LwinRow { id: string; name: string; producer: string; region: string; color: string }
