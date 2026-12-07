const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveUserDataPath } = require('../electron/user-data');

// Uses a temporary appData folder only, never real user data.
function withAppData(folders, run) {
  const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'plainhand-userdata-'));
  try {
    folders.forEach((name) => fs.mkdirSync(path.join(appData, name)));
    run(appData);
  } finally { fs.rmSync(appData, { recursive: true, force: true }); }
}

test('prefers an existing Inkdown folder', () => withAppData(['Inkdown', 'Asterism'], (appData) => {
  assert.equal(resolveUserDataPath(appData), path.join(appData, 'Inkdown'));
}));
test('falls back to an existing Plainhand folder', () => withAppData(['Asterism'], (appData) => {
  assert.equal(resolveUserDataPath(appData), path.join(appData, 'Asterism'));
}));
test('returns null on a fresh install so Electron uses the default Plainhand folder', () => withAppData([], (appData) => {
  assert.equal(resolveUserDataPath(appData), null);
}));
