// Estructuras de peones: cómo reconocerlas y qué plan sigue cada bando en el medio juego.

export interface Structure {
  id: string;
  es: string;
  /** Familias de aperturas (clave en inglés) que suelen llevar a ella. */
  families: string[];
  what: string;
  white: string[];
  black: string[];
  /** Rupturas de peón típicas. */
  breaks: string;
  /** Jugadas de ejemplo que llegan a la estructura. */
  example: string;
  detect: (p: Pawns) => boolean;
}

export interface Pawns { w: Set<string>; b: Set<string> }

export function pawnsOf(fen: string): Pawns {
  const w = new Set<string>(), b = new Set<string>();
  fen.split(' ')[0].split('/').forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += Number(ch); continue; }
      const sq = 'abcdefgh'[f] + (8 - r);
      if (ch === 'P') w.add(sq); else if (ch === 'p') b.add(sq);
      f++;
    }
  });
  return { w, b };
}

const fileHas = (s: Set<string>, file: string) => [...s].some((q) => q[0] === file);
const W = (p: Pawns, ...q: string[]) => q.every((x) => p.w.has(x));
const B = (p: Pawns, ...q: string[]) => q.every((x) => p.b.has(x));
const noW = (p: Pawns, ...files: string[]) => files.every((f) => !fileHas(p.w, f));
const noB = (p: Pawns, ...files: string[]) => files.every((f) => !fileHas(p.b, f));

