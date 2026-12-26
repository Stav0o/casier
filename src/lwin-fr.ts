import type { LwinRow } from './types';

/** La base LWIN est en anglais et sans accents. On la traduit seulement à l'affichage. */
const COLOR: Record<string, string> = { Red: 'Rouge', White: 'Blanc', Rose: 'Rosé', Mixed: 'Couleurs mélangées' };

const pairs = (s: string) => new Map(s.trim().split(/\s*[|\n]\s*/).map(p => p.split('=') as [string, string]));
const REGION = pairs(`
Burgundy=Bourgogne|Rhone=Rhône|Corsica=Corse|Sud Ouest=Sud-Ouest|Normandy=Normandie|Cotes Catalanes=Côtes Catalanes|Mediterranee=Méditerranée|Cevennes=Cévennes|Franche-Comte=Franche-Comté|Ile de France=Île-de-France|Urfe=Urfé|Isere=Isère|Comtes Rhodaniens=Comtés Rhodaniens|Puy de Dome=Puy-de-Dôme
Italy=Italie|Piedmont=Piémont|Tuscany=Toscane|Sicily=Sicile|Sardinia=Sardaigne|Veneto=Vénétie|Trentino Alto Adige=Trentin-Haut-Adige|Friuli Venezia Giulia=Frioul-Vénétie Julienne|Friuli=Frioul|Puglia=Pouilles|Campania=Campanie|Lombardia=Lombardie|Abruzzo=Abruzzes|Lazio=Latium|Umbria=Ombrie|Marche=Marches|Emilia Romagna=Émilie-Romagne|Basilicata=Basilicate|Calabria=Calabre|Liguria=Ligurie|Valle d'Aosta=Vallée d’Aoste|Delle Venezie=Vénéties|Trevenezie=Trois Vénéties|Vigneti delle Dolomiti=Vignobles des Dolomites|Alto Piemonte=Haut-Piémont|verona=Vérone|sannio=Sannio
Spain=Espagne|Castilla y Leon=Castille-et-León|Castilla La Mancha=Castille-La Manche|Catalunya=Catalogne|Catalonia=Catalogne|Galicia=Galice|Andalucia=Andalousie|Valencia=Valence|Navarra=Navarre|Murcia=Murcie|Pais Vasco=Pays basque|Balearic Islands=Îles Baléares|Canary Islands=Îles Canaries|Extremadura=Estrémadure|Cantabria=Cantabrie|Asturias=Asturies
Madeira=Madère|Lisboa=Lisbonne|Port=Porto|Tejo=Tage|Peninsula de Setubal=Péninsule de Setúbal|Setubal=Setúbal|Moscatel de Setubal=Moscatel de Setúbal|Dao=Dão|Terras do Dao=Terras do Dão|Tras-os-Montes=Trás-os-Montes|Acores=Açores|Obidos=Óbidos|Beira Atlantico=Beira Atlântico|Tavora-Varosa=Távora-Varosa|Lafoes=Lafões|Espirito Santo do Pinhal=Espírito Santo do Pinhal
Germany=Allemagne|Mosel=Moselle allemande|Pfalz=Palatinat|Rheinhessen=Hesse rhénane|Franken=Franconie|Baden=Bade|Wurttemberg=Wurtemberg|Mittelrhein=Rhin moyen|Rhein=Rhin|Sachsen=Saxe|Hessische Bergstrasse=Bergstrasse hessoise
Austria=Autriche|Niederosterreich=Basse-Autriche|Steiermark=Styrie|Steirerland=Styrie (Steirerland)|Wien=Vienne
Switzerland=Suisse|Svizzera=Suisse|Svizzera Italiana=Suisse italienne|Graubunden=Grisons|Ticino=Tessin|Geneve=Genève|Neuchatel=Neuchâtel|Schaffhausen=Schaffhouse|Bern=Berne|Aargau=Argovie|Thurgau=Thurgovie|Luzern=Lucerne|Basel=Bâle|Basel-Landschaft=Bâle-Campagne|St Gallen=Saint-Gall
United States=États-Unis|California=Californie|New York=État de New York|Virginia=Virginie|Pennsylvania=Pennsylvanie|New Mexico=Nouveau-Mexique
British Columbia=Colombie-Britannique|Nova Scotia=Nouvelle-Écosse|Quebec=Québec
Mexico=Mexique|Baja California=Basse-Californie|Parras Valley=Vallée de Parras|Chile=Chili|Central Valley=Vallée centrale|Austral=Région australe|Sur=Sud du Chili|Oceanic=Côte océanique (Uruguay)|Metropolitan=Région métropolitaine|Argentina=Argentine|Patagonia=Patagonie|Calchaqui Valley=Vallée de Calchaquí|Tucuman=Tucumán|Brazil=Brésil|Serra Gaucha=Serra Gaúcha|Peru=Pérou|Ecuador=Équateur
Australia=Australie|South Australia=Australie-Méridionale|Western Australia=Australie-Occidentale|South Eastern Australia=Australie du Sud-Est|New South Wales=Nouvelle-Galles du Sud|Tasmania=Tasmanie|New Zealand=Nouvelle-Zélande
South Africa=Afrique du Sud|Coastal Region=Région côtière|Western Cape=Cap-Occidental|Northern Cape=Cap-du-Nord|Cape South Coast=Côte sud du Cap|Breede River Valley=Vallée de la Breede|Olifants River=Rivière Olifants
England=Angleterre|Wales=Pays de Galles|United Kingdom=Royaume-Uni|Belgium=Belgique|Netherlands=Pays-Bas|Maasvallei Limburg=Vallée de la Meuse (Limbourg)|Limburg=Limbourg|Vlaamse landwijn=Vin de pays flamand|Cotes de Sambre & Meuse=Côtes de Sambre et Meuse|Denmark=Danemark|Sjalland=Seeland|Jylland=Jutland|Fyn=Fionie|Sweden=Suède|Poland=Pologne
Greece=Grèce|Central Greece=Grèce centrale|Sterea Ellada=Grèce centrale|Aegean Islands=Îles de la mer Égée|Aegean=Égée|Ionian Islands=Îles Ioniennes|Peloponnese=Péloponnèse|Crete=Crète|Macedonia=Macédoine|North Macedonia=Macédoine du Nord|Thessaly=Thessalie|Attiki=Attique|Epirus=Épire|Cyprus=Chypre|Pafos=Paphos|Malta=Malte
Hungary=Hongrie|Dunantul=Transdanubie|Villany=Villány|Nagy Somlo=Nagy-Somló|Neszmely=Neszmély|Kunsag=Kunság|Szekszard=Szekszárd|Matra=Mátra|Slovakia=Slovaquie|Czech Republic=République tchèque|Moravia=Moravie|Slovenia=Slovénie|Primorska=Littoral slovène|Croatia=Croatie|Dalmacija=Dalmatie|Hrvatska Istra=Istrie croate|Istria=Istrie|Slavonija=Slavonie|Primorska Hrvatska=Littoral croate|Zapadna kontinentalna Hrvatska=Croatie continentale (ouest)|Istocna kontinentalna Hrvatska=Croatie continentale (est)|Hrvatsko Podunavlje=Danube croate|Bosnia and Herzegovina=Bosnie-Herzégovine|Montenegro=Monténégro|Serbia=Serbie|Albania=Albanie
Romania=Roumanie|Muntenia & Oltenia=Munténie et Olténie|Transilvania=Transylvanie|Dobrogea=Dobroudja|Moldova=Moldavie|Bulgaria=Bulgarie|Thracian Lowlands=Plaine de Thrace|Danubian Plain=Plaine du Danube|Struma River Valley=Vallée de la Strouma|Rose Valley=Vallée des Roses|Vardar River Valley=Vallée du Vardar|Crimea=Crimée|Russian Federation=Russie|Georgia=Géorgie|Imereti=Iméréthie|Kakheti=Kakhétie|Kartli=Karthlie|Samegrelo=Mingrélie|Armenia=Arménie
Turkey=Turquie|Eastern Anatolia=Anatolie orientale|Lebanon=Liban|Bekaa Valley=Vallée de la Bekaa|Israel=Israël|Galilee=Galilée|Judean Hills=Monts de Judée|Shomron=Samarie|Syria=Syrie|Morocco=Maroc|Coteaux de l'Atlas Premier Cru=Coteaux de l’Atlas premier cru
Japan=Japon|China=Chine|Thailand=Thaïlande|Hua Hin Hills=Collines de Hua Hin|Nandi Hills=Collines de Nandi|Hampi Hills=Collines de Hampi|Bhutan=Bhoutan|Indonesia=Indonésie
`);

