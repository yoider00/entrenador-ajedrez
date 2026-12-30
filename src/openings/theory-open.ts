// Teoría comentada jugada a jugada: aperturas abiertas (1.e4 e5).
// Formato de `text`: jugadas SAN separadas por espacios; un comentario {entre llaves} explica la jugada anterior.
import type { Lesson } from './theory';

export const OPEN: Lesson[] = [
  {
    key: 'Italian Game: Giuoco Piano', side: 'white', kind: 'main',
    title: 'Giuoco Piano: el plan c3 y d4',
    text: `e4 {Ocupa el centro y abre la diagonal del alfil y de la dama.} e5 Nf3 {Desarrolla con amenaza: ataca el peón de e5.} Nc6 {Lo defiende y desarrolla otra pieza.}
      Bc4 {El alfil apunta a f7, la casilla más débil de las negras: solo la defiende el rey.} Bc5 {Las negras copian la idea y miran a f2.}
      c3 {Prepara d4 para montar un centro de peones. El caballo de b1 pierde la casilla c3, pero el centro lo compensa.} Nf6 {Contraataca e4: es la respuesta más activa.}
      d4 {Abre el centro con el rey negro todavía sin enrocar.} exd4 {Lo más sano: cambiar para no quedar con poco espacio.} cxd4 {Ahora las blancas tienen dos peones centrales en e4 y d4.}
      Bb4+ {El jaque obliga a decidir cómo taparlo.} Bd2 {Lo más sencillo. La alternativa 8.Nc3 es el gambito Møller, muy agudo.} Bxd2+ Nbxd2 {Recapturar con el caballo mantiene la defensa de e4.}
      d5 {¡La jugada liberadora! Las negras atacan el centro antes de que se consolide.} exd5 Nxd5 {Ahora el peón de d4 queda aislado: las blancas tienen actividad y las negras una estructura más sana.}
      Qb3 {Presiona d5 y b7 a la vez. Las negras suelen jugar ...Nce7 y enrocar.}`,
  },
  {
    key: 'Italian Game: Giuoco Pianissimo', side: 'white', kind: 'main',
    title: 'Giuoco Pianissimo: la versión lenta con d3',
    text: `e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 {En vez de abrir el centro, las blancas lo mantienen firme y preparan una lucha de maniobras. Es la línea preferida en la élite actual.}
      d6 {Las negras también refuerzan e5.} O-O O-O a4 {Gana espacio en el flanco de dama y evita ...b5 para echar al alfil.} a5 {Las negras frenan a4-a5.}
      Re1 {La torre apoya un futuro d4 y defiende e4.} h6 {Evita Bg5, que clavaría el caballo de f6.} Nbd2 {El caballo va camino de f1 y g3, donde mira al flanco de rey.} Be6 {Ofrece cambiar los alfiles de casillas blancas: si Bxe6, fxe6 da a las negras la columna f.}
      Bb5 {Evita el cambio y presiona c6, el defensor de e5.} Ne7 {El caballo se reorganiza hacia g6.}
      d4 {Ahora sí, con todo preparado, las blancas abren el centro. La partida es equilibrada y llena de matices.}`,
  },
  {
    key: 'Italian Game: Two Knights Defense, Knight Attack', side: 'black', kind: 'main',
    title: 'Dos Caballos: 4.Ng5 d5 y el gambito con ...Na5',
    text: `e4 e5 Nf3 Nc6 Bc4 Nf6 {La Defensa de los Dos Caballos: las negras atacan e4 en vez de copiar ...Bc5.} Ng5 {Ataca f7 dos veces (caballo y alfil). Va contra los principios mover dos veces la misma pieza, pero la amenaza es real.}
      d5 {Lo correcto: cortar la diagonal del alfil.} exd5 Na5 {¡La buena! Ataca el alfil y entrega un peón a cambio de desarrollo. 5...Nxd5? permite el Hígado Frito.}
      Bb5+ c6 {Las negras abren líneas para sus piezas.} dxc6 bxc6 {Ahora las negras tienen un peón menos pero mucho juego: el alfil de b5 tiene que retirarse.}
      Be2 h6 {Echa al caballo, que ya hizo tres jugadas.} Nf3 e4 {Gana espacio con tiempo: el caballo tiene que moverse otra vez.} Ne5 Bd6 {Las negras se desarrollan rápido y atacarán con ...Qc7 y ...O-O. Es la compensación clásica por el peón.}
      d4 exd3 {Captura al paso: las negras abren líneas.} Nxd3 Qc7 {Las negras tienen la pareja de alfiles activos y presión; la posición es dinámicamente igualada.}`,
  },
  {
    key: 'Italian Game: Two Knights Defense, Fried Liver Attack', side: 'white', kind: 'trap',
    title: 'Hígado Frito: por qué no se juega 5...Nxd5',
    text: `e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 {Parece natural recuperar el peón, pero deja el caballo de d5 y el rey negro muy expuestos.}
      Nxf7 {¡El sacrificio! Saca al rey de su casa.} Kxf7 Qf3+ {Ataca al rey y al caballo de d5 a la vez.} Ke6 {El rey tiene que defender el caballo: es la única forma de no perder material.}
      Nc3 {Ataca el caballo clavado de d5 por tercera vez.} Ncb4 {La mejor defensa: refuerza d5 y amenaza ...Nxc2+.} Qe4 {Mantiene la presión sobre d5 y vigila c2.} c6 a3 Na6 d4 {Abre el centro con el rey negro en e6. En la práctica las negras sufren mucho: por eso se juega 5...Na5.}`,
  },
  {
    key: 'Italian Game: Two Knights Defense, Traxler Counterattack', side: 'black', kind: 'side',
    title: 'Contraataque Traxler: la respuesta salvaje a 4.Ng5',
    text: `e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 Bc5 {¡Las negras ignoran la amenaza sobre f7 y contraatacan f2! Es una línea poco conocida y muy peligrosa si el rival no la ha estudiado.}
      Bxf7+ {La respuesta más segura para las blancas: gana un peón y descoloca al rey.} Ke7 {El rey se queda en el centro, pero tiene muchas piezas cerca para defenderse.}
      Bd5 {El alfil se coloca en el centro, lejos del ataque.} Rf8 {La torre ocupa la columna f abierta y mira a f2.} O-O d6 c3 Qe8 {La dama va a g6 o h5 para atacar al rey blanco. Las negras tienen un peón menos y mucha actividad.}
      d4 Bb6 {Las blancas están mejor con juego preciso, pero en partidas rápidas el Traxler da muchos puntos. Úsalo como sorpresa.}`,
  },
  {
    key: 'Italian Game: Evans Gambit', side: 'white', kind: 'main',
    title: 'Gambito Evans: un peón por el centro',
    text: `e4 e5 Nf3 Nc6 Bc4 Bc5 b4 {Las blancas ofrecen el peón de b4 para ganar tiempo con c3 y d4.} Bxb4 {Aceptar es lo más natural.}
      c3 {Ataca el alfil y prepara d4.} Ba5 {El alfil se retira y sigue mirando a c3 y e1.} d4 {Abre el centro con el rey negro sin enrocar.} exd4 O-O {Las blancas siguen desarrollándose: el peón de d4 puede esperar.}
      Nge7 {Las negras quieren jugar ...d5 para cortar el alfil de c4.} cxd4 d5 {La liberación típica.} exd5 Nxd5 Ba3 {El alfil impide el enroque corto de las negras: el rey se queda en el centro.}
      Be6 Bb5 {Presiona c6 y amenaza Nxe5 o Re1. Las blancas tienen un ataque peligroso a cambio del peón.}`,
  },
  {
    key: 'Italian Game: Blackburne-Kostić Gambit', side: 'black', kind: 'trap',
    title: 'Trampa Blackburne-Kostić: cuidado con 4.Nxe5',
    text: `e4 e5 Nf3 Nc6 Bc4 Nd4 {Una jugada que parece un error: deja e5 sin defensa. Es un cebo.}
      Nxe5 {Las blancas comen el peón y amenazan Nxf7. Es lo que buscan las negras.} Qg5 {¡Ataca el caballo de e5 y el peón de g2 a la vez!}
      Nxf7 Qxg2 {Ahora la torre de h1 está atacada.} Rf1 Qxe4+ {Jaque que además gana un peón.} Be2 Nf3# {¡Mate ahogado! El alfil de e2 bloquea la salida del rey.
      Con juego correcto (4.c3 o 4.O-O) las blancas están mejor: por eso esta trampa solo es una sorpresa.}`,
  },
  {
    key: 'Ruy Lopez: Closed', side: 'white', kind: 'main',
    title: 'Española Cerrada: la línea principal',
    text: `e4 e5 Nf3 Nc6 Bb5 {El alfil ataca al caballo que defiende e5. La amenaza no es inmediata: es presión duradera.} a6 {La Defensa Morphy: pregunta al alfil qué quiere hacer.}
      Ba4 {Mantiene la clavada. Cambiar en c6 es la Variante del Cambio.} Nf6 O-O {Las blancas no defienden e4: si ...Nxe4, Re1 lo recupera.} Be7 {La Cerrada: las negras se desarrollan con calma.}
      Re1 {Ahora sí amenaza Bxc6 y Nxe5.} b5 {Echa al alfil.} Bb3 {Desde b3 sigue apuntando a f7.} d6 {Refuerza e5 y abre la diagonal del alfil de c8.}
      c3 {Prepara d4 y deja una casilla de retirada al alfil en c2.} O-O h3 {Evita ...Bg4, que clavaría el caballo de f3 y presionaría d4.}
      Na5 {La Variante Chigorin: echa al alfil para jugar ...c5.} Bc2 c5 d4 {El centro se tensa. Las blancas maniobran con Nbd2-f1-g3; las negras buscan juego en el flanco de dama.} Qc7`,
  },
  {
    key: 'Ruy Lopez: Marshall Attack', side: 'black', kind: 'main',
    title: 'Ataque Marshall: un peón por la iniciativa',
    text: `e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O {Las negras enrocan antes de ...d6 para ofrecer el gambito.}
      c3 d5 {¡El Marshall! Las negras entregan un peón para atacar al rey blanco.} exd5 Nxd5 Nxe5 {Las blancas aceptan el peón.} Nxe5 Rxe5
      c6 {Refuerza d5 y prepara ...Bd6, con ataque.} d4 Bd6 {El alfil apunta a h2.} Re1 Qh4 {La dama se une al ataque.} g3 Qh3 {Amenaza ...Bg4 y mate en g2 o h2.}
      Be3 Bg4 Qd3 Rae8 Nd2 Re6 {La torre va a h6 o f6. Las negras tienen un peón menos pero un ataque que dura décadas de teoría: es tablas en la élite.}`,
  },
  {
    key: 'Ruy Lopez: Berlin Defense', side: 'black', kind: 'main',
    title: 'Defensa Berlinesa: el final sin damas',
    text: `e4 e5 Nf3 Nc6 Bb5 Nf6 {Las negras contraatacan e4 en vez de jugar ...a6.} O-O Nxe4 {Aceptan el peón: las blancas lo recuperarán.}
      d4 {Abre el centro con la torre lista para Re1.} Nd6 {El caballo ataca el alfil y se aleja de la columna e.} Bxc6 dxc6 dxe5 Nf5 {El caballo se va a f5: desde ahí vigila d4 y e7.}
      Qxd8+ Kxd8 {El famoso «muro de Berlín». Sin damas, el rey negro está seguro en el centro. Las negras tienen la pareja de alfiles; las blancas, la mayoría en el flanco de rey.}
      Nc3 Ke8 {El rey vuelve para conectar torres sin bloquear el alfil de c8.} h3 h5 {Impide g4, que echaría al caballo de f5. Final muy difícil de ganar para las blancas.}`,
  },
  {
    key: 'Ruy Lopez: Exchange Variation', side: 'white', kind: 'main',
    title: 'Variante del Cambio: estructura y final',
    text: `e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 {Las blancas regalan la pareja de alfiles para dañar la estructura negra.} dxc6 {Lo normal: abre las diagonales del alfil y la dama.}
      O-O {Ahora sí amenaza Nxe5: la dama ya no tiene ...Qd4.} f6 {Defiende e5 con un peón. También es buena 5...Bg4.} d4 exd4 Nxd4 c5 {Echa al caballo y controla d4.}
      Nb3 Qxd1 Rxd1 {Final temprano: las blancas tienen 4 contra 3 en el flanco de rey (que puede crear un peón pasado); las negras tienen los dos alfiles. Fischer ganó muchas partidas así.}`,
  },
  {
    key: 'Ruy Lopez: Schliemann Defense', side: 'black', kind: 'side',
    title: 'Schliemann (Jaenisch): el contragolpe con ...f5',
    text: `e4 e5 Nf3 Nc6 Bb5 f5 {Una línea poco común y muy agresiva: las negras atacan e4 al estilo del gambito de rey, pero con colores cambiados.}
      Nc3 {La más fuerte: defiende e4 y se desarrolla.} fxe4 Nxe4 d5 {Echa al caballo con ganancia de tiempo.} Nxe5 {Las blancas contraatacan: amenazan Nxc6.} dxe4 Nxc6 Qg5 {Ataca el caballo y el peón de g2 a la vez.}
      Qe2 {Clava el peón de e4 y defiende g2.} Nf6 f4 {Echa a la dama.} Qxf4 Ne5+ {Descubre ataque de la dama a e4.} c6 d4 {Una posición tremendamente táctica. Si tu rival no la conoce, la Schliemann da mucho juego.}`,
  },
  {
    key: 'Scotch Game', side: 'white', kind: 'main',
    title: 'Escocesa: la variante Mieses',
    text: `e4 e5 Nf3 Nc6 d4 {Las blancas abren el centro de inmediato, sin preparar con c3.} exd4 {Las negras no pueden mantener e5.} Nxd4 {Centro abierto y espacio para las blancas.}
      Nf6 {Contraataca e4.} Nxc6 {Cambia antes de defender e4.} bxc6 {Hacia el centro.} e5 {Echa al caballo.} Qe7 {Clava el peón de e5 contra el rey.}
      Qe2 Nd5 c4 {Echa al caballo otra vez.} Ba6 {Clava el peón de c4: el caballo puede quedarse en d5.} b3 {La Variante Mieses: posiciones de estructura desequilibrada, con iniciativa blanca y peones doblados negros.}`,
  },
  {
    key: 'Scotch Game: Classical Variation', side: 'black', kind: 'main',
    title: 'Escocesa Clásica: 4...Bc5',
    text: `e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 {Las negras desarrollan el alfil atacando el caballo de d4.} Be3 {Lo defiende y ofrece cambiar alfiles.} Qf6 {Presiona d4 por tercera vez.}
      c3 Nge7 {El caballo no va a f6 (lo ocupa la dama): va a e7 para no estorbar.} Bc4 {Las blancas se desarrollan y apuntan a f7.} O-O O-O Bb6 {El alfil se aparta de la presión. Posición rica en la que las negras están bien.}`,
  },
  {
    key: 'Scotch Game: Scotch Gambit', side: 'white', kind: 'side',
    title: 'Gambito Escocés: desarrollo antes que material',
    text: `e4 e5 Nf3 Nc6 d4 exd4 Bc4 {En vez de recuperar el peón, las blancas desarrollan el alfil hacia f7. Es menos conocido que 4.Nxd4 y lleva a posiciones abiertas.}
      Nf6 {Lo mejor: contraatacar e4.} e5 {Echa al caballo.} d5 {Golpe en el centro: ataca el alfil.} Bb5 Ne4 {El caballo se instala en el centro.}
      Nxd4 Bd7 {Desarrolla y rompe la clavada.} Bxc6 bxc6 O-O Be7 {Igualdad: las negras tienen la pareja de alfiles y las blancas una estructura mejor.}`,
  },
  {
    key: "Petrov's Defense", side: 'black', kind: 'main',
    title: 'Petrov: la línea clásica con 3.Nxe5 d6',
    text: `e4 e5 Nf3 Nf6 {Las negras contraatacan e4 en vez de defender e5.} Nxe5 d6 {¡Primero echar al caballo! Comer en e4 de inmediato es un error (ver la trampa).}
      Nf3 Nxe4 {Ahora sí se recupera el peón.} d4 d5 {Las negras apoyan el caballo de e4.} Bd3 {Ataca el caballo.} Nc6 O-O Be7 c4 {Presiona d5 para echar al caballo de e4.}
      Nb4 {Ataca el alfil de d3.} Be2 O-O {Posición simétrica y muy sólida: la Petrov es un arma de tablas de muchos campeones.}`,
  },
  {
    key: "Petrov's Defense", side: 'white', kind: 'trap',
    title: 'Trampa de la Petrov: 3...Nxe4? 4.Qe2',
    text: `e4 e5 Nf3 Nf6 Nxe5 Nxe4 {Parece lógico copiar, pero es un error.} Qe2 {¡Clava! Si el caballo de e4 se mueve, Nc6+ descubierto gana la dama negra.}
      Qe7 {La única: defender e4 desde e7.} Qxe4 d6 {Las negras recuperan la pieza…} d4 dxe5 dxe5 {…pero las blancas quedan con un peón de más y mejor posición. Recuerda: en la Petrov, primero 3...d6.}`,
  },
  {
    key: "Petrov's Defense: Stafford Gambit", side: 'black', kind: 'trap',
    title: 'Gambito Stafford: la trampa del alfil en f2',
    text: `e4 e5 Nf3 Nf6 Nxe5 Nc6 {Un gambito dudoso pero lleno de trampas, muy popular en partidas rápidas.} Nxc6 dxc6 {Las negras abren líneas para alfil y dama.}
      e5 {Parece natural echar al caballo…} Ne4 d3 {…y atacarlo otra vez.} Bc5 {¡El caballo se queda! Amenaza ...Bxf2#.}
      dxe4 {Comer el caballo es el error.} Bxf2+ Ke2 Bg4+ {Jaque que deja la dama blanca sin protección: la dama negra la come por la columna d.
      La forma segura para las blancas es 5.d3 Bc5 6.Be2: quedan con un peón de más.}`,
  },
  {
    key: 'Philidor Defense', side: 'black', kind: 'main',
    title: 'Philidor Hanham: la fortaleza de e5',
    text: `e4 e5 Nf3 d6 {Las negras defienden e5 con un peón: sólido pero pasivo.} d4 Nf6 {Ataca e4 para no dejar que las blancas cambien con dxe5 cómodamente.} Nc3 Nbd7 {La Hanham: e5 queda defendido por el caballo.}
      Bc4 Be7 {Cuidado con ...h6 o ...c6 antes: Bxf7+ y Ng5+ pueden ser peligrosos.} O-O O-O Re1 c6 {Prepara ...b5 y ...Qc7.} a4 {Frena ...b5.} b6 {Las negras mantienen el centro y esperan. Estructura muy sólida, ideal para jugadores pacientes.}`,
  },
  {
    key: 'Philidor Defense', side: 'white', kind: 'trap',
    title: 'Mate de Legal: el sacrificio de dama',
    text: `e4 e5 Nf3 d6 Bc4 Bg4 {Clava el caballo de f3 contra la dama.} Nc3 g6 {Un error: debía desarrollar ...Nf6.}
      Nxe5 {¡Ignora la clavada!} Bxd1 {Las negras comen la dama…} Bxf7+ Ke7 Nd5# {…y reciben mate con tres piezas menores. Es una de las trampas más famosas de la historia.}`,
  },
  {
    key: 'Vienna Game', side: 'white', kind: 'main',
    title: 'Gambito Vienés: f4 con el caballo en c3',
    text: `e4 e5 Nc3 {Prepara f4 sin dejar e4 colgando.} Nf6 f4 {El Gambito Vienés: como el de rey, pero con el caballo ya desarrollado.} d5 {La respuesta más fuerte: golpear el centro.}
      fxe5 Nxe4 {El caballo se instala en el centro.} Nf3 Be7 {Prepara el enroque y vigila g5 y h4.} d4 O-O Bd3 f5 {Refuerza el caballo de e4.} exf6 Bxf6 {Juego abierto y equilibrado con muchas piezas activas.}`,
  },
  {
    key: 'Vienna Game: Frankenstein-Dracula Variation', side: 'black', kind: 'side',
    title: 'Frankenstein-Drácula: la locura de la Vienesa',
    text: `e4 e5 Nc3 Nf6 Bc4 Nxe4 {Las negras se comen el peón con una táctica: si Nxe4, ...d5 recupera la pieza.} Qh5 {Amenaza mate en f7.} Nd6 {Defiende f7 y ataca el alfil.}
      Bb3 Nc6 Nb5 {Ataca d6 y amenaza Nxc7+.} g6 Qf3 f5 Qd5 {Amenaza mate en f7 otra vez.} Qe7 Nxc7+ Kd8 Nxa8 b6 {¡Las negras entregan la torre! El caballo de a8 quedará atrapado y las negras atacan. Línea teórica que termina en una posición caótica y equilibrada.}`,
  },
  {
    key: "King's Gambit Accepted", side: 'white', kind: 'main',
    title: 'Gambito de Rey Aceptado: Kieseritzky',
    text: `e4 e5 f4 {Las blancas ofrecen el peón de f4 para abrir la columna f y dominar el centro con d4.} exf4 {Aceptar es lo más valiente.} Nf3 {Impide ...Qh4+.}
      g5 {Las negras defienden el peón de f4.} h4 {Ataca la cadena de peones antes de que se consolide.} g4 Ne5 {El Kieseritzky: el caballo se instala en el centro.}
      Nf6 {Contraataca e4.} Bc4 d5 {Devuelve el peón para abrir la diagonal.} exd5 Bd6 {Ataca el caballo de e5 y prepara el enroque. Juego muy táctico donde ambos reyes corren peligro.}`,
  },
  {
    key: "King's Gambit Declined: Falkbeer Countergambit", side: 'black', kind: 'side',
    title: 'Contragambito Falkbeer: responder al gambito con otro',
    text: `e4 e5 f4 d5 {¡Las negras rechazan el peón y golpean el centro!} exd5 exf4 {La versión moderna: ahora es el peón de f4 el que molesta a las blancas.}
      Nf3 Nf6 {Ataca d5.} c4 c6 {Las negras abren líneas para recuperar el peón.} d4 Bb4+ Nc3 O-O {Las negras se han desarrollado rápido y el rey blanco está en el centro.}`,
  },
  {
    key: 'Danish Gambit', side: 'white', kind: 'main',
    title: 'Gambito Danés y la defensa Schlechter',
    text: `e4 e5 d4 exd4 c3 {Las blancas ofrecen un segundo peón.} dxc3 Bc4 {¡Y un tercero! A cambio, los dos alfiles apuntarán al rey negro.} cxb2 Bxb2 {Dos alfiles en diagonales abiertas contra f7 y g7.}
      d5 {La defensa de Schlechter: las negras devuelven material para frenar el ataque.} Bxd5 Nf6 Bxf7+ Kxf7 Qxd8 Bb4+ {Jaque que recupera la dama.} Qd2 Bxd2+ Nxd2 {Final igualado: las negras han neutralizado el gambito.}`,
  },
  {
    key: 'Center Game', side: 'white', kind: 'main',
    title: 'Apertura del Centro: la dama sale pronto',
    text: `e4 e5 d4 exd4 Qxd4 {Las blancas recuperan con la dama, aunque podrá ser atacada.} Nc6 {Con ganancia de tiempo.} Qe3 {Desde e3 la dama no estorba y vigila el centro.}
      Nf6 Nc3 Bb4 {Clava el caballo y presiona e4.} Bd2 O-O O-O-O {Enroques opuestos: ataque mutuo.} Re8 {Presiona e4, que está clavado frente a la dama. Las negras tienen buen juego.}`,
  },
  {
    key: 'Ponziani Opening', side: 'white', kind: 'side',
    title: 'Ponziani: c3 para dominar el centro',
    text: `e4 e5 Nf3 Nc6 c3 {Prepara d4 sin permitir el cambio de caballo. Es poco jugada y por eso las negras suelen no conocerla.} d5 {La respuesta más activa.}
      Qa4 {Clava el caballo de c6 y prepara exd5.} f6 {Defiende e5 de forma sólida.} Bb5 Ne7 {Rompe la clavada sin cambiar.} exd5 Qxd5 d4 Bd7 {Posición abierta en la que ambos bandos tienen juego.}`,
  },
  {
    key: 'Latvian Gambit', side: 'black', kind: 'side',
    title: 'Gambito Letón: el más arriesgado',
    text: `e4 e5 Nf3 f5 {Un contragambito muy arriesgado con negras. Se juega como sorpresa.} Nxe5 {Lo mejor: el caballo ocupa el centro con tiempo.} Qf6 {Ataca el caballo.}
      d4 d6 Nc4 {El caballo se retira con seguridad.} fxe4 Nc3 Qg6 f3 {Las blancas abren líneas contra el rey negro y están claramente mejor con juego preciso.}`,
  },
];
