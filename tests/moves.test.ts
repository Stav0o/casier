import { describe, expect, it } from 'vitest';
import { conflicts, findSame, groupSlots, mergeInto, openBottle, placeAll, plan, putBack, unplace } from '../src/moves';
import { slotKey } from '../src/logic';
import { emptyCellar } from '../src/store';
import { diff, nothingKnown, receive, remember, type Known } from '../src/sync';
import type { Cellar, Rack, Wine } from '../src/types';

const wine = (o: Partial<Wine> = {}): Wine => ({ id: 'w', producer: 'Château Test', cuvee: '', appellation: 'Margaux', vintage: 2015, color: 'rouge', alcohol: '', format: '', qty: 6, slots: [], notes: '', price: '', photo: '', lwin: '', origin: 'manuel', from: null, to: null, addedAt: '2026-01-01', ...o });
const rack = (id: string, cols: number, rows: number, depth = 1): Rack => ({ id, name: id, cols, rows, depth });
const cave = (racks: Rack[], ...wines: Wine[]): Cellar => ({ ...emptyCellar(), racks, wines });
const at = (r: string, cells: [number, number][], d = 0) => cells.map(([c, j]) => slotKey(r, c, j, d));

describe('ranger un carton', () => {
  it('pose les bouteilles côte à côte dans une rangée entière plutôt que dans les trous', () => {
    const c = cave([rack('a', 6, 3)], wine({ id: 'x', slots: at('a', [[1, 0], [3, 0]]) }));
    expect(plan(c, 6)).toEqual(at('a', [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1]]));
  });
  it('un carton de 12 prend des rangées qui se suivent', () => {
    expect(groupSlots(plan(cave([rack('a', 6, 3)]), 12)).map(g => [g.row, g.cols.length])).toEqual([[0, 6], [1, 6]]);
  });
  it('sans place d’un seul tenant, prend les premières places libres', () => {
    const c = cave([rack('a', 3, 2)], wine({ id: 'x', slots: at('a', [[1, 0], [1, 1]]) }));
    expect(plan(c, 4)).toEqual(at('a', [[0, 0], [2, 0], [0, 1], [2, 1]]));
  });
  it('continue à partir de la place touchée, puis revient en arrière', () => {
    const c = cave([rack('a', 4, 2)], wine({ slots: at('a', [[1, 1]]) }));
    expect(plan(c, 4, { after: slotKey('a', 1, 1, 0) })).toEqual(at('a', [[2, 1], [3, 1], [0, 1], [3, 0]]));
  });
  it('commence par le casier et le rang affichés', () => {
    const c = cave([rack('a', 3, 1), rack('b', 3, 1, 2)]);
    expect(plan(c, 2, { racks: [c.racks[1]!], depth: 1 })).toEqual(at('b', [[0, 0], [1, 0]], 1));
  });
  it('déborde sur les autres casiers quand celui affiché ne suffit pas', () => {
    const c = cave([rack('a', 3, 1), rack('b', 2, 1)]);
    expect(plan(c, 4, { racks: [c.racks[1]!] })).toEqual([...at('b', [[0, 0], [1, 0]]), ...at('a', [[0, 0], [1, 0]])]);
  });
  it('range ce qui tient et laisse le reste à ranger', () => {
    const c = cave([rack('a', 2, 2)], wine({ qty: 6 })), done = placeAll(c, 'w');
    expect(done).toHaveLength(4); expect([c.wines[0]!.qty, c.wines[0]!.slots.length]).toEqual([6, 4]);
    expect(placeAll(c, 'w')).toEqual([]);
  });
  it('ne prend jamais deux fois la même place, ni une place occupée', () => {
    const c = cave([rack('a', 5, 4, 2), rack('b', 3, 3)], wine({ id: 'x', slots: at('a', [[0, 0], [4, 3]]) }), wine({ qty: 45 }));
    placeAll(c, 'w'); const all = c.wines.flatMap(w => w.slots);
    expect(all).toHaveLength(47); expect(new Set(all).size).toBe(47);
  });
  it('annuler le rangement ne retire que ces places', () => {
    const c = cave([rack('a', 6, 1)], wine({ slots: at('a', [[5, 0]]) })), done = placeAll(c, 'w');
    expect(done).toHaveLength(5); unplace(c, 'w', done);
    expect(c.wines[0]!.slots).toEqual(at('a', [[5, 0]]));
  });
});

