// Nombres de aperturas en español. La base de Lichess los trae en inglés:
// las familias van traducidas a mano y las variantes con reglas (sustantivo delante, adjetivo concordado).

const FAMILY: Record<string, string> = {
  'Alekhine Defense': 'Defensa Alekhine',
  'Amar Opening': 'Apertura Amar',
  'Amazon Attack': 'Ataque Amazonas',
  'Amsterdam Attack': 'Ataque Ámsterdam',
  "Anderssen's Opening": 'Apertura Anderssen',
  'Australian Defense': 'Defensa australiana',
  'Barnes Defense': 'Defensa Barnes',
  'Barnes Opening': 'Apertura Barnes',
  'Basque Opening': 'Apertura vasca',
  'Benko Gambit': 'Gambito Benko',
  'Benoni Defense': 'Defensa Benoni',
  'Bird Opening': 'Apertura Bird',
  "Bishop's Opening": 'Apertura de alfil',
  'Blackmar-Diemer Gambit': 'Gambito Blackmar-Diemer',
  'Blumenfeld Countergambit': 'Contragambito Blumenfeld',
  'Bogo-Indian Defense': 'Defensa Bogoindia',
  'Bongcloud Attack': 'Ataque Bongcloud',
  'Borg Defense': 'Defensa Borg',
  'Canard Opening': 'Apertura Canard',
  'Caro-Kann Defense': 'Defensa Caro-Kann',
  'Carr Defense': 'Defensa Carr',
  'Catalan Opening': 'Apertura Catalana',
  'Center Game': 'Apertura del centro',
  'Clemenz Opening': 'Apertura Clemenz',
  'Colle System': 'Sistema Colle',
  'Creepy Crawly Formation': 'Formación Creepy Crawly',
  'Czech Defense': 'Defensa checa',
  'Danish Gambit': 'Gambito danés',
  'Dresden Opening': 'Apertura Dresde',
  'Duras Gambit': 'Gambito Duras',
  'Dutch Defense': 'Defensa Holandesa',
  'Döry Defense': 'Defensa Döry',
  'East Indian Defense': 'Defensa India del Este',
  'Elephant Gambit': 'Gambito del elefante',
  'English Defense': 'Defensa inglesa',
  'English Opening': 'Apertura Inglesa',
  'English Orangutan': 'Orangután inglés',
  'Englund Gambit': 'Gambito Englund',
  'Formation': 'Formaciones',
  'Four Knights Game': 'Partida de los cuatro caballos',
  'French Defense': 'Defensa Francesa',
  'Fried Fox Defense': 'Defensa Fried Fox',
  'Global Opening': 'Apertura Global',
  'Goldsmith Defense': 'Defensa Goldsmith',
  'Grob Opening': 'Apertura Grob',
  'Grünfeld Defense': 'Defensa Grünfeld',
  'Gunderam Defense': 'Defensa Gunderam',
  'Hippopotamus Defense': 'Defensa del hipopótamo',
  'Horwitz Defense': 'Defensa Horwitz',
  'Hungarian Opening': 'Apertura húngara',
  'Indian Defense': 'Defensas indias',
  'Irish Gambit': 'Gambito irlandés',
  'Italian Game': 'Apertura Italiana',
  'Kangaroo Defense': 'Defensa canguro',
  "King's Gambit": 'Gambito de rey',
  "King's Indian Attack": 'Ataque indio de rey',
  "King's Indian Defense": 'Defensa India de rey',
  "King's Knight Opening": 'Apertura del caballo de rey',
  "King's Pawn Game": 'Partida del peón de rey',
  "King's Pawn Opening": 'Apertura del peón de rey',
  'Kádas Opening': 'Apertura Kádas',
  'Lasker Simul Special': 'Especial de simultáneas de Lasker',
  'Latvian Gambit': 'Gambito letón',
  'Lemming Defense': 'Defensa lemming',
  'Lion Defense': 'Defensa del león',
  'London System': 'Sistema Londres',
  'Marienbad System': 'Sistema Marienbad',
  'Mexican Defense': 'Defensa mexicana',
  'Mieses Opening': 'Apertura Mieses',
  'Mikenas Defense': 'Defensa Mikenas',
  'Modern Defense': 'Defensa Moderna',
  'Montevideo Defense': 'Defensa Montevideo',
  'Neo-Grünfeld Defense': 'Defensa Neo-Grünfeld',
  'Nimzo-Indian Defense': 'Defensa Nimzoindia',
  'Nimzo-Larsen Attack': 'Ataque Nimzo-Larsen',
  'Nimzowitsch Defense': 'Defensa Nimzowitsch',
  'Old Indian Defense': 'Defensa India antigua',
  'Owen Defense': 'Defensa Owen',
  'Paleface Attack': 'Ataque Paleface',
  "Petrov's Defense": 'Defensa Petrov',
  'Philidor Defense': 'Defensa Philidor',
  'Pirc Defense': 'Defensa Pirc',
  'Polish Defense': 'Defensa polaca',
  'Polish Opening': 'Apertura polaca',
  'Ponziani Opening': 'Apertura Ponziani',
  'Portuguese Opening': 'Apertura portuguesa',
  "Pseudo Queen's Indian Defense": 'Seudo India de dama',
  'Pterodactyl Defense': 'Defensa pterodáctilo',
  "Queen's Gambit": 'Gambito de dama',
  "Queen's Gambit Accepted": 'Gambito de dama aceptado',
  "Queen's Gambit Declined": 'Gambito de dama rehusado',
  "Queen's Indian Accelerated": 'India de dama acelerada',
  "Queen's Indian Defense": 'Defensa India de dama',
  "Queen's Pawn Game": 'Partida del peón de dama',
  "Queen's Pawn, Mengarini Attack": 'Peón de dama, ataque Mengarini',
  'Rapport-Jobava System': 'Sistema Rapport-Jobava',
  'Rat Defense': 'Defensa de la rata',
  'Richter-Veresov Attack': 'Ataque Richter-Veresov',
  'Robatsch Defense': 'Defensa Robatsch',
  'Rubinstein Opening': 'Apertura Rubinstein',
  'Ruy Lopez': 'Apertura Española (Ruy López)',
  'Réti Opening': 'Apertura Réti',
  'Saragossa Opening': 'Apertura Zaragoza',
  'Scandinavian Defense': 'Defensa Escandinava',
  'Scotch Game': 'Apertura Escocesa',
  'Semi-Slav Defense': 'Defensa Semieslava',
  'Sicilian Defense': 'Defensa Siciliana',
  'Slav Defense': 'Defensa Eslava',
  'Slav Indian': 'Eslava india',
  'Sodium Attack': 'Ataque sodio',
  'St. George Defense': 'Defensa San Jorge',
  'Tarrasch Defense': 'Defensa Tarrasch',
  'Three Knights Opening': 'Apertura de los tres caballos',
  'Torre Attack': 'Ataque Torre',
  'Trompowsky Attack': 'Ataque Trompowsky',
  'Valencia Opening': 'Apertura Valencia',
  'Van Geet Opening': 'Apertura Van Geet',
  "Van't Kruijs Opening": "Apertura Van't Kruijs",
  'Vienna Gambit': 'Gambito vienés',
  'Vienna Game': 'Partida vienesa',
  'Vulture Defense': 'Defensa del buitre',
  'Wade Defense': 'Defensa Wade',
  'Ware Defense': 'Defensa Ware',
  'Ware Opening': 'Apertura Ware',
  'Yusupov-Rubinstein System': 'Sistema Yusupov-Rubinstein',
  'Zaire Defense': 'Defensa Zaire',
  'Zukertort Defense': 'Defensa Zukertort',
  'Zukertort Opening': 'Apertura Zukertort',
};

