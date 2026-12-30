// Regenerate the checked-in preview with: npx --no-install electron scripts/render-share-card.js
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const site = path.join(__dirname, '../site');
app.commandLine.appendSwitch('force-device-scale-factor', '1');

async function render() {
  await app.whenReady();
  const win = new BrowserWindow({ show: false, useContentSize: true, width: 1200, height: 630,
    webPreferences: { sandbox: true, backgroundThrottling: false, partition: 'share-card' } });
  const wc = win.webContents;
  await win.loadFile(path.join(site, 'index.html'));
  await wc.insertCSS(`
    body > :not(.share,.sprite) { display:none }
    .share { height:630px; background:linear-gradient(90deg,var(--D) 50%,var(--P) 50%);
      display:grid; grid-template:265px 1fr/1fr 1fr }
    .share header { grid-column:span 2; display:flex; align-items:center; justify-content:center;
      gap:28px; padding-left:28px; font:780 155px/1 var(--ui); font-variation-settings:"opsz" 24; letter-spacing:-.04em; color:white; mix-blend-mode:difference }
    .share svg { width:136px; height:126px; color:#ff963c }
    .share section { padding:0 56px; font:400 39px/1.2 var(--mono); color:var(--P) }
    .share section:last-child { font:400 46px/1.2 var(--serif); color:var(--D) }
    .share b { display:block; font:700 29px/1.4 var(--app); color:var(--A); padding-bottom:16px;
      border-bottom:2px solid color-mix(in srgb,currentColor 45%,transparent) }
    .share section:last-child b { color:var(--blue) }
    .share h1,.share p { display:flex; align-items:center; height:111px; margin:0; font:inherit }
    .share section:last-child h1 { font:750 52px/1 var(--ui); font-variation-settings:"opsz" 24; letter-spacing:-.027em }
    .share p { margin:0 -56px; padding:0 56px; background:#ff963c24 }
    .share section:last-child p { padding-top:8px; background:#0f52a11a }
  `);
  // Read the actual wordmark, field note and rendered paragraph from the demo.
  await wc.executeJavaScript(`(async () => {
    const art = document.createElement('div');
    art.className = 'share';
    const header = document.createElement('header');
    header.append(document.querySelector('.brand svg').cloneNode(true), document.querySelector('.brand').innerText.trim());
    art.append(header);
    for (const label of ['Markdown', 'Reader']) {
      const section = document.createElement('section');
      const name = document.createElement('b');
      name.textContent = label;
      section.append(name);
      if (label === 'Reader') {
        const title = document.querySelector('#demoOut h1').cloneNode(true);
        const sentence = document.querySelector('#demoOut p').cloneNode(true);
        const line = document.createElement('span');
        line.append(...sentence.childNodes);
        sentence.append(line);
        section.append(title, sentence);
      } else {
        const [heading, sentence] = document.getElementById('demoSrc').value.split('\\n\\n');
        const title = document.createElement('h1');
        const line = document.createElement('p');
        title.textContent = heading;
        line.textContent = sentence;
        section.append(title, line);
      }
      art.append(section);
    }
    document.body.append(art);
    art.getBoundingClientRect();
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  })()`);
  const png = (await wc.capturePage()).toPNG();
  if (png.readUInt32BE(16) !== 1200 || png.readUInt32BE(20) !== 630) throw Error('Expected 1200 × 630');
  fs.writeFileSync(path.join(site, 'assets/plainhand-share.png'), png);
}
render().then(() => app.exit(), err => { console.error(err); app.exit(1); });
