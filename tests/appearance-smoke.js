// Run: ./node_modules/.bin/electron tests/appearance-smoke.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow, ipcMain } = require('electron');
const { pdfOptions } = require('../electron/pdf');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'plainhand-appearance-'));
const pdfPath = path.join(os.tmpdir(), 'plainhand-appearance-sample.pdf');
app.setPath('userData', profile);
app.on('window-all-closed', () => {});
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const watchdog = setTimeout(() => app.exit(1), 60000);
const markdown = '# Appearance and PDF\n\n' + Array.from({length:45},(_,i)=>`## Section ${i}\n\n${'A readable paragraph with **emphasis**, café, and ordinary words. '.repeat(8)}\n\n`).join('');
async function main() {
  await app.whenReady();
  const preload = path.join(profile,'preload.js');
  fs.writeFileSync(preload, `const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('desktopBridge',{exportPDF:options=>ipcRenderer.invoke('appearance-test-pdf',options)});`);
  const win = new BrowserWindow({show:false,width:1100,height:800,webPreferences:{preload,contextIsolation:true,nodeIntegration:false,sandbox:true}});
  const run = source => win.webContents.executeJavaScript(source);
  let pdfCalls = 0;
  ipcMain.handle('appearance-test-pdf',async (_event,options) => {
    pdfCalls++;
    assert.equal(options.headerFooter,pdfCalls>1,'export forwards header/footer setting');
    win.webContents.debugger.attach('1.3');
    try {
      await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{media:'print'});
      assert.equal(await run(`getComputedStyle(document.body).backgroundColor`),'rgb(255, 255, 255)','dark appearance prints white');
      assert.equal(await run(`getComputedStyle(elements.readerView).display !== 'none'`),true,'print exposes reader from Edit');
    } finally {
      await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{media:''});
      win.webContents.debugger.detach();
    }
    const pdf = await win.webContents.printToPDF(pdfOptions(options));
    assert.ok(pdf.subarray(0,5).toString()==='%PDF-','native PDF bytes');
    assert.ok((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length>1,'real export contains multiple pages');
    fs.writeFileSync(pdfPath,pdf);
    return {saved:true,path:pdfPath};
  });
  try {
    await win.loadFile(path.join(__dirname,'..','index.html'));
    await run(`window.confirm=()=>true;state.preferences.autoSave=false;loadDocumentData({name:'appearance.md',content:${JSON.stringify(markdown)},kind:'markdown'}); closeReader();`);
    await run('document.fonts.ready.then(() => true)'); await pause(400);
    const computed = () => run(`(() => {const s=getComputedStyle(elements.richEditor);return {family:s.fontFamily,line:s.lineHeight, size:s.fontSize,padding:parseFloat(s.paddingLeft)};})()`);
    const before = await computed();
    await run(`openSettings();`);
    for (const [key,value] of [['typeface','mono'],['lineSpacing','1.8'],['margins','wide'],['appearance','dark']]) {
      await run(`document.querySelector('[data-setting-key="${key}"][data-setting-value="${value}"]').click()`);
    }
    await run('closeSettings()');
    const after = await computed();
    assert.notEqual(after.family,before.family,'typeface affects visible editor');
    assert.ok(Math.abs(parseFloat(after.line)/parseFloat(after.size)-1.8)<0.05,'line spacing affects visible editor');
    assert.ok(after.padding > before.padding,'wide margins increase text padding');
    await win.webContents.reload(); await pause(500);
    for (const [key,value] of [['typeface','mono'],['lineSpacing','1.8'],['margins','wide']]) {
      assert.equal(await run(`state.preferences[${JSON.stringify(key)}]`),value,`${key} persists across reload`);
    }
    await run(`loadDocumentData({name:'appearance.md',content:${JSON.stringify(markdown)},kind:'markdown'});closeReader();openSettings();document.querySelector('[data-setting-key="focusMode"]').click();`);
    assert.equal(await run('state.settingsOpen'),false,'Focus command dismisses settings');
    assert.equal(await run(`document.getElementById('app').dataset.focus === 'on'`),true,'Focus command activates focus');
    await pause(350);
    win.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});
    win.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'}); await pause(100);
    assert.equal(await run(`document.getElementById('app').dataset.focus === 'on'`),false,'Escape dismisses focus');
    assert.equal(await run('state.markdown'),markdown,'focus preserves source');
    await run('PlainAppearance.exportPDF()');
    assert.equal(pdfCalls,1,'PDF export reaches native bridge exactly once');
    assert.equal(await run('state.markdown'),markdown,'PDF export preserves exact source');
    assert.equal(await run('state.view'),'edit','PDF export restores edit view');
    await run(`openReader(); const a=document.createElement('a');a.href='#section-20';a.textContent='Jump';a.id='pdfJump';elements.readerContent.prepend(a);a.click();document.querySelector('#section-1 .section-toggle').click();`);
    const readerBefore = await run(`({scroll:elements.readerView.scrollTop, folds:elements.readerContent.querySelectorAll('.section-collapsed').length, back:document.getElementById('readerBack').hidden})`);
    assert.ok(readerBefore.folds>0,'Reader has folded content before export');
    assert.equal(readerBefore.back,false,'Reader has Back history before export');
    await run('state.preferences.printHeaderFooter=true; PlainAppearance.exportPDF()');
    assert.equal(await run('state.view'),'reader','Reader PDF export retains Reader view');
    const readerAfter = await run(`({scroll:elements.readerView.scrollTop, folds:elements.readerContent.querySelectorAll('.section-collapsed').length, back:document.getElementById('readerBack').hidden})`);
    assert.equal(readerAfter.folds,readerBefore.folds,'Reader PDF export retains folded sections');
    assert.equal(readerAfter.back,readerBefore.back,'Reader PDF export retains Back history');
    assert.ok(Math.abs(readerAfter.scroll-readerBefore.scroll)<3,'Reader PDF export retains passage');
    assert.equal(await run('state.markdown'),markdown,'Reader PDF export preserves source');
    console.log(`Appearance smoke test passed. PDF: ${pdfPath}`);
  } finally {ipcMain.removeHandler('appearance-test-pdf');win.destroy();fs.rmSync(profile,{recursive:true,force:true});}
}
main().then(()=>{clearTimeout(watchdog);app.exit(0);}).catch(error=>{console.error(error);clearTimeout(watchdog);app.exit(1);});