/** Frases que se traducen enteras. */
const PHRASE: Record<string, string> = {
  'Main Line': 'Línea principal', 'Main Lines': 'Líneas principales', 'Mainline': 'Línea principal',
  'Closed': 'Cerrada', 'Open': 'Abierta', 'Accepted': 'Aceptado', 'Declined': 'Rehusado',
  'Exchange Variation': 'Variante del cambio', 'Advance Variation': 'Variante del avance',
  'Fianchetto Variation': 'Variante del fianchetto', 'Two Knights Defense': 'Defensa de los dos caballos',
  'Three Knights Variation': 'Variante de los tres caballos', 'Four Knights Variation': 'Variante de los cuatro caballos',
  'Normal Variation': 'Variante normal', 'Classical Variation': 'Variante clásica', 'Modern Variation': 'Variante moderna',
  'Giuoco Piano': 'Giuoco Piano', 'Giuoco Pianissimo': 'Giuoco Pianissimo',
  'Spanish Variation': 'Variante española', 'Scotch Variation': 'Variante escocesa', 'Italian Variation': 'Variante italiana',
  'English Attack': 'Ataque inglés', 'Yugoslav Attack': 'Ataque yugoslavo', 'Austrian Attack': 'Ataque austriaco',
  'Knight Attack': 'Ataque del caballo', 'Fried Liver Attack': 'Ataque Fried Liver («hígado frito»)',
  'Four Pawns Attack': 'Ataque de los cuatro peones', 'Panov Attack': 'Ataque Panov',
  'Accelerated Dragon': 'Dragón acelerado', 'Hyperaccelerated Dragon': 'Dragón hiperacelerado',
  'Orthodox Defense': 'Defensa ortodoxa', 'Orthodox Variation': 'Variante ortodoxa',
  'Berlin Defense': 'Defensa berlinesa', 'Morphy Defense': 'Defensa Morphy', 'Open Defense': 'Defensa abierta',
  'Closed Defense': 'Defensa cerrada', 'Symmetrical Variation': 'Variante simétrica',
  "King's English Variation": 'Inglesa de rey', 'Reversed Sicilian': 'Siciliana invertida',
  'Exchange': 'Cambio', 'Gambit': 'Gambito', 'Variation': 'Variante', 'Attack': 'Ataque', 'Defense': 'Defensa',
  'Fianchetto': 'Fianchetto', 'Countergambit': 'Contragambito', 'Counterattack': 'Contraataque',
};

