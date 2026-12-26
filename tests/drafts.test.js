const test = require('node:test');
const assert = require('node:assert/strict');
const { create, title } = require('../drafts.js');

const tick = () => new Promise(resolve => setImmediate(resolve));
function storage(limit = Infinity) {
  const map = new Map();
  return {
    map, limit,
    get length() { return map.size; },
    key: index => [...map.keys()][index] ?? null,
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem(key, value) {
      let used = 0;
      map.forEach((stored, name) => { if (name !== key) used += name.length + stored.length; });
      if (used + key.length + value.length > this.limit) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      map.set(key, String(value));
    },
    removeItem: key => { map.delete(key); }
  };
}
function lockManager() {
  const queues = new Map();
  const next = name => {
    const queue = queues.get(name);
    if (!queue?.length || queue[0].running) return;
    const entry = queue[0];
    entry.running = true;
    Promise.resolve().then(entry.run).then(result => { queue.shift(); entry.done(result); next(name); });
  };
  return {
    request(name, { signal, ifAvailable }, run) {
      if (ifAvailable && queues.get(name)?.length) return Promise.resolve(run(null));
      return new Promise((done, fail) => {
        if (!queues.has(name)) queues.set(name, []);
        const entry = { run: () => run({ name }), done, running: false };
        queues.get(name).push(entry);
        signal?.addEventListener('abort', () => {
          if (entry.running) return;
          queues.set(name, queues.get(name).filter(item => item !== entry));
          fail(new Error('aborted'));
        });
        next(name);
      });
    },
    query: async () => ({ held: [...queues].filter(([, queue]) => queue[0]?.running).map(([name]) => ({ name })) })
  };
}
let ids = 0;
let clock = 1000;
function browser({ limit, locks = lockManager() } = {}) {
  const local = storage(limit);
  return {
    local, locks,
    /** Closing a tab lets go of its locks and nothing else, as a browser does. */
    tab(session = storage()) {
      let close;
      const closed = new Promise(resolve => { close = resolve; });
      const own = locks && { query: locks.query, request: (name, options, run) => locks.request(name, options, lock => Promise.race([run(lock), closed])) };
      const drafts = create({ local, session, locks: own, now: () => (clock += 1), newId: () => `d${ids += 1}` });
      return Object.assign(drafts, { session, close: async () => { close(); await tick(); await tick(); } });
    }
  };
}
const draft = (markdown, rest = {}) => ({ markdown, name: '', filePath: '', kind: '', lastSavedMarkdown: '', lastDiskContent: '', positionId: 'p', ...rest });
const file = (markdown, saved = markdown) => draft(markdown, { name: 'a.md', lastSavedMarkdown: saved });
const texts = b => [...b.local.map].filter(([key]) => key.startsWith('plainhand.draft.')).map(([, value]) => JSON.parse(value).markdown).sort();

test('one tab keeps one draft across edits and a reload', async () => {
  const b = browser(), first = b.tab();
  assert.equal(first.load(), null); await tick();
  first.write(draft('one')); first.write(draft('one two'));
  assert.deepEqual(texts(b), ['one two']);
  await first.close();
  const reloaded = b.tab(first.session);
  assert.equal(reloaded.load().markdown, 'one two'); await tick();
  assert.deepEqual(reloaded.write(draft('one two three')), { separate: false });
  assert.deepEqual(texts(b), ['one two three'], 'the reload carries on with the same draft');
});

test('two tabs never overwrite each other', async () => {
  const b = browser(), first = b.tab(); first.load(); await tick(); first.write(draft('shared'));
  const second = b.tab();
  assert.equal(second.load().markdown, 'shared', 'a new tab shows the last draft'); await tick();
  assert.equal(second.owned, false);
  assert.deepEqual(second.write(draft('shared')), { separate: false }, 'looking at it saves nothing');
  assert.deepEqual(texts(b), ['shared']);
  assert.deepEqual(second.write(draft('shared, second tab')), { separate: true });
  assert.deepEqual(second.write(draft('shared, second tab!')), { separate: false }, 'said once');
  first.write(draft('shared, first tab'));
  assert.deepEqual(texts(b), ['shared, first tab', 'shared, second tab!']);
});

test('a waiting tab takes over only text that has not moved on', async () => {
  for (const moved of [false, true]) {
    const b = browser(), first = b.tab(); first.load(); await tick(); first.write(draft('text'));
    const second = b.tab(); second.load(); await tick();
    if (moved) first.write(draft('text, newer'));
    await first.close();
    second.write(draft('text, second'));
    assert.deepEqual(texts(b), moved ? ['text, newer', 'text, second'] : ['text, second']);
  }
});

