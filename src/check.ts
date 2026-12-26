import { cleanAppellation, findGuide, matchLwin, norm, type GuideEntry, type LwinIndex } from './logic';
import { citedColors, nearName, officialName } from './inao';
import { placeFr } from './lwin-fr';
import type { Color, LwinRow, Wine } from './types';

/** Contrôle de la cave : fiches incomplètes, et ce que la base LWIN et le guide permettent de remplir. Rien n'est inventé. */
export type Gap = 'producer' | 'appellation' | 'vintage' | 'color';
export const GAPS: Record<Gap, string> = { producer: 'domaine', appellation: 'appellation', vintage: 'millésime', color: 'type de vin' };
/** « Sans millésime », écrit dans les notes : lisible par l'utilisateur, et suivi sur tous ses appareils. */
export const NO_VINTAGE = 'Sans millésime';
export function missing(w: Wine): Gap[] {
  const l: Gap[] = [];
  if (!w.producer && !w.cuvee) l.push('producer');
  if (!w.appellation) l.push('appellation');
  if (!w.vintage && !/\b(sans|non) millesimee?\b/.test(norm(w.notes))) l.push('vintage');
  if (!w.color) l.push('color');
  return l;
}

/** `sure` : cochée d'avance. `was` : valeur à remplacer, pour une appellation mal écrite. */
export interface Proposal { field: 'appellation' | 'color'; value: string; sure: boolean; source: string; was?: string }

/** Appellation d'une ligne LWIN, ou vide si elle ne donne qu'une région. */
export function appellationOf(r: LwinRow): string {
  const text = norm(`${r.name} ${r.region}`);
  if (r.region.startsWith('Champagne')) return text.includes('coteaux champenois') ? 'Coteaux Champenois' : 'Champagne';
  const place = r.region.split(', ').slice(1).join(', ') || (r.region === "Pays d'Oc" ? r.region : '');
  // En Alsace, le lieu est un grand cru ou un village, pas l'appellation.
  if (!place || (r.region.startsWith('Alsace') && !text.includes('cremant'))) return '';
  return officialName(place) || (findGuide(place)?.name ?? placeFr(r.region));
}
const kinds = (e: GuideEntry) => new Set([...Object.keys(e.garde), ...Object.keys(e.temp), ...Object.keys(e.colors ?? {})]);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const BUBBLES = /\b(mousseux|petillant|perlant|sparkling|brut|spumante|frizzante|prosecco|cava|sekt|lambrusco|franciacorta|asti|methode|clairette|blanquette)\b/;
const FORTIFIED = /\b(port|porto|banyuls|maury|rivesaltes|rasteau|madeira|marsala|recioto|doux|moelleux|liquoreux)\b/;
/** Type de vin d'une ligne LWIN. La base dit « White » pour un blanc sec, un liquoreux ou un champagne : vide au moindre doute. */
export function colorOf(r: LwinRow): Color | '' {
  const text = norm(`${r.name} ${r.region}`), app = appellationOf(r);
  if (app === 'Champagne' || /\bcremant\b/.test(text)) return 'effervescent';
  if (BUBBLES.test(text)) return '';
  if (r.color === 'Rose') return 'rosé';
  if (r.color === 'Red') return FORTIFIED.test(text) ? '' : 'rouge';
  if (r.color !== 'White') return '';
  const e = app ? findGuide(app) : null;
  if (e?.garde.moelleux && same(e.garde.moelleux, e.garde.blanc)) return 'moelleux';
  if (FORTIFIED.test(text)) return '';
  if (r.region.startsWith('Burgundy')) return 'blanc';
  const k = e && kinds(e); return k && k.has('blanc') && !k.has('moelleux') && !k.has('effervescent') ? 'blanc' : '';
}

