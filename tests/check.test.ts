import { describe, expect, it } from 'vitest';
import { appellationOf, apply, candidates, colorOf, missing, propose, recognized, type Gap } from '../src/check';
import { indexLwin } from '../src/logic';
import { parsePicks } from '../src/scan';
import type { LwinRow, Wine } from '../src/types';

const wine = (o: Partial<Wine> = {}): Wine => ({ id: 'w', producer: '', cuvee: '', appellation: '', vintage: 2015, color: null, alcohol: '', format: '', qty: 1, slots: [], notes: '', price: '', photo: '', lwin: '', origin: 'scan', from: null, to: null, addedAt: '', ...o });
const row = (id: string, name: string, producer: string, region: string, color: string): LwinRow => ({ id, name, producer, region, color });
const many = (n: number, region: string, color: string) => Array.from({ length: n }, (_, i) => row(`x${region}${i}`, `Autre ${i}`, `Autre ${i}`, region, color));
const base = indexLwin([
  row('1', 'Chateau Angludet, Margaux', 'Angludet', 'Bordeaux, Margaux', 'Red'), row('2', "La Ferme d'Angludet, Margaux", 'Angludet', 'Bordeaux, Margaux', 'Red'),
  row('14', "La Reserve d'Angludet, Margaux", 'Angludet', 'Bordeaux, Margaux', 'Red'), row('15', "Clairet d'Angludet, Margaux", 'Angludet', 'Bordeaux, Margaux', 'Red'), row('16', "Moulin d'Angludet, Clos Nord, Margaux", 'Angludet', 'Bordeaux, Margaux', 'Red'),
  row('17', 'Domaine Tempier, Migoua, Bandol', 'Tempier', 'Provence, Bandol', 'Red'), row('18', 'Bollinger, R.D., Champagne', 'Bollinger', 'Champagne', 'White'),
  row('3', 'Domaine Tempier, Tourtine, Bandol', 'Tempier', 'Provence, Bandol', 'Red'), row('4', 'Domaine Tempier, Rose, Bandol', 'Tempier', 'Provence, Bandol', 'Rose'),
  row('5', 'Bollinger, Special Cuvee', 'Bollinger', 'Champagne', 'White'), row('6', 'Bollinger, La Grande Annee Rose', 'Bollinger', 'Champagne', 'Rose'),
  row('7', 'Chateau Guiraud, Sauternes', 'Guiraud', 'Bordeaux, Sauternes', 'White'),
  row('8', 'Chateau Vague', 'Vague', 'Bordeaux', 'Red'),
  row('9', 'Domaine Huet, Vouvray, Mont Sec', 'Huet', 'Loire, Vouvray', 'White'),
  row('10', 'Chateau Latour, Pauillac', 'Latour', 'Bordeaux, Pauillac', 'Red'), row('11', 'Louis Latour, Corton-Charlemagne Grand Cru', 'Louis Latour', 'Burgundy, Corton-Charlemagne', 'White'),
  row('12', 'Domaine Givre, Givry', 'Givre', 'Burgundy, Givry', 'Red'), row('13', 'Clos Petillant, Mousseux Rouge, Anjou', 'Clos Petillant', 'Loire, Anjou', 'Red'),
  ...many(30, 'Bordeaux, Margaux', 'Red'), ...many(30, 'Rhone, Tavel', 'Rose'), ...many(6, 'Rhone, Tavel', 'Red'),
]);
const seen = (w: Partial<Wine>) => Object.fromEntries(propose(wine(w), base).map(p => [p.field, [p.value, p.sure]]));