test('New stays blank and leaves other tabs alone', async () => {
  const b = browser(), first = b.tab(); first.load(); await tick(); first.write(draft('keep me'));
  const second = b.tab(); second.load(); await tick();
  second.clear();
  assert.deepEqual(texts(b), ['keep me']);
  assert.equal(b.tab(second.session).load(), null, 'a reload stays blank');
  assert.equal(b.tab().load(), null, 'and so does a new tab');
  assert.equal(b.tab(first.session).load().markdown, 'keep me');
  second.write(draft('fresh')); second.write(draft(''));
  assert.deepEqual(texts(b), ['keep me'], 'deleting everything removes only this tab’s draft');
});

test('undo after New saves the text again', async () => {
  const b = browser(), first = b.tab(); first.load(); await tick();
  first.write(draft('text')); first.clear(); assert.deepEqual(texts(b), []);
  first.write(draft('text')); assert.deepEqual(texts(b), ['text']);
});

test('unique writing is listed, opened, deleted and restored', async () => {
  const b = browser(), first = b.tab(); first.load(); await tick(); first.write(draft('# Shopping *list*\n\neggs'));
  const second = b.tab(); second.load(); second.clear(); await tick(); second.write(file('from a file'));
  const third = b.tab(); third.load(); third.clear(); await tick(); await third.refreshOpen();
  assert.deepEqual(third.others().map(item => [item.title, item.open]), [['Shopping list', true]], 'unchanged file copies are not listed');
  const [{ id, savedAt }] = third.others();
  assert.equal(await third.remove(id, savedAt), null, 'a draft open in another tab is not deleted');
  assert.equal(third.others().length, 1);
  assert.equal(third.openDraft(id).markdown, '# Shopping *list*\n\neggs'); await tick();
  assert.equal(third.owned, false, 'still open in the first tab');
});

test('a closed draft can be deleted and brought back without touching newer writing', async () => {
  for (const locks of [undefined, null]) {
    const b = browser({ locks }), first = b.tab(); first.load(); await tick(); first.write(draft('old')); await first.close();
    const blank = () => { const session = storage(); session.setItem('plainhand.tabDraft', ''); return session; };
    const settings = b.tab(blank()); settings.load(); await tick();
    const [{ id, savedAt }] = settings.others();
    const undo = await settings.remove(id, savedAt); assert.deepEqual(texts(b), []);
    assert.equal(undo(), id); assert.deepEqual(texts(b), ['old']);

    // Changed since the list was drawn: kept.
    const editor = b.tab(blank()); editor.load(); editor.openDraft(id); await tick(); await tick(); editor.write(draft('newer'));
    if (locks === undefined) { assert.equal(editor.id, id); await editor.close(); assert.equal(await settings.remove(id, savedAt), null); assert.deepEqual(texts(b), ['newer']); }

    // Deleted, saved again by another tab under the same name, then undone: both stay.
    const now = settings.others().find(item => item.id === id), again = await settings.remove(id, now.savedAt);
    b.local.setItem(`plainhand.draft.${id}`, JSON.stringify({ ...draft('typed after'), version: 1, savedAt: clock += 1 }));
    const restored = again(); assert.notEqual(restored, id); assert.ok(texts(b).includes('typed after')); assert.equal(JSON.parse(b.local.getItem(`plainhand.draft.${restored}`)).savedAt, now.savedAt);
  }
});

test('without locks, New in a duplicated tab leaves the first tab’s draft alone', () => {
  const b = browser({ locks: null }), first = b.tab(); first.load(); first.write(draft('text'));
  const copied = storage(); first.session.map.forEach((value, key) => copied.map.set(key, value));
  const duplicate = b.tab(copied); duplicate.load();
  first.write(draft('text, and more')); duplicate.clear();
  assert.deepEqual(texts(b), ['text, and more']);
  duplicate.write(draft('something else')); assert.deepEqual(texts(b), ['something else', 'text, and more']);
  first.clear(); assert.deepEqual(texts(b), ['something else'], 'a draft started here is still forgotten');
});

test('a full browser drops unchanged file copies, never unique writing', async () => {
  const b = browser(), other = b.tab(); other.load(); await tick(); other.write(draft('u'.repeat(300)));
  const copy = b.tab(); copy.load(); copy.clear(); await tick(); copy.write(file('f'.repeat(300))); await copy.close();
  const blank = storage(); blank.setItem('plainhand.tabDraft', '');
  const tab = b.tab(blank); tab.load(); await tick(); tab.write(draft('small'));
  b.local.limit = [...b.local.map].reduce((sum, [key, value]) => sum + key.length + value.length, 0) + 50;
  tab.write(draft('n'.repeat(400)));
  assert.deepEqual(texts(b).map(value => value[0]), ['n', 'u']);
  assert.throws(() => tab.write(draft('n'.repeat(4000))), { name: 'QuotaExceededError' });
  assert.deepEqual(texts(b).map(value => value.length), [400, 300], 'the previous save stays');
});

