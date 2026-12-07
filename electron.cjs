const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, screen } = require('electron');
const fs = require('fs');
const path = require('path');

const APP_NAME = 'Starry Sea Notes';
// Name used up to v1.2. Its data folder is migrated once so existing notes are kept.
const LEGACY_NAME = 'Notes Stary Sea';
// Internal Windows identity (taskbar / "start with Windows" entry). Kept unchanged on purpose:
// changing it would orphan the startup entry users already enabled in older versions.
const APP_ID = 'com.etar.notesstarysea';
const ICON_PATH = path.join(__dirname, 'dist/icon.ico');

// The window is the sticky note itself (note + 10px transparent frame for the star icon).
const DEFAULT_SIZE = { width: 360, height: 400 };
const MIN_SIZE = { width: 260, height: 260 };

// "Khởi động cùng máy" must register a path that still exists after a reboot:
//  - Go launcher passes its own path (STARRY_SEA_NOTES_LAUNCHER; old name still accepted),
//  - electron-builder's "portable" .exe runs from a temp folder that is deleted on exit, but
//    exposes the real .exe location in PORTABLE_EXECUTABLE_FILE.
const LAUNCH_PATH =
  process.env.STARRY_SEA_NOTES_LAUNCHER ||
  process.env.NOTES_STARY_SEA_LAUNCHER ||
  process.env.PORTABLE_EXECUTABLE_FILE ||
  process.execPath;

let win = null;
let tray = null;
let isQuitting = false;
let dragStartBounds = null;

// Give the app its own identity on Windows, so nothing shows up as "Electron"
// (taskbar right-click menu, notification-area settings, notifications...).
app.setName(APP_NAME);
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

// Notes live in localStorage inside the userData folder (%APPDATA%\<app name>). Renaming the app
// would point it at a new, empty folder, so copy the old one over the first time.
function setupDataFolder() {
  const appData = app.getPath('appData');
  const target = path.join(appData, APP_NAME);
  const legacy = path.join(appData, LEGACY_NAME);
  if (!fs.existsSync(target) && fs.existsSync(legacy)) {
    const tmp = target + '.migrating';
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
      fs.cpSync(legacy, tmp, { recursive: true });
      fs.renameSync(tmp, target);
    } catch {
      // Old version still running / files locked: keep using the old folder this time.
      fs.rmSync(tmp, { recursive: true, force: true });
      app.setPath('userData', legacy);
      return;
    }
  }
  app.setPath('userData', target);
}
setupDataFolder();

// Only one instance: launching again just brings the existing note back.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
}

// ---------- window position / size memory ----------
const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');

function loadBounds() {
  const area = screen.getPrimaryDisplay().workArea;
  const fallback = {
    ...DEFAULT_SIZE,
    x: area.x + area.width - DEFAULT_SIZE.width - 20,
    y: area.y + 20,
  };
  try {
    const saved = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    const b = {
      x: Math.round(saved.x),
      y: Math.round(saved.y),
      width: Math.max(MIN_SIZE.width, Math.round(saved.width)),
      height: Math.max(MIN_SIZE.height, Math.round(saved.height)),
    };
    // Only reuse it if the note is still (mostly) on a connected screen.
    const visible = screen.getAllDisplays().some(({ workArea: w }) => {
      const ix = Math.min(b.x + b.width, w.x + w.width) - Math.max(b.x, w.x);
      const iy = Math.min(b.y + b.height, w.y + w.height) - Math.max(b.y, w.y);
      return ix >= 80 && iy >= 60;
    });
    return visible ? b : fallback;
  } catch {
    return fallback;
  }
}

let saveTimer = null;
function saveBounds() {
  if (!win || win.isDestroyed()) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.writeFileSync(stateFile(), JSON.stringify(win.getBounds()));
    } catch {
      // ignore (read-only profile, etc.)
    }
  }, 400);
}

// ---------- window / tray ----------
function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function sendTrayAction(action) {
  if (!win) return;
  showWindow();
  win.webContents.send('tray-action', action);
}

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    {
      label: win && win.isVisible() ? 'Ẩn ghi chú' : 'Hiện ghi chú',
      click: () => (win.isVisible() ? win.hide() : showWindow()),
    },
    { label: 'Phím tắt', click: () => sendTrayAction('help') },
    { label: 'Hello, Etar nè', click: () => sendTrayAction('magic') },
    { type: 'separator' },
    {
      label: 'Thoát',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
}

