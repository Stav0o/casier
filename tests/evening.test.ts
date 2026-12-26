import { describe, expect, it } from 'vitest';
import { STAGES, choices, course, forAll, noFilter, outside, priceOf, suggest, type Choice } from '../src/evening';
import { FOODS, findGuide } from '../src/logic';
import { emptyCellar } from '../src/store';
import type { Cellar, Tasting, Wine } from '../src/types';

// Margaux rouge : 10 à 20 ans. Bœuf et gibier sont dans le guide, pas les fruits de mer.
const wine = (o: Partial<Wine> = {}): Wine => ({ id: 'w', producer: 'Test', cuvee: '', appellation: 'Margaux', vintage: 2015, color: 'rouge', alcohol: '', format: '', qty: 2, slots: [], notes: '', price: '', photo: '', lwin: '', origin: 'manuel', from: null, to: null, addedAt: '', ...o });
const note = (wineId: string, o: Partial<Tasting> = {}): Tasting => ({ id: `n-${wineId}`, wineId, title: 'Test', date: '2026-05-01', stars: 4, text: '', photo: '', again: null, at: 1, ...o });
const cave = (wines: Wine[], tastings: Tasting[] = []): Cellar => ({ ...emptyCellar(), wines, tastings });
const ids = (l: Choice[]) => l.map(p => p.w.id), Y = 2026;

describe('ce soir : ordre', () => {
  const l = [wine({ id: 'garder', vintage: 2022 }), wine({ id: 'loin', vintage: 2014 }), wine({ id: 'proche', vintage: 2010 }), wine({ id: 'vite', vintage: 2007 }), wine({ id: 'depasse', vintage: 1990 }), wine({ id: 'sans', vintage: null }), wine({ id: 'bu', vintage: 2007, qty: 0 }), wine({ id: 'hors', appellation: 'Margot' })];
  it('trie par urgence, les vins à garder en dernier', () => expect(ids(choices(cave(l), Y, 'boeuf'))).toEqual(['vite', 'proche', 'loin', 'depasse', 'sans', 'garder']));
  it('ne propose jamais un vin hors du guide pour un plat, mais le compte', () => { expect(outside(cave(l), 'boeuf')).toBe(1); expect(ids(choices(cave(l), Y, 'fruits-de-mer'))).toEqual([]); });
  it('des dates saisies à la main ne créent pas un accord', () => expect(choices(cave([wine({ appellation: 'Margot', from: 2020, to: 2027 })]), Y, 'boeuf')).toEqual([]));
  it('sans plat, montre toute la cave sauf les vins épuisés', () => { const x = ids(choices(cave(l), Y, '')); expect(x).toHaveLength(7); expect(x).not.toContain('bu'); expect(outside(cave(l), '')).toBe(0); });
  it('un vin à boire jeune passe devant un vin qui peut attendre', () => expect(ids(choices(cave([wine({ id: 'long' }), wine({ id: 'jeune', appellation: 'Cassis', color: 'rosé', vintage: 2025 })]), Y, ''))).toEqual(['jeune', 'long']));
});

