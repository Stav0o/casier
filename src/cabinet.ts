import { slotKey } from './logic';
import type { Cellar, Rack } from './types';

/** Disposition de l'armoire, calculée à partir des réglages d'un casier. Tout est de l'affichage :
 *  une place garde sa colonne, sa rangée (0 = en haut) et sa profondeur (0 = devant).
 *  Unité : l'écart entre deux bouteilles voisines. Origine : au sol, au milieu de la façade ; y monte, z recule. */
export const PITCH = 1, RADIUS = 0.45, BOTTLE = 3.15, STEP = 3.3;
/** Hauteur gagnée par la rangée du dessus, posée dans les creux de celle du dessous. */
export const NEST = 0.8;
export const WALL = 0.26, PLINTH = 0.3, HEADER = 0.72, SHELF = 0.34;
const AIR = 0.22, LOW = 1.45, SIDE = 0.24;

/** Une clayette et les rangées qu'elle porte, de haut en bas. */
export interface Bay { rows: number[]; y: number; height: number; display: boolean }
export interface Place { col: number; row: number; x: number; y: number; upper: boolean; display: boolean }
export interface Layout { width: number; height: number; depth: number; innerWidth: number; innerHeight: number; doors: 1 | 2; bays: Bay[]; places: Place[] }

/** Deux rangées par clayette ; une rangée seule va en bas, sur un présentoir incliné. */
export function shelves(rows: number): number[][] {
  const out: number[][] = [];
  for (let r = 0; r < rows; r += 2) out.push(r + 1 < rows ? [r, r + 1] : [r]);
  return out;
}

export function layoutRack({ cols, rows, depth }: Pick<Rack, 'cols' | 'rows' | 'depth'>): Layout {
  const groups = shelves(rows), shift = rows > 1 ? PITCH / 2 : 0;
  const innerWidth = cols * PITCH + shift + SIDE * 2;
  const heights = groups.map(g => SHELF + (g.length === 2 ? RADIUS * 2 + NEST + AIR : LOW));
  const innerHeight = heights.reduce((a, b) => a + b, 0) + HEADER;
  const left = -innerWidth / 2 + SIDE + PITCH / 2, bays: Bay[] = [], places: Place[] = [];
  let top = PLINTH + WALL + innerHeight - HEADER;
  groups.forEach((g, i) => {
    top -= heights[i]!;
    const y = top + SHELF, display = g.length === 1;
    bays.push({ rows: g, y, height: heights[i]!, display });
    g.forEach((row, k) => {
      const upper = !display && k === 0;
      for (let col = 0; col < cols; col++)
        places.push({ col, row, x: left + col * PITCH + (upper ? PITCH / 2 : display ? shift / 2 : 0), y: y + RADIUS + (upper ? NEST : display ? 0.1 : 0), upper, display });
    });
  });
  return { width: innerWidth + WALL * 2, height: innerHeight + WALL * 2 + PLINTH, depth: depth * STEP + 0.5 + WALL, innerWidth, innerHeight, doors: cols > 8 ? 2 : 1, bays, places };
}

/** Place la plus proche d'un point de la façade : tout l'espace entre deux bouteilles reste touchable. */
export function placeAt(l: Layout, x: number, y: number, reach = 0.72): Place | null {
  let best: Place | null = null, d = reach;
  for (const p of l.places) { const e = Math.hypot(p.x - x, p.y - y); if (e < d) { d = e; best = p; } }
  return best;
}

/** Armoires posées côte à côte, centrées. Renvoie le milieu de chacune. */
export function lineUp(widths: number[], gap = 0.9): number[] {
  let x = -(widths.reduce((a, b) => a + b, 0) + gap * Math.max(widths.length - 1, 0)) / 2;
  return widths.map(w => { const c = x + w / 2; x += w + gap; return c; });
}

/** Places d'un casier où une bouteille est rangée, et total de places. */
export function usage(c: Cellar, r: Rack): { used: number; total: number } {
  const taken = new Set(c.wines.flatMap(w => w.slots));
  let used = 0;
  for (let col = 0; col < r.cols; col++) for (let row = 0; row < r.rows; row++) for (let d = 0; d < r.depth; d++) if (taken.has(slotKey(r.id, col, row, d))) used++;
  return { used, total: r.cols * r.rows * r.depth };
}

/** Première place libre : devant d'abord, puis de haut en bas et de gauche à droite. */
export function firstFree(c: Cellar, racks: Rack[] = c.racks): { slot: string; rack: Rack; depth: number } | null {
  const taken = new Set(c.wines.flatMap(w => w.slots));
  for (const rack of racks) for (let depth = 0; depth < rack.depth; depth++) for (let row = 0; row < rack.rows; row++) for (let col = 0; col < rack.cols; col++) {
    const slot = slotKey(rack.id, col, row, depth);
    if (!taken.has(slot)) return { slot, rack, depth };
  }
  return null;
}