const SKIP = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'et', 'vin', 'vins', 'chateau', 'domaine', 'cuvee', 'grand', 'premier', 'cru', 'classe', 'rouge', 'blanc', 'rose']);
const words = (s: string) => [...new Set(norm(s).split(' ').filter(t => t && !SKIP.has(t)))];
const estate = (r: LwinRow) => norm(r.name.split(',')[0]!);
const SAME: Record<Color, string[]> = { rouge: ['Red'], blanc: ['White'], rosé: ['Rose'], moelleux: ['White'], effervescent: ['White', 'Rose', 'Red'] };
/** Ce que la fiche sait déjà ne doit pas être contredit. */
function agrees(w: Wine, r: LwinRow, hay: string): boolean {
  if (w.color && r.color && !SAME[w.color].includes(r.color)) return false;
  const said = /\b(rouge|blanc|rose)\b/.exec(norm(w.cuvee))?.[1], tone = said === 'rouge' ? 'Red' : said === 'blanc' ? 'White' : 'Rose'; if (said && r.color && r.color !== tone) return false;
  if (!w.appellation) return true;
  const mine = cleanAppellation(w.appellation), guide = findGuide(w.appellation), app = appellationOf(r);
  return hay.includes(` ${mine} `) || cleanAppellation(app) === mine || (!!guide && findGuide(app) === guide);
}
/** Appellation comparée sans « IGP », « Pays de », « sur lie » ni petits mots : « IGP de l'Hérault » et « Pays d'Hérault » sont la même. */
const plain = (s: string) => cleanAppellation(s).replace(/ sur lie$/, '').split(' ').filter(t => !['pays', 'vin', 'de', 'du', 'des', 'l', 'la', 'le', 'les', 'et'].includes(t)).join(' ');
/** L'appellation de la fiche et celle de la ligne peuvent être la même, écrite autrement. N'est cru que si la cuvée est reconnue aussi. */
function sameWine(w: Wine, r: LwinRow, hay: string, base: LwinIndex): boolean {
  if (agrees(w, r, hay)) return true;
  if (!agrees({ ...w, appellation: '' }, r, hay)) return false;
  const mine = cleanAppellation(w.appellation), app = appellationOf(r);
  if (app) return plain(app) === plain(mine);
  // En Alsace, la ligne donne le grand cru, sans le mot « Alsace Grand Cru ».
  if (r.region.startsWith('Alsace')) return mine.startsWith('alsace grand cru') && mine.split(' ').every(t => hay.includes(` ${t} `));
  // LWIN ne donne parfois que la région : elle doit être celle de l'appellation.
  return !r.region.includes(', ') && !!regionsOf(base).get(mine)?.has(r.region);
}
/** Mots trop courants pour reconnaître une cuvée à eux seuls. */
const COMMON = new Set('tradition reserve prestige vieilles vieille vignes vigne selection speciale brut extra sec demi doux sur lie nature millesime blancs noirs classique terroir terroirs merlot cabernet sauvignon franc chardonnay pinot noir gris syrah grenache viognier riesling gewurztraminer muscat gamay chenin malbec cinsault mourvedre aligote semillon'.split(' '));
const FAMILY = new Set(['pere', 'fils', 'fille', 'filles', 'frere', 'freres', 'famille', 'maison']);
/** Lignes du même domaine. `known` : la cuvée de la fiche est dans la base, et pas seulement son domaine. `near` : domaine retrouvé sans « Frères » ou « Père et Fils ». */
function rowsOf(w: Wine, base: LwinIndex): { rows: LwinRow[]; known: boolean; near: boolean } {
  const { rows, hay } = base, name = w.producer || w.cuvee, full = norm(name); let main = words(name).sort((a, b) => b.length - a.length); if (!main.length) return { rows: [], known: false, near: false };
  let pool: number[] = []; const owners = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    if (!main.every(t => hay[i]!.includes(` ${t} `))) continue;
    const r = rows[i]!, who = estate(r), text = ` ${who} ${norm(r.producer)} `; if (!main.every(t => text.includes(` ${t} `))) continue;
    pool.push(i); if (who === full) owners.add(norm(r.producer));
  }
  // « Delas Frères » est « Delas » dans LWIN. Sans ces mots, le nom doit être exactement celui du domaine, et pas celui d'un château.
  const short = main.filter(t => !FAMILY.has(t)), near = !pool.length && short.length > 0 && short.length < main.length; if (near) main = short;
  const key = [...main].sort().join(' '), exact = (i: number) => words(estate(rows[i]!)).sort().join(' ') === key;
  if (near) for (let i = 0; i < rows.length; i++) if (main.every(t => hay[i]!.includes(` ${t} `)) && exact(i) && !/^chateau\b/.test(estate(rows[i]!))) pool.push(i);
  const all = pool;
  // Le nom exact écarte les homonymes ; les autres vins du même producteur restent, ils peuvent le contredire.
  if (owners.size) pool = pool.filter(i => owners.has(norm(rows[i]!.producer)));
  const own = new Set(pool);
  pool = pool.filter(i => agrees(w, rows[i]!, hay[i]!));
  const drop = new Set([...main, ...words(w.appellation)]), extra = w.producer ? words(w.cuvee).filter(t => !drop.has(t)) : [];
  const telling = extra.some(t => !COMMON.has(t)), fine = extra.length && (telling || !near) ? pool.filter(i => extra.every(t => hay[i]!.includes(` ${t} `))) : [];
  if (fine.length) return { rows: fine.map(i => rows[i]!), known: true, near };
  // Même domaine et même cuvée, mais appellation écrite autrement, ou homonyme mieux placé. La cuvée doit avoir un mot à elle.
  const again = telling ? all.filter(i => (own.has(i) || exact(i)) && extra.every(t => hay[i]!.includes(` ${t} `)) && sameWine(w, rows[i]!, hay[i]!, base)) : [];
  return again.length ? { rows: again.map(i => rows[i]!), known: true, near } : { rows: pool.map(i => rows[i]!), known: false, near };
}