type Gender = 'f' | 'm';
/** Sustantivo que va delante en español, con su género. */
const NOUN: Record<string, [string, Gender]> = {
  Variation: ['Variante', 'f'], Variations: ['Variantes', 'f'], Line: ['Línea', 'f'], Lines: ['Líneas', 'f'],
  Defense: ['Defensa', 'f'], Opening: ['Apertura', 'f'], Formation: ['Formación', 'f'], Trap: ['Trampa', 'f'],
  Attack: ['Ataque', 'm'], Gambit: ['Gambito', 'm'], Countergambit: ['Contragambito', 'm'], System: ['Sistema', 'm'],
  Counterattack: ['Contraataque', 'm'], Fianchetto: ['Fianchetto', 'm'], Bind: ['Bloqueo', 'm'], Game: ['Partida', 'f'], Setup: ['Esquema', 'm'],
};
/** Adjetivos comunes: [masculino, femenino]. */
const ADJ: Record<string, [string, string]> = {
  Classical: ['clásico', 'clásica'], Modern: ['moderno', 'moderna'], Main: ['principal', 'principal'],
  Closed: ['cerrado', 'cerrada'], Open: ['abierto', 'abierta'], Old: ['antiguo', 'antigua'], Normal: ['normal', 'normal'],
  Accelerated: ['acelerado', 'acelerada'], Symmetrical: ['simétrico', 'simétrica'], Reversed: ['invertido', 'invertida'],
  Delayed: ['retrasado', 'retrasada'], Deferred: ['diferido', 'diferida'], Quiet: ['tranquilo', 'tranquila'],
  Central: ['central', 'central'], Hybrid: ['híbrido', 'híbrida'], Eastern: ['oriental', 'oriental'], Western: ['occidental', 'occidental'],
  Sharp: ['agudo', 'aguda'], Positional: ['posicional', 'posicional'], Exchange: ['del cambio', 'del cambio'],
  Advance: ['del avance', 'del avance'], Fianchetto: ['del fianchetto', 'del fianchetto'], Wing: ['del flanco', 'del flanco'],
  Spanish: ['español', 'española'], Italian: ['italiano', 'italiana'], English: ['inglés', 'inglesa'], French: ['francés', 'francesa'],
  Scotch: ['escocés', 'escocesa'], Russian: ['ruso', 'rusa'], Polish: ['polaco', 'polaca'], Swiss: ['suizo', 'suiza'],
  Danish: ['danés', 'danesa'], Dutch: ['holandés', 'holandesa'], Hungarian: ['húngaro', 'húngara'], Austrian: ['austriaco', 'austriaca'],
  Yugoslav: ['yugoslavo', 'yugoslava'], German: ['alemán', 'alemana'], American: ['americano', 'americana'],
  Indian: ['indio', 'india'], Slav: ['eslavo', 'eslava'], Sicilian: ['siciliano', 'siciliana'], Irregular: ['irregular', 'irregular'],
  Improved: ['mejorado', 'mejorada'], Slow: ['lento', 'lenta'], Fast: ['rápido', 'rápida'], Forcing: ['forzado', 'forzada'], 'Neo-Modern': ['neomoderno', 'neomoderna'],
  Kingside: ['de rey', 'de rey'], Queenside: ['de dama', 'de dama'], Double: ['doble', 'doble'], Reverse: ['invertido', 'invertida'], Refined: ['refinado', 'refinada'], Bishop: ['del alfil', 'del alfil'], Knight: ['del caballo', 'del caballo'],
  Queen: ['de la dama', 'de la dama'], King: ['del rey', 'del rey'], Rook: ['de la torre', 'de la torre'], Pawn: ['del peón', 'del peón'],
};

