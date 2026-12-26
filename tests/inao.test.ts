import { describe, expect, it } from 'vitest';
import { citedColors, inao, nearName, officialName } from '../src/inao';
import { cleanAppellation, guide } from '../src/logic';
import { parseLabel } from '../src/scan';

describe('liste officielle de l’INAO', () => {
  it('contient des vins, pas des fromages ni des eaux-de-vie', () => {
    expect(inao.length).toBeGreaterThan(1400);
    for (const n of ['Comté', 'Roquefort', 'Cognac', 'Rigotte de Condrieu', 'Ail blanc de Lomagne', 'Cantal']) expect(officialName(n)).toBe('');
  });
  it('un nom n’y figure qu’une fois', () => expect(new Set(inao.map(x => cleanAppellation(x[0]))).size).toBe(inao.length));
  it('connaît les appellations du guide, sauf un cépage ou une couleur ajoutés', () =>
    expect(guide.map(g => g.name).filter(n => !officialName(n))).toEqual(['Alsace sylvaner', 'Alsace riesling', 'Alsace gewurztraminer', 'Bordeaux blanc', 'Bordeaux rosé', 'Corbières-boutenac']));
});

describe('écrire le nom officiel', () => {
  it.each([['SAINT JOSEPH', 'Saint-Joseph'], ['st-joseph', 'Saint-Joseph'], ['Appellation Faugères Contrôlée', 'Faugères'], ['COTES DU RHONE', 'Côtes du Rhône'], ['Appellation d’Origine Protégée Bandol', 'Bandol'],
    ['chablis 1er cru', 'Chablis premier cru'], ['Castillon Côtes de Bordeaux', 'Castillon Côtes de Bordeaux'], ['Moulis-en-Médoc', 'Moulis-en-Médoc'], ['Pays d’Oc IGP', 'Pays d’Oc']])('%s : %s', (a, b) => expect(officialName(a).replace("'", '’')).toBe(b));
  it.each(['', 'Barolo', 'Faugère', 'Bourgogne Vieilles Vignes', 'Vin de France'])('« %s » n’est pas deviné', a => expect(officialName(a)).toBe(''));
});

describe('nom proche, à confirmer', () => {
  it.each([['Faugère', 'Faugères'], ['Gevrey-Chambertain', 'Gevrey-Chambertin'], ['Sint-Joseph', 'Saint-Joseph'], ['Vaqueyras', 'Vacqueyras'], ['Chateauneuf du Papes', 'Châteauneuf-du-Pape']])('%s : %s', (a, b) => expect(nearName(a)).toBe(b));
  it('rien pour un nom exact, trop court, étranger ou trop loin', () => { for (const a of ['Faugères', 'Graves', 'Barolo', 'Rioja', 'Aude', 'Vin de France', 'Bourgogne Vieilles Vignes', 'Bordeaux blanc', '']) expect(nearName(a)).toBe(''); });
  it('rien si c’est le début d’un autre nom', () => expect(nearName('Montagne')).toBe(''));
  it('un nom que LWIN connaît n’est pas corrigé', () => expect(nearName('Faugère', new Set(['faugere']))).toBe(''));
});

describe('couleurs citées', () => {
  it('toutes les couleurs, ou rien quand la liste ne les dit pas', () => {
    expect(citedColors('Bandol')).toEqual(['blanc', 'rosé', 'rouge']); expect(citedColors('Languedoc Montpeyroux')).toEqual(['rouge']);
    for (const n of ['Pauillac', 'Vouvray', 'Barolo']) expect(citedColors(n)).toEqual([]);
  });
  it('un crémant est effervescent, même rosé', () => expect(citedColors('Crémant de Loire')).toEqual(['effervescent']));
  it('les vins répartis sur deux lignes sont réunis', () => expect(citedColors('Saumur')).toEqual(['blanc', 'rosé', 'rouge']));
});

it('le scan écrit le nom officiel, et laisse tel quel ce qu’il ne connaît pas', () => {
  const read = (appellation: string) => parseLabel(JSON.stringify({ producer: 'X', appellation })).appellation;
  expect(read('APPELLATION SAINT-JOSEPH CONTRÔLÉE')).toBe('Saint-Joseph'); expect(read('Barolo')).toBe('Barolo'); expect(read('Faugère')).toBe('Faugère');
});
