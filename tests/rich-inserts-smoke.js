// Run: ./node_modules/.bin/electron tests/rich-inserts-smoke.js
// Marks and addresses that change as they are typed, tables, images, and the Format menu entries for them.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'plainhand-inserts-'));
app.setPath('userData', profile);
app.on('window-all-closed', () => {});

const EMPTY = '|  |  |\n| --- | --- |\n|  |  |\n|  |  |';
const TABLE = '| a | b |\n| :-- | --: |\n| c | END |';

async function main() {
  await app.whenReady();
  const win = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  const js = (code) => win.webContents.executeJavaScript(code);
  const settled = () => js('new Promise((resolve) => setTimeout(resolve, 20))');
  const markdown = () => js('state.markdown');
  const KEYS = { Tab: 9, Enter: 13, Escape: 27, ArrowUp: 38, ArrowDown: 40 };
  const press = async (key, modifiers = 0) => {
    const event = { key, code: key.length === 1 ? `Key${key.toUpperCase()}` : key, modifiers, windowsVirtualKeyCode: KEYS[key] || key.toUpperCase().charCodeAt(0), ...(key === 'Enter' ? { text: '\r' } : {}) };
    for (const type of ['keyDown', 'keyUp']) await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { ...event, type });
    await settled();
  };
  const type = async (text) => {
    for (const letter of text) {
      await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', key: letter, text: letter });
      await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', key: letter });
    }
    await settled();
  };
  const undo = async (command = 'undo') => { win.webContents[command](); await settled(); };
  const open = (text, { mode = 'rich', flavor = 'GFM' } = {}) => js(`(() => {
    if (state.preferences.flavor !== '${flavor}') { state.preferences.flavor = '${flavor}'; configureConverters(); }
    setDocumentFromMarkdown(${JSON.stringify(text)});
    if (activeFormat() !== '${mode}') setEditFormat('${mode}', { explicit: false });
    const root = '${mode}' === 'rich' ? elements.richEditor : elements.markdownEditor;
    root.focus();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode() && !walker.currentNode.data.includes('END'));
    if (walker.currentNode !== root) getSelection().collapse(walker.currentNode, walker.currentNode.data.indexOf('END') + 3);
  })()`);
  // What is on the page has to be what the saved text says.
  const same = async (note) => assert.deepEqual(...await js(`(() => {
    const shape = (root) => Array.from(root.querySelectorAll('h1, h2, h3, h4, h5, h6, li, blockquote, a, img, th, td'), (node) =>
      [node.nodeName, node.getAttribute('href') || node.getAttribute('alt') || '', node.textContent.trim()].join(' '));
    const saved = document.createElement('div');
    saved.innerHTML = markdownToHtml(state.markdown);
    return [shape(elements.richEditor), shape(saved)];
  })()`), note);

  try {
    await win.loadFile(path.join(__dirname, '..', 'index.html'));
    win.webContents.debugger.attach('1.3');

    for (const [mark, wanted] of [['#', '# '], ['######', '###### '], ['-', '- '], ['*', '- '], ['+', '- '], ['1.', '1. '], ['1)', '1. '], ['>', '> ']]) {
      await open('* one\n\nEND\n\nlast __b__');
      await press('Enter');
      await type(`${mark} x`);
      assert.equal(await markdown(), `* one\n\nEND\n\n${wanted}x\n\nlast __b__`, `${mark} on a new line`);
      await same(mark);
      await open('one\n\nEND');
      await press('Enter');
      await type(mark);
      await new Promise((resolve) => setTimeout(resolve, 5));
      await type(' ');
      assert.match(await js('elements.richEditor.lastElementChild.nodeName'), /^(H1|H6|UL|OL|BLOCKQUOTE)$/);
      await undo();
      assert.match(await js('elements.richEditor.lastElementChild.nodeName'), /^(P|DIV)$/, `one undo after ${mark}`);
    }
    // Text can arrive without key presses, all at once. None of it may land somewhere else.
    for (const typed of ['- [ ] x', '# a b', 'http://a.b c d']) {
      await open('one\n\nEND\n\nlast');
      await press('Enter');
      await js(`for (const letter of ${JSON.stringify(typed)}) document.execCommand('insertText', false, letter); 0`);
      await settled();
      assert.equal(await js(`elements.richEditor.innerText.replace(/\\u00a0/g, ' ').replace(/\\n+/g, '\\n')`), `one\nEND\n${typed}\nlast`);
      await same(typed);
    }
    for (const [text, typed] of [['END', ' # x'], ['## END', '- x'], ['- END', '# x'], ['| END |\n| --- |\n| a |', '- x']]) {
      await open(text);
      const before = await js('elements.richEditor.querySelectorAll("h1, li, ul").length');
      await type(typed);
      assert.equal(await js('elements.richEditor.querySelectorAll("h1, li, ul").length'), before, `${typed} in ${text}`);
      await same(text);
    }

    for (const [typed, wanted, href] of [[' http://a.b/c_d x', 'END http://a.b/c_d x', 'http://a.b/c_d'], [' (www.a.bc). x', 'END (www.a.bc). x', 'http://www.a.bc'], [' a_b@c.co, x', 'END a_b@c.co, x', 'mailto:a_b@c.co'],
      [' https://a.co/?a=1&b=2 x', 'END https://a.co/?a=1&b=2 x', 'https://a.co/?a=1&b=2'], [' https://a.co/café x', 'END https://a.co/café x', 'https://a.co/caf%C3%A9']]) {
      await open('END');
      await type(typed);
      assert.equal(await markdown(), wanted);
      assert.equal(await js('elements.richEditor.querySelector("a")?.getAttribute("href")'), href);
      await same(typed);
    }
    await open('END');
    await type(' http://a.b');
    await press('Enter');
    await type('x');
    assert.equal(await markdown(), 'END http://a.b\n\nx');
    // Enter only looks at the line it was pressed in.
    await open('http\\://a.b\n\nEND');
    await js('getSelection().collapse(elements.richEditor.lastElementChild.firstChild, 0); 0');
    await press('Enter');
    await type('x');
    assert.equal(await js('elements.richEditor.querySelectorAll("a").length'), 0);
    assert.match(await markdown(), /^http\\:\/\/a\.b\n/);
    // Something added to a line in a quote stays on that line.
    await open('> aEND');
    await type(' http://a.b x');
    assert.equal(await markdown(), '> aEND http://a.b x');
    const pasteBold = `(() => {
      const data = new DataTransfer();
      data.setData('text/html', '<i>zz</i>');
      elements.richEditor.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    })(); 0`;
    for (const [text, want] of [['> aEND', '> aEND*zz*'], ['> **aEND b**', '> **aEND***zz* **b**']]) {
      await open(text);
      await js(pasteBold);
      assert.equal(await markdown(), want);
    }
    // The next letter goes right behind it, also below another line and before more text.
    for (const lines of ['> one\n> two', '> one  \n> two']) {
      await open(lines);
      await js(`(() => {
        const walker = document.createTreeWalker(elements.richEditor, NodeFilter.SHOW_TEXT);
        while (walker.nextNode() && !walker.currentNode.data.includes('two'));
        getSelection().collapse(walker.currentNode, walker.currentNode.data.indexOf('two') + 1);
      })()`);
      await js(pasteBold);
      await type('x');
      assert.equal(await js('elements.richEditor.textContent.replace(/\\s/g, "")'), 'onetzzxwo');
      assert.equal(await js('elements.richEditor.querySelectorAll("p").length'), 1);
    }
    await open('> aEND');
    await js(`runEditorCommand('link'); elements.linkTextInput.value = 'L'; elements.linkInput.value = 'http://a.b'; submitLinkDialog(); 0`);
    assert.equal(await markdown(), '> aEND[L](http://a.b)');
    // Brackets that someone wrote around an address stay.
    for (const written of ['[http://a.b/c_d](http://a.b/c_d)', '[http://a.b/c_d](<http://a.b/c_d>)', '[http://a.b?a=1&amp;b_d](http://a.b?a=1&b_d)']) {
      await open(`END ${written} two`);
      await js('getSelection().selectAllChildren(elements.richEditor.firstElementChild); runEditorCommand("bold"); 0');
      assert.match(await markdown(), /\]\(http:\/\/a\.b.*_d\)/);
    }
    // A picture described by its own address stays a picture.
    await open('END ![http://a.b/c.png](http://a.b/c.png) two');
    await js('getSelection().selectAllChildren(elements.richEditor.firstElementChild); runEditorCommand("bold"); 0');
    assert.match(await markdown(), /!\[http:\/\/a\.b\/c\.png\]\(http:\/\/a\.b\/c\.png\)/);
    // A very long word must not hold up the page.
    const slow = await js(`(() => {
      setDocumentFromMarkdown('a'.repeat(60000) + 'END');
      elements.richEditor.focus();
      const text = elements.richEditor.querySelector('p').firstChild;
      getSelection().collapse(text, text.data.length);
      const event = new InputEvent('input', { inputType: 'insertText', data: ' ', bubbles: true });
      const start = performance.now();
      text.data += '  ';
      getSelection().collapse(text, text.data.length);
      elements.richEditor.dispatchEvent(event);
      return performance.now() - start;
    })()`);
    assert.ok(slow < 400, `a space after a long word took ${slow} ms`);
    await open('END', { flavor: 'CommonMark' });
    await type(' http://a.b x');
    assert.equal(await js('elements.richEditor.querySelectorAll("a").length'), 0);

    for (const [text, wanted] of [['', EMPTY], ['END', `END\n\n${EMPTY}`], ['one\n\nEND __b__\n\ntwo', `one\n\nEND __b__\n\n${EMPTY}\n\ntwo`]]) {
      await open(text);
      await js('runEditorCommand("table"); 0');
      assert.equal(await markdown(), wanted);
      await undo();
      assert.equal(await markdown(), text);
      await undo('redo');
      assert.equal(await markdown(), wanted);
    }
    await open('');
    await type('http://a.b ');
    await js('runEditorCommand("table"); 0');
    assert.equal(await markdown(), `http://a.b\n\n${EMPTY}`);
    for (const [text, options] of [['END', { flavor: 'CommonMark' }], ['- END'], ['> END'], ['`END`\n\n```\nEND\n```'], [TABLE]]) {
      await open(text, options);
      if (text.includes('```')) await js('getSelection().collapse(elements.richEditor.querySelector("pre code"), 0)');
      await js('runEditorCommand("table"); 0');
      assert.equal(await markdown(), text, `no table in ${text}`);
    }
    await open(TABLE);
    await press('Tab', 8);
    await type('x');
    assert.equal(await markdown(), TABLE.replace('| c |', '| x |'));
    await open(`one\n\n${TABLE}`);
    await press('Tab');
    await type('x');
    assert.match(await markdown(), /\| c \| END \|\n\| x \|  \|$/);
    await undo();
    await undo();
    assert.equal(await markdown(), `one\n\n${TABLE}`);
    for (const keys of [['Escape', 'Tab'], ['Escape', 'Shift', 'Tab']]) {
      await open(TABLE);
      const isBack = keys.includes('Shift');
      await press('Escape');
      if (isBack) await press('Shift', 8);
      await press('Tab', isBack ? 8 : 0);
      assert.equal(await js('elements.richEditor.contains(document.activeElement)'), false, `${keys.join(', ')} leaves the text`);
    }
    for (const text of [TABLE.replace('| a |', '| END |').replace('| c | END |', '| c | d |'), '> END', '```\nEND\n```']) {
      await open(text);
      await press('ArrowUp');
      await type('x');
      assert.equal(await markdown(), `x\n\n${text}`);
    }

    const image = async (address, description) => {
      await js('runEditorCommand("image"); 0');
      await type(address);
      await press('Tab');
      await type(description);
      await press('Enter');
    };
    for (const [address, description, wanted] of [['https://a.b/c.png', 'A cat', '![A cat](https://a.b/c.png)'], ['my cat (1).png', 'a [b]', '![a \\[b\\]](my%20cat%20%281%29.png)'], ['a.co/b.png', '', '![](https://a.co/b.png)'],
      ['icon@2x.png', '', '![](icon@2x.png)'], ['café.png', '', '![](caf%C3%A9.png)'], ['a\u202fPM.png', '', '![](a%E2%80%AFPM.png)'], ['a%20b 100%.png', '', '![](a%20b%20100%25.png)'], ['photo.avif', '', '![](photo.avif)'], ['100%beach.png', '', '![](100%25beach.png)'], ['my%20photo%beach.png', '', '![](my%20photo%25beach.png)'], ['a&copy;.png', '', '![](a%26copy;.png)']]) {
      await open('END two');
      await image(address, description);
      assert.equal(await markdown(), `END${wanted} two`);
      await same(address);
      await undo();
      assert.equal(await markdown(), 'END two');
    }
    await open('END');
    await image('c.png', 'a \\d `e` <f> &amp; "g"');
    await same('marks in a description');
    for (const address of ['', 'javascript:alert(1)', 'data:image/png;base64,AA', 'file:///a.png', '/Users/me/a.png', '//a.b/c.png', 'https://[::1]/a.png', '#a']) {
      await open('END');
      await image(address, '');
      assert.deepEqual(await js('[state.markdown, elements.linkDialog.hidden, elements.linkError.hidden, document.activeElement.id]'), ['END', false, false, 'linkInput'], `no image from ${address}`);
      await press('Escape');
    }
    await open('END');
    await js('runEditorCommand("link"); 0');
    assert.deepEqual(await js('[elements.linkDialogTitle.textContent, elements.linkTextLabel.textContent, elements.linkInsert.textContent, document.activeElement.id]'), ['Link address', 'Text', 'Add link', 'linkTextInput']);
    await press('Escape');

    for (const [mode, id, wanted] of [
      ['rich', 'format-rule', 'END\n\n---'], ['rich', 'format-table', `END\n\n${EMPTY}`],
      ['markdown', 'format-rule', 'END\n\n---\n'], ['markdown', 'format-table', `END\n\n${EMPTY}`], ['markdown', 'format-image', 'END![description](https://)'], ['markdown', 'format-underline', 'END<u>underlined</u>']
    ]) {
      await open('END', { mode });
      await js(`runEditorCommand('${id}'.slice(7)); 0`);
      await settled();
      if (id === 'format-underline') assert.match(await markdown(), /^END<u>.*<\/u>$/);
      else assert.equal((await markdown()).trimEnd(), wanted.trimEnd(), `${id} in ${mode}`);
    }
    for (const mode of ['rich', 'markdown']) {
      await open('END', { mode });
      await js(mode === 'rich' ? 'getSelection().selectAllChildren(elements.richEditor); 0' : 'setMarkdownSelection(0, 3); 0');
      await press('u', process.platform === 'darwin' ? 4 : 2);
      assert.equal(await markdown(), '<u>END</u>', `underline key in ${mode}`);
    }
    await open('END', { mode: 'markdown', flavor: 'CommonMark' });
    await js('runEditorCommand("table"); 0');
    assert.equal(await markdown(), 'END');
  } finally {
    win.destroy();
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
}
main().then(() => { console.log('PASS rich-inserts-smoke'); app.exit(0); }, (error) => { console.error(error); app.exit(1); });
