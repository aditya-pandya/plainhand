// Appearance: typography settings, Focus mode, and print / PDF export. Classic script, loaded before app.js.
// Nothing here touches app.js variables until init() runs (after initialize()); app.js calls PlainAppearance.init().
(() => {
    'use strict';

    const TYPEFACES = ['serif', 'sans', 'mono'];
    const LEADINGS = ['1.45', '1.62', '1.8'];
    const MARGINS = ['narrow', 'standard', 'wide'];
    const CHROME = '.topbar, .statusbar, .edit-header, .reader-actions';
    const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');

    let started = false;
    let awakeTimer = 0;
    let lastPoint = null;
    let printing = false;

    const byId = (id) => document.getElementById(id);
    const appNode = () => byId('app');
    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const prefs = () => (typeof state !== 'undefined' && state && state.preferences) || {};
    const say = (message, options) => { if (typeof announce === 'function') announce(message, options); };

    // Typography: validated copies of the saved preferences become data attributes read by appearance.css.
    function applyTypography() {
        const app = appNode();
        if (!app) return;
        const p = prefs();
        app.dataset.typeface = TYPEFACES.includes(p.typeface) ? p.typeface : 'serif';
        app.dataset.leading = LEADINGS.includes(String(p.lineSpacing)) ? String(p.lineSpacing) : '1.62';
        app.dataset.margins = MARGINS.includes(p.margins) ? p.margins : 'standard';
    }

    // Focus mode: transient, never saved.
    const isFocus = () => appNode()?.dataset.focus === 'on';

    function modalOpen() {
        return [...document.querySelectorAll('dialog[open], [role="dialog"], [aria-modal="true"], [role="menu"]')].some((node) =>
            !node.closest('[hidden]') && (node.checkVisibility ? node.checkVisibility() : node.offsetParent !== null));
    }

    function findOpen() {
        const bar = byId('findBar');
        return Boolean(bar && !bar.hidden);
    }

    function sleep() {
        clearTimeout(awakeTimer);
        delete appNode()?.dataset.focusAwake;
    }

    function wake() {
        const app = appNode();
        if (!app || !isFocus()) return;
        app.dataset.focusAwake = 'on';
        clearTimeout(awakeTimer);
        awakeTimer = setTimeout(sleep, 2400);
    }

    function releaseChromeFocus() {
        if (!isFocus() || modalOpen()) return;
        const active = document.activeElement;
        if (active && active !== document.body && active.closest?.(`${CHROME}, .settings-overlay`)) active.blur();
    }

    function enterFocus() {
        const app = appNode();
        if (!app || isFocus()) return;
        if (typeof closeOutlineDrawer === 'function') closeOutlineDrawer({ restore: false });
        app.dataset.focus = 'on';
        sleep();
        // Focus left on hidden chrome (for example the Settings button) would keep it on screen.
        // Closing Settings hands focus back to its button after this runs, so check again shortly.
        const fromSettings = !byId('settingsOverlay')?.hidden;
        releaseChromeFocus();
        if (fromSettings) [60, 400].forEach((ms) => setTimeout(releaseChromeFocus, ms));
        say(`Focus mode on · Esc or ${IS_MAC ? '⌘⇧D' : 'Ctrl+Shift+D'} to exit`);
    }

    function exitFocus() {
        const app = appNode();
        if (!app || !isFocus()) return;
        sleep();
        delete app.dataset.focus;
        say('Focus mode off', { toast: false });
    }

    function toggleFocus() {
        if (isFocus()) exitFocus();
        else enterFocus();
    }

    // Print and PDF. The Reader is the printed document, rendered fresh even when Edit is showing.
    function documentName() {
        const file = typeof state !== 'undefined' ? String(state.currentFileName || '') : '';
        const name = file.replace(/\.(md|markdown|txt|html?)$/i, '').trim();
        return name || byId('readerContent')?.querySelector('h1')?.textContent.trim() || 'Plainhand';
    }

    const cssString = (text) => {
        const clean = String(text).replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
        const short = clean.length > 90 ? `${clean.slice(0, 89)}…` : clean;
        return `"${short.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
    };

    async function settleContent(root) {
        const pending = [...root.querySelectorAll('img')].filter((image) => !image.complete);
        const waits = pending.map((image) => new Promise((resolve) => {
            image.addEventListener('load', resolve, { once: true });
            image.addEventListener('error', resolve, { once: true });
        }));
        if (document.fonts?.ready) waits.push(document.fonts.ready.catch(() => {}));
        if (waits.length) await Promise.race([Promise.all(waits), delay(2500)]);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }

    // Returns a cleanup function, or null if a print is already under way.
    async function prepare({ margins }) {
        if (printing) return null;
        printing = true;
        let sheet = null;
        const cleanup = () => {
            if (sheet) document.adoptedStyleSheets = document.adoptedStyleSheets.filter((item) => item !== sheet);
            printing = false;
        };
        try {
            if (!byId('settingsOverlay')?.hidden) await delay(180);
            // Reader already shows the document; re-rendering it would reset folds, history and position.
            if (state.view === 'edit') renderReader();
            if (margins && typeof CSSStyleSheet === 'function' && document.adoptedStyleSheets) {
                const face = '9pt "Hanken Grotesk", -apple-system, "Segoe UI", sans-serif';
                sheet = new CSSStyleSheet();
                sheet.replaceSync(`@page { @top-center { content: ${cssString(documentName())}; font: ${face}; color: #555; } ` +
                    `@bottom-center { content: counter(page); font: ${face}; color: #555; } }`);
                document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
            }
            await settleContent(byId('readerContent'));
        } catch (error) {
            console.warn('Print preparation failed:', error);
            cleanup();
            say('Could not prepare the document for printing');
            return null;
        }
        return cleanup;
    }

    async function print() {
        if (typeof state === 'undefined' || !state.markdown) {
            say('Nothing to print yet');
            return;
        }
        // Cmd+P prints through the page itself, so the optional header and footer come from CSS everywhere.
        // Only exportPDF, which the desktop shell renders, adds its own.
        const done = await prepare({ margins: Boolean(prefs().printHeaderFooter) });
        if (!done) return;
        let finished = false;
        const finish = () => {
            if (finished) return;
            finished = true;
            clearTimeout(safety);
            window.removeEventListener('afterprint', finish);
            done();
        };
        const safety = setTimeout(finish, 30000); // engines that never report afterprint
        window.addEventListener('afterprint', finish);
        try {
            window.print();
        } catch (error) {
            console.warn('Print failed:', error);
            finish();
        }
    }

    async function exportPDF() {
        if (typeof state === 'undefined' || !state.markdown) {
            say('Nothing to export yet');
            return { canceled: true };
        }
        const bridge = window.desktopBridge;
        if (!bridge?.exportPDF) {
            // No native PDF action: the browser print dialog offers Save as PDF.
            await print();
            return { canceled: false };
        }
        const done = await prepare({ margins: false });
        if (!done) return { canceled: true };
        let result = { canceled: true };
        try {
            result = (await bridge.exportPDF({ name: documentName(), headerFooter: Boolean(prefs().printHeaderFooter) })) || result;
            if (!result.canceled) say('PDF exported');
        } catch (error) {
            console.error('PDF export failed:', error);
            say('Could not export the PDF');
        } finally {
            done();
        }
        return result;
    }

    // Keyboard, in the capture phase so the shortcuts work wherever focus is. Dialogs, Find and Escape keep priority.
    function swallow(event) {
        event.preventDefault();
        event.stopImmediatePropagation();
    }

    function onKeydown(event) {
        if (event.isComposing || event.keyCode === 229) return;
        if (event.key === 'Escape') {
            if (!isFocus() || event.defaultPrevented || modalOpen() || findOpen()) return;
            swallow(event);
            exitFocus();
            return;
        }
        const mod = IS_MAC ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
        if (!mod || !event.shiftKey || event.altKey) return;
        const key = String(event.key).toLowerCase();
        if (key !== 'd' && key !== 'p') return;
        swallow(event); // also keeps the browser's own Shift shortcuts from firing
        if (event.repeat || modalOpen()) return;
        if (key === 'd') toggleFocus();
        else exportPDF();
    }

    function onPointerMove(event) {
        if (!isFocus() || event.pointerType === 'touch') return;
        const moved = !lastPoint || Math.abs(event.clientX - lastPoint.x) + Math.abs(event.clientY - lastPoint.y) >= 4;
        lastPoint = { x: event.clientX, y: event.clientY };
        if (moved) wake();
    }

    function init() {
        if (started) return;
        started = true;
        applyTypography();
        window.addEventListener('keydown', onKeydown, true);
        document.addEventListener('pointermove', onPointerMove, { passive: true });
        document.addEventListener('pointerdown', () => wake(), { passive: true });
        window.desktopBridge?.onMenuAction?.((action) => {
            if (action === 'export-pdf') exportPDF();
        });
    }

    window.PlainAppearance = { init, applyTypography, enterFocus, exitFocus, toggleFocus, isFocus, print, exportPDF };
})();