function refreshTrayMenu() {
  if (tray) tray.setContextMenu(buildTrayMenu());
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(ICON_PATH));
  tray.setToolTip(APP_NAME);
  refreshTrayMenu();
  tray.on('click', () => (win.isVisible() ? win.focus() : showWindow()));
  tray.on('double-click', () => (win.isVisible() ? win.hide() : showWindow()));
}

function createWindow() {
  win = new BrowserWindow({
    ...loadBounds(),
    minWidth: MIN_SIZE.width,
    minHeight: MIN_SIZE.height,
    title: APP_NAME,
    icon: ICON_PATH,
    skipTaskbar: true, // no taskbar button: the app lives only in the system tray (corner icon)
    frame: false, // no title bar: the note is the whole window
    transparent: true, // rounded corners + see-through background modes
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false, // resized from the note's own edges (see window-resize-move)
    maximizable: false,
    fullscreenable: false,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  win.loadFile(path.join(__dirname, 'dist/index.html'));
  win.once('ready-to-show', () => win.show());

  // Closing (Alt+F4) hides the note to the system tray; "Thoát" in the tray menu quits.
  win.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on('show', refreshTrayMenu);
  win.on('hide', refreshTrayMenu);
  win.on('move', saveBounds);
  win.on('resize', saveBounds);
  // Windows shutdown / sign-out: don't block it by hiding to tray instead of closing.
  win.on('session-end', () => {
    isQuitting = true;
  });
}

// ---------- IPC used by the renderer (see preload.cjs) ----------
ipcMain.on('set-always-on-top', (_e, flag) => {
  if (win) win.setAlwaysOnTop(Boolean(flag));
});
ipcMain.on('hide-window', () => {
  if (win) win.hide();
});
ipcMain.on('quit-app', () => {
  isQuitting = true;
  app.quit();
});

ipcMain.on('window-drag-start', () => {
  if (win) dragStartBounds = win.getBounds();
});
ipcMain.on('window-drag-move', (_e, dx, dy) => {
  if (!win || !dragStartBounds) return;
  const b = dragStartBounds;
  win.setBounds({ x: Math.round(b.x + dx), y: Math.round(b.y + dy), width: b.width, height: b.height });
});
ipcMain.on('window-resize-move', (_e, edge, dx, dy) => {
  if (!win || !dragStartBounds) return;
  const b = dragStartBounds;
  let { x, y, width, height } = b;
  if (edge.includes('right')) width = Math.max(MIN_SIZE.width, b.width + dx);
  if (edge.includes('left')) {
    width = Math.max(MIN_SIZE.width, b.width - dx);
    x = b.x + b.width - width;
  }
  if (edge.includes('bottom')) height = Math.max(MIN_SIZE.height, b.height + dy);
  if (edge.includes('top')) {
    height = Math.max(MIN_SIZE.height, b.height - dy);
    y = b.y + b.height - height;
  }
  win.setBounds({ x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) });
});

ipcMain.handle('get-startup', () => {
  if (!app.isPackaged) return false;
  return app.getLoginItemSettings({ path: LAUNCH_PATH }).openAtLogin;
});
ipcMain.handle('set-startup', (_e, enabled) => {
  if (!app.isPackaged) return false;
  app.setLoginItemSettings({ openAtLogin: Boolean(enabled), path: LAUNCH_PATH });
  return app.getLoginItemSettings({ path: LAUNCH_PATH }).openAtLogin;
});

app.whenReady().then(() => {
  if (!gotLock) return; // second copy: it is quitting, don't create a window / tray icon
  // Remove Electron's default menu: its accelerators (Ctrl+R = reload, Ctrl+W = close window)
  // would override the app's own Ctrl+R / Ctrl+W shortcuts.
  Menu.setApplicationMenu(null);
  createWindow();
  createTray();
  app.on('activate', () => showWindow());
});

app.on('before-quit', () => {
  isQuitting = true;
  if (win && !win.isDestroyed()) {
    try {
      fs.writeFileSync(stateFile(), JSON.stringify(win.getBounds()));
    } catch {
      // ignore
    }
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
