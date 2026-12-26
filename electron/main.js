const path = require('node:path');
const fs = require('node:fs/promises');
const { app, BrowserWindow, Menu, dialog, ipcMain, nativeImage, shell } = require('electron');
const pkg = require('../package.json');
const { RecentFiles, DOCUMENT_EXTENSIONS, isDocumentPath } = require('./recent-files');
const { pdfFilename, pdfOptions } = require('./pdf');
const { configureUpdates } = require('./updates');
const { resolveUserDataPath } = require('./user-data');
const isMac = process.platform === 'darwin';
const ALLOWED_EXTERNAL_PROTOCOLS = new Set(['https:', 'mailto:']);
const ALLOWED_RENDERER_PERMISSIONS = new Set(['clipboard-read']);
const SUPPORTED_DOCUMENT_EXTENSIONS = DOCUMENT_EXTENSIONS;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

let deferredFilePath = null;
let needsUnsavedPrompt = false;
const openedDocumentPaths = new Set();
const writableMarkdownPaths = new Set();
const sessionDocuments = new Map();
let recentFiles;
let activeFilePath = null;
let updates = null;

function confirmDiscardChanges() {
  if (!needsUnsavedPrompt) return true;
  const options = {
    type: 'warning',
    title: 'Unsaved changes',
    message: 'Discard unsaved changes?',
    detail: 'Your edits have not been saved.',
    buttons: ['Cancel', 'Discard Changes'],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  };
  const window = getPrimaryWindow();
  const choice = window ? dialog.showMessageBoxSync(window, options) : dialog.showMessageBoxSync(options);
  if (choice !== 1) return false;
  needsUnsavedPrompt = false;
  return true;
}

function authorizeDocumentPath(filePath) {
  const resolvedPath = path.resolve(filePath);
  const extension = path.extname(resolvedPath).toLowerCase();
  if (!SUPPORTED_DOCUMENT_EXTENSIONS.has(extension)) return;
  openedDocumentPaths.add(resolvedPath);
  if (extension === '.md' || extension === '.markdown') writableMarkdownPaths.add(resolvedPath);
}

function recordDocument(filePath) {
  const resolvedPath = path.resolve(filePath);
  if (!isDocumentPath(resolvedPath)) return undefined;
  authorizeDocumentPath(resolvedPath);
  const recentId = recentFiles.record(resolvedPath);
  sessionDocuments.set(recentId, resolvedPath);
  try {
    if (isMac) app.addRecentDocument(resolvedPath);
    buildMenu();
  } catch {
    console.warn('Could not refresh the recent documents menu');
  }
  return recentId;
}

async function readDocument(filePath) {
  filePath = path.resolve(filePath);
  if (!isDocumentPath(filePath)) throw new Error('Only Markdown, text, and HTML documents can be opened');
  if (!(await fs.stat(filePath)).isFile()) throw new Error('Choose a document file');
  const content = await fs.readFile(filePath, 'utf8');
  const recentId = recordDocument(filePath);
  return { canceled: false, filePath, name: path.basename(filePath), kind: inferDocumentKind(filePath, content), content, recentId };
}

function setActiveFile(recentId) {
  activeFilePath = sessionDocuments.get(recentId) || null;
  if (isMac) getPrimaryWindow()?.setRepresentedFilename(activeFilePath || '');
  return { active: Boolean(activeFilePath) };
}

async function revealActiveFile() {
  const filePath = activeFilePath;
  if (!filePath) return { revealed: false };
  try {
    if (!(await fs.stat(filePath)).isFile() || activeFilePath !== filePath) return { revealed: false };
    shell.showItemInFolder(filePath);
    return { revealed: true };
  } catch {
    return { revealed: false };
  }
}

function clearRecentFiles() {
  const result = recentFiles.clear();
  try {
    if (isMac) app.clearRecentDocuments();
    buildMenu();
  } catch {
    console.warn('Could not refresh the recent documents menu');
  }
  return result;
}

async function openFromSystem(filePath) {
  const win = getPrimaryWindow();
  if (!win || win.webContents.isLoadingMainFrame()) {
    deferredFilePath = filePath;
    if (!win && app.isReady()) createMainWindow();
    return;
  }
  try {
    const document = await readDocument(filePath);
    if (!win.isDestroyed()) {
      win.show();
      win.focus();
      win.webContents.send('open-file', document);
    }
  } catch {
    dialog.showErrorBox('Could not open document', 'The document could not be read. It may have moved or been removed.');
  }
}

