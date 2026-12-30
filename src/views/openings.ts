// Aperturas: catálogo de la base de Lichess con guías en español, explorador de teoría y práctica.
import { Chess } from 'chess.js';
import { createExplorerPanel, myLevel, loadLevel } from '../explorer';
import { Chessground } from 'chessground';
import type { Mount, Nav } from '../main';
import { START_FEN, type BookMove } from '../db';
import { h, toast, askText, confirmBox } from '../ui';
import { Board, uciToMove, type Key } from '../board';
import { Engine, evalText, type PvLine } from '../engine';
import { botMove, savedElo } from '../bot';
import { logActivity } from '../history';
import { KIND_LABEL, LESSONS, lessonAt, lessonsFor, type ParsedLesson } from '../openings/theory';
import { deleteMyLine, markSeen, myLines, saveMyLine, seenLines, type MyLine } from '../openings/mine';
import { createMovesPanel, positionAt } from '../movelist';
import { rich } from '../coachview';
import { figurine, escapeHtml } from '../notation';
import { GROUPS, fold, lineGuide, loadOpenings, matches, variationTree, type Family, type GroupId, type OpeningLine } from '../openings/data';
import type { Guide } from '../openings/guide';
import { MODELS, modelsFor, type ParsedModel } from '../openings/models';
import { STRUCTURES, structureOf, type Structure } from '../openings/structures';

