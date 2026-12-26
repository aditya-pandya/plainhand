// Run: ./node_modules/.bin/electron tests/undo-smoke.js
// Undo must stay inside the text that is open. The browser's undo steps outlive a rebuilt pane, so
// going back too far used to add paragraphs from the previous document, or a second copy of one.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'plainhand-undo-'));
app.setPath('userData', profile);
app.on('window-all-closed', () => {});

async function main() {
  await app.whenReady();
  const win = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  const js = (code) => win.webContents.executeJavaScript(code);
  const settled = () => js('new Promise((resolve) => setTimeout(resolve, 20))');
  const step = async (command, times) => {
    const seen = [];
    for (let count = 0; count < times; count += 1) {
      win.webContents[command]();
      await settled();
      seen.push(await js('state.markdown'));
    }
    return seen;
  };
  const open = (markdown, mode = 'rich') => js(`(() => {
    ${markdown === null ? '' : `setDocumentFromMarkdown(${JSON.stringify(markdown)});`}
    if (activeFormat() !== '${mode}') setEditFormat('${mode}', { explicit: false });
    if ('${mode}' === 'markdown') {
      elements.markdownEditor.focus();
      setMarkdownSelection(getMarkdownEditorText().length, getMarkdownEditorText().length);
    } else {
      elements.richEditor.focus();
      getSelection().selectAllChildren(elements.richEditor.lastElementChild);
      getSelection().collapseToEnd();
    }
  })()`);
  const run = (id, pane = 'rich') => js(`runEditorCommand('${id}', { pane: '${pane}' })`);
  const fresh = async () => {
    await win.loadFile(path.join(__dirname, '..', 'index.html'));
    win.focus();
  };
  try {
    await fresh();
    for (const command of ['h2', 'fencedCode', 'bulletList']) {
      await open('one');
      await run(command);
      await open('two');
      const seen = [...await step('undo', 3), ...await step('redo', 3)];
      assert.deepEqual(new Set(seen), new Set(['two']), `${command} in one document must not reach the next`);
    }

    // What was done in the new document can still be undone and redone, past its start and back.
    await fresh();
    await open('one');
    await run('h2');
    await open('two');
    await win.webContents.insertText('!');
    await run('h3');
    assert.equal((await step('undo', 4)).at(-1), 'two');
    assert.equal(await js('elements.richEditor.innerHTML'), '<p>two</p>');
    assert.equal((await step('redo', 4)).at(-1), '### two!');
    await win.webContents.insertText('?');
    assert.equal(await js('state.markdown'), '### two!?');

    // An edit made in the same instant as opening a document can be undone too. The colors for code
    // replace its text right after it opens.
    await fresh();
    await js('loadHighlightAssets().then(() => 0)');
    const instant = await js(`(() => {
      const source = '---\\n\\n~~~\\nkarma\\nlemon\\n\\n\\n~~~';
      setDocumentFromMarkdown(source);
      elements.richEditor.focus();
      const text = elements.richEditor.querySelector('code').firstChild;
      getSelection().setBaseAndExtent(text, 9, text, 12);
      document.execCommand('delete');
      const changed = state.markdown !== source;
      for (let count = 0; count < 5 && state.markdown !== source; count += 1) document.execCommand('undo');
      return [changed, state.markdown === source];
    })()`);
    assert.deepEqual(instant, [true, true], 'undo must bring back what was deleted right after opening');

    // An edit in Markdown rebuilds the rich text.
    await fresh();
    await open('one\n\nend');
    await run('h2');
    await open(null, 'markdown');
    await win.webContents.insertText('X');
    assert.equal(await js('state.markdown'), 'one\n\n## endX');
    await open(null, 'rich');
    for (const markdown of [...await step('undo', 4), ...await step('redo', 4)]) {
      assert.equal(markdown.match(/end/g).length, 1, `"end" should be there once: ${JSON.stringify(markdown)}`);
    }

    // Emptying the page isn't a rebuild, so undo brings everything back.
    await fresh();
    for (const markdown of ['one', 'one\n\n- two', '# one\n\ntwo', '![a](icon.png)\n\ntwo', '- [ ] one\n- [x] two']) {
      await open(markdown);
      await js('getSelection().selectAllChildren(elements.richEditor); document.execCommand("delete"); 0');
      assert.deepEqual(await js('[state.markdown, elements.richEditor.childNodes.length]'), ['', 0]);
      assert.deepEqual([...await step('undo', 1), ...await step('redo', 1), ...await step('undo', 1)], [markdown, '', markdown]);
      await js('getSelection().selectAllChildren(elements.richEditor); document.execCommand("delete"); 0');
      await win.webContents.insertText('x');
      assert.deepEqual(await step('undo', 2), ['', markdown]);
      await js('getSelection().selectAllChildren(elements.richEditor); document.execCommand("delete"); 0');
      await win.webContents.insertText('x');
      await js('getSelection().selectAllChildren(elements.richEditor); document.execCommand("delete"); 0');
      assert.deepEqual(await step('undo', 3), ['x', '', markdown]);
      assert.deepEqual(await step('redo', 3), ['', 'x', '']);
      assert.deepEqual(await step('undo', 3), ['x', '', markdown]);
    }
  } finally {
    win.destroy();
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
}
main().then(() => { console.log('PASS undo-smoke'); app.exit(0); }, (error) => { console.error(error); app.exit(1); });
