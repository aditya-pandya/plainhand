// Run: ./node_modules/.bin/electron tests/reading-edit-smoke.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'plainhand-reading-edit-'));
app.setPath('userData', profile);
app.on('window-all-closed', () => {});
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const watchdog = setTimeout(() => app.exit(1), 45000);
const duplicate = 'Repeated café 😀 before **naïveté** after the emphasized word.';
const markdown = Array.from({ length: 60 }, (_, i) => `## Passage ${i}\n\n${duplicate}\n\n${'Filler sentence for a long reading document. '.repeat(8)}`).join('\n\n');
async function main() {
  await app.whenReady();
  const win = new BrowserWindow({ show: false, width: 1100, height: 800,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  const run = source => win.webContents.executeJavaScript(source);
  try {
    await win.loadFile(path.join(__dirname, '..', 'index.html'));
    for (const format of ['rich', 'markdown']) {
    await run(`state.preferences.editorFormat = ${JSON.stringify(format)};`);
    await run(`window.confirm = () => true; state.preferences.autoSave = false;
      loadDocumentData({name:'pointer.md', content:${JSON.stringify(markdown)}, kind:'markdown'}); openReader();`);
    await run('document.fonts.ready.then(() => true)'); await pause(500);
    await run(`window.__pointerEvents=[];elements.readerContent.addEventListener('dblclick',e=>window.__pointerEvents.push({target:e.target.outerHTML, x:e.clientX,y:e.clientY}),true)`);
    const point = await run(`(() => {
      const p = [...elements.readerContent.querySelectorAll('p')].filter(p => p.textContent.startsWith('Repeated café'))[40];
      p.scrollIntoView({block:'center'});
      const node = p.querySelector('strong').firstChild;
      const range = document.createRange(); range.setStart(node, 3); range.setEnd(node, 4);
      const rect = range.getBoundingClientRect();
      return {x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2), top: p.getBoundingClientRect().top};
    })()`);
    await pause(150);
    // Chromium pointer input exercises caret hit testing and native dblclick dispatch.
    for (const clickCount of [1, 2]) {
      win.webContents.sendInputEvent({type:'mouseDown', button:'left', clickCount, x:point.x, y:point.y});
      win.webContents.sendInputEvent({type:'mouseUp', button:'left', clickCount, x:point.x, y:point.y});
    }
    await pause(350);
    if (await run('state.view') !== 'edit') console.error(await run(`({events:window.__pointerEvents,dialogs:[...document.querySelectorAll('[role=dialog]:not([hidden])')].map(n=>n.id),point:${JSON.stringify(point)}})`));
    assert.equal(await run('state.view'), 'edit', 'double click opens this document for editing');
    assert.equal(await run('state.markdown'), markdown, 'entering edit preserves exact Markdown');
    const selection = await run(`(() => {
      const editor = activeEditorElement(), s = getSelection(), r = document.createRange();
      if (!s.rangeCount || !editor.contains(s.anchorNode)) return null;
      r.selectNodeContents(editor); r.setEnd(s.anchorNode, s.anchorOffset);
      return {prefix:r.toString(), selected:s.toString(), format:activeFormat()};
    })()`);
    assert.ok(selection, 'caret belongs to visible editor');
    assert.equal(selection.format,format,'double click honors preferred editor format');
    assert.equal((selection.prefix.match(/Repeated café/g) || []).length, 41, 'caret maps to the clicked duplicate paragraph');
    assert.match(selection.prefix, /Repeated café 😀 before (?:\*\*)?(?:n|na|naï|naïv|naïve|naïvet|naïveté)?$/, 'caret maps inside emphasized Unicode word');
    await win.webContents.insertText('EDIT'); await pause(200);
    const edited = await run('state.markdown');
    assert.notEqual(edited, markdown, 'typing edits the document');
    assert.equal(edited.split(duplicate).length - 1, 59, 'only the clicked duplicate is edited');
    assert.equal(edited.indexOf('EDIT') > edited.indexOf('## Passage 40'), true, 'edit occurs in intended section');
    assert.equal(edited.indexOf('EDIT') < edited.indexOf('## Passage 41'), true, 'edit stays before next section');
    win.webContents.sendInputEvent({type:'keyDown', keyCode:'Escape'});
    win.webContents.sendInputEvent({type:'keyUp', keyCode:'Escape'});
    await pause(450);
    assert.equal(await run('state.view'), 'reader', 'Escape returns to Reader');
    assert.equal(await run('state.markdown'), edited, 'Escape retains the edit');
    assert.equal(await run(`(() => { const p = [...elements.readerContent.querySelectorAll('p')].find(p => p.textContent.includes('EDIT')); const r=p.getBoundingClientRect(), v=elements.readerView.getBoundingClientRect(); return r.bottom>v.top && r.top<v.bottom; })()`), true, 'edited passage remains visible');
    const linkPoint = await run(`(() => {const a=document.createElement('a');a.href='#missing-passage';a.textContent='Back to start';a.id='pointerLink';elements.readerContent.prepend(a);a.scrollIntoView({block:'center'});const r=a.getBoundingClientRect();return{x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};})()`);
    for (const clickCount of [1,2]) {
      win.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount,...linkPoint});
      win.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount,...linkPoint});
    }
    await pause(150);
    assert.equal(await run('state.view'),'reader','double clicking a link never starts editing');
    assert.equal(await run('state.markdown'),edited,'link interaction preserves edits');
    }
    console.log('Reading edit smoke test passed.');
  } finally { win.destroy(); fs.rmSync(profile, {recursive:true, force:true}); }
}
main().then(() => { clearTimeout(watchdog); app.exit(0); }).catch(error => { console.error(error); clearTimeout(watchdog); app.exit(1); });
