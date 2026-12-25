// Convertit le fichier LWIN (.xlsx ou .csv) en lwin.json, à charger dans Réglages.
// Usage : npm run lwin -- chemin/LWIN.xlsx
import { readFileSync, writeFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
const un = s => s.replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const texts = x => un([...x.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map(m => m[1]).join(''));
function xlsx(buf) {
  const z = unzipSync(buf, { filter: f => /sharedStrings\.xml$|worksheets\/sheet1\.xml$/.test(f.name) });
  const file = n => { const k = Object.keys(z).find(k => k.endsWith(n)); return k ? strFromU8(z[k]) : ''; };
  const shared = [...file('sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => texts(m[1]));
  return [...file('sheet1.xml').matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(r => {
    const out = [];
    for (const c of r[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const col = [...(/r="([A-Z]+)/.exec(c[1])?.[1] ?? 'A')].reduce((a, l) => a * 26 + l.charCodeAt(0) - 64, 0) - 1, v = /<v>([^<]*)<\/v>/.exec(c[2] ?? '')?.[1] ?? '';
      out[col] = /t="s"/.test(c[1]) ? shared[+v] ?? '' : /t="inlineStr"/.test(c[1]) ? texts(c[2] ?? '') : un(v);
    }
    return Array.from(out, x => x ?? '');
  });
}
function csv(t) {
  const sep = (t.split('\n')[0].match(/;/g) ?? []).length > (t.split('\n')[0].match(/,/g) ?? []).length ? ';' : ',';
  const rows = [[]]; let q = false, cur = '';
  for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"' && t[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; } else if (c === '"') q = true; else if (c === sep || c === '\n') { rows.at(-1).push(cur); cur = ''; if (c === '\n') rows.push([]); } else if (c !== '\r') cur += c; }
  rows.at(-1).push(cur); return rows;
}
const path = process.argv[2], out = process.argv[3] ?? 'lwin.json';
if (!path) { console.error('Indiquez le fichier LWIN : npm run lwin -- chemin/LWIN.xlsx'); process.exit(1); }
const buf = readFileSync(path), rows = /\.csv$/i.test(path) ? csv(buf.toString('utf8').replace(/^\uFEFF/, '')) : xlsx(buf);
const key = s => String(s).toLowerCase().replace(/[^a-z]/g, ''), at = rows.findIndex(r => r.some(c => /^lwin/.test(key(c)))), head = (rows[at] ?? []).map(key);
const col = (...n) => { for (const x of n) { const i = head.indexOf(x); if (i >= 0) return i; } return -1; };
const c = { id: col('lwin'), name: col('displayname', 'name', 'wine'), prod: col('producername', 'producer'), country: col('country'), region: col('region'), sub: col('subregion'), color: col('colour', 'color'), type: col('type'), status: col('status') };
if (c.id < 0 || c.name < 0) { console.error('Colonnes non reconnues :', rows[at < 0 ? 0 : at]); process.exit(1); }
const g = (r, i) => (i < 0 ? '' : String(r[i] ?? '').replace(/^NA$/, '').trim());
// Les fiches supprimées ou fusionnées dans une autre sont écartées, comme les coffrets.
const data = rows.slice(at + 1).filter(r => g(r, c.id) && g(r, c.name) && !/assortment case/i.test(g(r, c.name)) && (c.status < 0 || /^(live)?$/i.test(g(r, c.status))) && (c.type < 0 || !g(r, c.type) || /wine|champagne|sparkling/i.test(g(r, c.type))))
  .map(r => [g(r, c.id).replace(/\.0$/, ''), g(r, c.name), g(r, c.prod), [g(r, c.region) || g(r, c.country), g(r, c.sub)].filter(Boolean).join(', '), g(r, c.color)]);
writeFileSync(out, JSON.stringify(data)); console.log(`${data.length} vins écrits dans ${out}`);
