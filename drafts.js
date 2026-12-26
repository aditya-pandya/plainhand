(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PlainhandDrafts = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  // Browser drafts. Each tab writes to its own draft, so two tabs never overwrite each other's text.
  // A browser lock held for the life of the tab says who owns a draft. A tab that opens a draft another
  // tab owns shows a copy, and its first edit starts a separate draft.
  const DRAFT = 'plainhand.draft.';
  const POSITION = 'plainhand.draftPosition.';
  const LAST = 'plainhand.lastDraft'; // what a new tab opens; '' after New
  const TAB = 'plainhand.tabDraft'; // sessionStorage: the same for a reload of this tab
  const LOCK = 'plainhand-draft-';
  const KEEP_FILE_COPIES_FOR = 7 * 24 * 60 * 60 * 1000;
  const CONTENT = ['markdown', 'name', 'filePath', 'kind', 'lastSavedMarkdown', 'lastDiskContent'];

  const text = value => (typeof value === 'string' ? value : '');
  const sameContent = (a, b) => CONTENT.every(key => text(a?.[key]) === text(b?.[key]));
  // A copy of a file with no changes can be opened again. Anything else exists only here.
  const isUnique = record => Boolean(record.markdown.trim()) && (!record.name || record.markdown !== record.lastSavedMarkdown);
  function parse(raw) {
    try {
      const record = JSON.parse(raw);
      return record?.version === 1 && typeof record.markdown === 'string' ? record : null;
    } catch { return null; }
  }
  /** The first line with words in it, without Markdown marks. */
  function title(record) {
    for (const line of record.markdown.split('\n')) {
      const words = line.replace(/^[\s>#*+-]+|^\s*\d+[.)]\s+/g, '').replace(/^\[[ xX]\]\s*/, '').replace(/[*_`~]+/g, '')
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').trim();
      if (/[\p{L}\p{N}]/u.test(words)) return words.length > 60 ? words.slice(0, 59).trimEnd() + '…' : words;
    }
    return 'Untitled';
  }

  function create({ local, session, locks = null, now = Date.now, newId }) {
    let id = '';
    let owned = false;
    let startedHere = false; // not copied from another tab, which only matters without locks
    let shown = null; // the stored draft this tab last read or wrote
    let turn = 0;
    let release = () => {};
    let open = new Set(); // drafts other tabs held when last checked

    const read = draftId => { try { return parse(local.getItem(DRAFT + draftId)); } catch { return null; } };
    const quietly = action => { try { action(); } catch { /* optional */ } };
    const stamp = () => Math.max(now(), (shown?.savedAt || 0) + 1);
    function list() {
      const found = [];
      try {
        for (let index = 0; index < local.length; index += 1) {
          const key = local.key(index);
          if (!key?.startsWith(DRAFT)) continue;
          const record = read(key.slice(DRAFT.length));
          if (record) found.push({ id: key.slice(DRAFT.length), record });
        }
      } catch { /* storage unavailable */ }
      return found.sort((a, b) => (b.record.savedAt || 0) - (a.record.savedAt || 0));
    }
    function drop(draftId) {
      local.removeItem(DRAFT + draftId);
      local.removeItem(POSITION + draftId);
    }
    /** Storage is small. Copies of unchanged files make room before a save is allowed to fail. */
    function store(draftId, value) {
      const attempt = () => local.setItem(DRAFT + draftId, value);
      try { attempt(); return; } catch (error) {
        const spare = list().filter(item => item.id !== draftId && item.id !== id && !open.has(item.id) && !isUnique(item.record)).reverse();
        for (const item of spare) {
          drop(item.id);
          try { attempt(); return; } catch { /* still full */ }
        }
        throw error;
      }
    }
    function remember(value) {
      quietly(() => local.setItem(LAST, value));
      quietly(() => session.setItem(TAB, value));
    }

    /** Work on this draft. A draft that already exists is only owned once no other tab holds it. */
    function claim(draftId, record, { sameTab = false } = {}) {
      release();
      const mine = ++turn;
      id = draftId;
      shown = record;
      startedHere = !record;
      owned = !record || (!locks && sameTab);
      release = () => {};
      if (!locks) return;
      const stop = new AbortController();
      let letGo;
      const held = new Promise(resolve => { letGo = resolve; });
      release = () => { stop.abort(); letGo(); };
      Promise.resolve(locks.request(LOCK + draftId, { signal: stop.signal }, () => {
        if (mine !== turn) return undefined;
        if (!owned) {
          // The other tab closed. Carry on with its draft only if it is still the text shown here.
          const current = read(draftId);
          if (current && current.savedAt !== shown?.savedAt) return undefined;
          owned = true;
        }
        return held;
      })).catch(() => {});
    }
    const startNew = () => claim(newId(), null);

    function load() {
      let tab = null, last = null;
      quietly(() => { tab = session.getItem(TAB); });
      quietly(() => { last = local.getItem(LAST); });
      let draftId = tab && read(tab) ? tab : '';
      if (!draftId && tab !== '' && last !== '') draftId = last && read(last) ? last : list()[0]?.id || '';
      if (!draftId) { startNew(); return null; }
      const record = read(draftId);
      claim(draftId, record, { sameTab: draftId === tab });
      quietly(() => session.setItem(TAB, draftId));
      return record;
    }

    /** Save this tab's text. Throws when storage is full, leaving the previous save in place. */
    function write(snapshot) {
      let separate = false;
      // Without locks, a changed time is the only sign that another tab uses the same draft.
      if (!locks && owned && shown) { const current = read(id); if (current && current.savedAt !== shown.savedAt) owned = false; }
      if (!owned) {
        if (shown && sameContent(shown, snapshot)) return { separate };
        separate = Boolean(locks && shown && snapshot.markdown);
        startNew();
      }
      if (!snapshot.markdown && !snapshot.name) { clear(); return { separate: false }; }
      const record = { ...snapshot, version: 1, savedAt: stamp() };
      store(id, JSON.stringify(record));
      shown = record;
      remember(id);
      return { separate };
    }
    /**
     * New: forget this tab's own draft. A copy of another tab's draft is only let go. Without locks a
     * duplicated tab looks like the first one, so only a draft that this page started is removed.
     */
    function clear() {
      const alone = locks || (startedHere && read(id)?.savedAt === shown?.savedAt);
      if (owned && alone) { drop(id); shown = null; } else startNew();
      remember('');
    }

    /**
     * Bring over what an earlier version saved. `old` holds the stored values that `record` was read from.
     * They go once the new copy is stored, unless a tab with the earlier version has saved again since.
     */
    function importLegacy(record, position, old) {
      const removeOld = () => old.forEach(([key, value]) => { if (local.getItem(key) === value) local.removeItem(key); });
      const twin = list().find(item => sameContent(item.record, record));
      const draftId = twin?.id || newId();
      if (!twin) {
        const value = JSON.stringify({ ...record, version: 1, savedAt: stamp() });
        try { store(draftId, value); } catch {
          // There may only be room for one copy.
          removeOld();
          try { local.setItem(DRAFT + draftId, value); } catch (error) {
            old.forEach(([key, value]) => quietly(() => { if (local.getItem(key) === null) local.setItem(key, value); }));
            throw error;
          }
        }
        if (position) quietly(() => local.setItem(POSITION + draftId, JSON.stringify(position)));
      }
      removeOld();
      quietly(() => local.setItem(LAST, draftId));
      return draftId;
    }

    async function refreshOpen() {
      if (!locks?.query) return open;
      try {
        const { held = [] } = await locks.query();
        open = new Set(held.map(lock => lock.name).filter(name => name.startsWith(LOCK)).map(name => name.slice(LOCK.length)));
        if (owned) open.delete(id);
      } catch { /* keep the last answer */ }
      return open;
    }
    /** Remove old copies of unchanged files. Text that exists only here is never removed. */
    async function tidy() {
      if (!locks?.query) return;
      await refreshOpen();
      let last = '';
      quietly(() => { last = local.getItem(LAST); });
      list().forEach(item => {
        if (item.id === id || item.id === last || open.has(item.id) || isUnique(item.record)) return;
        if (now() - (item.record.savedAt || 0) > KEEP_FILE_COPIES_FOR) quietly(() => drop(item.id));
      });
    }

    return {
      load, write, clear, importLegacy, tidy, refreshOpen,
      savePosition(position) { if (owned && shown) local.setItem(POSITION + id, JSON.stringify(position)); },
      loadPosition() { try { return JSON.parse(local.getItem(POSITION + id)); } catch { return null; } },
      /** Other drafts whose text exists nowhere else. */
      others() {
        return list().filter(item => item.id !== id && isUnique(item.record))
          .map(item => ({ id: item.id, title: title(item.record), name: item.record.name || '', savedAt: item.record.savedAt || 0, open: open.has(item.id) }));
      },
      openDraft(draftId) {
        const record = read(draftId);
        if (!record) return null;
        claim(draftId, record);
        remember(draftId);
        return record;
      },
      /**
       * Delete a draft that was listed with this time. Returns how to undo it, or null when another tab
       * has it open or has changed it since.
       */
      async remove(draftId, savedAt) {
        const take = () => {
          const record = read(draftId);
          if (!record || (record.savedAt || 0) !== savedAt) return null;
          const kept = [DRAFT, POSITION].map(prefix => [prefix, local.getItem(prefix + draftId)]).filter(([, value]) => value !== null);
          drop(draftId);
          return () => {
            const target = read(draftId) ? newId() : draftId; // another tab may have saved under it again
            kept.forEach(([prefix, value]) => local.setItem(prefix + target, value));
            return target;
          };
        };
        return locks ? locks.request(LOCK + draftId, { ifAvailable: true }, lock => (lock ? take() : null)) : take();
      },
      clearAll() {
        const keys = [];
        for (let index = 0; index < local.length; index += 1) keys.push(local.key(index));
        keys.filter(key => key?.startsWith(DRAFT) || key?.startsWith(POSITION) || key === LAST).forEach(key => local.removeItem(key));
        shown = null;
        quietly(() => session.setItem(TAB, ''));
      },
      /** True when the draft behind this tab has gone, for example cleared from another tab. */
      isGone() { return Boolean(shown) && !read(id); },
      forget() { shown = null; },
      /** Back from the browser's page cache: another tab may have moved on. */
      resume() { if (shown) claim(id, shown, { sameTab: true }); },
      get id() { return id; },
      get owned() { return owned; }
    };
  }
  return { create, title, isUnique };
});
