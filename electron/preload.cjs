const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  pickPuzzleFile: () => ipcRenderer.invoke('puzzles:pick-file'),
  cachedPuzzleFile: () => ipcRenderer.invoke('puzzles:cached'),
  downloadPuzzles: () => ipcRenderer.invoke('puzzles:download'),
  samplePuzzles: (file, opts) => ipcRenderer.invoke('puzzles:sample', file, opts),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  netGet: (url, accept, token) => ipcRenderer.invoke('net:get', url, accept, token),
  backup: {
    saveDialog: (name) => ipcRenderer.invoke('backup:save-dialog', name),
    openDialog: () => ipcRenderer.invoke('backup:open-dialog'),
    pickFolder: () => ipcRenderer.invoke('backup:pick-folder'),
    allowFolder: (dir) => ipcRenderer.invoke('backup:allow-folder', dir),
    begin: (file) => ipcRenderer.invoke('backup:begin', file),
    chunk: (id, bytes) => ipcRenderer.invoke('backup:chunk', id, bytes),
    end: (id, ok) => ipcRenderer.invoke('backup:end', id, ok),
    read: (file, offset, length) => ipcRenderer.invoke('backup:read', file, offset, length),
    prune: (dir, prefix, keep) => ipcRenderer.invoke('backup:prune', dir, prefix, keep),
    reveal: (p) => ipcRenderer.invoke('backup:reveal', p),
  },
  onPuzzleProgress: (cb) => {
    const listener = (_e, p) => cb(p);
    ipcRenderer.on('puzzles:progress', listener);
    return () => ipcRenderer.removeListener('puzzles:progress', listener);
  },
});