/** Types de vin de LWIN pour chaque appellation, comptés une seule fois. */
const tallies = new WeakMap<LwinIndex, Map<string, Map<string, number>>>();
function tally(base: LwinIndex) {
  let all = tallies.get(base); if (all) return all;
  all = new Map(); const places = new Map<string, string>();
  for (const r of base.rows) {
    let k = places.get(r.region); if (k === undefined) places.set(r.region, k = cleanAppellation(appellationOf(r)));
    if (k) { const m = all.get(k) ?? new Map<string, number>(); m.set(r.color, (m.get(r.color) ?? 0) + 1); all.set(k, m); }
  }
  tallies.set(base, all); return all;
}
/** Type donné par la seule appellation, quand elle n'en a qu'un : l'INAO, ou à défaut le guide, n'en cite pas d'autre. Sûr si au moins 97 % des vins de LWIN le confirment. */
function byAppellation(appellation: string, base: LwinIndex): Omit<Proposal, 'field'> | null {
  if (/^(champagne|cremant)\b/.test(cleanAppellation(appellation))) return { value: 'effervescent', sure: true, source: 'appellation de vins effervescents' };
  const cited = citedColors(appellation), e = findGuide(appellation), k = cited.length ? cited : e ? [...kinds(e)] : []; if (k.length !== 1) return null;
  const from = cited.length ? 'liste officielle de l’INAO' : 'guide', value = k[0] as Color, m = tally(base).get(cleanAppellation(cited.length || !e ? appellation : e.name)), all = m ? [...m.values()].reduce((a, b) => a + b, 0) : 0, yes = SAME[value].reduce((n, c) => n + (m?.get(c) ?? 0), 0);
  const sure = all >= 20 && yes / all >= 0.97; return { value, sure, source: sure ? `${from} et base LWIN` : from };
}

