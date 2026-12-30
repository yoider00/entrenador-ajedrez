// Teoría comentada: aperturas semiabiertas (1.e4 y otra respuesta que no es 1...e5).
import type { Lesson } from './theory';

export const SEMI: Lesson[] = [
  // ───────────── Siciliana ─────────────
  {
    key: 'Sicilian Defense: Najdorf Variation', side: 'black', kind: 'main',
    title: 'Najdorf: el Ataque Inglés (6.Be3)',
    text: `e4 c5 {La Siciliana: las negras luchan por d4 desde el flanco y crean un desequilibrio desde la primera jugada.} Nf3 d6 d4 cxd4 {Las negras cambian un peón de flanco por uno central: tendrán mayoría en el centro.} Nxd4 Nf6 {Ataca e4 y obliga a Nc3.} Nc3
      a6 {La Najdorf: controla b5 (evita Nb5 y Bb5) y prepara ...e5 o ...b5. Es la siciliana de Fischer y Kasparov.} Be3 {El Ataque Inglés: las blancas preparan f3, Qd2, O-O-O y avalancha de peones con g4-g5.}
      e5 {Echa al caballo y gana espacio. La casilla d5 queda débil, pero las negras la vigilarán con ...Be6.} Nb3 Be6 {Controla d5, la casilla clave de esta estructura.} f3 {Prepara g4 y protege e4.} Be7 Qd2 O-O O-O-O {Enroques opuestos: carrera de ataques.}
      Nbd7 g4 b5 {Las negras atacan en el flanco de dama con ...b4 y ...a5; las blancas con g5 y h4. Gana quien llega primero.}`,
  },
  {
    key: 'Sicilian Defense: Najdorf Variation', side: 'white', kind: 'main',
    title: 'Najdorf: la línea clásica 6.Bg5',
    text: `e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 {Clava el caballo de f6 y prepara f4 y e5.} e6 {Desclava con ...Be7 y refuerza d5.}
      f4 {Las blancas amenazan e5 para echar al caballo clavado.} Be7 Qf3 {La dama apoya e5 y prepara O-O-O.} Qc7 {Controla e5.} O-O-O Nbd7 {El caballo refuerza f6 y e5. Posición muy aguda, de las más analizadas del ajedrez.}`,
  },
  {
    key: 'Sicilian Defense: Dragon Variation, Yugoslav Attack', side: 'black', kind: 'main',
    title: 'Dragón: el Ataque Yugoslavo',
    text: `e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 {El Dragón: el alfil irá a g7, donde mira a lo largo de la gran diagonal hasta b2.} Be3 Bg7 f3 {Evita ...Ng4, que molestaría al alfil de e3.} O-O Qd2 Nc6
      Bc4 {El alfil vigila d5 y apunta al rey negro. También frena ...d5.} Bd7 O-O-O {Enroques opuestos: las blancas atacarán con h4-h5.} Rc8 {La torre va a la columna c, donde atacará al rey blanco.}
      Bb3 {Aparta el alfil del ataque ...Ne5-c4.} Ne5 h4 h5 {La Variante Soltis: frena h5 de las blancas. Las negras atacan con ...Nc4 y sacrificios en c3.}`,
  },
  {
    key: 'Sicilian Defense: Accelerated Dragon', side: 'black', kind: 'main',
    title: 'Dragón Acelerado contra el Maroczy',
    text: `e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 {Las negras fianquetean antes de ...d6: así pueden jugar ...d5 de una vez.} c4 {El cerco de Maroczy: los peones en c4 y e4 impiden ...d5 y ...b5.} Bg7 Be3 Nf6 Nc3
      O-O Be2 d6 O-O Bd7 {Las negras se desarrollan con calma y buscarán ...a5, ...Nxd4 y ...Bc6 para presionar e4. Posición sólida, de maniobras.}`,
  },
  {
    key: 'Sicilian Defense: Lasker-Pelikan Variation, Sveshnikov Variation', side: 'black', kind: 'main',
    title: 'Sveshnikov: actividad a cambio de estructura',
    text: `e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 {Echa al caballo de d4 aunque deja un agujero en d5 y el peón de d6 retrasado.} Ndb5 {Amenaza Nd6+.} d6 Bg5 {Ataca al defensor de d5.} a6 Na3 b5 {Encierra al caballo de a3 y gana espacio.}
      Bxf6 gxf6 {¡Peones doblados! A cambio, las negras tienen la pareja de alfiles y controlan e5 y f5.} Nd5 {El caballo ocupa la casilla débil.} f5 {Las negras atacan el centro de inmediato. Posición dinámica y muy teórica.}`,
  },
  {
    key: 'Sicilian Defense: Taimanov Variation', side: 'black', kind: 'main',
    title: 'Taimanov: flexibilidad con ...e6 y ...Nc6',
    text: `e4 c5 Nf3 e6 {Las negras mantienen opciones: ...d6, ...d5, ...Bb4 o ...Bc5.} d4 cxd4 Nxd4 Nc6 Nc3 Qc7 {La dama controla e5 y la columna c.} Be3 a6 Qd2 {Ataque inglés: Qd2, O-O-O y f4 o f3-g4.}
      Nf6 O-O-O Bb4 {Presiona e4 clavando el caballo de c3.} f3 Ne5 {El caballo va a c4 para molestar al alfil de e3 y a la dama.}`,
  },
  {
    key: 'Sicilian Defense: Alapin Variation', side: 'white', kind: 'main',
    title: 'Alapin: 2.c3 para tener un centro clásico',
    text: `e4 c5 c3 {Prepara d4 para responder ...cxd4 con cxd4: centro de dos peones, sin la teoría de la Siciliana Abierta.} Nf6 {Ataca e4: el caballo de b1 no puede defenderlo desde c3.}
      e5 Nd5 {El caballo queda bien en el centro.} d4 cxd4 Nf3 Nc6 cxd4 d6 {Ataca el peón de e5.} Bc4 Nb6 Bb5 {El alfil se mantiene activo.} dxe5 Nxe5 Bd7 {Posición abierta, con el peón de d4 aislado para las blancas pero juego activo.}`,
  },
  {
    key: 'Sicilian Defense: Smith-Morra Gambit', side: 'white', kind: 'main',
    title: 'Smith-Morra: desarrollo por un peón',
    text: `e4 c5 d4 cxd4 c3 {Las blancas entregan un peón para desarrollarse rápido.} dxc3 Nxc3 {El caballo sale con tiempo: las columnas c y d quedan abiertas para las torres blancas.}
      Nc6 Nf3 d6 Bc4 {Apunta a f7.} e6 {Corta la diagonal del alfil.} O-O Nf6 Qe2 {La dama deja d1 libre para la torre.} Be7 Rd1 {Presión en la columna d contra el peón retrasado de d6.}
      e5 {Las negras cierran la columna d.} h3 O-O {Las blancas tienen compensación por el peón con su actividad. Arma práctica muy peligrosa en partidas rápidas.}`,
  },
  {
    key: 'Sicilian Defense: Smith-Morra Gambit Accepted, Siberian Variation', side: 'black', kind: 'trap',
    title: 'La trampa siberiana del Smith-Morra',
    text: `e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 e6 Bc4 Qc7 {La dama controla e5 y mira a h2.} O-O Nf6 Qe2 Ng4 {Amenaza ...Nd4, que ataca la dama y además ...Qh2#.}
      h3 {Parece natural echar al caballo…} Nd4 {…¡pero ahora la dama blanca está atacada y ...Qh2# es inevitable! Las blancas pierden la dama. La jugada correcta era 9.Nb5 o 9.Bd2.}`,
  },
  {
    key: 'Sicilian Defense: Nyezhmetdinov-Rossolimo Attack', side: 'white', kind: 'main',
    title: 'Rossolimo: 3.Bb5 sin teoría abierta',
    text: `e4 c5 Nf3 Nc6 Bb5 {Las blancas evitan la Siciliana Abierta: amenazan cambiar en c6 para doblar los peones negros.} g6 Bxc6 {Cambian la pieza que controla d4 y e5.} dxc6 {Hacia el centro: abre la dama y el alfil.}
      d3 {Cierra el centro, frena el alfil negro de g7 y prepara h3 y Be3.} Bg7 h3 Nf6 Nc3 O-O Be3 b6 {Estructura estratégica: las blancas buscan Qd2 y Bh6; las negras usarán la pareja de alfiles.}`,
  },
  {
    key: 'Sicilian Defense: Grand Prix Attack', side: 'white', kind: 'side',
    title: 'Ataque Grand Prix: f4 y ataque al rey',
    text: `e4 c5 Nc3 Nc6 f4 {Una línea agresiva y sencilla de aprender: las blancas atacan en el flanco de rey con f4-f5.} g6 Nf3 Bg7 Bc4 {El alfil apunta a f7 y e6.} e6 {Corta la diagonal.}
      f5 {¡El golpe típico! Abre la columna f.} Nge7 fxe6 dxe6 d3 O-O O-O {Las blancas tienen la columna f para atacar; las negras, el centro y la gran diagonal.}`,
  },
  {
    key: 'Sicilian Defense: Closed', side: 'white', kind: 'main',
    title: 'Siciliana Cerrada: maniobras en el flanco de rey',
    text: `e4 c5 Nc3 Nc6 g3 {Las blancas fianquetean y evitan abrir el centro.} g6 Bg2 Bg7 d3 d6 Be3 e6 Qd2 {Prepara Bh6 para cambiar el alfil defensor del rey negro.}
      Rb8 {Las negras atacarán en el flanco de dama con ...b5-b4.} Nge2 Nd4 {El caballo ocupa la casilla d4. Las blancas jugarán O-O y f4-f5.}`,
  },
  // ───────────── Francesa ─────────────
  {
    key: 'French Defense: Advance Variation', side: 'black', kind: 'main',
    title: 'Francesa del Avance: atacar la cadena',
    text: `e4 e6 {Las negras preparan ...d5 apoyado por un peón.} d4 d5 e5 {El Avance: gana espacio y encierra el alfil de c8.} c5 {¡Siempre atacar la base de la cadena (d4)!} c3 Nc6 Nf3
      Qb6 {Presiona d4 y b2 a la vez.} a3 {Prepara b4 para ganar espacio en el flanco de dama.} c4 {Cierra el flanco de dama: el peón de b4 quedará sin efecto.} Nbd2 Na5 {El caballo vigila b3 y c4.} Be2 Bd7 {Las negras buscan ...Ne7-f5 y presionar d4.}`,
  },
  {
    key: 'French Defense: Advance Variation, Milner-Barry Gambit', side: 'white', kind: 'side',
    title: 'Gambito Milner-Barry y su trampa',
    text: `e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 Bd3 {¡Las blancas dejan caer d4! Es un gambito poco conocido y muy peligroso.} cxd4 cxd4 Bd7 {Lo prudente: desarrollar. Comer 7...Nxd4? 8.Nxd4 Qxd4?? 9.Bb5+ pierde la dama por el jaque a la descubierta.}
      O-O Nxd4 Nxd4 Qxd4 Nc3 {Las blancas tienen dos peones menos pero muchísimo desarrollo: amenazan Nb5 y Qe2.} a6 Qe2 Ne7 {Posición de ataque para las blancas; las negras deben defenderse con precisión.}`,
  },
  {
    key: 'French Defense: Winawer Variation', side: 'black', kind: 'main',
    title: 'Winawer: la clavada con ...Bb4',
    text: `e4 e6 d4 d5 Nc3 Bb4 {Clava el caballo que defiende e4.} e5 {Cierra el centro.} c5 a3 {Obliga a decidir al alfil.} Bxc3+ bxc3 {Las blancas tienen la pareja de alfiles y peones doblados en el flanco de dama.}
      Ne7 {El caballo va a f5 o c6.} Qg4 {Ataca g7, que ha perdido a su defensor.} O-O {Lo más sólido. 7...Qc7 entrega g7 a cambio de contraataque.} Bd3 Nbc6 {Las negras presionan d4 y el flanco de dama; las blancas atacan al rey.}`,
  },
  {
    key: 'French Defense: Tarrasch Variation', side: 'black', kind: 'main',
    title: 'Tarrasch: 3.Nd2 y el peón aislado',
    text: `e4 e6 d4 d5 Nd2 {Evita la clavada ...Bb4 y deja libre el peón de c para c3.} c5 {Contragolpe en el centro.} exd5 Qxd5 {La dama recaptura: saldrá con tiempo, pero las negras no tendrán peón aislado.} Ngf3 cxd4
      Bc4 Qd6 O-O Nf6 Nb3 Nc6 Nbxd4 Nxd4 Nxd4 a6 {Posición abierta: las blancas tienen algo más de desarrollo y las negras una estructura sana.}`,
  },
  {
    key: 'French Defense: Classical Variation', side: 'black', kind: 'main',
    title: 'Clásica (Steinitz): 4.e5 Nfd7',
    text: `e4 e6 d4 d5 Nc3 Nf6 {Presiona e4.} e5 {Echa al caballo.} Nfd7 f4 {Las blancas refuerzan e5 con otro peón.} c5 {Siempre contra la base de la cadena.} Nf3 Nc6 Be3 {Refuerza d4.}
      a6 Qd2 b5 {Las negras atacan en el flanco de dama, donde las blancas suelen enrocar largo.}`,
  },
  {
    key: 'French Defense: Rubinstein Variation', side: 'black', kind: 'main',
    title: 'Rubinstein: 3...dxe4 sólido',
    text: `e4 e6 d4 d5 Nc3 dxe4 {Las negras ceden el centro para tener un juego sencillo y sin debilidades.} Nxe4 Nd7 {Prepara ...Ngf6 para cambiar caballos sin doblar peones.} Nf3 Ngf6 Nxf6+ Nxf6
      c3 c5 {Golpe en el centro: las negras igualan con juego preciso.}`,
  },
  // ───────────── Caro-Kann ─────────────
  {
    key: 'Caro-Kann Defense: Advance Variation', side: 'black', kind: 'main',
    title: 'Caro-Kann del Avance: el alfil sale antes de ...e6',
    text: `e4 c6 {Prepara ...d5 sin encerrar el alfil de c8: esa es la gran ventaja sobre la Francesa.} d4 d5 e5 Bf5 {El alfil sale antes de cerrar con ...e6.} Nf3 e6 Be2
      c5 {Ataca la base de la cadena.} Be3 Nd7 O-O Ne7 {El caballo irá a c6 o f5.} c4 {Las blancas abren el juego.} dxc4 {Posición equilibrada y muy rica.}`,
  },
  {
    key: 'Caro-Kann Defense: Classical Variation', side: 'black', kind: 'main',
    title: 'Caro-Kann Clásica: 4...Bf5',
    text: `e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 {El alfil sale atacando al caballo.} Ng3 Bg6 h4 {Amenaza h5 para atrapar el alfil.} h6 Nf3 Nd7 h5 Bh7 {El alfil sigue a salvo.}
      Bd3 Bxd3 Qxd3 e6 Bd2 Ngf6 O-O-O Be7 {Estructura sólida para las negras; las blancas tienen algo más de espacio.}`,
  },
  {
    key: 'Caro-Kann Defense: Panov Attack', side: 'white', kind: 'main',
    title: 'Ataque Panov: posiciones de peón aislado',
    text: `e4 c6 d4 d5 exd5 cxd5 c4 {El Panov: las blancas crean un peón aislado en d4 a cambio de actividad.} Nf6 Nc3 e6 Nf3 Be7 cxd5 Nxd5 Bd3
      Nc6 O-O O-O {Las blancas atacarán con Re1, Qe2 y el salto Ne5; las negras bloquearán el peón aislado.}`,
  },
  {
    key: 'Caro-Kann Defense: Two Knights Attack', side: 'white', kind: 'side',
    title: 'Ataque de los Dos Caballos contra la Caro-Kann',
    text: `e4 c6 Nc3 d5 Nf3 {Las blancas se desarrollan sin d4 y esperan.} Bg4 {Clava el caballo.} h3 Bxf3 Qxf3 {Las blancas tienen la pareja de alfiles.} e6 d4
      Nf6 Bd3 dxe4 Nxe4 Qxd4 {Las negras comen un peón, pero las blancas tienen desarrollo y alfiles.} c3 Qd8 {Posición abierta con compensación para las blancas.}`,
  },
  // ───────────── Otras semiabiertas ─────────────
  {
    key: 'Scandinavian Defense: Main Line', side: 'black', kind: 'main',
    title: 'Escandinava con ...Qa5',
    text: `e4 d5 {Las negras atacan e4 de inmediato.} exd5 Qxd5 Nc3 {Ataca la dama con tiempo.} Qa5 {Desde a5 la dama clava el caballo de c3 y queda lejos del alcance.}
      d4 Nf6 Nf3 c6 {Deja una casilla de retirada a la dama en c7.} Bc4 Bf5 Bd2 e6 Qe2 Bb4 O-O-O Nbd7 {Estructura muy sólida, parecida a una Caro-Kann.}`,
  },
  {
    key: 'Scandinavian Defense: Portuguese Gambit', side: 'black', kind: 'side',
    title: 'Gambito Portugués: 2...Nf6 3...Bg4',
    text: `e4 d5 exd5 Nf6 {Las negras no recuperan el peón con la dama.} d4 Bg4 {¡El Portugués! Desarrollo rápido a cambio de un peón.} f3 Bf5 Bb5+ Nbd7 c4 e6
      dxe6 Bxe6 d5 Bf5 {Las negras tienen un peón menos pero desarrollo y juego contra el rey blanco. Muy poco conocido.}`,
  },
  {
    key: 'Alekhine Defense: Modern Variation', side: 'black', kind: 'main',
    title: 'Alekhine Moderna: provocar y atacar el centro',
    text: `e4 Nf6 {Las negras invitan a las blancas a avanzar sus peones.} e5 Nd5 d4 d6 {Ataca el peón avanzado.} Nf3 Bg4 Be2 e6 O-O Be7 c4 Nb6 h3 Bh5 Nc3 O-O Be3 d5 {Las negras bloquean el centro y presionan c4.}`,
  },
  {
    key: 'Alekhine Defense: Four Pawns Attack', side: 'white', kind: 'side',
    title: 'Ataque de los Cuatro Peones',
    text: `e4 Nf6 e5 Nd5 d4 d6 c4 Nb6 f4 {¡Cuatro peones en el centro! Mucho espacio, pero puede convertirse en un blanco.} dxe5 fxe5 Nc6 Be3 Bf5 Nc3 e6 Nf3 Be7 {Las negras presionan d4 y e5; las blancas deben consolidar.}`,
  },
  {
    key: 'Pirc Defense: Austrian Attack', side: 'white', kind: 'main',
    title: 'Pirc: el Ataque Austriaco',
    text: `e4 d6 d4 Nf6 Nc3 g6 {La Pirc: las negras dejan a las blancas el centro para atacarlo después.} f4 {El Austriaco: tres peones en el centro.} Bg7 Nf3 O-O Bd3
      c5 {Golpe contra d4.} dxc5 Qa5 O-O Qxc5+ Kh1 Nc6 {Posición dinámica: las blancas atacarán con Qe1-h4 y f5.}`,
  },
  {
    key: 'Caro-Kann Defense: Maróczy Variation', side: 'black', kind: 'side',
    title: 'Variante Fantasía (3.f3) contra la Caro-Kann',
    text: `e4 c6 d4 d5 f3 {La Fantasía: refuerza e4 con un peón. Poco común y con ideas agresivas.} dxe4 fxe4 e5 {Golpe inmediato contra el centro.} Nf3 exd4 Bc4 Be7 O-O {Las blancas tienen desarrollo y la columna f; las negras, un peón sano de más en d4.}`,
  },
];