function resolveRelativePath(baseFilePath, reference) {
  if (typeof baseFilePath !== 'string' || !openedDocumentPaths.has(path.resolve(baseFilePath))) {
    throw new Error('Open the document in Plainhand before following local links');
  }
  if (typeof reference !== 'string') throw new TypeError('Local link must be text');
  const rawPath = reference.trim().split(/[?#]/, 1)[0];
  let relativePath;
  try {
    relativePath = decodeURIComponent(rawPath);
  } catch {
    throw new Error('Invalid local link');
  }
  if (!relativePath || path.isAbsolute(relativePath) || relativePath.startsWith('\\') ||
      relativePath.includes('\\') || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(relativePath) ||
      relativePath.includes('\0')) {
    throw new Error('Only relative local links are supported');
  }
  return path.resolve(path.dirname(baseFilePath), relativePath);
}

function imageMimeType(filePath, data) {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === '.png' && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (['.jpg', '.jpeg'].includes(extension) && data.length >= 3 && data[0] === 255 && data[1] === 216 && data[2] === 255) return 'image/jpeg';
  if (extension === '.gif' && ['GIF87a', 'GIF89a'].includes(data.toString('ascii', 0, 6))) return 'image/gif';
  if (extension === '.webp' && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  throw new Error('Only PNG, JPEG, GIF, and WebP images are supported');
}

// Saved documents and settings live in the renderer's local storage inside the
// userData folder. Reuse an existing Inkdown folder, then an existing Asterism
// folder, so a rename never orphans saved drafts (see electron/user-data.js).
const legacyUserData = resolveUserDataPath(app.getPath('appData'));
if (legacyUserData) {
  app.setPath('userData', legacyUserData);
}

function getPrimaryWindow() {
  return BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0] || null;
}

function sendMenuAction(action) {
  const targetWindow = getPrimaryWindow();
  if (!targetWindow || targetWindow.isDestroyed()) return;
  targetWindow.webContents.send('menu:action', action);
}

function isAppUrl(url) {
  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== 'file:') return false;

    const appRoot = path.normalize(app.getAppPath());
    const targetPath = path.normalize(decodeURIComponent(parsedUrl.pathname));
    return targetPath === appRoot || targetPath.startsWith(`${appRoot}${path.sep}`);
  } catch {
    return false;
  }
}

function openExternalUrl(url) {
  try {
    const parsedUrl = new URL(url);
    if (!ALLOWED_EXTERNAL_PROTOCOLS.has(parsedUrl.protocol)) return;
    shell.openExternal(parsedUrl.toString()).catch(err => {
      console.error('Failed to open external URL:', err);
    });
  } catch {
    // Ignore malformed URLs from renderer content.
  }
}

function lockDownRendererSession(mainWindow) {
  const rendererSession = mainWindow.webContents.session;
  const allowPermission = webContents =>
    Boolean(webContents && isAppUrl(webContents.getURL()));

  rendererSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(allowPermission(webContents) && ALLOWED_RENDERER_PERMISSIONS.has(permission));
  });

  if (typeof rendererSession.setPermissionCheckHandler === 'function') {
    rendererSession.setPermissionCheckHandler((webContents, permission) =>
      allowPermission(webContents) && ALLOWED_RENDERER_PERMISSIONS.has(permission)
    );
  }

  if (typeof rendererSession.setDevicePermissionHandler === 'function') {
    rendererSession.setDevicePermissionHandler(() => false);
  }
}

function inferDocumentKind(filePath, content) {
  const extension = path.extname(filePath).toLowerCase();
  if (['.md', '.markdown'].includes(extension)) return 'markdown';
  if (['.html', '.htm'].includes(extension)) return 'html';
  if (extension === '.txt') return 'text';
  if (/<(html|body|p|div|h1|h2|blockquote|ul|ol)\b/i.test(content)) return 'html';
  return 'text';
}

