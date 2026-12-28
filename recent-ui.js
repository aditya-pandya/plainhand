(function () {
    'use strict';

    const POSITIONS_KEY = 'plainhand.recentPositions';
    const MAX_TRACKED = 8;
    const DB_NAME = 'plainhand-recent';
    const STORE = 'files';

    let dialog = null;
    let listEl = null;
    let emptyEl = null;
    let clearButton = null;
    let closeButton = null;
    let openButton = null;
    let opener = null;
    let entries = new Map();
    let activeId = null;
    let activeRevision = -1;
    let undoId = null;
    let openToken = 0;
    let dialogBusy = false;
    let scrollTimer = 0;
    let dbPromise = null;
    let clearEpoch = 0;
    let clearing = false;

    const bridge = () => window.desktopBridge;
    const isDesktop = () => Boolean(bridge()?.listRecentFiles && bridge()?.openRecentFile);
    const isBrowser = () => !bridge() && typeof indexedDB !== 'undefined' && typeof window.showOpenFilePicker === 'function';
    const supported = () => isDesktop() || isBrowser();
    const say = (message, options) => { if (typeof announce === 'function') announce(message, options); };
    const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');

    // ---- Reader positions: opaque id -> block anchor, no paths or text ----

    function readPositions() {
        try {
            const value = JSON.parse(localStorage.getItem(POSITIONS_KEY) || '{}');
            return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
        } catch (error) { return {}; }
    }

    function writePositions(map) {
        const kept = {};
        Object.keys(map).sort((a, b) => (map[b]?.t || 0) - (map[a]?.t || 0)).slice(0, MAX_TRACKED).forEach((id) => { kept[id] = map[id]; });
        try { localStorage.setItem(POSITIONS_KEY, JSON.stringify(kept)); } catch (error) { /* optional */ }
    }

    function dropPositions(ids) {
        const map = readPositions();
        ids.forEach((id) => { delete map[id]; });
        writePositions(map);
    }

    function validPosition(p) {
        return Boolean(p) && [p.index, p.count, p.offset, p.fraction].every(Number.isFinite) &&
            p.index >= 0 && p.count > 0 && p.offset >= 0 && p.fraction >= 0 && p.fraction <= 1;
    }

    // ---- Active document identity ----

    function setNative(id) {
        try { bridge()?.setActiveFile?.(id)?.catch?.(() => {}); } catch (error) { /* optional */ }
    }

    function forget() {
        activeId = null;
        setNative(null);
    }

    function stillActive() {
        if (!activeId) return false;
        if (state.documentRevision !== activeRevision) { // the document was replaced outside the open/save paths
            forget();
            return false;
        }
        return true;
    }

    function activate(id) {
        activeId = id;
        activeRevision = state.documentRevision;
        undoId = null;
        setNative(id);
    }

    function savePosition() {
        clearTimeout(scrollTimer);
        try {
            if (!stillActive() || state.view !== 'reader' || elements.readerView.hidden || !state.markdown) return;
            if (typeof readingRestorePending !== 'undefined' && readingRestorePending) return;
            const snap = readerPositionSnapshot();
            if (!snap) return;
            const map = readPositions();
            map[activeId] = { index: snap.index, count: snap.count, offset: snap.offset, fraction: snap.fraction, t: Date.now() };
            writePositions(map);
        } catch (error) { /* optional */ }
    }

    function finishLoad(id) {
        activate(id);
        const saved = readPositions()[id];
        if (validPosition(saved) && state.view === 'reader') {
            restoreReadingPosition({ index: saved.index, count: saved.count, offset: saved.offset, fraction: saved.fraction, positionId: state.positionId });
        }
    }

    // ---- IndexedDB: file handles only (browser) ----

    function openDb() {
        if (!dbPromise) {
            dbPromise = new Promise((resolve, reject) => {
                const request = indexedDB.open(DB_NAME, 1);
                request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
                request.onblocked = () => reject(new Error('blocked'));
            }).catch((error) => { dbPromise = null; throw error; });
        }
        return dbPromise;
    }

    async function withStore(mode, run) {
        const db = await openDb();
        const store = db.transaction(STORE, mode).objectStore(STORE);
        return new Promise((resolve, reject) => {
            const request = run(store);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async function rememberHandle(handle, name) {
        const epoch = clearEpoch;
        try {
            const all = await withStore('readonly', (store) => store.getAll());
            let id = null;
            for (const entry of all) {
                try { if (entry.handle && await entry.handle.isSameEntry(handle)) { id = entry.id; break; } } catch (error) { /* stale handle */ }
            }
            id = id || newId();
            if (epoch !== clearEpoch) return null; // recents were cleared while this was in flight
            await withStore('readwrite', (store) => store.put({ id, name: String(name || handle.name || 'Untitled'), handle, t: Date.now() }));
            const extra = all.filter((entry) => entry.id !== id).sort((a, b) => b.t - a.t).slice(MAX_TRACKED - 1);
            for (const entry of extra) await withStore('readwrite', (store) => store.delete(entry.id));
            if (extra.length) dropPositions(extra.map((entry) => entry.id));
            refresh();
            return id;
        } catch (error) { return null; }
    }

    async function forgetHandle(id) {
        try { await withStore('readwrite', (store) => store.delete(id)); } catch (error) { /* optional */ }
        dropPositions([id]);
        refresh();
    }

    // ---- Hooks called from app.js ----

    function beforeSwitch() { savePosition(); }

    function loaded(data = {}) {
        try {
            activeId = null;
            undoId = null;
            const revision = state.documentRevision;
            if (isDesktop() && typeof data.recentId === 'string' && data.recentId) {
                finishLoad(data.recentId);
            } else if (isBrowser() && data.browserFile && data.handle) {
                rememberHandle(data.handle, data.name).then((id) => {
                    if (id && state.documentRevision === revision) finishLoad(id);
                });
            } else {
                setNative(null);
            }
        } catch (error) { /* never block opening */ }
    }

    function saved({ recentId, handle } = {}) {
        try {
            const revision = state.documentRevision;
            if (typeof recentId === 'string' && recentId && isDesktop()) {
                if (recentId !== activeId) savePosition();
                activate(recentId);
            } else if (handle && isBrowser()) {
                rememberHandle(handle, handle.name).then((id) => {
                    if (id && state.documentRevision === revision && id !== activeId) activate(id);
                });
            }
        } catch (error) { /* optional */ }
    }

    function beforeClear({ withUndo = true } = {}) {
        try {
            savePosition();
            undoId = withUndo && stillActive() ? activeId : null;
            forget();
        } catch (error) { /* optional */ }
    }

    function reactivate() {
        if (undoId) activate(undoId);
        undoId = null;
    }

    // Resolves true only when every store was actually cleared.
    async function clearRecent() {
        clearEpoch += 1;
        openToken += 1; // a pending open must not resurrect an entry
        forget();
        undoId = null;
        let ok = true;
        try {
            if (isDesktop() && bridge().clearRecentFiles) {
                const result = await bridge().clearRecentFiles();
                if (result === false || result?.ok === false) ok = false;
            }
        } catch (error) { ok = false; }
        if (isBrowser()) {
            try { await withStore('readwrite', (store) => store.clear()); } catch (error) { ok = false; }
        }
        try { localStorage.removeItem(POSITIONS_KEY); } catch (error) { ok = false; }
        refresh();
        return ok;
    }

    // ---- Empty-state action: shown only when there is something to open ----

    let emptyAction = null;
    let refreshToken = 0;

    function setEmptyAction(visible) {
        if (emptyAction) emptyAction.hidden = !visible;
    }

    async function refresh() {
        const token = ++refreshToken;
        if (!emptyAction) return;
        if (!supported()) { setEmptyAction(false); return; }
        const items = await listItems();
        if (token === refreshToken) setEmptyAction(items.length > 0);
    }

    function buildEmptyAction() {
        const actions = document.querySelector('#emptyState .empty-actions');
        if (!actions || !supported()) return;
        emptyAction = document.createElement('button');
        emptyAction.type = 'button';
        emptyAction.className = 'empty-key empty-recent';
        emptyAction.id = 'emptyRecentButton';
        emptyAction.hidden = true;
        const label = document.createElement('span');
        label.textContent = 'Open recent…';
        emptyAction.appendChild(label);
        if (isDesktop()) {
            const kbd = document.createElement('kbd');
            kbd.textContent = isMac ? '⌘⇧R' : 'Ctrl+Shift+R';
            emptyAction.append(' ', kbd);
            emptyAction.setAttribute('aria-keyshortcuts', `${isMac ? 'Meta' : 'Control'}+Shift+R`);
        }
        const openFile = document.getElementById('emptyOpenButton');
        if (openFile?.parentNode === actions) openFile.after(emptyAction);
        else actions.appendChild(emptyAction);
        emptyAction.addEventListener('click', openDialog);
    }

    // ---- Opening a recent document ----

    function kindFor(name) {
        const ext = (String(name).split('.').pop() || '').toLowerCase();
        return ext === 'md' || ext === 'markdown' ? 'markdown' : ext === 'txt' ? 'text' : 'html';
    }

    async function readBrowserEntry(entry) {
        const handle = entry.handle;
        if (typeof handle.queryPermission === 'function') {
            let permission = await handle.queryPermission({ mode: 'read' });
            if (permission !== 'granted' && typeof handle.requestPermission === 'function') permission = await handle.requestPermission({ mode: 'read' });
            if (permission !== 'granted') throw Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' });
        }
        const content = await (await handle.getFile()).text();
        const name = handle.name || entry.name;
        return { name, filePath: name, content, kind: kindFor(name), handle, expectedContent: content, browserFile: true, recentId: entry.id };
    }

    async function openRecent(id) {
        const token = ++openToken;
        const revision = state.documentRevision;
        const entry = entries.get(id);
        closeDialog();
        try {
            let data;
            if (isDesktop()) {
                data = await bridge().openRecentFile(id);
                if (!data || data.canceled) return;
                data = { ...data, recentId: data.recentId || id };
            } else if (entry?.handle) {
                data = await readBrowserEntry(entry);
            } else {
                return;
            }
            if (token !== openToken || state.documentRevision !== revision) return; // something else opened meanwhile
            loadDocumentData(data);
        } catch (error) {
            if (token !== openToken) return;
            if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') say('Permission to open this file was not granted');
            else {
                if (isBrowser() && error?.name === 'NotFoundError') forgetHandle(id);
                say('That document is no longer available');
            }
        }
    }

    // ---- Dialog ----

    async function listItems() {
        entries = new Map();
        try {
            if (isDesktop()) {
                const list = await bridge().listRecentFiles();
                return (Array.isArray(list) ? list : [])
                    .filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string')
                    .map((item) => { entries.set(item.id, item); return item; });
            }
            if (isBrowser()) {
                const all = await withStore('readonly', (store) => store.getAll());
                return all.filter((item) => item && item.id && item.handle).sort((a, b) => b.t - a.t).slice(0, MAX_TRACKED)
                    .map((item) => { entries.set(item.id, item); return { id: item.id, name: item.name }; });
            }
        } catch (error) { /* unavailable storage reads as empty */ }
        return [];
    }

    function render(items) {
        listEl.replaceChildren();
        items.forEach((item) => {
            const li = document.createElement('li');
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'recent-item';
            button.textContent = item.name;
            button.title = item.name;
            button.dataset.id = item.id;
            if (item.id === activeId && stillActive()) button.setAttribute('aria-current', 'true');
            li.appendChild(button);
            listEl.appendChild(li);
        });
        listEl.hidden = !items.length;
        emptyEl.hidden = items.length > 0;
        clearButton.disabled = !items.length;
        refreshToken += 1;
        setEmptyAction(items.length > 0);
    }

    async function openDialog() {
        if (!dialog || dialogBusy || dialog.open || !supported()) return;
        dialogBusy = true;
        opener = document.activeElement;
        try {
            render(await listItems());
            if (!dialog.open) dialog.showModal();
            (listEl.querySelector('.recent-item') || closeButton).focus({ preventScroll: true });
        } finally {
            dialogBusy = false;
        }
    }

    function closeDialog() {
        if (dialog?.open) dialog.close();
    }

    function onDialogKeydown(event) {
        event.stopPropagation(); // keep app shortcuts and Escape-to-leave-Reader out of the dialog
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        const items = Array.from(listEl.querySelectorAll('.recent-item'));
        if (!items.length) return;
        const index = items.indexOf(document.activeElement);
        let next = index;
        if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = items.length - 1;
        else next = Math.max(0, Math.min(items.length - 1, (index < 0 ? 0 : index + (event.key === 'ArrowDown' ? 1 : -1))));
        event.preventDefault();
        items[next].focus();
    }

    function build() {
        openButton = document.getElementById('openRecentButton');
        if (!openButton) {
            const row = document.createElement('div');
            row.className = 'setting-row';
            const label = document.createElement('span');
            label.textContent = 'Recent documents';
            openButton = document.createElement('button');
            openButton.className = 'setting-option';
            openButton.id = 'openRecentButton';
            openButton.type = 'button';
            openButton.textContent = 'Open recent…';
            row.append(label, openButton);
            const anchor = document.getElementById('shortcutsHeading');
            if (anchor?.parentNode) anchor.parentNode.insertBefore(row, anchor);
            else document.getElementById('settingsRows')?.after(row);
        }
        // Mod+Shift+R is hard refresh in browsers, so the shortcut exists and is advertised only in the desktop app.
        if (isDesktop()) {
            openButton.title = `Open recent  ${isMac ? '⌘⇧R' : 'Ctrl+Shift+R'}`;
            openButton.setAttribute('aria-keyshortcuts', `${isMac ? 'Meta' : 'Control'}+Shift+R`);
        } else {
            openButton.title = 'Open recent';
        }
        const row = openButton.closest('.setting-row');
        if (row) row.hidden = !supported();

        dialog = document.getElementById('recentDialog');
        if (!dialog) {
            dialog = document.createElement('dialog');
            dialog.id = 'recentDialog';
            document.body.appendChild(dialog);
        }
        dialog.classList.add('recent-dialog');
        dialog.setAttribute('aria-labelledby', 'recentTitle');
        if (!dialog.querySelector('.recent-list')) {
            dialog.replaceChildren();
            const title = document.createElement('h2');
            title.className = 'recent-title';
            title.id = 'recentTitle';
            title.textContent = 'Open recent';
            listEl = document.createElement('ul');
            listEl.className = 'recent-list';
            emptyEl = document.createElement('p');
            emptyEl.className = 'recent-empty';
            emptyEl.textContent = 'No recent documents yet.';
            const actions = document.createElement('div');
            actions.className = 'recent-actions';
            clearButton = document.createElement('button');
            clearButton.type = 'button';
            clearButton.className = 'recent-action is-danger';
            clearButton.textContent = 'Clear recent';
            closeButton = document.createElement('button');
            closeButton.type = 'button';
            closeButton.className = 'recent-action';
            closeButton.textContent = 'Close';
            actions.append(clearButton, closeButton);
            dialog.append(title, listEl, emptyEl, actions);
        } else {
            listEl = dialog.querySelector('.recent-list');
            emptyEl = dialog.querySelector('.recent-empty');
            clearButton = dialog.querySelector('.is-danger');
            closeButton = dialog.querySelector('.recent-action:not(.is-danger)');
        }
    }

    function init() {
        if (dialog) return;
        build();
        buildEmptyAction();
        refresh();
        openButton.addEventListener('click', openDialog);
        closeButton.addEventListener('click', closeDialog);
        clearButton.addEventListener('click', async () => {
            if (clearing) return;
            clearing = true;
            clearButton.disabled = true;
            const ok = await clearRecent();
            clearing = false;
            if (ok) {
                render([]);
                closeButton.focus({ preventScroll: true });
                say('Recent documents cleared', { toast: false });
            } else {
                render(await listItems()); // show what actually remains
                say('Could not clear all recent documents');
            }
        });
        listEl.addEventListener('click', (event) => {
            const button = event.target.closest?.('.recent-item');
            if (button) openRecent(button.dataset.id);
        });
        dialog.addEventListener('keydown', onDialogKeydown);
        dialog.addEventListener('click', (event) => { if (event.target === dialog) closeDialog(); });
        dialog.addEventListener('close', () => {
            const target = opener;
            opener = null;
            if (target?.isConnected && typeof target.focus === 'function') target.focus({ preventScroll: true });
        });
        window.addEventListener('keydown', (event) => {
            if (!isDesktop() || event.isComposing || event.altKey || !event.shiftKey || event.code !== 'KeyR') return;
            if (!(isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey)) return;
            event.preventDefault();
            if (dialog.open) closeDialog();
            else openDialog();
        }, true);
        elements.readerView.addEventListener('scroll', () => {
            clearTimeout(scrollTimer);
            scrollTimer = setTimeout(savePosition, 600);
        }, { passive: true });
        window.addEventListener('pagehide', savePosition);
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') savePosition(); });
    }

    window.PlainRecent = { init, supported, beforeSwitch, loaded, saved, beforeClear, reactivate, clearAll: clearRecent, refresh };
})();