describe('ce soir : votre carnet', () => {
  const two = [wine({ id: 'a', vintage: 2010 }), wine({ id: 'b', vintage: 2014 })];
  it('à urgence égale, un vin aimé passe devant et un vin mal noté derrière', () => {
    expect(ids(choices(cave(two, [note('b')]), Y, 'boeuf'))).toEqual(['b', 'a']);
    expect(ids(choices(cave(two, [note('a', { stars: 2 })]), Y, 'boeuf'))).toEqual(['b', 'a']);
  });
  it('un vin aimé ne passe pas devant un vin plus pressé', () => expect(ids(choices(cave([wine({ id: 'vite', vintage: 2007 }), ...two], [note('b')]), Y, 'boeuf'))[0]).toBe('vite'));
  it('rappelle le plat avec lequel il a été aimé', () => {
    const c = cave(two, [note('b', { food: 'boeuf', dish: 'daube' })]);
    expect(choices(c, Y, 'boeuf')[0]).toMatchObject({ guide: true, liked: { dish: 'daube' } });
    expect(choices(c, Y, 'gibier').find(p => p.w.id === 'b')!.liked).toBeNull();
  });
  it('un plat aimé suffit, même si le guide ne connaît pas l’accord', () => {
    const c = cave([wine({ id: 'hors', appellation: 'Margot' })], [note('hors', { food: 'boeuf' })]);
    expect(choices(c, Y, 'boeuf')).toMatchObject([{ guide: false, liked: { food: 'boeuf' } }]); expect(outside(c, 'boeuf')).toBe(0);
  });
  it('un plat moins réussi, ou « à ne pas racheter », n’est pas un souvenir aimé', () => {
    expect(choices(cave(two, [note('b', { food: 'boeuf', stars: 3 })]), Y, 'boeuf').every(p => !p.liked)).toBe(true);
    expect(choices(cave(two, [note('b', { food: 'boeuf', stars: 5, again: false })]), Y, 'boeuf').every(p => !p.liked)).toBe(true);
  });
  it('garde le dernier avis', () => expect(choices(cave(two, [note('a', { id: '1', date: '2025-01-01', stars: 1 }), note('a', { id: '2', stars: 5 })]), Y, '').find(p => p.w.id === 'a')!.last!.stars).toBe(5));
});

describe('ce soir : filtres', () => {
  it('lit un prix écrit à la main', () => { expect(['12,50 €', '20', '1 200', '€ 9.9', '0'].map(priceOf)).toEqual([12.5, 20, 1200, 9.9, 0]); expect(['', 'cadeau'].map(priceOf)).toEqual([null, null]); });
  const l = [wine({ id: 'r', price: '12' }), wine({ id: 'b', appellation: 'Cassis', color: 'blanc', vintage: 2024, price: '20 €' }), wine({ id: 'x' })];
  it('couleur', () => expect(ids(choices(cave(l), Y, '', { ...noFilter, color: 'blanc' }))).toEqual(['b']));
  it('simple en dessous de la limite, belle occasion à partir d’elle, jamais un vin sans prix', () => {
    expect(ids(choices(cave(l), Y, '', { ...noFilter, level: 'simple' }))).toEqual(['r']);
    expect(ids(choices(cave(l), Y, '', { ...noFilter, level: 'belle' }))).toEqual(['b']);
    expect(ids(choices(cave(l), Y, '', { ...noFilter, level: 'belle', limit: 10 })).sort()).toEqual(['b', 'r']);
  });
});

describe('ce soir : trois idées', () => {
  it('jamais un vin à garder', () => expect(suggest(choices(cave([wine({ vintage: 2022 })]), Y, 'boeuf'), 'boeuf')).toEqual([]));
  const l = [wine({ id: 'r1', vintage: 2007 }), wine({ id: 'r2', vintage: 2008 }), wine({ id: 'r3', vintage: 2010 }), wine({ id: 'r4', vintage: 2011 }), wine({ id: 'blanc', appellation: 'Margot', color: 'blanc', from: 2020, to: 2040 })];
  it('avec un plat, les trois premières', () => expect(ids(suggest(choices(cave(l), Y, 'boeuf'), 'boeuf'))).toEqual(['r1', 'r2', 'r3']));
  it('sans plat, une par couleur d’abord', () => expect(ids(suggest(choices(cave(l), Y, ''), ''))).toEqual(['r1', 'blanc', 'r2']));
  it('sans plat, une autre couleur ne fait pas passer un vin dépassé devant un vin à boire', () => {
    const old = wine({ id: 'vieux', appellation: 'Margot', color: 'blanc', from: 2000, to: 2010 });
    expect(ids(suggest(choices(cave([...l.slice(0, 3), old]), Y, ''), ''))).toEqual(['r1', 'r2', 'r3']);
  });
});

