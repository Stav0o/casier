import { describe, expect, it } from 'vitest';
import { HEADER, NEST, PLINTH, RADIUS, SHELF, WALL, firstFree, layoutRack, lineUp, placeAt, shelves, usage } from '../src/cabinet';
import { emptyCellar } from '../src/store';
import type { Wine } from '../src/types';

const SIZES = [[1, 1, 1], [3, 3, 1], [6, 5, 1], [6, 8, 2], [12, 10, 3], [20, 20, 3], [1, 20, 1], [20, 1, 1], [30, 30, 3]] as const;
const wine = (slots: string[]) => ({ id: 'w' + slots.join(), qty: slots.length, slots }) as unknown as Wine;

describe('armoire', () => {
  it('pose deux rangées par clayette, et une rangée seule en bas', () => {
    expect(shelves(1)).toEqual([[0]]);
    expect(shelves(4)).toEqual([[0, 1], [2, 3]]);
    expect(shelves(5)).toEqual([[0, 1], [2, 3], [4]]);
  });
  it.each(SIZES)('%i × %i × %i : autant de places que dans les réglages, chacune touchable', (cols, rows, depth) => {
    const l = layoutRack({ cols, rows, depth });
    expect(l.places).toHaveLength(cols * rows);
    expect(new Set(l.places.map(p => `${p.col}:${p.row}`)).size).toBe(cols * rows);
    for (const p of l.places) expect(placeAt(l, p.x, p.y)).toBe(p);
  });
  it.each(SIZES)('%i × %i × %i : les bouteilles tiennent dans l’armoire sans se chevaucher', (cols, rows, depth) => {
    const l = layoutRack({ cols, rows, depth }), floor = PLINTH + WALL, ceiling = floor + l.innerHeight - HEADER;
    for (const p of l.places) {
      expect(Math.abs(p.x) + RADIUS).toBeLessThanOrEqual(l.innerWidth / 2);
      expect(p.y - RADIUS).toBeGreaterThanOrEqual(floor + SHELF - 1e-9);
      expect(p.y + RADIUS).toBeLessThanOrEqual(ceiling);
      for (const q of l.places) if (p !== q && Math.abs(q.row - p.row) < 2) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(RADIUS * 2);
    }
  });
  it('garde le sens des places : colonnes de gauche à droite, rangées de haut en bas', () => {
    const { places } = layoutRack({ cols: 6, rows: 7, depth: 1 }), at = (c: number, r: number) => places.find(p => p.col === c && p.row === r)!;
    for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) expect(at(c + 1, r).x).toBeGreaterThan(at(c, r).x);
    for (let r = 0; r < 6; r++) expect(at(0, r).y).toBeGreaterThan(at(0, r + 1).y);
    expect(at(0, 0).x - at(0, 1).x).toBeCloseTo(0.5); expect(at(0, 0).y - at(0, 1).y).toBeCloseTo(NEST);
  });
  it('grandit avec les réglages', () => {
    const a = layoutRack({ cols: 3, rows: 4, depth: 1 }), b = layoutRack({ cols: 6, rows: 8, depth: 2 });
    expect(b.width).toBeGreaterThan(a.width); expect(b.height).toBeGreaterThan(a.height); expect(b.depth).toBeGreaterThan(a.depth);
    expect([a.bays.length, b.bays.length]).toEqual([2, 4]);
    expect(layoutRack({ cols: 12, rows: 2, depth: 1 }).doors).toBe(2);
  });
  it('ne trouve aucune place hors des bouteilles', () => expect(placeAt(layoutRack({ cols: 3, rows: 3, depth: 1 }), 9, 9)).toBeNull());
  it('aligne les armoires sans les superposer', () => {
    const w = [4, 7, 2], x = lineUp(w, 1);
    expect(x[1]! - x[0]!).toBeCloseTo(6.5); expect(x[2]! - x[1]!).toBeCloseTo(5.5);
    expect(x[0]! - 2).toBeCloseTo(-(x[2]! + 1)); expect(lineUp([5])).toEqual([0]);
  });
  it('compte les places prises et trouve la première libre, devant d’abord', () => {
    const c = emptyCellar(); c.racks = [{ id: 'a', name: 'A', cols: 2, rows: 1, depth: 2 }, { id: 'b', name: 'B', cols: 1, rows: 1, depth: 1 }];
    expect(firstFree(c)?.slot).toBe('a:0:0:0');
    c.wines = [wine(['a:0:0:0', 'a:1:0:0'])];
    expect(usage(c, c.racks[0]!)).toEqual({ used: 2, total: 4 });
    expect(firstFree(c)).toMatchObject({ slot: 'a:0:0:1', depth: 1 });
    c.wines.push(wine(['a:0:0:1', 'a:1:0:1', 'b:0:0:0']));
    expect(firstFree(c)).toBeNull();
  });
});
