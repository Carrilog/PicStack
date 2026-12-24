import {
  app,
  BrowserWindow,
  Menu,
  Tray,
  nativeImage,
  nativeTheme,
  shell,
  ipcMain,
  clipboard,
  dialog,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/src/app.js';
import { getLanAddresses } from '../server/src/utils/network.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');

// Lock canonical macOS app name so overwriting /Applications/PicStack.app on update
// ALWAYS resolves to the exact same persistent user library directory without data loss.
app.setName('PicStack');

const PORT = Number(process.env.PORT || 41600);
const DATA_DIR =
  process.env.PICSTACK_DATA_DIR ||
  path.join(app.getPath('appData'), 'PicStack', 'library');
const WEB_DIST_DIR = path.join(projectRoot, 'web', 'dist');

function getExtensionDir() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'extension');
  }
  return path.join(projectRoot, 'extension');
}

function getTrayIconPath() {
  const candidate = path.join(projectRoot, 'desktop', 'assets', 'trayTemplate.png');
  return candidate;
}

let mainWindow = null;
let tray = null;
let httpServer = null;
let closeDb = null;
let isQuitting = false;
let activePort = PORT;
let currentTheme = 'glass-dark';

const VALID_THEMES = new Set(['glass-dark', 'glass-light', 'classic-dark']);

function getPrefsPath() {
  return path.join(app.getPath('userData'), 'ui-prefs.json');
}

function loadSavedTheme() {
  try {
    const raw = fs.readFileSync(getPrefsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (VALID_THEMES.has(parsed?.uiTheme)) {
      return parsed.uiTheme;
    }
  } catch {
    // default to glass-dark
  }
  return 'glass-dark';
}

function saveThemePref(theme) {
  try {
    const prefsPath = getPrefsPath();
    fs.mkdirSync(path.dirname(prefsPath), { recursive: true });
    fs.writeFileSync(prefsPath, JSON.stringify({ uiTheme: theme }, null, 2), 'utf8');
  } catch {
    // ignore disk preference write failures
  }
}

function syncMenuThemeChecks(theme) {
  const appMenu = Menu.getApplicationMenu();
  if (!appMenu) return;
  for (const t of VALID_THEMES) {
    const item = appMenu.getMenuItemById(`theme-${t}`);
    if (item) item.checked = t === theme;
  }
}

function applyWindowTheme(theme, { persist = true } = {}) {
  const nextTheme = VALID_THEMES.has(theme) ? theme : 'glass-dark';
  currentTheme = nextTheme;
  if (persist) saveThemePref(nextTheme);

  const isMac = process.platform === 'darwin';
  const isGlass = nextTheme !== 'classic-dark';
  nativeTheme.themeSource = nextTheme === 'glass-light' ? 'light' : 'dark';
  syncMenuThemeChecks(nextTheme);

  if (mainWindow && !mainWindow.isDestroyed()) {
    if (isMac) {
      if (isGlass) {
        mainWindow.setBackgroundColor('#00000000');
        mainWindow.setVibrancy('under-window');
        mainWindow.setWindowButtonPosition({ x: 22, y: 20 });
      } else {
        mainWindow.setVibrancy(null);
        mainWindow.setBackgroundColor('#141517');
        mainWindow.setWindowButtonPosition({ x: 14, y: 12 });
      }
    } else {
      mainWindow.setBackgroundColor(
        nextTheme === 'glass-light'
          ? '#eef2f8'
          : nextTheme === 'glass-dark'
            ? '#0b0d12'
            : '#141517'
      );
    }
  }
  return nextTheme;
}

// Prevent multiple instances
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

async function startEmbeddedServer() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const { app: expressApp, close } = createApp({
    dataDir: DATA_DIR,
    webDistDir: WEB_DIST_DIR,
    port: PORT,
  });
  closeDb = close;

  await new Promise((resolveStart, rejectStart) => {
    const srv = expressApp.listen(PORT, '0.0.0.0', () => {
      httpServer = srv;
      activePort = srv.address()?.port || PORT;
      resolveStart();
    });
    srv.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        // Fallback to ephemeral port if 41600 is occupied by an external instance
        const fallbackSrv = expressApp.listen(0, '0.0.0.0', () => {
          httpServer = fallbackSrv;
          activePort = fallbackSrv.address()?.port || PORT;
          resolveStart();
        });
        fallbackSrv.on('error', rejectStart);
      } else {
        rejectStart(err);
      }
    });
  });
}

