/** Dessins de l'interface : tracés sur place, rien n'est téléchargé. */
const SHAPES = {
  cave: '<rect x="5" y="2.5" width="14" height="17.5" rx="2"/><path d="M5 8.500h14M5 14.200h14M7.500 20v1.800M16.500 20v1.800"/>',
  boire: '<path d="M7 3h10l.6 5.200a5.600 5.600 0 0 1-11.200 0zM12 14v7M8.500 21h7"/>',
  scan: '<path d="M4 8.500V6a2 2 0 0 1 2-2h2.500M15.500 4H18a2 2 0 0 1 2 2v2.500M20 15.500V18a2 2 0 0 1-2 2h-2.500M8.500 20H6a2 2 0 0 1-2-2v-2.500M8 12h8"/>',
  carnet: '<path d="M6.500 3H18a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6.500A1.500 1.500 0 0 1 5 19.500v-15A1.500 1.500 0 0 1 6.500 3zM9 3v18M12 8h4M12 12h4"/>',
  reglages: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  porte: '<path d="M4 21h16M6 21V4.500A1.500 1.500 0 0 1 7.500 3H13v18M13 5l5 2v16l-5-2M10.300 12v1.500"/>',
  taille: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9.300h16M4 14.700h16M9.300 4v16M14.700 4v16"/>',
  de: '<rect x="4" y="4" width="16" height="16" rx="3.500"/><path d="M8.500 8.500h.01M15.500 8.500h.01M12 12h.01M8.500 15.500h.01M15.500 15.500h.01" stroke-width="2.600"/>', plat: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="4.500"/>',
  lieu: '<path d="M12 21c4.500-4.700 6.700-8.200 6.700-11.100A6.700 6.700 0 0 0 5.300 9.900C5.300 12.800 7.500 16.300 12 21z"/><circle cx="12" cy="9.800" r="2.300"/>', temp: '<path d="M14 13.700V5.500a2.500 2.500 0 0 0-5 0v8.200a4.500 4.500 0 1 0 5 0z"/><path d="M11.500 9v7.500"/>',
  non: '<path d="M6.500 6.500l11 11M17.500 6.500l-11 11"/>', plus: '<path d="M12 5v14M5 12h14"/>', bas: '<path d="M6 9.500l6 6 6-6"/>',
  fleche: '<path d="M9 5l7 7-7 7"/>', ok: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', loupe: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>',
};
export type Icon = keyof typeof SHAPES;
export const ic = (k: Icon, size = 24, stroke = 1.9) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SHAPES[k]}</svg>`;
export const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.800l2.850 5.900 6.450.9-4.700 4.500 1.150 6.400L12 17.400l-5.750 3.100 1.150-6.400-4.700-4.500 6.450-.9z"/></svg>';

/** Petite bouteille, capsule et étiquette à la couleur du vin. */
export const flask = (tint: string) => `<svg class="flask" viewBox="0 0 44 132" aria-hidden="true"><path d="M17 16h10v24c0 9 11 11 11 24v58a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6V64c0-13 11-15 11-24z" fill="#1a2d21"/><path d="M11 66c0-9 9-13 10-22v80h-6a4 4 0 0 1-4-4z" fill="#34543f"/><path d="M16 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v23H16z" fill="${tint}"/><path d="M6 76h32v32H6z" fill="#fff"/><path d="M10 82h24v1.500H10zM10 100h24v1.500H10z" fill="${tint}"/></svg>`;
const grad = (id: string, stops: [number, string][]) => `<linearGradient id="${id}">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
/** Bouteille cadrée sur son étiquette : montre comment prendre la photo, et ce qui doit être lisible. */
export const BOTTLE_ART = `<svg class="bottle" viewBox="0 0 390 470" preserveAspectRatio="xMidYMax meet" aria-hidden="true"><defs>${grad('vg', [[0, '#0c1710'], [0.2, '#34543f'], [0.32, '#1a2d21'], [0.86, '#0d1911'], [1, '#22382a']])}${grad('eg', [[0, '#dccacc'], [0.28, '#fff'], [1, '#e2d3d6']])}${grad('cg', [[0, '#8c1f3b'], [0.26, '#d0587a'], [0.45, '#a62a4a'], [1, '#7a1833']])}</defs>
<path d="M167 60h56c0 44 72 48 72 112v300H95V172c0-64 72-68 72-112z" fill="url(#vg)"/><path d="M163 12a6 6 0 0 1 6-6h52a6 6 0 0 1 6 6v14h-3v46c-18 5-40 5-58 0V26h-3z" fill="url(#cg)"/>
<path d="M95 204h200v188c-56 9-144 9-200 0z" fill="url(#eg)"/><path d="M117 226h156v2.500H117zM117 362h156v2.500H117z" fill="#7c1b36"/><g fill="#2b0f1b" text-anchor="middle" font-weight="600"><text x="195" y="272" font-size="21">Domaine</text><text x="195" y="304" font-size="16" fill="#7c1b36">Appellation</text><text x="195" y="340" font-size="21">Millésime</text></g>
<g class="corners" fill="none" stroke="#f4d57e" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M55 222v-26a18 18 0 0 1 18-18h30M287 178h30a18 18 0 0 1 18 18v26M335 376v26a18 18 0 0 1-18 18h-30M103 420H73a18 18 0 0 1-18-18v-26"/></g><path class="beam" d="M70 200h250" stroke="#f4d57e" stroke-width="4" stroke-linecap="round"/></svg>`;