const FRANCE = new Set(["Burgundy", "Bordeaux", "Alsace", "Champagne", "Rhone", "Loire", "France", "Languedoc", "Beaujolais", "Provence", "Jura", "Sud Ouest", "Pays d'Oc", "Roussillon", "Savoie", "Corsica"]);
const WORDS = pairs(`Aligote=Aligoté|Ardeche=Ardèche|Ay=Aÿ|Batard=Bâtard|Beaute=Beauté|Bergeres=Bergères|Beze=Bèze|Beziers=Béziers|Cabardes=Cabardès|Cerons=Cérons|Chateau=Château|Chateaumeillant=Châteaumeillant|Chateauneuf=Châteauneuf|Chenas=Chénas|Cite=Cité|Clesse=Clessé|Corbieres=Corbières|Costieres=Costières|Cote=Côte|Cotes=Côtes|Cremant=Crémant|Cumieres=Cumières|Desert=Désert|Drome=Drôme|Duche=Duché|Echezeaux=Échezeaux|Ecueil=Écueil|Emilion=Émilion|Estephe=Estèphe|Etoile=Étoile|Faugeres=Faugères|Fuisse=Fuissé|Fume=Fumé|Gres=Grès|Herault=Hérault|Ile=Île|Irouleguy=Irouléguy|Jasnieres=Jasnières|Julienas=Juliénas|Jurancon=Jurançon|Leognan=Léognan|Macon=Mâcon|Malepere=Malepère|Mazoyeres=Mazoyères|Medoc=Médoc|Monthelie=Monthélie|Nimes=Nîmes|Orleans=Orléans|Pecharmant=Pécharmant|Peray=Péray|Perigord=Périgord|Pourcain=Pourçain|Premieres=Premières|Regnie=Régnié|Rhone=Rhône|Rotie=Rôtie|Charite=Charité|Clery=Cléry|Coulee=Coulée|Ribeauville=Ribeauvillé|Romanee=Romanée|Rose=Rosé|Sartene=Sartène|Savennieres=Savennières|Sevre=Sèvre|Superieur=Supérieur|Superieures=Supérieures|Tache=Tâche|Adhemar=Adhémar|Uzes=Uzès|Valencay=Valençay|Vallee=Vallée|Vendeens=Vendéens|Vendomois=Vendômois|Veran=Véran|Vezelay=Vézelay|Vire=Viré`);
const accents = (s: string) => s.replace(/[A-Za-z]+/g, w => WORDS.get(w) ?? w)
  .replace('Moulin-a-Vent', 'Moulin-à-Vent').replace(/-les-(Beaune|Vertus)/, (m, v) => (v === 'Beaune' ? '-lès-Beaune' : m));

