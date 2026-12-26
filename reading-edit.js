// Plainhand: double click a Reader passage to edit it in place; Escape returns to the same passage.
// Classic script, loaded before app.js. It reads app globals (state, elements, ...) only after init().
(function () {
    'use strict';

    const IGNORE = 'button, .section-toggle, .code-copy, .code-actions, [data-reading-edit-ignore], script, style';
    const BLOCKED = 'a, button, input, textarea, select, summary, label, img, video, audio, iframe, [contenteditable="true"], ' +
        '.footnotes, .footnote-ref, .section-toggle, .code-copy, .code-actions, [role="button"], [draggable="true"]';
    const DIALOGS = 'dialog[open], [role="dialog"]:not([hidden]), [aria-modal="true"]:not([hidden])';

    let session = null;
    let ready = false;
    let pointer = { x: 0, y: 0, moved: false };
    let lexCache = null;
    let entityNode = null;

    // ---------- shared text helpers ----------

    function norm(ch) {
        if (ch === '‘' || ch === '’' || ch === 'ʼ') return "'";
        if (ch === '“' || ch === '”') return '"';
        return ch;
    }

    function decodeEntity(entity) {
        entityNode = entityNode || document.createElement('textarea');
        entityNode.innerHTML = entity;
        return entityNode.value;
    }

    // Non-space characters of a block with their DOM positions. Whitespace is ignored on purpose:
    // it is the one thing Markdown, rich text and the Reader disagree about.
    function collect(root) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                const hidden = node.parentElement && node.parentElement.closest(IGNORE);
                return hidden && root.contains(hidden) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
            }
        });
        const nodes = [];
        const offsets = [];
        const runs = [];
        let text = '';
        while (walker.nextNode()) {
            const node = walker.currentNode;
            const first = nodes.length;
            for (let i = 0; i < node.data.length; i += 1) {
                if (/\s/.test(node.data[i])) continue;
                text += norm(node.data[i]);
                nodes.push(node);
                offsets.push(i);
            }
            if (nodes.length > first) runs.push({ node, first, end: nodes.length });
        }
        // Number of non-space characters before a DOM boundary, and whether a non-space character touches it.
        function before(node, offset) {
            const caret = document.createRange();
            try { caret.setStart(node, offset); } catch (error) { return { k: 0, adjacent: false }; }
            caret.collapse(true);
            let k = 0;
            for (const run of runs) {
                if (run.node === node) {
                    while (k < run.end && offsets[k] < offset) k += 1;
                    break;
                }
                if (caret.comparePoint(run.node, run.node.length) <= -1) k = run.end;
                else if (caret.comparePoint(run.node, 0) >= 1) break;
                else { k = run.end; break; }
            }
            const adjacent = k > 0 && nodes[k - 1] === node && offsets[k - 1] === offset - 1;
            return { k, adjacent };
        }
        return { text, nodes, offsets, before };
    }

    // Position k of string a, translated to string b: exact when equal, else by surrounding context.
    function mapIndex(a, b, k) {
        if (a === b) return k;
        const guess = a.length ? Math.round(k * b.length / a.length) : 0;
        for (const [left, right] of [[12, 12], [8, 0], [0, 8]]) {
            const lead = a.slice(Math.max(0, k - left), k);
            const needle = lead + a.slice(k, k + right);
            if (needle.length < 4) continue;
            let best = -1;
            let bestDistance = Infinity;
            let from = 0;
            let at;
            while ((at = b.indexOf(needle, from)) >= 0) {
                const position = at + lead.length;
                const distance = Math.abs(position - guess);
                if (distance < bestDistance) { bestDistance = distance; best = position; }
                from = at + 1;
            }
            if (best >= 0) return best;
        }
        return Math.min(b.length, guess);
    }

    function same(a, b) {
        if (a === b) return true;
        return a.length > 24 && b.length > 24 && a.slice(0, 24) === b.slice(0, 24) && a.slice(-24) === b.slice(-24);
    }

    // Find the block in "to" that is the passage at index i in "from": same index when the text agrees,
    // otherwise the same rank among blocks with identical text (duplicate paragraphs), else a clamped index.
    function align(fromText, toText, toCount, i) {
        const want = fromText(i);
        if (i < toCount && same(toText(i), want)) return i;
        let rank = 0;
        for (let k = 0; k < i; k += 1) if (same(fromText(k), want)) rank += 1;
        let seen = 0;
        for (let j = 0; j < toCount; j += 1) {
            if (!same(toText(j), want)) continue;
            if (seen === rank) return j;
            seen += 1;
        }
        return toCount ? Math.min(i, toCount - 1) : -1;
    }

    function memo(fn) {
        const cache = new Map();
        return (i) => {
            if (!cache.has(i)) cache.set(i, fn(i));
            return cache.get(i);
        };
    }

    function surrogateSafe(text, offset) {
        const high = text.charCodeAt(offset - 1);
        const low = text.charCodeAt(offset);
        return high >= 0xD800 && high <= 0xDBFF && low >= 0xDC00 && low <= 0xDFFF ? offset + 1 : offset;
    }

    // ---------- Markdown source mapping ----------

    function lex(markdown) {
        if (lexCache && lexCache.markdown === markdown) return lexCache;
        lexCache = null;
        if (typeof marked === 'undefined' || typeof marked.lexer !== 'function') return null;
        let tokens;
        try { tokens = marked.lexer(markdown); } catch (error) { return null; }
        const blocks = [];
        let pos = 0;
        for (const token of tokens) {
            let at = markdown.indexOf(token.raw, pos);
            if (at < 0) at = Math.min(pos, markdown.length); // normalized raw (tabs): degrade to running offsets
            pos = Math.min(markdown.length, at + token.raw.length);
            if (token.type === 'space' || token.type === 'def') continue;
            blocks.push({ token, start: at, end: pos, units: null, text: null });
        }
        lexCache = { markdown, blocks };
        return lexCache;
    }

    // The visible non-space characters of one block, each with its source span.
    function sourceUnits(block, src) {
        if (block.units) return block;
        const units = [];
        const end = block.end;
        let pos = block.start;
        const LINE_PREFIX = /^(?:[ \t]*>)*[ \t]*/;
        const CONTAINER = /^(?:[ \t]*>)*[ \t]*(?:(?:[-+*]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)*(?:#{1,6}[ \t]+)?/;

        function skipTail() {
            while (pos < end && '*_~`'.includes(src[pos])) pos += 1;
            if (src[pos] === ']') pos += 1;
            if (src[pos] === '(') {
                let depth = 0;
                while (pos < end) {
                    const c = src[pos++];
                    if (c === '\\') pos += 1;
                    else if (c === '(') depth += 1;
                    else if (c === ')' && --depth === 0) break;
                }
            } else if (src[pos] === '[') {
                const close = src.indexOf(']', pos);
                if (close > 0 && close < end) pos = close + 1;
            }
        }

        function skipPrefix() {
            while (pos < end && /\s/.test(src[pos])) pos += 1;
            const match = CONTAINER.exec(src.slice(pos, Math.min(end, pos + 80)));
            if (match) pos += match[0].length;
        }

        function advanceTo(ch, literal) {
            for (let guard = 0; pos < end && guard < 600; guard += 1) {
                const c = src[pos];
                if (c === ch) return true;
                if (c === '\n') {
                    pos += 1;
                    pos += LINE_PREFIX.exec(src.slice(pos, Math.min(end, pos + 40)))[0].length;
                    continue;
                }
                if (/\s/.test(c)) { pos += 1; continue; }
                if (literal) {
                    if (c === '>') { pos += 1; continue; }
                    return false;
                }
                if (c === '\\' && src[pos + 1] === ch) { pos += 1; continue; }
                if (c === '!' && src[pos + 1] === '[') {
                    const close = src.indexOf(']', pos);
                    if (close < 0 || close >= end) return false;
                    pos = close;
                    skipTail();
                    continue;
                }
                if (c === '<') {
                    const rest = src.slice(pos, Math.min(end, pos + 300));
                    if (/^<[A-Za-z][A-Za-z0-9+.-]*:[^\s<>]*>/.test(rest)) { pos += 1; continue; }
                    const tag = /^(?:<!--[\s\S]*?-->|<\/?[A-Za-z][^<>\n]*>)/.exec(rest);
                    pos += tag ? tag[0].length : 1;
                    continue;
                }
                if (c === ']') { skipTail(); continue; }
                if ('*_~`[|>'.includes(c)) { pos += 1; continue; }
                return false;
            }
            return false;
        }

        function leaf(raw, literal) {
            for (let i = 0; i < raw.length; i += 1) {
                const ch = raw[i];
                if (!literal && ch === '&') {
                    const entity = /^&(?:#\d{1,7}|#[xX][\da-fA-F]{1,6}|[A-Za-z][A-Za-z\d]*);/.exec(raw.slice(i, i + 12));
                    if (entity && advanceTo('&', false)) {
                        const decoded = decodeEntity(entity[0]);
                        if (decoded !== entity[0]) {
                            for (const part of decoded) {
                                if (/\s/.test(part)) continue;
                                for (let u = 0; u < part.length; u += 1) units.push({ c: norm(part[u]), s: pos, e: pos + entity[0].length });
                            }
                            pos += entity[0].length;
                            i += entity[0].length - 1;
                            continue;
                        }
                    }
                }
                if (/\s/.test(ch)) continue;
                if (advanceTo(ch, literal)) {
                    units.push({ c: norm(ch), s: pos, e: pos + 1 });
                    pos += 1;
                }
            }
        }

        function inline(tokens) {
            for (const t of tokens || []) {
                if (t.type === 'text') {
                    if (t.tokens && t.tokens.length) inline(t.tokens);
                    else leaf(t.raw || t.text || '', false);
                } else if (t.type === 'escape') leaf(t.text || '', false);
                else if (t.type === 'codespan') leaf(String(t.raw || '').replace(/^`+/, '').replace(/`+$/, ''), true);
                else if (t.type === 'link' || t.type === 'strong' || t.type === 'em' || t.type === 'del') {
                    inline(t.tokens);
                    if (t.type === 'link') skipTail();
                }
            }
        }

        function nextLine() {
            const at = src.indexOf('\n', pos);
            pos = at < 0 || at >= end ? end : at + 1;
        }

        function walk(t) {
            if (t.type === 'paragraph' || t.type === 'heading') { skipPrefix(); inline(t.tokens); }
            else if (t.type === 'text') { skipPrefix(); if (t.tokens) inline(t.tokens); else leaf(t.raw || '', false); }
            else if (t.type === 'code') {
                while (pos < end && /\s/.test(src[pos])) pos += 1;
                const fence = /^[ \t>]*(?:`{3,}|~{3,})[^\n]*\n?/.exec(src.slice(pos, end));
                if (fence) pos += fence[0].length;
                leaf(t.text || '', true);
            } else if (t.type === 'blockquote') (t.tokens || []).forEach(walk);
            else if (t.type === 'list') (t.items || []).forEach((item) => (item.tokens || []).forEach(walk));
            else if (t.type === 'table') {
                skipPrefix();
                (t.header || []).forEach((cell) => inline(cell.tokens));
                nextLine();
                nextLine();
                (t.rows || []).forEach((row) => row.forEach((cell) => inline(cell.tokens)));
            }
        }

        try { walk(block.token); } catch (error) { units.length = 0; }
        block.units = units;
        block.text = units.map((unit) => unit.c).join('');
        return block;
    }

    // ---------- environment checks ----------

    function appReady() {
        return typeof state !== 'undefined' && typeof elements !== 'undefined' && elements.readerContent && elements.readerView;
    }

    function overlayOpen() {
        if (typeof state !== 'undefined' && state.settingsOpen) return true;
        if (typeof jumpOpen === 'function' && jumpOpen()) return true;
        if (typeof linkDialogOpen === 'function' && linkDialogOpen()) return true;
        if (window.PlainRichFormat?.menuOpen()) return true;
        if (typeof outlineDrawerOpen !== 'undefined' && outlineDrawerOpen) return true;
        return Array.from(document.querySelectorAll(DIALOGS)).some(dialogVisible);
    }

    function dialogVisible(el) {
        if (el.matches('dialog') && !el.open) return false;
        for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
            if (node.hidden || node.getAttribute('aria-hidden') === 'true' || node.inert) return false;
            if (node.matches('dialog:not([open])')) return false;
        }
        const style = getComputedStyle(el);
        return style.display !== 'none' && style.visibility !== 'hidden' && el.getClientRects().length > 0;
    }

    function readerBlocks() {
        return Array.from(elements.readerContent.children).filter((el) => !el.matches('.section-toggle, button'));
    }

    function blockOf(node, root) {
        let el = node && node.nodeType === 1 ? node : node && node.parentElement;
        while (el && el.parentElement !== root) el = el.parentElement;
        return el && root.contains(el) ? el : null;
    }

    function caretAt(x, y) {
        if (document.caretPositionFromPoint) {
            const position = document.caretPositionFromPoint(x, y);
            if (position) return { node: position.offsetNode, offset: position.offset };
        }
        if (document.caretRangeFromPoint) {
            const range = document.caretRangeFromPoint(x, y);
            if (range) return { node: range.startContainer, offset: range.startOffset };
        }
        return null;
    }

    function caretRect(range) {
        const rects = range.getClientRects();
        if (rects.length) return rects[0];
        const box = range.getBoundingClientRect();
        return box.height || box.width ? box : null;
    }

    function guardedMarkdown() {
        return typeof findSourceOnlyMarkdown === 'function' && typeof sourceOnlyCount === 'function' &&
            !state.richEditAllowed && sourceOnlyCount(findSourceOnlyMarkdown(state.markdown)) > 0;
    }

    // ---------- Reader -> Edit ----------

    function mapToMarkdown(blockEl, readerIndex, caret) {
        const doc = lex(state.markdown);
        if (!doc || !doc.blocks.length) return null;
        const blocks = readerBlocks();
        const readerText = memo((i) => collect(blocks[i]).text);
        const sourceText = memo((i) => sourceUnits(doc.blocks[i], state.markdown).text);
        const index = align(readerText, sourceText, doc.blocks.length, readerIndex);
        if (index < 0) return null;
        const block = sourceUnits(doc.blocks[index], state.markdown);
        const j = mapIndex(readerText(readerIndex), block.text, caret.k);
        const units = block.units;
        let offset;
        if (!units.length) offset = block.start;
        else if (j > 0 && (caret.adjacent || j >= units.length)) offset = units[j - 1].e;
        else offset = units[j].s;
        return { format: 'markdown', offset: surrogateSafe(state.markdown, offset) };
    }

    function mapToRich(readerIndex, caret) {
        const rich = Array.from(elements.richEditor.children);
        const blocks = readerBlocks();
        if (!rich.length || !blocks[readerIndex]) return null;
        const readerText = memo((i) => collect(blocks[i]).text);
        const richData = memo((i) => collect(rich[i]));
        const index = align(readerText, (i) => richData(i).text, rich.length, readerIndex);
        if (index < 0) return null;
        const data = richData(index);
        if (!same(data.text, readerText(readerIndex)) && data.text.length !== readerText(readerIndex).length) return null;
        const j = mapIndex(readerText(readerIndex), data.text, caret.k);
        const range = document.createRange();
        let node;
        let offset;
        if (!data.nodes.length) {
            const block = rich[index];
            if (/^(HR|IMG|BR)$/.test(block.tagName)) return null;
            range.selectNodeContents(block);
            range.collapse(true);
            return { format: 'rich', range };
        }
        if (j > 0 && (caret.adjacent || j >= data.nodes.length)) {
            node = data.nodes[j - 1];
            offset = data.offsets[j - 1] + 1;
        } else {
            node = data.nodes[j];
            offset = data.offsets[j];
        }
        range.setStart(node, surrogateSafe(node.data, offset));
        range.collapse(true);
        return { format: 'rich', range };
    }

    function buildTarget(node, offset) {
        const blocks = readerBlocks();
        const blockEl = blockOf(node, elements.readerContent);
        const readerIndex = blocks.indexOf(blockEl);
        if (readerIndex < 0) return null;
        const caret = collect(blockEl).before(node, offset);
        let target = null;
        if (activeFormat() === 'rich' && !guardedMarkdown()) target = mapToRich(readerIndex, caret);
        return target || mapToMarkdown(blockEl, readerIndex, caret);
    }

    function placeCaret(target, rel) {
        const editor = target.format === 'markdown' ? elements.markdownEditor : elements.richEditor;
        editor.focus({ preventScroll: true });
        let rect = null;
        if (target.format === 'markdown') {
            const length = getMarkdownEditorText().length;
            const at = Math.min(target.offset, length);
            setMarkdownSelection(at, at);
            const mapper = createFindRangeMapper(editor);
            rect = (mapper(at, at) && caretRect(mapper(at, at))) ||
                (length > at && caretRect(mapper(at, at + 1))) || (at > 0 && caretRect(mapper(at - 1, at)));
            if (typeof rememberCaret === 'function') rememberCaret('markdown');
        } else {
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(target.range);
            rect = caretRect(target.range);
            if (!rect) {
                const node = target.range.startContainer;
                rect = (node.nodeType === 1 ? node : node.parentElement).getBoundingClientRect();
            }
            if (typeof rememberCaret === 'function') rememberCaret('rich');
        }
        if (rect) {
            // Keep the caret on the line the reader was looking at: align by position, not by scroll percentage.
            editor.scrollTop += (rect.top - editor.getBoundingClientRect().top) - rel;
            if (target.format === 'markdown' && typeof syncMarkdownScroll === 'function') syncMarkdownScroll();
        }
    }

    function begin(node, offset, clientY) {
        if (!appReady() || state.view !== 'reader' || elements.readerView.hidden) return false;
        if (!node || !elements.readerContent.contains(node)) return false;
        const host = node.nodeType === 1 ? node : node.parentElement;
        if (!host || host.closest(BLOCKED)) return false;
        let target;
        try { target = buildTarget(node, offset); } catch (error) { target = null; }
        if (!target) return false;
        const rel = clientY - elements.readerView.getBoundingClientRect().top;
        const preferred = activeFormat();
        if (target.format !== preferred) setEditFormat(target.format, { focus: false, explicit: false });
        closeReader({ focus: true, save: true });
        if (state.view !== 'edit') return false;
        placeCaret(target, rel);
        endSession();
        session = { format: activeFormat(), revision: state.documentRevision, temp: target.format !== preferred };
        if (target.format !== preferred && typeof announce === 'function') {
            announce('Opened in Markdown to keep the source exact', { toast: false });
        }
        return true;
    }

    // ---------- Edit -> Reader ----------

    function describeCaret() {
        const editor = activeEditorElement();
        const selection = window.getSelection();
        if (!selection.rangeCount || !editor.contains(selection.anchorNode)) return null;
        const range = selection.getRangeAt(0);
        const start = range.cloneRange();
        start.collapse(true);
        const rect = caretRect(start) || (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement).getBoundingClientRect();
        const rel = rect.top - editor.getBoundingClientRect().top;
        if (activeFormat() === 'markdown') {
            const doc = lex(state.markdown);
            if (!doc || !doc.blocks.length) return null;
            const offset = markdownSelectionOffsets().start;
            let index = doc.blocks.findIndex((block) => offset >= block.start && offset < block.end);
            if (index < 0) {
                index = doc.blocks.filter((block) => block.end <= offset).length - 1;
                if (index < 0) index = 0;
            }
            const block = sourceUnits(doc.blocks[index], state.markdown);
            let k = 0;
            while (k < block.units.length && block.units[k].e <= offset) k += 1;
            return { rel, markdown: { doc, index, k, text: block.text } };
        }
        const rich = Array.from(editor.children);
        const el = blockOf(range.startContainer, editor);
        const index = rich.indexOf(el);
        if (index < 0) return null;
        const data = collect(el);
        return { rel, rich: { rich, index, k: data.before(range.startContainer, range.startOffset).k, text: data.text } };
    }

    function revealInReader(info) {
        const blocks = readerBlocks();
        if (!blocks.length) return;
        const readerText = memo((i) => collect(blocks[i]).text);
        let el;
        let k;
        if (info.markdown) {
            const { doc, index } = info.markdown;
            const sourceText = memo((i) => sourceUnits(doc.blocks[i], state.markdown).text);
            const at = align(sourceText, readerText, blocks.length, index);
            if (at < 0) return;
            el = blocks[at];
            k = mapIndex(info.markdown.text, readerText(at), info.markdown.k);
        } else {
            const { rich, index } = info.rich;
            const richText = memo((i) => collect(rich[i]).text);
            const at = align(richText, readerText, blocks.length, index);
            if (at < 0) return;
            el = blocks[at];
            k = mapIndex(info.rich.text, readerText(at), info.rich.k);
        }
        const data = collect(el);
        const view = elements.readerView;
        let rect = null;
        if (data.nodes.length) {
            const i = Math.min(k, data.nodes.length - 1);
            const range = document.createRange();
            range.setStart(data.nodes[i], data.offsets[i]);
            range.setEnd(data.nodes[i], data.offsets[i] + 1);
            rect = caretRect(range);
        }
        if (!rect) rect = el.getBoundingClientRect();
        const min = 24;
        const max = Math.max(min, view.clientHeight - 48);
        const want = Math.min(max, Math.max(min, info.rel));
        view.scrollTop += (rect.top - view.getBoundingClientRect().top) - want;
        if (typeof flushReadingPosition === 'function') flushReadingPosition({ force: true });
    }

    function endSession() { session = null; }

    function returnToReader() {
        const info = describeCaret();
        const imposed = session && session.temp;
        endSession();
        openReader();
        // A format this session imposed (guarded source) must not stick for later passages.
        if (imposed && state.tempFormat && typeof renderFormat === 'function') {
            state.tempFormat = null;
            renderFormat();
        }
        if (!info) return;
        try { revealInReader(info); } catch (error) { /* the passage stays near where Reader opened */ }
        requestAnimationFrame(() => { try { revealInReader(info); } catch (error) { /* ignore */ } });
    }

    // ---------- events ----------

    function plainEvent(event) {
        return !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
    }

    function onDoubleClick(event) {
        if (!ready || event.defaultPrevented || event.button !== 0 || !plainEvent(event)) return;
        if (!appReady() || state.view !== 'reader' || pointer.moved || overlayOpen()) return;
        if (event.target.closest && event.target.closest(BLOCKED)) return;
        const selection = window.getSelection();
        if (selection.rangeCount && !selection.isCollapsed) {
            const range = selection.getRangeAt(0);
            const a = blockOf(range.startContainer, elements.readerContent);
            const b = blockOf(range.endContainer, elements.readerContent);
            if (!a || a !== b) return;
        }
        const caret = caretAt(event.clientX, event.clientY);
        if (!caret) return;
        begin(caret.node, caret.offset, event.clientY);
    }

    function onEnter(event) {
        if (!ready || event.defaultPrevented || event.key !== 'Enter' || event.isComposing || event.keyCode === 229 || !plainEvent(event)) return;
        if (!appReady() || state.view !== 'reader' || elements.readerView.hidden || overlayOpen()) return;
        const target = event.target;
        if (target && target.closest && target.closest('a, button, input, textarea, select, summary, [contenteditable="true"], [role="button"]')) return;
        const selection = window.getSelection();
        if (!selection.rangeCount || selection.isCollapsed) return;
        const range = selection.getRangeAt(0);
        const a = blockOf(range.startContainer, elements.readerContent);
        const b = blockOf(range.endContainer, elements.readerContent);
        if (!a || a !== b || !elements.readerContent.contains(range.commonAncestorContainer)) return;
        const start = range.cloneRange();
        start.collapse(true);
        const rect = caretRect(start) || a.getBoundingClientRect();
        if (begin(range.startContainer, range.startOffset, rect.top + (rect.height || 0) / 2)) event.preventDefault();
    }

    function onEscape(event) {
        if (!ready || !session || event.key !== 'Escape') return;
        if (event.isComposing || event.keyCode === 229 || event.defaultPrevented || !plainEvent(event)) return;
        if (!appReady() || state.view !== 'edit' || state.findOpen || overlayOpen() || state.sourceGuardMode === 'warning') return;
        if (session.revision !== state.documentRevision || session.format !== activeFormat()) { endSession(); return; }
        if (document.activeElement !== activeEditorElement()) return;
        event.preventDefault();
        event.stopPropagation();
        returnToReader();
    }

    function init() {
        if (ready) return;
        if (!appReady()) return;
        ready = true;
        const content = elements.readerContent;
        content.addEventListener('pointerdown', (event) => {
            pointer = { x: event.clientX, y: event.clientY, moved: false };
        }, true);
        content.addEventListener('pointermove', (event) => {
            if (event.buttons & 1 && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 5) pointer.moved = true;
        }, true);
        content.addEventListener('dblclick', onDoubleClick);
        document.addEventListener('keydown', onEnter);
        window.addEventListener('keydown', onEscape, true);
        // A manual mode switch (format toggle, Reader button, new or opened document) ends the session.
        new MutationObserver(() => { if (session && activeFormat() !== session.format) endSession(); })
            .observe(elements.editView, { attributes: true, attributeFilter: ['data-format'] });
        new MutationObserver(() => { if (session && !elements.readerView.hidden) endSession(); })
            .observe(elements.readerView, { attributes: true, attributeFilter: ['hidden'] });
    }

    window.PlainReadingEdit = {
        init,
        cancel: endSession,
        active: () => Boolean(session)
    };
}());
