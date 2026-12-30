// Entrenador: explica en palabras qué hace una jugada y qué planes tiene cada bando.
// Todo sale de reglas de ajedrez aplicadas a la posición (y, si la hay, de la línea del motor).
import { Chess, type Square, type Move, type PieceSymbol, type Color } from 'chess.js';
import type { PvLine } from './engine';
import { uciToMove } from './board';

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NAME: Record<PieceSymbol, string> = { p: 'peón', n: 'caballo', b: 'alfil', r: 'torre', q: 'dama', k: 'rey' };
const PLURAL: Record<PieceSymbol, string> = { p: 'peones', n: 'caballos', b: 'alfiles', r: 'torres', q: 'damas', k: 'reyes' };
const FILES = 'abcdefgh';
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

/** «el caballo de f6», «la dama de d8». */
const the = (t: PieceSymbol, sq?: string) => `${t === 'r' || t === 'q' ? 'la' : 'el'} ${NAME[t]}${sq ? ` de ${sq}` : ''}`;
/** «un caballo», «una torre». */
const a = (t: PieceSymbol) => `${t === 'r' || t === 'q' ? 'una' : 'un'} ${NAME[t]}`;
const listEs = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`);
const sqOf = (f: number, r: number) => `${FILES[f]}${r + 1}` as Square;
const fileIdx = (sq: string) => FILES.indexOf(sq[0]);
const rankIdx = (sq: string) => Number(sq[1]) - 1;
/** Fila desde el punto de vista del bando (0 = su primera fila). */
const relRank = (sq: string, c: Color) => (c === 'w' ? rankIdx(sq) : 7 - rankIdx(sq));

type P = { sq: Square; type: PieceSymbol; color: Color };

function pieces(chess: Chess): P[] {
  const out: P[] = [];
  for (const row of chess.board()) for (const p of row) if (p) out.push({ sq: p.square, type: p.type, color: p.color });
  return out;
}

const pawnsOf = (ps: P[], c: Color) => ps.filter((p) => p.type === 'p' && p.color === c);
const material = (ps: P[], c: Color) => ps.filter((p) => p.color === c).reduce((s, p) => s + VALUE[p.type], 0);

/** Una pieza está en peligro si la atacan y no está defendida, o si la ataca algo que vale menos. */
function inDanger(chess: Chess, p: P): boolean {
  if (p.type === 'k') return false;
  const attackers = chess.attackers(p.sq, other(p.color));
  if (!attackers.length) return false;
  const defenders = chess.attackers(p.sq, p.color);
  const cheapest = Math.min(...attackers.map((s) => VALUE[chess.get(s)!.type] || 100));
  return defenders.length === 0 || cheapest < VALUE[p.type];
}

function isPassed(ps: P[], p: P): boolean {
  const f = fileIdx(p.sq), r = rankIdx(p.sq);
  return !ps.some((q) => q.type === 'p' && q.color !== p.color && Math.abs(fileIdx(q.sq) - f) <= 1 &&
    (p.color === 'w' ? rankIdx(q.sq) > r : rankIdx(q.sq) < r));
}

const isIsolated = (ps: P[], p: P) => !pawnsOf(ps, p.color).some((q) => Math.abs(fileIdx(q.sq) - fileIdx(p.sq)) === 1);

function fileState(ps: P[], f: number, c: Color): 'open' | 'semi' | 'closed' {
  const own = ps.some((p) => p.type === 'p' && p.color === c && fileIdx(p.sq) === f);
  const opp = ps.some((p) => p.type === 'p' && p.color !== c && fileIdx(p.sq) === f);
  return !own && !opp ? 'open' : !own ? 'semi' : 'closed';
}

/** Casilla fuerte: en campo rival, apoyada por un peón propio y fuera del alcance de los peones rivales. */
function isOutpost(ps: P[], sq: Square, c: Color): boolean {
  const rr = relRank(sq, c);
  if (rr < 3 || rr > 5) return false;
  const f = fileIdx(sq), r = rankIdx(sq);
  const dir = c === 'w' ? 1 : -1;
  const supported = ps.some((p) => p.type === 'p' && p.color === c && Math.abs(fileIdx(p.sq) - f) === 1 && rankIdx(p.sq) === r - dir);
  const chasable = ps.some((p) => p.type === 'p' && p.color !== c && Math.abs(fileIdx(p.sq) - f) === 1 && (c === 'w' ? rankIdx(p.sq) > r : rankIdx(p.sq) < r));
  return supported && !chasable;
}

/** Piezas rivales clavadas por un alfil, torre o dama de `c` en `from`. */
function pinsBy(chess: Chess, from: Square, c: Color): string[] {
  const p = chess.get(from);
  if (!p || !'brq'.includes(p.type)) return [];
  const dirs: [number, number][] = [];
  if (p.type !== 'r') dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
  if (p.type !== 'b') dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
  const out: string[] = [];
  for (const [df, dr] of dirs) {
    let f = fileIdx(from) + df, r = rankIdx(from) + dr;
    let first: P | null = null;
    while (f >= 0 && f < 8 && r >= 0 && r < 8) {
      const q = chess.get(sqOf(f, r));
      if (q) {
        if (q.color === c) break;
        const qp = { sq: sqOf(f, r), type: q.type, color: q.color };
        if (!first) first = qp;
        else {
          if (first.type !== 'k' && (q.type === 'k' || (first.type !== 'p' && VALUE[q.type] > VALUE[first.type]))) {
            out.push(`${the(first.type, first.sq)} contra ${q.type === 'k' ? 'el rey' : the(q.type)}`);
          }
          break;
        }
      }
      f += df; r += dr;
    }
  }
  return out;
}

function undevelopedMinors(ps: P[], c: Color): string[] {
  const home = c === 'w' ? { b1: 'n', g1: 'n', c1: 'b', f1: 'b' } : { b8: 'n', g8: 'n', c8: 'b', f8: 'b' };
  return Object.entries(home).filter(([sq, t]) => ps.some((p) => p.sq === sq && p.type === t && p.color === c)).map(([sq, t]) => the(t as PieceSymbol, sq));
}

function kingInfo(ps: P[], c: Color) {
  const k = ps.find((p) => p.type === 'k' && p.color === c)!;
  const f = fileIdx(k.sq);
  const wing: 'king' | 'queen' | 'center' = f >= 5 ? 'king' : f <= 2 ? 'queen' : 'center';
  // Peones delante del rey (sus tres columnas, dos filas por delante).
  const files = wing === 'center' ? [] : [f - 1, f, f + 1].filter((x) => x >= 0 && x < 8);
  const missing = files.filter((x) => !ps.some((p) => p.type === 'p' && p.color === c && fileIdx(p.sq) === x &&
    relRank(p.sq, c) > relRank(k.sq, c) && relRank(p.sq, c) <= relRank(k.sq, c) + 2));
  return { sq: k.sq, wing, missing: missing.map((x) => FILES[x]), homeRank: relRank(k.sq, c) === 0 };
}

const nonPawn = (ps: P[]) => ps.filter((p) => 'nbrq'.includes(p.type)).reduce((s, p) => s + VALUE[p.type], 0);

// ---------------------------------------------------------------------------
// Qué hace una jugada
// ---------------------------------------------------------------------------

export interface MoveContext {
  /** La jugada anterior de la partida, para reconocer una recaptura. */
  prev?: { to: string; captured?: string };
  /** El motor considera la jugada buena (convierte «deja colgando» en «sacrifica»). */
  sound?: boolean;
}

/** Frases que explican la jugada `san` jugada desde `fen`. */
export function explainMove(fen: string, san: string, ctx: MoveContext = {}): string[] {
  const chess = new Chess(fen);
  const beforePs = pieces(chess);
  const me = chess.turn();
  const opp = other(me);
  const dangerBefore = new Set(beforePs.filter((p) => p.color === me && inDanger(chess, p)).map((p) => p.sq));
  // Atacantes de cada pieza rival antes de la jugada, para ver ataques descubiertos.
  const attackersBefore = new Map(beforePs.filter((p) => p.color === opp).map((p) => [p.sq, new Set(chess.attackers(p.sq, me))]));
  const wasCheck = chess.isCheck();
  const checkers = wasCheck ? chess.attackers(beforePs.find((p) => p.type === 'k' && p.color === me)!.sq, opp) : [];
  let mv: Move;
  try { mv = chess.move(san); } catch { return []; }
  const ps = pieces(chess);
  const out: string[] = [];
  const opening = Number(fen.split(' ')[5] ?? 1) <= 15;

  if (chess.isCheckmate()) return ['Jaque mate: el rey rival no tiene escapatoria.'];

  if (wasCheck) {
    if (mv.piece === 'k') out.push('Saca al rey del jaque.');
    else if (checkers.includes(mv.to as Square)) out.push('Elimina la pieza que daba jaque.');
    else out.push(`Tapa el jaque interponiendo ${the(mv.piece)}.`);
  }

  if (mv.isKingsideCastle() || mv.isQueensideCastle()) {
    out.push(`Enroca ${mv.isKingsideCastle() ? 'corto' : 'largo'}: el rey se pone a salvo y la torre entra en juego.`);
  }
  if (mv.promotion) out.push(`Corona el peón y consigue ${mv.promotion === 'q' ? 'una dama nueva' : `${mv.promotion === 'r' ? 'una' : 'un'} ${NAME[mv.promotion]}`}.`);

  if (mv.captured) {
    const cap = mv.captured;
    const piece = chess.get(mv.to as Square)!;
    const attacked = chess.attackers(mv.to as Square, opp).length > 0;
    const defended = chess.attackers(mv.to as Square, me).length > 0;
    if (ctx.prev?.captured && ctx.prev.to === mv.to) out.push(`Recaptura ${the(cap)} y recupera el material.`);
    else if (!attacked) out.push(`Gana ${the(cap, mv.to)}, que estaba sin defensa.`);
    else if (VALUE[cap] > VALUE[piece.type]) out.push(`Gana material: cambia ${a(piece.type)} por ${a(cap)}.`);
    else if (VALUE[cap] === VALUE[piece.type] || (defended && VALUE[cap] >= VALUE[piece.type])) out.push(`Cambia ${piece.type === cap ? PLURAL[cap] : `${a(piece.type)} por ${a(cap)}`}.`);
    else out.push(`Captura ${the(cap, mv.to)}, aunque ${the(piece.type)} puede ser recapturad${piece.type === 'r' || piece.type === 'q' ? 'a' : 'o'}.`);
  }

  if (chess.isCheck() && !mv.isKingsideCastle() && !mv.isQueensideCastle()) {
    const checkers = chess.attackers(ps.find((p) => p.type === 'k' && p.color === opp)!.sq, me);
    out.push(checkers.length > 1 ? 'Da jaque doble: el rey rival tiene que moverse.' : checkers[0] !== mv.to ? 'Da jaque a la descubierta.' : 'Da jaque y gana un tiempo.');
  }

  // Desarrollo y centro
  const fromHome = relRank(mv.from, me) === 0;
  if ((mv.piece === 'n' || mv.piece === 'b') && fromHome && opening) {
    const central = ['c3', 'f3', 'c6', 'f6', 'd2', 'e2', 'd7', 'e7'].includes(mv.to) || 'cdef'.includes(mv.to[0]);
    out.push(`Desarrolla ${the(mv.piece)}${central ? ' hacia el centro' : ''}.`);
  }
  if (mv.piece === 'b' && ['g2', 'b2', 'g7', 'b7'].includes(mv.to)) out.push('Fianchetto: el alfil apunta por la gran diagonal.');
  if (mv.piece === 'p') {
    if (['d4', 'e4', 'd5', 'e5'].includes(mv.to) && !mv.captured) out.push('Ocupa el centro con un peón y gana espacio.');
    const dir = me === 'w' ? 1 : -1;
    const hits = [-1, 1].map((df) => [fileIdx(mv.to) + df, rankIdx(mv.to) + dir]).filter(([f, r]) => f >= 0 && f < 8 && r >= 0 && r < 8).map(([f, r]) => sqOf(f, r));
    const targets = hits.filter((sq) => { const q = chess.get(sq); return q && q.color === opp && q.type === 'p'; });
    if (targets.length && !mv.captured) out.push(`Rompe la estructura rival: ataca el peón de ${listEs(targets)}.`);
    const centre = hits.filter((sq) => ['d4', 'e4', 'd5', 'e5'].includes(sq) && !chess.get(sq));
    if (centre.length && !['d4', 'e4', 'd5', 'e5'].includes(mv.to) && !targets.length) out.push(`Controla ${listEs(centre)} y prepara el avance central.`);
    const me2 = ps.find((p) => p.sq === mv.to)!;
    if (isPassed(ps, me2) && !mv.promotion) out.push(relRank(mv.to, me) >= 5 ? 'Empuja el peón pasado, que ya está cerca de coronar.' : 'El peón queda pasado: ningún peón rival puede frenarlo.');
  }
  if (mv.piece === 'r' && !mv.isKingsideCastle() && !mv.isQueensideCastle()) {
    const fs = fileState(ps, fileIdx(mv.to), me);
    if (fileIdx(mv.from) !== fileIdx(mv.to) && fs !== 'closed') out.push(`Pone la torre en la columna ${fs === 'open' ? 'abierta' : 'semiabierta'} ${mv.to[0]}.`);
    if (relRank(mv.to, me) === 6) out.push('Lleva la torre a la séptima fila, donde ataca los peones rivales.');
  }
  if (mv.piece === 'n' && isOutpost(ps, mv.to as Square, me)) out.push(`Instala el caballo en ${mv.to}, una casilla fuerte: ningún peón rival puede echarlo.`);
  if (mv.piece === 'q' && (mv.from === 'd1' || mv.from === 'd8') && opening && Number(fen.split(' ')[5]) <= 6 && undevelopedMinors(beforePs, me).length >= 3) {
    out.push('Saca la dama muy pronto: el rival puede ganar tiempos atacándola.');
  }
  if (mv.piece === 'k' && !mv.isKingsideCastle() && !mv.isQueensideCastle() && opening) {
    const rights = new Chess(fen).getCastlingRights(me);
    if (rights.k || rights.q) out.push('Mueve el rey y pierde el derecho a enrocar.');
  }

  // Amenazas nuevas
  const victims = ps.filter((p) => p.color === opp && p.type !== 'k' && chess.attackers(p.sq, me).includes(mv.to as Square))
    .filter((p) => chess.attackers(p.sq, opp).length === 0 || VALUE[p.type] > VALUE[mv.piece]);
  const giving = chess.isCheck() && chess.attackers(ps.find((p) => p.type === 'k' && p.color === opp)!.sq, me).includes(mv.to as Square);
  if (victims.length + (giving ? 1 : 0) >= 2) {
    out.push(`Ataque doble sobre ${listEs([...(giving ? ['el rey'] : []), ...victims.map((v) => the(v.type, v.sq))])}.`);
  } else if (victims.length === 1) {
    const v = victims[0];
    out.push(`Amenaza ${the(v.type, v.sq)}${chess.attackers(v.sq, opp).length === 0 ? ', que no tiene defensa' : ''}.`);
  }
  const discovered = ps.filter((p) => p.color === opp && p.type !== 'p').filter((p) => {
    const was = attackersBefore.get(p.sq);
    return chess.attackers(p.sq, me).some((a) => a !== mv.to && !was?.has(a)) && (p.type === 'q' || p.type === 'r' || chess.attackers(p.sq, opp).length === 0);
  });
  if (discovered.length && !chess.isCheck()) out.push(`Descubre un ataque sobre ${listEs(discovered.map((p) => the(p.type, p.sq)))}.`);
  const pins = pinsBy(chess, mv.to as Square, me);
  if (pins.length) out.push(`Clava ${listEs(pins)}.`);

  // Defensa y riesgos
  const dangerAfter = ps.filter((p) => p.color === me && inDanger(chess, p));
  if (dangerBefore.has(mv.from as Square) && !dangerAfter.some((p) => p.sq === mv.to)) out.push(`Pone a salvo ${the(mv.piece)}, que estaba atacad${mv.piece === 'r' || mv.piece === 'q' ? 'a' : 'o'}.`);
  const saved = [...dangerBefore].filter((sq) => sq !== mv.from && !dangerAfter.some((p) => p.sq === sq) && chess.get(sq)?.color === me);
  if (saved.length) out.push(`Defiende ${listEs(saved.map((sq) => the(chess.get(sq)!.type, sq)))}.`);
  // Si la jugada fue una captura, el riesgo de la pieza que captura ya se explicó arriba.
  const newDanger = dangerAfter.filter((p) => (!dangerBefore.has(p.sq) || p.sq === mv.to) && !(mv.captured && p.sq === mv.to));
  if (newDanger.length && !chess.isCheck()) {
    const worst = newDanger.sort((a, b) => VALUE[b.type] - VALUE[a.type])[0];
    const ao = (t: PieceSymbol) => (t === 'r' || t === 'q' ? 'a' : 'o');
    // Solo es un sacrificio si lo que se ofrece es la pieza que se acaba de mover.
    out.push(worst.sq !== mv.to
      ? `Deja sin defensa suficiente ${the(worst.type, worst.sq)}.`
      : ctx.sound
      ? `Ofrece ${the(worst.type, worst.sq)}: es un sacrificio, a cambio de actividad.`
      : `Cuidado: ${the(worst.type, worst.sq)} queda atacad${worst.type === 'r' || worst.type === 'q' ? 'a' : 'o'} y mal defendid${worst.type === 'r' || worst.type === 'q' ? 'a' : 'o'}.`);
  }

  if (!out.length) {
    if (mv.piece === 'p' && 'abgh'.includes(mv.to[0])) out.push('Jugada de flanco: gana espacio, aunque no desarrolla piezas.');
    else if (mv.piece === 'p') out.push(mv.from[0] === 'f' || mv.from[0] === 'e' || mv.from[0] === 'd' ? 'Avanza un peón central: abre líneas a las piezas.' : 'Avanza el peón para ganar espacio.');
    else if (mv.piece === 'k') out.push('Mueve el rey hacia una casilla más segura o más activa.');
    else out.push(`Recoloca ${the(mv.piece)} en una casilla más útil.`);
  }
  return out;
}

/** Idea de la mejor línea del motor en palabras. */
export function explainLine(fen: string, pv: string[]): { san: string; why: string[]; line: string } | null {
  const c = new Chess(fen);
  const sans: string[] = [];
  for (const u of pv.slice(0, 6)) { try { sans.push(c.move(uciToMove(u)).san); } catch { break; } }
  if (!sans.length) return null;
  return { san: sans[0], why: explainMove(fen, sans[0], { sound: true }), line: sans.join(' ') };
}

// ---------------------------------------------------------------------------
// Planes de cada bando
// ---------------------------------------------------------------------------

export interface SidePlans { attack: string[]; defense: string[] }
export interface Plans { summary: string[]; opening?: Opening; white: SidePlans; black: SidePlans }

function evalWords(l: PvLine): string {
  if (l.mate !== undefined) return `Las ${l.mate > 0 ? 'blancas' : 'negras'} tienen mate en ${Math.abs(l.mate)}.`;
  const cp = l.cp ?? 0; const who = cp > 0 ? 'blancas' : 'negras'; const a = Math.abs(cp);
  if (a < 50) return 'La posición está igualada.';
  if (a < 150) return `Las ${who} están algo mejor.`;
  if (a < 300) return `Las ${who} están claramente mejor.`;
  return `Las ${who} tienen ventaja decisiva.`;
}

function sidePlans(chess: Chess, ps: P[], c: Color, fullmove: number): SidePlans {
  const o = other(c);
  const attack: string[] = [];
  const defense: string[] = [];
  const endgame = !ps.some((p) => p.type === 'q') ? nonPawn(ps) <= 26 : nonPawn(ps) <= 18;
  const opening = fullmove <= 15 && !endgame;
  const myK = kingInfo(ps, c), opK = kingInfo(ps, o);
  const myDev = undevelopedMinors(ps, c), opDev = undevelopedMinors(ps, o);
  const diff = material(ps, c) - material(ps, o);
  const rights = chess.getCastlingRights(c);

  // Amenazas inmediatas primero
  if (chess.turn() === c && chess.isCheck()) defense.push('Responder al jaque: mover el rey, tapar la línea o capturar la pieza que lo da.');
  const hanging = ps.filter((p) => p.color === c && inDanger(chess, p)).sort((a, b) => VALUE[b.type] - VALUE[a.type]);
  if (hanging.length) defense.push(`Atender la amenaza: ${listEs(hanging.slice(0, 2).map((p) => the(p.type, p.sq)))} ${hanging.length > 1 ? 'están atacados' : `está atacad${hanging[0].type === 'r' || hanging[0].type === 'q' ? 'a' : 'o'}`}.`);
  const targets = ps.filter((p) => p.color === o && inDanger(chess, p)).sort((a, b) => VALUE[b.type] - VALUE[a.type]);
  if (targets.length) attack.push(`Aprovechar que ${the(targets[0].type, targets[0].sq)} está mal defendid${targets[0].type === 'r' || targets[0].type === 'q' ? 'a' : 'o'}.`);

  // Rey
  if (endgame) {
    attack.push('Activar el rey y llevarlo al centro: en el final es una pieza de ataque.');
  } else {
    const opRights = chess.getCastlingRights(o);
    if (opK.wing === 'center' && opening && (!(opRights.k || opRights.q) || opDev.length > myDev.length)) {
      const centralOpen = [3, 4].some((f) => fileState(ps, f, c) !== 'closed');
      attack.push(centralOpen ? 'El rey rival sigue en el centro: abrir las columnas centrales y atacarlo antes de que enroque.' : 'Romper en el centro para castigar al rey rival, que aún no ha enrocado.');
    }
    if (opK.wing !== 'center' && opK.missing.length) {
      attack.push(`Atacar el enroque rival: le falta protección en la columna ${listEs(opK.missing)}. Llevar la dama y los caballos hacia ese flanco.`);
    }
    if (myK.wing !== 'center' && opK.wing !== 'center' && myK.wing !== opK.wing) {
      attack.push(`Enroques opuestos: lanzar los peones del flanco de ${opK.wing === 'king' ? 'rey' : 'dama'} contra el rey rival.`);
      defense.push('Con enroques opuestos gana quien ataca primero: no perder tiempos en jugadas defensivas.');
    }
    if (myK.wing === 'center' && (rights.k || rights.q)) defense.push('Enrocar pronto para poner a salvo el rey y conectar las torres.');
    else if (myK.wing === 'center' && !endgame) defense.push('El rey ya no puede enrocar: mantener el centro cerrado y buscarle refugio.');
    if (myK.wing !== 'center' && myK.missing.length) defense.push(`Reforzar el enroque (falta cobertura en la columna ${listEs(myK.missing)}): no avanzar más peones delante del rey y acercar piezas defensoras.`);
  }

  // Desarrollo
  if (opening && myDev.length) defense.push(`Terminar el desarrollo: falta${myDev.length > 1 ? 'n' : ''} ${listEs(myDev)}.`);
  if (opening && opDev.length >= myDev.length + 2) attack.push('Tienes ventaja de desarrollo: abrir el juego antes de que el rival se organice.');

  // Material
  if (diff >= 2) attack.push(`Con ${diff} ${diff === 1 ? 'punto' : 'puntos'} de material de más, cambiar piezas (no peones) para simplificar hacia un final ganado.`);
  if (diff <= -2) defense.push('Con material de menos, evitar los cambios y buscar actividad e iniciativa.');

  // Estructura de peones
  const myPassed = pawnsOf(ps, c).filter((p) => isPassed(ps, p)).sort((a, b) => relRank(b.sq, c) - relRank(a.sq, c));
  const opPassed = pawnsOf(ps, o).filter((p) => isPassed(ps, p)).sort((a, b) => relRank(b.sq, o) - relRank(a.sq, o));
  if (myPassed.length) attack.push(`Empujar el peón pasado de ${myPassed[0].sq} con apoyo de las piezas; las torres van detrás de él.`);
  if (opPassed.length) {
    const p = opPassed[0];
    const block = sqOf(fileIdx(p.sq), rankIdx(p.sq) + (o === 'w' ? 1 : -1));
    defense.push(`Bloquear el peón pasado rival de ${p.sq} con una pieza en ${block} (mejor un caballo).`);
  }
  const opIso = pawnsOf(ps, o).filter((p) => isIsolated(ps, p) && 'cdef'.includes(p.sq[0]));
  if (opIso.length) attack.push(`Bloquear y presionar el peón aislado rival de ${opIso[0].sq}.`);
  const myIso = pawnsOf(ps, c).filter((p) => isIsolated(ps, p) && 'cdef'.includes(p.sq[0]));
  if (myIso.length && !myPassed.some((p) => p.sq === myIso[0].sq)) defense.push(`El peón de ${myIso[0].sq} está aislado: mantener las piezas activas y evitar cambios que lo dejen débil en el final.`);
  const opDoubled = [...new Set(pawnsOf(ps, o).map((p) => p.sq[0]))].filter((f) => pawnsOf(ps, o).filter((p) => p.sq[0] === f).length > 1);
  if (opDoubled.length) attack.push(`Atacar los peones doblados rivales de la columna ${listEs(opDoubled)}.`);

  // Columnas y casillas
  const rooks = ps.filter((p) => p.color === c && p.type === 'r');
  if (rooks.length && !endgame) {
    const open = [...Array(8).keys()].filter((f) => fileState(ps, f, c) === 'open');
    const semi = [...Array(8).keys()].filter((f) => fileState(ps, f, c) === 'semi');
    const cols = open.length ? open : semi;
    const free = cols.filter((f) => !rooks.some((r) => fileIdx(r.sq) === f));
    if (free.length && rooks.every((r) => !cols.includes(fileIdx(r.sq)))) attack.push(`Llevar las torres a la columna ${open.length ? 'abierta' : 'semiabierta'} ${listEs(free.slice(0, 2).map((f) => FILES[f]))}.`);
  }
  if (ps.some((p) => p.color === c && p.type === 'n')) {
    const posts: Square[] = [];
    for (let f = 2; f <= 5; f++) for (let r = 0; r < 8; r++) {
      const sq = sqOf(f, r);
      const occ = chess.get(sq);
      if (isOutpost(ps, sq, c) && !(occ && occ.color === c && occ.type !== 'n') && !(occ && occ.type === 'p')) posts.push(sq);
    }
    const unused = posts.filter((sq) => chess.get(sq)?.type !== 'n');
    if (unused.length) attack.push(`Llevar un caballo a ${unused[0]}, una casilla fuerte que ningún peón rival puede atacar.`);
  }

  // Alfiles y mayorías
  const bishops = (x: Color) => ps.filter((p) => p.color === x && p.type === 'b').length;
  if (bishops(c) === 2 && bishops(o) < 2) attack.push('Abrir la posición para dar juego a la pareja de alfiles.');
  if (bishops(o) === 2 && bishops(c) < 2) defense.push('Mantener la posición cerrada para frenar la pareja de alfiles rival.');
  const wingCount = (x: Color, side: 'q' | 'k') => pawnsOf(ps, x).filter((p) => (side === 'q' ? 'abc' : 'fgh').includes(p.sq[0])).length;
  for (const side of ['q', 'k'] as const) {
    if (wingCount(c, side) > wingCount(o, side) && (endgame || side === 'q')) {
      attack.push(`Avanzar la mayoría de peones del flanco de ${side === 'q' ? 'dama' : 'rey'} para crear un peón pasado.`);
      break;
    }
  }

  if (!attack.length) attack.push('Mejorar la peor pieza y ganar espacio antes de buscar una ruptura.');
  if (!defense.length) defense.push('No hay amenazas inmediatas: mantener las piezas coordinadas y vigilar las rupturas del rival.');
  return { attack: [...new Set(attack)].slice(0, 5), defense: [...new Set(defense)].slice(0, 5) };
}

/** Planes de ataque y defensa para los dos bandos. `history` son las FEN de la partida hasta aquí. */
export function positionPlans(fen: string, line?: PvLine, history: string[] = []): Plans {
  const chess = new Chess(fen);
  const ps = pieces(chess);
  const fullmove = Number(fen.split(' ')[5] ?? 1) || 1;
  const summary: string[] = [];
  if (line && line.depth >= 10) summary.push(evalWords(line));
  const diff = material(ps, 'w') - material(ps, 'b');
  summary.push(diff === 0 ? 'Material igualado.' : `Las ${diff > 0 ? 'blancas' : 'negras'} tienen ${Math.abs(diff)} ${Math.abs(diff) === 1 ? 'punto' : 'puntos'} de material de más.`);
  const opening = fullmove <= 20 ? findOpening([...history, fen]) : undefined;
  return { summary, opening, white: sidePlans(chess, ps, 'w', fullmove), black: sidePlans(chess, ps, 'b', fullmove) };
}

// ---------------------------------------------------------------------------
// Aperturas: nombre y planes típicos
// ---------------------------------------------------------------------------

export interface Opening { name: string; white: string; black: string }

const OPENINGS: [string, Opening][] = [
  ['e4 e5 Nf3 Nc6 Bc4', { name: 'Apertura Italiana', white: 'Presionar f7 con el alfil, preparar c3 y d4 para dominar el centro y enrocar pronto.', black: 'Desarrollarse con ...Bc5 o ...Nf6 y contraatacar en el centro con ...d5 cuando sea posible.' }],
  ['e4 e5 Nf3 Nc6 Bc4 Bc5', { name: 'Giuoco Piano', white: 'Jugar c3 y d4 para ganar el centro, o d3 con la maniobra Nbd2-f1-g3 en la versión lenta.', black: 'Jugar ...d6 y ...Nf6, conservar el alfil con ...a6 y ...Ba7 y sostener e5.' }],
  ['e4 e5 Nf3 Nc6 Bc4 Bc5 b4', { name: 'Gambito Evans', white: 'Entregar el peón de b4 para ganar tiempos con c3 y d4 y atacar rápido.', black: 'Aceptar el peón, enrocar y devolver material a tiempo para frenar la iniciativa.' }],
  ['e4 e5 Nf3 Nc6 Bc4 Nf6', { name: 'Defensa de los dos caballos', white: 'Atacar f7 con Ng5 o jugar tranquilo con d3.', black: 'Contraatacar con ...d5 y buscar actividad rápida, aunque cueste un peón.' }],
  ['e4 e5 Nf3 Nc6 Bb5', { name: 'Apertura Española (Ruy López)', white: 'Presionar e5 a través del caballo de c6, preparar c3 y d4 y maniobrar Nbd2-f1-g3.', black: 'Echar al alfil con ...a6 y ...b5, desarrollarse con ...Be7, ...d6 y sostener e5.' }],
  ['e4 e5 Nf3 Nc6 d4', { name: 'Apertura Escocesa', white: 'Abrir el centro pronto y desarrollar las piezas con libertad.', black: 'Cambiar en d4 y presionar e4 con ...Nf6, ...Bc5 o ...Qf6.' }],
  ['e4 e5 Nf3 Nf6', { name: 'Defensa Petrov', white: 'Aprovechar la pequeña ventaja del primer movimiento con d4 y Nc3.', black: 'Igualar con una posición simétrica y sólida, con ...d5 en el centro.' }],
  ['e4 e5 Nf3 d6', { name: 'Defensa Philidor', white: 'Jugar d4, desarrollarse y usar la ventaja de espacio.', black: 'Posición sólida pero pasiva: ...Nf6, ...Be7, ...O-O y mantener e5.' }],
  ['e4 e5 f4', { name: 'Gambito de Rey', white: 'Abrir la columna f, desarrollarse rápido y atacar f7.', black: 'Aceptar con ...exf4 y defender el peón, o devolverlo con ...d5 para liberar el juego.' }],
  ['e4 c5', { name: 'Defensa Siciliana', white: 'Abrir con d4, desarrollarse rápido y atacar en el flanco de rey o en el centro.', black: 'Usar la columna c semiabierta, la mayoría central y el contrajuego en el flanco de dama (...a6, ...b5), con la ruptura ...d5.' }],
  ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', { name: 'Siciliana Najdorf', white: 'Be3, f3, Qd2, O-O-O y g4 (ataque inglés), o Bg5 en la línea más aguda.', black: 'Jugar ...e5 o ...e6, expandirse con ...b5 y presionar por la columna c.' }],
  ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6', { name: 'Siciliana Dragón', white: 'Ataque yugoslavo: Be3, f3, Qd2, O-O-O y h4-h5 para abrir la columna h y cambiar el alfil de g7 con Bh6.', black: 'Aprovechar el alfil de g7 por la gran diagonal, la columna c y el sacrificio de calidad en c3.' }],
  ['e4 e6 d4 d5', { name: 'Defensa Francesa', white: 'Ganar espacio con e5 y atacar en el flanco de rey.', black: 'Atacar la base de la cadena con ...c5 y ...f6, y buscar actividad para el alfil de c8.' }],
  ['e4 c6 d4 d5', { name: 'Defensa Caro-Kann', white: 'Ganar espacio con e5 (avance) o jugar Nc3 y presionar.', black: 'Sacar el alfil de c8 a f5 o g4 antes de ...e6, estructura sólida y ruptura ...c5.' }],
  ['e4 d5', { name: 'Defensa Escandinava', white: 'Ganar tiempos atacando la dama con Nc3 y desarrollarse rápido.', black: 'Llevar la dama a a5 o d6, desarrollar ...Nf6, ...Bf5 y ...c6 con estructura sólida.' }],
  ['e4 Nf6', { name: 'Defensa Alekhine', white: 'Perseguir el caballo con peones y ganar espacio con e5, c4 y d4.', black: 'Provocar el avance de los peones y atacarlos luego con ...d6, ...Nb6 y ...Bg4.' }],
  ['e4 d6 d4 Nf6 Nc3 g6', { name: 'Defensa Pirc', white: 'Montar un centro grande con f4 (ataque austriaco) o Be3, Qd2 y f3.', black: 'Fianchetto con ...Bg7, enrocar y golpear el centro con ...c5 o ...e5.' }],
  ['d4 d5 c4', { name: 'Gambito de Dama', white: 'Presionar d5, usar la columna c y, en la estructura Carlsbad, el ataque de minorías (b4-b5).', black: 'Sostener d5 con ...e6 o ...c6 y liberar el juego con ...c5 o ...e5.' }],
  ['d4 d5 c4 dxc4', { name: 'Gambito de Dama aceptado', white: 'Recuperar el peón con e3 y Bxc4 y ocupar el centro con e4.', black: 'No retener el peón: jugar ...c5, ...a6 y ...b5 y desarrollarse rápido.' }],
  ['d4 d5 c4 c6', { name: 'Defensa Eslava', white: 'Desarrollarse con Nc3, Nf3 y e3, o frenar ...b5 con a4.', black: 'Sacar el alfil de c8 a f5 o g4 antes de ...e6; a veces ...dxc4 y ...b5.' }],
  ['d4 Nf6 c4 g6 Nc3 Bg7 e4 d6', { name: 'India de Rey', white: 'Usar el espacio y atacar en el flanco de dama con c5 y b4.', black: 'Jugar ...e5 y atacar en el flanco de rey con ...f5, ...f4 y ...g5.' }],
  ['d4 Nf6 c4 g6 Nc3 d5', { name: 'Defensa Grünfeld', white: 'Montar un centro grande con cxd5 y e4.', black: 'Atacar ese centro con ...c5, ...Bg7 y ...Nc6, presionando d4.' }],
  ['d4 Nf6 c4 e6 Nc3 Bb4', { name: 'Defensa Nimzoindia', white: 'Conseguir la pareja de alfiles (a3) y ocupar el centro con e4.', black: 'Controlar e4 y presionar los peones doblados de c con ...c5, ...b6 y ...Ba6.' }],
  ['d4 Nf6 c4 e6 Nf3 b6', { name: 'India de Dama', white: 'Neutralizar la gran diagonal con g3 y Bg2.', black: 'Controlar e4 con ...Bb7 y mantener una estructura flexible.' }],
  ['d4 f5', { name: 'Defensa Holandesa', white: 'Fianchetto con g3 y Bg2 y preparar la ruptura e4.', black: 'Controlar e4 y atacar en el flanco de rey; en el Stonewall, ...d5, ...e6, ...c6 y ...Ne4.' }],
  ['d4 d5 Bf4', { name: 'Sistema Londres', white: 'Estructura e3, c3, Nbd2 y Bd3, caballo a e5 y ataque en el flanco de rey.', black: 'Presionar d4 con ...c5 y atacar b2 con ...Qb6.' }],
  ['d4 Nf6 Bf4', { name: 'Sistema Londres', white: 'Estructura e3, c3, Nbd2 y Bd3, caballo a e5 y ataque en el flanco de rey.', black: 'Presionar d4 con ...c5 y atacar b2 con ...Qb6.' }],
  ['c4', { name: 'Apertura Inglesa', white: 'Controlar d5, fianchetto con Bg2 y presionar por la gran diagonal y el flanco de dama.', black: 'Jugar ...e5 (una Siciliana con colores cambiados) o ...c5 simétrico.' }],
  ['Nf3 d5 c4', { name: 'Apertura Réti', white: 'Presionar d5 desde los flancos con c4 y el fianchetto del alfil de rey.', black: 'Sostener d5 con ...c6 o ...e6, o ganar espacio con ...d4.' }],
];

let OPENING_BY_POS: Map<string, Opening> | null = null;
const posKey = (fen: string) => fen.split(' ').slice(0, 2).join(' ');

function findOpening(fens: string[]): Opening | undefined {
  if (!OPENING_BY_POS) {
    OPENING_BY_POS = new Map();
    for (const [line, op] of OPENINGS) {
      const c = new Chess();
      try { for (const s of line.split(' ')) c.move(s); OPENING_BY_POS.set(posKey(c.fen()), op); } catch { /* línea mal escrita */ }
    }
  }
  for (let i = fens.length - 1; i >= 0; i--) {
    const op = OPENING_BY_POS.get(posKey(fens[i]));
    if (op) return op;
  }
  return undefined;
}

