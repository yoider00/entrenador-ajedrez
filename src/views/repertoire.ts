// Mi repertorio: tus partidas dicen qué juegas, dónde fallas y qué tienes que repasar.
import { Chessground } from 'chessground';
import type { Mount, Nav } from '../main';
import { h, toast } from '../ui';
import { db, type Card } from '../db';
import { Engine } from '../engine';
import { figurine } from '../notation';
import { dueCards } from '../srs';
import {
  accounts, saveAccounts, myGames, saveMyGames, fetchLichess, fetchChessCom, gamesFromPgnText, likelyPlayer,
  mergeGames, gamePgn, SPEED_ES, type MyGame, type Side,
} from '../games/games';
import {
  analyzeGames, diagnose, weakSpot, buildRepertoire, syncRepertoireCards, learnState, reports, cardId, isErr, needsAnalysis,
  type Diagnosis, type RepNode, type GameReport, type RepeatedMistake,
} from '../games/insight';

type Tab = 'diag' | 'mistakes' | 'white' | 'black';

const pctText = (p: number) => `${Math.round(p * 100)} %`;
const sideEs = (s: Side) => (s === 'white' ? 'blancas' : 'negras');

/** «1.e4 e5 2.♘f3» a partir de una lista de jugadas. */
function pathHtml(path: string[], from = 0): string {
  return path.map((s, i) => {
    const ply = from + i;
    const no = ply % 2 === 0 ? `${ply / 2 + 1}.` : i === 0 ? `${(ply + 1) / 2}…` : '';
    return `${no}${figurine(s)}`;
  }).join(' ');
}
/** La jugada que sigue a `path`; `alone` la numera aunque sea de negras (va sin las anteriores). */
const moveHtml = (path: string[], san: string, alone = true) => {
  const ply = path.length;
  const no = ply % 2 === 0 ? `${ply / 2 + 1}.` : alone || !ply ? `${(ply + 1) / 2}…` : '';
  return `<b>${no}${figurine(san)}</b>`;
};

