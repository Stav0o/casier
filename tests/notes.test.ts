import { describe, expect, it } from 'vitest';
import { openBottle, putBack } from '../src/moves';
import { isBlank, journal, keepNotes, rebuy, removeNote, setNote } from '../src/notes';
import { emptyCellar, exportCellar, parseBackup, validTasting } from '../src/store';
import { adopt, diff, nothingKnown, receive, remember } from '../src/sync';
import type { Cellar, Tasting, Wine } from '../src/types';

const wine = (o: Partial<Wine> = {}): Wine => ({ id: 'w', producer: 'Test', cuvee: '', appellation: 'Margaux', vintage: 2015, color: 'rouge', alcohol: '', format: '', qty: 2, slots: [], notes: '', price: '', photo: '', lwin: '', origin: 'manuel', from: null, to: null, addedAt: '', ...o });
const cave = (...wines: Wine[]): Cellar => ({ ...emptyCellar(), wines });
const say = (o: Partial<Tasting> = {}) => ({ stars: 4, text: 'Très bon', photo: '', again: true, ...o });
const T = (o: Partial<Tasting> = {}): Tasting => ({ id: 'o1', wineId: 'w', title: 'Test 2015', date: '2026-12-26', stars: 3, text: '', photo: '', again: null, at: 100, ...o });

describe('carnet', () => {
  const opened = () => { const c = cave(wine({ slots: ['a:0:0:0'] })), x = openBottle(c, 'w', '2026-12-26', 'a:0:0:0')!; return { c, x }; };
  it('note une bouteille sortie, puis modifie la même note', () => {
    const { c, x } = opened(); setNote(c, x.openedId, say(), 1000);
    expect(journal(c)[0]).toMatchObject({ id: x.openedId, title: 'Test 2015', date: '2026-12-26', note: { stars: 4, again: true } });
    setNote(c, x.openedId, say({ stars: 2 }), 900); expect(c.tastings).toHaveLength(1);
    expect(c.tastings[0]).toMatchObject({ stars: 2, at: 1001 });
    removeNote(c, x.openedId); expect(journal(c)).toMatchObject([{ note: null }]);
  });
  it('annuler la sortie efface la note, mais seulement si l’annulation aboutit', () => {
    const { c, x } = opened(); setNote(c, x.openedId, say(), 1);
    const gone = structuredClone(c); gone.wines = [];
    expect(putBack(gone, x)).toBe('supprime'); expect(gone.tastings).toHaveLength(1);
    expect(putBack(c, x)).toBe('ok'); expect(c.tastings).toEqual([]);
  });
  it('une note reste lisible si la sortie a disparu de l’historique', () => {
    const { c, x } = opened(); setNote(c, x.openedId, say(), 1); c.opened = [];
    expect(journal(c)).toMatchObject([{ title: 'Test 2015', note: { text: 'Très bon' } }]);
    setNote(c, x.openedId, say({ text: 'Revu' }), 2); expect(c.tastings).toMatchObject([{ text: 'Revu', title: 'Test 2015' }]);
  });
  it('les plus récentes d’abord, et les anciennes entrées sans identifiant peuvent être notées', () => {
    const c = cave(); c.opened = [{ wineId: 'w', title: 'B', date: '2026-02-01', note: '' }, { wineId: 'w', title: 'A', date: '2026-01-01', note: '' }];
    const j = journal(c); expect(j.map(e => e.title)).toEqual(['B', 'A']); setNote(c, j[1]!.id, say(), 1); expect(journal(c)[1]!.note).not.toBeNull();
  });
  it('à racheter : la dernière réponse compte', () => {
    const c = cave(); c.tastings = [T({ id: '1', wineId: 'a', date: '2026-01-01', again: true }), T({ id: '2', wineId: 'a', date: '2026-02-01', again: false }), T({ id: '3', wineId: 'b', date: '2026-01-01', again: true }), T({ id: '4', wineId: 'b', date: '2026-03-01', again: null })];
    expect(rebuy(c).map(e => e.id)).toEqual(['3']);
  });
});

