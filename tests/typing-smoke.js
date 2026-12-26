// Run: ./node_modules/.bin/electron tests/typing-smoke.js
// Types text that means something in Markdown, one character at a time, in the rich text editor.
// Every character must be accepted, and the document must show the same text when it is opened again.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'plainhand-typing-'));
app.setPath('userData', profile);
app.on('window-all-closed', () => {});

const TYPED = [
  '#', '##', '# a', '#hash', '+', '+ a', '1.', '1. a', '10) a', '2026. A year', '-', '- a', '> a', '---', '===', '```', '~~~',
  '<div>', '<b>x</b>', '<b', '<!-- x', 'a < b', 'a<b and c>d', '&amp;', '&copy;', 'AT&T', '[a]: b', '[a](b)', '![a](b)',
  '| a | b |', '|-|-|', ':-:', '\\*', '5 * 3 * 2', 'snake_case_x', '~~x~~', '~x~', '~5 or ~6 km', 'x #', 'C#', '- [ ] x',
  'http://', 'http://a.b/c', 'https://a.b/c_d_e?x=1&y=2#z', 'see (http://a.b/c).', 'http://a.b/c_', 'http://a.b http://c.d_e_',
  '<http://a.b>', '~http://a.b/~c~', 'www.a.bc, ok', 'a_b_c@d.co.', 'a@b.co_', 'x@', 'http://a.b/<id>', '<a href="http://a.b">',
  '\\~~x~~', '|-', '#######'
];
const PLACES = {
  'a new line': ['Title\n=====\n\n* one\n\nEND\n\nlast __b__', '\n'],
  'a heading': ['One\n\n## END\n\nlast', ' '],
  'a list item': ['- one\n- END\n- last', '\n'],
  'a quote': ['> one\n>\n> END\n\nlast', '\n'],
  'a table cell': ['| a | b |\n| --- | --- |\n| x | END |\n\nlast', ' ']
};
// Links that are already in a document stay as they were written when the text around them changes.
const KEPT = [
  'see http://a.b/c_d END', 'see [http://a.b/c](http://a.b/c) END', 'see <http://a.b/c> END', 'see x<http://a.b/c>y END',
  'see http://a.b,[http://c.d](http://c.d) END', 'see [http://a.b/c](http://a.b/c "T") END', 'see **http://a.b/c** END',
  'write a_b@c.co END', 'write x_[a@b.co](mailto:a@b.co) END', '| a | b |\n| --- | --- |\n| x \\| y http://a.b/c_d | END |',
  '[http://a.b/c*d](e) END', '## A heading ##\n\n## About C \\#\n\nEND', 'A &copy; B &amp;copy; a \\<b> c<d ~x~ \\~y\\~ END'
];

