// Teoría comentada: 1.d4 (cerradas e indias) y aperturas de flanco.
import type { Lesson } from './theory';

export const CLOSED: Lesson[] = [
  // ───────────── Gambito de Dama ─────────────
  {
    key: "Queen's Gambit Declined: Orthodox Defense", side: 'black', kind: 'main',
    title: 'Gambito de Dama Rehusado: la Ortodoxa y la liberación de Capablanca',
    text: `d4 d5 c4 {El Gambito de Dama: no es un regalo real, porque el peón se recupera casi siempre. Ataca d5 desde el flanco.} e6 {Las negras mantienen d5 con un peón: sólido, aunque encierra el alfil de c8.}
      Nc3 Nf6 Bg5 {Clava el caballo que defiende d5.} Be7 {Rompe la clavada.} e3 O-O Nf3 Nbd7 Rc1 {La torre va a la columna c, que se abrirá.} c6 Bd3 dxc4 {Las negras esperan a que el alfil se mueva para ganar un tiempo.} Bxc4
      Nd5 {La maniobra de Capablanca: cambiar piezas para tener espacio.} Bxe7 Qxe7 O-O Nxc3 Rxc3 e5 {¡La liberación! Ahora el alfil de c8 tiene futuro. Las negras igualan.}`,
  },
  {
    key: "Queen's Gambit Declined: Exchange Variation", side: 'white', kind: 'main',
    title: 'Variante del Cambio: el ataque de minorías',
    text: `d4 d5 c4 e6 Nc3 Nf6 cxd5 {Las blancas fijan la estructura: la de Carlsbad.} exd5 Bg5 Be7 e3 c6 Bd3 Nbd7 Qc2 {Vigila h7 y la diagonal b1-h7.} O-O Nf3 Re8 O-O Nf8 {El caballo defiende h7 y va a g6 o e6.}
      Rab1 {¡El ataque de minorías! Las blancas jugarán b4-b5 para crear una debilidad en c6. Es uno de los planes más famosos del ajedrez.} a5 {Las negras frenan b4.}`,
  },
  {
    key: "Queen's Gambit Accepted", side: 'black', kind: 'main',
    title: 'Gambito de Dama Aceptado: devolver el peón y jugar ...c5',
    text: `d4 d5 c4 dxc4 {Las negras aceptan, pero no intentan mantener el peón: buscan desarrollo y ...c5.} Nf3 Nf6 e3 e6 Bxc4 {Las blancas recuperan el peón.} c5 {Golpe al centro.} O-O a6 {Prepara ...b5 para ganar espacio y echar al alfil.}
      dxc5 Qxd1 Rxd1 Bxc5 {Final sin damas igualado. Recuerda: intentar defender el peón con ...b5 pronto suele fallar por a4.}`,
  },
  {
    key: "Queen's Gambit Accepted", side: 'white', kind: 'trap',
    title: 'Trampa del GDA: si las negras defienden el peón con ...b5',
    text: `d4 d5 c4 dxc4 e3 b5 {Las negras intentan quedarse con el peón.} a4 {Ataca la cadena de peones.} c6 axb5 cxb5 Qf3 {¡Ataca la torre de a8 en la diagonal! Las negras pierden material. Por eso en el GDA no se defiende el peón de c4.}`,
  },
  {
    key: 'Slav Defense', side: 'black', kind: 'main',
    title: 'Eslava: el alfil sale antes de ...e6',
    text: `d4 d5 c4 c6 {Defiende d5 con el peón de c, así el alfil de c8 podrá salir.} Nf3 Nf6 Nc3 dxc4 {Ahora sí: las blancas tienen que perder tiempo para recuperarlo.} a4 {Evita ...b5.} Bf5 {El alfil sale antes de ...e6.}
      e3 e6 Bxc4 Bb4 O-O O-O Qe2 Nbd7 e4 Bg6 {Las blancas tienen el centro; las negras, una estructura muy sólida.}`,
  },
  {
    key: 'Semi-Slav Defense: Meran Variation', side: 'black', kind: 'main',
    title: 'Semieslava Merano: ...dxc4 y ...b5',
    text: `d4 d5 c4 c6 Nf3 Nf6 Nc3 e6 {La Semieslava: ...c6 y ...e6 a la vez. Muy sólida y con ideas activas.} e3 Nbd7 Bd3 dxc4 Bxc4 b5 {¡El Merano! Gana espacio con tiempo.} Bd3 Bb7 O-O a6
      e4 c5 {Las negras atacan el centro.} d5 {Posición muy aguda con peones avanzados de ambos bandos.}`,
  },
  {
    key: "Queen's Gambit Declined: Albin Countergambit", side: 'black', kind: 'side',
    title: 'Contragambito Albin: ...e5 contra el Gambito de Dama',
    text: `d4 d5 c4 e5 {¡Las negras devuelven el gambito! Poco común y muy agresivo.} dxe5 d4 {El peón de d4 es una espina clavada en la posición blanca.} Nf3 Nc6 g3 Be6 Nbd2 Qd7 Bg2 O-O-O {Enroque largo y ataque con ...Bh3 y ...h5. Las negras tienen un peón menos y mucha iniciativa.}`,
  },
  {
    key: "Queen's Gambit Declined: Albin Countergambit, Lasker Trap", side: 'black', kind: 'trap',
    title: 'Trampa de Lasker: coronar en caballo',
    text: `d4 d5 c4 e5 dxe5 d4 e3 {Un error natural.} Bb4+ Bd2 dxe3 {¡Ataca f2 y el alfil a la vez!} Bxb4 exf2+ Ke2 fxg1=N+ {¡Coronación en caballo con jaque! Coronar en dama permitiría Rxg1. Las negras ganan material.}`,
  },
  {
    key: "Queen's Gambit Declined: Chigorin Defense", side: 'black', kind: 'side',
    title: 'Defensa Chigorin: piezas antes que peones',
    text: `d4 d5 c4 Nc6 {Defensa poco ortodoxa: el caballo tapa el peón de c, pero presiona d4.} Nc3 dxc4 Nf3 Nf6 e4 Bg4 {Clava el caballo que defiende d4.} Be3 e6 Bxc4 Bb4 {Las negras presionan el centro con todas sus piezas.}`,
  },
  {
    key: 'Tarrasch Defense', side: 'black', kind: 'main',
    title: 'Defensa Tarrasch: aceptar el peón aislado',
    text: `d4 d5 c4 e6 Nc3 c5 {Las negras aceptan quedarse con un peón aislado a cambio de piezas muy activas.} cxd5 exd5 Nf3 Nc6 g3 {El fianchetto presiona el peón de d5.} Nf6 Bg2 Be7 O-O O-O {Lucha clásica: el peón aislado es una fuerza en el medio juego y una debilidad en el final.}`,
  },
  // ───────────── Sistemas con 1.d4 ─────────────
  {
    key: 'London System', side: 'white', kind: 'main',
    title: 'Sistema Londres: la estructura de siempre',
    text: `d4 d5 Bf4 {El alfil sale antes de e3 para no quedar encerrado.} Nf6 e3 c5 {La respuesta más activa.} c3 {El triángulo de peones c3-d4-e3: muy sólido.} Nc6 Nd2 e6 Ngf3 Bd6 {Ofrece cambiar el buen alfil blanco.}
      Bg3 {Mantiene el alfil.} O-O Bd3 b6 Ne5 {El caballo se instala en e5: las blancas atacarán con f4, Qf3 y g4.}`,
  },
  {
    key: 'Rapport-Jobava System', side: 'white', kind: 'side',
    title: 'Jobava Londres: Nc3 y Bf4',
    text: `d4 d5 Nc3 {El caballo sale delante del peón de c: menos clásico, más agresivo.} Nf6 Bf4 {La versión agresiva del Londres: amenaza Nb5 contra c7.} c5 e3 cxd4 exd4 a6 {Evita Nb5.} Nf3 Nc6 Be2 {Las blancas buscan Ne5 y ataque en el flanco de rey.}`,
  },
  {
    key: 'Colle System', side: 'white', kind: 'main',
    title: 'Colle-Zukertort: b3 y el alfil en b2',
    text: `d4 d5 Nf3 Nf6 e3 e6 Bd3 c5 b3 {La versión Zukertort: el alfil de c1 irá a b2, mirando al rey negro.} Nc6 O-O Bd6 Bb2 O-O Nbd2 b6 Ne5 {Las blancas atacarán con f4, Rf3 y Qf3.}`,
  },
  {
    key: 'Blackmar-Diemer Gambit', side: 'white', kind: 'side',
    title: 'Gambito Blackmar-Diemer: ataque a cambio de un peón',
    text: `d4 d5 e4 {¡Las blancas ofrecen el peón de e4!} dxe4 Nc3 Nf6 f3 {Ofrecen otro peón para abrir la columna f.} exf3 Nxf3 {Desarrollo rápido y columna f abierta.} Bg4 {La Defensa Teichmann.}
      h3 Bxf3 Qxf3 c6 Be3 e6 Bd3 Nbd7 O-O {Las blancas tienen la columna f y la pareja de alfiles a cambio del peón.}`,
  },
  {
    key: 'Trompowsky Attack', side: 'white', kind: 'side',
    title: 'Trompowsky: 2.Bg5 contra la india',
    text: `d4 Nf6 Bg5 {Amenaza Bxf6 para doblar peones, evitando la teoría de las defensas indias.} Ne4 {El caballo ataca el alfil.} Bf4 c5 f3 {Echa al caballo.} Qa5+ c3 Nf6 Nd2 cxd4 Nb3 Qb6 Qxd4 {Las blancas cambian damas o mantienen la presión con e4.}`,
  },
  {
    key: 'Dutch Defense: Staunton Gambit', side: 'white', kind: 'side',
    title: 'Gambito Staunton contra la Holandesa',
    text: `d4 f5 {La Holandesa debilita el rey negro.} e4 {¡El Staunton! Golpe inmediato.} fxe4 Nc3 Nf6 Bg5 {Ataca al defensor de e4.} Nc6 d5 Ne5 Qd4 Nf7 Bxf6 exf6 Nxe4 {Las blancas recuperan el peón con mejor estructura.}`,
  },
  {
    key: 'Englund Gambit', side: 'black', kind: 'trap',
    title: 'Trampa del Gambito Englund',
    text: `d4 e5 {Un gambito dudoso pero con una trampa famosa.} dxe5 Nc6 Nf3 Qe7 {Presiona e5.} Bf4 Qb4+ {Jaque que ataca b2.} Bd2 Qxb2 Bc3 {Parece que atrapa a la dama…} Bb4 {¡Clava el alfil!} Qd2 Bxc3 Qxc3 Qc1# {¡Mate! Contra el Englund, lo correcto es 5.Qd2 o 5.Nc3.}`,
  },
  // ───────────── Defensas indias ─────────────
  {
    key: "King's Indian Defense: Orthodox Variation", side: 'black', kind: 'main',
    title: 'India de Rey: la Mar del Plata',
    text: `d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 {Las negras dejan que las blancas construyan un gran centro para atacarlo después.} Nf3 O-O Be2 e5 {Golpe en el centro.} O-O Nc6 d5 {Las blancas cierran el centro y ganan espacio en el flanco de dama.} Ne7
      Ne1 {El caballo va a d3 para apoyar c5.} Nd7 {Libera el peón de f para ...f5.} Nd3 f5 {El plan clásico: ataque en el flanco de rey con ...f4, ...g5, ...g4.} Bd2 Nf6 f3 f4 {Carrera de ataques: blancas en el flanco de dama con c5, negras contra el rey con ...g5-g4.}`,
  },
  {
    key: 'Grünfeld Defense: Exchange Variation', side: 'black', kind: 'main',
    title: 'Grünfeld del Cambio: atacar el centro desde lejos',
    text: `d4 Nf6 c4 g6 Nc3 d5 {La Grünfeld: las negras ceden el centro para atacarlo con piezas.} cxd5 Nxd5 e4 Nxc3 bxc3 {Gran centro blanco.} Bg7 {El alfil presiona d4 y c3.} Bc4 c5 {Otro ataque a d4.} Ne2 Nc6 Be3 O-O O-O
      Bg4 f3 Na5 {Las negras presionan c4 y d4 sin descanso.}`,
  },
  {
    key: 'Nimzo-Indian Defense: Rubinstein System', side: 'black', kind: 'main',
    title: 'Nimzoindia Rubinstein: 4.e3',
    text: `d4 Nf6 c4 e6 Nc3 Bb4 {La Nimzoindia: clava el caballo para controlar e4 y dañar la estructura blanca.} e3 {Sólida: prepara Bd3 y Nf3.} O-O Bd3 d5 Nf3 c5 O-O Nc6 a3 Bxc3 bxc3 dxc4 Bxc4 Qc7 {Las negras atacan con ...e5; las blancas tienen la pareja de alfiles.}`,
  },
  {
    key: 'Nimzo-Indian Defense: Classical Variation', side: 'white', kind: 'main',
    title: 'Nimzoindia Clásica: 4.Qc2',
    text: `d4 Nf6 c4 e6 Nc3 Bb4 Qc2 {La dama recaptura en c3 sin doblar peones.} O-O a3 Bxc3+ Qxc3 b6 {El alfil de c8 irá a b7 para controlar e4.} Bg5 Bb7 f3 {Las blancas quieren e4.} h6 Bh4 d5 {Las negras golpean el centro antes de que llegue e4.}`,
  },
  {
    key: "Queen's Indian Defense", side: 'black', kind: 'main',
    title: 'India de Dama: el alfil en a6',
    text: `d4 Nf6 c4 e6 Nf3 b6 {Controla e4 desde b7 o presiona c4 desde a6.} g3 Ba6 {Ataca c4.} b3 Bb4+ {Molesta antes de que el alfil de c1 vaya a b2.} Bd2 Be7 Bg2 c6 Bc3 d5 Ne5 Nfd7 {Posición estratégica de las más respetadas.}`,
  },
  {
    key: 'Catalan Opening: Open Defense', side: 'white', kind: 'main',
    title: 'Catalana Abierta: presión en la gran diagonal',
    text: `d4 Nf6 c4 e6 g3 {La Catalana: el alfil de g2 presionará d5 y b7.} d5 Bg2 dxc4 {Las negras toman el peón.} Nf3 Be7 O-O O-O Qc2 {Recuperará el peón.} a6 Qxc4 b5 Qc2 Bb7 {Las negras se desarrollan y disputan la diagonal.}`,
  },
  {
    key: 'Benoni Defense: Modern Variation', side: 'black', kind: 'main',
    title: 'Benoni Moderna: mayoría en el flanco de dama',
    text: `d4 Nf6 c4 c5 d5 e6 {Las negras rompen el centro blanco.} Nc3 exd5 cxd5 d6 {Estructura asimétrica: blancas con mayoría central, negras con mayoría en el flanco de dama.} e4 g6 Nf3 Bg7 Be2 O-O O-O Re8 {Presiona e4.} Nd2 {Prepara f4.}`,
  },
  {
    key: 'Benko Gambit', side: 'black', kind: 'main',
    title: 'Gambito Benko: presión en las columnas a y b',
    text: `d4 Nf6 c4 c5 d5 b5 {¡El Benko! Un peón por presión a largo plazo.} cxb5 a6 bxa6 Bxa6 Nc3 d6 e4 Bxf1 Kxf1 g6 g3 Bg7 Kg2 O-O Nf3 Nbd7 {Las torres negras irán a a8 y b8. Compensación duradera.}`,
  },
  {
    key: 'Indian Defense: Budapest Gambit', side: 'black', kind: 'side',
    title: 'Gambito Budapest: ...e5 contra la india',
    text: `d4 Nf6 c4 e5 {¡Un gambito sorpresa!} dxe5 Ng4 {El caballo ataca e5.} Bf4 Nc6 Nf3 Bb4+ Nbd2 Qe7 e3 Ngxe5 Nxe5 Nxe5 Be2 O-O {Las negras recuperaron el peón y tienen un juego activo.}`,
  },
  {
    key: 'Dutch Defense: Stonewall Variation', side: 'black', kind: 'main',
    title: 'Holandesa Stonewall: el muro de piedra',
    text: `d4 f5 g3 Nf6 Bg2 e6 Nf3 d5 {El Stonewall: peones en f5, e6, d5 y c6. La casilla e4 es de las negras.} O-O Bd6 c4 c6 b3 Qe7 Ne5 O-O Bb2 {Las blancas usarán e5; las negras, e4 y el ataque en el flanco de rey.}`,
  },
  {
    key: 'Dutch Defense: Leningrad Variation', side: 'black', kind: 'main',
    title: 'Holandesa Leningrado: el fianchetto agresivo',
    text: `d4 f5 g3 Nf6 Bg2 g6 Nf3 Bg7 O-O O-O c4 d6 Nc3 Qe8 {La dama prepara ...e5.} d5 a5 {Las negras aseguran c5 para el caballo.}`,
  },
  // ───────────── Flanco ─────────────
  {
    key: "English Opening: King's English Variation", side: 'white', kind: 'main',
    title: 'Inglesa: la Siciliana al revés',
    text: `c4 {La Inglesa: controla d5 desde el flanco.} e5 Nc3 Nf6 g3 {El alfil de g2 dominará la gran diagonal.} d5 cxd5 Nxd5 Bg2 Nb6 Nf3 Nc6 O-O Be7 d3 O-O a3 {Las blancas preparan b4: una Siciliana Dragón con un tiempo de más.}`,
  },
  {
    key: 'English Opening: Symmetrical Variation', side: 'white', kind: 'main',
    title: 'Inglesa Simétrica',
    text: `c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 Nf3 e6 O-O Nge7 d3 O-O Bd2 d5 {Lucha de maniobras por la gran diagonal y la casilla d5.}`,
  },
  {
    key: 'Réti Opening', side: 'white', kind: 'main',
    title: 'Réti: controlar el centro sin ocuparlo',
    text: `Nf3 d5 c4 {Ataca d5 desde el flanco.} c6 b3 Nf6 g3 Bf5 Bg2 e6 Bb2 Nbd7 O-O h6 d3 Be7 {Los alfiles de las blancas presionan el centro desde lejos.}`,
  },
  {
    key: "King's Indian Attack", side: 'white', kind: 'main',
    title: 'Ataque Indio de Rey contra la Francesa',
    text: `e4 e6 d3 {Un sistema para jugar siempre igual: Nd2, Ngf3, g3, Bg2, O-O y e5.} d5 Nd2 Nf6 Ngf3 c5 g3 Nc6 Bg2 Be7 O-O O-O Re1 b5 e5 Nd7 Nf1 a5 h4 {Las blancas atacan en el flanco de rey; las negras, en el de dama.}`,
  },
  {
    key: 'Bird Opening', side: 'white', kind: 'main',
    title: 'Apertura Bird: el control de e5',
    text: `f4 {Controla e5, como una Holandesa con colores invertidos.} d5 Nf3 Nf6 e3 g6 b3 Bg7 Bb2 O-O Be2 c5 O-O Nc6 {Las blancas buscan Ne5 y ataque en el flanco de rey.}`,
  },
  {
    key: "Bird Opening: From's Gambit", side: 'black', kind: 'trap',
    title: 'Gambito From: la trampa de 4.Nc3',
    text: `f4 e5 {¡El Gambito From! Las negras aprovechan que f4 debilita al rey blanco.} fxe5 d6 exd6 Bxd6 {El alfil apunta a g3 y h2.} Nc3 {Un error natural.} Qh4+ g3 Qxg3+ hxg3 Bxg3# {¡Mate! Contra el From, lo correcto es 4.Nf3.}`,
  },
  {
    key: 'Nimzo-Larsen Attack', side: 'white', kind: 'side',
    title: 'Nimzo-Larsen: 1.b3 y el alfil en b2',
    text: `b3 {El alfil de b2 controlará e5 desde lejos.} e5 Bb2 Nc6 e3 d5 Bb5 {Presiona c6, el defensor de e5.} Bd6 f4 Qh4+ g3 Qe7 Nf3 f6 {Posición original, poco teórica.}`,
  },
];
