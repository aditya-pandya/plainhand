// Run: ./node_modules/.bin/electron tests/navigation-smoke.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'plainhand-navigation-'));
app.setPath('userData', profile);
app.on('window-all-closed', () => {});
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const watchdog = setTimeout(() => app.exit(1), 45000);
const markdown = '# Navigation\n\n[Jump to destination](#destination)\n\nReference[^note].\n\n## Foldable\n\nFoldable passage.\n\n### Nested\n\nNested passage.\n\n' + 'Filler paragraph for scrolling.\n\n'.repeat(50) + '## Destination\n\nDestination passage.\n\n[^note]: Footnote body with **emphasis**.\n';
async function main() {
  await app.whenReady();
  const win = new BrowserWindow({show:false, width:1100, height:800,
    webPreferences:{contextIsolation:true, nodeIntegration:false, sandbox:true}});
  const run = source => win.webContents.executeJavaScript(source);
  const click = async selector => {
    const point = await run(`(() => {const n=document.querySelector(${JSON.stringify(selector)}); if(!n) throw Error('Missing '+${JSON.stringify(selector)}); n.scrollIntoView({block:'center'}); const r=n.getBoundingClientRect(); return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};})()`);
    win.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...point});
    win.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...point});
    await pause(250);
  };
  const visible = id => run(`(() => {const n=document.getElementById(${JSON.stringify(id)}), r=n.getBoundingClientRect(), v=elements.readerView.getBoundingClientRect(); return r.height>0 && r.bottom>v.top && r.top<v.bottom;})()`);
  try {
    await win.loadFile(path.join(__dirname,'..','index.html'));
    await run(`window.confirm=()=>true; state.preferences.autoSave=false; loadDocumentData({name:'navigation.md',content:${JSON.stringify(markdown)},kind:'markdown'}); openReader();`);
    await run('document.fonts.ready.then(() => true)'); await pause(400);
    await click('#readerContent a[href="#destination"]');
    assert.equal(await visible('destination'),true,'internal heading link reaches destination');
    assert.equal(await run('state.view'),'reader','links do not enter edit');
    await click('#readerBack');
    assert.equal(await visible('navigation'),true,'Back restores original reading passage');
    // Locate rendered footnote references by their target rather than implementation-specific IDs.
    const footnote = await run(`(() => {const a=[...elements.readerContent.querySelectorAll('a[href^="#"]')].find(a=>a.getAttribute('href')!=='#destination' && a.textContent.trim()==='1'); if(!a) throw Error('Missing rendered footnote reference'); return {id:a.id,href:a.getAttribute('href')};})()`);
    await click('#readerContent a[href='+JSON.stringify(footnote.href)+']');
    assert.equal(await visible(decodeURIComponent(footnote.href.slice(1))),true,'footnote reference reaches definition');
    const backlink = await run(`(() => {const target=document.getElementById(${JSON.stringify(decodeURIComponent(footnote.href.slice(1)))});const a=target.querySelector('a[href^="#"]');if(!a) throw Error('Missing footnote return link');return a.getAttribute('href');})()`);
    await click('#readerContent a[href='+JSON.stringify(backlink)+']');
    assert.equal(await visible(decodeURIComponent(backlink.slice(1))),true,'footnote return reaches reference');
    await click('#foldable .section-toggle');
    assert.equal(await run(`document.querySelector('#foldable .section-toggle').getAttribute('aria-expanded')`),'false','heading collapses');
    assert.equal(await run(`(() => {const p=[...elements.readerContent.querySelectorAll('p')].find(p=>p.textContent==='Nested passage.');return p.getBoundingClientRect().height;})()`),0,'collapse hides nested section');
    // A jump into a collapsed section must reveal its destination.
    await run(`const link=document.createElement('a');link.href='#nested';link.id='testNestedJump';link.textContent='Nested';elements.readerContent.prepend(link);`);
    await click('#testNestedJump');
    assert.equal(await visible('nested'),true,'jump reveals collapsed target');
    await run(`document.getElementById('testNestedJump').remove()`);
    assert.equal(await run('state.markdown'),markdown,'navigation preserves exact source');
    assert.equal(await run('state.view'),'reader','footnote links do not enter edit');
    await click('#foldable .section-toggle');
    assert.equal(await run(`document.querySelector('#foldable .section-toggle').getAttribute('aria-expanded')`),'false');
    win.webContents.debugger.attach('1.3');
    try {
      await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{media:'print'});
      assert.equal(await run(`(() => {const p=[...elements.readerContent.querySelectorAll('p')].find(p=>p.textContent==='Nested passage.');return p.getBoundingClientRect().height>0;})()`),true,'print includes collapsed body');
    } finally {
      await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{media:''});
      win.webContents.debugger.detach();
    }
    assert.equal(await run('state.markdown'),markdown,'print styling preserves source');
    await run(`loadDocumentData({name:'replacement.md',content:'# Replacement\\n\\n## Foldable\\n\\nFresh passage.',kind:'markdown'});openReader();`);
    assert.equal(await run(`document.querySelectorAll('#readerContent .section-collapsed').length`),0,'new document clears collapsed sections');
    assert.equal(await run(`document.getElementById('readerBack').hidden`),true,'new document clears navigation history');
    console.log('Navigation smoke test passed.');
  } finally {win.destroy();fs.rmSync(profile,{recursive:true,force:true});}
}
main().then(()=>{clearTimeout(watchdog);app.exit(0);}).catch(error=>{console.error(error);clearTimeout(watchdog);app.exit(1);});