async function main() {
  await app.whenReady();
  const win = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  const js = (code) => win.webContents.executeJavaScript(code);
  const type = async (text) => {
    for (const character of text) {
      if (character === '\n') {
        const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
        await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', ...key });
        await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
      } else await win.webContents.debugger.sendCommand('Input.insertText', { text: character });
    }
  };
  const open = (markdown) => js(`(() => {
    setDocumentFromMarkdown(${JSON.stringify(markdown)});
    setEditFormat('rich', { explicit: false });
    elements.richEditor.focus();
    const walker = document.createTreeWalker(elements.richEditor, NodeFilter.SHOW_TEXT);
    while (walker.nextNode() && !walker.currentNode.data.includes('END'));
    getSelection().collapse(walker.currentNode, walker.currentNode.data.indexOf('END') + 3);
  })()`);
  const press = async (key, windowsVirtualKeyCode) => {
    for (const type of ['keyDown', 'keyUp']) await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode });
  };
  // Opens the saved document again and says whether its text, links and formatting are what was on the page.
  const reopen = () => js(`(() => {
    const shape = () => [visibleText(), ...Array.from(elements.richEditor.querySelectorAll('a[href], code, em, strong, s, del, img, th, td'),
      (node) => [node.nodeName, node.getAttribute('href'), node.textContent].join(' ').trim())];
    const typed = shape(), markdown = state.markdown, guard = state.sourceGuardMode;
    setDocumentFromMarkdown(markdown);
    return { typed, reopened: shape(), markdown, guard };
  })()`);
  try {
    await win.loadFile(path.join(__dirname, '..', 'index.html'));
    win.webContents.debugger.attach('1.3');
    await js(`window.visibleText = () => elements.richEditor.innerText.replace(/\\u00a0/g, ' ').replace(/[ \\t]+$/gm, '').replace(/\\n+/g, '\\n').trim(); 0`);
    for (const [place, [markdown, before]] of Object.entries(PLACES)) {
      for (const typed of TYPED) {
        await open(markdown);
        await type(before + typed);
        const result = await reopen();
        assert.equal(result.guard, '', `${JSON.stringify(typed)} in ${place} should be accepted`);
        // At the start of a line these make a heading, a list or a quote. See rich-inserts-smoke.js.
        const shown = place === 'a new line' ? typed.replace(/^(#{1,6}|[-*+>]|1[.)]) /, '') : typed;
        assert.ok(result.typed[0].includes(shown), `${JSON.stringify(typed)} in ${place} should be on the page`);
        assert.deepEqual(result.reopened, result.typed, `${JSON.stringify(typed)} in ${place}, saved as ${JSON.stringify(result.markdown)}`);
      }
    }
    for (const markdown of KEPT) {
      await open(markdown);
      await type('!');
      assert.deepEqual(await js('[state.markdown, state.sourceGuardMode]'), [markdown.replace('END', 'END!'), '']);
    }

    // An edit next to a link, or one that removes it, must not change where anything goes.
    for (const beside of ['[B](http://c.d)', '`B`', '![B](http://c.d/i.png) x']) {
      await open(`http://a.b/c,END ${beside}`);
      await press('Delete', 46);
      const result = await reopen();
      assert.equal(result.guard, '');
      assert.deepEqual(result.reopened, result.typed, `a space deleted before ${beside}, saved as ${result.markdown}`);
    }
    await open('[`a\\@b`](u) http://a.b/x,END [B](z)');
    await press('Delete', 46);
    assert.match(await js('state.markdown'), /^\[`a\\@b`\]\(u\) .*\[B\]\(z\)$/, 'code in a link next to the edit');
    // Between backticks, a table can't show a backslash before a bar.
    await open('| END |\n| --- |\n| `\\|` |');
    await js(`getSelection().collapse(elements.richEditor.querySelector('code').firstChild, 0)`);
    await type('\\');
    const code = await reopen();
    assert.deepEqual([code.guard, code.reopened], ['', code.typed]);
    assert.ok(code.typed.includes('CODE  \\|'));
    await open('| END |\n| --- |\n| \\|`a\\\\\\|b` |');
    await js(`getSelection().collapse(elements.richEditor.querySelector('td').firstChild, 1)`);
    await type('-');
    const beside = await reopen();
    assert.deepEqual([beside.guard, beside.reopened], ['', beside.typed], beside.markdown);
    for (const link of ['[http://a.b/END](http://a.b/END)', '[http://a.b/END](c)']) {
      await open(link);
      await js(`openLinkDialog(richSelectionRange(), elements.richEditor.querySelector('a')); removeLink(); 0`);
      const result = await reopen();
      assert.deepEqual([result.typed, result.reopened], [['http://a.b/END'], ['http://a.b/END']], `${link} without its link, saved as ${result.markdown}`);
    }
    // Pasted and imported pages aren't checked against what they show, so the first spelling has to be right.
    for (const [html, wanted] of [
      ['<p><a href="http://c.d">http://a.b/x](e)</a></p>', ['http://a.b/x](e)', 'A http://c.d http://a.b/x](e)']],
      ['<table><tr><th>A</th><th>B</th></tr><tr><td>|-</td><td>x</td></tr></table>', ['A\tB\n|-\tx', 'TH  A', 'TH  B', 'TD  |-', 'TD  x']],
      ['<table><tr><th>A</th><th>B</th></tr><tr><td><code>a\\|b*c*</code></td><td>KEEP</td></tr></table>', ['A\tB\na\\|b*c*\tKEEP', 'TH  A', 'TH  B', 'TD  a\\|b*c*', 'CODE  a\\|b*c*', 'TD  KEEP']],
      ['<p>~~~abc~~</p>', ['~~~abc~~']],
      ['<p>x~~~a~~~~</p>', ['x~~~a~~~~']]
    ]) {
      await js(`setDocumentFromHtml(${JSON.stringify(html)}, 'page.html'); 0`);
      assert.deepEqual((await reopen()).reopened, wanted);
    }
    // A long run of letters or marks must not hold up the page.
    const slow = await js(`(() => {
      const start = performance.now();
      for (const text of ['[http://' + 'a'.repeat(5000) + ' b](http://c.d)', '~a '.repeat(5000), '~a~' + '\\\\'.repeat(5000) + 'x', '<a'.repeat(5000), '|' + '-'.repeat(5000) + 'x']) setDocumentFromMarkdown(text);
      return performance.now() - start;
    })()`);
    assert.ok(slow < 3000, `long runs took ${slow} ms`);

    // Colors for code arrive a moment after the first document that has any.
    for (const early of ['', 'a']) {
      const late = await js(`(async () => {
        await loadHighlightAssets();
        const ready = hljs;
        let arrive;
        hljs = undefined;
        highlightLoadPromise = new Promise((resolve) => { arrive = resolve; });
        setDocumentFromMarkdown(${JSON.stringify('```js\nconst END = 1\n```')});
        elements.richEditor.focus();
        getSelection().collapse(elements.richEditor.querySelector('code').firstChild, 6);
        if (${JSON.stringify(early)}) document.execCommand('insertText', false, ${JSON.stringify(early)});
        hljs = ready;
        arrive();
        await new Promise((resolve) => setTimeout(resolve, 20));
        document.execCommand('insertText', false, 'b');
        return [state.markdown, elements.richEditor.querySelectorAll('.hljs').length];
      })()`);
      assert.deepEqual(late, [`\`\`\`js\nconst ${early}bEND = 1\n\`\`\``, early ? 0 : 1]);
    }

    // The warning can open while someone types. The next space must not press one of its buttons.
    await open('<!-- note -->\n\nEND');
    await type('a');
    const warned = await js(`[state.sourceGuardMode, document.activeElement.id, state.markdown]`);
    assert.deepEqual(warned, ['warning', 'sourceGuard', '<!-- note -->\n\nEND']);
    const { nodes } = await win.webContents.debugger.sendCommand('Accessibility.getFullAXTree');
    const alert = nodes.find((node) => node.role?.value === 'alert');
    assert.match(alert.name.value, /can’t keep some of this document’s syntax/);
    assert.match(alert.description.value, /Editing here may remove or rewrite/);
    for (const kind of ['keyDown', 'char', 'keyUp']) await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: kind, key: ' ', code: 'Space', text: ' ', windowsVirtualKeyCode: 32 });
    assert.deepEqual(await js(`[state.sourceGuardMode, activeFormat(), state.markdown]`), ['warning', 'rich', '<!-- note -->\n\nEND']);
  } finally {
    win.destroy();
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
}
main().then(() => { console.log('PASS typing-smoke'); app.exit(0); }, (error) => { console.error(error); app.exit(1); });