/** Lieux que LWIN connaît : des noms justes, français ou étrangers. */
const known = new WeakMap<LwinIndex, Set<string>>();
export function places(base: LwinIndex): Set<string> {
  let s = known.get(base); if (!s) known.set(base, s = new Set([...new Set(base.rows.map(r => r.region))].flatMap(r => r.split(', ').map(cleanAppellation)))); return s;
}
/** Appellation écrite à une ou deux lettres près d'un nom officiel : le nom juste, à confirmer. */
export function respell(w: Wine, base: LwinIndex): Proposal[] {
  const value = w.appellation ? nearName(w.appellation, places(base)) : ''; return value ? [{ field: 'appellation', value, was: w.appellation, sure: false, source: 'liste officielle de l’INAO' }] : [];
}
/** Régions de LWIN où se trouve chaque appellation. */
const homes = new WeakMap<LwinIndex, Map<string, Set<string>>>();
function regionsOf(base: LwinIndex): Map<string, Set<string>> {
  let m = homes.get(base); if (m) return m; m = new Map();
  for (const s of new Set(base.rows.map(r => r.region))) { const [region = '', place] = s.split(', '); if (place) { const k = cleanAppellation(place); m.set(k, (m.get(k) ?? new Set()).add(region)); } }
  homes.set(base, m); return m;
}
const VALUE = { appellation: appellationOf, color: colorOf };
const FEW = 3;
/** `census` : base où compter les types par appellation. Différente seulement pour mesurer la fiabilité. */
export function propose(w: Wine, base: LwinIndex, census = base): Proposal[] {
  const { rows, known, near: loose } = rowsOf(w, base), out: Proposal[] = [];
  const only = (f: (r: LwinRow) => string) => { const v = new Set(rows.map(f)); return v.size === 1 ? [...v][0]! : ''; };
  out.push(...respell(w, base)); const near = out[0]?.value ?? '';
  // Un domaine fait souvent plusieurs appellations : jamais sûr, et rien sur la foi d'une ou deux lignes.
  const place = w.appellation || !(known || (!loose && rows.length >= FEW)) ? '' : only(appellationOf);
  if (place) out.push({ field: 'appellation', value: place, sure: false, source: 'base LWIN' });
  if (!w.color) {
    const law = byAppellation(near || w.appellation || place, census), seen = loose && !known ? '' : only(colorOf);
    if (law && (!seen || seen === law.value)) out.push({ field: 'color', ...law, sure: law.sure && !!w.appellation && !near });
    // Il fait aussi plusieurs couleurs : sans la cuvée, ce serait deviner.
    else if (!law && seen && known) out.push({ field: 'color', value: seen, sure: false, source: 'base LWIN' });
  }
  return out;
}

/** Au-delà, la liste ne veut plus rien dire : mieux vaut compléter à la main. */
const MAX = 40;
/** Lignes entre lesquelles l'IA peut choisir. Sans ligne exacte, les plus proches, au cas où le nom serait mal lu. */
export function candidates(w: Wine, base: LwinIndex): LwinRow[] {
  const { rows } = rowsOf(w, base); if (rows.length) return rows.length > MAX ? [] : rows;
  return matchLwin(base, w, 8).filter(r => agrees(w, r, ` ${norm(`${r.name} ${r.producer} ${r.region}`)} `));
}
/** Ce que dit la ligne reconnue par l'IA. Jamais coché d'avance. */
export function recognized(w: Wine, r: LwinRow, base: LwinIndex): Proposal[] {
  const source = `base LWIN, vin reconnu par l’IA : ${r.name}`, out: Proposal[] = [];
  for (const field of ['appellation', 'color'] as const) { const value = w[field] ? '' : VALUE[field](r); if (value) out.push({ field, value, sure: false, source }); }
  for (const p of propose(w, base)) if (!out.some(x => x.field === p.field)) out.push(p);
  return out;
}

/** Vrai si la proposition vaut encore : champ vide, ou valeur mal écrite toujours là. */
export const open = (w: Wine, p: Proposal) => (p.was === undefined ? !w[p.field] : w[p.field] === p.was);
/** Remplit les champs encore vides. Rend de quoi annuler, sans toucher à ce qui a été changé depuis. */
export function apply(w: Wine, l: Proposal[]): () => void {
  const done = l.filter(p => open(w, p)); for (const p of done) Object.assign(w, { [p.field]: p.value });
  return () => { for (const p of done) if (w[p.field] === p.value) Object.assign(w, { [p.field]: p.was ?? (p.field === 'color' ? null : '') }); };
}