describe('fiche incomplète', () => {
  const full = { producer: 'Angludet', appellation: 'Margaux', color: 'rouge' as const };
  it('complète avec domaine, appellation, millésime et type', () => expect(missing(wine(full))).toEqual([]));
  it('une cuvée sans domaine suffit à nommer le vin', () => expect(missing(wine({ ...full, producer: '', cuvee: 'Clos X' }))).toEqual([]));
  it('dit chaque manque, dans l’ordre de la fiche', () => expect(missing(wine({ vintage: null }))).toEqual(['producer', 'appellation', 'vintage', 'color'] satisfies Gap[]));
  it('un vin déclaré sans millésime n’est pas incomplet', () => { for (const notes of ['Sans millésime', 'Cadeau. sans millesime', 'Non millésimé']) expect(missing(wine({ ...full, vintage: null, notes }))).toEqual([]); });
});

describe('ce que la base et le guide permettent de dire', () => {
  it('type sûr quand l’appellation n’en a qu’un, d’après le guide et la base', () => expect(seen({ producer: 'Inconnu', appellation: 'Margaux' })).toEqual({ color: ['rouge', true] }));
  it('mais à vérifier si la base le contredit', () => expect(seen({ producer: 'Inconnu', appellation: 'Tavel' })).toEqual({ color: ['rosé', false] }));
  it('l’appellation Champagne suffit à dire « effervescent »', () => expect(seen({ producer: 'Inconnu', appellation: 'Champagne' })).toEqual({ color: ['effervescent', true] }));
  it('une appellation retrouvée par le domaine n’est jamais sûre, ni le type qui en découle', () => expect(seen({ producer: 'Château Angludet' })).toEqual({ appellation: ['Margaux', false], color: ['rouge', false] }));
  it('une ou deux lignes du domaine ne suffisent pas', () => { for (const producer of ['Château Latour', 'Château Guiraud', 'Domaine Givre']) expect(seen({ producer })).toEqual({}); });
  it('sauf si la cuvée est reconnue', () => expect(seen({ producer: 'Domaine Huet', cuvee: 'Le Mont' })).toEqual({ appellation: ['Vouvray', false] }));
  it('un domaine peut faire plusieurs couleurs : sans la cuvée, pas de type', () => { expect(seen({ producer: 'Domaine Tempier' })).toEqual({ appellation: ['Bandol', false] }); expect(seen({ producer: 'Domaine Tempier', appellation: 'Bandol' })).toEqual({}); });
  it('avec la cuvée, le type est proposé, à vérifier', () => expect(seen({ producer: 'Domaine Tempier', cuvee: 'La Tourtine', appellation: 'Bandol' })).toEqual({ color: ['rouge', false] }));
  it('une cuvée « Blanc » n’est pas rapprochée du rouge du même nom', () => expect(seen({ producer: 'Domaine Tempier', cuvee: 'La Tourtine Blanc', appellation: 'Bandol' })).toEqual({}));
  it('la liste de l’INAO suffit à proposer un type, pas à le dire sûr sans la base', () => expect(seen({ producer: 'Inconnu', appellation: 'Languedoc Montpeyroux' })).toEqual({ color: ['rouge', false] }));
  it('si l’INAO cite plusieurs couleurs, pas de type', () => expect(seen({ producer: 'Inconnu', appellation: 'Minervois' })).toEqual({}));
  it('une appellation mal écrite : le nom officiel est proposé, jamais sûr', () => {
    const w = wine({ producer: 'Inconnu', appellation: 'Vaqueyras', color: 'rouge' }), p = propose(w, base);
    expect(p).toEqual([{ field: 'appellation', value: 'Vacqueyras', was: 'Vaqueyras', sure: false, source: 'liste officielle de l’INAO' }]);
    const undo = apply(w, p); expect(w.appellation).toBe('Vacqueyras'); undo(); expect(w.appellation).toBe('Vaqueyras');
  });
  it('mais pas si la fiche a changé entre-temps', () => { const w = wine({ appellation: 'Vaqueyras' }), p = propose(w, base); w.appellation = 'Gigondas'; apply(w, p); expect(w.appellation).toBe('Gigondas'); });
  it('ni si l’appellation est bonne, ou étrangère', () => { for (const appellation of ['MARGAUX', 'St Joseph', 'Barolo']) expect(propose(wine({ producer: 'Inconnu', appellation, color: 'rouge' }), base)).toEqual([]); });
  it('ne propose rien pour un champ déjà rempli', () => expect(seen({ producer: 'Château Angludet', appellation: 'Margaux', color: 'rouge' })).toEqual({}));
  it('une appellation contraire à la base ne donne pas le type de ses lignes', () => expect(seen({ producer: 'Domaine Tempier', cuvee: 'Tourtine', appellation: 'Chinon' })).toEqual({}));
  it('champagne rosé : effervescent, jamais « rosé »', () => expect(seen({ producer: 'Bollinger', cuvee: 'La Grande Année Rosé' })).toEqual({ appellation: ['Champagne', false], color: ['effervescent', false] }));
  it('une appellation hors du guide est reprise de la base', () => expect(seen({ producer: 'Clos Pétillant', cuvee: 'Mousseux' })).toEqual({ appellation: ['Anjou', false] }));
  it('un vin sans aucun nom ne donne pas de domaine au hasard', () => expect(seen({ appellation: 'Bandol', color: 'rouge' })).toEqual({}));
  it('jamais de millésime', () => expect(seen({ producer: 'Château Angludet', vintage: null })).not.toHaveProperty('vintage'));
  it('chaque proposition dit sa source', () => { for (const p of [...propose(wine({ producer: 'Château Angludet' }), base), ...propose(wine({ producer: 'Inconnu', appellation: 'Margaux' }), base)]) expect(p.source).toMatch(/LWIN|guide/); });
});