test('an earlier version’s draft moves over once, even with room for one copy', async () => {
  const stored = (b, ...keys) => keys.map(key => [key, b.local.getItem(key)]);
  for (const tight of [false, true]) {
    const b = browser();
    const old = draft('old text '.repeat(40)); b.local.setItem('inkdown.draftSnapshot', JSON.stringify(old)); b.local.setItem('inkdown.doc', old.markdown);
    if (tight) b.local.limit = 1200;
    const tab = b.tab(); tab.importLegacy(old, { version: 1, positionId: 'p' }, stored(b, 'inkdown.draftSnapshot', 'inkdown.doc'));
    assert.equal(b.local.getItem('inkdown.draftSnapshot'), null); assert.equal(b.local.getItem('inkdown.doc'), null);
    assert.equal(tab.load().markdown, old.markdown); assert.equal(tab.loadPosition().positionId, 'p');
    b.local.setItem('inkdown.draftSnapshot', JSON.stringify(old)); tab.importLegacy(old, null, stored(b, 'inkdown.draftSnapshot'));
    assert.equal(texts(b).length, 1, 'the same text is not added twice');
  }
  const b = browser(); b.local.setItem('inkdown.doc', 'x'.repeat(200)); b.local.limit = 260;
  assert.throws(() => b.tab().importLegacy(draft('x'.repeat(200)), null, stored(b, 'inkdown.doc')));
  assert.equal(b.local.getItem('inkdown.doc').length, 200, 'nothing is lost when it does not fit');
  // A tab with the earlier version saves again while its draft is being moved.
  const busy = browser(); busy.local.setItem('inkdown.doc', 'first'); const read = stored(busy, 'inkdown.doc');
  busy.local.setItem('inkdown.doc', 'first and more'); busy.tab().importLegacy(draft('first'), null, read);
  assert.deepEqual(texts(busy), ['first']); assert.equal(busy.local.getItem('inkdown.doc'), 'first and more', 'newer writing waits for the next visit');
});

test('clearing everything is noticed by other tabs, and typing saves again', async () => {
  const b = browser(), first = b.tab(); first.load(); await tick(); first.write(draft('first'));
  const second = b.tab(); second.load(); second.clear(); await tick(); second.write(draft('second'));
  second.clearAll();
  assert.deepEqual(texts(b), []); assert.equal(first.isGone(), true); assert.equal(second.isGone(), false);
  assert.equal(b.tab(second.session).load(), null);
  first.write(draft('first!')); assert.deepEqual(texts(b), ['first!']); assert.equal(first.isGone(), false);
});

test('only old, closed, unchanged file copies are tidied', async () => {
  const b = browser();
  const make = async record => { const tab = b.tab(); tab.load(); tab.clear(); await tick(); tab.write(record); return tab; };
  await (await make(file('stale copy'))).close();
  await (await make(file('edited', 'saved'))).close();
  await make(file('open copy'));
  const last = await make(draft('last'));
  await tick(); clock += 8 * 24 * 60 * 60 * 1000;
  await last.tidy();
  assert.deepEqual(texts(b), ['edited', 'last', 'open copy']);
});

test('without locks, edits never land in a draft another tab is using', async () => {
  const b = browser({ locks: null }), first = b.tab(); first.load(); first.write(draft('text'));
  const second = b.tab(); second.load(); second.write(draft('text, second'));
  const copied = storage(); first.session.map.forEach((value, key) => copied.map.set(key, value));
  const duplicate = b.tab(copied); duplicate.load(); duplicate.write(draft('text, duplicate'));
  first.write(draft('text, first'));
  assert.deepEqual(texts(b), ['text, duplicate', 'text, first', 'text, second']);
  const reloaded = b.tab(first.session); reloaded.load(); reloaded.write(draft('text, first!'));
  assert.equal(texts(b).length, 3, 'a reload does not pile up copies');
});

test('titles read as plain words', () => {
  assert.equal(title({ markdown: '\n---\n\n## **Plan** for `v2`' }), 'Plan for v2');
  assert.equal(title({ markdown: '- [ ] [Buy](https://x.y) milk' }), 'Buy milk');
  assert.equal(title({ markdown: '1. First' }), 'First');
  assert.equal(title({ markdown: '***' }), 'Untitled');
});