function segment(seg: string): string {
  const s = seg.trim();
  if (PHRASE[s]) return PHRASE[s];
  if (/^with /.test(s)) return 'con ' + s.slice(5);
  // «X Gambit Accepted» → «Gambito X aceptado».
  const acc = s.match(/^(.*) (Accepted|Declined)$/);
  if (acc) return `${segment(acc[1])} ${acc[2] === 'Accepted' ? 'aceptado' : 'rehusado'}`;
  const words = s.split(' ');
  const last = words[words.length - 1];
  const noun = NOUN[last];
  if (!noun || words.length === 1) return s;
  const rest = words.slice(0, -1);
  const [es, g] = noun;
  // Si todo lo de delante son adjetivos conocidos, se conciertan; si no, es un nombre propio.
  if (rest.every((w) => ADJ[w])) return [es, ...rest.map((w) => ADJ[w][g === 'm' ? 0 : 1])].join(' ');
  return `${es} ${rest.join(' ')}`;
}

/** Lo que sigue al nombre de la familia: «Accepted», «with Max Lange Defense»… */
const suffix = (s: string) => s === 'Accepted' ? 'aceptado' : s === 'Declined' ? 'rehusado'
  : /^with /.test(s) ? 'con ' + segment(s.slice(5)) : segment(s);

/** Clave de familia: lo que va antes de «:», sin «aceptado/rehusado» ni «, with …». */
export function familyKey(name: string): string {
  const head = name.split(':')[0].replace(/,? with .*$/, '');
  if (/^Queen's Gambit (Accepted|Declined)$/.test(head)) return head;
  return head.replace(/ (Accepted|Declined)$/, '');
}

export const familyEs = (key: string) => FAMILY[key] ?? segment(key);

/** Nombre completo en español: «Defensa Siciliana: Variante Najdorf, Ataque inglés». */
export function nameEs(name: string): string {
  const [head, rest] = name.split(/:\s*/, 2);
  const key = familyKey(name);
  let out = FAMILY[head] ?? (head.startsWith(key) && head !== key ? `${familyEs(key)} ${suffix(head.slice(key.length).replace(/^,?\s*/, ''))}` : familyEs(head));
  if (rest) out += ': ' + rest.split(/,\s*/).map(segment).join(', ');
  return out;
}

/** Parte de la variante (sin la familia) en español. */
export function variationEs(name: string): string {
  const full = nameEs(name);
  const fam = familyEs(familyKey(name));
  if (full === fam) return 'Línea principal';
  if (!full.startsWith(fam)) return full;
  const rest = full.slice(fam.length).replace(/^[: ]+/, '').replace(': ', ', ');
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}
