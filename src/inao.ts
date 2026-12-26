import data from './inao.json';
import { cleanAppellation } from './logic';
import type { Color } from './types';

/** Appellations de vin françaises : nom officiel, AOC ou IGP, et couleurs si la liste les cite toutes. Source : INAO, Licence Ouverte. */
export const inao = data as unknown as [name: string, sign: string, colors?: string][];
const byName = new Map(inao.map(x => [cleanAppellation(x[0]), x]));

/** Nom officiel, seulement si c'est le même nom à l'écriture près. Vide sinon : rien n'est deviné. */
export const officialName = (s: string) => byName.get(cleanAppellation(s))?.[0] ?? '';
/** Types de vin cités pour cette appellation. La liste en oublie parfois : une couleur absente peut exister. */
export const citedColors = (s: string) => (byName.get(cleanAppellation(s))?.[2]?.split(',') ?? []) as Color[];

/** Lettres à changer, ajouter, ôter ou inverser pour passer de `a` à `b`. S'arrête au-delà de `max`. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let old: number[] = [], prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1]; let d = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, old[j - 2]! + 1);
      row.push(d);
    }
    if (Math.min(...row) > max) return max + 1; old = prev; prev = row;
  }
  return prev[b.length]!;
}
const names = [...byName.keys()], tight = names.map(n => n.replace(/ /g, ''));
/** Nom officiel à une ou deux lettres près, s'il n'y en a qu'un. À faire confirmer. `known` : noms justes d'une autre source, à ne pas corriger. */
export function nearName(s: string, known?: Set<string>): string {
  const a = cleanAppellation(s), t = a.replace(/ /g, ''); if (t.length < 6 || byName.has(a) || known?.has(a) || names.some(n => n.startsWith(`${a} `))) return '';
  const limit = t.length < 12 ? 1 : 2; let best = limit + 1, found: string[] = [];
  for (let i = 0; i < tight.length; i++) { const d = distance(t, tight[i]!, Math.min(best, limit)); if (d < best) { best = d; found = [names[i]!]; } else if (d === best && found.length) found.push(names[i]!); }
  return found.length === 1 ? byName.get(found[0]!)![0] : '';
}
