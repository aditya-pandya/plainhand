// ./node_modules/.bin/electron tests/site-typography-smoke.js [site-directory] [artifact-directory]
// Uses production CSS/fonts and Chromium geometry, without network or app state.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');
const site = path.resolve(process.argv[2] || path.join(__dirname, '../site'));
const artifacts = path.resolve(process.argv[3] || '/private/tmp/plainhand-site-typography');
// Ephemeral Chromium session: no persistent cookies, cache, or application state.
app.on('window-all-closed', () => {});
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const failures = [];
function check(condition, message) { if (!condition) failures.push(message); }

// This runs in the real renderer. Ghost spans supply the native, styled advance
// positions used by the animation. Compare these and isolated native ink widths:
// italic overhang and legitimate kerning are preserved, rather than banned.
function geometry() {
  const rect = node => node.getBoundingClientRect();
  const props = ['fontFamily', 'fontStyle', 'fontWeight', 'fontVariationSettings', 'fontKerning', 'fontFeatureSettings', 'fontVariantLigatures', 'fontOpticalSizing', 'textTransform'];
  const ghosts = [...document.querySelectorAll('.g-read span')].filter(n =>
    n.children.length === 0 && /\S/.test(n.textContent) && !n.classList.contains('x') && !n.classList.contains('hrs'));
  const live = [...document.querySelectorAll('#doc .r')].filter(n => !n.classList.contains('hrs'));
  const errors = [];
  let worstWidth = null;
  let widthError = 0, positionError = 0, compared = 0, italic = 0, bold = 0;
  for (let i = 0; i < Math.min(ghosts.length, live.length); i++) {
    const g = ghosts[i], l = live[i], gs = getComputedStyle(g), ls = getComputedStyle(l);
    if (g.textContent !== l.textContent) { errors.push('glyph sequence differs at ' + i); break; }
    for (const prop of props) if (gs[prop] !== ls[prop]) errors.push(i + ' ' + g.textContent + ' ' + prop + ': ' + ls[prop] + ' != ' + gs[prop]);
    const gr = rect(g), lr = rect(l);
    // Adjacent native inline spans may kern across boundaries. An isolated
    // native glyph supplies its ink width; the ghost still supplies placement.
    const native = document.createElement('span'); native.textContent = g.textContent;
    Object.assign(native.style, {position:'absolute', visibility:'hidden', whiteSpace:'pre', fontSize:gs.fontSize, letterSpacing:gs.letterSpacing, fontVariantLigatures:'none'});
    for (const prop of props) native.style[prop] = gs[prop];
    document.body.appendChild(native); const nativeWidth = rect(native).width; native.remove();
    if (Math.abs(nativeWidth - lr.width) > widthError) worstWidth = { i, text: g.textContent, className:g.className, nativeWidth, ghostWidth:gr.width, liveWidth:lr.width, ghostSize:gs.fontSize, liveSize:ls.fontSize, ghostSpacing:gs.letterSpacing, liveSpacing:ls.letterSpacing };
    widthError = Math.max(widthError, Math.abs(nativeWidth - lr.width));
    positionError = Math.max(positionError, Math.abs(gr.left - lr.left));
    if (g.classList.contains('st-i')) italic++;
    if (g.classList.contains('st-b')) bold++;
    compared++;
  }
  const link = document.querySelector('.top .line'), label = link.querySelector('.more-label');
  const downloadRange = document.createRange(); downloadRange.selectNodeContents(link.firstChild);
  const labelRange = document.createRange(); labelRange.selectNodeContents(label);
  // Leading whitespace is collapsed by flex layout, so measure the ink boxes.
  const gap = labelRange.getBoundingClientRect().left - downloadRange.getBoundingClientRect().right;
  const labelVisible = getComputedStyle(label).display !== 'none';
  const mobile = document.querySelector('.top .line-m');
  const preview = !rect(link).width && rect(mobile).width > 0 && rect(mobile).right <= innerWidth &&
    mobile.hash === '#mac-preview' && !!document.querySelector(mobile.hash);
  const controlsClear = rect(document.querySelector('.controls')).top >= rect(document.querySelector('.spread')).bottom - 1;
  const shortcutsFree = ['s', 'e'].every(key => document.dispatchEvent(new KeyboardEvent('keydown', {
    key, metaKey: true, ctrlKey: true, cancelable: true, bubbles: true,
  })));
  return { errors, worstWidth, widthError, positionError, compared, italic, bold, gap, labelVisible, preview, controlsClear, shortcutsFree,
    count: { ghosts: ghosts.length, live: live.length }, dpr: devicePixelRatio,
    overflow: document.documentElement.scrollWidth > innerWidth };
}
async function main() {
  await app.whenReady(); fs.mkdirSync(artifacts, { recursive: true });
  const results = [];
  for (const [width, height, dpr] of [[1483, 1109, 2], [2966, 2218, 1], [1440, 900, 1], [1280, 900, 1], [821, 900, 1], [768, 1024, 1], [390, 844, 1], [375, 667, 1], [360, 640, 1], [320, 568, 1]]) {
    const win = new BrowserWindow({ show: false, width, height, useContentSize: true,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, partition: 'site-spacing-qa-' + Date.now() + '-' + width } });
    console.log('Checking', width, height, dpr);
    const wc = win.webContents;
    const js = source => wc.executeJavaScript(source);
    try {
      await win.loadFile(path.join(site, 'index.html'));
      await wc.debugger.attach('1.3');
      await wc.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: false });
      await new Promise((resolve, reject) => { wc.once('did-finish-load', resolve); wc.reloadIgnoringCache(); setTimeout(() => reject(new Error('reload timed out')), 10000); });
      await js(`window.shifts = []; new PerformanceObserver(list => list.getEntries().forEach(e => shifts.push(e.value))).observe({ type: 'layout-shift', buffered: true }); document.fonts.ready.then(() => 1)`);
      for (let i = 0; i < 100 && !await js(`document.documentElement.classList.contains('ready')`); i++) await wait(30);
      assert.equal(await js(`document.documentElement.classList.contains('ready')`), true, 'site should initialize');
      // Let the web fonts settle, then set the endpoint with the real slider.
      await wait(500);
      await js(`document.querySelector('#range').value=1000; document.querySelector('#range').dispatchEvent(new Event('input',{bubbles:true}));`);
      await wait(50);
      const result = await js('(' + geometry.toString() + ')()');
      results.push({ width, height, ...result });
      const label = width + 'x' + height + '@' + dpr;
      check(result.errors.length === 0, label + ' ghost/live style mismatch: ' + result.errors.slice(0, 4).join('; '));
      check(result.compared > 100 && result.italic >= 6 && result.bold >= 5, label + ' missing styled glyph coverage');
      check(result.widthError < .55, label + ' glyph ink width error ' + result.widthError.toFixed(3) + 'px');
      check(result.positionError < .55, label + ' glyph position error ' + result.positionError.toFixed(3) + 'px');
      check(!result.overflow, label + ' page overflows horizontally');
      check(await js(`(() => {
        const buttons = [...document.querySelectorAll('#controls button,#range')]
          .map(b => b.getBoundingClientRect()).filter(r => r.width);
        return buttons.every((r, i) => r.height >= 44 && r.left >= 0 && r.right <= innerWidth &&
          buttons.slice(i + 1).every(q => r.bottom <= q.top || q.bottom <= r.top || r.right <= q.left || q.right <= r.left));
      })()`), label + ' the slider, examples and replay need separate touch targets');
      if (width > 820) check(result.labelVisible && result.gap >= 3, label + ' Mac preview / Apple Silicon gap ' + result.gap);
      else check(result.preview && result.controlsClear, label + ' Mac preview and demo controls must fit');
      check(result.shortcutsFree, label + ' marketing site must leave browser shortcuts alone');
      check(await js(`[...document.querySelectorAll('.verbs li')].every(row => {
        const keys = row.querySelector('.caps').getBoundingClientRect();
        return [...row.querySelectorAll('.verb,.verb-copy')].every(el => {
          const text = el.getBoundingClientRect();
          return el.scrollWidth <= el.clientWidth + 1 &&
            (text.top >= keys.bottom + 6 || keys.top >= text.bottom + 6 || keys.left >= text.right + 8);
        });
      })`), label + ' shortcuts must clear both the heading and description');
      if (width === 1483 || width === 390) fs.writeFileSync(path.join(artifacts, label + '.png'), (await wc.capturePage()).toPNG());
      // Exercise the existing controls and geometry rebuilding without changing
      // animation timing or replacing production functions with test hooks.
      for (const value of [0, 500, 1000]) {
        await js(`document.querySelector('#range').value=${value}; document.querySelector('#range').dispatchEvent(new Event('input',{bubbles:true}));`);
        const state = await js(`({value: +document.querySelector('#range').value, transform:getComputedStyle(document.querySelector('#doc .c')).transform,
          spoken:document.querySelector('#range').getAttribute('aria-valuetext'),
          native:getComputedStyle(document.querySelector('.g-read')).visibility === 'visible',
          moving:getComputedStyle(document.querySelector('#doc .c')).visibility === 'visible'})`);
        check(state.value === value && !/NaN|Infinity/.test(state.transform), label + ' invalid state at ' + value);
        check(value === 0 ? state.spoken.startsWith('Edit') : value === 1000 ? state.spoken.startsWith('Reader') : /Edit.*Reader/.test(state.spoken),
          label + ' the spoken slider state should use the app’s view names');
        check(state.native === (value === 1000) && state.moving !== state.native,
          label + ' only the settled page should use the full-size glyphs');
      }
      // The stylesheet reserves the hero's height before the script measures it.
      const shift = await js(`shifts.reduce((a, b) => a + b, 0)`);
      check(shift < .02, label + ' page moves while loading: ' + shift.toFixed(3));
      const [reserved, built] = await js(`(() => { const s = document.querySelector('#spread'), h = s.style.height;
        s.style.height = ''; const before = s.offsetHeight; s.style.height = h; return [before, s.offsetHeight]; })()`);
      check(Math.abs(reserved - built) <= 40, label + ' hero reserves ' + reserved + 'px and needs ' + built + 'px');
      check(await js(`document.querySelector('#static p').textContent === document.querySelector('.rh-lede').textContent`),
        label + ' the opening question matches the accessible page');
      check(await js(`[['toSrc','demoEdit'],['toRead','demoRead']].every(([hero, demo]) =>
        document.getElementById(hero).lastChild.textContent === document.getElementById(demo).textContent)`),
        label + ' slider labels match the demo views');
      // The demo shows one view at a time and keeps your place in the Markdown.
      check(await js(`document.querySelectorAll('textarea').length === 1 && document.getElementById('demoDownload').hidden`),
        label + ' one editor, no download before an edit');
      // A history traversal can restore the textarea without an input event.
      check(await js(`(() => {
        const src = document.getElementById('demoSrc'), download = document.getElementById('demoDownload');
        src.value = '# Daffodils';
        window.dispatchEvent(new PageTransitionEvent('pageshow'));
        const title = document.getElementById('sync-title');
        const restored = !download.hidden && document.querySelector('#demoOut h1')?.textContent === 'Daffodils' &&
          title.textContent === 'Your notes.';
        src.value = '';
        src.dispatchEvent(new Event('input'));
        const empty = download.hidden && !download.hasAttribute('href') && document.querySelector('#demoOut').textContent.includes('Edit');
        src.value = src.defaultValue;
        window.dispatchEvent(new PageTransitionEvent('pageshow'));
        return restored && empty && download.hidden && title.textContent === 'Meet at dawn?';
      })()`), label + ' Reader and download follow browser-restored edits');
      const demo = await js(`(() => {
        const shown = () => ['demoSrcPane', 'demoPage'].filter(id => document.getElementById(id).offsetWidth);
        const src = document.getElementById('demoSrc'), read = document.getElementById('demoRead');
        const start = shown();
        const out = document.getElementById('demoOut'), early = out.querySelector('h1')?.textContent;
        const passage = out.querySelector('.edit-passage');
        const belowFold = passage.getBoundingClientRect().top > out.getBoundingClientRect().bottom;
        passage.scrollIntoView({block: 'center', behavior:'instant'});
        const before = passage.getBoundingClientRect().top - out.getBoundingClientRect().top;
        const windowTop = out.getBoundingClientRect().top + scrollY;
        passage.click();
        const selected = document.activeElement === src && src.value.slice(src.selectionStart, src.selectionEnd) === 'dawn';
        src.setRangeText('noon', src.selectionStart, src.selectionEnd, 'end');
        src.dispatchEvent(new Event('input'));
        const stablePrompt = document.getElementById('sync-title').textContent === 'Meet at dawn?';
        src.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}));
        const line = out.querySelector('.edit-passage');
        const after = line.getBoundingClientRect().top - out.getBoundingClientRect().top;
        const anchored = stablePrompt && belowFold && selected && line.textContent === 'Meet at noon.' &&
          document.activeElement === out && document.getElementById('sync-title').textContent === line.textContent &&
          Math.abs(before - after) <= 1 && Math.abs(out.getBoundingClientRect().top + scrollY - windowTop) <= 1;
        line.click();
        const selectedNoon = src.value.slice(src.selectionStart, src.selectionEnd) === 'noon';
        src.setRangeText('sunrise', src.selectionStart, src.selectionEnd, 'end');
        src.dispatchEvent(new Event('input'));
        read.click();
        const changed = out.querySelector('.edit-passage');
        const arbitraryEdit = selectedNoon && changed?.textContent === 'Meet at sunrise.' &&
          Math.abs(changed.getBoundingClientRect().top - out.getBoundingClientRect().top - before) <= 1 &&
          Math.abs(out.getBoundingClientRect().top + scrollY - windowTop) <= 1;
        changed?.click();
        const repeatable = arbitraryEdit && src.value.slice(src.selectionStart, src.selectionEnd) === 'sunrise';
        document.getElementById('demoEdit').click(); src.focus(); src.value = '# One\\n\\n' + 'line\\n\\n'.repeat(80); src.dispatchEvent(new Event('input'));
        src.setSelectionRange(4, 9); src.scrollTop = 300; read.focus(); read.click();
        const page = shown(), text = document.querySelector('#demoOut h1').textContent, focus = document.activeElement.id;
        read.click(); document.getElementById('demoEdit').click();
        return { start, early, anchored, repeatable, unmarked: !out.querySelector('.edit-passage'), page, text, focus, back: shown(), top: src.scrollTop, selection: [src.selectionStart, src.selectionEnd] };
      })()`);
      check(JSON.stringify(demo) === JSON.stringify({ start: ['demoPage'], early: 'Field notes', anchored: true, repeatable: true, unmarked: true, page: ['demoPage'], text: 'One', focus: 'demoRead',
        back: ['demoSrcPane'], top: 300, selection: [4, 9] }), label + ' demo views: ' + JSON.stringify(demo));
      const longNote = await js(`(() => {
        const src = document.querySelector('#demoSrc'), out = document.querySelector('#demoOut');
        const edit = document.querySelector('#demoEdit'), read = document.querySelector('#demoRead');
        src.value = Array.from({length:35}, (_,i) => 'Paragraph ' + (i + 1) + ' for the trail.').join('\\n\\n') + ' Just edited.';
        src.dispatchEvent(new Event('input'));
        src.scrollTop = src.scrollHeight;
        const end = src.scrollTop;
        read.click();
        const last = out.lastElementChild;
        const atEnd = last.textContent.endsWith('Just edited.') &&
          last.getBoundingClientRect().bottom <= out.getBoundingClientRect().bottom + 1;
        edit.click();
        const roundTrip = src.scrollTop === end;
        read.click();
        out.scrollTop = 0;
        edit.click();
        const atTop = src.scrollTop === 0;
        src.value = ('wrapped '.repeat(12) + '\\n\\n').repeat(12) + 'Keep this paragraph.\\n\\n' + 'Short.\\n\\n'.repeat(36);
        src.dispatchEvent(new Event('input'));
        read.click();
        const target = out.children[12];
        out.scrollTop = target.offsetTop - out.offsetTop - out.clientHeight / 2;
        edit.click();
        const middle = src.scrollTop > 0 && src.scrollTop < src.scrollHeight - src.clientHeight;
        read.click();
        const delta = target.getBoundingClientRect().top - out.getBoundingClientRect().top;
        const centered = Math.abs(delta - out.clientHeight / 2) < 5;
        edit.click();
        return { atEnd, roundTrip, atTop, middle, centered };
      })()`);
      check(Object.values(longNote).every(Boolean), label + ' demo reading position: ' + JSON.stringify(longNote));
      if (width === 390 || width === 1280) {
        const markdown = '# Café 京都\n\nA **bold** and *italic* check.  \n\n' + 'long_filename_'.repeat(12) + '.md\n\n' +
          'Walk to the harbor and turn left.\n\n'.repeat(70) + 'Bring the tickets.';
        // Direct .value assignment bypasses maxlength. Exercise actual text insertion.
        const insertNote = async text => {
          await js(`document.querySelector('#demoEdit').click(); document.querySelector('#demoSrc').select()`);
          await wc.debugger.sendCommand('Input.insertText', { text });
          assert.equal(await js(`document.querySelector('#demoSrc').value`), text);
          await js(`document.querySelector('#demoRead').click()`);
        };
        await insertNote(markdown.repeat(10));
        check(await js(`document.querySelector('#demoOut').textContent.includes('Download the full file') &&
          !document.querySelector('#demoDownload').hidden`), label + ' oversized notes keep their download');
        await insertNote(markdown);
        check(await js(`document.querySelector('#demoOut').textContent.trim().endsWith('Bring the tickets.')`),
          label + ' Reader recovers and keeps the final line of a long note');
        check(await js(`document.querySelector('#demoOut em').textContent === 'italic' &&
          document.getElementById('demoDownload').offsetHeight >= 44`), label + ' edited Reader and download target');
        check(await js(`document.getElementById('demoOut').scrollWidth <= document.getElementById('demoOut').clientWidth`),
          label + ' a long filename should wrap inside the demo');
        const file = path.join(artifacts, label + '.md');
        const saved = new Promise(resolve => wc.session.once('will-download', (_, item) => {
          item.setSavePath(file);
          item.once('done', (_, state) => resolve([item.getFilename(), state]));
        }));
        await js(`document.getElementById('demoDownload').click()`);
        assert.deepEqual(await saved, ['field-notes.md', 'completed']);
        assert.equal(fs.readFileSync(file, 'utf8'), markdown);
        check(await js(`(() => {
          document.getElementById('demoEdit').click();
          const source = document.getElementById('demoSrc');
          source.value = source.defaultValue;
          source.dispatchEvent(new Event('input'));
          return document.getElementById('demoDownload').hidden;
        })()`), label + ' restoring the original hides the download');
      }
      if (width === 1280) {
        const media = value => wc.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
        await media('no-preference');
        await js(`document.getElementById('replay').click();
          document.getElementById('range').value = 750;
          document.getElementById('range').dispatchEvent(new Event('input'));`);
        await wait(550);
        check(await js(`+document.getElementById('range').value`) === 750, 'dragging during the opening pause should cancel replay');
        await js(`document.getElementById('toSrc').click()`); await wait(500);
        await media('reduce'); await wait(80);
        check(await js(`+document.querySelector('#range').value`) === 0, 'turning on reduced motion should finish a running animation');
        for (const [id, expected] of [['toSrc', 0], ['toRead', 1000], ['replay', 1000]]) {
          await js(`document.getElementById('${id}').click()`);
          check(await js(`+document.querySelector('#range').value`) === expected, 'reduced-motion ' + id + ' endpoint');
        }
        check(await js(`document.querySelector('#static h2').textContent === 'Plainhand'`), 'the hero retains its accessible page');
        check(await js(`(() => {
          const swatch = document.querySelector('.sw[data-theme=sage]'), reset = document.getElementById('themeReset');
          swatch.click(); reset.focus(); reset.click();
          return document.activeElement === swatch && reset.hidden && swatch.getAttribute('aria-pressed') === 'false';
        })()`), 'keyboard reset should return focus to the previous theme');
        await wc.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width: 1271, height, deviceScaleFactor: dpr, mobile: false });
        await wait(250);
        const resized = await js('(' + geometry.toString() + ')()');
        check(resized.positionError < .55 && resized.errors.length === 0, 'resize should rebuild matching glyph geometry');
      }
    } finally { win.destroy(); }
  }
  fs.writeFileSync(path.join(artifacts, 'metrics.json'), JSON.stringify({ site, results, failures }, null, 2));
  if (failures.length) throw new Error(failures.join('\n'));
  console.log('Site typography smoke passed: ' + results.length + ' viewports, native glyph metrics, word gap, shortcuts, controls, hero height, demo views, reduced motion, Markdown download and resize. Artifacts: ' + artifacts);
}
const watchdog = setTimeout(() => { console.error('Typography QA exceeded 45 seconds'); app.exit(1); }, 45000);
main().then(() => app.quit()).catch(error => { console.error(error); app.exitCode = 1; app.exit(1); }).finally(() => clearTimeout(watchdog));
