// Run: ./node_modules/.bin/electron tests/moved-notice-smoke.js
// The old Asterism address adds a "moved" notice to the editor. It must not cover the formatting tools or the text on a phone.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'plainhand-notice-'));
app.setPath('userData', profile);
app.on('window-all-closed', () => {});
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  await app.whenReady();
  const source = fs.readFileSync(path.join(__dirname, '..', 'legacy', 'worker.js'), 'utf8');
  const { default: worker } = await import(`data:text/javascript,${encodeURIComponent(source)}`);
  const [css, code] = await Promise.all(['css', 'js'].map(async (type) => (await worker.fetch(new Request(`https://old.example/app/moved-notice.${type}`), {})).text()));

  const win = new BrowserWindow({ show: false, width: 360, height: 677, useContentSize: true, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  const js = (text) => win.webContents.executeJavaScript(text);
  const cdp = (method, params) => win.webContents.debugger.sendCommand(method, params);
  const size = (width, height, mobile) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile }).then(() => pause(250));
  // Which of these does a press reach? The notice is in the way of any that are missing.
  const covered = () => js(`['.view-switch, [data-view]', '.format-toolbar .format-tool', '#richEditor p', '.statusbar'].flatMap((selector) => [...document.querySelectorAll(selector)])
    .filter((node) => node.getClientRects().length).filter((node) => {
      const r = node.getBoundingClientRect();
      return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.moved-notice');
    }).length`);
  const box = (selector) => js(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; })()`);

  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  win.webContents.debugger.attach('1.3');
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await size(360, 677, true);
  await js(`setDocumentFromMarkdown('Shopping list\\n\\nSecond line'); setEditFormat('rich')`);
  await win.webContents.insertCSS(css);
  await js(code);

  for (const [width, height] of [[360, 677], [320, 568]]) {
    await size(width, height, true);
    const [notice, shell] = [await box('.moved-notice'), await box('#app')];
    assert.ok(notice.top >= 0 && notice.left >= 0 && notice.right <= width, `the notice fits at ${width}x${height}`);
    assert.ok(shell.top >= notice.bottom && shell.bottom === height, `the editor fills the rest at ${width}x${height}: ${JSON.stringify([notice, shell])}`);
    assert.equal(await covered(), 0, `nothing is covered at ${width}x${height}`);
  }

  // Menus open over the notice, not behind it. This one needs the room.
  await js(`elements.blockStyleButton.click()`);
  await js(`elements.blockStyleMenu.style.top = '0px'`);
  assert.ok(await js(`(() => { const r = elements.blockStyleMenu.getBoundingClientRect(); return elements.blockStyleMenu.contains(document.elementFromPoint(r.left + 40, 40)); })()`), 'a menu covers the notice');
  await js(`elements.blockStyleButton.click()`);

  // 398px is what a 677px page has left above the keyboard. The editor needs all of it.
  await size(360, 398, true);
  assert.deepEqual(await box('#app'), { top: 0, bottom: 398, left: 0, right: 360 }, 'the notice steps aside for the keyboard');
  assert.equal(await js(`getComputedStyle(document.querySelector('.moved-notice')).display`), 'none');
  await size(360, 677, true);
  assert.equal(await js(`getComputedStyle(document.querySelector('.moved-notice')).display`), 'flex', 'the notice is back without the keyboard');

  await js(`document.querySelector('.moved-notice button').click()`);
  await size(360, 677, true);
  assert.deepEqual(await box('#app'), { top: 0, bottom: 677, left: 0, right: 360 }, 'the editor gets its space back');
  await js(code);
  assert.equal(await js(`document.querySelectorAll('.moved-notice').length`), 0, 'the notice stays away');

  await js(`localStorage.removeItem('plainhand.movedNoticeDismissed')`);
  await js(code);
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: false });
  await size(1280, 800, false);
  const [notice, shell] = [await box('.moved-notice'), await box('#app')];
  assert.ok(notice.bottom === 788 && shell.top === 0 && shell.bottom === 800, 'on a computer the notice floats at the bottom as before');
  console.log('PASS moved-notice-smoke');
}

main().then(() => 0, (error) => { console.error(error); return 1; }).then((code) => {
  fs.rmSync(profile, { recursive: true, force: true });
  app.exit(code);
});
