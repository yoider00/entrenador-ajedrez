// Proceso principal de Electron: ventana, protocolo app:// y tareas de archivo.
const { app, BrowserWindow, protocol, net, ipcMain, dialog, shell, nativeTheme } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const zlib = require('node:zlib');
const readline = require('node:readline');
// Barra de título oscura, a juego con la interfaz.
nativeTheme.themeSource = 'dark';
const https = require('node:https');
const { pathToFileURL } = require('node:url');

const DIST = path.join(__dirname, '..', 'dist');
const PUZZLE_URL = 'https://database.lichess.org/lichess_db_puzzle.csv.zst';

// Leer un libro dibuja cada página del PDF: no debe pararse cuando la ventana queda detrás de otras.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.json': 'application/json',
};

function serveApp() {
  protocol.handle('app', async (request) => {
    const url = new URL(request.url);
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.normalize(path.join(DIST, rel));
    if (!file.startsWith(DIST)) return new Response('Prohibido', { status: 403 });
    const res = await net.fetch(pathToFileURL(file).toString());
    const type = MIME[path.extname(file).toLowerCase()];
    if (!type || !res.ok) return res;
    return new Response(res.body, { status: res.status, headers: { 'content-type': type } });
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 1100, minHeight: 720,
    title: 'Entrenador de Ajedrez',
    backgroundColor: '#1f2732',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  win.loadURL('app://local/index.html');

  // `--import-puzzles`: elige los problemas de la base ya descargada, los guarda para Táctica y se cierra.
  if (process.argv.includes('--import-puzzles')) {
    win.webContents.once('did-finish-load', async () => {
      try {
        const file = puzzleCache();
        if (!fs.existsSync(file)) throw new Error('No está descargada la base: ' + file);
        const started = Date.now();
        const list = await samplePuzzles(file, win.webContents, {});
        await win.webContents.executeJavaScript(`new Promise((resolve, reject) => {
          const r = indexedDB.open('keyval-store');
          r.onupgradeneeded = () => r.result.createObjectStore('keyval');
          r.onsuccess = () => { const tx = r.result.transaction('keyval', 'readwrite'); tx.objectStore('keyval').put(${JSON.stringify(list)}, 'puzzles'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); };
          r.onerror = () => reject(r.error);
        })`);
        const ratings = list.map((p) => p.rating);
        console.log('[import]', JSON.stringify({ puzzles: list.length, min: Math.min(...ratings), max: Math.max(...ratings), seconds: Math.round((Date.now() - started) / 1000), example: list[0] }));
      } catch (err) {
        console.log('[import error]', err.message);
      }
      app.quit();
    });
  }

  // Comprobación automática: `electron . --smoke-test` abre la app, prueba el motor y se cierra.
  if (process.argv.includes('--smoke-test')) {
    win.webContents.on('console-message', (e) => { if (e.level === 'error') console.log('[renderer error]', e.message); });
    win.webContents.once('did-finish-load', async () => {
      const result = await win.webContents.executeJavaScript(`new Promise((resolve) => {
        const w = new Worker('./engine/stockfish-19-lite-single.js');
        const t = setTimeout(() => resolve({ ui: !!document.querySelector('#view').children.length, engine: 'sin respuesta' }), 20000);
        w.onmessage = (ev) => { const s = String(ev.data); if (s.startsWith('bestmove')) { clearTimeout(t); resolve({ ui: !!document.querySelector('#view').children.length, engine: s, desktop: typeof window.desktop.samplePuzzles }); } };
        w.postMessage('uci'); w.postMessage('position startpos'); w.postMessage('go depth 12');
      })`);
      console.log('[smoke]', JSON.stringify(result));
      app.quit();
    });
  }
  // Los enlaces externos se abren en el navegador, nunca dentro de la app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) e.preventDefault(); });
}

// ---------- Base de problemas de Lichess ----------

const puzzleCache = () => path.join(app.getPath('userData'), 'lichess_db_puzzle.csv.zst');

function downloadPuzzles(sender) {
  return new Promise((resolve, reject) => {
    const dest = puzzleCache();
    const tmp = dest + '.part';
    const get = (url, redirects = 0) => {
      https.get(url, { headers: { 'user-agent': 'entrenador-ajedrez' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects < 5) {
          res.resume();
          return get(new URL(res.headers.location, url).toString(), redirects + 1);
        }
        if (res.statusCode !== 200) { res.resume(); return reject(new Error(`La descarga respondió ${res.statusCode}`)); }
        const total = Number(res.headers['content-length'] || 0);
        let done = 0;
        const out = fs.createWriteStream(tmp);
        res.on('data', (c) => { done += c.length; sender.send('puzzles:progress', { phase: 'download', done, total }); });
        res.pipe(out);
        out.on('finish', () => out.close(() => { fs.renameSync(tmp, dest); resolve(dest); }));
        out.on('error', reject);
      }).on('error', reject);
    };
    get(PUZZLE_URL);
  });
}

// Lee el CSV (o .zst) en streaming y se queda con una muestra repartida por niveles.
async function samplePuzzles(file, sender, { perBand = 1500, minPopularity = 80, minPlays = 300 } = {}) {
  const total = fs.statSync(file).size;
  let read = 0;
  const raw = fs.createReadStream(file);
  raw.on('data', (c) => { read += c.length; });
  const input = file.endsWith('.zst') ? raw.pipe(zlib.createZstdDecompress()) : raw;

  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  const bands = new Map(); // banda de 100 puntos -> problemas
  const seen = new Map();
  let header = null;
  let lines = 0;
  for await (const line of rl) {
    if (!header) { header = line.split(','); continue; }
    lines++;
    if (lines % 50000 === 0) sender.send('puzzles:progress', { phase: 'read', done: read, total, lines });
    const c = line.split(',');
    const rating = Number(c[3]); const popularity = Number(c[5]); const plays = Number(c[6]);
    if (!(popularity >= minPopularity && plays >= minPlays)) continue;
    const band = Math.max(4, Math.min(30, Math.floor(rating / 100)));
    const list = bands.get(band) || [];
    const n = (seen.get(band) || 0) + 1;
    seen.set(band, n);
    const puzzle = { id: c[0], fen: c[1], moves: c[2].split(' '), rating, themes: c[7] ? c[7].split(' ') : [], url: c[8] || '' };
    // Muestreo de reservorio: cada banda conserva una muestra uniforme.
    if (list.length < perBand) list.push(puzzle);
    else { const j = Math.floor(Math.random() * n); if (j < perBand) list[j] = puzzle; }
    bands.set(band, list);
  }
  return [...bands.values()].flat();
}

function setupIpc() {
  ipcMain.handle('puzzles:pick-file', async () => {
    const r = await dialog.showOpenDialog({
      title: 'Elige la base de problemas de Lichess',
      filters: [{ name: 'Problemas de Lichess', extensions: ['zst', 'csv'] }],
      properties: ['openFile'],
    });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('puzzles:cached', () => (fs.existsSync(puzzleCache()) ? puzzleCache() : null));
  ipcMain.handle('puzzles:download', (e) => downloadPuzzles(e.sender));
  ipcMain.handle('puzzles:sample', (e, file, opts) => samplePuzzles(file, e.sender, opts));
  // Descarga de partidas (Lichess y Chess.com) y consultas a las tablas de finales de Lichess.
  ipcMain.handle('net:get', async (_e, url, accept, token) => {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !['lichess.org', 'api.chess.com', 'tablebase.lichess.org', 'explorer.lichess.org'].includes(u.hostname)) return { ok: false, status: 403, text: '' };
    try {
      const headers = { Accept: accept || '*/*', 'User-Agent': `EntrenadorAjedrez/${app.getVersion()} (+https://github.com/yoider00/entrenador-ajedrez)` };
      // La clave personal de Lichess solo se envía al explorador de aperturas.
      if (token && u.hostname === 'explorer.lichess.org') headers.Authorization = `Bearer ${token}`;
      const res = await net.fetch(u.toString(), { headers });
      return { ok: res.ok, status: res.status, text: res.ok ? await res.text() : '' };
    } catch {
      return { ok: false, status: 0, text: '' };
    }
  });
  ipcMain.handle('open-external', (_e, url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); });
  setupBackupIpc();
}

// ───── Copias de seguridad ─────
// El renderizador arma el archivo y lo manda por trozos; aquí solo se abre, escribe y lee en disco,
// siempre en rutas que el usuario eligió en un diálogo (o en la carpeta de copias que eligió).
const BACKUP_EXT = 'ajedrez';
const allowed = new Set(); // rutas de archivo y carpetas autorizadas por el usuario en esta sesión
const writers = new Map();
let writerSeq = 0;
const inAllowed = (p) => { const r = path.resolve(p); return allowed.has(r) || [...allowed].some((d) => r.startsWith(d + path.sep)); };

function setupBackupIpc() {
  ipcMain.handle('backup:save-dialog', async (_e, name) => {
    const r = await dialog.showSaveDialog({ title: 'Guardar copia de seguridad', defaultPath: path.join(app.getPath('documents'), name),
      filters: [{ name: 'Copia del Entrenador de Ajedrez', extensions: [BACKUP_EXT] }] });
    if (r.canceled || !r.filePath) return null;
    allowed.add(path.resolve(r.filePath));
    return r.filePath;
  });
  ipcMain.handle('backup:open-dialog', async () => {
    const r = await dialog.showOpenDialog({ title: 'Restaurar copia de seguridad', properties: ['openFile'],
      filters: [{ name: 'Copia del Entrenador de Ajedrez', extensions: [BACKUP_EXT] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    allowed.add(path.resolve(r.filePaths[0]));
    return { path: r.filePaths[0], size: fs.statSync(r.filePaths[0]).size };
  });
  ipcMain.handle('backup:pick-folder', async () => {
    const r = await dialog.showOpenDialog({ title: 'Carpeta para las copias automáticas', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    allowed.add(path.resolve(r.filePaths[0]));
    return r.filePaths[0];
  });
  // La carpeta de copias automáticas se guarda en la app; al arrancar se vuelve a autorizar si existe.
  ipcMain.handle('backup:allow-folder', (_e, dir) => {
    if (typeof dir !== 'string' || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return false;
    allowed.add(path.resolve(dir));
    return true;
  });
  ipcMain.handle('backup:begin', (_e, file) => {
    if (!inAllowed(file) || !file.endsWith('.' + BACKUP_EXT)) throw new Error('Ruta no autorizada');
    const tmp = file + '.part';
    const id = ++writerSeq;
    writers.set(id, { fd: fs.openSync(tmp, 'w'), tmp, file });
    return id;
  });
  ipcMain.handle('backup:chunk', (_e, id, bytes) => { const w = writers.get(id); fs.writeSync(w.fd, Buffer.from(bytes)); });
  ipcMain.handle('backup:end', (_e, id, ok) => {
    const w = writers.get(id); writers.delete(id);
    fs.closeSync(w.fd);
    if (ok) fs.renameSync(w.tmp, w.file); else fs.rmSync(w.tmp, { force: true });
    return ok ? fs.statSync(w.file).size : 0;
  });
  ipcMain.handle('backup:read', (_e, file, offset, length) => {
    if (!inAllowed(file)) throw new Error('Ruta no autorizada');
    const fd = fs.openSync(file, 'r');
    try { const buf = Buffer.alloc(length); const n = fs.readSync(fd, buf, 0, length, offset); return new Uint8Array(buf.buffer, buf.byteOffset, n); }
    finally { fs.closeSync(fd); }
  });
  // Deja solo las `keep` copias automáticas más recientes de la carpeta.
  ipcMain.handle('backup:prune', (_e, dir, prefix, keep) => {
    if (!inAllowed(dir)) return 0;
    const files = fs.readdirSync(dir).filter((f) => f.startsWith(prefix) && f.endsWith('.' + BACKUP_EXT)).sort().reverse();
    for (const f of files.slice(keep)) fs.rmSync(path.join(dir, f), { force: true });
    return Math.max(0, files.length - keep);
  });
  ipcMain.handle('backup:reveal', (_e, p) => { if (inAllowed(p)) shell.showItemInFolder(p); });
}

app.whenReady().then(() => {
  serveApp();
  setupIpc();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