describe('vin déjà en cave', () => {
  const found = (have: Partial<Wine>, add: Partial<Wine> = {}) => findSame(cave([], wine(have)), wine({ id: 'n', ...add })).length === 1;
  it('reconnaît le même vin malgré les accents, la casse et « AOC »', () => {
    expect(found({}, { producer: 'CHATEAU  test', appellation: 'Appellation Margaux Contrôlée' })).toBe(true);
  });
  it.each([{ vintage: 2016 }, { vintage: null }, { cuvee: 'Réserve' }, { producer: 'Autre' }, { appellation: 'Pauillac' }, { color: 'blanc' as const }])('un autre vin : %o', o => expect(found({}, o)).toBe(false));
  it('compare le format seulement s’il est renseigné des deux côtés', () => {
    expect(found({ format: '75 cl' })).toBe(true);
    expect(found({ format: '75 cl' }, { format: '750 ML' })).toBe(true);
    expect(found({ format: '0,75 L' }, { format: '75cl' })).toBe(true);
    expect(found({ format: '75 cl' }, { format: 'Magnum' })).toBe(false);
    expect(found({ format: '1,5 L' }, { format: 'Magnum' })).toBe(true);
  });
  it('propose aussi un vin dont il ne reste rien, après ceux encore en cave', () => {
    const c = cave([], wine({ id: 'vide', qty: 0 }), wine({ id: 'plein' }));
    expect(findSame(c, wine({ id: 'n' })).map(w => w.id)).toEqual(['plein', 'vide']);
  });
  it('ne propose pas une fiche qui dépasserait 999 bouteilles', () => expect(found({ qty: 998 })).toBe(false));
  it('signale un prix différent, pas une autre écriture du même prix', () => {
    expect(conflicts(wine({ price: '25' }), wine({ price: '30' })).price).toBe(true);
    expect(conflicts(wine({ price: '25' }), wine({ price: '25,00 €' })).price).toBe(false);
    expect(conflicts(wine({ price: '25' }), wine({ price: '' })).price).toBe(false);
    expect(conflicts(wine({ price: '' }), wine({ price: '30' })).price).toBe(false);
  });
  it('ajoute les bouteilles et complète la fiche sans rien effacer', () => {
    const a = wine({ qty: 4, slots: ['a:0:0:0'], price: '25', notes: 'Cadeau', format: '75 cl' });
    mergeInto(a, wine({ id: 'n', qty: 6, price: '30', notes: 'Foire aux vins', photo: 'data:image/x', lwin: '1', from: 2027 }), {});
    expect(a).toMatchObject({ id: 'w', qty: 10, slots: ['a:0:0:0'], price: '25', notes: 'Cadeau\nFoire aux vins', photo: 'data:image/x', lwin: '1', format: '75 cl', from: 2027, to: null });
  });
  it('prend le nouveau prix ou les nouvelles dates si on le demande', () => {
    const a = wine({ price: '25', from: 2025, to: 2030 }), n = wine({ price: '30', from: 2028, to: null });
    expect(conflicts(a, n)).toEqual({ price: true, dates: true });
    const b = { ...a }; mergeInto(b, n, {}); expect([b.price, b.from, b.to]).toEqual(['25', 2025, 2030]);
    mergeInto(a, n, { price: true, dates: true }); expect([a.price, a.from, a.to]).toEqual(['30', 2028, null]);
  });
  it('ne répète pas une note déjà présente', () => { const a = wine({ notes: 'Cadeau de Paul' }); mergeInto(a, wine({ notes: 'Cadeau de Paul' }), {}); expect(a.notes).toBe('Cadeau de Paul'); });
});

