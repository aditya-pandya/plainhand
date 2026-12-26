// Run: ./node_modules/.bin/electron tests/writing-safety-smoke.js
// Clear all, New, Paste, Save a copy and dropped files, in the browser version.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'plainhand-safety-'));
app.setPath('userData', profile);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  await app.whenReady();
  const win = new BrowserWindow({ show: false, width: 1100, height: 800, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  const run = source => win.webContents.executeJavaScript(source);
  const key = async (keyCode, modifiers = []) => { for (const type of ['keyDown', 'keyUp']) win.webContents.sendInputEvent({ type, keyCode, modifiers }); await pause(60); };
  try {
    await win.loadFile(path.join(__dirname, '..', 'index.html')); await pause(150);
    win.webContents.debugger.attach('1.3');
    await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
    await run(`window.asked = []; window.answer = false; window.confirm = text => { asked.push(text); return answer; };
      window.clip = { text: '', html: '' };
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        read: async () => { if (clip.wait) await clip.wait; if (clip.deny) throw new DOMException('No', 'NotAllowedError');
          return [{ types: clip.html ? ['text/html'] : ['text/plain'], getType: async () => new Blob([clip.html]) }]; },
        readText: async () => clip.text } }); true`);
    const load = text => run(`setDocumentFromMarkdown(${JSON.stringify(text)}); setEditFormat('rich'); true`);
    const caretAfter = word => run(`(() => { elements.richEditor.focus(); const walk = document.createTreeWalker(elements.richEditor, NodeFilter.SHOW_TEXT); let node;
      while ((node = walk.nextNode())) { const at = node.data.indexOf(${JSON.stringify(word)}); if (at >= 0) { getSelection().collapse(node, at + ${word.length}); return true; } } return false; })()`);
    const markdown = () => run('state.markdown');

    // No cursor yet: the end.
    await run(`setDocumentFromMarkdown('Only line'); clip = { text: ' end', html: '' }; elements.pasteButton.click()`); await pause(80);
    assert.equal(await markdown(), 'Only line end');
    // Paste goes in at the cursor, asks nothing, and one undo takes it out.
    await load('First line\n\nSecond line'); await caretAfter('First');
    await run(`clip = { text: ' pasted', html: '' }; elements.pasteButton.click()`); await pause(80);
    assert.equal(await markdown(), 'First pasted line\n\nSecond line');
    assert.deepEqual(await run('asked'), []);
    await run(`document.execCommand('undo')`); await pause(60);
    assert.equal(await markdown(), 'First line\n\nSecond line');
    await caretAfter('Second');
    await run(`clip = { text: '', html: ' <b>bold</b>' }; elements.pasteButton.click()`); await pause(80);
    assert.match(await markdown(), /^First line\n\nSecond \*\*bold\*\* line$/);
    // Typing while the browser asks for permission: nothing lands in the wrong place.
    await caretAfter('First');
    await run(`clip = { text: 'late', html: '' }; clip.wait = new Promise(resolve => { window.allow = resolve; }); elements.pasteButton.click(); setDocumentFromMarkdown('Changed'); allow(); true`); await pause(80);
    assert.equal(await markdown(), 'Changed'); assert.match(await run('elements.toast.textContent'), /text changed/);
    // Refused: the caret stays where it was, ready for the keyboard.
    await load('Keep here'); await caretAfter('Keep');
    await run(`clip = { deny: true }; elements.pasteButton.click()`); await pause(80);
    assert.deepEqual(await run('[getSelection().anchorOffset, document.activeElement.id]'), [4, 'richEditor']);
    // A blank page reads Markdown.
    await load(''); await run(`clip = { text: '# Title', html: '' }; elements.pasteButton.click()`); await pause(80);
    assert.equal(await run(`elements.richEditor.querySelector('h1')?.textContent`), 'Title');

    // Replace is its own action and asks about the clipboard.
    await load('Old text'); await run(`clip = { text: 'New text', html: '' }; elements.moreFormatButton.click(); document.querySelector('[data-id="replaceClipboard"]').click()`); await pause(80);
    assert.equal(await markdown(), 'Old text'); assert.deepEqual(await run('asked.splice(0)'), ['Replace the current document with the clipboard?']);
    await run(`answer = true; elements.moreFormatButton.click(); document.querySelector('[data-id="replaceClipboard"]').click()`); await pause(80);
    assert.equal(await markdown(), 'New text'); await run('asked.length = 0; answer = false; true');

    // New asks about writing that is in no file, even when a draft is saved, and still offers Undo.
    await run('clearNow({ confirmNew: true })'); assert.equal((await run('asked.splice(0)')).length, 1); assert.equal(await markdown(), 'New text');
    await run('answer = true; clearNow({ confirmNew: true })'); assert.equal(await markdown(), '');
    await run('handleClear()'); assert.equal(await markdown(), 'New text');
    await run(`asked.length = 0; loadDocumentData({ name: 'same.md', content: 'Unchanged', kind: 'markdown' }); asked.length = 0; clearNow({ confirmNew: true })`);
    assert.deepEqual(await run('asked'), [], 'an unchanged copy of a file needs no question');

    // Save a copy is on screen whenever a message can mention it.
    assert.equal(await run('elements.saveCopyButton.hidden'), true);
    await run(`window.saves = []; const original = saveMarkdown; saveMarkdown = options => { saves.push(options); }; loadDocumentData({ name: 'notes.md', content: 'A', kind: 'markdown' }); elements.saveCopyButton.click(); saveMarkdown = original; true`);
    assert.equal(await run('elements.saveCopyButton.hidden'), false); assert.deepEqual(await run('saves'), [{ saveAs: true }]);

    // Clear all explains, starts on Cancel, and Escape backs out of the question only.
    const settings = () => run(`({ open: state.settingsOpen, asking: !elements.clearConfirm.hidden, focus: document.activeElement.id, stored: Object.keys(localStorage).length > 0 })`);
    await run(`setPreference('textSize', '18'); openSettings(); true`); await pause(120);
    await run('elements.clearSavedButton.focus(); elements.clearSavedButton.click()');
    assert.deepEqual(await settings(), { open: true, asking: true, focus: 'clearCancelButton', stored: true });
    assert.match(await run('elements.clearConfirmDetail.textContent'), /^Every saved draft.*settings.*can’t be undone\.$/);
    await key('Escape'); assert.deepEqual(await settings(), { open: true, asking: false, focus: 'clearSavedButton', stored: true });
    await run('elements.clearSavedButton.click()'); await run('closeSettings(); openSettings(); true'); await pause(120);
    assert.equal((await settings()).asking, false, 'closing Settings drops the question');
    await run('elements.clearSavedButton.click(); elements.clearConfirmButton.click()'); await pause(150);
    assert.deepEqual(await settings(), { open: true, asking: false, focus: 'clearSavedButton', stored: false });
    assert.equal(await markdown(), 'A'); assert.equal(await run('elements.hintText.textContent'), 'No unsaved changes');
    await run('closeSettings(); true');

    // A dropped file is linked where the browser gives a handle, and copied where it doesn't.
    const drop = handle => run(`openDroppedFile({ files: [new File(['dropped'], 'dropped.md')], items: [{ kind: 'file', getAsFileSystemHandle: ${handle} }] }).then(() => new Promise(resolve => setTimeout(resolve, 80)))`);
    if (await run('Boolean(browserFiles?.supported)')) {
      await drop(`async () => ({ kind: 'file', name: 'dropped.md', getFile: async () => new File(['dropped'], 'dropped.md') })`);
      assert.deepEqual(await run('[state.currentFilePath, Boolean(browserDocument), state.markdown]'), ['dropped.md', true, 'dropped']);
    } else console.log('SKIP linked drop: no file pickers here');
    await drop(`async () => { throw new Error('refused'); }`);
    assert.deepEqual(await run('[state.currentFilePath, Boolean(browserDocument), state.markdown]'), ['', false, 'dropped']);

    // The new controls fit a small phone.
    for (const width of [390, 320]) {
      await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width, height: 700, deviceScaleFactor: 1, mobile: true }); await pause(120);
      await run('openSettings(); askToClearSaved(); true'); await pause(80);
      const fit = await run(`({ page: document.documentElement.scrollWidth - innerWidth, panel: elements.clearConfirm.scrollWidth - elements.clearConfirm.clientWidth, copy: elements.saveCopyButton.getBoundingClientRect().right <= innerWidth })`);
      assert.ok(fit.page <= 0 && fit.panel <= 0 && fit.copy, `fits at ${width}px: ${JSON.stringify(fit)}`);
      await run('closeSettings(); true');
    }
    console.log('Writing safety smoke test passed.');
  } finally { win.destroy(); fs.rmSync(profile, { recursive: true, force: true }); }
}
const watchdog = setTimeout(() => { console.error('Writing safety smoke test timed out'); app.exit(1); }, 60000);
main().then(() => { clearTimeout(watchdog); app.quit(); }).catch(error => { console.error(error); app.exit(1); });
