// Partidas modelo: de la apertura al plan del medio juego. Un {! comentario} marca una jugada de plan,
// que luego se puede entrenar como ejercicio («¿cuál es el plan aquí?»).
import { familyKey } from './names';

export interface ModelGame {
  id: string;
  title: string;
  /** Familias (clave en inglés) a las que pertenece. */
  families: string[];
  /** Estructura de peones que ilustra (id de structures.ts). */
  structure?: string;
  side: 'white' | 'black';
  /** Jugadores y lugar si es una partida real; vacío si es ilustrativa. */
  who?: string;
  text: string;
}

export interface ParsedModel extends ModelGame {
  sans: string[];
  notes: string[];
  /** Índices de las jugadas de plan (las marcadas con {!}). */
  keys: number[];
}

const RAW: ModelGame[] = [
  {
    id: 'm-carlsbad', title: 'El ataque de minorías en la Carlsbad', families: ["Queen's Gambit Declined"], structure: 'carlsbad', side: 'white',
    text: `d4 d5 c4 e6 Nc3 Nf6 cxd5 {El cambio que define la estructura: las blancas tendrán la columna c y las negras la columna e.} exd5 Bg5 Be7 e3 c6 Bd3 Nbd7 Qc2 O-O Nf3 Re8 O-O Nf8 {Maniobra típica: el caballo va a g6 para defender el flanco de rey.}
      Rab1 {! Ataque de minorías: la torre apoya el avance b4-b5 de dos peones contra tres.} a5 {Frena b4 por un momento.} a3 {Prepara b4 de todos modos.} Ng6
      b4 {! Segundo paso del plan: el peón de b avanza aunque haya que cambiar en b4.} axb4 axb4 Bd6
      b5 {! El golpe: si las negras cambian en b5 o dejan cambiar en c6, quedará un peón débil.} Bg4 bxc6 bxc6 {Ahora c6 está retrasado en una columna semiabierta: ese es el objetivo de las blancas para el resto de la partida.}
      Na4 {! El caballo va hacia c5, la casilla que queda delante del peón débil.} Qc7 Nc5 {El caballo en c5 bloquea y presiona. Las blancas seguirán con Rfc1 y Qa4 contra c6; las negras buscan contrajuego en el flanco de rey.}`,
  },
  {
    id: 'm-iqp', title: 'El peón aislado al ataque (Panov)', families: ['Caro-Kann Defense'], structure: 'iqp-w', side: 'white',
    text: `e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6 Nf3 Be7 cxd5 Nxd5 Bd3 Nc6 O-O O-O {Ya está el peón aislado de d4: las blancas tienen espacio y piezas activas, las negras la casilla d5.}
      Re1 {La torre controla e5 y apoya la futura ruptura d5.} Bf6 Be4 {El alfil presiona d5 y deja la diagonal b1-h7 para la dama.} Nce7
      Ne5 {! El caballo en e5, apoyado por d4, es la pieza clave: no lo puede echar ningún peón negro.} g6 Bh6 {Cambia el alfil que defiende las casillas oscuras del enroque.} Bg7 Bxg7 Kxg7
      Qf3 {! La dama se suma al ataque contra f7, apoyada por el caballo de e5.} b6 Rad1 {! La torre apoya d4 y prepara la ruptura d4-d5.} Bb7 {Todas las piezas blancas están activas. El plan sigue con h4-h5 o con d4-d5 cuando haga falta abrir líneas; las negras quieren cambiar piezas y bloquear en d5.}`,
  },
  {
    id: 'm-french', title: 'Contra la cadena: la ruptura ...c5 (Francesa del avance)', families: ['French Defense'], structure: 'french-chain', side: 'black',
    text: `e4 e6 d4 d5 e5 {La cadena d4-e5 contra d5-e6: las blancas tienen espacio en el flanco de rey.}
      c5 {! El plan de las negras: atacar la base de la cadena (d4).} c3 Nc6 Nf3 Qb6 {Dama, caballo y peón contra d4. También presiona b2.} Be2 cxd4 cxd4
      Nh6 {! El caballo va a f5, desde donde también ataca d4.} Nc3 Nf5 Na4 Qa5+ Bd2 Bb4 Bc3 b5 a3 Bxc3+ Nxc3 b4 axb4 Qxb4
      O-O Nfxd4 {! La presión acumulada da fruto: la base de la cadena cae.} Nxd4 Nxd4 Qd3 Nxe2+ Nxe2 Bd7 {Las negras tienen un peón de más. El siguiente paso es enrocar y, con ...f6, atacar también e5.}`,
  },
  {
    id: 'm-kid', title: 'La carrera de ataques en la India de rey', families: ["King's Indian Defense"], structure: 'kid-closed', side: 'black',
    text: `d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 {El centro se cierra: las blancas atacarán en el flanco de dama y las negras en el de rey.} Ne7
      Ne1 {El caballo va a d3 para apoyar c5.} Nd7 {! El caballo deja paso al peón de f: el ataque negro empieza con ...f5.} Be3
      f5 {! La ruptura típica contra e4.} f3 f4 {! Gana espacio y cierra el alfil de e3; el siguiente paso es ...g5-g4.} Bf2 g5 b4 Nf6 c5 Ng6 cxd6 cxd6 Rc1 Rf7 {La torre defiende la séptima y puede ir a g7.} a4 h5 a5 Bf8 Nb5
      g4 {! Todo hacia el rey blanco: las negras abren la columna g mientras las blancas atacan c7.}`,
  },
  {
    id: 'm-maroczy', title: 'La atenaza Maroczy', families: ['Sicilian Defense'], structure: 'maroczy', side: 'white',
    text: `e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 {! La atenaza: c4 y e4 sujetan d5 y dificultan ...b5. Las negras se quedan sin rupturas fáciles.} Bg7 Be3 Nf6 Nc3 O-O Be2 d6 O-O Bd7 Qd2
      Nxd4 Bxd4 Bc6 f3 {Refuerza e4 para siempre.} a5 b3 Nd7 Be3 {Evita el cambio de alfiles: el de g7 es el mejor defensor negro.} Nc5
      Rab1 {! Prepara a3 y b4 para echar al caballo de c5 y ganar espacio en el flanco de dama.} Qb6 Rfc1 {Las blancas tienen más espacio y ningún punto débil. Las negras buscarán ...f5 o ...b5 con mucha preparación.}`,
  },
  {
    id: 'm-spanish', title: 'La maniobra del caballo en la Española cerrada', families: ['Ruy Lopez'], structure: 'spanish', side: 'white',
    text: `e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 {Evita ...Bg4 y prepara d4.} Na5 Bc2 c5 d4 Qc7
      Nbd2 {! La maniobra clásica: el caballo de b1 irá a f1 y luego a e3 o g3, hacia el flanco de rey.} Bd7 Nf1 Rfe8 Ne3 {! Desde e3 el caballo puede saltar a d5 o f5.} g6 dxe5 dxe5
      Nh2 {El otro caballo va a g4.} Rad8 Qf3 {! Dama y caballos se acercan al enroque negro; el alfil de c2 apunta al flanco de rey.} Be6 Nhg4 Nxg4 Nxg4 {Las blancas tienen la iniciativa en el flanco de rey; las negras juegan en el flanco de dama con ...c4 y ...Nc6-d4.}`,
  },
  {
    id: 'm-najdorf', title: 'La lucha por d5 en la Najdorf', families: ['Sicilian Defense'], structure: 'd5-hole', side: 'white',
    text: `e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 {Gana espacio, pero d5 queda débil para siempre.} Nb3 Be7 O-O O-O Bg5 Be6
      Bxf6 {! Cambia el defensor de d5: el alfil vale menos que el control de esa casilla.} Bxf6
      Nd5 {! El caballo ocupa d5, donde ningún peón negro puede echarlo.} Nd7 Qd3 Rc8 c3 Bg5 {Las blancas mantienen el caballo en d5 y presionan d6; las negras buscan contrajuego con ...f5 o ...b5.}`,
  },
  {
    id: 'm-caro', title: 'Liberarse con ...c5 en la Caro-Kann clásica', families: ['Caro-Kann Defense'], structure: 'small-center', side: 'black',
    text: `e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6 {Una posición sólida: las negras no tienen debilidades y su alfil malo ya está cambiado.} Bd2 Ngf6 O-O-O Be7 Kb1 O-O
      Ne4 Nxe4 Qxe4 Nf6 {Cambiar piezas alivia la falta de espacio.} Qe2 Qd5 {! La dama se centraliza y prepara la ruptura liberadora.} Ne5
      c5 {! La ruptura ...c5 ataca d4 y abre líneas contra el rey blanco enrocado en largo.}`,
  },
  {
    id: 'm-caro-ex', title: 'El puesto de e5 en la Carlsbad invertida', families: ['Caro-Kann Defense'], structure: 'carlsbad-rev', side: 'white',
    text: `e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 {La Caro-Kann del cambio: la Carlsbad con los colores invertidos.} Nf6 Bf4 Bg4 Qb3 {Presiona b7 y d5.} Qd7 Nd2 e6 Ngf3 Bd6 Bxd6 Qxd6 O-O O-O
      Rae1 Rab8 {Las negras preparan el ataque de minorías con ...b5-b4.}
      Ne5 {! El puesto de e5: el caballo apoya el ataque en el flanco de rey y no lo echa ningún peón.} b5 a3 {Frena ...b4 un tiempo.} a5 Qc2 Bh5 f4 {! El peón de f4 apoya el caballo de e5 y prepara el ataque en el flanco de rey con g4 o Rf3.} b4 {Las negras siguen con su plan en el flanco de dama: carrera de ataques en flancos opuestos.}`,
  },
  {
    id: 'm-stonewall', title: 'El caballo de e4 en la Holandesa Stonewall', families: ['Dutch Defense'], structure: 'stonewall', side: 'black',
    text: `d4 f5 c4 Nf6 g3 e6 Bg2 d5 Nf3 c6 {El muro: d5, e6, f5 y c6 controlan e4 con fuerza.} O-O Bd6 b3 Qe7 Ne5 O-O Bb2 b6 {El alfil de c8, encerrado por el muro, sale por b7.} Nd2 Bb7 Rc1
      Ne4 {! El caballo en e4 es la gran pieza del Stonewall: apoyado por d5 y f5, nunca lo echará un peón.} Ndf3 Nd7 Nxd7 Qxd7 Ne5 Qe7 {Las negras siguen con ...Rac8 y ...c5, o con el ataque ...Qe8-h5 y ...g5.}`,
  },
  {
    id: 'c-opera', title: 'La partida de la ópera', families: ['Philidor Defense'], side: 'white', who: 'Paul Morphy contra el duque de Brunswick y el conde Isouard, París 1858',
    text: `e4 e5 Nf3 d6 d4 Bg4 {Las negras clavan el caballo, pero ceden la pareja de alfiles.} dxe5 Bxf3 Qxf3 dxe5 Bc4 {Desarrollo con amenaza: Qxf7 es mate.} Nf6 Qb3 {Doble ataque a f7 y b7.} Qe7 Nc3 c6 Bg5 b5
      Nxb5 {! Morphy sacrifica para abrir líneas: el desarrollo vale más que una pieza.} cxb5 Bxb5+ Nbd7 O-O-O Rd8
      Rxd7 {! Otra entrega para eliminar al defensor.} Rxd7 Rd1 Qe6 Bxd7+ Nxd7
      Qb8+ {! El sacrificio final de dama.} Nxb8 Rd8# {Un ejemplo eterno de desarrollo y apertura de líneas contra un rey en el centro.}`,
  },
  {
    id: 'c-evergreen', title: 'La partida siempreviva', families: ['Italian Game'], side: 'white', who: 'Adolf Anderssen contra Jean Dufresne, Berlín 1852',
    text: `e4 e5 Nf3 Nc6 Bc4 Bc5 b4 {El gambito Evans: un peón por el centro y el desarrollo.} Bxb4 c3 Ba5 d4 exd4 O-O d3 Qb3 Qf6 e5 Qg6 Re1 Nge7 Ba3 b5 Qxb5 Rb8 Qa4 Bb6 Nbd2 Bb7 Ne4 Qf5 Bxd3 Qh5
      Nf6+ {! Abre la columna g... y la columna e.} gxf6 exf6 Rg8 Rad1 {! Una jugada tranquila en medio del ataque: todas las piezas blancas apuntan al rey.} Qxf3
      Rxe7+ {! Empieza la combinación final.} Nxe7 Qxd7+ Kxd7 Bf5+ Ke8 Bd7+ Kf8 Bxe7# {El rey negro, retenido en el centro, cae ante las piezas blancas.}`,
  },
  {
    id: 'c-reti', title: 'Una miniatura en la Caro-Kann', families: ['Caro-Kann Defense'], side: 'white', who: 'Richard Réti contra Savielly Tartakower, Viena 1910',
    text: `e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Qd3 e5 {Las negras abren el juego con su rey todavía en el centro.} dxe5 Qa5+ Bd2 Qxe5 O-O-O Nxe4
      Qd8+ {! El sacrificio de dama: el rey negro queda expuesto a un jaque doble.} Kxd8 Bg5+ Kc7 Bd8# {Mate con dos piezas menores... y una torre que acecha en la columna d.}`,
  },
  {
    id: 'c-immortal', title: 'La partida inmortal', families: ["King's Gambit"], side: 'white', who: 'Adolf Anderssen contra Lionel Kieseritzky, Londres 1851',
    text: `e4 e5 f4 exf4 Bc4 Qh4+ Kf1 b5 Bxb5 Nf6 Nf3 Qh6 d3 Nh5 Nh4 Qg5 Nf5 c6 g4 Nf6 Rg1 cxb5 h4 Qg6 h5 Qg5 Qf3 Ng8 Bxf4 Qf6 Nc3 Bc5
      Nd5 {! Las blancas regalan las torres: lo importante es la actividad de sus piezas menores.} Qxb2 Bd6 {! Entrega también la torre de g1.} Bxg1 e5 Qxa1+ Ke2 Na6 Nxg7+ Kd8
      Qf6+ {! El sacrificio final de dama.} Nxf6 Be7# {Tres piezas menores dan mate a un ejército entero sin desarrollar.}`,
  },
];

function parse(g: ModelGame): ParsedModel {
  const sans: string[] = [];
  const notes: string[] = [];
  const keys: number[] = [];
  for (const t of g.text.match(/\{[^}]*\}|[^\s{}]+/g) ?? []) {
    if (t.startsWith('{')) {
      if (!sans.length) continue;
      let n = t.slice(1, -1).replace(/\s+/g, ' ').trim();
      if (n.startsWith('!')) { keys.push(sans.length - 1); n = n.slice(1).trim(); }
      notes[sans.length - 1] = n;
    } else sans.push(t);
  }
  for (let k = 0; k < sans.length; k++) notes[k] ??= '';
  return { ...g, families: g.families.map(familyKey), sans, notes, keys };
}

export const MODELS: ParsedModel[] = RAW.map(parse);

export const modelsFor = (family: string) => MODELS.filter((m) => m.families.includes(family));
