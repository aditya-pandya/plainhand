// Run: ./node_modules/.bin/electron tests/touch-editing-smoke.js
// On a phone the keyboard takes half the screen, and the system puts its Cut and Copy menu over the page.
// The editor must shrink to what is left, and the formatting tools must stay clear of that menu.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'plainhand-touch-'));
app.setPath('userData', profile);
app.on('window-all-closed', () => {});

const LONG = `# Notes\n\n${Array.from({ length: 14 }, (_, i) => `Paragraph ${i + 1} with target${i + 1}x and more words after it.`).join('\n\n')}`;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  await app.whenReady();
  const win = new BrowserWindow({ show: false, width: 360, height: 677, useContentSize: true, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  const js = (code) => win.webContents.executeJavaScript(code);
  const cdp = (method, params) => win.webContents.debugger.sendCommand(method, params);
  const box = (selector) => js(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const tap = async (selector) => {
    const { x, y } = await box(selector);
    await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await pause(250);
  };
  const screen = (height) => cdp('Emulation.setDeviceMetricsOverride', { width: 360, height, deviceScaleFactor: 1, mobile: true });
  const open = async (markdown, word) => {
    await js(`setDocumentFromMarkdown(${JSON.stringify(markdown)}); setEditFormat('rich'); elements.richEditor.focus(); (() => {
      const walker = document.createTreeWalker(elements.richEditor, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const at = walker.currentNode.data.indexOf(${JSON.stringify(word)});
        if (at >= 0) return getSelection().setBaseAndExtent(walker.currentNode, at, walker.currentNode, at + ${word.length});
      }
    })()`);
    await pause(100);
  };
  const now = () => js(`({ markdown: state.markdown, selected: String(getSelection()), menu: PlainRichFormat.menuOpen(), kept: CSS.highlights.has('plainhand-kept') })`);

  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  win.webContents.debugger.attach('1.3');
  await screen(677);
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await pause(400);
  assert.ok(await js(`matchMedia('(pointer: coarse)').matches`), 'the window acts like a touch screen');
  assert.match(await js(`document.querySelector('meta[name=viewport]').content`), /interactive-widget=resizes-content/, 'the keyboard shrinks the page');

  // 398px is what a 677px page has left above the keyboard.
  for (const height of [677, 398]) {
    await screen(height);
    await open(LONG, 'target1x');
    const [shell, editor, tools, status] = [await box('#app'), await box('#richEditor'), await box('.format-toolbar'), await box('.statusbar')];
    assert.equal(shell.bottom, height, `the app fits in ${height}px`);
    assert.ok(tools.top >= editor.bottom && tools.bottom <= status.top, `the tools sit between the text and the status bar at ${height}px`);
    assert.ok(editor.bottom - editor.top > 150, `there is room for text at ${height}px`);
  }

  await open('Shopping list\n\nSecond line', 'Shopping');
  await tap('#blockStyleButton');
  const panel = await box('#blockStyleMenu');
  assert.ok(panel.top >= 0 && panel.bottom <= (await box('.format-toolbar')).top, `the menu opens above the tools: ${JSON.stringify(panel)}`);
  assert.deepEqual(await now(), { markdown: 'Shopping list\n\nSecond line', selected: '', menu: true, kept: true }, 'nothing is selected while the menu is open, so the system menu goes away');
  await tap('#blockStyleMenu [data-id="h2"]');
  assert.deepEqual(await now(), { markdown: '## Shopping list\n\nSecond line', selected: 'Shopping', menu: false, kept: false }, 'the heading is set and the selection is back');

  await open('Shopping list\n\nSecond line', 'Shopping');
  await tap('#blockStyleButton');
  await tap('#blockStyleButton');
  assert.deepEqual(await now(), { markdown: 'Shopping list\n\nSecond line', selected: 'Shopping', menu: false, kept: false }, 'closing the menu brings the selection back');
  await tap('#blockStyleButton');
  await tap('.format-tool[data-command="bold"]');
  assert.equal((await now()).markdown, '**Shopping** list\n\nSecond line', 'a tool used while the menu is open acts on the selection');

  await cdp('Emulation.setTouchEmulationEnabled', { enabled: false });
  await cdp('Emulation.setDeviceMetricsOverride', { width: 600, height: 677, deviceScaleFactor: 1, mobile: false });
  await pause(200);
  assert.ok((await box('.format-toolbar')).bottom <= (await box('#richEditor')).top, 'with a mouse the tools stay above the text');
  console.log('PASS touch-editing-smoke');
}

main().then(() => 0, (error) => { console.error(error); return 1; }).then((code) => {
  fs.rmSync(profile, { recursive: true, force: true });
  app.exit(code);
});