describe('lire une ligne LWIN', () => {
  const read = (id: string) => { const r = base.rows.find(x => x.id === id)!; return [appellationOf(r), colorOf(r)]; };
  it.each([['7', 'Sauternes', 'moelleux'], ['8', '', 'rouge'], ['9', 'Vouvray', ''], ['11', 'Corton-Charlemagne', 'blanc'], ['12', 'Givry', 'rouge'], ['13', 'Anjou', ''], ['5', 'Champagne', 'effervescent']])('ligne %s : %s, %s', (id, app, color) => expect(read(id)).toEqual([app, color]));
});

describe('l’IA reconnaît, elle n’écrit pas', () => {
  const w = wine({ producer: 'Domaine Tempier' });
  it('elle choisit parmi les lignes du bon domaine', () => expect(candidates(w, base).map(r => r.id).sort()).toEqual(['17', '3', '4']));
  it('sa réponse donne les valeurs de la ligne, à vérifier', () => expect(recognized(w, base.rows.find(r => r.id === '4')!, base).map(p => [p.field, p.value, p.sure])).toEqual([['appellation', 'Bandol', false], ['color', 'rosé', false]]));
  it('un numéro hors de la liste est refusé', () => {
    const lists = [['3', '4'], ['5']];
    expect(parsePicks('[{"vin":1,"ligne":"4"},{"vin":2,"ligne":"3"},{"vin":9,"ligne":"5"}]', lists)).toEqual(['4', '']);
    expect(parsePicks('[{"vin":1,"ligne":"aucune"}]', lists)).toEqual(['', '']); expect(() => parsePicks('oups', lists)).toThrow(/illisible/);
  });
});

describe('valider', () => {
  it('remplit les champs vides et rend de quoi annuler', () => {
    const w = wine({ producer: 'Château Angludet' }), undo = apply(w, propose(w, base)); expect(w).toMatchObject({ appellation: 'Margaux', color: 'rouge', vintage: 2015 }); undo(); expect(w).toMatchObject({ appellation: '', color: null });
  });
  it('ne remplace pas un champ rempli entre-temps', () => { const w = wine({ producer: 'Château Angludet' }), l = propose(w, base); w.color = 'blanc'; apply(w, l); expect(w).toMatchObject({ appellation: 'Margaux', color: 'blanc' }); });
});