/** Au Chili et en Argentine, « Maipo Valley » se traduit. En pays anglophone, « Napa Valley » est le vrai nom, écrit sur l'étiquette. */
const SOUTH = new Set(['Chile', 'Central Valley', 'Aconcagua', 'Coquimbo', 'Sur', 'Austral', 'Atacama', 'Argentina', 'Mendoza', 'Patagonia', 'Salta', 'San Juan', 'La Rioja', 'Catamarca', 'Tucuman']);
const valley = (s: string) => s.replace(/^(.+) Valley$/, (_, n: string) => (n === 'Osorno' ? 'Vallée d’Osorno' : /^[AEIOU]/.test(n) ? `Vallée de l’${n}` : `Vallée ${/^(Maipo|Maule|Limari|Choapa|Cachapoal|Bio Bio)$/.test(n) ? 'du' : 'de'} ${n}`));

/** Le lieu précis, sans sa région : souvent l'appellation. Vide si LWIN ne donne que la région. */
export function placeFr(region: string): string {
  const [first = '', ...rest] = region.split(', '), sub = rest.join(', ');
  return FRANCE.has(first) ? accents(sub) : SOUTH.has(first) ? valley(sub) : sub;
}
export function regionFr(region: string): string {
  const [first = ''] = region.split(', '), a = REGION.get(first) ?? first, b = placeFr(region);
  return b && b !== a ? `${a}, ${b}` : a;
}
export const lwinDetail = (r: Pick<LwinRow, 'region' | 'color'>) => [regionFr(r.region), COLOR[r.color] ?? r.color].filter(Boolean).join(' · ');
