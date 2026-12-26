// Run: ./node_modules/.bin/electron tests/rich-format-smoke.js
// Real clicks and keys in the rich text editor. Each case checks the Markdown that gets saved.
const assert = require('node:assert/strict');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');
const root = path.resolve(__dirname, '..');
app.on('window-all-closed', () => {});
const watchdog = setTimeout(() => { console.error('FAIL rich-format-smoke: 60s timeout'); app.exit(1); }, 60000);

const js = (win, code) => win.webContents.executeJavaScript(code);
const cdp = (win, method, params) => win.webContents.debugger.sendCommand(method, params);
const settle = (win) => js(win, 'new Promise((resolve) => setTimeout(resolve, 30))');

async function press(win, key) {
  const code = { Enter: 13, Escape: 27, ArrowDown: 40, Tab: 9 }[key];
  const text = key === 'Enter' ? '\r' : undefined;
  await cdp(win, 'Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: code, text });
  await cdp(win, 'Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: code });
}

async function click(win, selector) {
  const point = await js(win, `(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e?.getClientRects().length) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  assert.ok(point, `${selector} should be on screen`);
  for (const type of ['mousePressed', 'mouseReleased']) await cdp(win, 'Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
}

// '=text' types, '#h2' picks a paragraph style, '+rule' picks from More formatting,
// '@quote' presses a toolbar tool, '!#id' clicks an element. Anything else is a key.
async function perform(win, step) {
  const value = step.slice(1);
  if (step[0] === '=') await cdp(win, 'Input.insertText', { text: value });
  else if (step[0] === '#' || step[0] === '+') {
    await click(win, step[0] === '#' ? '#blockStyleButton' : '#moreFormatButton');
    await click(win, `${step[0] === '#' ? '#blockStyleMenu' : '#moreFormatMenu'} [data-id="${value}"]`);
  } else if (step[0] === '@') await click(win, `.format-tool[data-command="${value}"]`);
  else if (step[0] === '!') await click(win, value);
  else await press(win, step);
}

// name, starting Markdown, block and characters to select ('end' puts the caret last), steps, saved Markdown
const TABLE = '| a | b |\n| --- | --- |\n| c | d |';
const CASES = [
  ['heading on an empty page', '', null, ['#h2', '=Trip notes'], '## Trip notes'],
  ['menu choice keeps the same heading', '## one', ['h2', 'end'], ['#h2'], '## one'],
  ['heading back to paragraph', '## one', ['h2', 'end'], ['#paragraph'], 'one'],
  ['heading in a quote', '> one', ['blockquote p', 'end'], ['#h3'], '> ### one'],
  ['heading from the middle of a list', '- a\n- b\n- c', ['li:nth-child(2)', 'end'], ['#h2'], '- a\n\n## b\n\n- c'],
  ['heading from a task', '- [ ] a', ['li', 'end'], ['#h2'], '## a'],
  ['bullets from a heading', '## a\n\nb', ['h2', 'end'], ['@insertUnorderedList'], '- a\n\nb'],
  ['bullets, Enter, more bullets', '- a', ['li', 'end'], ['Enter', '=b'], '- a\n- b'],
  ['bullets, Enter twice leaves', '- a', ['li', 'end'], ['Enter', 'Enter', '=x'], '- a\n\nx'],
  ['task list on an empty page', '', null, ['@taskList', '=one', 'Enter', '=two'], '- [ ] one\n- [ ] two'],
  ['task list, Enter twice leaves', '- [ ] one', ['li', 'end'], ['Enter', 'Enter', '=x'], '- [ ] one\n\nx'],
  ['numbered list', 'one', ['p', 'end'], ['@insertOrderedList', 'Enter', '=two'], '1. one\n2. two'],
  ['quote on, then off', 'one\n\ntwo', ['p', 'end'], ['@quote', '@quote'], 'one\n\ntwo'],
  ['quote, Enter twice leaves', '> a\n\nz', ['blockquote p', 'end'], ['Enter', 'Enter', '=x'], '> a\n\nx\n\nz'],
  ['code block on an empty page', '', null, ['+fencedCode', '=let a', 'Enter', '=let b'], '```\nlet a\nlet b\n```'],
  ['code block, arrow down leaves', 'intro', ['p', 'end'], ['Enter', '+fencedCode', '=x = 1', 'ArrowDown', '=after'], 'intro\n\n```\nx = 1\n```\n\nafter'],
  ['code block back to text', '```\na\nb\n```\n\nz', ['pre code', 0, 0], ['+fencedCode'], 'a  \nb\n\nz'],
  ['divider', 'one', ['p', 'end'], ['+rule', '=x'], 'one\n\n---\n\nx'],
  ['inline code at the start', 'one two', ['p', 0, 3], ['@code'], '`one` two'],
  ['inline code at the end', 'one two', ['p', 4, 7], ['@code'], 'one `two`'],
  ['inline code off', '`one` two', ['code', 0, 0], ['@code'], 'one two'],
  ['bold in a heading', '# one two', ['h1', 0, 3], ['@bold'], '# **one** two'],
  ['bold in a heading off', '# **one** two', ['strong', 0, 0], ['@bold'], '# one two'],
  ['strikethrough from More', 'one two six', ['p', 4, 7], ['+strike'], 'one ~~two~~ six'],
  ['link with nothing selected', 'see x', ['p', 'end'], ['@link', '=my site', 'Tab', '=example.com', 'Enter', '= ok'], 'see x[my site](https://example.com) ok'],
  ['link on a selection', 'one two', ['p', 0, 3], ['@link', '=https://a.b', 'Enter'], '[one](https://a.b) two'],
  ['link removed', 'a [bc](https://x.y) d', ['a', 0, 0], ['@link', '!#linkRemove'], 'a bc d'],
  ['headings are blocked in a table', TABLE, ['td', 'end'], ['#h1', 'Escape'], TABLE],
];

async function main() {
  await app.whenReady();
  const win = new BrowserWindow({ show: false, width: 1280, height: 900, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, partition: 'plainhand-format-' + process.pid } });
  try {
    await win.loadFile(path.join(root, 'index.html'));
    win.webContents.debugger.attach('1.3');
    await cdp(win, 'Emulation.setFocusEmulationEnabled', { enabled: true });
    await js(win, "if (state.view === 'reader') closeReader();");
    for (const [name, markdown, at, steps, expected] of CASES) {
      await js(win, `(() => {
        if (activeFormat() !== 'rich') setEditFormat('rich');
        hideSourceGuard();
        setDocumentFromMarkdown(${JSON.stringify(markdown)});
        elements.richEditor.focus();
        const at = ${JSON.stringify(at)};
        const selection = getSelection();
        if (!at) { selection.collapse(elements.richEditor, 0); return; }
        const node = elements.richEditor.querySelector(at[0]);
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        let text = walker.nextNode();
        if (at[1] === 'end') { for (let next = text; next; next = walker.nextNode()) text = next; selection.collapse(text, text.length); }
        else selection.setBaseAndExtent(text, at[1], text, at[2]);
      })()`);
      for (const step of steps) { await perform(win, step); await settle(win); }
      const result = await js(win, '({ markdown: state.markdown, warned: !elements.sourceGuard.hidden, stable: canonicalMarkdown(state.markdown) === richHtmlToMarkdown() })');
      assert.equal(result.warned, false, `${name}: the edit should be kept, got ${JSON.stringify(result.markdown)}`);
      assert.equal(result.markdown, expected, name);
      assert.ok(result.stable, `${name}: the page should match its saved Markdown`);
      for (let n = 0; n < 30 && await js(win, 'state.markdown') !== markdown; n += 1) { win.webContents.undo(); await settle(win); }
      assert.equal(await js(win, 'state.markdown'), markdown, `${name}: undo should return to the start`);
    }

    // The menus say where the caret is and why a tool can't be used.
    await js(win, `setDocumentFromMarkdown('## Plan\\n\\n' + ${JSON.stringify(TABLE)}); elements.richEditor.focus(); getSelection().collapse(elements.richEditor.querySelector('h2').firstChild, 1);`);
    await settle(win);
    assert.equal(await js(win, "elements.blockStyleButton.getAttribute('aria-label')"), 'Paragraph style: Heading 2');
    await js(win, 'elements.blockStyleButton.focus()');
    await press(win, 'Enter');
    await settle(win);
    assert.equal(await js(win, 'document.activeElement.dataset.id'), 'h2', 'the menu opens on the current style');
    await press(win, 'Escape');
    assert.equal(await js(win, 'document.activeElement.id'), 'blockStyleButton', 'Escape returns to the button');
    await js(win, "elements.richEditor.focus(); getSelection().collapse(elements.richEditor.querySelector('td').firstChild, 1);");
    await settle(win);
    assert.equal(await js(win, `document.querySelector('.format-tool[data-command="quote"]').getAttribute('aria-disabled')`), 'true');
    await click(win, '#moreFormatButton');
    assert.match(await js(win, 'elements.moreFormatMenu.textContent'), /Not available inside a table/);
    await press(win, 'Escape');

    // At every width the row fits, and each tool is in the row or in More, never both.
    for (const width of [1440, 1280, 1024, 900, 768, 640, 390, 375, 320]) {
      win.setContentSize(width, 800);
      await cdp(win, 'Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await js(win, 'new Promise((resolve) => setTimeout(resolve, 350))');
      const row = await js(win, `(() => { const bar = document.querySelector('.format-toolbar'); return { extra: bar.scrollWidth - bar.clientWidth, page: document.documentElement.scrollWidth - innerWidth, tools: [...bar.querySelectorAll('[data-command]')].filter((tool) => tool.getClientRects().length).map((tool) => TOOLBAR_COMMAND_IDS[tool.dataset.command]) }; })()`);
      assert.ok(row.extra <= 0 && row.page <= 0, `the toolbar fits at ${width}px: ${JSON.stringify(row)}`);
      await click(win, '#moreFormatButton');
      const menu = await js(win, "[...elements.moreFormatMenu.querySelectorAll('[data-id]')].map((item) => item.dataset.id)");
      const every = ['blockquote', 'bold', 'bulletList', 'code', 'fencedCode', 'italic', 'link', 'orderedList', 'rule', 'strike', 'taskList', 'underline'];
      assert.deepEqual([...row.tools, ...menu].sort(), every, `every tool is offered once at ${width}px`);
      await press(win, 'Escape');
    }
  } finally { win.destroy(); }
}

main().then(() => { clearTimeout(watchdog); console.log('PASS rich-format-smoke'); app.exit(0); }, (error) => { clearTimeout(watchdog); console.error('FAIL rich-format-smoke', error?.stack || error); app.exit(1); });