function createMainWindow() {
  const mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 720,
    minHeight: 560,
    backgroundColor: '#fdfdfc',
    title: pkg.productName,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 20 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      additionalArguments: [`--plainhand-version=${pkg.version}`],
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true
    }
  });

  mainWindow.on('closed', () => { activeFilePath = null; });
  mainWindow.on('close', event => {
    if (!confirmDiscardChanges()) event.preventDefault();
  });

  lockDownRendererSession(mainWindow);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternalUrl(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const currentUrl = mainWindow.webContents.getURL();
    if (currentUrl && url !== currentUrl) {
      event.preventDefault();
      openExternalUrl(url);
    }
  });

  mainWindow.loadFile(path.join(app.getAppPath(), 'index.html'));

  mainWindow.webContents.on('did-finish-load', async () => {
    if (deferredFilePath) {
      const filePath = deferredFilePath;
      deferredFilePath = null;
      await openFromSystem(filePath);
    }
  });
}

function buildMenu() {
  const template = [
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        ...(updates ? updates.menuItems() : []),
        { type: 'separator' },
        {
          label: 'Settings…',
          accelerator: 'CommandOrControl+,',
          click: () => sendMenuAction('open-settings')
        },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'File',
      submenu: [
        {
          label: 'New',
          accelerator: 'CommandOrControl+N',
          click: () => sendMenuAction('new-document')
        },
        {
          label: 'Open…',
          accelerator: 'CommandOrControl+O',
          click: () => sendMenuAction('open-document')
        },
        {
          label: 'Open Recent',
          submenu: [
            ...recentFiles.list().map(({ id, name }) => ({
              label: name, click: () => {
                const filePath = recentFiles.resolve(id);
                if (filePath) openFromSystem(filePath);
              }
            })),
            ...(recentFiles.list().length ? [{ type: 'separator' }] : []),
            { label: 'Clear Menu', enabled: recentFiles.list().length > 0, click: () => {
              try { clearRecentFiles(); } catch { dialog.showErrorBox('Could not clear recent documents', 'Please try again.'); }
            } }
          ]
        },
        { type: 'separator' },
        {
          label: 'Reveal in Finder',
          click: async () => {
            if (!(await revealActiveFile()).revealed) dialog.showErrorBox('No file to reveal', 'Open or save a document first.');
          }
        },
        {
          label: 'Save',
          accelerator: 'CommandOrControl+S',
          click: () => sendMenuAction('save-output')
        },
        {
          label: 'Save As…',
          accelerator: 'CommandOrControl+Shift+S',
          click: () => sendMenuAction('save-as')
        },
        { type: 'separator' },
        {
          label: 'Print Document…',
          accelerator: 'CommandOrControl+P',
          click: () => sendMenuAction('print-document')
        },
        {
          label: 'Export PDF…',
          accelerator: 'CommandOrControl+Shift+P',
          click: () => sendMenuAction('export-pdf')
        }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'pasteAndMatchStyle' },
        { role: 'delete' },
        { role: 'selectAll' },
        { type: 'separator' },
        {
          label: 'Find',
          submenu: [
            {
              label: 'Find…',
              accelerator: 'CommandOrControl+F',
              click: () => sendMenuAction('find')
            },
            {
              label: 'Find and Replace…',
              accelerator: 'Alt+CommandOrControl+F',
              click: () => sendMenuAction('replace')
            },
            {
              label: 'Find Next',
              accelerator: 'CommandOrControl+G',
              click: () => sendMenuAction('find-next')
            },
            {
              label: 'Find Previous',
              accelerator: 'CommandOrControl+Shift+G',
              click: () => sendMenuAction('find-previous')
            }
          ]
        }
      ]
    },
    {
      label: 'Format',
      submenu: [
        { label: 'Bold', accelerator: 'CommandOrControl+B', click: () => sendMenuAction('format-bold') },
        { label: 'Italic', accelerator: 'CommandOrControl+I', click: () => sendMenuAction('format-italic') },
        { label: 'Insert Link…', accelerator: 'CommandOrControl+K', click: () => sendMenuAction('format-link') },
        { label: 'Inline Code', accelerator: 'CommandOrControl+Alt+C', click: () => sendMenuAction('format-code') },
        { label: 'Code Block', accelerator: 'CommandOrControl+Shift+K', click: () => sendMenuAction('format-fencedCode') },
        { label: 'Strikethrough', accelerator: 'CommandOrControl+Shift+X', click: () => sendMenuAction('format-strike') },
        { type: 'separator' },
        ...Array.from({ length: 6 }, (_, index) => {
          const level = index + 1;
          return {
            label: `Heading ${level}`,
            accelerator: `CommandOrControl+Alt+${level}`,
            click: () => sendMenuAction(`format-h${level}`)
          };
        }),
        { label: 'Paragraph', accelerator: 'CommandOrControl+Alt+0', click: () => sendMenuAction('format-paragraph') },
        { type: 'separator' },
        { label: 'Numbered List', accelerator: 'CommandOrControl+Shift+7', click: () => sendMenuAction('format-orderedList') },
        { label: 'Bulleted List', accelerator: 'CommandOrControl+Shift+8', click: () => sendMenuAction('format-bulletList') },
        { label: 'Task List', accelerator: 'CommandOrControl+Shift+9', click: () => sendMenuAction('format-taskList') },
        { label: 'Blockquote', click: () => sendMenuAction('format-blockquote') },
        { type: 'separator' },
        { label: 'Copy Formatted', click: () => sendMenuAction('copy-formatted') }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        {
          label: 'Jump to Heading…',
          accelerator: 'CommandOrControl+Shift+O',
          click: () => sendMenuAction('jump-heading')
        },
        {
          label: 'Toggle Outline',
          accelerator: 'CommandOrControl+Alt+O',
          click: () => sendMenuAction('toggle-outline')
        },
        {
          label: 'Toggle Reader View',
          accelerator: 'CommandOrControl+E',
          click: () => sendMenuAction('toggle-reader')
        },
        {
          label: 'Switch Rich Text / Markdown',
          accelerator: 'CommandOrControl+Shift+E',
          click: () => sendMenuAction('toggle-format')
        },
        ...(!app.isPackaged ? [
          { type: 'separator' },
          { role: 'toggleDevTools' }
        ] : []),
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Keyboard Shortcuts…',
          accelerator: 'CommandOrControl+/',
          click: () => sendMenuAction('show-shortcuts')
        }
      ]
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        { role: 'front' }
      ]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerIpcHandlers() {
  ipcMain.on('desktop:set-unsaved-state', (event, needsPrompt) => {
    needsUnsavedPrompt = needsPrompt === true;
    if (isMac) getPrimaryWindow()?.setDocumentEdited(needsUnsavedPrompt);
    event.returnValue = true;
  });

  ipcMain.handle('desktop:open-file', async () => {
    const targetWindow = getPrimaryWindow();
    const result = await dialog.showOpenDialog(targetWindow, {
      properties: ['openFile'],
      filters: [
        { name: 'Supported Documents', extensions: ['md', 'markdown', 'html', 'htm', 'txt'] },
        { name: 'Markdown', extensions: ['md', 'markdown'] },
        { name: 'HTML', extensions: ['html', 'htm'] },
        { name: 'Text', extensions: ['txt'] }
      ]
    });

    if (result.canceled || !result.filePaths[0]) {
      return { canceled: true };
    }

    return readDocument(result.filePaths[0]);
  });

  ipcMain.handle('desktop:open-dropped-file', async (event, filePath) => {
    if (!isAppUrl(event.sender.getURL())) throw new Error('No document window');
    if (typeof filePath !== 'string') throw new TypeError('File path must be text');
    return readDocument(filePath);
  });

  ipcMain.handle('desktop:save-file', async (_event, options = {}) => {
    const targetWindow = getPrimaryWindow();
    const result = await dialog.showSaveDialog(targetWindow, {
      defaultPath: options.defaultPath || 'output.txt',
      filters: options.filters || []
    });

    if (result.canceled || !result.filePath) {
      return { canceled: true };
    }

    await fs.writeFile(result.filePath, options.content || '', 'utf8');
    const recentId = recordDocument(result.filePath);
    return { canceled: false, filePath: result.filePath, recentId };
  });

  ipcMain.handle('desktop:write-file', async (_event, options = {}) => {
    const { filePath, content, expectedContent, force = false } = options;
    if (typeof filePath !== 'string' || !writableMarkdownPaths.has(path.resolve(filePath))) {
      throw new Error('The file must be opened or saved in Plainhand first');
    }
    if (typeof content !== 'string') throw new TypeError('File content must be text');
    if (force !== true) {
      if (typeof expectedContent !== 'string') throw new TypeError('Expected file content must be text');
      let diskContent;
      try {
        diskContent = await fs.readFile(filePath, 'utf8');
      } catch (error) {
        if (error?.code === 'ENOENT') return { conflict: true };
        throw error;
      }
      if (diskContent !== expectedContent) return { conflict: true };
    }
    await fs.writeFile(filePath, content, 'utf8');
    const recentId = recordDocument(filePath);
    return { canceled: false, filePath, recentId };
  });

  ipcMain.handle('desktop:open-relative-file', async (_event, { baseFilePath, href } = {}) => {
    const filePath = resolveRelativePath(baseFilePath, href);
    if (!SUPPORTED_DOCUMENT_EXTENSIONS.has(path.extname(filePath).toLowerCase())) {
      throw new Error('Only Markdown, text, and HTML documents can be opened');
    }
    return readDocument(filePath);
  });

  ipcMain.handle('desktop:list-recent-files', () => recentFiles.list());
  ipcMain.handle('desktop:open-recent-file', async (_event, id) => {
    const filePath = recentFiles.resolve(id);
    if (!filePath) throw new Error('This recent document is no longer available');
    return readDocument(filePath);
  });
  ipcMain.handle('desktop:clear-recent-files', () => clearRecentFiles());
  ipcMain.handle('desktop:set-active-file', (_event, id) => setActiveFile(id));
  ipcMain.handle('desktop:reveal-file', () => revealActiveFile());
  ipcMain.handle('desktop:export-pdf', async (event, options = {}) => {
    const targetWindow = BrowserWindow.fromWebContents(event.sender);
    if (!targetWindow || !isAppUrl(event.sender.getURL())) throw new Error('No document window');
    const result = await dialog.showSaveDialog(targetWindow, {
      defaultPath: pdfFilename(options.name),
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }]
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    const data = await event.sender.printToPDF(pdfOptions(options));
    await fs.writeFile(result.filePath, data);
    return { canceled: false };
  });

  ipcMain.handle('desktop:read-relative-image', async (_event, { baseFilePath, src } = {}) => {
    const filePath = resolveRelativePath(baseFilePath, src);
    const info = await fs.stat(filePath);
    if (!info.isFile() || info.size > MAX_IMAGE_BYTES) throw new Error('Image must be a file under 10 MiB');
    const data = await fs.readFile(filePath);
    if (data.length > MAX_IMAGE_BYTES) throw new Error('Image must be under 10 MiB');
    const mimeType = imageMimeType(filePath, data);
    return `data:${mimeType};base64,${data.toString('base64')}`;
  });

  ipcMain.on('desktop:set-app-icon-theme', (_event, dataUrl) => {
    if (!dataUrl || typeof dataUrl !== 'string') return;

    const iconImage = nativeImage.createFromDataURL(dataUrl);
    if (iconImage.isEmpty()) return;

    const targetWindow = getPrimaryWindow();
    if (targetWindow && process.platform !== 'darwin') {
      targetWindow.setIcon(iconImage);
    }

    if (isMac && app.dock) {
      app.dock.setIcon(iconImage);
    }
  });
}

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  if (!app.isReady() || !recentFiles) deferredFilePath = filePath;
  else openFromSystem(filePath);
});

app.on('before-quit', event => {
  if (!confirmDiscardChanges()) event.preventDefault();
});

app.whenReady().then(() => {
  app.setAboutPanelOptions({
    applicationName: pkg.productName,
    applicationVersion: pkg.version,
    version: '',
    copyright: '© 2026 Aditya Pandya • https://aditya.pandya.co/'
  });

  recentFiles = new RecentFiles(path.join(app.getPath('userData'), 'recent-documents.json'));
  updates = configureUpdates({ app, dialog, confirmDiscardChanges, refreshMenu: buildMenu });
  registerIpcHandlers();
  buildMenu();

  // Check for file argument from CLI / Finder
  const fileArg = process.argv.find(arg =>
    !arg.startsWith('-') && /\.(md|markdown|txt|html|htm)$/i.test(arg)
  );
  if (fileArg && !deferredFilePath) {
    deferredFilePath = path.resolve(fileArg);
  }

  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