describe('sortir une bouteille et annuler', () => {
  const S = at('a', [[0, 0], [1, 0], [2, 0]]);
  const start = (o: Partial<Wine> = {}) => cave([rack('a', 6, 2)], wine({ qty: 3, slots: [...S], ...o }));
  it('sort la bouteille choisie', () => {
    const c = start(); openBottle(c, 'w', '2026-12-26', S[1]);
    expect([c.wines[0]!.qty, c.wines[0]!.slots]).toEqual([2, [S[0], S[2]]]);
    expect(c.opened[0]).toMatchObject({ wineId: 'w', title: 'Château Test 2015', date: '2026-12-26', note: '' });
  });
  it('sort une bouteille non rangée sans toucher aux places', () => {
    const c = start({ qty: 4 }); openBottle(c, 'w', '2026-12-26', null);
    expect([c.wines[0]!.qty, c.wines[0]!.slots]).toEqual([3, S]);
  });
  it('ne sort rien si la bouteille n’est plus là', () => {
    for (const slot of ['a:5:1:0', null]) { const c = start(); expect(openBottle(c, 'w', '2026-12-26', slot)).toBeNull(); expect([c.wines[0]!.qty, c.opened.length]).toEqual([3, 0]); }
    expect(openBottle(start({ qty: 0, slots: [] }), 'w', '2026-12-26', null)).toBeNull();
  });
  it('annuler remet tout exactement comme avant', () => {
    for (const slot of [S[0]!, S[1]!, S[2]!, null]) {
      const c = start({ qty: 4 }), before = structuredClone(c); const x = openBottle(c, 'w', '2026-12-26', slot)!;
      expect(putBack(c, x)).toBe('ok'); expect(c).toEqual(before);
    }
  });
  it('annuler la dernière bouteille la fait revenir en cave', () => {
    const c = start({ qty: 1, slots: [S[0]!] }), x = openBottle(c, 'w', '2026-12-26', S[0])!;
    expect(c.wines[0]!.qty).toBe(0); putBack(c, x); expect([c.wines[0]!.qty, c.wines[0]!.slots]).toEqual([1, [S[0]]]);
  });
  it('place reprise ou supprimée entre-temps : la bouteille revient à ranger', () => {
    const c = start(), x = openBottle(c, 'w', '2026-12-26', S[1])!; c.wines.push(wine({ id: 'y', qty: 1, slots: [S[1]!] }));
    expect(putBack(c, x)).toBe('a-ranger'); expect([c.wines[0]!.qty, c.wines[0]!.slots, c.opened.length]).toEqual([3, [S[0], S[2]], 0]);
    const d = start(), y = openBottle(d, 'w', '2026-12-26', S[2])!; d.racks = [rack('a', 2, 1)];
    expect(putBack(d, y)).toBe('a-ranger'); expect(d.wines[0]!.slots).toEqual([S[0], S[1]]);
  });
  it('n’ajoute pas deux fois la bouteille, et ne ressuscite pas un vin supprimé', () => {
    const c = start(), x = openBottle(c, 'w', '2026-12-26', S[1])!; putBack(c, x);
    expect(putBack(c, x)).toBe('deja'); expect(c.wines[0]!.qty).toBe(3);
    const d = start(), y = openBottle(d, 'w', '2026-12-26', S[1])!; d.wines = [];
    expect(putBack(d, y)).toBe('supprime'); expect(d.opened).toHaveLength(1);
  });
  it('annuler garde ce qu’un autre appareil a fait entre-temps', () => {
    const c = start(), x = openBottle(c, 'w', '2026-12-26', S[0])!, other = openBottle(c, 'w', '2026-12-26', S[2])!; putBack(c, x);
    expect([c.wines[0]!.qty, c.wines[0]!.slots]).toEqual([2, [S[0], S[1]]]); expect(c.opened.map(o => o.id)).toEqual([other.openedId]);
  });
});

describe('annulation entre deux appareils', () => {
  /** Le compte : ce que le serveur garde, et ce qu'il renvoie à chaque appareil. */
  const send = (docs: Record<'wines' | 'opened', Map<string, object>>, k: Known, c: Cellar) => { const ops = diff(k, c); remember(k, ops); for (const o of ops) if (o.col !== 'home') { if (o.data) docs[o.col].set(o.id, structuredClone(o.data)); else docs[o.col].delete(o.id); } return ops; };
  const pull = (docs: Record<'wines' | 'opened', Map<string, object>>, k: Known, c: Cellar) => { for (const col of ['wines', 'opened'] as const) receive(k, c, col, [...docs[col].values()].map(x => structuredClone(x))); };
  it('la sortie puis l’annulation arrivent sur l’autre appareil', () => {
    const docs = { wines: new Map(), opened: new Map() }, a = cave([rack('a', 6, 2)], wine({ qty: 2, slots: ['a:0:0:0', 'a:1:0:0'] })), b = cave(a.racks), ka = nothingKnown(), kb = nothingKnown();
    send(docs, ka, a); pull(docs, kb, b); const before = structuredClone(b);
    const x = openBottle(a, 'w', '2026-12-26', 'a:0:0:0')!; send(docs, ka, a); pull(docs, kb, b); pull(docs, ka, a);
    expect([b.wines[0]!.qty, b.wines[0]!.slots, b.opened.length]).toEqual([1, ['a:1:0:0'], 1]);
    putBack(a, x); expect(send(docs, ka, a).map(o => [o.col, !!o.data])).toEqual([['wines', true], ['opened', false]]); pull(docs, kb, b);
    expect(b).toEqual(before); expect(diff(kb, b).filter(o => o.col !== 'home')).toEqual([]);
  });
});