describe('repas complet', () => {
  const none = { entree: '', plat: '', fromage: '', dessert: '' };
  it('chaque plat proposé existe dans le guide', () => { for (const s of Object.values(STAGES)) for (const f of s.foods) expect(FOODS[f]).toBeTruthy(); });
  const l = [wine({ id: 'm1', vintage: 2007 }), wine({ id: 'm2', vintage: 2010 }), wine({ id: 'c', appellation: 'Cassis', color: 'blanc', vintage: 2024 })];
  const seen = (x: ReturnType<typeof course>) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v.pick?.w.id ?? null]));
  it('une bouteille différente par étape, et rien pour une étape vide', () => expect(seen(course(cave(l), Y, { ...none, entree: 'poisson', plat: 'boeuf' }))).toEqual({ entree: 'c', plat: 'm1' }));
  it('l’étape qui a le moins de choix est servie d’abord', () => {
    // Le Margaux va avec le bœuf seulement ; le Médoc aussi avec le dessert.
    const c = cave([wine({ id: 'medoc', appellation: 'Médoc', vintage: 2012 }), wine({ id: 'margaux', vintage: 2010 })]);
    expect(seen(course(c, Y, { ...none, plat: 'boeuf', dessert: 'dessert' }))).toEqual({ plat: 'margaux', dessert: 'medoc' });
  });
  it('sans autre choix, la même bouteille sert deux étapes', () => expect(seen(course(cave([wine({ id: 'medoc', appellation: 'Médoc', vintage: 2012, qty: 1 })]), Y, { ...none, plat: 'boeuf', fromage: 'fromage' }))).toEqual({ plat: 'medoc', fromage: 'medoc' }));
  it('« Autre idée » fait le tour des choix', () => {
    const at = (n: number) => course(cave(l), Y, { ...none, plat: 'boeuf' }, { plat: n }).plat!;
    expect([0, 1, 2].map(n => at(n).pick!.w.id)).toEqual(['m1', 'm2', 'm1']); expect(at(0).count).toBe(2);
  });
  it('dit quand rien ne convient, sans proposer un vin à garder', () => expect(course(cave([wine({ vintage: 2022 })]), Y, { ...none, plat: 'boeuf' }).plat).toEqual({ pick: null, count: 0 }));
  it('une seule pour tout : les plus proches, avec ce qui convient', () => {
    const c = cave([wine({ id: 'margaux', vintage: 2010 }), wine({ id: 'medoc', appellation: 'Médoc', vintage: 2012 })]);
    const x = forAll(c, Y, { ...none, plat: 'boeuf', dessert: 'dessert' }); expect(x.best).toBe(2); expect(x.list.map(y => y.pick.w.id)).toEqual(['medoc']);
    const y = forAll(c, Y, { ...none, entree: 'poisson', plat: 'boeuf' }); expect(y.best).toBe(1); expect(y.list.map(z => z.fits)).toEqual([['plat'], ['plat']]);
    expect(forAll(c, Y, none)).toEqual({ best: 0, list: [] });
  });
});

describe('accords du guide relus face à la source', () => {
  // Relecture du 26/12/2026 : ces familles venaient d'un mot mal rangé (« jambon à la crème » n'est pas un dessert, « poisson en sauce » n'est pas un plat mijoté).
  it.each([
    ['Nuits-saint-georges', 'charcuterie dessert'], ['Puligny-montrachet', 'charcuterie dessert'], ['Côtes-du-rhône', 'dessert'], ['Pessac-léognan', 'plats-mijotes'], ['Graves', 'plats-mijotes'],
    ['Sancerre', 'plats-mijotes'], ['Muscadet-sèvre-et-maine', 'plats-mijotes grillades'], ['Hermitage', 'plats-mijotes'], ['Sauternes', 'charcuterie'], ['Alsace riesling', 'charcuterie'],
    ['Cassis', 'grillades'], ['Châteauneuf-du-pape', 'grillades'], ['Côtes-de-provence', 'gibier'], ['Côte-rôtie', 'cuisine-epicee'],
  ])('%s : pas de %s', (name, wrong) => { const e = findGuide(name)!; expect(e.name).toBe(name); for (const f of wrong.split(' ')) { expect(FOODS[f]).toBeTruthy(); expect(e.foods).not.toContain(f); } });
});
