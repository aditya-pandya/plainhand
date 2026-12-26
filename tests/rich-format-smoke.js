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
  const modifiers = key.startsWith('Shift+') ? 8 : 0;
  key = key.replace('Shift+', '');
  const code = { Enter: 13, Escape: 27, ArrowDown: 40, Tab: 9, Backspace: 8 }[key];
  const text = key === 'Enter' ? '\r' : undefined;
  await cdp(win, 'Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, modifiers, windowsVirtualKeyCode: code, text });
  await cdp(win, 'Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, modifiers, windowsVirtualKeyCode: code });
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
  // What was already in the document stays as it was written.
  ['task list below a finished task', '- [x] one\n\ntwo', ['p', 0, 0], ['@taskList'], '- [x] one\n- [ ] two'],
  ['an empty finished task is kept', '- [ ] one\n- [x] \n- [ ] two', ['li', 'end'], ['#h2'], '## one\n\n- [x] \n- [ ] two'],
  ['other bullets keep their marker', '+ alpha\n+ beta\n+ gamma', ['li:nth-child(2)', 1, 1], ['#h2'], '+ alpha\n\n## beta\n\n+ gamma'],
  ['other numbers keep their place', '1. alpha\n2. beta\n3. gamma', ['li:nth-child(2)', 1, 1], ['#h2'], '1. alpha\n\n## beta\n\n3. gamma'],
  ['an underlined heading comes back', 'Title\n=====\n\ntext', ['h1', 1, 1], ['#h2'], '## Title\n\ntext', { undo: 1 }],
  ['code blocks refuse images', 'intro ![alt](a.png) tail', ['p', 1, 1], ['+fencedCode'], 'intro ![alt](a.png) tail'],
  ['code blocks refuse links', 'see [docs](https://a.b/c) now', ['p', 1, 1], ['+fencedCode'], 'see [docs](https://a.b/c) now'],
  ['bold off keeps italics and the caret', '# **alpha *beta* end**', ['strong', 2, 2], ['@bold', '=X'], '# alXpha *beta* end'],
  ['a link saved unchanged', '[report](report.xlsx)', ['a', 1, 1], ['@link', 'Enter'], '[report](report.xlsx)'],
  ['a link keeps its title and bold', 'a [**memo** x](file.md "t") b', ['a', 1, 1], ['@link', '=new.md', 'Enter'], 'a [**memo** x](new.md "t") b', { undo: 1 }],
  // Browsers leave hard spaces and empty lines behind, which used to undo the edit.
  ['Enter after a word', 'one two', ['p', 3, 3], ['Enter'], 'one\n\ntwo'],
  ['Enter before a word', 'one two', ['p', 4, 4], ['Enter'], 'one\n\ntwo'],
  ['Enter in a heading', '## one two', ['h2', 4, 4], ['Enter'], '## one\n\n## two'],
  ['a space in a table cell', TABLE, ['td', 'end'], ['= ', '=x'], TABLE.replace('| c |', '| c x |')],
  // A selection over several lines changes each line, and nothing it only touches.
  ['heading on two paragraphs', 'one\n\ntwo\n\nthree', ['p', 0, 'p:nth-child(2)', 3], ['#h2'], '## one\n\n## two\n\nthree'],
  ['heading on two list items', '- one\n- two\n- three', ['li', 0, 'li:nth-child(2)', 3], ['#h2'], '## one\n\n## two\n\n- three'],
  ['paragraph on a heading and text', '# one\n\ntwo', ['h1', 0, 'p', 3], ['#paragraph'], 'one\n\ntwo'],
  ['quote on two paragraphs', 'one\n\ntwo', ['p', 0, 'p:nth-child(2)', 3], ['@quote'], '> one\n> \n> two'],
  ['bullets on a heading and text', '# one\n\ntwo', ['h1', 0, 'p', 3], ['@insertUnorderedList'], '- one\n- two'],
  ['bullets leave a touched heading', '# one\n\ntwo', ['h1', 3, 'p', 3], ['@insertUnorderedList'], '# one\n\n- two'],
  ['tasks below a spaced task list', '- [ ] one\n\n- [x] two\n\nthree', ['#richEditor > p', 0, 0], ['@taskList'], '- [ ] one\n\n- [x] two\n\n- [ ] three'],
  ['tick in a spaced task list', '- [ ] one\n\n- [ ] two', ['p', 'end'], ['!li:nth-child(2) input'], '- [ ] one\n\n- [x] two'],
  ['bold task', '**one** two', ['strong', 1, 1], ['@taskList'], '- [ ] **one** two'],
  ['a divider keeps the selected text', 'one two', ['p', 0, 3], ['+rule'], 'one\n\n---\n\ntwo'],
  ['code leaves the space out', 'one two', ['p', 0, 4], ['@code'], '`one` two'],
  ['code block from a heading', '# one', ['h1', 1, 1], ['+fencedCode'], '```\none\n```'],
  ['heading on two lines of one paragraph', 'one\ntwo', ['p', 0, 3], ['#h2'], '## one\n\ntwo'],
  ['quote leaves a touched list', 'one\n\n- two', ['p', 0, 'li', 0], ['@quote'], '> one\n\n- two'],
  ['a finished task keeps its box without a label', '- [x] done\n- [ ] next', ['li', 1, 5], ['Backspace'], '- [x] \n- [ ] next'],
  ['a list keeps its marker beside another', '- one\n\nX\n\n- two', ['p', 0, 1], ['Backspace', '=Y'], '- one\n\nY\n\n- two'],
  ['a line break in code keeps the words apart', 'One `ab` two', ['code', 1, 1], ['Shift+Enter'], 'One `a`  \n`b` two'],
  ['heading over a picture', 'one\n\n![cat](cat.png) tail\n\nlast', ['p', 0, 'p:nth-child(2)', 5], ['#h2'], '## one\n\n## ![cat](cat.png) tail\n\nlast'],
  ['heading above a nested list', '- a\n- hotel\n    - jolly', ['li:nth-child(2)', 5, 5], ['#h2'], '- a\n\n## hotel\n\n- jolly'],
  ['code with empty last lines becomes text', '```\none\n\n\n```\n\nz', ['pre', 1, 1], ['#paragraph'], 'one\n\nz'],
  ['one of two code blocks becomes text', '```\none\n```\n\n```\ntwo\n```', ['pre:nth-of-type(2)', 1, 1], ['#paragraph'], '```\none\n```\n\ntwo'],
  ['Shift and Enter in code', '```\nab\n```', ['pre', 1, 1], ['Shift+Enter', '=X'], '```\na\nXb\n```'],
  ['heading on the second line inside bold', '**one\n~~two~~**', ['s', 1, 1], ['#h2'], '**one**\n\n## **~~two~~**'],
  ['strikethrough turned off at the end of struck text', 'a ~~gone~~ b', ['s', 4, 4], ['+strike', '=x'], 'a ~~gone~~x b'],
  ['italic turned off inside bold', '***word*** b', ['strong', 4, 4], ['@italic', '=x'], '***word*x** b'],
  ['strikethrough taken off two paragraphs', '~~one *two*~~\n\n~~three~~', ['p', 0, 'p:last-child', 5], ['+strike'], 'one *two*\n\nthree'],
  ['bold taken off two lines keeps the line break', '**one  \n[two](go.md)**', ['strong', 0, 'strong a', 3], ['@bold'], 'one  \n[two](go.md)'],
  ['strikethrough taken off beside an empty link keeps it', '~~a[](go.md)**b**~~', ['strong', 0, 1], ['+strike'], '~~a[](go.md)~~**b**'],
  ['bold in a heading keeps the link', '## See [the plan](plan.md "Plan") now', ['a', 0, 3], ['@bold'], '## See [**the** plan](plan.md "Plan") now'],
  ['a line break after struck text', 'a ~~gone~~ b', ['s', 4, 4], ['Shift+Enter', '=x'], 'a ~~gone~~  \nx b'],
  ['the only label deleted', '- [x] done', ['li', 1, 5], ['Backspace', '=new'], '- [x] new'],
  ['a file that ends in an empty task', '- keep\n- [x] ', ['li', 4, 4], ['=s'], '- keeps\n- [x] '],
  ['heading on an indented line', '**one\n  ~~two~~**', ['s', 1, 1], ['#h2'], '**one**\n\n## **~~two~~**'],
  ['a label deleted before a paragraph', '- [x] done\n\nnext', ['li', 1, 5], ['Backspace', '=new'], '- [x] new\n\nnext'],
  ['an empty finished task before a paragraph', '- [x] \n\nnext', ['p', 4, 4], ['=s'], '- [x] \n\nnexts'],
  ['an empty task between two lists', '- [x] done\n- [ ] \n\n1. first\n\nnext', ['#richEditor > p', 4, 4], ['=s'], '- [x] done\n- [ ] \n\n1. first\n\nnexts'],
  ['an empty task in a quote', '> - [x] \n\nnext', ['#richEditor > p', 4, 4], ['=s'], '> - [x] \n\nnexts'],
  ['a picture is not lost in a code block', '```\nriver\n```\n\ntulip ![alfa](p.png)', ['pre', 3, 'p', 5], ['Backspace'], '```\nriver\n```\n\ntulip ![alfa](p.png)', { message: /can’t hold a link or picture/ }],
];

async function main() {
  await app.whenReady();
  const win = new BrowserWindow({ show: false, width: 1280, height: 900, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, partition: 'plainhand-format-' + process.pid } });
  try {
    await win.loadFile(path.join(root, 'index.html'));
    win.webContents.debugger.attach('1.3');
    await cdp(win, 'Emulation.setFocusEmulationEnabled', { enabled: true });
    await js(win, "if (state.view === 'reader') closeReader();");
    for (const [name, markdown, at, steps, expected, { undo = 30, message = null } = {}] of CASES) {
      await js(win, `(() => {
        if (activeFormat() !== 'rich') setEditFormat('rich');
        hideSourceGuard();
        elements.toast.hidden = true;
        setDocumentFromMarkdown(${JSON.stringify(markdown)});
        elements.richEditor.focus();
        const at = ${JSON.stringify(at)};
        const selection = getSelection();
        if (!at) { selection.collapse(elements.richEditor, 0); return; }
        const node = elements.richEditor.querySelector(at[0]);
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        let text = walker.nextNode();
        if (at[1] === 'end') { for (let next = text; next; next = walker.nextNode()) text = next; selection.collapse(text, text.length); }
        else if (at.length === 4) selection.setBaseAndExtent(text, at[1], document.createTreeWalker(elements.richEditor.querySelector(at[2]), NodeFilter.SHOW_TEXT).nextNode(), at[3]);
        else selection.setBaseAndExtent(text, at[1], text, at[2]);
      })()`);
      for (const step of steps) { await perform(win, step); await settle(win); }
      const result = await js(win, '({ markdown: state.markdown, warned: !elements.sourceGuard.hidden, said: elements.toast.hidden ? "" : elements.toast.textContent, stable: canonicalMarkdown(state.markdown) === richHtmlToMarkdown() })');
      assert.equal(result.warned, false, `${name}: the edit should be kept, got ${JSON.stringify(result.markdown)}`);
      if (message) assert.match(result.said, message, name);
      assert.equal(result.markdown, expected, name);
      assert.ok(result.stable, `${name}: the page should match its saved Markdown`);
      for (let n = 0; n < undo && await js(win, 'state.markdown') !== markdown; n += 1) { win.webContents.undo(); await settle(win); }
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

    // Safari clears the selection when a toolbar button takes the focus. The style still goes where the caret was.
    await js(win, "setDocumentFromMarkdown('one\\n\\n## two'); elements.richEditor.focus(); getSelection().collapse(elements.richEditor.querySelector('h2').firstChild, 1);");
    await settle(win);
    await js(win, 'getSelection().removeAllRanges(); elements.blockStyleButton.focus()');
    await press(win, 'Enter');
    await settle(win);
    assert.equal(await js(win, 'document.activeElement.dataset.id'), 'h2');
    await perform(win, 'ArrowDown');
    await perform(win, 'Enter');
    await settle(win);
    assert.equal(await js(win, 'state.markdown'), 'one\n\n### two');

    // Moving on to something else closes the menu.
    await js(win, 'elements.blockStyleButton.focus()');
    await press(win, 'Enter');
    await js(win, 'openFind()');
    await settle(win);
    assert.equal(await js(win, 'PlainRichFormat.menuOpen()'), false, 'Find closes the menu');
    await js(win, 'closeFind()');

    // What Markdown can't hold is refused with a reason, and nothing is lost.
    const inWord = async (markdown, word, from, to) => {
      await js(win, `setDocumentFromMarkdown(${JSON.stringify(markdown)}); elements.toast.hidden = true; elements.richEditor.focus(); (() => { const walker = document.createTreeWalker(elements.richEditor, NodeFilter.SHOW_TEXT); let node; while ((node = walker.nextNode()) && !node.data.includes(${JSON.stringify(word)})); const at = node.data.indexOf(${JSON.stringify(word)}); getSelection().setBaseAndExtent(node, at + ${from}, node, at + ${to}); })()`);
      await settle(win);
    };
    const said = () => js(win, "elements.toast.hidden ? '' : elements.toast.textContent");
    for (const [markdown, id, from, to, saved, message] of [
      ['Say *~~italic~~* end', 'bold', 0, 2, 'Say *~~italic~~* end', /can’t write that mix/],
      ['Say *~~italic~~* end', 'bold', 0, 6, 'Say *~~**italic**~~* end', null],
      ['Say *italic* end', 'bold', 0, 2, null, null],
      // Turning a style off, also from inside another one or on a line that has nothing else.
      ['Say ~~italic~~ end', 'strike', 0, 6, 'Say italic end', null],
      ['Say ~~italic~~ end', 'strike', 2, 4, 'Say ~~it~~al~~ic~~ end', null],
      ['~~italic~~', 'strike', 0, 6, 'italic', null],
      ['- `italic`', 'code', 0, 6, '- italic', null],
      ['Say ***italic*** end', 'italic', 0, 6, 'Say **italic** end', null],
      ['Say ***italic*** end', 'bold', 0, 2, 'Say *it**alic*** end', null],
      ['Say ***italic*** end', 'bold', 2, 4, 'Say ***italic*** end', /can’t write that mix/],
      ['*See [italic](u.md) now*', 'italic', 0, 6, '*See* [italic](u.md) *now*', null],
      ['## See *[italic](u.md "t")*', 'bold', 0, 6, '## See *[**italic**](u.md "t")*', null],
      ['Say `italic` end', 'bold', 0, 6, 'Say `italic` end', /inside inline code/],
      ['Say `italic  bold` end', 'link', 0, 6, 'Say `italic  bold` end', /link part of this code/],
    ]) {
      await inWord(markdown, 'italic', from, to);
      await js(win, `PlainRichFormat.run('${id}')`);
      await settle(win);
      const now = await js(win, 'state.markdown');
      if (saved === null) assert.notEqual(now, markdown, `${id} works on part of ${markdown}`);
      else assert.equal(now, saved, `${id} on ${markdown}`);
      if (message) assert.match(await said(), message);
      const reads = await js(win, "(() => { const again = document.createElement('div'); again.innerHTML = markdownToHtml(state.markdown); return [again.textContent.trim(), elements.richEditor.textContent.trim()]; })()");
      assert.equal(reads[0], reads[1], 'reads the same when opened again');
    }

    // Deleting from a code block into a link would drop the address, so the edit is taken back.
    const codeThenLink = '```text\nalpha beta\n```\n\nSee [the site](https://a.b/c) now';
    await inWord(codeThenLink, 'alpha', 5, 5);
    await js(win, "getSelection().extend(elements.richEditor.querySelector('a').firstChild, 4)");
    await press(win, 'Backspace');
    await settle(win);
    assert.equal(await js(win, 'state.markdown'), codeThenLink);
    assert.match(await js(win, 'elements.richEditor.innerHTML'), /href="https:\/\/a\.b\/c"/);

    // A link pasted into code becomes plain text.
    await inWord(codeThenLink, 'alpha', 5, 5);
    await js(win, `insertRichContent({ html: '<a href="https://q.r">link</a>', text: 'link' })`);
    await settle(win);
    assert.equal(await js(win, 'state.markdown'), codeThenLink.replace('alpha', 'alphalink'));

    // A paragraph that holds only a non-breaking space stays while the text around it changes.
    await inWord('One\n\n&nbsp;\n\nTwo', 'Two', 3, 3);
    await cdp(win, 'Input.insertText', { text: '!' });
    await settle(win);
    assert.equal(await js(win, 'state.markdown'), 'One\n\n&nbsp;\n\nTwo!');

    // It stays when the text beside it goes, and becomes a picture when one is put there.
    await inWord('&nbsp;\n\nTwo', 'Two', 0, 3);
    await js(win, "document.execCommand('delete')");
    await settle(win);
    assert.equal(await js(win, 'state.markdown'), '&nbsp;');
    await inWord('One\n\n&nbsp;\n\nTwo \ufdd0', 'Two', 0, 3);
    await js(win, "getSelection().selectAllChildren(elements.richEditor.querySelector('p[data-saved-blank]')); document.execCommand('insertHTML', false, '<img src=\"https://q.r/s.png\" alt=\"alfa\">')");
    await settle(win);
    assert.equal(await js(win, 'state.markdown'), 'One\n\n![alfa](https://q.r/s.png)\n\nTwo \ufdd0');

    // Touching pieces share a style only where Markdown can still start and end the ones inside.
    for (const [html, saved] of [
      ['<s>a</s><strong><s>!b</s></strong>', '~~a~~**~~!b~~**'],
      ['<s>a</s><strong><s>b</s></strong>', '~~a**b**~~'],
      ['<strong><s>a!</s></strong><s>b</s>', '**~~a!~~**~~b~~'],
      ['<s>a</s><strong><s><a href="go.md">b</a></s></strong>', null],
      ['<em>it</em><strong><em>alic</em></strong>', '*it**alic***'],
    ]) {
      await js(win, `setDocumentFromMarkdown(''); elements.richEditor.innerHTML = ${JSON.stringify(`<p>${html}</p>`)}; elements.richEditor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }))`);
      await settle(win);
      const now = await js(win, "(() => { const again = document.createElement('div'); again.innerHTML = markdownToHtml(state.markdown); return { markdown: state.markdown, text: again.textContent.trim(), kept: again.querySelectorAll('strong').length }; })()");
      if (saved) assert.equal(now.markdown, saved);
      assert.equal(now.text, html.replace(/<[^>]+>/g, ''), `reads the same: ${now.markdown}`);
      assert.equal(now.kept, html.includes('<strong>') ? 1 : 0);
    }

    // Swapping a link in code for a picture is noticed too, though the number stays the same.
    await inWord('<pre>keep <a href="old.md">old</a></pre>\n\ncut ![alfa](p.png)', 'cut', 0, 3);
    await js(win, `(() => { state.richEditAllowed = true; hideSourceGuard(); const link = elements.richEditor.querySelector('pre a'); const range = document.createRange(); range.selectNode(link); getSelection().removeAllRanges(); getSelection().addRange(range); document.execCommand('insertHTML', false, '<img src="p.png" alt="alfa">'); })()`);
    await settle(win);
    assert.match(await js(win, 'state.markdown'), /<a href="old\.md">old<\/a>/);
    assert.match(await said(), /can’t hold a link/);

    // Code never takes a link, even once the document has been converted to rich text.
    await inWord('```\nriver\n```\n\ntulip', 'tulip', 0, 5);
    await js(win, "PlainRichFormat.run('underline')");
    await settle(win);
    const converted = await js(win, 'state.markdown');
    assert.match(converted, /<u>tulip<\/u>/);
    await js(win, `getSelection().selectAllChildren(elements.richEditor.querySelector('pre code')); document.execCommand('insertHTML', false, '<a href="https://q.r">river</a>')`);
    await settle(win);
    assert.equal(await js(win, 'state.markdown'), converted);
    assert.equal(await js(win, "elements.richEditor.querySelectorAll('pre a').length"), 0);
    assert.match(await said(), /can’t hold a link/);

    // The clipboard can wait for permission. What was opened meanwhile is not replaced, and the caret stays put.
    for (const answer of ['resolve([])', "reject(new Error('denied'))"]) {
      await js(win, `(() => { state.currentFileName = ''; setDocumentFromMarkdown(''); window.realRead = navigator.clipboard.read; navigator.clipboard.read = () => new Promise((resolve, reject) => { window.answer = () => ${answer}; }); navigator.clipboard.readText = async () => 'from the clipboard'; pasteAtCursor(); setDocumentFromMarkdown('opened meanwhile'); elements.richEditor.focus(); getSelection().collapse(elements.richEditor.firstChild.firstChild, 6); answer(); })()`);
      await settle(win);
      assert.equal(await js(win, 'state.markdown'), 'opened meanwhile');
      assert.equal(await js(win, 'getSelection().anchorOffset'), 6);
    }

    // At every width the row fits, and each tool is in the row or in More, never both.
    for (const width of [1440, 1280, 1024, 900, 768, 640, 390, 375, 320]) {
      win.setContentSize(width, 800);
      await cdp(win, 'Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await js(win, 'new Promise((resolve) => setTimeout(resolve, 350))');
      const row = await js(win, `(() => { const bar = document.querySelector('.format-toolbar'); return { extra: bar.scrollWidth - bar.clientWidth, page: document.documentElement.scrollWidth - innerWidth, tools: [...bar.querySelectorAll('[data-command]')].filter((tool) => tool.getClientRects().length).map((tool) => TOOLBAR_COMMAND_IDS[tool.dataset.command]) }; })()`);
      assert.ok(row.extra <= 0 && row.page <= 0, `the toolbar fits at ${width}px: ${JSON.stringify(row)}`);
      await click(win, '#moreFormatButton');
      const menu = await js(win, "[...elements.moreFormatMenu.querySelectorAll('[data-id]')].map((item) => item.dataset.id)");
      const every = ['blockquote', 'bold', 'bulletList', 'code', 'fencedCode', 'image', 'italic', 'link', 'orderedList', 'replaceClipboard', 'rule', 'strike', 'table', 'taskList', 'underline'];
      assert.deepEqual([...row.tools, ...menu].sort(), every, `every tool is offered once at ${width}px`);
      await press(win, 'Escape');
    }
  } finally { win.destroy(); }
}

main().then(() => { clearTimeout(watchdog); console.log('PASS rich-format-smoke'); app.exit(0); }, (error) => { clearTimeout(watchdog); console.error('FAIL rich-format-smoke', error?.stack || error); app.exit(1); });
