/* Formatting in rich text: the paragraph style menu, the More formatting menu, what each tool
 * does at the caret, marks typed at the start of a line, and moving through and out of tables,
 * quotes and code blocks. Conversion to Markdown and
 * document state stay in app.js. Every edit goes through execCommand, so native undo works. */
(function () {
    'use strict';

    const STYLES = [
        ['paragraph', 'Paragraph', 'Text', ['Mod', 'Alt', '0']],
        ...[1, 2, 3, 4, 5, 6].map((level) => [`h${level}`, `Heading ${level}`, `H${level}`, ['Mod', 'Alt', String(level)]])
    ];
    // Tools whose toolbar button is showing are left out when the menu opens, so nothing appears twice.
    const MORE = [
        ['link', 'Link', ['Mod', 'K']],
        ['underline', 'Underline', ['Mod', 'U']],
        ['strike', 'Strikethrough', ['Mod', 'Shift', 'X']],
        ['code', 'Inline code', ['Mod', 'Alt', 'C']],
        ['blockquote', 'Quote'],
        ['bulletList', 'Bulleted list', ['Mod', 'Shift', '8']],
        ['orderedList', 'Numbered list', ['Mod', 'Shift', '7']],
        ['taskList', 'Task list', ['Mod', 'Shift', '9']],
        ['fencedCode', 'Code block', ['Mod', 'Shift', 'K']],
        ['image', 'Image'],
        ['table', 'Table'],
        ['rule', 'Divider'],
        ['replaceClipboard', 'Replace with clipboard']
    ];
    const INLINE_TAG = { bold: 'strong, b', italic: 'em, i', underline: 'u', strike: 'del, s, strike' };
    const NATIVE_TAG = { bold: 'b', italic: 'i', underline: 'u', strike: 's' }; // the ones browsers can take off again
    const HEADING = 'h1, h2, h3, h4, h5, h6';
    const BLOCK = `p, div, li, pre, blockquote, td, th, ${HEADING}`;
    const TOP_BLOCK = /^(P|DIV|H[1-6])$/;
    const QUERY = { bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strikeThrough', bulletList: 'insertUnorderedList', orderedList: 'insertOrderedList' };
    const IN_TABLE = new Set(['paragraph', 'heading', 'blockquote', 'bulletList', 'orderedList', 'taskList', 'fencedCode', 'rule', 'table']);
    const IN_CODE = new Set(['heading', 'bold', 'italic', 'underline', 'strike', 'code', 'link', 'blockquote', 'bulletList', 'orderedList', 'taskList', 'rule', 'image', 'table']);
    // What a line can start with, followed by a space, to become a heading, a list or a quote.
    const TYPED_MARK = /^(?:(#{1,6})|([-*+])|(1[.)])|(>))[ \u00a0]$/;

    let ready = false;
    let running = false;
    let openMenu = null;
    let lastRange = null;
    const splitLists = new WeakMap();

    const editor = () => elements.richEditor;
    const exec = (command, value) => document.execCommand(command, false, value);
    const query = (command) => { try { return document.queryCommandState(command); } catch { return false; } };

    // ---------- where the caret is ----------

    function closest(node, selector) {
        const from = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
        const found = from?.closest(selector);
        return found && found !== editor() && editor().contains(found) ? found : null;
    }

    function boundaryNode(container, offset, end) {
        if (container.nodeType !== Node.ELEMENT_NODE || !container.childNodes.length) return container;
        // Chrome can report a new list's caret as a position in the page, so find the line itself.
        const useLast = end || offset >= container.childNodes.length;
        const index = end && offset > 0 ? offset - 1 : Math.min(offset, container.childNodes.length - 1);
        let node = container.childNodes[index];
        while (node.lastChild) node = useLast ? node.lastChild : node.firstChild;
        return node;
    }

    // Browsers can report the caret as a place between blocks. Move it into the block it shows in,
    // where later edits can't shift it.
    function insideBlocks(range) {
        const inner = range.cloneRange();
        const { childNodes } = editor();
        const size = (node) => node.data?.length ?? node.childNodes.length;
        if (!childNodes.length) return inner;
        if (range.endContainer === editor() && !range.collapsed) {
            const last = childNodes[Math.max(0, range.endOffset - 1)];
            inner.setEnd(last, size(last));
        }
        if (range.startContainer === editor()) {
            const first = childNodes[range.startOffset];
            if (first) inner.setStart(first, 0);
            else inner.setStart(editor().lastChild, size(editor().lastChild));
            if (range.collapsed) inner.collapse(true);
        }
        return inner;
    }

    // Safari drops the selection when a toolbar button takes the keyboard focus, so the last one
    // is kept. A range follows later edits by itself.
    function currentRange() {
        const range = richSelectionRange();
        if (range) return range;
        const inEditor = (node) => node && node !== editor() && editor().contains(node);
        return inEditor(lastRange?.startContainer) && inEditor(lastRange?.endContainer) ? lastRange.cloneRange() : null;
    }

    function context(range = currentRange()) {
        if (!range) return null;
        const start = boundaryNode(range.startContainer, range.startOffset, false);
        const end = range.collapsed ? start : boundaryNode(range.endContainer, range.endOffset, true);
        const either = (selector) => closest(start, selector) || closest(end, selector);
        const both = (selector) => {
            const found = closest(start, selector);
            return found && found.contains(end) ? found : null;
        };
        const pre = either('pre');
        const spans = (selector) => !range.collapsed && Array.from(editor().querySelectorAll(selector)).some((node) => range.intersectsNode(node));
        return {
            range, start, end, pre,
            cell: either('table'),
            spansCode: closest(start, 'pre') !== closest(end, 'pre') || (!pre && spans('pre')),
            spansTable: spans('table'),
            spansRule: spans('hr'),
            spansList: !range.collapsed && closest(start, 'li') !== closest(end, 'li'),
            item: either('li'),
            quote: closest(start, 'blockquote') && closest(end, 'blockquote'),
            heading: both(HEADING),
            strong: both('strong, b'),
            code: pre ? null : both('code'),
            link: both('a[href]'),
            underlined: both('u')
        };
    }

    function styleOf(node) {
        if (closest(node, 'pre')) return 'code';
        const heading = closest(node, HEADING);
        return heading ? heading.nodeName.toLowerCase() : 'paragraph';
    }

    function currentStyle(ctx) {
        if (!ctx) return 'paragraph';
        const style = styleOf(ctx.start);
        return style === styleOf(ctx.end) ? style : 'mixed';
    }

    function taskItem(ctx) {
        const item = ctx && closest(ctx.start, 'li');
        return item && checkboxOf(item) ? item : null;
    }

    function isActive(id, ctx) {
        if (!ctx) return false;
        if (id === 'code') return Boolean(ctx.code);
        if (id === 'fencedCode') return Boolean(ctx.pre);
        if (id === 'blockquote') return Boolean(ctx.quote);
        if (id === 'link') return Boolean(ctx.link);
        if (id === 'taskList') return Boolean(taskItem(ctx));
        if (id === 'bulletList' && taskItem(ctx)) return false;
        // Headings are already bold and links already underlined, so read the markup there.
        if (id === 'bold' && ctx.heading) return Boolean(ctx.strong);
        if (id === 'underline' && ctx.link) return Boolean(ctx.underlined);
        return QUERY[id] ? Boolean(query(QUERY[id])) : false;
    }

    // Markdown can't keep two spaces at the edge of a piece of code, so a link must not cut there.
    function splitsSpaces({ code, range }) {
        const piece = (cut) => { const part = document.createRange(); part.selectNodeContents(code); cut(part); return part.toString(); };
        const before = piece((part) => part.setEnd(range.startContainer, range.startOffset));
        const after = piece((part) => part.setStart(range.endContainer, range.endOffset));
        const inside = range.toString();
        // Two characters on each side of a cut are enough to tell.
        const meet = (left, right) => {
            const [end, start] = [left.slice(-2), right.slice(0, 2)];
            return end.length - end.trimEnd().length + start.length - start.trimStart().length > 1;
        };
        return Boolean((before && meet(before, inside)) || (after && meet(inside, after)));
    }

    const textNodes = (root) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const found = [];
        while (walker.nextNode()) found.push(walker.currentNode);
        return found;
    };

    // What a reader gets: each visible character with its formatting and link, each picture, and where
    // lines of text begin. Spaces are left out, because Markdown moves them outside. `except` leaves
    // one kind of formatting out.
    function reading(root, except) {
        const tags = Object.values(INLINE_TAG).filter((tag) => tag !== except);
        const known = new Map();
        // Each address is written out once and then by number, because it is repeated for every character.
        const address = (node) => {
            const link = node.closest('a[href]');
            if (!link) return '';
            const full = `[${link.getAttribute('href')} ${link.title}]`;
            if (!known.has(full)) {
                known.set(full, `[${known.size}]`);
                found.push(full);
            }
            return known.get(full);
        };
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        const found = [];
        let block = null;
        let broken = false;
        while (walker.nextNode()) {
            const node = walker.currentNode;
            const at = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
            if (at.closest('pre')) continue;
            if (node.nodeName === 'BR') broken = true;
            let text = '';
            if (node.nodeName === 'A' && !node.textContent.trim() && !node.querySelector('img')) text = `()${address(node)}`;
            else if (node.nodeName === 'IMG') text = `<${node.getAttribute('src')} ${node.alt}>${address(node)}`;
            else if (node.nodeType === Node.TEXT_NODE) {
                const styles = (at.closest('code') ? 'code' : tags.map((tag) => (at.closest(tag) ? 1 : 0)).join('')) + address(at);
                text = Array.from(node.data.replace(/\s/g, ''), (character) => character + styles).join('');
            }
            if (!text) continue;
            const holder = at.closest(BLOCK);
            if (holder !== block) found.push('\n');
            else if (broken) found.push('\\');
            block = holder;
            broken = false;
            found.push(text);
        }
        return found.join('');
    }

    // The part of a text node inside the range, as [from, to], or null when there is none.
    function selectedPart(node, range) {
        const from = node === range.startContainer ? range.startOffset : 0;
        const to = node === range.endContainer ? range.endOffset : node.length;
        return from < to && range.intersectsNode(node) ? [from, to] : null;
    }

    // `copyRoot` holds a copy of these text nodes. Finds the selected text in it, cut to the selection.
    function selectedCopies(originals, copyRoot, range) {
        const copies = textNodes(copyRoot);
        return originals.flatMap((node, index) => {
            const part = selectedPart(node, range);
            if (!part) return [];
            const copy = copies[index];
            if (part[1] < copy.length) copy.splitText(part[1]);
            return [part[0] ? copy.splitText(part[0]) : copy];
        });
    }

    // Puts a tag around the selected text in a copy, the way browsers do: neighbours that are selected
    // whole share one tag.
    function wrapCopy(originals, copyRoot, range, id) {
        const skip = `${INLINE_TAG[id]}, pre, code`;
        const tag = INLINE_TAG[id].split(',')[0];
        const chosen = new Set(selectedCopies(originals, copyRoot, range));
        const [first] = chosen;
        const isWhole = (node) => {
            if (node.nodeType === Node.TEXT_NODE) return chosen.has(node);
            // The new tag starts right at the first piece of text, inside any style it already has.
            if (node.nodeType !== Node.ELEMENT_NODE || node.contains(first) || isBlock(node) || /^(BR|IMG|INPUT)$/.test(node.nodeName)) return false;
            const texts = textNodes(node);
            return texts.length > 0 && texts.every((text) => chosen.has(text)) && !node.matches(skip) && !node.querySelector(skip);
        };
        const visit = (parent) => {
            let mark = null;
            Array.from(parent.childNodes).forEach((node) => {
                if (isWhole(node)) {
                    if (!mark) {
                        mark = document.createElement(tag);
                        node.before(mark);
                    }
                    mark.append(node);
                    return;
                }
                mark = null;
                if (node.nodeType === Node.ELEMENT_NODE && !node.matches(skip)) visit(node);
            });
        };
        visit(copyRoot);
    }

    // Takes one piece of text out of a tag around it. The rest of the tag stays, before and after.
    function liftOut(text, tag) {
        const part = document.createRange();
        let depth = 0; // how many links and other styles the cut goes through
        for (let node = text.parentElement; node !== tag; node = node.parentElement) depth += 1;
        const move = (side) => {
            const rest = tag.cloneNode(false);
            rest.append(part.extractContents());
            // Each of those leaves a copy of itself at the cut, which can be empty.
            const edge = side === 'before' ? 'lastChild' : 'firstChild';
            let cut = rest;
            for (let n = 0; n < depth; n += 1) cut = cut[edge];
            while (cut !== rest && !cut.firstChild) {
                const parent = cut.parentNode;
                cut.remove();
                cut = parent;
            }
            // A line break or an empty link alone needs no style.
            if (rest.textContent || rest.querySelector('img')) tag[side](rest);
            else tag[side](...rest.childNodes);
        };
        part.setStart(tag, 0);
        part.setEndBefore(text);
        move('before');
        part.setStartAfter(text);
        part.setEnd(tag, tag.childNodes.length);
        move('after');
        tag.replaceWith(...tag.childNodes);
    }

    function unwrapCopy(originals, copyRoot, range, id) {
        selectedCopies(originals, copyRoot, range).forEach((text) => {
            for (let tag = text.parentElement.closest(INLINE_TAG[id]); tag; tag = text.parentElement.closest(INLINE_TAG[id])) liftOut(text, tag);
        });
    }

    // Browsers only take off a style that sits directly around the text, and they don't know <del>.
    function isOutOfReach(text, id) {
        const tag = closest(text, INLINE_TAG[id]);
        return Boolean(tag) && (tag !== text.parentElement || tag.nodeName === 'DEL');
    }

    // Puts a style directly around the text at the caret, inside any others, where browsers can turn it off.
    function moveInside(originals, copyRoot, caretText, id) {
        const text = textNodes(copyRoot)[originals.indexOf(caretText)];
        for (let tag = text.parentElement.closest(INLINE_TAG[id]); tag; tag = text.parentElement.closest(INLINE_TAG[id])) liftOut(text, tag);
        const mark = document.createElement(NATIVE_TAG[id]);
        text.replaceWith(mark);
        mark.append(text);
    }

    // What to change by hand when a style is turned off, or null when the browser can do it.
    function removal(id, ctx) {
        const { range } = ctx;
        if (range.collapsed) {
            const text = range.startContainer;
            return text.nodeType === Node.TEXT_NODE && isOutOfReach(text, id)
                ? { texts: [text], change: (originals, copy) => moveInside(originals, copy, text, id) } : null;
        }
        const texts = textNodes(editor()).filter((node) => selectedPart(node, range) && closest(node, INLINE_TAG[id]));
        return texts.some((text) => isOutOfReach(text, id)) ? { texts, change: (originals, copy) => unwrapCopy(originals, copy, range, id) } : null;
    }

    function turnOff(id, ctx) {
        const atCaret = ctx.range.collapsed; // asked now, because the edit below moves this range
        const byHand = removal(id, ctx);
        if (byHand) {
            const lines = [];
            byHand.texts.forEach((text) => {
                if (lines.at(-1)?.intersectsNode(text)) return; // the text comes in order
                const block = blockOf(text);
                let child = text;
                while (child.parentNode !== block) child = child.parentNode;
                lines.push(lineRange(child, child));
            });
            // From the last line up, so the places above stay right.
            keepSelection(() => lines.reverse().forEach((line) => {
                const copy = document.createElement('div');
                copy.append(line.cloneContents());
                byHand.change(textNodes(line.commonAncestorContainer).filter((node) => line.intersectsNode(node)), copy);
                selectRange(line);
                exec('insertHTML', copy.innerHTML);
            }));
        }
        if (!byHand || atCaret) exec(RICH_EXEC[id]);
    }

    // Markdown can't write every mix of styles on part of a word. Try it on a copy first, because
    // a mix it can't write would turn into asterisks when the document is opened again.
    function survives(id, ctx) {
        const { range } = ctx;
        const active = isActive(id, ctx);
        if (!INLINE_TAG[id] || (range.collapsed && !active) || (id === 'bold' && active && ctx.heading)) return true;
        const byHand = active ? removal(id, ctx) : null;
        if (range.collapsed && !byHand) return true;
        const blocks = Array.from(editor().childNodes).filter((node) => range.intersectsNode(node));
        const originals = blocks.flatMap((node) => (node.nodeType === Node.TEXT_NODE ? [node] : textNodes(node)));
        const trial = document.createElement('div');
        blocks.forEach((node) => trial.append(node.cloneNode(true)));
        const reopened = () => {
            const root = document.createElement('div');
            root.innerHTML = markdownToHtml(richHtmlToMarkdown(trial));
            return root;
        };
        const before = reopened();
        const wasRight = reading(before) === reading(trial);
        if (byHand) byHand.change(originals, trial);
        else if (active) unwrapCopy(originals, trial, range, id);
        else wrapCopy(originals, trial, range, id);
        const after = reopened();
        // Text that already read differently is not this change's doing, but it must not get worse.
        const tag = INLINE_TAG[id];
        return wasRight ? reading(after) === reading(trial) : reading(after, tag) === reading(before, tag);
    }

    // Why a tool can't be used at the caret, or '' when it can.
    function unavailable(id, selected) {
        const kind = /^h[1-6]$/.test(id) ? 'heading' : id;
        if (id === 'taskList' && state.preferences.flavor !== 'GFM') return 'Task lists need the GFM setting for Markdown';
        if (id === 'table' && state.preferences.flavor !== 'GFM') return 'Tables need the GFM setting for Markdown';
        if (!selected) return '';
        const ctx = scopeOf(id, selected);
        if (ctx.code && (INLINE_TAG[kind] || kind === 'image') && !isActive(kind, ctx)) return 'Not available inside inline code';
        if (kind === 'link' && ctx.code && !ctx.link && splitsSpaces(ctx)) return 'Switch to Markdown to link part of this code';
        if (ctx.cell && IN_TABLE.has(kind)) return 'Not available inside a table';
        if (ctx.spansCode) return 'Select text without the code block';
        if (ctx.pre && IN_CODE.has(kind)) return 'Not available inside a code block';
        if (ctx.spansTable && IN_TABLE.has(kind)) return 'Select text without the table';
        if ((kind === 'fencedCode' && !ctx.pre) || kind === 'table') {
            if (ctx.item) return 'Not available inside a list';
            if (ctx.quote) return 'Not available inside a quote';
        }
        if (kind === 'blockquote' && (ctx.quote ? closest(ctx.start, 'blockquote').querySelector('ul, ol') : ctx.spansList)) return 'Switch to Markdown to quote a whole list';
        if (kind === 'blockquote' && ctx.item && (ctx.item.querySelector(':scope > p') || closest(ctx.item.parentNode.parentNode, 'li'))) return 'Switch to Markdown to quote this list item';
        if (/List$/.test(kind) && ctx.spansRule) return 'Select text without the divider';
        if (kind === 'rule' && ctx.item) return 'Not available inside a list';
        return '';
    }

    // ---------- edits ----------

    function select(node) {
        const range = document.createRange();
        range.selectNodeContents(node);
        selectRange(range);
    }

    function selectRange(range) {
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
    }

    function caretAt(node, atEnd = false) {
        select(node);
        const selection = window.getSelection();
        if (atEnd) selection.collapseToEnd();
        else selection.collapseToStart();
    }

    const blockOf = (node) => closest(node, BLOCK) || editor();

    // A place in the text, counted in visible characters: spaces and line breaks can change when
    // blocks are rebuilt. `next` means in front of the next character, not behind the last one, so
    // the start of a line stays apart from the end of the line above.
    // The text in a range, with one mark for each image so a picture counts as content.
    function textIn(range) {
        const root = range.commonAncestorContainer;
        if (root.nodeType === Node.TEXT_NODE) return range.toString();
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        let text = '';
        while (walker.nextNode()) {
            const node = walker.currentNode;
            if (node.nodeName !== 'IMG' && node.nodeType !== Node.TEXT_NODE) continue;
            if (!range.intersectsNode(node)) continue;
            text += node.nodeName === 'IMG' ? '\uFFFC' : node.data.slice(node === range.startContainer ? range.startOffset : 0, node === range.endContainer ? range.endOffset : undefined);
        }
        return text;
    }

    function textPlace(node, offset, { start = false } = {}) {
        const block = blockOf(node);
        const between = (from, setEnd) => {
            const range = document.createRange();
            range.selectNodeContents(from);
            if (setEnd) range.setEnd(node, offset);
            else range.setStart(node, offset);
            return textIn(range);
        };
        const lead = between(block, true);
        const rest = between(block, false);
        const blank = !/\S/.test(lead);
        const next = blank ? start || /\S/.test(rest) : /^\S/.test(rest) && (start || /\s$/.test(lead));
        return { count: between(editor(), true).replace(/\s/g, '').length, next, gap: next || blank ? 0 : lead.match(/\s*$/)[0].length };
    }

    function findPlace({ count, next, gap }) {
        const walker = document.createTreeWalker(editor(), NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        const nextText = () => { while (walker.nextNode()) if (walker.currentNode.nodeType === Node.TEXT_NODE) return walker.currentNode; return null; };
        let left = count;
        while (walker.nextNode()) {
            const node = walker.currentNode;
            if (node.nodeName === 'IMG') {
                const index = Array.from(node.parentNode.childNodes).indexOf(node);
                if (next && !left) return [node.parentNode, index];
                left -= 1;
                if (!next && !left) return [node.parentNode, index + 1];
            }
            if (node.nodeType !== Node.TEXT_NODE) continue;
            for (let index = 0; index < node.length; index += 1) {
                if (/\s/.test(node.data[index])) continue;
                if (next && !left) return [node, index];
                left -= 1;
                if (next || left) continue;
                let end = index + 1;
                while (gap > 0 && end < node.length && /\s/.test(node.data[end])) { end += 1; gap -= 1; }
                const follow = gap > 0 && end === node.length ? nextText() : null;
                if (follow && blockOf(follow) === blockOf(node) && /^\s/.test(follow.data)) return [follow, Math.min(gap, follow.data.match(/^\s*/)[0].length)];
                return [node, end];
            }
        }
        return null;
    }

    // Some commands need a wider selection than the person made. Put theirs back afterwards.
    function keepSelection(change) {
        const range = currentRange();
        const { collapsed } = range;
        const atBreak = collapsed && !/\S/.test(blockOf(range.startContainer).textContent);
        const atStart = range.startContainer.nodeType === Node.TEXT_NODE && range.startOffset === 0;
        const start = textPlace(range.startContainer, range.startOffset, { start: !collapsed || atStart });
        const end = collapsed ? start : textPlace(range.endContainer, range.endOffset);
        change();
        if (atBreak) return;
        const from = findPlace(start);
        const to = collapsed ? from : findPlace(end);
        if (!from || !to) return;
        const next = document.createRange();
        next.setStart(...from);
        next.setEnd(...to);
        selectRange(next);
    }

    // Taking a line out of a numbered list splits it, and the rest would start again from 1.
    function execList(command) {
        const range = currentRange();
        const item = range && closest(range.endContainer, 'li');
        const list = item?.parentNode;
        const next = list?.nodeName === 'OL' ? item.nextElementSibling : null;
        const startOf = (ol) => Number(ol.getAttribute('start') || 1);
        const number = next && startOf(list) + Array.from(list.children).indexOf(next);
        const track = (ol) => { if (!splitLists.has(ol)) splitLists.set(ol, { start: startOf(ol), parts: new Map() }); };
        if (next) track(list);
        exec(command);
        // Safari can leave the new list inside the bold or italic its line started with. The empty
        // tag stays, because undo puts the text back into it.
        editor().querySelectorAll('strong, b, em, i, u, del, s, strike, a, code, span').forEach((tag) => {
            const lists = Array.from(tag.children).filter((node) => /^[OU]L$/.test(node.nodeName));
            if (lists.length) tag.after(...lists);
        });
        const rest = next?.isConnected ? next.parentNode : null;
        if (rest?.nodeName !== 'OL' || rest.firstElementChild !== next) return;
        track(rest);
        splitLists.get(rest).parts.set(next, number);
        setStart(rest, number);
    }

    function setStart(list, number) {
        if (number !== 1) list.setAttribute('start', String(number));
        else list.removeAttribute('start');
    }

    // Native undo and redo move the lines but not the number, which is an attribute.
    function renumberAfterUndo(event) {
        if (!/^history/.test(event.inputType)) return;
        editor().querySelectorAll('ol').forEach((list) => {
            const split = splitLists.get(list);
            if (split) setStart(list, split.parts.get(list.firstElementChild) ?? split.start);
        });
    }

    function leaveLists() {
        for (let depth = 0; depth < 8; depth += 1) {
            const ctx = context();
            const list = ctx?.item && closest(ctx.start, 'ul, ol');
            if (!list) return;
            const task = taskItem(ctx);
            const box = task && checkboxOf(task);
            if (box) keepSelection(() => removeCheckbox(box));
            execList(list.nodeName === 'OL' ? 'insertOrderedList' : 'insertUnorderedList');
        }
    }

    function removeCheckbox(box) {
        const range = document.createRange();
        range.setStartBefore(box);
        const next = box.nextSibling;
        if (next?.nodeType === Node.TEXT_NODE && /^[ \u00a0]/.test(next.data)) range.setEnd(next, 1);
        else range.setEndAfter(box);
        selectRange(range);
        exec('delete');
    }

    const isBlock = (node) => /^(BLOCKQUOTE|DIV|H[1-6]|HR|INPUT|LI|OL|P|PRE|TABLE|UL)$/.test(node?.nodeName);

    // The lines of text in a block, each as a range. Nested blocks and line breaks end a line, even
    // when the break sits inside bold or a link.
    function linesOf(block) {
        const lines = [];
        let first = null;
        let last = null;
        const finish = () => {
            if (first) {
                const line = document.createRange();
                if (first.nodeType === Node.TEXT_NODE) line.setStart(first, first.data.search(/\S/));
                else line.setStartBefore(first);
                line.setEndAfter(last);
                lines.push(line);
            }
            first = last = null;
        };
        const walk = (parent) => parent.childNodes.forEach((node) => {
            if (isBlock(node) || node.nodeName === 'BR') finish();
            else if (node.nodeType === Node.TEXT_NODE && !first && !/\S/.test(node.data)) return;
            else if (node.nodeType === Node.TEXT_NODE || node.nodeName === 'IMG') {
                first ??= node;
                last = node;
            } else walk(node);
        });
        walk(block);
        finish();
        return lines;
    }

    function selectedLines(range) {
        const blocks = Array.from(editor().querySelectorAll(`p, div, li, blockquote, ${HEADING}`)).filter((block) => range.intersectsNode(block));
        return [editor(), ...blocks].flatMap(linesOf).filter((line) => {
            if (range.compareBoundaryPoints(Range.END_TO_START, line) >= 0 || range.compareBoundaryPoints(Range.START_TO_END, line) <= 0) return false;
            const part = line.cloneRange();
            if (range.compareBoundaryPoints(Range.START_TO_START, part) > 0) part.setStart(range.startContainer, range.startOffset);
            if (range.compareBoundaryPoints(Range.END_TO_END, part) < 0) part.setEnd(range.endContainer, range.endOffset);
            return /\S/.test(textIn(part));
        }).sort((a, b) => a.compareBoundaryPoints(Range.START_TO_START, b));
    }

    // What a tool acts on. A selection that only touches the end of the line above, or the start of
    // the one below, leaves that line alone.
    function scopeOf(id, ctx) {
        if (ctx.range.collapsed || !/List$|^blockquote$|^fencedCode$/.test(id)) return ctx;
        if (ctx.scope) return ctx.scope;
        ctx.scope = ctx;
        const lines = selectedLines(ctx.range);
        if (!lines.length) return ctx;
        const range = ctx.range.cloneRange();
        const last = lines[lines.length - 1];
        const early = range.compareBoundaryPoints(Range.START_TO_START, lines[0]) < 0;
        const late = range.compareBoundaryPoints(Range.END_TO_END, last) > 0;
        if (early) range.setStart(lines[0].startContainer, lines[0].startOffset);
        if (late) range.setEnd(last.endContainer, last.endOffset);
        // Selected code or a table cell isn't a line, and must not be left out quietly.
        if ((early || late) && textIn(range).replace(/\s/g, '') === textIn(ctx.range).replace(/\s/g, '')) ctx.scope = context(range);
        return ctx.scope;
    }

    // Browsers join the selected paragraphs when they change style, so change one line at a time.
    function forEachLine(ctx, change) {
        const lines = ctx.range.collapsed ? [] : selectedLines(ctx.range);
        if (!lines.length) {
            change(ctx);
            return;
        }
        keepSelection(() => {
            const places = lines.map((line) => textPlace(line.startContainer, line.startOffset, { start: true }));
            places.forEach((place) => {
                const at = findPlace(place);
                if (!at) return;
                window.getSelection().collapse(...at);
                change(context());
            });
        });
    }

    function setStyle(id, ctx) {
        if (ctx.pre) {
            codeBlockOff(ctx.pre);
            return;
        }
        forEachLine(ctx, (line) => {
            // Text in a list is a paragraph already, unless it is a heading.
            if (line.item && id === 'paragraph' && !closest(line.start, HEADING)) return;
            if (line.item && id !== 'paragraph') {
                const place = textPlace(line.range.startContainer, line.range.startOffset);
                leaveLists();
                const at = findPlace(place);
                if (at) window.getSelection().collapse(...at);
            }
            exec('formatBlock', id === 'paragraph' ? 'p' : id);
        });
    }

    // Lists and code blocks made from a heading would stay inside it.
    function clearHeadings() {
        const ctx = context();
        if (!ctx.heading && !Array.from(editor().querySelectorAll(HEADING)).some((node) => ctx.range.intersectsNode(node))) return;
        forEachLine(ctx, (line) => { if (closest(line.start, HEADING)) exec('formatBlock', 'p'); });
    }

    function topBlocks(ctx) {
        const top = (node) => {
            let block = node;
            while (block && block !== editor() && block.parentNode !== editor()) block = block.parentNode;
            return block === editor() ? null : block;
        };
        const first = top(ctx.start);
        const last = top(ctx.end);
        const blocks = [];
        for (let node = first; node; node = node.nextSibling) {
            blocks.push(node);
            if (node === last) break;
        }
        return blocks;
    }

    // Code can't hold an image, or a link with more to it than its own text.
    function losesContent(range) {
        const isPlain = (link) => {
            const text = link.textContent.trim();
            const href = link.getAttribute('href');
            return !link.title && (href === text || href === `mailto:${text}` || (/^www\./i.test(text) && href === `http://${text}`));
        };
        const lost = Array.from(editor().querySelectorAll('img, a[href]'))
            .some((node) => range.intersectsNode(node) && (node.nodeName === 'IMG' || !isPlain(node)));
        if (lost) announce('Code can’t hold images or links · take them out first');
        return lost;
    }

    function codeBlockOn() {
        // Check everything first, so a refusal leaves the text as it was.
        const found = topBlocks(context());
        const isOther = (node) => isBlock(node) && !TOP_BLOCK.test(node.nodeName);
        if (found.some(isOther)) {
            announce('Select plain paragraphs to make a code block');
            return;
        }
        if (found.length && losesContent(lineRange(found[0], found[found.length - 1]))) return;
        // On an empty page, or straight after a divider, the text has no block of its own yet.
        if (!found.length || found.some((node) => !isBlock(node))) exec('formatBlock', 'p');
        clearHeadings();
        const ctx = context();
        const blocks = ctx ? topBlocks(ctx).filter((node) => node.nodeType === Node.ELEMENT_NODE) : [];
        if (!blocks.length || blocks.some((node) => !TOP_BLOCK.test(node.nodeName))) return;
        const last = blocks[blocks.length - 1];
        const text = blocks.map((block) => block.innerText.replace(/\n$/, '')).join('\n');
        const range = document.createRange();
        range.setStart(blocks[0], 0);
        range.setEnd(last, last.childNodes.length);
        const needsLine = !last.nextElementSibling;
        selectRange(range);
        exec('insertHTML', `<pre data-new-block><code>${escapeHtml(text) || '\n'}</code></pre>${needsLine ? '<p><br></p>' : ''}`);
        const pre = editor().querySelector('pre[data-new-block]');
        if (!pre) return;
        pre.removeAttribute('data-new-block');
        caretAt(pre.querySelector('code') || pre, Boolean(text));
    }

    // A table goes below the paragraph the caret is in, or takes the place of an empty one.
    function insertTable(ctx) {
        let [block] = topBlocks({ start: ctx.end, end: ctx.end });
        // On a new page the first line has no block of its own.
        while (block?.nextSibling && !isBlock(block) && !isBlock(block.nextSibling)) block = block.nextSibling;
        if (block && !(/^(P|DIV)$/.test(block.nodeName) && emptyBlock(block))) {
            lineAfter(block);
            block = block.nextSibling;
        }
        const range = document.createRange();
        range.selectNodeContents(block || editor());
        const row = (cell) => `<tr>${`<${cell}><br></${cell}>`.repeat(2)}</tr>`;
        const line = block && !block.nextElementSibling ? '<p><br></p>' : '';
        selectRange(range);
        exec('insertHTML', `<table data-new-block><thead>${row('th')}</thead><tbody>${row('td').repeat(2)}</tbody></table>${line}`);
        const table = editor().querySelector('table[data-new-block]');
        if (!table) return;
        table.removeAttribute('data-new-block');
        caretAt(table.querySelector('th'));
    }

    // Adding a row puts the whole table back in, so one undo takes the row out again.
    function addRow(table) {
        const copy = table.cloneNode(true);
        const last = copy.rows[copy.rows.length - 1];
        const row = document.createElement('tr');
        Array.from(last.cells).forEach((cell) => {
            const next = document.createElement('td');
            const align = cell.getAttribute('align');
            if (align) next.setAttribute('align', align);
            next.append(document.createElement('br'));
            row.append(next);
        });
        const body = copy.tBodies[copy.tBodies.length - 1] || copy.appendChild(document.createElement('tbody'));
        body.append(row);
        copy.setAttribute('data-new-block', '');
        const range = document.createRange();
        range.selectNode(table);
        selectRange(range);
        exec('insertHTML', copy.outerHTML);
        const added = editor().querySelector('table[data-new-block]');
        if (!added) return;
        added.removeAttribute('data-new-block');
        caretAt(added.rows[added.rows.length - 1].cells[0]);
    }

    function codeBlockOff(pre) {
        if (!/\S/.test(pre.textContent)) {
            // Browsers can't keep the caret in an empty block they change, so give it a letter first.
            pre.querySelectorAll('code').forEach((code) => code.removeAttribute('class'));
            select(pre);
            exec('insertText', 'x');
            exec('removeFormat');
            exec('formatBlock', 'p');
            exec('delete');
            return;
        }
        keepSelection(() => {
            // Highlighting makes the code a block of its own, which the commands would then keep.
            pre.querySelectorAll('code').forEach((code) => code.removeAttribute('class'));
            // Empty lines at the end would stay behind as a code block of their own.
            const end = findPlace({ ...textPlace(pre, pre.childNodes.length), next: false, gap: 0 });
            if (/\S/.test(pre.textContent) && /\n\s*\n\s*$/.test(pre.textContent) && end) {
                const rest = document.createRange();
                rest.selectNodeContents(pre);
                rest.setStart(...end);
                selectRange(rest);
                exec('delete');
            }
            // From the first character to the last. The edges of the block itself would also take in
            // the end of a code block just above it.
            const selectCode = () => {
                const range = document.createRange();
                const from = findPlace({ ...textPlace(pre, 0), next: true });
                const to = findPlace({ ...textPlace(pre, pre.childNodes.length), next: false, gap: 0 });
                range.selectNodeContents(pre);
                if (/\S/.test(pre.textContent) && from && to) {
                    range.setStart(...from);
                    range.setEnd(...to);
                }
                selectRange(range);
            };
            selectCode();
            exec('removeFormat');
            selectCode();
            exec('formatBlock', 'p');
        });
    }

    function toggleInlineCode(ctx) {
        if (ctx.code) {
            unwrap(ctx.code);
            return;
        }
        const { range } = ctx;
        // Leave a space at either end of the selection outside the code.
        while (range.startContainer.nodeType === Node.TEXT_NODE && range.toString().trim() && /\s/.test(range.startContainer.data[range.startOffset] || '')) range.setStart(range.startContainer, range.startOffset + 1);
        while (range.endContainer.nodeType === Node.TEXT_NODE && range.toString().trim() && /\s/.test(range.endContainer.data[range.endOffset - 1] || '')) range.setEnd(range.endContainer, range.endOffset - 1);
        selectRange(range);
        const text = window.getSelection().toString();
        if (!text.trim()) {
            announce('Select the text to show as code');
            return;
        }
        if (/\n/.test(text)) {
            announce('Select text in one paragraph, or use Code block');
            return;
        }
        if (losesContent(ctx.range)) return;
        wrapInline(ctx.range, 'code', escapeHtml(text));
    }

    // The text and tags on the same line as these two nodes.
    function lineRange(first, last) {
        while (first.previousSibling && !isBlock(first.previousSibling)) first = first.previousSibling;
        while (last.nextSibling && !isBlock(last.nextSibling)) last = last.nextSibling;
        const range = document.createRange();
        range.setStartBefore(first);
        range.setEndAfter(last);
        return range;
    }

    // Changes one tag by putting its whole line back in, so native undo covers it.
    function rewriteTag(tag, change) {
        const block = blockOf(tag);
        let child = tag;
        while (child.parentNode !== block) child = child.parentNode;
        const line = lineRange(child, child);
        const holder = document.createElement('div');
        tag.setAttribute('data-rewrite', '');
        holder.append(line.cloneContents());
        tag.removeAttribute('data-rewrite');
        const copy = holder.querySelector('[data-rewrite]');
        copy.removeAttribute('data-rewrite');
        change(copy);
        // Plain text put back over a line that was all one tag would land inside that tag again.
        if (!holder.firstElementChild && line.toString() === tag.textContent) {
            keepSelection(() => {
                select(tag);
                exec('removeFormat');
            });
            return;
        }
        keepSelection(() => {
            selectRange(line);
            exec('insertHTML', holder.innerHTML);
        });
    }

    function unwrap(tag) {
        rewriteTag(tag, (copy) => copy.replaceWith(...copy.childNodes));
    }

    // At the start or end of a line, browsers drop a tag inserted around part of the text. The
    // whole line goes back in with the tag in place, which they keep.
    function wrapInline(range, tag, html) {
        const block = blockOf(range.commonAncestorContainer);
        const childOf = (node) => { while (node && node.parentNode !== block) node = node.parentNode; return node; };
        const first = childOf(range.startContainer);
        const last = childOf(range.endContainer);
        const wrapped = `<${tag}>${html}</${tag}>`;
        if (!first || !last) {
            exec('insertHTML', wrapped);
            return;
        }
        const whole = lineRange(first, last);
        const before = whole.cloneRange();
        before.setEnd(range.startContainer, range.startOffset);
        const after = whole.cloneRange();
        after.setStart(range.endContainer, range.endOffset);
        if (before.toString().trim() && after.toString().trim()) {
            exec('insertHTML', wrapped);
            return;
        }
        const markup = (part) => {
            const holder = document.createElement('div');
            holder.append(part.cloneContents());
            // Cloning leaves an empty copy of any tag the selection was cut from.
            holder.querySelectorAll('strong, b, em, i, u, del, s, a, code').forEach((node) => { if (!node.textContent && !node.querySelector('img')) node.remove(); });
            return holder.innerHTML;
        };
        const start = before.toString().length;
        const line = markup(before) + wrapped + markup(after);
        keepSelection(() => {
            selectRange(whole);
            exec('insertHTML', line);
        });
        if (!start && !after.toString()) window.getSelection().collapseToEnd();
    }

    // Browsers split a line in a quote in two around something inserted into it. Putting the whole
    // line back in, with the new part in place, keeps it together.
    function insertInline(html) {
        const range = currentRange();
        const added = document.createElement('div');
        added.innerHTML = html;
        const block = range && blockOf(range.startContainer);
        const isLine = block && /^(P|DIV|H[1-6])$/.test(block.nodeName) && !block.querySelector(BLOCK) && closest(block.parentNode, 'blockquote') && blockOf(range.endContainer) === block &&
            /\S/.test(block.textContent) && !closest(range.startContainer, 'a, code') && !closest(range.endContainer, 'a, code') &&
            !added.querySelector(`${BLOCK}, ul, ol, table, hr, br`);
        if (!isLine) {
            exec('insertHTML', html);
            return;
        }
        const childAt = (node, offset) => {
            if (node === block) return block.childNodes[Math.min(offset, block.childNodes.length - 1)];
            while (node.parentNode !== block) node = node.parentNode;
            return node;
        };
        const line = lineRange(childAt(range.startContainer, range.startOffset), childAt(range.endContainer, range.endOffset));
        const copy = document.createElement('div');
        copy.append(line.cloneContents());
        const indexOf = (node) => Array.prototype.indexOf.call(node.parentNode.childNodes, node);
        const inCopy = (node, offset) => {
            if (node === block) return [copy, offset - line.startOffset];
            const path = [];
            for (let at = node; at !== block; at = at.parentNode) path.unshift(indexOf(at));
            path[0] -= line.startOffset;
            return [path.reduce((parent, index) => parent.childNodes[index], copy), offset];
        };
        const spot = document.createRange();
        spot.setStart(...inCopy(range.startContainer, range.startOffset));
        spot.setEnd(...inCopy(range.endContainer, range.endOffset));
        spot.deleteContents();
        // Bold or italics around it end before the new part and start again after it, as elsewhere.
        let tag = spot.startContainer;
        while (tag !== copy && tag.parentNode !== copy) tag = tag.parentNode;
        if (tag.nodeType === Node.ELEMENT_NODE && tag !== copy) {
            spot.setEndAfter(tag);
            const rest = spot.extractContents();
            spot.setStartAfter(tag);
            spot.collapse(true);
            [tag, rest.firstChild].forEach((node) => { if (node && !node.textContent && !node.querySelector('img')) node.remove(); });
            spot.insertNode(rest);
            spot.collapse(true);
        }
        const all = document.createRange();
        all.selectNodeContents(added);
        spot.insertNode(all.extractContents());
        spot.setStart(copy, 0);
        let left = textIn(spot).trimStart().length;
        selectRange(line);
        exec('insertHTML', copy.innerHTML);
        // The caret goes right behind the new part, counted from the first character on the line.
        // Browsers can drop spaces in front of it, such as the one behind a checkbox.
        let skip = true;
        const walker = document.createTreeWalker(blockOf(window.getSelection().anchorNode), NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        while (walker.nextNode()) {
            const node = walker.currentNode;
            const from = skip && node.data ? node.data.search(/\S/) : 0;
            const size = node.nodeName === 'IMG' ? 1 : (node.data?.length || 0) - from;
            if (!size || from < 0) continue;
            skip = false;
            if (left > size) {
                left -= size;
                continue;
            }
            const range = document.createRange();
            if (node.nodeName !== 'IMG') range.setStart(node, from + left);
            else if (left) range.setStartAfter(node);
            else range.setStartBefore(node);
            range.collapse(true);
            selectRange(range);
            return;
        }
    }

    function boldInHeading(ctx) {
        if (ctx.strong) {
            unwrap(ctx.strong);
            return;
        }
        if (ctx.range.collapsed) {
            announce('Headings are already bold');
            return;
        }
        // Browsers drop a link when text inside it is replaced, so the whole line goes back in.
        const line = document.createRange();
        line.selectNodeContents(ctx.heading);
        const holder = document.createElement('div');
        holder.append(line.cloneContents());
        wrapCopy(textNodes(ctx.heading), holder, ctx.range, 'bold');
        keepSelection(() => {
            selectRange(line);
            exec('insertHTML', holder.innerHTML);
        });
    }

    function toggleQuote(ctx) {
        if (!ctx.quote) {
            if (selectedLines(ctx.range).length < 2) exec('formatBlock', 'blockquote');
            else {
                // Indenting keeps the paragraphs apart inside one quote, but adds its own look.
                keepSelection(() => exec('indent'));
                editor().querySelectorAll('blockquote[style]').forEach((quote) => quote.removeAttribute('style'));
            }
            return;
        }
        const quotes = Array.from(editor().querySelectorAll('blockquote')).filter((quote) => ctx.range.intersectsNode(quote) && !closest(quote.parentNode, 'blockquote'));
        keepSelection(() => quotes.forEach((quote) => {
            select(quote);
            exec('outdent');
        }));
    }

    // Chrome can move the caret to the start of the line when it makes a list.
    function toggleList(command) {
        clearHeadings();
        if (editor().textContent) keepSelection(() => execList(command));
        else exec(command);
    }

    function removeCheckboxes(items) {
        const boxes = items.map(checkboxOf).filter(Boolean);
        if (boxes.length) keepSelection(() => boxes.forEach(removeCheckbox));
        return boxes.length;
    }

    function toggleBullets(id, ctx) {
        // A task is a bullet with a checkbox. Making it a bullet, or taking it out of its list, drops the box.
        const removed = id === 'bulletList' || query(QUERY[id]) ? removeCheckboxes(selectedItems(ctx)) : 0;
        if (removed && id === 'bulletList' && query(QUERY[id])) return;
        toggleList(RICH_EXEC[id]);
    }

    const checkboxOf = (item) => item.querySelector(':scope > input[type="checkbox"], :scope > p:first-child > input[type="checkbox"]');

    // Before formatted text, browsers would put the checkbox inside the bold or italic. The whole
    // line goes back in with the checkbox in front.
    function addCheckbox(item) {
        const box = '<input type="checkbox">&nbsp;';
        const line = item.firstElementChild?.nodeName === 'P' ? item.firstElementChild : item;
        const first = () => Array.from(line.childNodes).find((node) => !isBlankText(node));
        const start = first();
        caretAt(line);
        if (start?.nodeType !== Node.ELEMENT_NODE || isBlock(start) || start.nodeName === 'BR') {
            exec('insertHTML', box);
            return;
        }
        const empty = !/\S/.test(textIn(lineRange(start, start)));
        // With no text to replace, the formatting carried over from the line above would stay.
        if (empty) exec('insertText', '\u00a0');
        const range = lineRange(first() || line.firstChild, first() || line.lastChild);
        const holder = document.createElement('div');
        if (!empty) holder.append(range.cloneContents());
        selectRange(range);
        exec('insertHTML', box + holder.innerHTML);
    }

    function selectedItems(ctx) {
        if (ctx.range.collapsed) return [closest(ctx.start, 'li')].filter(Boolean);
        const items = Array.from(editor().querySelectorAll('li')).filter((item) => ctx.range.intersectsNode(item));
        return items.filter((item) => !items.some((other) => other !== item && item.contains(other)));
    }

    function toggleTaskList(ctx) {
        let items = selectedItems(ctx);
        if (!items.length || (!ctx.range.collapsed && selectedLines(ctx.range).some((line) => !closest(line.startContainer, 'li')))) {
            toggleList('insertUnorderedList');
            const now = context();
            items = now ? selectedItems(now) : [];
            if (!items.length) {
                announce('Could not make a list here · switch to Markdown');
                return;
            }
        }
        const removing = items.every(checkboxOf);
        const empty = items.length === 1 && !items[0].textContent.trim();
        const change = () => items.forEach((item) => {
            const box = checkboxOf(item);
            if (removing) removeCheckbox(box);
            else if (!box) addCheckbox(item);
        });
        if (empty) change();
        else keepSelection(change);
    }

    function apply(id, selected, exact) {
        const ctx = scopeOf(id, selected);
        if (ctx !== selected) selectRange(ctx.range);
        if (id === 'taskList') toggleTaskList(ctx);
        else if (/^h[1-6]$/.test(id)) setStyle(!exact && currentStyle(ctx) === id ? 'paragraph' : id, ctx);
        else if (id === 'paragraph') setStyle(id, ctx);
        else if (id === 'code') toggleInlineCode(ctx);
        else if (id === 'fencedCode') { if (ctx.pre) codeBlockOff(ctx.pre); else codeBlockOn(); }
        else if (id === 'blockquote') toggleQuote(ctx);
        else if (id === 'table') insertTable(ctx);
        else if (id === 'bold' && ctx.heading) boldInHeading(ctx);
        else if (RICH_EXEC[id]) {
            if (/List$/.test(id)) toggleBullets(id, ctx);
            else if (INLINE_TAG[id] && isActive(id, ctx)) turnOff(id, ctx);
            else {
                // A divider goes in where the selection ends, and leaves the selected text alone.
                if (id === 'rule') window.getSelection().collapse(ctx.range.endContainer, ctx.range.endOffset);
                exec(RICH_EXEC[id]);
            }
        } else return false;
        return true;
    }

    // `exact` is a menu choice: picking the style that is already set keeps it. Shortcuts toggle.
    function run(id, { exact = false } = {}) {
        if (blockRichMutation()) return false;
        const lost = richSelectionRange() ? null : currentRange();
        editor().focus({ preventScroll: true });
        if (lost) selectRange(lost);
        let ctx = context();
        if (!ctx) {
            caretAt(editor(), true);
            ctx = context();
        }
        const reason = ctx ? unavailable(id, ctx) : 'Place the cursor in the text first';
        if (reason) {
            announce(reason);
            return false;
        }
        if (id === 'link') {
            openLinkDialog(ctx.range, ctx.link);
            return true;
        }
        if (id === 'image') {
            openImageDialog(ctx.range);
            return true;
        }
        if (ctx && !survives(id, ctx)) {
            announce('Markdown can’t write that mix. Try the whole word');
            return false;
        }
        return edit(() => apply(id, ctx, exact));
    }

    // ---------- keys inside blocks ----------

    function emptyBlock(node) {
        return node && !/\S/.test(node.textContent) && !node.querySelector('img, hr, table, input');
    }

    function edit(change) {
        let result;
        running = true;
        try {
            result = change();
        } finally {
            running = false;
        }
        // The new block may still be empty. Keep it, so typing goes into the style that was picked.
        syncFromRich({ keepEmpty: true });
        enableRichTasks();
        renderFormatState();
        return result;
    }

    function onEnter(event, ctx) {
        const task = taskItem(ctx);
        if (task) {
            const box = checkboxOf(task);
            if (blockRichMutation(event)) return;
            event.preventDefault();
            edit(() => {
                if (/\S/.test(task.textContent)) {
                    exec('insertParagraph');
                    const item = closest(context()?.start, 'li');
                    if (!item || item === task || checkboxOf(item)) return;
                    if (/\S/.test(item.textContent)) keepSelection(() => addCheckbox(item));
                    else addCheckbox(item);
                } else {
                    removeCheckbox(box);
                    exec('insertParagraph');
                }
            });
            return;
        }
        const quote = closest(ctx.start, 'blockquote');
        const line = quote && closest(ctx.start, 'p, div, li, blockquote');
        if (!quote || line.nodeName === 'LI' || !emptyBlock(line)) return;
        if (line === quote) {
            if (blockRichMutation(event)) return;
            event.preventDefault();
            edit(() => exec('formatBlock', 'p'));
        } else if (line === quote.lastElementChild && quote.parentNode === editor()) {
            // Moving the empty line out would carry the quote's italics with it, so start a new one.
            event.preventDefault();
            line.remove();
            lineAfter(quote);
        }
    }

    // Marks and addresses change once the key press is over, or as the next one starts. Safari puts
    // anything done during it in the same undo step, and undo has to bring back what was typed.
    let waiting = null;

    function onTyped(event) {
        const isSpace = event.inputType === 'insertText' && /^[ \u00a0]$/.test(event.data || '');
        if (running || (!isSpace && event.inputType !== 'insertParagraph')) return;
        const caret = richSelectionRange();
        if (!caret?.collapsed) return;
        let text = caret.startContainer;
        let end = caret.startOffset;
        if (!isSpace) {
            // Only the line that Enter was pressed in, which ends right before this one.
            let line = blockOf(text);
            while (line !== editor() && !line.previousSibling && line.nodeName !== 'LI' && line.parentNode !== editor()) line = line.parentNode;
            text = line === editor() ? null : line.previousSibling;
            while (text?.lastChild) text = text.lastChild;
            end = text?.data?.length;
        }
        if (text?.nodeType !== Node.TEXT_NODE) return;
        const change = (isSpace && typedMark(text, end)) || typedAddress(text, end);
        if (!change) return;
        const before = text.data;
        waiting = () => {
            const now = richSelectionRange();
            if (!now?.collapsed || !text.isConnected || text.data !== before || blockRichMutation()) return;
            edit(() => {
                change();
                if (!isSpace) selectRange(now);
            });
        };
        setTimeout(finishTyped);
    }

    function finishTyped() {
        const change = waiting;
        waiting = null;
        change?.();
    }

    // Typing "## " at the start of a line makes a heading, and so on.
    function typedMark(text, end) {
        const block = text.parentNode;
        if (block !== editor() && (block.parentNode !== editor() || !/^(P|DIV)$/.test(block.nodeName))) return null;
        const start = lineRange(text, text);
        start.setEnd(text, end);
        const mark = start.toString().match(TYPED_MARK);
        if (!mark || start.cloneContents().firstElementChild) return null;
        if (/<br\b[^>]*>(?!$)/.test(htmlAfter(text, end))) return null; // more lines follow in the same paragraph
        const [, signs, bullet, number] = mark;
        return () => {
            const line = lineRange(text, text);
            const rest = htmlAfter(text, end).replace(/<br>$/, '');
            const content = /[^\s\u00a0]/.test(line.toString().slice(mark[0].length)) || /<img\b/.test(rest) ? rest : '<br>';
            const wrap = (outer, inner) => `<${outer} data-new-block>${inner ? `<${inner}>${content}</${inner}>` : content}</${outer}>`;
            selectRange(line);
            exec('insertHTML', signs ? wrap(`h${signs.length}`) : bullet ? wrap('ul', 'li') : number ? wrap('ol', 'li') : wrap('blockquote', 'p'));
            const made = editor().querySelector('[data-new-block]');
            if (!made) return;
            made.removeAttribute('data-new-block');
            caretAt(made.querySelector('li, p') || made);
        };
    }

    function htmlAfter(text, offset) {
        const rest = lineRange(text, text);
        rest.setStart(text, offset);
        const holder = document.createElement('div');
        holder.append(rest.cloneContents());
        return holder.innerHTML;
    }

    // An address becomes a link once a space or a new line follows it, the same as when Markdown reads it.
    function typedAddress(text, end) {
        if (state.preferences.flavor !== 'GFM' || closest(text, 'a, code, pre')) return null;
        const recent = text.data.slice(Math.max(0, end - 2001), end);
        const word = recent.slice(recent.slice(0, -1).search(/\S*$/));
        if (word.length > 2000 || !/:\/\/|www\.|@/i.test(word)) return null;
        let from = end - word.length;
        const token = marked.Lexer.lexInline(word).find((part) => {
            if (part.type === 'link') return true;
            from += part.raw.length;
            return false;
        });
        if (!token || /^[[<]/.test(token.raw)) return null;
        // Take the address from the page this would be read back as, so both are spelled the same.
        const page = document.createElement('div');
        page.innerHTML = markdownToHtml(token.raw);
        const link = page.querySelector('a[href]');
        if (link?.textContent !== token.raw || !safeUrl(link.getAttribute('href'))) return null;
        return () => {
            const range = document.createRange();
            range.setStart(text, from);
            range.setEnd(text, end);
            const tail = document.createElement('div');
            tail.textContent = range.toString().slice(token.raw.length);
            selectRange(range);
            insertInline(link.outerHTML + tail.innerHTML);
        };
    }

    // Tab moves between the cells of a table, and adds a row after the last one. Shift and Tab in the
    // first cell, or Escape and then Tab, goes on to the next control as usual.
    function onTab(event, ctx) {
        const cell = closest(ctx.end, 'td, th');
        const table = cell?.closest('table');
        if (!table || tabReleased) return;
        const cells = Array.from(table.querySelectorAll('th, td'));
        const next = cells[cells.indexOf(cell) + (event.shiftKey ? -1 : 1)];
        if (!next && event.shiftKey) return;
        if (!next && blockRichMutation(event)) return;
        event.preventDefault();
        if (!next) edit(() => addRow(table));
        else if (emptyBlock(next)) caretAt(next);
        else select(next);
        closest(context()?.start, 'td, th')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        renderFormatState();
    }

    // An empty line saves nothing, so it needs no undo step.
    function lineAfter(block, side = 'after') {
        const line = document.createElement('p');
        line.append(document.createElement('br'));
        block[side](line);
        caretAt(line);
        line.scrollIntoView({ block: 'nearest' });
        renderFormatState();
    }

    // True when nothing but the rest of this visual line is left in the block, or before the caret in it.
    function onEdgeLine(range, block, first) {
        const rest = document.createRange();
        rest.selectNodeContents(block);
        if (first) rest.setEnd(range.startContainer, range.startOffset);
        else rest.setStart(range.endContainer, range.endOffset);
        if ((first ? /\n/ : /\n./).test(rest.toString())) return false;
        const rects = Array.from(rest.getClientRects()).filter((rect) => rect.height);
        if (!rects.length) return true;
        const tops = rects.map((rect) => rect.top);
        const own = first ? rects[rects.length - 1] : rects[0];
        return (first ? own.top - Math.min(...tops) : Math.max(...tops) - own.top) < own.height * 0.7;
    }

    // Nothing can be typed above a quote, code block or table that starts the document.
    function leaveUpwards(event, ctx) {
        let block = ctx.start;
        while (block && block.parentNode !== editor()) block = block.parentNode;
        if (!block || !/^(PRE|BLOCKQUOTE|TABLE)$/.test(block.nodeName) || block.previousElementSibling) return;
        if (!ctx.range.collapsed || !onEdgeLine(ctx.range, block, true)) return;
        event.preventDefault();
        lineAfter(block, 'before');
    }

    // A quote, code block or table that ends the document would otherwise trap the caret.
    function leaveBlock(event, ctx, force) {
        let block = ctx.end;
        while (block && block.parentNode !== editor()) block = block.parentNode;
        if (!block || !/^(PRE|BLOCKQUOTE|TABLE)$/.test(block.nodeName)) return;
        const next = block.nextElementSibling;
        if (!force && (next || !ctx.range.collapsed || !onEdgeLine(ctx.range, block))) return;
        event.preventDefault();
        if (force && next && emptyBlock(next)) {
            caretAt(next);
            return;
        }
        lineAfter(block);
    }

    function onKeydown(event) {
        if (event.isComposing || event.keyCode === 229 || event.altKey || event.defaultPrevented) return;
        const modifier = event.metaKey || event.ctrlKey;
        if (event.shiftKey && (modifier || !/^(Enter|Tab)$/.test(event.key))) return;
        if (event.key !== 'Enter' && !(/^(ArrowDown|ArrowUp|Tab)$/.test(event.key) && !modifier)) return;
        const ctx = context();
        if (!ctx) return;
        if (event.key === 'Tab') onTab(event, ctx);
        else if (event.key === 'ArrowUp') leaveUpwards(event, ctx);
        else if (event.key === 'Enter' && !modifier) {
            if (ctx.pre) {
                // Safari would split the code into two blocks.
                if (blockRichMutation(event)) return;
                event.preventDefault();
                edit(() => exec('insertLineBreak'));
            } else if (ctx.range.collapsed && !ctx.cell && !event.shiftKey) onEnter(event, ctx);
        } else leaveBlock(event, ctx, event.key === 'Enter');
    }

    // ---------- toolbar and menus ----------

    // When the row is too narrow, tools move into More formatting in this order.
    const TUCK_ORDER = ['strikeThrough', 'underline', 'code', 'insertOrderedList', 'quote', null, 'taskList', 'insertUnorderedList', 'link'];
    let fitted = '';

    function fitToolbar({ force = false } = {}) {
        const toolbar = document.querySelector('.format-toolbar');
        const key = `${toolbar.parentElement.parentElement.clientWidth} ${toolbar.getClientRects().length} ${state.preferences.flavor}`;
        if (key === fitted && !force) return;
        fitted = key;
        toolbar.classList.remove('is-compact');
        toolbar.querySelectorAll('.is-tucked').forEach((tool) => tool.classList.remove('is-tucked'));
        for (const command of TUCK_ORDER) {
            if (toolbar.scrollWidth <= toolbar.clientWidth) return;
            if (command) toolbar.querySelector(`[data-command="${command}"]`).classList.add('is-tucked');
            else toolbar.classList.add('is-compact');
        }
    }

    function render() {
        const range = richSelectionRange();
        if (range) lastRange = insideBlocks(range);
        // With the selection gone, the buttons keep showing what they will act on.
        else if (currentRange() && document.activeElement?.closest('.edit-header, .format-menu')) return;
        const ctx = range ? context() : null;
        document.querySelectorAll('.format-tool[data-command]').forEach((button) => {
            const id = TOOLBAR_COMMAND_IDS[button.dataset.command] || button.dataset.command;
            const active = isActive(id, ctx);
            button.classList.toggle('is-active', active);
            button.setAttribute('aria-pressed', String(active));
            setActionEnabled(button, !unavailable(id, ctx));
            if (id === 'taskList') button.hidden = state.preferences.flavor !== 'GFM';
        });
        const style = currentStyle(ctx);
        const [, name, short] = STYLES.find(([id]) => id === style) || [null, style === 'code' ? 'Code' : 'Mixed', style === 'code' ? 'Code' : 'Mix'];
        const trigger = elements.blockStyleButton;
        trigger.querySelector('.style-name').textContent = name;
        trigger.querySelector('.style-short').textContent = short;
        trigger.setAttribute('aria-label', `Paragraph style: ${name}`);
        fitToolbar();
    }

    function menuItems(menu) {
        return Array.from(menu.panel.querySelectorAll('[role^="menuitem"]'));
    }

    function buildMenu(menu) {
        const ctx = context();
        const style = currentStyle(ctx);
        const rows = menu.kind === 'style'
            ? STYLES.map(([id, name, , keys]) => ({ id, name, keys, role: 'menuitemradio', checked: style === id }))
            : MORE.filter(([id]) => {
                if (/^(taskList|table)$/.test(id) && state.preferences.flavor !== 'GFM') return false;
                const button = Array.from(document.querySelectorAll('.format-tool[data-command]'))
                    .find((tool) => (TOOLBAR_COMMAND_IDS[tool.dataset.command] || tool.dataset.command) === id);
                return !button?.getClientRects().length;
            }).map(([id, name, keys]) => ({ id, name, keys, role: ['image', 'link', 'replaceClipboard', 'rule', 'table'].includes(id) ? 'menuitem' : 'menuitemcheckbox', checked: isActive(id, ctx) }));
        const reasons = new Set();
        menu.panel.replaceChildren(...rows.map((row) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'format-menu-item';
            item.tabIndex = -1;
            item.dataset.id = row.id;
            item.setAttribute('role', row.role);
            if (row.role !== 'menuitem') item.setAttribute('aria-checked', String(row.checked));
            const reason = unavailable(row.id, ctx);
            if (reason) {
                item.setAttribute('aria-disabled', 'true');
                reasons.add(reason);
            }
            const label = document.createElement('span');
            label.textContent = row.name;
            item.append(label);
            if (row.keys) {
                const keys = document.createElement('kbd');
                keys.setAttribute('aria-hidden', 'true');
                keys.textContent = row.keys.map(platformKey).join(IS_MAC ? '' : '+');
                item.append(keys);
            }
            return item;
        }));
        if (reasons.size) {
            const note = document.createElement('p');
            note.className = 'format-menu-note';
            note.textContent = [...reasons][0];
            menu.panel.append(note);
        }
    }

    function placeMenu(menu) {
        const anchor = menu.trigger.getBoundingClientRect();
        const view = window.visualViewport;
        const bottom = view ? view.offsetTop + view.height : window.innerHeight;
        const panel = menu.panel;
        panel.style.maxHeight = '';
        const width = panel.offsetWidth;
        panel.style.left = `${Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8))}px`;
        // On a phone the tools are at the bottom, so there is more room above them.
        const top = view ? view.offsetTop : 0;
        const above = anchor.top - top > bottom - anchor.bottom;
        panel.style.maxHeight = `${Math.max(120, above ? anchor.top - top - 14 : bottom - anchor.bottom - 14)}px`;
        panel.style.top = above ? `${anchor.top - 6 - panel.offsetHeight}px` : `${anchor.bottom + 6}px`;
    }

    // Android draws its Cut and Copy menu over the page while text is selected, so it would cover this one.
    // The selection steps aside until the menu closes. A highlight shows what is still meant.
    function setAside(menu) {
        if (!menu.range || menu.range.collapsed || document.activeElement !== editor()) return;
        const selection = window.getSelection();
        const { startContainer, startOffset } = menu.range;
        menu.backward = selection.focusNode === startContainer && selection.focusOffset === startOffset;
        menu.aside = true;
        if (window.CSS?.highlights && window.Highlight) window.CSS.highlights.set('plainhand-kept', new window.Highlight(menu.range));
        const caret = menu.range.cloneRange();
        caret.collapse(false);
        selectRange(caret);
    }

    // Text that arrives while the menu is open goes to the caret. It must not replace what was selected.
    function letGo(menu) {
        if (!menu?.aside) return false;
        menu.aside = false;
        window.CSS?.highlights?.delete('plainhand-kept');
        return true;
    }

    function bringBack(menu, hadFocus) {
        if (!letGo(menu)) return;
        const { range, revision, backward } = menu;
        if (!hadFocus && document.activeElement !== editor()) return;
        if (revision !== state.documentRevision || !editor().contains(range.startContainer) || !editor().contains(range.endContainer)) return;
        if (backward) window.getSelection().setBaseAndExtent(range.endContainer, range.endOffset, range.startContainer, range.startOffset);
        else selectRange(range);
    }

    function show(menu, { keyboard = false, last = false, touch = false } = {}) {
        close({ restore: false });
        if (blockRichMutation()) return;
        menu.range = currentRange();
        menu.revision = state.documentRevision;
        buildMenu(menu);
        if (touch) setAside(menu);
        menu.panel.hidden = false;
        menu.trigger.setAttribute('aria-expanded', 'true');
        openMenu = menu;
        placeMenu(menu);
        if (keyboard) focusItem(menu, last ? -1 : Math.max(0, menuItems(menu).findIndex((item) => item.getAttribute('aria-checked') === 'true')));
    }

    function focusItem(menu, index) {
        const items = menuItems(menu);
        items[(index + items.length) % items.length]?.focus();
    }

    function close({ restore = true } = {}) {
        const menu = openMenu;
        if (!menu) return;
        const hadFocus = menu.panel.contains(document.activeElement);
        openMenu = null;
        menu.panel.hidden = true;
        menu.trigger.setAttribute('aria-expanded', 'false');
        bringBack(menu, hadFocus);
        if (restore && hadFocus) menu.trigger.focus({ preventScroll: true });
    }

    function backToText({ range, revision }) {
        close({ restore: false });
        editor().focus({ preventScroll: true });
        if (range && revision === state.documentRevision && editor().contains(range.startContainer) && editor().contains(range.endContainer)) selectRange(range);
    }

    function choose(menu, item) {
        if (item.getAttribute('aria-disabled') === 'true') return;
        if (item.dataset.id === 'replaceClipboard') {
            close();
            replaceWithClipboard();
            return;
        }
        backToText(menu);
        run(item.dataset.id, { exact: true });
    }

    function onMenuKeydown(event) {
        const menu = openMenu;
        if (!menu || event.isComposing) return;
        const items = menuItems(menu);
        const index = items.indexOf(document.activeElement);
        const stop = () => { event.preventDefault(); event.stopPropagation(); };
        if (/^(Shift|Alt|Control|Meta)$/.test(event.key)) return;
        // A shortcut belongs to the app: step out of the way and let it through.
        if (event.metaKey || event.ctrlKey) backToText(menu);
        else if (event.key === 'Escape') { stop(); close(); }
        else if (event.key === 'ArrowDown') { stop(); focusItem(menu, index + 1); }
        else if (event.key === 'ArrowUp') { stop(); focusItem(menu, index < 0 ? -1 : index - 1); }
        else if (index < 0) {
            // Moving on from the selection needs it back. Anything typed goes to the caret.
            if (!/^(Arrow|Home|End|Page)/.test(event.key)) letGo(menu);
            close({ restore: false });
        }
        else if (event.key === 'Home') { stop(); focusItem(menu, 0); }
        else if (event.key === 'End') { stop(); focusItem(menu, -1); }
        else if (event.key === 'Enter' || event.key === ' ') { stop(); choose(menu, items[index]); }
        else if (event.key === 'Tab') close();
        else if (event.key.length === 1) {
            stop();
            const key = event.key.toLowerCase();
            const order = [...items.slice(index + 1), ...items.slice(0, index + 1)];
            order.find((item) => item.textContent.toLowerCase().startsWith(key) || item.dataset.id === `h${key}`)?.focus();
        }
    }

    function bindMenu(kind, trigger, panel) {
        const menu = { kind, trigger, panel, range: null, revision: 0 };
        // Keep the selection, and the keyboard on a phone, while the menu is open.
        [trigger, panel].forEach((node) => node.addEventListener('mousedown', (event) => event.preventDefault()));
        trigger.addEventListener('click', (event) => {
            if (openMenu === menu) close();
            else show(menu, { keyboard: event.detail === 0, touch: event.pointerType === 'touch' });
        });
        trigger.addEventListener('keydown', (event) => {
            if (openMenu || !/^Arrow(Down|Up)$/.test(event.key)) return;
            event.preventDefault();
            show(menu, { keyboard: true, last: event.key === 'ArrowUp' });
        });
        panel.addEventListener('click', (event) => {
            const item = event.target.closest('[role^="menuitem"]');
            if (item) choose(menu, item);
        });
    }

    function init() {
        if (ready || typeof elements === 'undefined' || !elements.blockStyleButton) return;
        ready = true;
        bindMenu('style', elements.blockStyleButton, elements.blockStyleMenu);
        bindMenu('more', elements.moreFormatButton, elements.moreFormatMenu);
        editor().addEventListener('keydown', onKeydown);
        editor().addEventListener('input', renumberAfterUndo, true);
        editor().addEventListener('input', onTyped);
        document.addEventListener('keydown', () => waiting && finishTyped(), true);
        // Dictation and the like can insert more without a key press. By now the browser has settled
        // where that goes, so leave what was typed alone.
        document.addEventListener('beforeinput', () => { waiting = null; }, true);
        // Dictation and swiped words come without a key press too.
        ['beforeinput', 'compositionstart'].forEach((type) => editor().addEventListener(type, () => {
            letGo(openMenu);
            close({ restore: false });
        }, true));
        document.addEventListener('keydown', onMenuKeydown, true);
        const dismiss = (event) => {
            if (openMenu && !openMenu.panel.contains(event.target) && !openMenu.trigger.contains(event.target)) close({ restore: false });
        };
        document.addEventListener('pointerdown', dismiss, true);
        document.addEventListener('focusin', dismiss);
        window.addEventListener('resize', () => close({ restore: false }));
        new ResizeObserver(() => fitToolbar()).observe(document.querySelector('.edit-header'));
        document.fonts?.ready.then(() => fitToolbar({ force: true }));
        render();
    }

    window.PlainRichFormat = { init, run, render, range: currentRange, running: () => running, menuOpen: () => Boolean(openMenu), closeMenu: close, rewriteTag, insertInline };
}());
