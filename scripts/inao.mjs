// Convertit la liste officielle de l'INAO en src/inao.json : noms des appellations de vin, et couleurs quand elles sont toutes citées.
// Usage : node scripts/inao.mjs <aires-produits.csv> <registre-ue.json> [sortie]
// CSV : https://www.data.gouv.fr/datasets/aires-et-produits-aoc-aop-et-igp/ (INAO, Licence Ouverte)
// Registre : https://webgate.ec.europa.eu/eambrosia-api/api/v1/geographical-indications (Commission européenne). Il dit quels noms sont des vins, et ajoute ceux que la liste de l'INAO n'a pas (« Alsace », « Rosé d'Anjou »).
import { readFileSync, writeFileSync } from 'node:fs';
const [csv, eu, out = 'src/inao.json'] = process.argv.slice(2);
if (!csv || !eu) { console.error('Usage : node scripts/inao.mjs <aires-produits.csv> <registre-ue.json>'); process.exit(1); }
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();
const names = s => s.split(/\s+ou\s+|\s+\/\s+/).map(x => x.trim()).filter(Boolean);
const register = JSON.parse(readFileSync(eu, 'utf8')).filter(g => g.productType === 'WINE' && g.countries.includes('FR') && g.status === 'registered').flatMap(g => g.protectedNames.flatMap(names).map(n => [n, g.giType === 'PDO' ? 'AOC' : 'IGP']));
const wines = register.map(x => norm(x[0]));
const isWine = n => { const a = norm(n); return wines.some(w => a === w || a.startsWith(w + ' ')); };

const areas = new Map();
for (const l of new TextDecoder('windows-1252').decode(readFileSync(csv)).split(/\r?\n/).slice(1)) {
  const [, area, fr, ue, , product] = l.split(';').map(x => x?.trim().replace(/^"|"$/g, '').replace(/\\+'/g, "'").replace(/\s+/g, ' ').trim());
  if (!area || !product || !['AOP', 'IGP'].includes(ue) || !isWine(names(area)[0])) continue;
  const key = area.replace(/\s*\(.*\)$/, '').replace(/ (blanc|rouge|rosé)$/, '');
  const a = areas.get(key) ?? { sign: fr === 'AOC' ? 'AOC' : 'IGP', products: [] }; a.products.push(product); areas.set(key, a);
}
/** Type de vin d'un produit, d'après ce qui suit le nom de l'appellation. Vide si rien n'est dit ou au moindre doute. */
function kind(area, product) {
  const p = norm(product), a = norm(area).split(' '); let rest = p.split(' ');
  for (const t of a) { const i = rest.indexOf(t); if (i >= 0) rest.splice(i, 1); }
  const s = ` ${rest.join(' ')} `;
  if (/\b(mousseux|cremant|petillant|perlant|ancestrale)\b/.test(p)) return 'effervescent';
  if (/ (vendanges tardives|grains nobles|paille|liquoreux|moelleux|doux|sucres|liqueur|surmuri|surmuris) /.test(s)) return 'moelleux';
  if (/ clairet /.test(s)) return '';
  const c = [/ rouge /.test(s) && 'rouge', / blanc /.test(s) && 'blanc', / (rose|gris) /.test(s) && 'rosé', / jaune /.test(s) && 'blanc'].filter(Boolean);
  return c.length === 1 ? c[0] : '';
}
/** Autres noms officiels de la même appellation, chacun écrit comme sur l'étiquette. */
const ALSO = {
  'Côtes de Bourg, Bourg et Bourgeais': ['Côtes de Bourg', 'Bourg'], Moulis: ['Moulis', 'Moulis-en-Médoc'], Hermitage: ['Hermitage', 'Ermitage'], 'Crozes-Hermitage': ['Crozes-Hermitage', 'Crozes-Ermitage'],
  'Muscat de Frontignan ou Frontignan ou Vin de Frontignan': ['Muscat de Frontignan', 'Frontignan'], 'Pouilly-Fumé ou Blanc Fumé de Pouilly et Pouilly-sur-Loire': ['Pouilly-Fumé', 'Blanc Fumé de Pouilly', 'Pouilly-sur-Loire'],
};
function spellings(area) {
  if (ALSO[area]) return ALSO[area];
  const corse = /^Vin de Corse ou Corse(.*)$/.exec(area); if (corse) return [`Vin de Corse${corse[1]}`, `Corse${corse[1]}`];
  const cdb = /^Côtes de Bordeaux (.+)$/.exec(area); if (cdb) return [area, `${cdb[1]} Côtes de Bordeaux`];
  return [names(area)[0]];
}
const list = [...areas].flatMap(([area, { sign, products }]) => {
  const k = products.map(p => kind(area, p)), colors = k.every(Boolean) ? [...new Set(k)].sort() : [];
  return spellings(area).map(n => [n, sign, ...(colors.length ? [colors.join(',')] : [])]);
}).concat([['Graves supérieures', 'AOC']]);
const have = new Set(list.map(x => norm(x[0])));
for (const x of register) if (!have.has(norm(x[0]))) { have.add(norm(x[0])); list.push(x); }
list.sort((a, b) => a[0].localeCompare(b[0], 'fr'));
writeFileSync(out, '[\n' + list.map(x => JSON.stringify(x)).join(',\n') + '\n]\n'); console.log(`${list.length} appellations de vin, ${list.filter(x => x[2]).length} avec toutes leurs couleurs.`);