describe('carnet : copie de secours et compte', () => {
  it('restaurer une copie garde les notes, dans leur version la plus récente', () => {
    const c = cave(); c.tastings = [T({ id: '1', at: 5, text: 'copie' }), T({ id: '2', at: 9, text: 'copie' })];
    keepNotes(c, [T({ id: '1', at: 7, text: 'actuelle' }), T({ id: '2', at: 3, text: 'actuelle' }), T({ id: '3' })]);
    expect(c.tastings.map(t => [t.id, t.text])).toEqual([['1', 'actuelle'], ['2', 'copie'], ['3', '']]);
  });
  it('sauvegarde et restaure les notes, et accepte une ancienne copie', () => {
    const c = cave(wine()); c.tastings = [T({ photo: 'data:image/jpeg;base64,AA' })]; expect(parseBackup(exportCellar(c))).toEqual(c);
    const { tastings: _t, ...old } = c; expect(parseBackup(JSON.stringify({ app: 'casier', ...old })).tastings).toEqual([]);
    expect(() => parseBackup(JSON.stringify({ app: 'casier', ...c, tastings: [{ id: 1 }] }))).toThrow();
  });
  it('refuse une note mal formée', () => {
    expect(validTasting(T())).toBe(true);
    for (const o of [{ stars: 6 }, { stars: 2.5 }, { again: 'oui' }, { photo: 'https://x' }, { at: 'hier' }, { text: null }]) expect(validTasting({ ...T(), ...o }), JSON.stringify(o)).toBe(false);
  });
  it('la note part à part, sans toucher à l’entrée d’historique', () => {
    const c = cave(wine()), k = nothingKnown(); remember(k, diff(k, c));
    const x = openBottle(c, 'w', '2026-12-26', null)!; expect(diff(k, c).map(o => o.col).sort()).toEqual(['opened', 'wines']); remember(k, diff(k, c));
    setNote(c, x.openedId, say(), 5); const ops = diff(k, c); expect(ops.map(o => o.col)).toEqual(['tastings']);
    expect(Object.keys(ops[0]!.data!).sort()).toEqual(['again', 'at', 'date', 'id', 'photo', 'stars', 'text', 'title', 'wineId']);
    remember(k, ops); removeNote(c, x.openedId); expect(diff(k, c)).toEqual([{ col: 'tastings', id: x.openedId, data: null }]);
  });
  it('une note gardée sur l’appareil survit à ce que le compte envoie, et reste à envoyer', () => {
    const c = cave(), k = nothingKnown(); receive(k, c, 'tastings', [T({ id: 'autre' })], [T({ at: 200, text: 'ici' })]);
    expect(c.tastings.map(t => t.id).sort()).toEqual(['autre', 'o1']); expect(diff(k, c).filter(o => o.col === 'tastings').map(o => o.id)).toEqual(['o1']);
  });
  it('entre deux versions d’une note, la plus récente gagne', () => {
    const c = cave(), k = nothingKnown();
    receive(k, c, 'tastings', [T({ at: 300, text: 'compte' })], [T({ at: 200, text: 'ici' })]); expect(c.tastings).toMatchObject([{ text: 'compte' }]);
    receive(k, c, 'tastings', [T({ at: 300, text: 'compte' })], [T({ at: 400, text: 'ici' })]); expect(c.tastings).toMatchObject([{ text: 'ici' }]);
  });
  it('ajoute au compte les notes de l’appareil, même venues d’une ancienne cave sans carnet', () => {
    const a = cave(wine()), l = cave(wine({ id: 'l' })); l.tastings = [T()]; adopt(a, l); expect(a.tastings).toHaveLength(1); adopt(a, l); expect(a.tastings).toHaveLength(1);
    const { tastings: _t, ...old } = cave(wine({ id: 'm' })); adopt(a, old as Cellar); expect(a.tastings).toHaveLength(1);
    const e = emptyCellar(); adopt(e, old as Cellar); expect(e.tastings).toEqual([]);
  });
});

describe('plat servi', () => {
  const opened = (food = '') => { const c = cave(wine()), x = openBottle(c, 'w', '2026-12-26', null, food)!; return { c, id: x.openedId }; };
  it('la sortie retient le plat, prêt pour la note', () => { const { c } = opened('gibier'); expect(journal(c)[0]).toMatchObject({ served: 'gibier', note: null }); });
  it('un ancien texte dans l’historique n’est pas pris pour un plat', () => expect(journal(opened('bu trop chaud').c)[0]!.served).toBe(''));
  it('se note, se relit et s’efface', () => {
    const { c, id } = opened(); setNote(c, id, say({ food: 'gibier', dish: 'civet' }), 1); expect(journal(c)[0]!.note).toMatchObject({ food: 'gibier', dish: 'civet' });
    setNote(c, id, say(), 2); expect(c.tastings[0]).not.toHaveProperty('food'); expect(c.tastings[0]).not.toHaveProperty('dish');
  });
  it('un plat seul suffit pour une note', () => { const none = { stars: 0, text: '', photo: '', again: null }; expect(isBlank({ ...none, food: 'gibier' })).toBe(false); expect(isBlank({ ...none, dish: 'civet' })).toBe(false); expect(isBlank({ ...none, food: '', dish: ' ' })).toBe(true); });
  it('part dans le compte, mais une note sans plat reste comme avant', () => {
    const c = cave(); c.tastings = [T({ id: 'avec', food: 'gibier', dish: 'civet' }), T({ id: 'sans' })];
    const ops = diff(nothingKnown(), c).filter(o => o.col === 'tastings'), of = (id: string) => ops.find(o => o.id === id)!.data!;
    expect(of('avec')).toMatchObject({ food: 'gibier', dish: 'civet' }); expect(Object.keys(of('sans')).sort()).toEqual(['again', 'at', 'date', 'id', 'photo', 'stars', 'text', 'title', 'wineId']);
  });
  it('un plat effacé sur un autre appareil ne revient pas', () => {
    const c = cave(), known = nothingKnown(); receive(known, c, 'tastings', [T({ food: 'gibier' })]); receive(known, c, 'tastings', [T({ at: 200 })]);
    expect(c.tastings[0]).not.toHaveProperty('food'); expect(diff(known, c).filter(o => o.col === 'tastings')).toEqual([]);
  });
  it('une note encore en attente d’envoi garde son plat, même reçue plusieurs fois', () => {
    const c = cave(), known = nothingKnown(), waiting = [T({ food: 'gibier', dish: 'civet' })];
    receive(known, c, 'tastings', [], waiting); receive(known, c, 'tastings', [], waiting);
    expect(c.tastings[0]).toMatchObject({ food: 'gibier', dish: 'civet' }); expect(waiting[0]).toMatchObject({ food: 'gibier' });
  });
  it('contrôlé dans une copie de secours', () => { expect(validTasting(T({ food: 'gibier', dish: 'civet' }))).toBe(true); expect(validTasting({ ...T(), food: 3 })).toBe(false); expect(validTasting({ ...T(), dish: null })).toBe(false); });
});