const LEVEL = ['', 'Para empezar', 'Intermedia', 'Avanzada'];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Jugadas con número: «1.e4 c5 2.Nf3». */
export function lineText(sans: string[], upTo = sans.length) {
  return sans.slice(0, upTo).map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}.${s}` : s)).join(' ');
}
const lineHtml = (sans: string[], upTo?: number) => figurine(escapeHtml(lineText(sans, upTo)));

const fenOf = (sans: string[]) => {
  const c = new Chess();
  for (const s of sans) c.move(s);
  return c.fen();
};

export const mountOpenings: Mount = (el, nav, params) => {
  let teardown: (() => void) | undefined;
  let alive = true;
  el.replaceChildren(h('section.shelf', {}, h('p.muted', {}, 'Cargando las aperturas…')));
  loadOpenings().then((families) => {
    if (!alive) return;
    const fam = params.family ? families.find((f) => f.key === params.family) : undefined;
    if (fam) localStorage.setItem('openings.last', JSON.stringify({ key: fam.key, name: fam.es, t: Date.now() }));
    teardown = fam ? renderFamily(el, nav, families, fam, params.line, params.from, params.lesson, params.model, params.tab) : renderIndex(el, nav, families, params);
  }).catch((e) => {
    el.replaceChildren(h('section.shelf', {}, h('div.empty', {}, h('h2', {}, 'No se pudo abrir el catálogo'), h('p', {}, String(e.message ?? e)))));
  });
  return () => { alive = false; teardown?.(); };
};

// ───────────────────────── Índice ─────────────────────────

type Filter = 'all' | 'guide' | 'theory' | 'middle' | GroupId;

function renderIndex(el: HTMLElement, nav: Nav, families: Family[], params: Record<string, any>) {
  let filter: Filter = params.filter ?? 'all';
  let query: string = params.q ?? '';
  const boards: { destroy(): void }[] = [];
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const host = e.target as HTMLElement;
      io.unobserve(host);
      boards.push(Chessground(host, { fen: host.dataset.fen, viewOnly: true, coordinates: false, animation: { enabled: false },
        orientation: host.dataset.side === 'black' ? 'black' : 'white' }));
    }
  }, { rootMargin: '200px' });

  const search = h('input.search', { type: 'search', placeholder: 'Buscar por nombre, jugada o código ECO', value: query, 'aria-label': 'Buscar aperturas' }) as HTMLInputElement;
  const chips = h('div.chips', { role: 'group', 'aria-label': 'Filtrar aperturas' });
  const list = h('div.op-list');
  const guided = families.filter((f) => f.guide).length;

  const chipDefs: { id: Filter; label: string }[] = [
    { id: 'all', label: 'Todas' }, { id: 'guide', label: `Con guía (${guided})` }, { id: 'theory', label: `Teoría comentada (${LESSONS.length})` },
    { id: 'middle', label: `Medio juego (${STRUCTURES.length + MODELS.length})` },
    ...GROUPS.map((g) => ({ id: g.id as Filter, label: g.chip })),
  ];
  const renderChips = () => chips.replaceChildren(...chipDefs.map((c) =>
    h('button.chip', { 'aria-pressed': String(filter === c.id), onclick: () => { filter = c.id; renderChips(); renderList(); } }, c.label)));

  const go = (f: Family) => nav.go('openings', { family: f.key, from: { filter, q: query } });

  const card = (f: Family) => {
    const g = f.guide!;
    const mini = h('div.op-mini', { 'data-fen': fenOf(f.main.sans), 'data-side': g.by ?? 'white' });
    io.observe(mini);
    return h('button.op-card', { onclick: () => go(f) },
      mini,
      h('span.op-card-body', {},
        h('span.op-name', {}, f.es),
        h('span.op-moves', { html: lineHtml(f.main.sans) }),
        h('span.op-tag', {}, g.tag),
        h('span.op-meta', {},
          h('span', {}, plural(f.lines.length, 'variante', 'variantes')),
          lessonCount(f) ? h('span.op-lessons', {}, plural(lessonCount(f), 'lección', 'lecciones')) : '',
          h('span', {}, f.eco),
          g.level ? h(`span.lvl.l${g.level}`, {}, LEVEL[g.level]) : '')));
  };
  const row = (f: Family) => h('button.op-row', { onclick: () => go(f) },
    h('span.op-name', {}, f.es),
    h('span.op-moves', { html: lineHtml(f.main.sans) }),
    h('span.op-count', {}, `${f.eco} · ${plural(f.lines.length, 'línea', 'líneas')}`));

  const renderLessons = () => {
    const t = fold(query);
    const byName = new Map(families.map((f) => [f.key, f]));
    const ls = LESSONS.filter((l) => !t || fold(l.title).includes(t) || fold(l.key).includes(t) || fold(byName.get(l.family)?.es ?? '').includes(t));
    if (!ls.length) {
      list.replaceChildren(h('div.empty', {}, h('h2', {}, 'Ninguna lección coincide'), h('p', {}, `No hay teoría comentada con «${query}».`)));
      return;
    }
    const groups: [ParsedLesson['kind'], string, string][] = [
      ['side', 'Variantes poco conocidas', 'Armas sorpresa y líneas que tu rival probablemente no ha estudiado.'],
      ['trap', 'Trampas', 'Celadas famosas: para usarlas y, sobre todo, para no caer en ellas.'],
      ['main', 'Líneas principales', 'La teoría que todo jugador de la apertura debe conocer.'],
    ];
    list.replaceChildren(...groups.map(([k, title, hint]) => {
      const g = ls.filter((l) => l.kind === k);
      if (!g.length) return '';
      return h('section.op-group', {},
        h('div.section-head', {}, h('h2', {}, title, ' ', h('span.op-hint', {}, String(g.length)))),
        h('p.small.muted.op-group-hint', {}, hint),
        h('div.op-rows', {}, ...g.map((l) => h('button.op-row', { onclick: () => nav.go('openings', { family: l.family, lesson: l.id, from: { filter, q: query } }) },
          h('span.op-name', { html: rich(l.title) }),
          h('span.op-moves', { html: lineHtml(l.sans, Math.min(8, l.sans.length)) }),
          h('span.op-count', {}, byName.get(l.family)?.es ?? l.family)))));
    }));
  };

  const renderMiddleIndex = () => {
    const t = fold(query);
    const byKey = new Map(families.map((f) => [f.key, f]));
    const famEs = (k: string) => byKey.get(k)?.es ?? k;
    const ms = MODELS.filter((m) => !t || fold(m.title).includes(t) || m.families.some((k) => fold(famEs(k)).includes(t)));
    const sts = STRUCTURES.filter((s) => !t || fold(s.es).includes(t) || s.families.some((k) => fold(famEs(k)).includes(t)));
    const openModel = (m: ParsedModel) => nav.go('openings', { family: m.families[0], model: m.id, from: { filter, q: query } });
    list.replaceChildren(
      ms.length ? h('section.op-group', {},
        h('div.section-head', {}, h('h2', {}, 'Partidas modelo ', h('span.op-hint', {}, String(ms.length)))),
        h('p.small.muted.op-group-hint', {}, 'De la apertura al medio juego: cada partida muestra el plan típico, con las jugadas clave marcadas para entrenarlas.'),
        h('div.op-rows', {}, ...ms.map((m) => h('button.op-row', { onclick: () => openModel(m) },
          h('span.op-name', { html: rich(m.title) }),
          h('span.op-moves', { html: lineHtml(m.sans, Math.min(8, m.sans.length)) }),
          h('span.op-count', {}, `${famEs(m.families[0])} · ${m.who ? 'partida real' : 'ilustrativa'}`))))) : '',
      sts.length ? h('section.op-group', {},
        h('div.section-head', {}, h('h2', {}, 'Estructuras de peones ', h('span.op-hint', {}, String(sts.length)))),
        h('p.small.muted.op-group-hint', {}, 'Si reconoces la estructura, sabes qué plan seguir. Ábrela para ver el plan de cada bando y las aperturas que llevan a ella.'),
        ...sts.map((s) => structCard(s, false, openModel, h('div.chips.st-fams', {},
          ...s.families.filter((k) => byKey.has(k)).map((k) => h('button.chip', { onclick: () => nav.go('openings', { family: k, tab: 'middle', from: { filter, q: query } }) }, famEs(k))))))) : '',
      !ms.length && !sts.length ? h('div.empty', {}, h('h2', {}, 'Nada coincide'), h('p', {}, `No hay estructuras ni partidas modelo con «${query}».`)) : '');
    list.querySelectorAll<HTMLElement>('.op-mini').forEach((x) => io.observe(x));
  };

  const renderList = () => {
    for (const b of boards.splice(0)) b.destroy();
    if (filter === 'theory') { renderLessons(); return; }
    if (filter === 'middle') { renderMiddleIndex(); return; }
    const shown = families.filter((f) => matches(f, query)
      && (filter === 'all' || (filter === 'guide' ? !!f.guide : f.group === filter)));
    if (!shown.length) {
      list.replaceChildren(h('div.empty', {}, h('h2', {}, 'Ninguna apertura coincide'),
        h('p', {}, query ? `No hay nada con «${query}». Prueba con otro nombre o con un código ECO como B90.` : 'Prueba con otro filtro.')));
      return;
    }
    // Con una búsqueda, también las variantes concretas que coinciden (la Najdorf, el Marshall…).
    const t = fold(query);
    const hits = query.length >= 3 ? families.flatMap((f) => f.lines.filter((l) => l !== f.main && (fold(l.es).includes(t) || fold(l.name).includes(t))).map((l) => ({ f, l }))) : [];
    const varSec = hits.length ? h('section.op-group', {},
      h('div.section-head', {}, h('h2', {}, 'Variantes que coinciden', ' ', h('span.op-hint', {}, String(hits.length)))),
      h('div.op-rows', {}, ...hits.slice(0, 24).map(({ f, l }) => h('button.op-row', { onclick: () => nav.go('openings', { family: f.key, line: l.name, from: { filter, q: query } }) },
        h('span.op-name', {}, l.variation), h('span.op-moves', { html: lineHtml(l.sans) }), h('span.op-count', {}, `${l.eco} · ${f.es}`))))) : '';
    list.replaceChildren(varSec, ...GROUPS.map((gr) => {
      const fs = shown.filter((f) => f.group === gr.id);
      if (!fs.length) return '';
      const withGuide = fs.filter((f) => f.guide);
      const others = fs.filter((f) => !f.guide);
      return h('section.op-group', {},
        h('div.section-head', {}, h('h2', {}, gr.title, ' ', h('span.op-hint', { html: figurine(gr.hint) }))),
        withGuide.length ? h('div.op-cards', {}, ...withGuide.map(card)) : '',
        others.length ? h('details.op-others', { open: !withGuide.length || !!query || undefined },
          h('summary', {}, withGuide.length ? `Otras ${others.length} de este grupo, sin guía` : plural(others.length, 'apertura', 'aperturas')),
          h('div.op-rows', {}, ...others.map(row))) : '');
    }));
  };

  let t = 0;
  search.addEventListener('input', () => { clearTimeout(t); t = window.setTimeout(() => { query = search.value.trim(); renderList(); }, 140); });

  el.replaceChildren(h('section.shelf.openings-index', {},
    h('header.shelf-head', {},
      h('div', {}, h('h1', {}, 'Aperturas'),
        h('p', {}, `${families.length} aperturas y ${families.reduce((n, f) => n + f.lines.length, 0).toLocaleString('es')} variantes. Abre una para ver su plan, recorrer sus líneas y practicarla.`)),
      search),
    chips, list));
  renderChips();
  renderList();
  if (query) search.focus();
  return () => { clearTimeout(t); io.disconnect(); for (const b of boards) b.destroy(); };
}

// ───────────────────────── Ficha de una apertura ─────────────────────────

function guideView(g: Guide, title?: string): HTMLElement {
  const sec = (head: string, items: string[] | undefined, cls = '') => items?.length
    ? h(`section.g-sec${cls}`, {}, h('h3', {}, head), h('ul', {}, ...items.map((t) => h('li', { html: rich(t) })))) : '';
  const facing = g.by === 'white' ? 'Si te la juegan con blancas' : g.by === 'black' ? 'Si te la juegan con negras' : 'Cómo enfrentarla';
  return h('div.guide', {},
    title ? h('p.g-from', {}, title) : '',
    h('p.g-tag', { html: rich(g.tag) }),
    h('p.g-idea', { html: rich(g.idea) }),
    sec('Plan con blancas', g.white, '.w'),
    sec('Plan con negras', g.black, '.b'),
    sec('Trampas y errores típicos', g.traps, '.warn'),
    sec(facing, g.face, '.face'));
}

/** «4.», «4…» delante de una jugada (índice desde 0). */
const moveNo = (i: number) => `${Math.floor(i / 2) + 1}${i % 2 ? '…' : '.'}`;
const moveHtml = (sans: string[], i: number) => `<b>${figurine(escapeHtml(moveNo(i) + sans[i]))}</b>`;

let prefixSet: Set<string> | null = null;
/** Cuántas jugadas seguidas desde el principio están en la base de aperturas. */
function bookDepth(all: OpeningLine[], s: string[]) {
  if (!prefixSet) {
    prefixSet = new Set();
    for (const l of all) for (let i = 1; i <= l.sans.length; i++) prefixSet.add(l.sans.slice(0, i).join(' '));
  }
  let d = 0;
  while (d < s.length && prefixSet.has(s.slice(0, d + 1).join(' '))) d++;
  return d;
}

/** Evaluación en peones desde el punto de vista de las blancas (el mate cuenta como 10). */
const pawns = (l?: PvLine) => (!l ? 0 : l.mate !== undefined ? Math.sign(l.mate) * 10 : (l.cp ?? 0) / 100);

/** SAN de una jugada UCI en una posición. */
function sanOf(fen: string, uci: string) {
  const m = uciToMove(uci);
  try { return new Chess(fen).move({ from: m.from, to: m.to, promotion: m.promotion }).san; } catch { return ''; }
}

type Tab = 'guide' | 'theory' | 'tree' | 'middle';
interface PlanEx { items: { m: ParsedModel; k: number }[]; i: number; tries: number; first: number; solved: boolean; good: boolean; checking: boolean; hint: boolean; msg: string }
interface Drill { side: 'white' | 'black'; errors: number; tries: number; seen: Set<string>; done?: { line: OpeningLine; fresh: boolean }; hint: boolean }

function renderFamily(el: HTMLElement, nav: Nav, families: Family[], fam: Family, lineName?: string, from: Record<string, any> = {}, lessonId?: string, modelId?: string, startTab?: Tab) {
  const all = families.flatMap((f) => f.lines);
  const lessons = lessonsFor(fam.key);
  let line: OpeningLine = fam.lines.find((l) => l.name === lineName) ?? fam.main;
  const models = modelsFor(fam.key);
  /** Una partida modelo se recorre igual que una lección de teoría. */
  const asLesson = (m: ParsedModel): ParsedLesson => ({ key: fam.key, side: m.side, kind: 'model', title: m.title, text: m.text, id: m.id, family: fam.key, sans: m.sans, notes: m.notes, who: m.who, keys: m.keys });
  const startModel = modelId ? MODELS.find((m) => m.id === modelId) : undefined;
  let lesson: ParsedLesson | undefined = lessonId ? LESSONS.find((l) => l.id === lessonId) : startModel ? asLesson(startModel) : undefined;
  /** Jugadas en el tablero: pueden salir de la teoría si el usuario prueba una idea. */
  let seq: string[] = lesson ? [...lesson.sans] : [...line.sans];
  let view: number | null = lesson ? 0 : null;
  let tab: Tab = startTab ?? (lesson ? (lesson.kind === 'model' ? 'middle' : 'theory') : 'guide');
  let plan: PlanEx | null = null;
  let openStruct: string | undefined;
  let minis: { destroy(): void }[] = [];
  /** Estructuras de esta apertura: las de sus partidas modelo, las declaradas y las que aparecen en sus variantes. */
  const famStructs: Structure[] = (() => {
    const score = new Map<string, number>();
    const add = (id: string, n: number) => score.set(id, (score.get(id) ?? 0) + n);
    for (const l of fam.lines) if (l.sans.length >= 8) { const s = structureOf(fenOf(l.sans)); if (s) add(s.id, 1); }
    for (const [id, n] of score) if (n < 2) score.delete(id);
    for (const s of STRUCTURES) if (s.families.includes(fam.key)) add(s.id, 1000);
    for (const m of models) if (m.structure) add(m.structure, 5000);
    return STRUCTURES.filter((s) => score.has(s.id)).sort((a, b) => score.get(b.id)! - score.get(a.id)!);
  })();
  let mine: MyLine[] = [];
  let current: MyLine | undefined;
  /** Bando con el que se juega contra el ordenador, si se está jugando. */
  let playSide: 'white' | 'black' | null = null;
  let drill: Drill | null = null;
  let engine: Engine | undefined;
  const evalCache = new Map<string, PvLine | undefined>();
  let evalToken = 0;
  let replyTimer = 0;
  let alive = true;

  /** Hojas del árbol de la familia: las variantes que terminan (las que se cuentan al entrenar). */
  const leaves = fam.lines.filter((l) => !fam.lines.some((o) => o.sans.length > l.sans.length && l.sans.every((m, i) => o.sans[i] === m)));

  const boardEl = h('div.board');
  const board = new Board(boardEl, new Chess(), { userColor: 'both', onMove: (o, d) => onMove(o, d) });
  const moves = createMovesPanel({ mode: 'browse', onView: (p) => { view = p; draw(); }, onLive: () => { view = null; draw(); } });
  const head = h('div.op-line-head');
  const comment = h('div.op-comment', { 'aria-live': 'polite' });
  const structEl = h('div.op-struct', { hidden: true });
  const idea = h('section.op-idea', { hidden: true });
  const next = h('div.op-next');
  const body = h('div.op-tabbody');
  const tabs = h('div.tabs', { role: 'tablist' });
  const status = h('p.small.muted.op-status', { 'aria-live': 'polite' });
  const playBtn = h('button.ghost', { onclick: () => togglePlay() });
  const controls = h('div.controls');
  const explorer = createExplorerPanel({ onPlay: (san) => { setSeq([...seq.slice(0, cur()), san]); if (playSide) scheduleReply(); }, elo: myLevel });
  loadLevel().then(() => explorer.refreshLevel());

  const practice = (side: 'white' | 'black') => {
    const n = named(seq) ?? line;
    const mineNow = current && current.sans.join(' ') === seq.join(' ') ? current : undefined;
    nav.go('practice', { opening: { name: mineNow?.name ?? n.name, es: mineNow?.name ?? n.es, eco: n.eco, sans: [...seq], family: fam.key, from }, side, rail: 'openings' });
  };

  el.replaceChildren(h('div.trainer.openings.an3', {},
    h('div.board-col', {}, boardEl),
    h('div.side.an-side', {}, h('div.an-main', {},
      h('header.p-head', {},
        h('button.ghost.back', { onclick: () => (from.back ? nav.go(from.back, from) : nav.go('openings', from)) }, from.back === 'repertoire' ? '‹ Mi repertorio' : from.back === 'rivals' ? '‹ Preparación del rival' : '‹ Aperturas'),
        h('div.p-title', {}, h('h2', {}, fam.es), h('span.small.muted', {}, `${fam.key} · ${fam.eco}`))),
      head, moves.el, comment, status, controls, next),
      h('div.an-panel', {}, tabs, body, idea, structEl, explorer.el))));

  const cur = () => view ?? seq.length;
  const fenAt = (n: number) => positionAt(START_FEN, seq.map((san) => ({ san })), n);
  const turnAt = (n: number): 'white' | 'black' => (n % 2 === 0 ? 'white' : 'black');

  /** Líneas de la base que empiezan con estas jugadas. */
  const linesFrom = (s: string[], pool = all) => pool.filter((l) => l.sans.length >= s.length && s.every((m, i) => l.sans[i] === m));
  /** Línea con nombre exacto para estas jugadas, si la hay. */
  const exact = (s: string[]) => all.find((l) => l.sans.length === s.length && s.every((m, i) => l.sans[i] === m));
  /** La línea con nombre más larga que es prefijo de estas jugadas. */
  const named = (s: string[]) => {
    for (let n = s.length; n > 0; n--) { const l = exact(s.slice(0, n)); if (l) return l; }
    return undefined;
  };
  /** Siguientes jugadas de la teoría desde estas jugadas, con las líneas a las que llevan. */
  const nextMoves = (s: string[], pool = all) => {
    const counts = new Map<string, OpeningLine[]>();
    for (const l of linesFrom(s, pool)) {
      if (l.sans.length <= s.length) continue;
      const m = l.sans[s.length];
      (counts.get(m) ?? counts.set(m, []).get(m)!).push(l);
    }
    return [...counts].sort((a, b) => b[1].length - a[1].length);
  };
  /** Primera jugada fuera de la teoría, si la línea sale de ella. */
  const devOf = (s: string[]) => { const d = bookDepth(all, s); return d < s.length ? d : undefined; };

  const setSeq = (s: string[], v: number | null = null) => {
    seq = s; view = v;
    if (!playSide) status.textContent = '';
    const n = named(s); if (n) line = n;
    if (current && !s.join(' ').startsWith(current.sans.join(' '))) current = undefined;
    draw(); renderBody();
  };
  const select = (l: OpeningLine) => { stopPlan(); lesson = undefined; current = undefined; setSeq([...l.sans]); };
  const openLesson = (l: ParsedLesson) => {
    stopDrill(); stopPlan(); lesson = l; current = undefined;
    board.setOrientation(l.side);
    setSeq([...l.sans], 0);
    comment.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  const openMine = (m: MyLine) => { stopDrill(); stopPlan(); lesson = undefined; current = m; setSeq([...m.sans]); };

  const onMove = async (from: Key, to: Key) => {
    const promotion = await board.promotion(from, to);
    if (promotion === null) return;
    const c = new Chess(fenAt(cur()));
    let san: string;
    try { san = c.move({ from, to, promotion }).san; } catch { board.sync(); return; }
    if (drill) { drillMove(san); return; }
    if (plan) { planMove(san); return; }
    setSeq([...seq.slice(0, cur()), san]);
    if (playSide) scheduleReply();
  };

  // ── Jugar contra el ordenador: sigue la teoría mientras puede y, fuera de ella, juega el motor.
  const togglePlay = () => {
    clearTimeout(replyTimer);
    if (playSide) { playSide = null; board.setUserColor('both'); status.textContent = ''; renderControls(); draw(); return; }
    stopDrill(); stopPlan();
    if (view !== null) { seq = seq.slice(0, view); view = null; }
    playSide = turnAt(seq.length);
    board.setOrientation(playSide);
    board.setUserColor(playSide);
    renderControls(); draw();
    status.textContent = `Juegas con ${playSide === 'white' ? 'blancas' : 'negras'}. ${__MOBILE__ ? 'La app' : 'El ordenador'} responde con jugadas de la teoría y, cuando se acaba, con el motor.`;
  };
  const scheduleReply = () => {
    clearTimeout(replyTimer);
    if (!playSide || turnAt(seq.length) === playSide) return;
    replyTimer = window.setTimeout(async () => {
      const at = seq.join(' ');
      const book = nextMoves(seq);
      let san: string | undefined;
      if (book.length) {
        // Elige entre las jugadas de la teoría, con más peso para las más ramificadas.
        const total = book.reduce((n, [, ls]) => n + Math.sqrt(ls.length), 0);
        let r = Math.random() * total;
        for (const [m, ls] of book) { r -= Math.sqrt(ls.length); if (r <= 0) { san = m; break; } }
        san ??= book[0][0];
      } else {
        engine ??= new Engine();
        const fen = fenAt(seq.length);
        if (new Chess(fen).isGameOver()) return;
        // Fuera de la teoría responde el bot «humano» con el Elo que elegiste en Jugar.
        const mv = await botMove(engine, new Chess(fen), savedElo());
        if (!alive || seq.join(' ') !== at) return;
        san = mv.san;
      }
      if (!alive || seq.join(' ') !== at || !san) return;
      setSeq([...seq, san]);
      if (new Chess(fenAt(seq.length)).isGameOver()) status.textContent = 'La partida ha terminado.';
    }, 420);
  };

  // ── Entrenar las variantes: el rival elige jugadas de la teoría, sobre todo de las variantes que aún no has visto.
  const startDrill = async (side: 'white' | 'black') => {
    clearTimeout(replyTimer);
    playSide = null;
    stopPlan();
    lesson = undefined; current = undefined;
    const seen = await seenLines(fam.key);
    if (!alive) return;
    drill = { side, errors: 0, tries: 0, seen, hint: false };
    board.setOrientation(side);
    board.setUserColor(side);
    seq = []; view = null; status.textContent = '';
    renderControls(); draw(); renderBody();
    boardEl.scrollIntoView({ block: 'nearest' });
    if (side === 'black') drillReply();
  };
  const stopDrill = () => {
    if (!drill) return;
    drill = null; clearTimeout(replyTimer);
    status.textContent = '';
    board.setUserColor('both');
    renderControls();
  };
  const unseenUnder = (s: string[]) => leaves.filter((l) => !drill!.seen.has(l.name) && s.every((m, i) => l.sans[i] === m)).length;
  const drillReply = () => {
    replyTimer = window.setTimeout(() => {
      if (!drill || !alive) return;
      const opts = nextMoves(seq, fam.lines);
      if (!opts.length) { finishDrill(); return; }
      const w = opts.map(([m]) => unseenUnder([...seq, m]) + 0.3);
      let r = Math.random() * w.reduce((a, b) => a + b, 0);
      let pick = opts[0][0];
      for (let i = 0; i < opts.length; i++) { r -= w[i]; if (r <= 0) { pick = opts[i][0]; break; } }
      seq = [...seq, pick]; view = null;
      draw();
      if (!nextMoves(seq, fam.lines).length) finishDrill();
    }, 480);
  };
  const drillMove = (san: string) => {
    const d = drill!;
    if (d.done || turnAt(seq.length) !== d.side) { draw(); return; }
    const s = [...seq, san];
    if (!linesFrom(s, fam.lines).length) {
      if (d.tries === 0) d.errors++;
      d.tries++;
      d.hint = d.tries >= 2;
      status.textContent = `${moveNo(seq.length)}${san} no es teoría de esta apertura. ${d.hint ? 'Las flechas muestran las jugadas de la teoría.' : 'Prueba otra jugada.'}`;
      draw();
      return;
    }
    d.tries = 0; d.hint = false; status.textContent = '';
    seq = s; view = null;
    draw();
    if (!nextMoves(seq, fam.lines).length) finishDrill(); else drillReply();
  };
  const finishDrill = async () => {
    const d = drill!;
    const reached = fam.lines.find((l) => l.sans.join(' ') === seq.join(' ')) ?? named(seq) ?? fam.main;
    const fresh = await markSeen(fam.key, reached.name);
    if (fresh) d.seen.add(reached.name);
    d.done = { line: reached, fresh };
    line = reached;
    logActivity({ kind: 'practice', ok: d.errors === 0, phase: 'opening', opening: fam.key });
    if (alive && drill === d) { draw(); renderBody(); next.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  };

  // ── Entrenar los planes: posiciones de las partidas modelo en las que hay que encontrar la jugada de plan.
  const startPlans = (only?: ParsedModel) => {
    const items = (only ? [only] : models).flatMap((m) => m.keys.map((k) => ({ m, k })));
    if (!items.length) return;
    stopDrill(); clearTimeout(replyTimer); playSide = null; lesson = undefined; current = undefined; status.textContent = '';
    plan = { items, i: 0, tries: 0, first: 0, solved: false, good: false, checking: false, hint: false, msg: '' };
    loadPlan(); renderControls(); renderBody();
    boardEl.scrollIntoView({ block: 'nearest' });
  };
  const loadPlan = () => {
    const p = plan!;
    const { m, k } = p.items[p.i];
    Object.assign(p, { tries: 0, solved: false, good: false, checking: false, hint: false, msg: '' });
    seq = m.sans.slice(0, k); view = null;
    board.setOrientation(turnAt(k)); board.setUserColor(turnAt(k));
    draw();
  };
  const stopPlan = () => {
    if (!plan) return;
    plan = null; board.setUserColor('both'); renderControls();
  };
  const solvePlan = (good: boolean, msg = '') => {
    const p = plan!;
    const { m, k } = p.items[p.i];
    if (good && p.tries === 0) p.first++;
    Object.assign(p, { solved: true, good, checking: false, msg });
    seq = m.sans.slice(0, k + 1); view = null;
    board.setUserColor('none');
    logActivity({ kind: 'practice', ok: good && p.tries === 0, phase: 'middlegame', opening: fam.key });
    draw();
  };
  const planMove = async (san: string) => {
    const p = plan!;
    const { m, k } = p.items[p.i];
    if (p.solved || p.checking || seq.length !== k || view !== null) { draw(); return; }
    const key = m.sans[k];
    if (san === key) { solvePlan(true); return; }
    const before = fenAt(k);
    const keyFen = (() => { const c = new Chess(before); c.move(key); return c.fen(); })();
    p.checking = true; p.msg = `Comprobando ${moveNo(k)}${san} con el motor…`;
    seq = [...seq, san]; draw();
    const mine = await evalFen(fenAt(k + 1));
    const theirs = await evalFen(keyFen);
    if (!alive || plan !== p) return;
    const sign = turnAt(k) === 'white' ? 1 : -1;
    const loss = mine && theirs ? (pawns(theirs) - pawns(mine)) * sign : 9;
    p.checking = false;
    if (loss <= 0.35) p.msg = `${moveNo(k)}${san} es una jugada razonable (el motor la valora parecido), pero no es la que pone en marcha el plan. Busca otra.`;
    else {
      p.tries++;
      p.msg = `${moveNo(k)}${san} no sigue el plan${loss >= 1.5 ? ' y además pierde ventaja' : ''}. Prueba otra vez${p.hint ? '' : ' o pide una pista'}.`;
    }
    seq = seq.slice(0, k);
    draw();
  };
  const renderPlanPanel = () => {
    const p = plan!;
    const { m, k } = p.items[p.i];
    const side = turnAt(k);
    const st = STRUCTURES.find((s) => s.id === m.structure) ?? structureOf(fenAt(k));
    const last = p.i + 1 === p.items.length;
    const exit = () => { stopPlan(); draw(); renderBody(); };
    next.replaceChildren(h('div.drill-box.plan-box', {},
      h('div.c-head', {}, h('span.kind.model', {}, `Plan ${p.i + 1} de ${p.items.length}`), h('span.small.muted', { html: rich(m.title) })),
      p.solved
        ? h('p', { html: `${p.good ? (p.tries === 0 ? '¡Correcto! ' : 'Bien. ') : 'La jugada era: '}${p.msg ? `${escapeHtml(p.msg)} ` : ''}${moveHtml(seq, k)} ${md(m.notes[k])}` })
        : h('p', {}, `Juegas con ${side === 'white' ? 'blancas' : 'negras'}. ¿Cuál es el plan en esta posición? Juega la jugada que lo pone en marcha.`),
      !p.solved && p.msg ? h('p.small.plan-msg', {}, p.msg) : '',
      !p.solved && p.hint && st ? h('div.plan-hint', {}, h('b', {}, `Pista. Estructura: ${st.es}`),
        h('ul', {}, ...(side === 'white' ? st.white : st.black).slice(0, 2).map((t) => h('li', { html: md(t) })))) : '',
      h('div.c-actions', {},
        ...(p.solved
          ? [last ? h('button.primary', { onclick: exit }, 'Terminar') : h('button.primary', { onclick: () => { p.i++; loadPlan(); } }, 'Siguiente posición'),
            h('button.ghost', { onclick: () => openLesson(asLesson(m)) }, 'Ver la partida entera')]
          : [h('button.ghost', { disabled: p.hint, onclick: () => { p.hint = true; if (p.tries === 0) p.tries = 1; draw(); } }, 'Pista'),
            h('button.ghost', { onclick: () => { p.tries++; solvePlan(false); } }, 'Ver la solución')]),
        p.solved && last ? '' : h('button.ghost', { onclick: exit }, 'Salir')),
      p.solved && last ? h('p.small.muted', {}, `Terminado: ${p.first} de ${p.items.length} a la primera.`) : ''));
  };
  const renderStruct = (fen: string, p: number) => {
    const st = !plan && !drill && p >= 8 ? structureOf(fen) : undefined;
    structEl.hidden = !st;
    if (!st) { structEl.replaceChildren(); return; }
    structEl.replaceChildren(
      h('span', {}, h('span.small.muted', {}, 'Estructura de peones: '), h('b', {}, st.es)),
      h('button.ghost.st-link', { onclick: () => {
        openStruct = st.id; tab = 'middle'; renderTabs(); renderBody();
        body.querySelector(`[data-st="${st.id}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      } }, 'Ver el plan'));
  };

  const saveIdea = async () => {
    const dev = devOf(seq);
    if (dev === undefined) return;
    const name = await askText('Nombre de tu variante', `Mi idea: ${moveNo(dev)}${seq[dev]}`);
    if (!name) return;
    const book = nextMoves(seq.slice(0, dev))[0]?.[0];
    current = await saveMyLine({ family: fam.key, name, sans: [...seq], dev, book });
    mine = await myLines(fam.key);
    toast(`Guardada en Variantes como «${name}»`, 'ok');
    draw(); renderBody();
  };

  // ── Evaluación de la idea con el motor (la jugada que sale de la teoría y la posición que se ve).
  const evalFen = async (fen: string) => {
    if (evalCache.has(fen)) return evalCache.get(fen);
    engine ??= new Engine();
    const r = await engine.analyse(fen, { depth: 14 });
    const l = r.lines[0];
    if (r.bestmove && l) evalCache.set(fen, l);
    return r.bestmove ? l : undefined;
  };
  const judgeIdea = async (dev: number, verdict: HTMLElement, now: HTMLElement) => {
    const token = ++evalToken;
    verdict.textContent = 'El motor está mirando tu idea…';
    const before = await evalFen(fenAt(dev));
    if (token !== evalToken) return;
    const after = await evalFen(fenAt(dev + 1));
    if (token !== evalToken) return;
    if (!before || !after) { verdict.textContent = ''; return; }
    const sign = dev % 2 === 0 ? 1 : -1;
    const loss = (pawns(before) - pawns(after)) * sign;
    const best = before.pv[0] ? sanOf(fenAt(dev), before.pv[0]) : '';
    const [cls, text] = loss <= 0.3 ? ['good', 'Buena idea: el motor la valora casi igual que su mejor jugada.']
      : loss <= 0.8 ? ['ok', 'Jugable, aunque algo peor que lo mejor.']
      : loss <= 2 ? ['meh', 'Dudosa: regala bastante ventaja.']
      : ['bad', 'Mala: el motor la considera un error.'];
    verdict.className = `idea-verdict ${cls}`;
    verdict.innerHTML = `${text} <span class="muted">Evaluación tras tu jugada: ${evalText(after)}${best && best !== seq[dev] ? `; el motor prefería ${figurine(escapeHtml(best))}` : ''}.</span>`;
    const p = cur();
    if (p > dev + 1) {
      const l = await evalFen(fenAt(p));
      if (token !== evalToken || !l) return;
      const b = l.pv[0] ? sanOf(fenAt(p), l.pv[0]) : '';
      now.innerHTML = `En la posición del tablero: ${evalText(l)}${b ? `, mejor jugada ${figurine(escapeHtml(b))}` : ''}.`;
    } else now.textContent = '';
  };

  const renderIdea = () => {
    const dev = devOf(seq);
    if (drill || plan || dev === undefined || (lesson && seq.join(' ') === lesson.sans.join(' '))) { idea.hidden = true; evalToken++; return; }
    idea.hidden = false;
    const book = nextMoves(seq.slice(0, dev)).slice(0, 3).map(([m]) => figurine(escapeHtml(moveNo(dev) + m)));
    const saved = current && current.sans.join(' ') === seq.join(' ');
    const verdict = h('p.idea-verdict');
    const now = h('p.small.muted.idea-now');
    idea.replaceChildren(
      h('div.idea-head', {}, h('span.idea-tag', {}, 'Tu variante'), saved ? h('span.small.muted', {}, `Guardada como «${current!.name}»`) : ''),
      h('p', { html: `${moveHtml(seq, dev)} sale de la teoría. ${book.length ? `La teoría seguía con ${book.join(', ')}.` : 'En ese punto ya no había más teoría.'} Sigue jugando las dos partes o contra ${__MOBILE__ ? "la app" : "el ordenador"}.` }),
      verdict, now,
      h('div.c-actions', {},
        saved ? '' : h('button.primary', { onclick: saveIdea }, 'Guardar como mi variante'),
        h('button.ghost', { onclick: () => { current = undefined; setSeq(seq.slice(0, dev)); } }, 'Volver a la teoría')));
    judgeIdea(dev, verdict, now);
  };

  const step = (d: number) => {
    const p = Math.max(0, Math.min(seq.length, cur() + d));
    view = p === seq.length ? null : p;
    draw();
  };
  const renderComment = (p: number) => {
    if (drill?.done || plan) { comment.replaceChildren(); return; }
    const L = lessonAt(seq.slice(0, p), lesson);
    if (lesson && p === 0 && seq.join(' ') === lesson.sans.join(' ')) {
      comment.replaceChildren(h('div.c-head', {}, h(`span.kind.${lesson.kind}`, {}, KIND_LABEL[lesson.kind]), h('b', { html: rich(lesson.title) })),
        h('p', {}, lesson.kind === 'model'
          ? `${lesson.who ? `${lesson.who}. ` : 'Partida ilustrativa: muestra el plan típico de la estructura; no es una partida real. '}${Math.ceil(lesson.sans.length / 2)} jugadas comentadas desde las ${lesson.side === 'white' ? 'blancas' : 'negras'}${lesson.keys?.length ? `, con ${plural(lesson.keys.length, 'jugada de plan marcada', 'jugadas de plan marcadas')}` : ''}. ${__MOBILE__ ? 'Avanza con el botón.' : 'Avanza con el botón o con la flecha → del teclado.'}`
          : `Lección de ${lesson.sans.length} jugadas, explicada desde las ${lesson.side === 'white' ? 'blancas' : 'negras'}. ${__MOBILE__ ? 'Avanza con el botón.' : 'Avanza con el botón o con la flecha → del teclado.'}`),
        h('div.c-actions', {}, h('button.primary', { onclick: () => step(1) }, 'Empezar')));
      return;
    }
    const inLesson = !!lesson && p > 0 && seq.join(' ') === lesson.sans.join(' ');
    if (!inLesson && (!L || p === 0 || !L.notes[p - 1])) { comment.replaceChildren(); return; }
    const C = inLesson ? lesson! : L!;
    const end = inLesson && p === lesson!.sans.length;
    const note = C.notes[p - 1];
    comment.replaceChildren(
      h('div.c-head', {}, h(`span.kind.${C.kind}`, {}, KIND_LABEL[C.kind]), h('span.small.muted', { html: rich(C.title) })),
      h('p', { html: `${C.keys?.includes(p - 1) ? '<span class="plan-tag">Plan</span> ' : ''}${moveHtml(seq, p - 1)} ${note ? md(note) : '<span class="muted">Jugada de la línea, sin comentario.</span>'}` }),
      inLesson ? h('div.c-actions', {},
        h('button.ghost', { onclick: () => step(-1) }, '‹ Anterior'),
        end && lesson!.kind === 'model' && lesson!.keys?.length ? h('button.primary', { onclick: () => { const m = MODELS.find((x) => x.id === lesson!.id); if (m) startPlans(m); } }, 'Entrenar sus jugadas de plan') : '',
        end ? h(lesson!.kind === 'model' ? 'button.ghost' : 'button.primary', { onclick: () => practice(lesson!.side) }, `Practicar con ${lesson!.side === 'white' ? 'blancas' : 'negras'}`)
          : h('button.primary', { onclick: () => step(1) }, 'Siguiente ›'),
        h('span.small.muted', {}, `${p} de ${lesson!.sans.length}`)) : '');
  };

  const renderDrillPanel = () => {
    const d = drill!;
    const seenN = leaves.filter((l) => d.seen.has(l.name)).length;
    const stop = () => { stopDrill(); draw(); renderBody(); };
    if (d.done) {
      next.replaceChildren(h('div.drill-box.done', {},
        h('p', { html: `Llegaste al final de la teoría: <b>${escapeHtml(d.done.line.es)}</b>.` }),
        h('p.small', {}, d.done.fresh ? '¡Variante nueva para ti! ' : 'Esta variante ya la habías recorrido. ',
          `Llevas ${seenN} de ${leaves.length} variantes de esta apertura. ${d.errors ? `Fallaste ${plural(d.errors, 'jugada', 'jugadas')}.` : 'Sin fallos.'}`),
        h('div.c-actions', {},
          h('button.primary', { onclick: () => startDrill(d.side) }, 'Otra variante'),
          h('button.ghost', { onclick: stop }, 'Terminar'))));
      return;
    }
    const yours = turnAt(seq.length) === d.side;
    next.replaceChildren(h('div.drill-box', {},
      h('p', {}, yours ? 'Te toca: juega una jugada de la teoría.' : 'El rival elige una variante…'),
      h('p.small.muted', {}, `Entrenando con ${d.side === 'white' ? 'blancas' : 'negras'}. El rival prefiere las variantes que aún no has visto: llevas ${seenN} de ${leaves.length}.`),
      h('div.c-actions', {},
        yours ? h('button.ghost', { onclick: () => { if (d.tries === 0) d.errors++; d.tries = Math.max(d.tries, 1); d.hint = true; draw(); } }, 'Pista') : '',
        h('button.ghost', { onclick: stop }, 'Terminar el entrenamiento'))));
  };

  const arrows = (fen: string, ms: string[], colored: boolean) => ms.map((m, i) => {
    const mv = new Chess(fen).move(m);
    return { orig: mv.from as Key, dest: mv.to as Key, brush: !colored || i === 0 ? 'green' : 'paleBlue' };
  });

  const draw = () => {
    const p = cur();
    const fen = fenAt(p);
    board.show(new Chess(fen));
    board.sync();
    const s = seq.slice(0, p);
    const here = named(s);
    const lessonSeq = !!lesson && seq.join(' ') === lesson.sans.join(' ');
    // En los ejercicios (repetir la línea, adivinar el plan) el árbol daría la respuesta.
    explorer.el.hidden = !!(drill || plan);
    if (!drill && !plan) explorer.update(fen);
    if (plan) {
      board.shapes(plan.solved ? arrows(fenAt(seq.length - 1), [seq[seq.length - 1]], false) : []);
      renderPlanPanel();
    } else if (drill) {
      const opts = nextMoves(s, fam.lines).slice(0, 4).map(([m]) => m);
      board.shapes(drill.hint && !drill.done && turnAt(seq.length) === drill.side ? arrows(fen, opts, false) : []);
      renderDrillPanel();
    } else {
      const opts = nextMoves(s);
      const inLesson = lesson && seq.join(' ') === lesson.sans.join(' ') && p < lesson.sans.length;
      board.shapes(playSide ? [] : inLesson ? arrows(fen, [lesson!.sans[p]], false) : arrows(fen, opts.slice(0, 4).map(([m]) => m), true));
      next.replaceChildren(playSide || (lessonSeq && !opts.length) ? '' : opts.length
        ? h('div', {}, h('div.op-next-title', {}, p === 0 ? 'Primeras jugadas de la teoría' : 'Siguientes jugadas de la teoría'),
            h('div.op-next-list', {}, ...opts.slice(0, 8).map(([m, ls]) => {
              const target = exact([...s, m]) ?? ls.sort((a, b) => a.sans.length - b.sans.length)[0];
              return h('button.op-next-btn', { title: target.es, onclick: () => setSeq([...s, m]) },
                h('b', { html: figurine(escapeHtml(m)) }), relName(target, here, fam) ? h('span', {}, relName(target, here, fam)) : '', h('small', {}, String(ls.length)));
            })))
        : h('p.small.muted', {}, devOf(s) !== undefined ? 'Estás fuera de la teoría: sigue jugando tu idea en el tablero.' : 'Fin de la teoría de esta línea. Puedes seguir jugando tu propia idea en el tablero.'));
    }
    const dev = drill || plan || lessonSeq ? undefined : devOf(seq);
    moves.update({ moves: seq.map((san) => ({ san })), startFen: START_FEN, played: seq.length, view, ideaFrom: dev });
    const shown = here ?? line;
    const mineNow = current && current.sans.join(' ') === seq.join(' ') ? current : undefined;
    head.replaceChildren(
      h('span.op-eco', {}, shown.eco),
      h('div', {}, h('div.op-line-name', {}, mineNow ? mineNow.name : shown.es),
        h('div.small.muted', {}, mineNow ? `Tu variante dentro de ${shown.es}` : dev !== undefined && p > dev ? `${shown.name} · con tu idea` : shown.name)));
    renderComment(p);
    renderStruct(fen, p);
    renderIdea();
  };

  const renderControls = () => {
    playBtn.textContent = __MOBILE__ ? (playSide ? 'Dejar de jugar contra la app' : 'Jugar contra la app desde aquí') : playSide ? 'Dejar de jugar contra el ordenador' : 'Jugar contra el ordenador desde aquí';
    controls.replaceChildren(
      h('button.primary', { onclick: () => practice('white') }, 'Practicar con blancas'),
      h('button.primary', { onclick: () => practice('black') }, 'Practicar con negras'),
      drill ? '' : playBtn,
      h('button.ghost', { onclick: () => nav.go('analysis', { fen: fenAt(cur()) }) }, 'Analizar esta posición'));
  };

  const renderTabs = () => tabs.replaceChildren(
    ...([['guide', 'Guía'], ['theory', `Teoría (${lessons.length})`], ['middle', `Medio juego (${famStructs.length + models.length})`], ['tree', `Variantes (${fam.lines.length})`]] as [Tab, string][]).map(([id, label]) =>
      h('button.tab', { role: 'tab', 'aria-selected': String(tab === id), onclick: () => { tab = id; renderTabs(); renderBody(); } }, label)));

  const renderTheory = () => {
    if (!lessons.length) {
      body.replaceChildren(h('div.guide', {}, h('p.g-idea', {}, 'Esta apertura aún no tiene teoría comentada jugada a jugada. Mira su guía y sus variantes, o prueba tus propias ideas en el tablero.')));
      return;
    }
    const groups: [ParsedLesson['kind'], string][] = [['main', 'Líneas principales'], ['side', 'Variantes poco conocidas'], ['trap', 'Trampas que debes conocer']];
    body.replaceChildren(h('div.lessons', {},
      h('p.small.muted', {}, 'Cada lección recorre una línea jugada a jugada y explica por qué se juega cada movimiento.'),
      ...groups.map(([k, title]) => {
        const ls = lessons.filter((l) => l.kind === k);
        if (!ls.length) return '';
        return h('section.lesson-group', {}, h('h3', {}, title),
          ...ls.map((l) => h('button.lesson-row', { onclick: () => openLesson(l), 'aria-current': lesson?.id === l.id ? 'true' : undefined },
            h('span.l-title', { html: rich(l.title) }),
            h('span.l-moves', { html: lineHtml(l.sans, Math.min(l.sans.length, 10)) + (l.sans.length > 10 ? ' …' : '') }),
            h('span.l-meta', {}, `Desde las ${l.side === 'white' ? 'blancas' : 'negras'} · ${l.sans.length} jugadas`))));
      })));
  };

  const renderTree = () => {
    const seenNames = drill?.seen;
    const intro = h('section.drill-intro', {},
      h('div', {}, h('b', {}, 'Entrena las variantes'),
        h('p.small.muted', {}, `El rival juega la teoría y elige sobre todo las variantes que aún no has recorrido, también las poco conocidas. Esta apertura tiene ${plural(leaves.length, 'final de variante', 'finales de variante')}.`)),
      h('div.c-actions', {},
        h('button.primary', { onclick: () => startDrill('white') }, 'Con blancas'),
        h('button.primary', { onclick: () => startDrill('black') }, 'Con negras')));
    const myBox = mine.length ? h('section.my-lines', {},
      h('h3', {}, `Tus variantes (${mine.length})`),
      ...mine.map((m) => h('div.my-line', {},
        h('button.vline', { onclick: () => openMine(m), 'aria-current': current?.id === m.id ? 'true' : undefined },
          h('span.vname', {}, m.name),
          h('span.vmoves', { html: lineHtml(m.sans) }),
          h('span.veco', {}, `idea en ${moveNo(m.dev)}${m.sans[m.dev]}`)),
        h('button.ghost.my-del', { 'aria-label': `Borrar ${m.name}`, title: 'Borrar esta variante', onclick: async () => {
          if (!await confirmBox(`¿Borrar «${m.name}»?`, 'Borrar')) return;
          await deleteMyLine(m.id); mine = await myLines(fam.key);
          if (current?.id === m.id) current = undefined;
          renderBody(); draw();
        } }, '✕')))) : '';
    const nodes = variationTree(fam);
    body.replaceChildren(intro, myBox, h('div.vtree', {}, ...nodes.map((n) => {
      const item = (l: OpeningLine, label: string) => h('button.vline', {
        onclick: () => { stopDrill(); select(l); }, 'aria-current': l.name === line.name && !current ? 'true' : undefined,
      }, h('span.vname', {}, label, seenNames?.has(l.name) ? h('span.seen', { title: 'Ya la recorriste entrenando' }, ' ✓') : ''), h('span.vmoves', { html: lineHtml(l.sans) }), h('span.veco', {}, l.eco));
      if (!n.rest.length) return item(n.head, n.title);
      const open = n.head.name === line.name || n.rest.some((l) => l.name === line.name);
      return h('details.vgroup', { open: open || undefined },
        h('summary', {}, h('span.vname', {}, n.title), h('span.veco', {}, plural(n.rest.length + 1, 'línea', 'líneas'))),
        item(n.head, 'Línea base'),
        ...n.rest.map((l) => item(l, l.variation.split(', ').slice(1).join(', ') || l.variation)));
    })));
  };

  const renderMiddle = () => {
    const keysN = models.reduce((n, m) => n + m.keys.length, 0);
    body.replaceChildren(h('div.middle', {},
      h('p.small.muted', {}, 'Qué pasa después de la apertura: las estructuras de peones a las que lleva, el plan de cada bando y partidas modelo comentadas.'),
      keysN ? h('section.drill-intro', {},
        h('div', {}, h('b', {}, 'Entrena los planes'),
          h('p.small.muted', {}, `${plural(keysN, 'posición', 'posiciones')} de las partidas modelo: encuentra la jugada que pone en marcha el plan. Si juegas otra jugada buena, el motor te lo dice, pero hay que encontrar la del plan.`)),
        h('div.c-actions', {}, h('button.primary', { onclick: () => startPlans() }, plan ? 'Empezar de nuevo' : 'Empezar'))) : '',
      models.length ? h('section.lesson-group', {}, h('h3', {}, 'Partidas modelo'),
        ...models.map((m) => h('button.lesson-row', { onclick: () => openLesson(asLesson(m)), 'aria-current': lesson?.id === m.id ? 'true' : undefined },
          h('span.l-title', { html: rich(m.title) }),
          h('span.l-moves', { html: lineHtml(m.sans, Math.min(m.sans.length, 10)) + ' …' }),
          h('span.l-meta', {}, `${m.who ?? 'Partida ilustrativa'} · ${plural(Math.ceil(m.sans.length / 2), 'jugada', 'jugadas')}${m.keys.length ? ` · ${plural(m.keys.length, 'jugada de plan', 'jugadas de plan')}` : ''}`)))) : '',
      famStructs.length ? h('section.lesson-group', {}, h('h3', {}, 'Estructuras de peones'),
        ...famStructs.map((s) => structCard(s, openStruct === s.id || famStructs.length === 1, (m) => openLesson(asLesson(m)))))
        : h('p.small.muted', {}, 'Aún no hay estructuras típicas registradas para esta apertura. Mira las de todas las aperturas en Aperturas › Medio juego.')));
    body.querySelectorAll<HTMLElement>('.op-mini').forEach((host) => minis.push(Chessground(host, { fen: host.dataset.fen, viewOnly: true, coordinates: false, animation: { enabled: false } })));
  };

  const renderBody = () => {
    for (const b of minis.splice(0)) b.destroy();
    if (tab === 'middle') { renderMiddle(); body.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' }); return; }
    if (tab === 'theory') { renderTheory(); body.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' }); return; }
    if (tab === 'tree') { renderTree(); body.querySelector<HTMLElement>('.vtree [aria-current="true"]')?.scrollIntoView({ block: 'nearest' }); return; }
    const lg = lineGuide(named(seq.slice(0, cur())) ?? line);
    const famG = fam.guide;
    if (!lg && !famG) {
      body.replaceChildren(h('div.guide', {},
        h('p.g-idea', {}, lessons.length ? 'Esta apertura no tiene guía general, pero sí teoría comentada: ábrela en la pestaña Teoría.' : 'Esta apertura aún no tiene guía escrita. Puedes recorrer sus variantes, ver las jugadas de la teoría en el tablero y practicarlas igualmente.')));
      return;
    }
    const parts: HTMLElement[] = [];
    if (lg && lg.key !== fam.key) parts.push(guideView(lg.guide, `Sobre ${shortName(all.find((l) => l.name === lg.key) ?? line, fam)}`));
    if (famG) parts.push(lg && lg.key !== fam.key
      ? h('details.g-family', {}, h('summary', {}, `Guía general: ${fam.es}`), guideView(famG))
      : guideView(famG));
    body.replaceChildren(...parts);
  };

  renderTabs();
  renderControls();
  renderBody();
  if (lesson) board.setOrientation(lesson.side);
  draw();
  if (lesson) window.setTimeout(() => comment.scrollIntoView({ block: 'start' }), 60);
  myLines(fam.key).then((m) => { if (!alive) return; mine = m; if (tab === 'tree') renderBody(); });
  // El tablero se creó fuera de la página: cuando ya tiene su tamaño se redibuja con las flechas.
  const t = window.setTimeout(() => board.api.redrawAll(), 30);
  return () => { alive = false; clearTimeout(t); clearTimeout(replyTimer); evalToken++; for (const b of minis) b.destroy(); engine?.destroy(); moves.destroy(); board.destroy(); };
}

const lessonCount = (f: Family) => lessonsFor(f.key).length;

/** Texto con **negritas**. */
const md = (t: string) => rich(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

/** Ficha de una estructura de peones: posición típica, qué es, el plan de cada bando y sus partidas modelo. */
function structCard(s: Structure, open: boolean, onModel: (m: ParsedModel) => void, extra?: HTMLElement) {
  const related = MODELS.filter((m) => m.structure === s.id);
  return h('details.st-card', { open: open || undefined, 'data-st': s.id },
    h('summary', {}, h('div.op-mini.st-mini', { 'data-fen': fenOf(s.example.split(' ')) }),
      h('span.st-sum', {}, h('b', {}, s.es), h('span.small.muted', {}, s.what.split('. ')[0] + '.'))),
    h('div.st-body', {},
      h('p', { html: md(s.what) }),
      h('div.st-plans', {},
        h('section', {}, h('h4', {}, 'Plan de las blancas'), h('ul', {}, ...s.white.map((t) => h('li', { html: md(t) })))),
        h('section', {}, h('h4', {}, 'Plan de las negras'), h('ul', {}, ...s.black.map((t) => h('li', { html: md(t) }))))),
      h('p.small', { html: `<b>Rupturas típicas.</b> ${md(s.breaks)}` }),
      related.length ? h('div.c-actions', {}, ...related.map((m) => h('button.ghost', { onclick: () => onModel(m) }, `Partida modelo: ${m.title}`))) : '',
      extra ?? ''));
}

/** Nombre corto de una línea dentro de su familia: la variante, o la familia si es de otra. */
function shortName(l: OpeningLine, fam: Family) {
  if (l.name.split(':')[0] === fam.key || l.name.startsWith(fam.key)) return l.variation;
  return l.es;
}

/** Nombre de la línea a la que lleva una jugada, sin repetir lo que ya se sabe de la actual. */
function relName(target: OpeningLine, here: OpeningLine | undefined, fam: Family) {
  if (!here) return shortName(target, fam);
  if (target.name === here.name) return '';
  if (target.name.startsWith(here.name + ', ')) return target.variation.slice(here.variation.length + 2) || target.variation;
  return shortName(target, fam);
}

/** Búsqueda rápida para otras vistas: nombre de la apertura de una partida (la línea más larga que coincide). */
export async function openingOf(sans: string[]): Promise<OpeningLine | undefined> {
  const families = await loadOpenings();
  let best: OpeningLine | undefined;
  for (const f of families) for (const l of f.lines) {
    if (l.sans.length <= sans.length && (!best || l.sans.length > best.sans.length) && l.sans.every((m, i) => sans[i] === m)) best = l;
  }
  return best;
}