export const mountRepertoire: Mount = (el, nav, params) => {
  let alive = true;
  let engine: Engine | null = null;
  let games: MyGame[] = [];
  let rep: Record<string, GameReport> = {};
  let diag: Diagnosis | null = null;
  let nodes: RepNode[] = [];
  let cards = new Map<string, Card>();
  let tab: Tab = params.tab ?? 'diag';
  let analyzing = false;
  let progress = { done: 0, total: 0 };
  const boards: { destroy(): void }[] = [];
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const host = e.target as HTMLElement;
      io.unobserve(host);
      boards.push(Chessground(host, { fen: host.dataset.fen, viewOnly: true, coordinates: false, animation: { enabled: false }, orientation: host.dataset.side as Side,
        drawable: { autoShapes: host.dataset.from ? [{ orig: host.dataset.from as any, dest: host.dataset.to as any, brush: 'red' }] : [] } }));
    }
  }, { rootMargin: '200px' });
  const mini = (fen: string, side: Side) => {
    const m = h('div.op-mini', { 'data-fen': fen, 'data-side': side });
    io.observe(m);
    return m;
  };
  const clearBoards = () => { for (const b of boards.splice(0)) b.destroy(); };

  // ───────── Importar ─────────

  const importForm = async (compact: boolean) => {
    const acc = await accounts();
    const li = h('input', { type: 'text', placeholder: 'Tu usuario de Lichess', value: acc.lichess ?? '', 'aria-label': 'Usuario de Lichess', autocomplete: 'off' }) as HTMLInputElement;
    const cc = h('input', { type: 'text', placeholder: 'Tu usuario de Chess.com', value: acc.chesscom ?? '', 'aria-label': 'Usuario de Chess.com', autocomplete: 'off' }) as HTMLInputElement;
    const count = h('select', { 'aria-label': 'Cuántas partidas' }, ...[50, 100, 200, 300].map((n) =>
      h('option', { value: String(n), selected: (acc.count ?? 100) === n }, `Últimas ${n}`))) as HTMLSelectElement;
    const msg = h('p.small.muted.imp-msg', {}, 'Las partidas se guardan solo en este equipo. Se piden a Lichess o Chess.com con tu nombre de usuario.');
    const file = h('input', { type: 'file', accept: '.pgn,text/plain', hidden: true }) as HTMLInputElement;
    const go = h('button.primary', {}, compact ? 'Traer partidas nuevas' : 'Importar mis partidas') as HTMLButtonElement;

    go.onclick = async () => {
      const lichess = li.value.trim(); const chesscom = cc.value.trim(); const n = Number(count.value);
      if (!lichess && !chesscom) { msg.textContent = 'Escribe tu usuario de Lichess, de Chess.com o de los dos.'; li.focus(); return; }
      await saveAccounts({ lichess, chesscom, count: n });
      go.disabled = true;
      const fresh: MyGame[] = [];
      try {
        if (lichess) { msg.textContent = `Pidiendo tus partidas a Lichess…`; fresh.push(...await fetchLichess(lichess, n)); }
        if (chesscom) {
          msg.textContent = 'Pidiendo tus partidas a Chess.com…';
          fresh.push(...await fetchChessCom(chesscom, n, (k) => { msg.textContent = `Chess.com: ${k} partidas…`; }));
        }
      } catch (e: any) {
        msg.textContent = `No se pudieron traer las partidas: ${e?.message ?? e}`;
        go.disabled = false;
        if (!fresh.length) return;
      }
      if (!alive) return;
      await addGames(fresh, msg);
      go.disabled = false;
    };
    file.onchange = async () => {
      const f = file.files?.[0];
      if (!f) return;
      const text = await f.text();
      const me = li.value.trim() || cc.value.trim() || likelyPlayer(text);
      if (!me) { msg.textContent = 'No encuentro jugadores en ese archivo.'; return; }
      const got = gamesFromPgnText(text, me);
      if (!got.length) { msg.textContent = `No hay partidas de «${me}» en ese archivo. Escribe tu nombre tal como aparece en el PGN en uno de los campos.`; return; }
      msg.textContent = `Partidas de «${me}» en el archivo: ${got.length}.`;
      await addGames(got, msg);
      file.value = '';
    };

    return h(`div.imp-form${compact ? '.compact' : ''}`, {},
      h('div.imp-fields', {}, li, cc, count, go),
      h('div.imp-alt', {}, h('button.ghost', { onclick: () => file.click() }, 'Cargar un archivo PGN'), file),
      msg);
  };

  const addGames = async (fresh: MyGame[], msg: HTMLElement) => {
    if (!fresh.length) { msg.textContent = 'No llegó ninguna partida de ajedrez normal con ese usuario.'; return; }
    const { all, added } = mergeGames(games, fresh);
    games = all;
    await saveMyGames(games);
    msg.textContent = added ? `${added} partidas nuevas. Analizando la apertura de cada una…` : 'No había partidas nuevas.';
    toast(added ? `Importadas ${added} partidas` : 'Ya tenías todas esas partidas', added ? 'ok' : 'info');
    render();
    if (added) runAnalysis();
  };

  // ───────── Análisis ─────────

  const runAnalysis = async () => {
    if (analyzing || !games.length) return;
    analyzing = true;
    engine ??= new Engine();
    let lastPaint = 0;
    rep = await analyzeGames(games, engine, () => alive, (done, total) => {
      progress = { done, total };
      const bar = el.querySelector<HTMLElement>('.rp-progress');
      if (bar) {
        bar.querySelector<HTMLElement>('.progress > div')!.style.width = `${(done / total) * 100}%`;
        bar.querySelector('span')!.textContent = `Analizando la apertura de tus partidas: ${done} de ${total}`;
      }
      if (done - lastPaint >= 15) { lastPaint = done; void refresh(false); }
    });
    analyzing = false;
    if (!alive) return;
    await refresh(true);
  };

  /** Recalcula el diagnóstico y el repertorio; con `sync` crea las tarjetas del repaso. */
  const refresh = async (sync: boolean) => {
    rep = await reports();
    diag = diagnose(games, rep);
    nodes = await buildRepertoire(games.filter((g) => rep[g.id]), rep);
    if (sync && nodes.length) {
      const r = await syncRepertoireCards(nodes);
      nav.refreshBadge();
      if (r.added || r.changed) toast(`Repertorio listo: ${r.added} jugadas nuevas para repasar${r.changed ? `, ${r.changed} cambiadas` : ''}`, 'ok');
    }
    cards = new Map((await db.cards()).filter((c) => c.id.startsWith('rep:')).map((c) => [c.id, c]));
    if (alive) render();
  };

  // ───────── Pantalla ─────────

  const render = () => {
    clearBoards();
    if (!games.length) {
      importForm(false).then((form) => {
        if (!alive) return;
        el.replaceChildren(h('section.shelf.rp-view', {},
          h('header.shelf-head', {}, h('div', {}, h('h1', {}, 'Mi repertorio'),
            h('p', {}, 'Trae tus partidas y la app encuentra las aperturas que juegas de verdad, dónde sales de la teoría y qué errores repites. Con eso arma tu repertorio y te lo hace repasar jugada a jugada, justo antes de que lo olvides.'))),
          h('section.rp-start', {}, h('h2', {}, 'Importa tus partidas'), form,
            h('ol.rp-steps', {},
              h('li', {}, h('b', {}, 'Diagnóstico. '), 'Tus aperturas, tus resultados con cada una y la que más te cuesta.'),
              h('li', {}, h('b', {}, 'Errores que repites. '), 'Las posiciones de la apertura en las que fallas una y otra vez.'),
              h('li', {}, h('b', {}, 'Tu repertorio. '), 'Tu jugada en cada posición que se repite; si era un error, se cambia por la buena.'),
              h('li', {}, h('b', {}, 'Repaso espaciado. '), 'Cada jugada vuelve justo antes de olvidarla: las que fallas, pronto; las que dominas, cada vez más tarde.')))));
      });
      return;
    }

    const repCards = [...cards.values()];
    const due = dueCards(repCards).length;
    const pending = games.filter((g) => needsAnalysis(g, rep)).length;
    const counts = { white: nodes.filter((n) => n.side === 'white').length, black: nodes.filter((n) => n.side === 'black').length };
    const tabs: [Tab, string][] = [
      ['diag', 'Diagnóstico'], ['mistakes', `Errores que repites (${diag?.mistakes.filter((m) => m.times >= 2).length ?? 0})`],
      ['white', `Con blancas (${counts.white})`], ['black', `Con negras (${counts.black})`],
    ];
    const body = h('div.rp-body');
    const known = repCards.filter((c) => learnState(c) === 'known').length;

    el.replaceChildren(h('section.shelf.rp-view', {},
      h('header.shelf-head', {},
        h('div', {}, h('h1', {}, 'Mi repertorio'),
          h('p', {}, `${games.length} partidas tuyas${diag ? `, ${diag.analyzed} analizadas` : ''}. Tu repertorio tiene ${nodes.length} jugadas; dominas ${known}.`)),
        h('div.rp-actions', {},
          h('button.primary', { disabled: !repCards.length, onclick: () => nav.go('review', { only: 'rep', rail: 'repertoire' }) },
            due ? `Repasar mi repertorio (${due})` : 'Repasar mi repertorio'),
          h('button', { onclick: () => openImport() }, 'Traer partidas nuevas'))),
      pending > 0 ? h('div.rp-progress', {},
        h('span.small', {}, analyzing ? `Analizando la apertura de tus partidas: ${progress.done} de ${progress.total}` : `Faltan ${pending} partidas por analizar.`),
        h('div.progress', {}, h('div', { style: `width:${((games.length - pending) / games.length) * 100}%` })),
        analyzing ? '' : h('button.ghost', { onclick: () => { runAnalysis(); render(); } }, 'Seguir analizando')) : '',
      h('div.tabs', { role: 'tablist' }, ...tabs.map(([id, label]) =>
        h('button.tab', { role: 'tab', 'aria-selected': String(tab === id), onclick: () => { tab = id; render(); } }, label))),
      body));
    if (tab === 'diag') renderDiag(body);
    else if (tab === 'mistakes') renderMistakes(body);
    else renderTree(body, tab);
  };

  const openImport = async () => {
    const holder = el.querySelector('.rp-import') ?? h('div.rp-import');
    holder.replaceChildren(await importForm(true));
    el.querySelector('.shelf-head')?.after(holder);
    holder.querySelector<HTMLInputElement>('input')?.focus();
  };

  const renderDiag = (body: HTMLElement) => {
    if (!diag || !diag.analyzed) { body.append(h('p.muted.rp-wait', {}, 'El diagnóstico aparece en cuanto se analicen las primeras partidas.')); return; }
    const d = diag;
    const weak = weakSpot(d);
    const totalErr = d.stats.reduce((n, s) => n + s.mistakes, 0);
    const outTotal = d.leftMe + d.leftRival || 1;
    const surprised = d.stats.reduce((n, s) => n + s.surprised, 0);
    body.append(
      h('div.stat-row.rp-stats', {},
        h('div.stat', {}, h('b', {}, pctText(d.points / d.analyzed)), h('span', {}, 'de los puntos')),
        h('div.stat', {}, h('b', {}, (d.bookAvg / 2 + 0.5).toFixed(1)), h('span', {}, 'jugada media en la que acaba la teoría')),
        h('div.stat', {}, h('b', {}, pctText(d.leftRival / outTotal)), h('span', {}, 'partidas en que el rival te saca de la teoría')),
        h('div.stat', {}, h('b', {}, (totalErr / d.analyzed).toFixed(1)), h('span', {}, 'errores por partida en las 12 primeras jugadas'))),
      weak ? h('section.rp-weak', {},
        h('span.kind.trap', {}, 'Tu punto débil'),
        h('h2', {}, `${weak.es} con ${sideEs(weak.side)}`),
        h('p', {}, `Sacas el ${pctText(weak.points / weak.games)} de los puntos en ${weak.games} partidas y cometes ${(weak.mistakes / weak.games).toFixed(1)} errores de apertura por partida.${weak.surprised ? ` En ${weak.surprised} te sacaron de la teoría y fallaste poco después: te conviene estudiar sus variantes menos conocidas.` : ''}`),
        h('div.c-actions', {},
          weak.family !== '?' ? h('button.primary', { onclick: () => nav.go('openings', { family: weak.family, from: { back: 'repertoire' } }) }, 'Estudiar esta apertura') : '',
          h('button', { onclick: () => { tab = weak.side; render(); } }, `Ver mi repertorio con ${sideEs(weak.side)}`))) : '',
      surprised ? h('p.small.muted', {}, `En ${surprised} partidas el rival te sacó de la teoría y cometiste un error en las jugadas siguientes. Las variantes poco conocidas de la sección Aperturas están pensadas justo para eso.`) : '',
      h('h2.rp-h', {}, 'Tus aperturas'),
      h('div.rp-table', { role: 'table' },
        h('div.rp-row.head', { role: 'row' }, h('span', {}, 'Apertura'), h('span', {}, 'Partidas'), h('span', {}, 'Puntos'), h('span', {}, 'Errores por partida'), h('span', {}, '')),
        ...d.stats.slice(0, 30).map((s) => {
          const p = s.points / s.games;
          return h('div.rp-row', { role: 'row' },
            h('span.rp-name', {}, h('b', {}, s.es), h('span.small.muted', {}, ` con ${sideEs(s.side)}`)),
            h('span', {}, String(s.games)),
            h('span.rp-score', {}, h('span.rp-bar', {}, h('i', { style: `width:${p * 100}%` })), pctText(p)),
            h(`span${s.mistakes / s.games >= 1 ? '.rp-bad' : ''}`, {}, (s.mistakes / s.games).toFixed(1)),
            s.family !== '?' ? h('button.ghost', { onclick: () => nav.go('openings', { family: s.family, from: { back: 'repertoire' } }) }, 'Estudiar') : h('span'));
        })),
      h('h2.rp-h', {}, 'Tus partidas'),
      h('div.rp-games', {}, ...games.slice(0, 40).map((g) => {
        const r = rep[g.id];
        const errs = r?.checks.filter((c) => isErr(r, c)).length ?? 0;
        const opp = g.me === 'white' ? g.black : g.white;
        return h('button.rp-game', { onclick: () => nav.go('analysis', { pgn: gamePgn(g), ply: errs ? r!.checks.find((c) => isErr(r!, c))!.i + 1 : undefined }) },
          h(`span.rp-res.${g.score === 1 ? 'win' : g.score === 0 ? 'loss' : 'draw'}`, {}, g.score === 1 ? 'Ganada' : g.score === 0 ? 'Perdida' : 'Tablas'),
          h('span.rp-g-main', {}, h('b', {}, `con ${sideEs(g.me)} contra ${opp}`), h('span.small.muted', {}, r?.lineEs ?? r?.familyEs ?? 'Sin analizar')),
          h('span.small.muted', {}, [g.speed ? SPEED_ES[g.speed] : '', g.date ? new Date(g.date).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' }) : ''].filter(Boolean).join(', ')),
          h(`span.small${errs ? '.rp-bad' : '.muted'}`, {}, r ? (errs ? `${errs} ${errs === 1 ? 'error' : 'errores'} en la apertura` : 'Apertura limpia') : ''));
      })));
  };

  const mistakeRow = (m: RepeatedMistake) => {
    const card = cards.get(cardId({ key: `${m.side}|${m.key.split('|')[1]}` } as RepNode));
    const ply = m.path.length;
    const game = games.find((g) => g.id === m.gameIds[0]);
    return h('div.rp-mistake', {},
      mini(m.fen, m.side),
      h('div.rp-m-body', {},
        h('div.rp-m-head', {}, h(`span.kind${m.times >= 2 ? '.trap' : ''}`, {}, m.times >= 2 ? `Repetido ${m.times} veces` : 'Una vez'),
          m.familyEs ? h('span.small.muted', {}, m.familyEs) : ''),
        h('p.l-moves', { html: pathHtml(m.path.slice(-8), Math.max(0, ply - 8)) }),
        h('p', { html: `Jugaste ${moveHtml(m.path, m.played)}${m.best ? ` y lo bueno era ${moveHtml(m.path, m.best)}` : ''}. Llegaste a esta posición ${m.reached} ${m.reached === 1 ? 'vez' : 'veces'} y fallaste en ${m.times}.` }),
        h('div.c-actions', {},
          card ? h('button.primary', { onclick: () => nav.go('review', { only: 'rep', rail: 'repertoire' }) }, 'Repasar') : '',
          h('button', { onclick: () => nav.go('analysis', { fen: m.fen }) }, 'Analizar la posición'),
          game ? h('button.ghost', { onclick: () => nav.go('analysis', { pgn: gamePgn(game), ply }) }, 'Ver la partida') : '')));
  };

  const renderMistakes = (body: HTMLElement) => {
    const list = diag?.mistakes ?? [];
    if (!list.length) { body.append(h('p.muted.rp-wait', {}, diag?.analyzed ? 'No hay errores en la apertura de tus partidas analizadas. ¡Bien!' : 'Los errores aparecen en cuanto se analicen las primeras partidas.')); return; }
    const rep2 = list.filter((m) => m.times >= 2);
    const once = list.filter((m) => m.times < 2);
    body.append(
      h('p.small.muted.rp-intro', {}, 'Posiciones de las 12 primeras jugadas en las que perdiste ventaja. Todas están ya en tu repertorio con la jugada buena, para que la repases.'),
      rep2.length ? h('h2.rp-h', {}, 'Los que repites') : '', ...rep2.slice(0, 30).map(mistakeRow),
      once.length ? h('h2.rp-h', {}, 'Los demás') : '', ...once.slice(0, 30).map(mistakeRow));
  };

  const renderTree = (body: HTMLElement, side: Side) => {
    const list = nodes.filter((n) => n.side === side);
    if (!list.length) { body.append(h('p.muted.rp-wait', {}, `Aún no hay posiciones que se repitan en tus partidas con ${sideEs(side)}.`)); return; }
    const groups = new Map<string, RepNode[]>();
    for (const n of list) { const k = n.familyEs ?? 'Otras'; (groups.get(k) ?? groups.set(k, []).get(k)!).push(n); }
    const stateEs = { new: 'Nueva', learning: 'Aprendiendo', known: 'Dominada' };
    const st = list.map((n) => learnState(cards.get(cardId(n))));
    body.append(
      h('p.small.muted.rp-intro', {}, `Cada fila es una posición a la que llegas en tus partidas con ${sideEs(side)} y la jugada que debes hacer. ${st.filter((s) => s === 'known').length} dominadas, ${st.filter((s) => s === 'learning').length} aprendiendo y ${st.filter((s) => s === 'new').length} nuevas. Las nuevas entran al repaso de 12 en 12 por día.`),
      ...[...groups].sort((a, b) => b[1].reduce((s, n) => s + n.reached, 0) - a[1].reduce((s, n) => s + n.reached, 0)).map(([fam, ns]) =>
        h('section.rp-group', {}, h('h2.rp-h', {}, fam, h('span.chip-n', {}, ` ${ns.length}`)),
          ...ns.map((n) => {
            const s = learnState(cards.get(cardId(n)));
            const others = Object.entries(n.played).filter(([san]) => san !== n.move && san !== n.fix?.was);
            return h('div.rp-node', {},
              h('span.rp-path', { html: `${pathHtml(n.path)} ${moveHtml(n.path, n.move, false)}` }),
              h('span.small.muted', {}, `${n.reached} ${n.reached === 1 ? 'partida' : 'partidas'}, ${pctText(n.score)}`),
              n.fix ? h('span.idea-tag', { title: 'Lo que jugabas perdía ventaja; ahora tu repertorio usa la jugada del motor.', html: `Corregida: antes ${figurine(n.fix.was)}` }) : others.length ? h('span.small.muted', { html: `también: ${others.map(([san, k]) => `${figurine(san)} (${k})`).join(', ')}` }) : h('span'),
              h(`span.rp-state.${s}`, {}, stateEs[s]));
          }))));
  };

  // ───────── Arranque ─────────

  el.replaceChildren(h('section.shelf.rp-view', {}, h('p.muted', {}, 'Cargando tus partidas…')));
  (async () => {
    games = await myGames();
    if (!alive) return;
    await refresh(games.length > 0);
    if (games.some((g) => needsAnalysis(g, rep))) runAnalysis();
  })();

  return () => { alive = false; io.disconnect(); clearBoards(); engine?.destroy(); };
};

export type { Nav };