/** En orden: la primera que encaja es la que se muestra (las más concretas van antes). */
export const STRUCTURES: Structure[] = [
  {
    id: 'iqp-w', es: 'Peón aislado de dama (blancas)',
    families: ["Queen's Gambit Accepted", "Queen's Gambit Declined", 'Caro-Kann Defense', 'French Defense', 'Sicilian Defense', 'Nimzo-Indian Defense', 'Semi-Slav Defense'],
    what: 'Las blancas tienen un peón en d4 sin peones vecinos en las columnas c y e. Es a la vez una fuerza (controla e5 y c5, da espacio y columnas semiabiertas) y una debilidad (no puede defenderlo otro peón y la casilla d5 es un puesto ideal para el rival).',
    white: [
      'Juega al ataque mientras haya piezas: el peón da casillas a los caballos (**♘e5**) y abre diagonales para los alfiles hacia el enroque negro.',
      'Formación típica: **♗d3** o **♗b1** con **♕c2/♕d3** apuntando a h7, torre a **e1** o **d1** y la otra a **c1** o a la tercera fila.',
      'La ruptura **d4-d5** es la idea clave: abre el juego en el momento justo, aunque cueste el peón.',
      'Evita los cambios de piezas: cada cambio acerca un final en el que el peón aislado solo es una debilidad.',
    ],
    black: [
      'Bloquea el peón: pon una pieza, idealmente un caballo, en **d5**. Desde ahí no lo puede echar ningún peón.',
      'Cambia piezas, sobre todo los alfiles de casillas claras y los caballos que atacan tu enroque.',
      'Presiona d4 con **♖d8**, **♘c6** y el alfil en **f6** o en la gran diagonal.',
      'En el final, el peón aislado suele caer: no tengas prisa.',
    ],
    breaks: 'Blancas: d4-d5 para abrir. Negras: ninguna; buscan bloquear en d5 y cambiar piezas.',
    example: 'e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6 Nf3 Be7 cxd5 Nxd5 Bd3 Nc6 O-O O-O',
    detect: (p) => W(p, 'd4') && noW(p, 'c', 'e') && noB(p, 'd'),
  },
  {
    id: 'iqp-b', es: 'Peón aislado de dama (negras)',
    families: ['Tarrasch Defense', "Queen's Gambit Declined", 'Scandinavian Defense', 'French Defense'],
    what: 'Ahora son las negras las que tienen el peón aislado en d5. Las ideas son las mismas con los colores cambiados: actividad a cambio de una debilidad fija.',
    white: [
      'Bloquea en **d4** con un caballo y presiona d5 con **♗g2** (fianchetto), **♖d1** y **♕b3**.',
      'Cambia piezas activas: un final con el peón aislado rival suele ser cómodo.',
      'Si el rival juega ...d4, asegúrate de poder bloquearlo o ganarlo.',
    ],
    black: [
      'Piezas activas: **♘c6**, **♘f6**, alfiles en **e6/g4** y **d6/c5**, torres a **c8** y **e8**.',
      'Busca el ataque en el flanco de rey con **...♘e4** apoyado por el peón.',
      'La ruptura **...d5-d4** libera el juego cuando las piezas están listas.',
    ],
    breaks: 'Negras: ...d5-d4. Blancas: ninguna; bloquean en d4.',
    example: 'd4 d5 c4 e6 Nc3 c5 cxd5 exd5 Nf3 Nc6 g3 Nf6 Bg2 Be7 O-O O-O dxc5 Bxc5',
    detect: (p) => B(p, 'd5') && noB(p, 'c', 'e') && noW(p, 'd'),
  },
  {
    id: 'hanging', es: 'Peones colgantes',
    families: ["Queen's Gambit Declined", "Queen's Indian Defense", 'Nimzo-Indian Defense', 'Tarrasch Defense'],
    what: 'Dos peones unidos en c5 y d5 (o c4 y d4) sin peones en las columnas b y e. Controlan mucho centro, pero si se ven obligados a avanzar quedan casillas débiles detrás.',
    white: [
      'Contra los colgantes negros: presiona c5 y d5 con **♖c1**, **♖d1**, **♕a4/♕b3** y el alfil en **f3** o **g2**.',
      'Obliga a uno de los dos a avanzar: si juegan ...c4 o ...d4, la casilla que queda atrás (d5 o c5) es tuya.',
      'Cambia piezas: con menos material, los colgantes son blancos fáciles.',
    ],
    black: [
      'Mantén los peones juntos y úsalos para el ataque: el avance **...d4** o **...c4** en el momento justo abre líneas.',
      'Piezas activas detrás de ellos: alfiles en **b7** y **d6**, torres en **c8** y **d8**.',
      'No cambies piezas sin motivo: los colgantes necesitan dinamismo.',
    ],
    breaks: 'El bando de los colgantes: ...d4 o ...c4 (o d5/c5 con blancas).',
    example: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5 Nxd5 Bxe7 Qxe7 Nxd5 exd5 Rc1 Be6 Qa4 c5 Qa3 Rc8 Bb5 a6 dxc5 bxc5 O-O Ra7 Be2 Nd7',
    detect: (p) => (B(p, 'c5', 'd5') && noB(p, 'b', 'e')) || (W(p, 'c4', 'd4') && noW(p, 'b', 'e')),
  },
  {
    id: 'carlsbad', es: 'Carlsbad',
    families: ["Queen's Gambit Declined", 'Nimzo-Indian Defense', 'Slav Defense', 'Semi-Slav Defense'],
    what: 'Tras el cambio cxd5 exd5, las blancas tienen d4 y e3 frente a los peones negros de c6 y d5. Las blancas tienen la columna c semiabierta y las negras la columna e.',
    white: [
      'El **ataque de minorías**: dos peones (a y b) contra tres (a, b y c). Con **♖b1**, **b4** y **b5** se cambia en c6 y queda un peón débil en c6 o en d5.',
      'Otra opción es el plan central: **♘ge2**, **f3** y **e4**, con el rey enrocado en largo o en corto.',
      'Un caballo en **e5** o **c5** es una pieza muy fuerte en esta estructura.',
    ],
    black: [
      'Juega en el flanco de rey: **...♘e4**, **...f5** o el traslado **...♘f8-g6** con la torre en e8 y la dama hacia h4 o f6.',
      'Contra el ataque de minorías, **...a5** frena b4, y **...b5** fija los peones a costa de dejar c6 retrasado.',
      'La casilla **e4** es tu puesto: un caballo allí, apoyado por ...f5, molesta mucho.',
    ],
    breaks: 'Blancas: b4-b5 (minorías) o e3-e4. Negras: ...c5 cuando lo permite, o ...f5-f4 en el flanco de rey.',
    example: 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 c6 Bd3 Nbd7 Qc2 O-O Nf3 Re8 O-O Nf8',
    detect: (p) => W(p, 'd4') && noW(p, 'c') && B(p, 'd5', 'c6') && noB(p, 'e'),
  },
  {
    id: 'carlsbad-rev', es: 'Carlsbad invertida',
    families: ['Caro-Kann Defense', 'London System', 'Slav Defense', "Queen's Pawn Game", 'Colle System'],
    what: 'La misma estructura con los colores cambiados: las blancas tienen c3 y d4 frente a d5 y e6 (por ejemplo en la Caro-Kann del cambio). Ahora son las negras las que pueden atacar con los peones del flanco de dama.',
    white: [
      'Tu juego está en el flanco de rey: **♗d3**, **♕c2** y **♘e5** con la idea **f4** y un ataque sobre el enroque.',
      'La casilla **e5** es tu puesto: un caballo allí, apoyado por f4, es muy molesto.',
      'Vigila el ataque de minorías negro (...b5-b4): responde con **a3** o con contrajuego en el centro.',
    ],
    black: [
      'Ataque de minorías con **...♖b8**, **...b5** y **...b4** para dejar a las blancas con un peón débil en c3.',
      'El alfil de casillas claras sale antes de ...e6: **...♗f5** o **...♗g4** para cambiarlo por una pieza blanca.',
      'Un caballo en **e4** o en **c4** es una buena pieza.',
    ],
    breaks: 'Negras: ...b5-b4. Blancas: f4-f5 o e3-e4 en el centro.',
    example: 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4 Qb3 Qd7 Nd2 e6',
    detect: (p) => W(p, 'd4', 'c3') && noW(p, 'e') && B(p, 'd5') && noB(p, 'c'),
  },
  {
    id: 'hedgehog', es: 'Erizo',
    families: ['English Opening', 'Sicilian Defense', "Queen's Indian Defense"],
    what: 'Las negras se colocan con peones en a6, b6, d6 y e6 contra el centro blanco de c4 y e4. Parece pasivo, pero está lleno de energía: todas las piezas negras esperan la ruptura.',
    white: [
      'Tienes espacio: no tengas prisa. Coloca las piezas en sus mejores casillas y vigila las rupturas **...b5** y **...d5**.',
      'Planes de ataque: **g4-g5** (o f4-f5) en el flanco de rey, o **♘d5** para ganar espacio.',
      'Evita la sobreextensión: cada avance de peón deja casillas libres para los caballos negros.',
    ],
    black: [
      'Prepara pacientemente las rupturas **...b5** y **...d5**. Cuando una funciona, todas tus piezas cobran vida.',
      'Piezas típicas: **♗b7**, **♗e7**, **♘bd7**, **♕c7**, torres en **c8** y **d8**.',
      'Si las blancas se precipitan, el contraataque en el centro suele ser decisivo.',
    ],
    breaks: 'Negras: ...b5 y ...d5. Blancas: e4-e5, g4-g5, c4-c5 en el momento justo.',
    example: 'c4 c5 Nf3 Nf6 Nc3 e6 g3 b6 Bg2 Bb7 O-O Be7 d4 cxd4 Qxd4 d6 e4 a6 Qe3 Nbd7',
    detect: (p) => W(p, 'c4', 'e4') && noW(p, 'd') && B(p, 'a6', 'b6', 'd6', 'e6') && noB(p, 'c'),
  },
  {
    id: 'maroczy', es: 'Atenaza Maroczy',
    families: ['Sicilian Defense', 'English Opening'],
    what: 'Las blancas ponen peones en c4 y e4 contra la Siciliana, sujetando la casilla d5 y frenando la liberación ...d5 y ...b5. Las negras suelen tener d6 y el alfil en fianchetto.',
    white: [
      'Mantén la atenaza: con **c4 y e4** las negras casi nunca pueden jugar ...d5 ni ...b5.',
      'Plan típico: **♗e3**, **♕d2**, **f3** y torres en **c1** y **d1**; luego **b4** o **c5** para ganar espacio en el flanco de dama.',
      'Evita cambios que liberen el juego negro.',
    ],
    black: [
      'Cambia piezas para tener más espacio: **...♘xd4** y **...♗e6** para cambiar los caballos y alfiles.',
      'Las rupturas son **...b5** (preparada con ...a6 y ...♖b8) y **...f5**.',
      'La casilla **c5** es tu puesto: un caballo allí presiona e4 y b3.',
    ],
    breaks: 'Negras: ...b5 y ...f5. Blancas: b4 y c5 para ganar el flanco de dama.',
    example: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Bg7 Be3 Nf6 Nc3 O-O Be2 d6 O-O Bd7',
    detect: (p) => W(p, 'c4', 'e4') && noW(p, 'd') && B(p, 'd6') && noB(p, 'c'),
  },
  {
    id: 'd5-hole', es: 'Agujero en d5 (Najdorf y Sveshnikov)',
    families: ['Sicilian Defense'],
    what: 'Las negras juegan ...e5 en la Siciliana: ganan espacio y tiempo contra el caballo de d4, pero el peón de d6 queda retrasado y la casilla d5 es débil para siempre.',
    white: [
      'Todo gira en torno a **d5**: cambia las piezas que la controlan (sobre todo el caballo de f6 con **♗g5xf6**) y coloca allí un caballo.',
      'Un caballo en d5 que no se puede cambiar suele valer más que un alfil negro.',
      'Presiona d6 si la columna d se abre.',
    ],
    black: [
      'Controla d5 con **...♗e6**, **...♘f6** y **...♗e7**, o elimínalo con la ruptura **...d5** cuando esté bien preparada.',
      'Busca contrajuego con **...b5-b4** para echar al caballo de c3, o con **...f5**.',
      'Tu pareja de alfiles y tu peón de e5 dan buen juego si d5 está controlada.',
    ],
    breaks: 'Negras: ...d5 (liberación) y ...f5 o ...b5-b4. Blancas: f4 o a4-a5.',
    example: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7 O-O O-O Be3 Be6',
    detect: (p) => W(p, 'e4') && noW(p, 'd') && B(p, 'd6', 'e5') && noB(p, 'c'),
  },
  {
    id: 'open-sicilian', es: 'Siciliana abierta (Scheveningen y Dragón)',
    families: ['Sicilian Defense'],
    what: 'Tras d4 cxd4, las blancas tienen e4 contra d6 (y a menudo e6): las negras tienen dos peones centrales contra uno, y las blancas más espacio y desarrollo.',
    white: [
      'Juega al ataque: enroque largo con **♗e3, ♕d2, f3 y g4-g5** (Ataque inglés o Yugoslavo) o un ataque central con **f4** y **e5**.',
      'La ruptura **e4-e5** o el sacrificio en **d5/e6/b5** aparecen cuando las piezas blancas están activas.',
      'No te olvides del centro: si las negras logran ...d5 con comodidad, igualan.',
    ],
    black: [
      'Tu contrajuego está en el flanco de dama: columna c semiabierta con **...♖c8**, **...b5-b4** y a veces el sacrificio de calidad en **c3**.',
      'Las rupturas centrales **...d5** y **...e5** liberan tu juego si están bien preparadas.',
      'Ten cuidado con el ataque blanco: a menudo la carrera de ataques decide la partida.',
    ],
    breaks: 'Negras: ...d5, ...b5-b4, ...♖xc3. Blancas: e4-e5, f4-f5, g4-g5.',
    example: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6 Be3 a6 f3 b5 Qd2 Nbd7 g4 h6',
    detect: (p) => W(p, 'e4') && noW(p, 'd') && B(p, 'd6') && noB(p, 'c'),
  },
  {
    id: 'french-chain', es: 'Cadena francesa (d4-e5 contra d5-e6)',
    families: ['French Defense', 'Caro-Kann Defense'],
    what: 'Las blancas tienen la cadena d4-e5 y las negras d5-e6 (o d5-c6 en la Caro-Kann del avance). Las blancas tienen espacio en el flanco de rey; las negras atacan la base de la cadena.',
    white: [
      'Defiende la base **d4** con **c3**, **♘f3** y a veces **♘e2**.',
      'Ataca en el flanco de rey, donde tienes espacio: **♗d3**, **♕g4** u **h4-h5**, y **f4-f5** para abrir líneas.',
      'Un caballo en **d4** bloqueando es excelente si el peón de d4 se cambia.',
    ],
    black: [
      'Ataca la base de la cadena: **...c5** contra d4, apoyado por **...♘c6** y **...♕b6**.',
      'La segunda ruptura es **...f6** contra e5, sobre todo si tu alfil malo de c8 puede salir.',
      'El alfil de c8 es tu pieza problemática: busca cambiarlo (**...b6** y **...♗a6**) o sacarlo antes de ...e6.',
    ],
    breaks: 'Negras: ...c5 y ...f6. Blancas: f4-f5, c3-c4 o a veces d4xc5.',
    example: 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 Bd7 b4 cxd4 cxd4 Rc8',
    detect: (p) => W(p, 'd4', 'e5') && B(p, 'd5') && (B(p, 'e6') || B(p, 'c6')),
  },
  {
    id: 'kid-closed', es: 'Centro cerrado de la India de rey',
    families: ["King's Indian Defense", 'Old Indian Defense', 'Benoni Defense', 'Pirc Defense'],
    what: 'Cadenas opuestas: las blancas d5-e4 (con c4) contra d6-e5 de las negras. El centro está bloqueado, así que cada bando ataca en el flanco hacia el que apuntan sus peones.',
    white: [
      'Ataca en el flanco de dama: **c4-c5**, **b4** y **♘d2-c4**, con la idea de abrir la columna c.',
      'Mantén tu rey seguro: las negras van a por él con ...f5-f4 y ...g5.',
      'A veces conviene frenar el ataque negro con **g4** o con **f3** y **♗e3**.',
    ],
    black: [
      'Ataca en el flanco de rey: **...♘e8 o ...♘d7**, **...f5**, **...f4**, **...g5-g4** y lleva las piezas hacia el rey blanco.',
      'La carrera de ataques es típica: cada tiempo cuenta.',
      'El alfil de g7 parece malo detrás de e5, pero defiende y vuelve a la vida cuando el centro se abre.',
    ],
    breaks: 'Negras: ...f5 (y ...f4, ...g5-g4). Blancas: c4-c5 y f2-f3/g4.',
    example: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7 Ne1 Nd7',
    detect: (p) => W(p, 'd5', 'e4') && B(p, 'd6', 'e5'),
  },
  {
    id: 'benoni', es: 'Benoni moderna',
    families: ['Benoni Defense', 'Benko Gambit'],
    what: 'Las blancas tienen una mayoría central (d5 y e4) frente a la mayoría negra en el flanco de dama (c5 y b7). La lucha es dinámica: el centro blanco contra la actividad negra.',
    white: [
      'Avanza en el centro: la ruptura **e4-e5** es tu gran arma, preparada con **f4** y **♖e1**.',
      'Frena la mayoría negra con **a4** para impedir ...b5.',
      'Un caballo en **c4** presiona d6.',
    ],
    black: [
      'Mueve tu mayoría en el flanco de dama: **...a6**, **...♖b8** y **...b5**, con el alfil de g7 apuntando por la gran diagonal.',
      'Controla e5 para frenar el centro blanco: **...♘bd7-e5**.',
      'Juego activo de piezas: torre en **e8**, dama en **c7** o **e7**.',
    ],
    breaks: 'Blancas: e4-e5 y f4-f5. Negras: ...b5 y ...c4.',
    example: 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6 Nf3 Bg7 Be2 O-O O-O Re8',
    detect: (p) => W(p, 'd5') && noW(p, 'c') && B(p, 'c5', 'd6') && noB(p, 'e'),
  },
  {
    id: 'stonewall', es: 'Muro de piedra (Stonewall)',
    families: ['Dutch Defense', "Queen's Pawn Game", 'Colle System', 'Bird Opening'],
    what: 'Peones en c3/c6, d4/d5, e3/e6 y f4/f5: un muro que controla e5 (o e4) con fuerza. A cambio, el alfil de casillas oscuras queda encerrado.',
    white: [
      'Con el muro blanco (d4, e3, f4, c3): coloca un caballo en **e5**, el alfil en **d3** y ataca con **♕f3/♕h5**, **♖f3-h3** y **g4**.',
      'Contra el muro negro: cambia el alfil bueno negro y ocupa **e5** con un caballo; la ruptura **e2-e4** o **g4** abre el juego.',
    ],
    black: [
      'Con el muro negro (d5, e6, f5, c6): caballo a **e4**, ataque con **...♕e8-h5**, **...♖f6-h6** y **...g5**.',
      'Saca el alfil de c8 por **...b6 y ...♗b7** o por **...♗d7-e8-h5**.',
    ],
    breaks: 'Con el muro: g4-g5 o ...g5-g4. Contra el muro: e2-e4 o c4xd5 para abrir.',
    example: 'd4 f5 c4 Nf6 g3 e6 Bg2 d5 Nf3 c6 O-O Bd6 b3 Qe7 Ne5 O-O',
    detect: (p) => (B(p, 'c6', 'd5', 'e6', 'f5')) || (W(p, 'c3', 'd4', 'e3', 'f4')),
  },
  {
    id: 'small-center', es: 'Centro d4 contra e6 (Caro-Kann y Francesa)',
    families: ['Caro-Kann Defense', 'French Defense', 'Scandinavian Defense'],
    what: 'Tras ...dxe4 y el cambio, las blancas tienen el peón de d4 y las negras c6 y e6 (o c7 y e6). Las blancas tienen más espacio; las negras una posición sólida sin debilidades.',
    white: [
      'Usa tu espacio: el puesto **e5** para un caballo y el ataque en el flanco de rey con **♕e2**, **♗d3** y enroque largo.',
      'La idea **d4-d5** abre líneas si tus piezas están mejor colocadas.',
      'Peón en **h5** (con h4-h5) frena el flanco de rey negro en muchas líneas de la Caro-Kann.',
    ],
    black: [
      'Libérate con las rupturas **...c5** y **...e5**: con una de ellas el juego queda igualado.',
      'Coloca las piezas sin prisa: **...♘bd7**, **...♘gf6**, **...♕c7**, enroque.',
      'Cambiar piezas te favorece: tienes menos espacio, pero ninguna debilidad.',
    ],
    breaks: 'Negras: ...c5 y ...e5. Blancas: d4-d5 y a veces c4-c5.',
    example: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6',
    detect: (p) => W(p, 'd4') && noW(p, 'e') && B(p, 'e6') && noB(p, 'd'),
  },
  {
    id: 'spanish', es: 'Centro español (tensión e4 contra e5)',
    families: ['Ruy Lopez', 'Italian Game', 'Four Knights Game', 'Philidor Defense', 'Vienna Game'],
    what: 'Las blancas tienen e4 (con d3 o d4) y las negras e5 y d6. Es una lucha lenta por el centro: las blancas preparan d4 y las negras intentan mantener e5.',
    white: [
      'Prepara **d4** con **c3**, **♖e1** y **h3** (para evitar ...♗g4).',
      'La maniobra **♘bd2-f1-g3** lleva el caballo hacia el flanco de rey y f5.',
      'Si las negras ceden el centro con ...exd4, juega contra d6; si cierran con d5, ataca en el flanco de dama con **c4** o **a4**.',
    ],
    black: [
      'Mantén el punto fuerte **e5**: **...♘c6**, **...d6**, **...♗e7**, **...♖e8**.',
      'Contrajuego en el flanco de dama con **...b5**, **...♘a5** y **...c5**, o en el centro con **...d5** si está bien preparado.',
      'Si el centro se cierra, la ruptura **...f5** es la gran idea.',
    ],
    breaks: 'Blancas: d3-d4 y a4. Negras: ...d5, ...c5 y ...f5.',
    example: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Na5 Bc2 c5 d4',
    detect: (p) => W(p, 'e4') && B(p, 'e5', 'd6') && (W(p, 'd3') || W(p, 'd4')),
  },
  {
    id: 'open-center', es: 'Centro abierto',
    families: ['Scotch Game', 'Italian Game', 'Center Game', 'Danish Gambit', 'Petrov Defense', "Queen's Gambit Accepted", 'Scandinavian Defense'],
    what: 'No quedan peones en las columnas d y e. Las piezas mandan: el desarrollo, la actividad y la seguridad del rey valen más que cualquier plan de peones.',
    white: [
      'Desarrolla rápido y lleva las torres a las columnas abiertas **d** y **e**.',
      'Busca casillas fuertes para tus caballos (**d5**, **f5**, **e5**) y apunta los alfiles al rey contrario.',
      'Cada tiempo cuenta: en un centro abierto, quien se desarrolla mejor ataca.',
    ],
    black: [
      'Lo mismo para ti: desarrollo, enroque y torres al centro.',
      'Cambia las piezas atacantes si estás más atrasado en el desarrollo.',
      'La mayoría de peones en un flanco puede decidir el final: tenla en cuenta.',
    ],
    breaks: 'Casi no hay rupturas de peón: se juega con las piezas.',
    example: 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 e5 dxe5 Qxe5+ Be2 Bb4 Nf3 Qe7 O-O Nf6',
    detect: (p) => noW(p, 'd', 'e') && noB(p, 'd', 'e'),
  },
];

export function structureOf(fen: string): Structure | undefined {
  const p = pawnsOf(fen);
  return STRUCTURES.find((s) => s.detect(p));
}