function createMainWindow() {
  const isMac = process.platform === 'darwin';
  currentTheme = loadSavedTheme();
  const isGlass = currentTheme !== 'classic-dark';
  nativeTheme.themeSource = currentTheme === 'glass-light' ? 'light' : 'dark';

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    show: false,
    title: 'PicStack',
    backgroundColor:
      isMac && isGlass
        ? '#00000000'
        : currentTheme === 'glass-light'
          ? '#eef2f8'
          : currentTheme === 'glass-dark'
            ? '#0b0d12'
            : '#141517',
    vibrancy: isMac && isGlass ? 'under-window' : undefined,
    visualEffectState: isMac ? 'followWindow' : undefined,
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: isMac
      ? isGlass
        ? { x: 22, y: 20 }
        : { x: 14, y: 12 }
      : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  // Open external links (e.g. Xiaohongshu source URLs) in default macOS browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      if (!url.startsWith(`http://127.0.0.1:${activePort}`)) {
        void shell.openExternal(url);
        return { action: 'deny' };
      }
    }
    return { action: 'allow' };
  });

  // On macOS, closing the window keeps PicStack running in the menu bar
  // so the Chrome/Xiaohongshu extension and iPhone LAN sync remain available!
  mainWindow.on('close', (e) => {
    if (isMac && !isQuitting) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  void mainWindow.loadURL(`http://127.0.0.1:${activePort}`);
}

function buildAppMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about', label: '关于 PicStack' },
              { type: 'separator' },
              {
                label: '打开本地图库文件夹',
                click: () => void shell.openPath(DATA_DIR),
              },
              {
                label: '打开 Chrome 扩展目录',
                click: () => void shell.openPath(getExtensionDir()),
              },
              { type: 'separator' },
              { role: 'services', label: '服务' },
              { type: 'separator' },
              { role: 'hide', label: '隐藏 PicStack' },
              { role: 'hideOthers', label: '隐藏其他' },
              { role: 'unhide', label: '全部显示' },
              { type: 'separator' },
              {
                label: '退出 PicStack',
                accelerator: 'Command+Q',
                click: () => {
                  isQuitting = true;
                  app.quit();
                },
              },
            ],
          },
        ]
      : []),
    {
      label: '文件',
      submenu: [
        {
          label: '打开本地图库文件夹',
          accelerator: 'CmdOrCtrl+Shift+L',
          click: () => void shell.openPath(DATA_DIR),
        },
        {
          label: '打开 Chrome 扩展目录',
          click: () => void shell.openPath(getExtensionDir()),
        },
        { type: 'separator' },
        { role: 'close', label: '关闭窗口' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '视图',
      submenu: [
        {
          label: '外观风格',
          submenu: [
            {
              id: 'theme-glass-dark',
              label: '液态玻璃 · 深色',
              type: 'radio',
              checked: currentTheme === 'glass-dark',
              click: () => {
                applyWindowTheme('glass-dark');
                mainWindow?.webContents.send('picstack:set-theme', 'glass-dark');
              },
            },
            {
              id: 'theme-glass-light',
              label: '液态玻璃 · 浅色',
              type: 'radio',
              checked: currentTheme === 'glass-light',
              click: () => {
                applyWindowTheme('glass-light');
                mainWindow?.webContents.send('picstack:set-theme', 'glass-light');
              },
            },
            {
              id: 'theme-classic-dark',
              label: '经典深色',
              type: 'radio',
              checked: currentTheme === 'classic-dark',
              click: () => {
                applyWindowTheme('classic-dark');
                mainWindow?.webContents.send('picstack:set-theme', 'classic-dark');
              },
            },
          ],
        },
        { type: 'separator' },
        { role: 'reload', label: '刷新界面' },
        { role: 'toggleDevTools', label: '开发者工具' },
        { type: 'separator' },
        { role: 'resetZoom', label: '实际大小' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '进入全屏' },
      ],
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        { role: 'zoom', label: '缩放' },
        ...(isMac ? [{ type: 'separator' }, { role: 'front', label: '前置全部窗口' }] : []),
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  try {
    const iconPath = getTrayIconPath();
    if (!fs.existsSync(iconPath)) return;
    const img = nativeImage.createFromPath(iconPath);
    img.setTemplateImage(true);
    tray = new Tray(img);
    tray.setToolTip(`PicStack 叠图 (端口 ${activePort})`);

    const lan = getLanAddresses();
    const lanUrl = lan[0] ? `http://${lan[0].address}:${activePort}` : `http://127.0.0.1:${activePort}`;

    const menu = Menu.buildFromTemplate([
      {
        label: '打开 PicStack 主窗口',
        click: () => {
          if (mainWindow) {
            mainWindow.show();
            mainWindow.focus();
          } else {
            createMainWindow();
          }
        },
      },
      { type: 'separator' },
      {
        label: `复制手机同步地址 (${lanUrl})`,
        click: () => clipboard.writeText(lanUrl),
      },
      {
        label: '打开本地图库文件夹',
        click: () => void shell.openPath(DATA_DIR),
      },
      {
        label: '打开 Chrome 扩展目录',
        click: () => void shell.openPath(getExtensionDir()),
      },
      { type: 'separator' },
      {
        label: '退出 PicStack',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);

    tray.setContextMenu(menu);
    tray.on('double-click', () => {
      if (mainWindow) {
        mainWindow.show();
        mainWindow.focus();
      }
    });
  } catch {
    // Tray optional
  }
}

function registerIpc() {
  ipcMain.handle('picstack:open-data-folder', async () => {
    await shell.openPath(DATA_DIR);
    return { ok: true, path: DATA_DIR };
  });

  ipcMain.handle('picstack:open-extension-folder', async () => {
    const extDir = getExtensionDir();
    await shell.openPath(extDir);
    return { ok: true, path: extDir };
  });

  ipcMain.handle('picstack:get-paths', async () => ({
    dataDir: DATA_DIR,
    extensionDir: getExtensionDir(),
    port: activePort,
    version: app.getVersion(),
  }));

  ipcMain.handle('picstack:set-theme', async (_event, theme) => {
    const applied = applyWindowTheme(theme);
    return { ok: true, theme: applied };
  });
}

app.whenReady().then(async () => {
  try {
    currentTheme = loadSavedTheme();
    await startEmbeddedServer();
    registerIpc();
    buildAppMenu();
    createMainWindow();
    syncMenuThemeChecks(currentTheme);
    createTray();
  } catch (err) {
    dialog.showErrorBox('PicStack 启动失败', err?.stack || String(err));
    app.quit();
  }
});

app.on('activate', () => {
  if (mainWindow) {
    mainWindow.show();
    mainWindow.focus();
  } else {
    createMainWindow();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  try {
    httpServer?.close();
    closeDb?.();
  } catch {
    // ignore
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
