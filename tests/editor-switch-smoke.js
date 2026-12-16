// Run: ./node_modules/.bin/electron tests/editor-switch-smoke.js
// Ephemeral Chromium session; screenshots are written to /private/tmp/plainhand-switch-*.png.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');
const root = path.resolve(__dirname, '..');
app.on('window-all-closed', () => {});
const watchdog = setTimeout(() => { console.error('FAIL editor-switch-smoke: 45s timeout'); app.exit(1); }, 45000);
const sample = '# Field notes\n\nA calm place to collect ideas, make decisions, and keep the next step clear.\n\n## Today’s focus\n\n- Review the draft with the team\n- [ ] Send the final reading list\n\n> Good notes leave room to think.\n\n## Reading list\n\nRead **carefully**, then follow the [writing guide](https://example.com/guide).\n\n| Topic | Next step |\n| --- | --- |\n| Research | Compare sources |\n| Design | Refine the details |\n\n## Working example\n\n```js\nconst nextStep = "Keep writing";\n```\n\n## Next week\n\nBring the strongest ideas back to the table.\n';
const exact = '---\ntitle: Field notes\ntags: [work, writing]\n---\n\n<!-- preserve this comment -->\n\n' + sample + '\n';
const js = (win, code) => win.webContents.executeJavaScript(code);
const click = (win, id) => js(win, `document.getElementById(${JSON.stringify(id)}).click()`);
const settle = win => js(win, 'new Promise(resolve => { setTimeout(resolve, 100); requestAnimationFrame(() => requestAnimationFrame(resolve)); })');
async function shortcut(win, key, shift = false, alt = false) {
  return js(win, `(() => { const e = new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, code: ${JSON.stringify('Key' + key.toUpperCase())}, bubbles: true, cancelable: true, shiftKey: ${shift}, altKey: ${alt}, ${process.platform === 'darwin' ? 'metaKey' : 'ctrlKey'}: true }); document.dispatchEvent(e); return e.defaultPrevented; })()`);
}
async function visible(win) {
  return js(win, `(() => { const visible = id => { const e = document.getElementById(id); return !!e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'; }; return { rich: visible('richEditor'), markdown: visible('markdownEditor'), reader: visible('readerContent') }; })()`);
}
async function expectEditor(win, format) {
  await settle(win);
  assert.deepEqual(await visible(win), { rich: format === 'rich', markdown: format === 'markdown', reader: false }, 'Edit should expose exactly the selected editor');
  const control = await js(win, `(() => { const button = elements.toggleFormatButton; return { role: button.getAttribute('role'), checked: button.getAttribute('aria-checked'), labels: ['richLabel', 'markdownLabel'].map(id => { const e = document.getElementById(id); return e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; }) }; })()`);
  assert.equal(control.role, 'switch');
  assert.equal(control.checked, String(format === 'markdown'), 'switch state follows the active editor');
  assert.deepEqual(control.labels, [true, true], 'both format labels remain visible');
}
async function screenshot(win, name) {
  await js(win, `getSelection().removeAllRanges(); ['richEditor', 'markdownEditor', 'readerView'].forEach(id => { document.getElementById(id).scrollTop = 0; });`);
  await settle(win);
  await new Promise(resolve => setTimeout(resolve, 450));
  fs.writeFileSync(`/private/tmp/plainhand-switch-${name}.png`, (await win.webContents.capturePage()).toPNG());
}
async function main() {
  console.log('editor-switch-smoke: waiting for Electron');
  await app.whenReady();
  console.log('editor-switch-smoke: loading renderer');
  const win = new BrowserWindow({ show: false, width: 1280, height: 900, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, partition: 'plainhand-switch-' + process.pid } });
  try {
    await win.loadFile(path.join(root, 'index.html'));
    console.log('editor-switch-smoke: checking editor behavior');
    await js(win, `setDocumentFromMarkdown(${JSON.stringify(exact)});`);
    await click(win, 'viewEditButton');
    let format = (await visible(win)).markdown ? 'markdown' : 'rich';
    await expectEditor(win, format);
    for (const selected of ['markdown', 'rich', 'markdown', 'rich']) {
      await click(win, selected === 'rich' ? 'richLabel' : 'markdownLabel');
      format = selected;
      await expectEditor(win, selected);
      await click(win, selected === 'rich' ? 'richLabel' : 'markdownLabel');
      await expectEditor(win, selected);
      assert.equal(await js(win, 'state.markdown'), exact, 'label selection preserves exact source, including repeated active selection');
    }
    for (let n = 0; n < 6; n++) {
      if (n % 2) assert.equal(await shortcut(win, 'e', true), true, 'format shortcut should be handled');
      else await click(win, 'toggleFormatButton');
      format = format === 'rich' ? 'markdown' : 'rich';
      await expectEditor(win, format);
      assert.equal(await js(win, 'state.markdown'), exact, 'switching without edits must preserve every source byte');
    }
    for (const selected of ['markdown', 'rich']) {
      if (format !== selected) { await click(win, 'toggleFormatButton'); format = selected; }
      await click(win, 'viewReadButton');
      assert.deepEqual(await visible(win), { rich: false, markdown: false, reader: true });
      assert.equal(await js(win, `document.getElementById('readerContent').isContentEditable`), false, 'Reader must not be editable');
      assert.equal(await js(win, `document.querySelector('#readerContent input[type="checkbox"]').disabled`), true);
      await click(win, 'viewEditButton');
      await expectEditor(win, selected);
    }
    // Reader does not overwrite the stored format; reload must restore it.
    await click(win, 'toggleFormatButton'); format = 'markdown';
    await click(win, 'viewReadButton');
    await win.loadFile(path.join(root, 'index.html'));
    assert.deepEqual(await visible(win), { rich: false, markdown: false, reader: true }, 'Reader is the initial view on reload');
    await click(win, 'viewEditButton');
    await expectEditor(win, 'markdown');
    await click(win, 'toggleFormatButton'); format = 'rich';

    // The source guard can choose Markdown without going through the switch.
    await js(win, `setDocumentFromMarkdown(${JSON.stringify(exact)}); elements.richEditor.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: 'X', bubbles: true, cancelable: true }));`);
    assert.equal(await js(win, 'elements.sourceGuard.hidden'), false, 'source-sensitive rich edits show the guard');
    await js(win, `const safeAction = [...elements.sourceGuard.querySelectorAll('button')].find(button => button.textContent.trim() === 'Edit in Markdown'); safeAction.click();`);
    format = 'markdown';
    await expectEditor(win, 'markdown');
    assert.equal(await js(win, 'state.markdown'), exact, 'guard routing preserves source');
    await click(win, 'richLabel'); format = 'rich';
    await expectEditor(win, 'rich');

    const longDocument = Array.from({ length: 80 }, (_, n) => `## Section ${n + 1}\n\nA paragraph of working notes about research, writing, and the next useful action.\n`).join('\n');
    await js(win, `setDocumentFromMarkdown(${JSON.stringify(longDocument)});`);
    await settle(win);
    await js(win, `elements.richEditor.scrollTop = (elements.richEditor.scrollHeight - elements.richEditor.clientHeight) * 0.6;`);
    await settle(win);
    await click(win, 'toggleFormatButton'); format = 'markdown';
    await settle(win);
    const position = await js(win, `elements.markdownEditor.scrollTop / (elements.markdownEditor.scrollHeight - elements.markdownEditor.clientHeight)`);
    assert.ok(Math.abs(position - 0.6) < 0.06, `format switch preserves approximate document position, got ${position}`);
    assert.ok(await js(win, 'Math.abs(elements.markdownHighlight.scrollTop - elements.markdownEditor.scrollTop) <= 1'), 'Markdown highlight tracks scroll after format switch');
    await click(win, 'viewReadButton');
    await settle(win);
    const readerPosition = await js(win, `elements.readerView.scrollTop / (elements.readerView.scrollHeight - elements.readerView.clientHeight)`);
    assert.ok(Math.abs(readerPosition - 0.6) < 0.06, `Reader preserves approximate document position, got ${readerPosition}`);
    await js(win, `window.confirm = () => true; loadDocumentData({ name: 'fresh-notes.md', content: ${JSON.stringify(longDocument)}, kind: 'markdown' });`);
    await settle(win);
    assert.equal(await js(win, 'elements.readerView.scrollTop'), 0, 'opening another file in Reader starts at the top');
    await click(win, 'viewEditButton');
    await settle(win);
    assert.ok(await js(win, 'Math.abs(elements.markdownHighlight.scrollTop - elements.markdownEditor.scrollTop) <= 1'), 'Markdown highlight tracks scroll after Reader return');
    const words = await js(win, `(() => { elements.markdownEditor.textContent = '# Alpha\\n\\nBravo Charlie'; elements.markdownEditor.dispatchEvent(new Event('input', { bubbles: true })); return elements.documentStats.textContent; })()`);
    assert.match(words, /^3 words\b/, 'Markdown block boundaries count as word separators');
    const clipboardMarkdown = '# Heading\n\nOne\n\nTwo';
    const pasted = await js(win, `(() => { setDocumentFromMarkdown(''); elements.markdownEditor.focus(); setMarkdownSelection(0, 0); const data = new DataTransfer(); data.setData('text/plain', ${JSON.stringify(clipboardMarkdown)}); const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }); elements.markdownEditor.dispatchEvent(event); return { prevented: event.defaultPrevented, markdown: state.markdown, focused: document.activeElement.id }; })()`);
    assert.equal(pasted.focused, 'markdownEditor');
    assert.equal(pasted.prevented, true, 'plain clipboard paste is handled');
    assert.equal(pasted.markdown, clipboardMarkdown, 'clipboard paste preserves blank lines exactly');
    await click(win, 'toggleFormatButton'); format = 'rich';
    await click(win, 'toggleFormatButton'); format = 'markdown';
    assert.equal(await js(win, 'state.markdown'), clipboardMarkdown, 'pasted Markdown remains exact after formatted/source roundtrip');

    // Actual input events verify changes flow between the active editors and Reader.
    await js(win, `setDocumentFromMarkdown('# Field notes\\n\\nOriginal paragraph.');`);
    if (format !== 'markdown') { await click(win, 'toggleFormatButton'); format = 'markdown'; }
    await js(win, `elements.markdownEditor.textContent = '# Field notes\\n\\nSource revision.'; elements.markdownEditor.dispatchEvent(new Event('input', { bubbles: true }));`);
    await click(win, 'toggleFormatButton'); format = 'rich';
    assert.match(await js(win, 'elements.richEditor.textContent'), /Source revision/);
    await js(win, `elements.richEditor.querySelector('p').textContent = 'Formatted revision.'; elements.richEditor.dispatchEvent(new Event('input', { bubbles: true }));`);
    await click(win, 'toggleFormatButton'); format = 'markdown';
    assert.match(await js(win, 'state.markdown'), /Formatted revision/);
    await click(win, 'viewReadButton');
    assert.match(await js(win, 'elements.readerContent.textContent'), /Formatted revision/);

    // Find follows the visible surface; Replace explicitly exposes Markdown.
    await shortcut(win, 'f');
    assert.equal(await js(win, 'findTarget()'), 'reader');
    await shortcut(win, 'f', false, true);
    await expectEditor(win, 'markdown'); format = 'markdown';
    assert.equal(await js(win, 'findTarget()'), 'markdown');
    await js(win, `elements.findInput.value = 'Formatted'; elements.findInput.dispatchEvent(new Event('input', { bubbles: true })); elements.replaceInput.value = 'Replaced'; elements.replaceOne.click();`);
    assert.match(await js(win, 'state.markdown'), /Replaced revision/);
    await click(win, 'viewReadButton');
    assert.equal(await js(win, 'elements.replaceMain.hidden'), true, 'Reader hides replacement controls');
    assert.equal(await js(win, 'state.replaceOpen'), false, 'Reader exits replacement mode');
    await click(win, 'viewEditButton');
    await click(win, 'findClose');
    await click(win, 'toggleFormatButton'); format = 'rich';
    await shortcut(win, 'f');
    assert.equal(await js(win, 'findTarget()'), 'rich');
    await click(win, 'findClose');

    // An outline jump must focus/select the active editor, never a hidden pane.
    await js(win, `setDocumentFromMarkdown(${JSON.stringify(sample)}); refreshOutline();`);
    for (const selected of ['rich', 'markdown', 'reader']) {
      if (selected === 'reader') await click(win, 'viewReadButton');
      else if (format !== selected) { await click(win, 'toggleFormatButton'); format = selected; }
      const jumped = await js(win, `(() => { refreshOutline(); const button = [...document.querySelectorAll('.outline-item')].find(b => b.textContent.includes('Reading list')); if (!button) throw new Error('Missing outline heading'); button.click(); return { focus: document.activeElement.id, inRich: elements.richEditor.contains(getSelection().anchorNode), selected: getSelection().toString(), heading: document.activeElement.textContent }; })()`);
      if (selected === 'rich') assert.ok(jumped.focus === 'richEditor' || jumped.inRich, 'rich outline jump must target the rich editor');
      if (selected === 'markdown') { assert.equal(jumped.focus, 'markdownEditor'); assert.match(jumped.selected, /Reading list/); }
      if (selected === 'reader') assert.match(jumped.heading, /Reading list/);
    }

    // Realistic content and bounding boxes cover both desktop and narrow layout.
    await new Promise(resolve => setTimeout(resolve, 3200));
    await screenshot(win, 'reader');
    await click(win, 'viewEditButton');
    if (format !== 'rich') { await click(win, 'toggleFormatButton'); format = 'rich'; }
    await screenshot(win, 'rich');
    await click(win, 'toggleFormatButton'); format = 'markdown';
    await screenshot(win, 'markdown');
    for (const width of [1280, 320, 375, 430, 640, 720, 899, 900, 940, 1024]) {
      win.setContentSize(width, 850);
      await settle(win);
      let previousSwitchRect;
      for (const selected of ['markdown', 'rich']) {
        if (format !== selected) { await click(win, 'toggleFormatButton'); format = selected; }
        await expectEditor(win, selected);
        const layout = await js(win, `(() => { const e = elements.${selected === 'rich' ? 'richEditor' : 'markdownEditor'}.getBoundingClientRect(); const t = document.getElementById('toggleFormatButton').getBoundingClientRect(); return { viewport: innerWidth, scroll: document.documentElement.scrollWidth, left: e.left, right: e.right, width: e.width, toggleRight: t.right, toggleWidth: t.width }; })()`);
        assert.ok(layout.scroll <= layout.viewport + 1, `no page overflow at ${width}px: ${JSON.stringify(layout)}`);
        assert.ok(layout.width > 150 && layout.left >= 0 && layout.right <= layout.viewport + 1, `editor fits ${width}px`);
        assert.ok(layout.toggleWidth > 0 && layout.toggleRight <= layout.viewport + 1, 'format control remains reachable');
        const switchRect = await js(win, `(() => { const ids = ['richLabel', 'toggleFormatButton', 'markdownLabel']; const rects = ids.map(id => { const r = document.getElementById(id).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }); return rects; })()`);
        for (const rect of switchRect) assert.ok(rect.left >= 0 && rect.right <= width + 1 && rect.right > rect.left, 'format labels and switch fit the viewport');
        for (let i = 1; i < switchRect.length; i++) assert.ok(switchRect[i - 1].right <= switchRect[i].left + 1, 'format labels and switch do not collide');
        if (previousSwitchRect) switchRect.forEach((rect, i) => { for (const key of ['left', 'right', 'top', 'bottom']) assert.ok(Math.abs(rect[key] - previousSwitchRect[i][key]) <= 1, `format switch position remains stable at ${width}px: ${JSON.stringify({ previousSwitchRect, switchRect })}`); });
        previousSwitchRect = switchRect;

      }
      for (const view of ['reader', 'edit']) {
        await click(win, view === 'reader' ? 'viewReadButton' : 'viewEditButton');
        const collisions = await js(win, `(() => { const selectors = ['.wordmark', '#viewEditButton', '#viewReadButton', '#jumpButton', '#openButton', '#downloadButton', '#themeButton', '#settingsButton']; const items = selectors.map(selector => ({ selector, rect: document.querySelector(selector).getBoundingClientRect() })).filter(x => x.rect.width > 0); const hits = []; for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) { const a = items[i].rect, b = items[j].rect; if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) hits.push([items[i].selector, items[j].selector]); } return hits; })()`);
        assert.deepEqual(collisions, [], `topbar controls do not overlap at ${width}px in ${view}`);
      }
      if (width === 375) await screenshot(win, 'mobile');
    }
  } finally { win.destroy(); }
}
main().then(() => { clearTimeout(watchdog); console.log('PASS editor-switch-smoke'); app.exit(0); }, error => { clearTimeout(watchdog); console.error('FAIL editor-switch-smoke', error?.stack || error); app.exit(1); });
