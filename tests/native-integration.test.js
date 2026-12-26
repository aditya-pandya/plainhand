const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { RecentFiles } = require('../electron/recent-files');
const { pdfFilename, pdfOptions } = require('../electron/pdf');
const { validateFeedURL } = require('../electron/updates');
const { notarizationCredentials } = require('../scripts/release-mac');

test('recent files use opaque IDs, are deduplicated, persisted, bounded and clearable', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'plainhand-recent-test-'));
  try {
    const storage = path.join(directory, 'recent.json');
    let files = new RecentFiles(storage);
    const first = path.join(directory, 'first.md');
    const id = files.record(first);
    assert.ok(id && !id.includes(directory));
    assert.equal(files.record(first), id);
    assert.equal(files.record(path.join(directory, 'other.pdf')), undefined);
    assert.equal(files.resolve(first), undefined);
    assert.deepEqual(files.list(), [{ id, name: 'first.md' }]);
    files = new RecentFiles(storage);
    assert.equal(files.resolve(id), first);
    for (let i = 0; i < 24; i++) files.record(path.join(directory, i + '.markdown'));
    assert.equal(files.list().length, 20);
    assert.equal(files.resolve(id), undefined);
    files.clear();
    assert.deepEqual(new RecentFiles(storage).list(), []);
    // Failed metadata writes do not break an already completed document save.
    const unavailable = new RecentFiles(directory);
    assert.ok(unavailable.record(first));
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('PDF filename and options avoid path traversal, URL templates and injected markup', () => {
  assert.equal(pdfFilename('notes.md'), 'notes.pdf');
  assert.equal(pdfFilename('../../notes.md'), '.._.._notes.pdf');
  assert.equal(pdfFilename(''), 'Untitled.pdf');
  const header = pdfOptions({ name: '<b> & "title".md', headerFooter: true });
  assert.equal(header.printBackground, false);
  assert.ok(header.headerTemplate.includes('&lt;b&gt; &amp; &quot;title&quot;'));
  assert.ok(header.footerTemplate.includes('pageNumber'));
  assert.equal(pdfOptions({ headerFooter: 'true' }).displayHeaderFooter, false);
});

test('updates require HTTPS with no credentials/query and notarization requires complete credentials', () => {
  assert.equal(validateFeedURL('https://example.org/updates/feed.json'), 'https://example.org/updates/feed.json');
  for (const invalid of ['http://example.org', 'https://user:pw@example.org', 'https://example.org?q=secret', 'file:///tmp/feed.json', '']) {
    assert.throws(() => validateFeedURL(invalid));
  }
  assert.throws(() => notarizationCredentials({}));
  assert.throws(() => notarizationCredentials({ APPLE_ID: 'test', APPLE_KEYCHAIN_PROFILE: 'other' }));
  assert.deepEqual(notarizationCredentials({ APPLE_KEYCHAIN_PROFILE: 'profile' }), { keychainProfile: 'profile' });
});

test('static update feed targets the versioned signed release ZIP', () => {
  const { makeUpdateFeed } = require('../scripts/release-mac');
  const version = '1.6.0-preview.1';
  const feed = makeUpdateFeed(version, '2026-12-19T00:00:00.000Z');
  assert.equal(feed.currentRelease, version);
  assert.equal(feed.releases[0].version, version);
  assert.deepEqual(feed.releases[0].updateTo, {
    version, name: 'Plainhand ' + version, notes: '', pub_date: '2026-12-19T00:00:00.000Z',
    url: 'https://github.com/aditya-pandya/plainhand/releases/download/v1.6.0-preview.1/Plainhand-1.6.0-preview.1-arm64.zip'
  });
});

test('auto updater checks only on opt-in or manual action, persists preference and prompts before install', async () => {
  const { EventEmitter } = require('node:events');
  const { createUpdateController } = require('../electron/updates');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'plainhand-update-test-'));
  try {
    const preferencesPath = path.join(directory, 'prefs.json');
    const autoUpdater = new EventEmitter();
    let feedURL, checks = 0, installs = 0, discard = false;
    const messages = [];
    autoUpdater.setFeedURL = options => { feedURL = options; };
    autoUpdater.checkForUpdates = () => { checks++; };
    autoUpdater.quitAndInstall = () => { installs++; };
    let pending = null;
    const options = {
      autoUpdater, feed: 'https://example.org/feed.json', preferencesPath,
      refreshMenu() {}, confirmDiscardChanges: () => discard,
      dialog: { showMessageBox: async options => { messages.push(options); return { response: 0 }; } },
      scheduleTimeout(fn, delay) {
        pending = { fn, delay, unref() {} };
        return pending;
      },
      cancelTimeout() { pending = null; }
    };
    const controller = createUpdateController(options);
    assert.deepEqual(feedURL, { url: options.feed, serverType: 'json' });
    assert.equal(pending, null);
    assert.equal(checks, 0);
    controller.menuItems()[1].click();
    assert.equal(checks, 1);
    assert.equal(controller.menuItems()[1].enabled, false);
    autoUpdater.emit('update-not-available');
    assert.equal(messages.length, 1);
    controller.menuItems()[0].click({ checked: true });
    assert.equal(JSON.parse(fs.readFileSync(preferencesPath)).enabled, true);
    assert.equal(pending.delay, 30000);
    pending.fn();
    assert.equal(checks, 2);
    assert.equal(pending.delay, 86400000);
    autoUpdater.emit('update-downloaded');
    await Promise.resolve();
    assert.equal(installs, 0);
    controller.menuItems()[1].click();
    assert.equal(installs, 0);
    discard = true;
    controller.menuItems()[1].click();
    assert.equal(installs, 1);
    controller.menuItems()[0].click({ checked: false });
    assert.equal(pending, null);
    assert.equal(JSON.parse(fs.readFileSync(preferencesPath)).enabled, false);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('saving goes only to the file that was opened, even when its name is a link', async () => {
  const { DocumentFiles } = require('../electron/document-files');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'plainhand-link-test-'));
  try {
    const at = name => path.join(folder, name), read = name => fs.readFileSync(at(name), 'utf8');
    fs.writeFileSync(at('note.md'), 'note'); fs.writeFileSync(at('other.md'), 'other'); fs.writeFileSync(at('settings'), 'plain');
    const files = new DocumentFiles(), link = at('link.md'), save = options => files.write(link, 'edited', { expectedContent: 'note', ...options });
    const open = async name => { const file = await files.read(at(name)); files.remember(at(name), file.target); return file.content; };
    await assert.rejects(save(), /opened or saved/);
    fs.symlinkSync(at('note.md'), link);
    assert.equal(await open('link.md'), 'note');
    assert.deepEqual(await save(), { canceled: false }); assert.equal(read('note.md'), 'edited'); assert.ok(fs.lstatSync(link).isSymbolicLink());
    assert.deepEqual(await save(), { conflict: true, diskContent: 'edited' });
    assert.deepEqual(await save({ expectedContent: 'edited' }), { canceled: false });
    // Pointed at another file, or at nothing: never written, even when asked to overwrite.
    for (const name of ['other.md', 'gone.md']) {
      fs.unlinkSync(link); fs.symlinkSync(at(name), link);
      assert.deepEqual(await save({ force: true }), { conflict: true, requiresSaveAs: true });
    }
    assert.equal(read('other.md'), 'other'); assert.equal(fs.existsSync(at('gone.md')), false);
    // A Markdown name that leads to something else can be read but not saved in place.
    fs.unlinkSync(link); fs.symlinkSync(at('settings'), link);
    assert.equal(await open('link.md'), 'plain'); await assert.rejects(save({ force: true })); assert.equal(read('settings'), 'plain');
    // A deleted file can be written again where it was.
    await open('other.md'); fs.unlinkSync(at('other.md'));
    assert.deepEqual(await files.write(at('other.md'), 'back', { expectedContent: 'other' }), { conflict: true });
    assert.deepEqual(await files.write(at('other.md'), 'back', { force: true }), { canceled: false }); assert.equal(read('other.md'), 'back');
    fs.mkdirSync(at('folder.md')); await assert.rejects(files.read(at('folder.md')), /document file/);
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});
