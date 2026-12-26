// Run with ./node_modules/.bin/electron tests/native-integration-smoke.js
// Real main/preload/renderer, temporary app profile; mock native pickers and
// Finder side effects so the smoke test cannot touch the user's recent menu.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow, dialog, shell, Menu } = require('electron');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'plainhand-native-smoke-'));
const source = path.join(profile, 'source.md');
const linked = path.join(profile, 'linked.md');
const saved = path.join(profile, 'saved.md');
const pdf = path.join(profile, 'export.pdf');
fs.writeFileSync(source, '# Native smoke test\n\n[Linked file](linked.md)');
fs.writeFileSync(linked, '# Linked');
app.setAppPath(path.resolve(__dirname, '..'));
app.setPath('appData', profile);
app.setPath('userData', profile);
let saveTarget = saved;
let revealed;
const watchdog = setTimeout(() => { console.error('Native integration smoke timed out'); app.exit(1); }, 90000);
const recentPaths = [];
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [source] });
dialog.showSaveDialog = async () => ({ canceled: false, filePath: saveTarget });
app.addRecentDocument = filePath => recentPaths.push(filePath);
app.clearRecentDocuments = () => { recentPaths.length = 0; };
shell.showItemInFolder = filePath => { revealed = filePath; };
require('../electron/main');

