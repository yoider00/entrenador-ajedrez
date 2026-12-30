// Temario del entrenador de finales. Todas las posiciones están comprobadas con las tablas de finales.
export type Goal = 'win' | 'draw';
/** Cuándo se da por superada: mate, coronar ganando, capturar todo lo del rival o aguantar N jugadas. */
export type Until = 'mate' | 'promote' | 'capture' | 'hold';

export interface Lesson {
  id: string;
  group: string;
  title: string;
  fen: string;
  /** Bando con el que juegas. */
  side: 'white' | 'black';
  goal: Goal;
  until: Until;
  /** Para «hold»: jugadas tuyas que hay que aguantar. */
  hold?: number;
  /** La idea, en dos o tres frases, antes de jugar. */
  idea: string;
  /** Una pista más concreta, si la pides. */
  hint: string;
  level: 1 | 2 | 3;
}

export const GROUPS = ['Mates básicos', 'Finales de peones', 'Finales de torres', 'Dama contra peón', 'Tablas que hay que saber'];

export const LESSONS: Lesson[] = [
  { id: 'kq-k', group: 'Mates básicos', level: 1, title: 'Dama y rey contra rey', fen: '8/8/8/4k3/8/8/8/4K2Q w - - 0 1', side: 'white', goal: 'win', until: 'mate',
    idea: 'Encierra al rey rival con la dama a salto de caballo y acércalo al borde. Después trae tu rey para dar mate.',
    hint: 'Coloca la dama a un salto de caballo del rey rival: la caja se va cerrando sola. Cuidado con no dejarlo sin jugadas (ahogado).' },
  { id: 'kr-k', group: 'Mates básicos', level: 1, title: 'Torre y rey contra rey', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', side: 'white', goal: 'win', until: 'mate',
    idea: 'La torre corta al rey en una fila o columna; tu rey se pone enfrente (en oposición) y entonces la torre da jaque y lo empuja una fila más.',
    hint: 'Cuando los reyes estén frente a frente, da jaque con la torre por el lado. Si no, haz una jugada de espera con la torre.' },
  { id: 'kbb-k', group: 'Mates básicos', level: 2, title: 'Dos alfiles', fen: '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1', side: 'white', goal: 'win', until: 'mate',
    idea: 'Los dos alfiles juntos forman una barrera diagonal. Llévalos al centro, acércate con el rey y empuja al rival a una esquina.',
    hint: 'Pon los alfiles uno al lado del otro en casillas contiguas; el rey rival no puede cruzar sus diagonales.' },
  { id: 'kbn-k', group: 'Mates básicos', level: 3, title: 'Alfil y caballo', fen: '8/8/8/4k3/8/8/8/1N2KB2 w - - 0 1', side: 'white', goal: 'win', until: 'mate',
    idea: 'El mate solo existe en una esquina del color de tu alfil (aquí el alfil es de casillas claras: a8 o h1). Primero lleva al rey al borde y después a esa esquina con la maniobra en W del caballo.',
    hint: 'Si el rey se escapa hacia la esquina equivocada, el caballo y el rey le cortan el paso mientras el alfil controla la diagonal.' },

  { id: 'opp-6', group: 'Finales de peones', level: 1, title: 'Rey en la sexta: siempre gana', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', side: 'white', goal: 'win', until: 'promote',
    idea: 'Con tu rey en la sexta fila delante de su peón, la victoria es segura aunque te toque mover. Avanza el rey de lado, nunca el peón antes de tiempo.',
    hint: 'Juega el rey a d6 o f6. Cuando el rival se aparte, adelanta el peón con el rey a su lado.' },
  { id: 'k-front', group: 'Finales de peones', level: 2, title: 'El rey delante del peón', fen: '8/8/3k4/8/8/4K3/4P3/8 w - - 0 1', side: 'white', goal: 'win', until: 'promote',
    idea: 'El peón se queda atrás: primero avanza el rey para ganar la oposición y colocarse delante. El peón se mueve solo cuando el rey ya le abre camino.',
    hint: 'Sube el rey (Re4 o Rd4). Si empujas el peón ahora, el rey rival se pone delante y es tablas.' },
  { id: 'far-pawn', group: 'Finales de peones', level: 2, title: 'El peón pasado lejano', fen: '8/8/8/3k3p/P7/3K3P/8/8 w - - 0 1', side: 'white', goal: 'win', until: 'promote',
    idea: 'Tu peón de a es un señuelo: el rey rival tendrá que ir a por él. Mientras, tu rey se come los peones del otro flanco.',
    hint: 'Avanza el peón de a para alejar al rey negro y lleva tu rey hacia h5.' },

  { id: 'lucena', group: 'Finales de torres', level: 2, title: 'Posición de Lucena: el puente', fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', side: 'white', goal: 'win', until: 'promote',
    idea: 'Aparta al rey rival con un jaque, saca tu rey de delante del peón y construye el «puente»: la torre en la cuarta fila tapa los jaques laterales.',
    hint: 'Primero Td1+ para empujar al rey negro. Después la torre a d4 y el rey sale hacia c7/c6 cubriéndose con ella.' },
  { id: 'r-pawn', group: 'Finales de torres', level: 2, title: 'Torre contra peón', fen: '8/8/8/8/8/2k5/1p6/1K4R1 w - - 0 1', side: 'white', goal: 'win', until: 'capture',
    idea: 'Tu rey bloquea el peón; la torre lo ataca desde atrás o desde un lado. El rey negro lo protege, así que busca ganar un tiempo con jaques.',
    hint: 'La torre debe vigilar la fila de coronación. Gana el peón cuando el rey negro no llegue a protegerlo.' },

  { id: 'q-pawn', group: 'Dama contra peón', level: 2, title: 'Dama contra peón en séptima', fen: '8/8/8/8/8/K7/3pk3/7Q w - - 0 1', side: 'white', goal: 'win', until: 'capture',
    idea: 'Con jaques y ataques al peón, obliga al rey negro a ponerse delante de su peón. Cada vez que lo hace, ganas un tiempo para acercar tu rey.',
    hint: 'Busca jaques que acerquen la dama; cuando el rey negro bloquee su peón en d1, acerca tu rey una casilla.' },

  { id: 'opp-def', group: 'Tablas que hay que saber', level: 1, title: 'Defender con la oposición', fen: '4k3/8/8/4K3/4P3/8/8/8 b - - 0 1', side: 'black', goal: 'draw', until: 'hold', hold: 12,
    idea: 'Contra rey y peón, ponte delante del peón y responde a cada paso del rey blanco tomando la oposición (reyes enfrentados con una casilla en medio).',
    hint: 'Juega Re7: frente al rey blanco. Cuando el peón llegue a la séptima con jaque, retrocede a la casilla de coronación.' },
  { id: 'square', group: 'Tablas que hay que saber', level: 1, title: 'La regla del cuadrado', fen: '8/8/8/4k3/P7/8/8/7K b - - 0 1', side: 'black', goal: 'draw', until: 'hold', hold: 8,
    idea: 'Dibuja un cuadrado desde el peón hasta la fila de coronación. Si tu rey entra en él, alcanza al peón.',
    hint: 'Entra en el cuadrado con Rd4 o Rd5 y sigue al peón hasta capturarlo.' },
  { id: 'rook-pawn', group: 'Tablas que hay que saber', level: 1, title: 'Peón de torre: a la esquina', fen: '7k/8/6K1/7P/8/8/8/8 b - - 0 1', side: 'black', goal: 'draw', until: 'hold', hold: 10,
    idea: 'Con peón de torre, si tu rey llega a la esquina de coronación ya no se le puede sacar: el blanco solo puede ahogarte o dejarte salir.',
    hint: 'Rg8 y luego vuelve a h8 o g8 según el rey blanco. No te alejes de la esquina.' },
  { id: 'wrong-bishop', group: 'Tablas que hay que saber', level: 2, title: 'El alfil equivocado', fen: '7k/8/6KP/8/8/8/8/3B4 b - - 0 1', side: 'black', goal: 'draw', until: 'hold', hold: 10,
    idea: 'El alfil blanco de casillas claras no controla h8 (casilla oscura). Si tu rey no sale de la esquina, son tablas aunque el blanco tenga pieza y peón.',
    hint: 'Juega entre g8 y h8. No dejes que el rey blanco te saque de la esquina.' },
  { id: 'philidor', group: 'Tablas que hay que saber', level: 2, title: 'Defensa de Philidor', fen: '4k3/7R/8/3KP3/8/8/8/r7 b - - 0 1', side: 'black', goal: 'draw', until: 'hold', hold: 14,
    idea: 'Pon la torre en tu tercera fila (aquí, la sexta) para que el rey blanco no avance. Cuando el peón llegue a esa fila, la torre se va atrás y da jaques desde lejos.',
    hint: 'Ta6. Espera en esa fila; si el peón avanza a e6, la torre baja a la primera fila y da jaques por detrás.' },
  { id: 'q-cpawn', group: 'Tablas que hay que saber', level: 3, title: 'Peón de alfil contra dama', fen: 'K7/8/8/8/8/8/2pk4/7Q w - - 0 1', side: 'black', goal: 'draw', until: 'hold', hold: 12,
    idea: 'Con peón de alfil (o de torre) en séptima, cuando el rey blanco está lejos, te salva el ahogado: si la dama te obliga a ir a la esquina, comerte es ahogarte.',
    hint: 'Si te dan jaque, ve a la esquina (b1 o a1) en vez de tapar el peón: si la dama toma tiempo para acercar al rey, quedas ahogado.' },
];
