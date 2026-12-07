const { contextBridge, ipcRenderer } = require('electron');

// Minimal, explicit bridge between the note UI and the desktop shell.
contextBridge.exposeInMainWorld('starry', {
  setAlwaysOnTop: (flag) => ipcRenderer.send('set-always-on-top', Boolean(flag)),
  hideWindow: () => ipcRenderer.send('hide-window'),
  quit: () => ipcRenderer.send('quit-app'),
  getStartup: () => ipcRenderer.invoke('get-startup'),
  setStartup: (enabled) => ipcRenderer.invoke('set-startup', Boolean(enabled)),
  onTrayAction: (callback) => {
    const listener = (_e, action) => callback(action);
    ipcRenderer.on('tray-action', listener);
    return () => ipcRenderer.removeListener('tray-action', listener);
  },
  // The window is the note itself: move / resize it from the note's star icon and edges.
  windowDragStart: () => ipcRenderer.send('window-drag-start'),
  windowDragMove: (dx, dy) => ipcRenderer.send('window-drag-move', dx, dy),
  windowResizeMove: (edge, dx, dy) => ipcRenderer.send('window-resize-move', edge, dx, dy),
});