async function run() {
  await app.whenReady();
  const win = BrowserWindow.getAllWindows()[0];
  console.log('Native app ready');
  if (win.webContents.isLoading()) await new Promise(resolve => win.webContents.once('did-finish-load', resolve));
  const invoke = source => win.webContents.executeJavaScript(source);
  async function waitFor(predicate, message) {
    for (let index = 0; index < 120; index++) {
      if (await predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    assert.fail(message);
  }
  const bridge = (method, ...args) => invoke(`window.desktopBridge.${method}(...${JSON.stringify(args)})`);
  assert.equal(await invoke('document.getElementById("appVersion").textContent'),
    'Plainhand ' + require('../package.json').version, 'Settings version comes from the packaged app');
  console.log('Native renderer ready');
  const opened = await bridge('openFile');
  console.log('Native open completed');
  assert.equal(opened.content, fs.readFileSync(source, 'utf8'));
  assert.equal(opened.kind, 'markdown');
  assert.ok(opened.recentId);
  assert.deepEqual(await bridge('listRecentFiles'), [{ id: opened.recentId, name: 'source.md' }]);
  assert.deepEqual(await bridge('revealFile'), { revealed: false });
  await bridge('setActiveFile', opened.recentId);
  assert.deepEqual(await bridge('revealFile'), { revealed: true });
  assert.equal(revealed, source);
  assert.equal(win.getRepresentedFilename(), source);
  await assert.rejects(bridge('openRecentFile', source));
  const followed = await bridge('openRelativeFile', { baseFilePath: source, href: 'linked.md' });
  assert.equal(followed.content, '# Linked');
  const reopened = await bridge('openRecentFile', opened.recentId);
  assert.equal(reopened.content, opened.content);
  console.log('Recent/relative reads verified');
  const written = await bridge('saveFile', { content: '# Saved' });
  assert.ok(written.recentId);
  assert.equal(fs.readFileSync(saved, 'utf8'), '# Saved');
  const updated = await bridge('writeFile', { filePath: saved, content: '# Updated', expectedContent: '# Saved' });
  assert.equal(updated.recentId, written.recentId);
  assert.equal(fs.readFileSync(saved, 'utf8'), '# Updated');
  assert.equal(Menu.getApplicationMenu().items[1].submenu.items.find(item => item.label === 'Open Recent').submenu.items[0].label, 'saved.md');
  assert.equal(Menu.getApplicationMenu().items[0].submenu.items.some(item => item.label.includes('Updates')), false);
  console.log('Save and overwrite verified');
  await invoke('window.confirm = () => true; window.__opened = []; desktopBridge.onOpenFile(data => window.__opened.push(data)); true;');
  app.emit('open-file', { preventDefault() {} }, linked);
  for (let index = 0; index < 80; index++) {
    if (await invoke('window.__opened.length')) break;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  assert.equal(await invoke('window.__opened[0]?.recentId'), followed.recentId);
  console.log('Finder open verified');
  saveTarget = pdf;
  await invoke('loadDocumentData(' + JSON.stringify(reopened) + ')');
  await waitFor(() => win.getRepresentedFilename() === source, 'Renderer load should activate the native file');
  assert.deepEqual(await bridge('revealFile'), { revealed: true });
  fs.writeFileSync(source, '# Latest contents from disk');
  await invoke("document.getElementById('openRecentButton').click()");
  await waitFor(() => invoke("document.getElementById('recentDialog')?.open"), 'Recent UI should open');
  await invoke("[...document.querySelectorAll('#recentDialog .recent-item')].find(item => item.textContent === 'source.md').click()");
  await waitFor(() => invoke("state.markdown.includes('Latest contents from disk')"), 'Recent UI should reopen fresh file data');
  assert.deepEqual(await bridge('revealFile'), { revealed: true });
  assert.deepEqual(await bridge('exportPDF', { name: 'source.md', headerFooter: true }), { canceled: false });
  assert.equal(fs.readFileSync(pdf).subarray(0, 5).toString(), '%PDF-');
  await invoke("document.getElementById('openRecentButton').click()");
  await waitFor(() => invoke("document.getElementById('recentDialog')?.open"), 'Recent UI should reopen');
  await invoke("document.querySelector('#recentDialog .is-danger').click()");
  await waitFor(() => invoke("desktopBridge.listRecentFiles().then(files => files.length === 0)"), 'Clear recent UI should empty native recents');
  assert.equal(recentPaths.length, 0);
  await invoke("document.getElementById('recentDialog').close(); openDocument();");
  await waitFor(() => win.getRepresentedFilename() === source, 'Open should reactivate a native file after clear');
  await invoke("clearNow({confirmNew:true});");
  await waitFor(() => !win.getRepresentedFilename(), 'New should clear native represented file');
  // A real file drop keeps its link, so Save writes back to the original.
  const wc = win.webContents;
  wc.debugger.attach('1.3');
  const drop = async (file) => {
    const data = { items: [], files: [file], dragOperationsMask: 1 };
    for (const type of ['dragEnter', 'dragOver', 'drop']) await wc.debugger.sendCommand('Input.dispatchDragEvent', { type, x: 400, y: 400, data });
  };
  await drop(linked);
  await waitFor(() => invoke(`state.currentFilePath === ${JSON.stringify(linked)}`), 'A dropped file should open with its path');
  assert.equal(await invoke('elements.dragOverlay.hidden'), true);
  await invoke("elements.markdownEditor.textContent = '# Linked and edited'; syncFromMarkdown(); saveMarkdown();");
  await waitFor(() => fs.readFileSync(linked, 'utf8') === '# Linked and edited', 'Save should write to the dropped file');
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path.join(profile, 'missing.md')] });
  await invoke('openDocument()');
  assert.equal(await invoke('elements.toast.textContent'), 'Could not open this file');
  dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
  await invoke("elements.toast.textContent = ''; openDocument()");
  assert.equal(await invoke('elements.toast.textContent'), '', 'cancelling is not an error');
  await invoke("clearNow()");
  assert.deepEqual(await bridge('clearRecentFiles'), []);
  assert.deepEqual(await bridge('listRecentFiles'), []);
  await bridge('setActiveFile', null);
  assert.deepEqual(await bridge('revealFile'), { revealed: false });
  console.log('Native main, preload, Finder open/reveal, recent files, PDF and unsigned update isolation passed.');
  clearTimeout(watchdog);
  win.destroy();
  fs.rmSync(profile, { recursive: true, force: true });
  app.exit(0);
}
run().catch(error => { console.error(error); app.exit(1); }).finally(() => fs.rmSync(profile, { recursive: true, force: true }));
