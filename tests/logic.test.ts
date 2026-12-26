import { describe, expect, it, vi } from 'vitest';
import { FOODS, findGuide, guide, indexLwin, matchLwin, resizeRack, timeline, windowFor, windowText } from '../src/logic';
import { openBottle } from '../src/moves';
import { lwinDetail } from '../src/lwin-fr';
import { emptyCellar, exportCellar, parseBackup } from '../src/store';
import { parseLabel, readLabel } from '../src/scan';
import { adopt, diff, nothingKnown, receive, remember } from '../src/sync';
import type { Wine } from '../src/types';
const wine = (o: Partial<Wine> = {}): Wine => ({ id: 'w', producer: 'Domaine Test', cuvee: '', appellation: 'Margaux', vintage: 2015, color: 'rouge', alcohol: '', format: '', qty: 2, slots: [], notes: '', price: '', photo: '', lwin: '', origin: 'manuel', from: null, to: null, addedAt: '', ...o });

describe('garde', () => {
  it('calcule la période depuis la source', () => {
    const w = windowFor(wine(), 2026);
    expect([w.status, windowText(w), w.source]).toEqual(['boire', '2025 à 2035', 'guide']);
    expect(windowFor(wine({ vintage: 2020 }), 2026).status).toBe('garder');
    expect(windowFor(wine({ vintage: 2000 }), 2026).status).toBe('depasse');
    expect(windowFor(wine({ vintage: 2007 }), 2026).status).toBe('vite');
  });
  it('dessine la frise avec la même règle que l’état affiché', () => {
    const band = (o: Partial<Wine>, year = 2026) => { const w = wine(o), t = timeline(windowFor(w, year), w.vintage, year); return t && [t.start, t.end, ...t.parts.map(p => `${p.status} ${p.years}`)]; };
    expect(band({ from: 2021, to: 2031, vintage: 2016 })).toEqual([2016, 2031, 'garder 5', 'boire 9', 'vite 2']);
    expect(band({ from: 2020, to: 2022, vintage: 2018 })).toEqual([2018, 2026, 'garder 2', 'boire 1', 'vite 2', 'depasse 4']);
    expect(band({ from: 2027, to: 2027, vintage: null })).toEqual([2026, 2027, 'garder 1', 'boire 1']);
    expect(band({ from: null, to: 2027, vintage: null })).toEqual([2026, 2027, 'vite 2']);
    expect(band({ from: 2024, vintage: 2020 })).toEqual([2020, 2031, 'garder 4', 'boire 8']);
    expect(band({ appellation: 'Champagne', color: 'effervescent' })).toBeNull(); expect(band({ appellation: 'Margot' })).toBeNull();
    for (let y = 2016; y < 2040; y++) { const w = windowFor(wine({ from: 2021, to: 2031 }), y), t = timeline(w, 2016, y)!; let i = y - t.start; expect(t.parts.find(p => (i -= p.years) < 0)!.status).toBe(w.status); }
  });
  it('n’invente rien', () => {
    for (const o of [{ appellation: 'Margot' }, { appellation: '' }, { vintage: null }, { color: 'blanc' as const }, { color: null }, { appellation: 'Graves' }])
      expect(windowFor(wine(o), 2026).status).toBe('inconnu');
  });
  it('donne la priorité à la saisie', () => expect(windowFor(wine({ from: 2030, to: 2040 }), 2026)).toMatchObject({ status: 'garder', source: 'vous' }));
  it('reconnaît les variantes d’écriture', () => {
    expect(findGuide('Appellation Margaux Contrôlée')?.name).toBe('Margaux');
    expect(findGuide('ST-EMILION GRAND CRU')?.name).toBe('Saint-émilion grand cru');
    expect(findGuide('Haut-Médoc')?.name).toBe('Haut-médoc');
    expect(findGuide("Appellation d'Origine Protégée Chablis")?.name).toBe('Chablis');
    expect(findGuide('Chablis Grand Cru')?.name).toBe('Chablis grand cru');
    expect(findGuide('Chablis 1er Cru Montmains')?.name).toBe('Chablis premier cru');
    expect(findGuide('Gevrey-Chambertin Premier Cru Les Cazetiers')?.name).toBe('Gevrey-chambertin');
    expect(findGuide('Moulin-à-Vent')?.garde.rouge).toEqual([3, 10]);
    expect(findGuide('Meursault Grand Cru')).toBeNull();
    expect(findGuide('Premier Cru')).toBeNull();
  });
  it('chaque fiche est unique et bien formée', () => {
    for (const g of guide) {
      expect(findGuide(g.name)).toBe(g);
      for (const f of g.foods) expect(FOODS).toHaveProperty(f);
      for (const x of Object.values(g.garde)) if (x !== 'jeune') expect(x[1] === null || x[0] <= x[1]).toBe(true);
    }
  });
  it('« 20 ans et plus » ne fait pas attendre 20 ans', () => {
    for (const [appellation, color] of [['Sauternes', 'moelleux'], ['Sauternes', 'blanc'], ['Vouvray', 'moelleux'], ['Banyuls', 'rouge']] as const) {
      const g = findGuide(appellation)!;
      expect(g.garde[color]).toEqual([0, null]);
      expect(g.note).toMatch(/garde(nt)? /);
      expect(windowFor(wine({ appellation, color, vintage: 2020 }), 2026).status).toBe('boire');
    }
  });
  it('les appellations longtemps manquantes sont là', () => {
    for (const a of ['Bandol', 'Cahors', 'Madiran', 'Corbières', 'Minervois', 'Pic Saint-Loup', 'Banyuls']) expect(findGuide(a), a).not.toBeNull();
  });
  it('chaque fiche a une source', () => { for (const g of guide) expect(g.url).toMatch(/^https:\/\/www\.hachette-vins\.com\/.+\/\d+\/[a-z-]+$/); });
});
describe('cave', () => {
  it('ouvre une bouteille', () => { const c = emptyCellar(); c.wines = [wine({ slots: ['a:0:0:0', 'a:1:0:0'] })]; openBottle(c, 'w', '2026-12-25', 'a:1:0:0'); expect([c.wines[0]!.qty, c.wines[0]!.slots.length, c.opened.length]).toEqual([1, 1, 1]); });
  it('réduire un casier ne perd pas la bouteille', () => { const c = emptyCellar(); c.wines = [wine({ slots: ['a:5:4:0', 'a:0:0:0'] })]; resizeRack(c, { id: 'a', name: 'A', cols: 3, rows: 3, depth: 1 }); expect([c.wines[0]!.qty, c.wines[0]!.slots]).toEqual([2, ['a:0:0:0']]); });
  it('sauvegarde et restaure', () => { const c = emptyCellar(); c.wines = [wine()]; expect(parseBackup(exportCellar(c))).toEqual(c); expect(() => parseBackup('{"a":1}')).toThrow(); expect(() => parseBackup('x')).toThrow(); });
});
describe('sauvegarde piégée', () => {
  it('refuse les champs du mauvais type', () => {
    for (const bad of [{ from: '<img src=x>' }, { to: '2030' }, { vintage: '<b>' }, { color: 'x' }, { slots: [1] }, { photo: 'https://x.test/a' }]) {
      const c = emptyCellar(); c.wines = [{ ...wine(), ...bad } as unknown as Wine]; expect(() => parseBackup(exportCellar(c))).toThrow();
    }
  });
});
describe('sauvegarde piégée : valeurs extrêmes', () => {
  const file = (o: object) => JSON.stringify({ app: 'casier', ...emptyCellar(), ...o });
  it('refuse une année ou une quantité hors de portée', () => {
    for (const bad of [{ to: 9e15 }, { from: -5 }, { vintage: 99999 }, { qty: 1000 }]) expect(() => parseBackup(file({ wines: [{ ...wine(), ...bad }] }))).toThrow();
    expect(parseBackup(file({ wines: [wine({ from: 1850, to: 2200 })] })).wines).toHaveLength(1);
  });
  it('refuse plus de 20 casiers, et ne garde que les champs connus', () => {
    const r = { id: 'a', name: 'A', cols: 6, rows: 5, depth: 1 };
    expect(() => parseBackup(file({ racks: Array.from({ length: 21 }, (_, i) => ({ ...r, id: `${i}` })) }))).toThrow();
    expect(parseBackup(file({ racks: [{ ...r, x: 1 }] })).racks).toEqual([r]);
  });
  it('une place hors du casier remet la bouteille à ranger', () => {
    const c = parseBackup(file({ wines: [wine({ qty: 6, slots: ['a:0:0:0', 'a:0:0:9', 'a:6:0:0', 'zz:0:0:0', 'a:-1:0:0', 'a'] })] }));
    expect(c.wines[0]!.slots).toEqual(['a:0:0:0']); expect(c.wines[0]!.qty).toBe(6);
  });
  it('retire un plat inconnu sans perdre la note', () => {
    const t = { id: 'o', wineId: 'w', title: 'X', date: '2026-12-01', stars: 3, text: 'Bon', photo: '', again: null, at: 1 };
    const [a, b] = parseBackup(file({ tastings: [{ ...t, food: 'constructor' }, { ...t, id: 'p', food: 'boeuf' }] })).tastings;
    expect(a).toEqual(t); expect(b!.food).toBe('boeuf');
  });
  it('un nom interne de JavaScript n’est pas un plat', () => { for (const k of ['constructor', 'toString', '__proto__']) expect(FOODS[k]).toBeUndefined(); });
  it('ne dessine pas une frise démesurée', () => { const w = wine({ from: 2000, to: 9e15 }); expect(timeline(windowFor(w, 2026), 2015, 2026)).toBeNull(); });
});
describe('scan', () => {
  it('nettoie la réponse', () => { const l = parseLabel('{"producer":"X","cuvee":"","appellation":"Chablis","vintage":0,"color":"inconnue"}'); expect([l.vintage, l.color]).toEqual([null, null]); expect(parseLabel('{"producer":"X","vintage":2090}', 2026).vintage).toBeNull(); expect(() => parseLabel('oops')).toThrow(); expect(() => parseLabel('{}')).toThrow(); });
  it('envoie la clé en en-tête, jamais dans l’URL', async () => {
    const f = vi.fn(async (_u: string, _o: RequestInit) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"producer":"X"}' }] } }] }))); vi.stubGlobal('fetch', f);
    expect((await readLabel(['data:image/jpeg;base64,AA'], { key: 'fake', model: 'm' })).producer).toBe('X'); expect(f.mock.calls[0]![0]).not.toContain('fake');
    vi.stubGlobal('fetch', async () => new Response('', { status: 429 })); await expect(readLabel(['a,b'], { key: 'fake', model: 'm' })).rejects.toThrow('Quota');
  });
  it('place le château demandé avant les homonymes', () => {
    const r = ['Sichel, Margaux', 'Pavillon Rouge du Chateau Margaux, Margaux', 'Chateau Margaux Premier Cru Classe, Margaux'].map((name, i) => ({ id: `${i}`, name, producer: '', region: 'Bordeaux, Margaux', color: 'Red' }));
    expect(matchLwin(indexLwin(r), { producer: 'Château Margaux', cuvee: '', appellation: 'Margaux' })[0]!.id).toBe('2');
  });
  it('rapproche LWIN', () => {
    const r = [{ id: '1', name: 'Château Test, Margaux', producer: 'Test', region: 'Bordeaux', color: 'Red' }, { id: '2', name: 'Autre', producer: 'Autre', region: 'Rhône', color: 'Red' }];
    expect(matchLwin(indexLwin(r), { producer: 'Chateau TEST', cuvee: '', appellation: 'Margaux' }).map(x => x.id)).toEqual(['1']); expect(matchLwin(indexLwin(r), { producer: 'Château', cuvee: '', appellation: '' })).toEqual([]);
  });
});
describe('synchronisation', () => {
  const at = { wineId: 'w', title: 'T', date: '2026-01-01', note: '' };
  it('n’envoie que ce qui change', () => {
    const c = emptyCellar(), k = nothingKnown(); c.wines = [wine({ id: 'a' }), wine({ id: 'b' })];
    remember(k, diff(k, c)); expect(diff(k, c)).toEqual([]);
    c.wines[1]!.qty = 5; expect(diff(k, c).map(o => [o.col, o.id])).toEqual([['wines', 'b']]); remember(k, diff(k, c));
    c.wines = c.wines.filter(w => w.id !== 'a'); expect(diff(k, c)).toEqual([{ col: 'wines', id: 'a', data: null }]);
  });
  it('reçoit sans casser une fiche ouverte, ni renvoyer en boucle', () => {
    const c = emptyCellar(), k = nothingKnown(), mine = wine({ id: 'a' }); c.wines = [mine]; remember(k, diff(k, c));
    expect(receive(k, c, 'wines', [{ ...mine }])).toBe(false);
    expect(receive(k, c, 'wines', [{ ...mine, qty: 9 }, wine({ id: 'z' })])).toBe(true);
    expect(c.wines[0]).toBe(mine); expect(mine.qty).toBe(9); expect(diff(k, c)).toEqual([]);
  });
  it('ignore une fiche invalide venue du réseau', () => { const c = emptyCellar(); receive(nothingKnown(), c, 'wines', [{ ...wine(), photo: 'https://x.test/a' }]); expect(c.wines).toEqual([]); });
  it('transfère la cave locale', () => {
    const vide = emptyCellar(), local = emptyCellar(); local.wines = [wine({ slots: ['a:0:0:0'] })]; local.opened = [{ ...at }];
    adopt(vide, structuredClone(local)); expect(vide.wines[0]!.slots).toEqual(['a:0:0:0']);
    const plein = emptyCellar(); plein.wines = [wine({ id: 'x', slots: ['a:0:0:0'] })]; adopt(plein, structuredClone(local));
    expect(plein.wines.map(w => w.slots.length)).toEqual([1, 0]); expect(plein.opened).toHaveLength(1);
  });
});
describe('LWIN en français', () => {
  it.each([
    ['Burgundy, Gevrey-Chambertin', 'Red', 'Bourgogne, Gevrey-Chambertin · Rouge'],
    ['Burgundy, Bourgogne', 'White', 'Bourgogne · Blanc'],
    ['Rhone, Cotes du Rhone', 'Rose', 'Rhône, Côtes du Rhône · Rosé'],
    ['Burgundy, Savigny-les-Beaune', '', 'Bourgogne, Savigny-lès-Beaune'],
    ['Central Valley, Maipo Valley', 'Red', 'Vallée centrale, Vallée du Maipo · Rouge'],
    ['California, Napa Valley', 'Red', 'Californie, Napa Valley · Rouge'],
    ['Rhone, Cote Rotie', 'Red', 'Rhône, Côte Rôtie · Rouge'],
    ['Rioja', 'Red', 'Rioja · Rouge'],
    ['', '', ''],
  ])('%s %s', (region, color, out) => expect(lwinDetail({ region, color })).toBe(out));
});
