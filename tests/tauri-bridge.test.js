const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../src-tauri/tauri-bridge.js'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

/** Runs the real bridge against stand-in answers from the Rust side. */
function bridge(answers) {
  const calls = [];
  const listeners = {};
  const window = { __TAURI__: {
    core: { invoke: async (name, options) => { calls.push([name, options]); return structuredClone(answers[name]); } },
    event: { listen: async (name, callback) => { listeners[name] = callback; return () => { delete listeners[name]; }; } }
  } };
  vm.runInNewContext(source, { window, performance, console });
  return { api: window.desktopBridge, calls, listeners };
}
const plain = value => JSON.parse(JSON.stringify(value));

test('Save passes on what the Rust side found', async () => {
  for (const [answer, expected] of [
    [['saved', null], { canceled: false, filePath: '/notes/a.md' }],
    [['conflict', 'on disk'], { conflict: true, diskContent: 'on disk' }],
    [['conflict', ''], { conflict: true, diskContent: '' }],
    [['conflict', null], { conflict: true, diskContent: null }],
    [['moved', null], { conflict: true, requiresSaveAs: true }]
  ]) {
    const { api, calls } = bridge({ write_document: answer });
    assert.deepEqual(plain(await api.writeFile({ filePath: '/notes/a.md', content: 'new', expectedContent: 'old' })), expected);
    assert.deepEqual(plain(calls), [['write_document', { filePath: '/notes/a.md', content: 'new', expectedContent: 'old', force: false }]]);
  }
});

test('files opened at launch arrive, and one that failed is reported beside them', async () => {
  const file = { filePath: '/notes/link.md', targetPath: '/notes/page.html', name: 'link.md', content: 'x' };
  for (const [pending, opened, failures] of [
    [{ file, failed: false }, ['html'], 0],
    [{ file: null, failed: true }, [], 1],
    [{ file, failed: true }, ['html'], 1],
    [{ file: null, failed: false }, [], 0]
  ]) {
    const { api, listeners } = bridge({ take_pending_open_file: pending });
    const kinds = []; let failed = 0;
    api.onOpenFileFailed(() => { failed += 1; });
    api.onOpenFile(item => kinds.push(item.kind));
    await tick(); await tick();
    assert.deepEqual(kinds, opened); assert.equal(failed, failures);
    listeners['open-file']({ payload: { ...file, targetPath: '/notes/b.md' } });
    assert.equal(kinds.at(-1), 'markdown', 'and files opened later still do');
  }
});
