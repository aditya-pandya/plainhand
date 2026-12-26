// Run: ./node_modules/.bin/electron tests/drafts-smoke.js
// Real windows share one browser profile, as tabs do.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'plainhand-drafts-'));
app.setPath('userData', profile);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const page = path.join(__dirname, '..', 'index.html');

async function main() {
  await app.whenReady();
  app.on('window-all-closed', () => {});
  const open = async () => {
    const win = new BrowserWindow({ show: false, width: 1000, height: 800, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
    await win.loadFile(page); await pause(120);
    win.run = source => win.webContents.executeJavaScript(source);
    win.type = text => win.run(`elements.markdownEditor.textContent = ${JSON.stringify(text)}; syncFromMarkdown();`);
    win.text = () => win.run('state.markdown');
    win.hint = () => win.run('elements.hintText.textContent');
    win.again = async () => { const loaded = new Promise(resolve => win.webContents.once('did-finish-load', resolve)); win.webContents.reload(); await loaded; await pause(120); };
    return win;
  };
  const stored = win => win.run(`Object.keys(localStorage).filter(key => key.startsWith('plainhand.draft.')).map(key => JSON.parse(localStorage.getItem(key)).markdown).sort()`);
  // Another tab's writing reaches this one a moment later.
  const holds = async (win, expected, message) => {
    for (let n = 0; n < 40 && JSON.stringify(await stored(win)) !== JSON.stringify(expected); n += 1) await pause(25);
    assert.deepEqual(await stored(win), expected, message);
  };
  const windows = [];
  try {
    // An earlier version's draft moves over, keeps its place, and leaves nothing behind.
    const first = await open(); windows.push(first);
    await first.run(`localStorage.clear(); sessionStorage.clear();
      localStorage.setItem('inkdown.draftSnapshot', JSON.stringify({ version: 1, positionId: 'old', markdown: 'From the earlier version', name: '', filePath: '', kind: '', lastSavedMarkdown: '', lastDiskContent: '' }));
      localStorage.setItem('inkdown.doc', 'From the earlier version'); localStorage.setItem('inkdown.docMeta', '{"name":""}');`);
    await first.again();
    assert.equal(await first.text(), 'From the earlier version');
    assert.deepEqual(await first.run(`Object.keys(localStorage).filter(key => /^inkdown\\.(doc|docMeta|draftSnapshot)$/.test(key))`), []);

    // Two tabs, two drafts.
    const second = await open(); windows.push(second);
    assert.equal(await second.text(), 'From the earlier version', 'a new tab shows the last draft');
    await second.type('Second tab'); await first.type('First tab');
    await holds(first, ['First tab', 'Second tab'], 'neither tab overwrites the other');
    assert.match(await second.run('elements.toast.textContent'), /separate draft/);
    await first.again(); await second.again();
    assert.deepEqual([await first.text(), await second.text()], ['First tab', 'Second tab'], 'each tab reloads its own');
    await second.type('Second tab, more'); assert.equal((await stored(first)).length, 2, 'a reload carries on with the same draft');

    // Simultaneous writes.
    await Promise.all([first, second].map((win, index) => win.run(`for (let i = 0; i < 60; i += 1) { elements.markdownEditor.textContent = 'tab ${index} edit ' + i; syncFromMarkdown(); }`)));
    await holds(first, ['tab 0 edit 59', 'tab 1 edit 59']);

    // New in one tab, then the way back.
    await second.run('window.confirm = () => true; clearNow({ confirmNew: true });');
    await holds(first, ['tab 0 edit 59']); assert.equal(await first.text(), 'tab 0 edit 59');
    await second.again(); assert.equal(await second.text(), '', 'a blank tab stays blank');
    assert.equal(await second.run('elements.emptyDraftsButton.hidden'), false, 'an empty page offers saved drafts');
    await second.run('elements.emptyDraftsButton.click()'); await pause(150);
    assert.equal(await second.run('document.activeElement.id'), 'savedDraftsHeading');
    const row = () => second.run(`[...document.querySelectorAll('.draft-item')].map(node => ({ text: node.innerText.replace(/\\s+/g, ' '), buttons: [...node.querySelectorAll('button')].map(button => button.getAttribute('aria-label')) }))`);
    let rows = await row(); assert.equal(rows.length, 1); assert.match(rows[0].text, /Already open in another tab/); assert.deepEqual(rows[0].buttons, [], 'a draft in use is not opened or deleted here');
    first.destroy(); await pause(150);
    await second.run('renderSavedDrafts()'); rows = await row(); assert.deepEqual(rows[0].buttons, ['Open tab 0 edit 59', 'Delete tab 0 edit 59']);
    await second.run(`document.querySelector('.draft-item button:last-of-type').click()`); await pause(60);
    await holds(second, []); assert.equal(await second.run(`document.activeElement.textContent`), 'Undo');
    await second.run(`document.activeElement.click()`); await pause(60); await holds(second, ['tab 0 edit 59']);
    await second.run(`document.querySelector('.draft-item button').click()`); await pause(250);
    assert.equal(await second.text(), 'tab 0 edit 59'); assert.equal(await second.run('state.settingsOpen'), false);
    await second.type('carried on'); await holds(second, ['carried on'], 'a closed tab’s draft is continued, not copied');

    // Cleared from another tab: say so, then save again on the next edit.
    const third = await open(); windows.push(third);
    await third.run('clearSavedData()'); await pause(150);
    assert.match(await second.hint(), /^Draft not saved/); assert.equal(await second.run('hasUnpersistedDocument()'), true);
    await holds(second, []);
    await second.type('still here'); await holds(second, ['still here']); assert.doesNotMatch(await second.hint(), /not saved/);
    console.log('Drafts smoke test passed.');
  } finally { windows.forEach(win => { if (!win.isDestroyed()) win.destroy(); }); fs.rmSync(profile, { recursive: true, force: true }); }
}
main().then(() => app.quit()).catch(error => { console.error(error); app.exit(1); });
