// Run: ./node_modules/.bin/electron tests/reader-resume-smoke.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'plainhand-reader-resume-'));
app.setPath('userData', profile);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const markdown = Array.from({ length: 100 }, (_, i) => `## Passage ${i}\n\n${(`Passage ${i} contains recognizable words for reading across different viewport widths. `).repeat(8)}`).join('\n\n');
async function main() {
  await app.whenReady();
  app.on('window-all-closed', () => {});
  const makeWindow = width => new BrowserWindow({ show: false, width, height: 800,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  let win = makeWindow(1100);
  const run = source => win.webContents.executeJavaScript(source);
  const settle = async () => { await run('document.fonts.ready.then(() => true)'); await pause(900); };
  const stored = () => run(`localStorage.getItem('plainhand.draftPosition.' + browserDrafts.id)`);
  const visible = () => run(`(() => {
    const viewport = elements.readerView.getBoundingClientRect();
    const heading = [...elements.readerContent.querySelectorAll('h2')].find(node => node.textContent === 'Passage 50');
    const rect = heading.getBoundingClientRect();
    return rect.top >= viewport.top - 8 && rect.top < viewport.bottom;
  })()`);
  const scroll = async index => {
    await run(`elements.readerContent.querySelectorAll('h2')[${index}].scrollIntoView({block:'start'});`);
  };
  const reload = async () => {
    await run(`window.dispatchEvent(new Event('pagehide'))`);
    const loaded = new Promise(resolve => win.webContents.once('did-finish-load', resolve));
    win.webContents.reload(); await loaded; await settle();
  };
  try {
    await win.loadFile(path.join(__dirname, '..', 'index.html'));
    await run(`window.confirm = () => true; state.preferences.autoSave = true;
      loadDocumentData({name:'long.md',content:${JSON.stringify(markdown)},kind:'markdown'});`);
    await settle(); await scroll(50); await settle();
    assert.equal(await visible(), true, 'known middle passage should be visible before reload');
    await reload();
    assert.equal(await visible(), true, 'reload should resume the same middle passage');
    await run(`window.dispatchEvent(new Event('pagehide'))`);
    win.destroy();
    win = makeWindow(700);
    await win.loadFile(path.join(__dirname, '..', 'index.html'));
    await settle();
    assert.equal(await visible(), true, 'resume should retain the passage after viewport reflow');
    await run(`window.confirm = () => true; loadDocumentData({name:'other.md',content:${JSON.stringify(markdown.replaceAll('Passage', 'Other'))},kind:'markdown'});`);
    await settle();
    assert.equal(await run('elements.readerView.scrollTop'), 0, 'explicitly opening another document starts at top');
    await reload();
    assert.equal(await run('elements.readerView.scrollTop'), 0, 'replacement document must not inherit old position');
    await run('state.preferences.autoSave = false; savePreferences();');
    const before = await stored();
    await scroll(70); await settle();
    await run(`window.dispatchEvent(new Event('pagehide'))`);
    assert.equal(await stored(), before, 'Auto-save off must not update persisted reading position');
    // Simulate the previous release's authoritative snapshot, which had no positionId.
    await run(`window.confirm = () => true; state.preferences.autoSave = true; savePreferences();
      loadDocumentData({name:'legacy.md',content:${JSON.stringify(markdown)},kind:'markdown'});
      const legacy = JSON.parse(localStorage.getItem('plainhand.draft.' + browserDrafts.id));
      delete legacy.positionId; delete legacy.savedAt;
      browserDrafts.clearAll(); sessionStorage.clear();
      localStorage.setItem(STORAGE_KEYS.draftSnapshot, JSON.stringify(legacy));`);
    await reload();
    await scroll(50); await settle();
    assert.equal(await visible(), true, 'legacy draft should be readable at a known passage');
    await reload();
    assert.equal(await visible(), true, 'legacy snapshot should resume without document edits');
    console.log('Reader resume smoke test passed.');
  } finally { win.destroy(); fs.rmSync(profile, { recursive: true, force: true }); }
}
main().then(() => app.quit()).catch(error => { console.error(error); app.exit(1); });
