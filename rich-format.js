/* Formatting in rich text: the paragraph style menu, the More formatting menu, what each tool
 * does at the caret, and how to leave a quote, code block or table. Conversion to Markdown and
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
        ['rule', 'Divider']
    ];
    const HEADING = 'h1, h2, h3, h4, h5, h6';
    const TOP_BLOCK = /^(P|DIV|H[1-6])$/;
    const QUERY = { bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strikeThrough', bulletList: 'insertUnorderedList', orderedList: 'insertOrderedList' };
    const IN_TABLE = new Set(['paragraph', 'heading', 'blockquote', 'bulletList', 'orderedList', 'taskList', 'fencedCode', 'rule']);
    const IN_CODE = new Set(['heading', 'bold', 'italic', 'underline', 'strike', 'code', 'link', 'blockquote', 'bulletList', 'orderedList', 'taskList', 'rule']);

    let ready = false;
    let running = false;
    let openMenu = null;

    const editor = () => elements.richEditor;
    const exec = (command, value = null) => document.execCommand(command, false, value);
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

    function context() {
        const range = richSelectionRange();
        if (!range) return null;
        const start = boundaryNode(range.startContainer, range.startOffset, false);
        const end = range.collapsed ? start : boundaryNode(range.endContainer, range.endOffset, true);
        const either = (selector) => closest(start, selector) || closest(end, selector);
        const both = (selector) => {
            const found = closest(start, selector);
            return found && found.contains(end) ? found : null;
        };
        const pre = either('pre');
        return {
            range, start, end, pre,
            cell: either('table'),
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
        return item && item.querySelector(':scope > input[type="checkbox"]') ? item : null;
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

    // Why a tool can't be used at the caret, or '' when it can.
    function unavailable(id, ctx) {
        const kind = /^h[1-6]$/.test(id) ? 'heading' : id;
        if (id === 'taskList' && state.preferences.flavor !== 'GFM') return 'Task lists need the GFM setting for Markdown';
        if (!ctx) return '';
        if (ctx.cell && IN_TABLE.has(kind)) return 'Not available inside a table';
        if (ctx.pre && IN_CODE.has(kind)) return 'Not available inside a code block';
        if (kind === 'fencedCode' && !ctx.pre) {
            if (ctx.item) return 'Not available inside a list';
            if (ctx.quote) return 'Not available inside a quote';
        }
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

    // Some commands need a wider selection than the person made. Text offsets survive the edit.
    function keepSelection(change) {
        const range = richSelectionRange();
        const measure = (node, offset) => {
            const before = document.createRange();
            before.selectNodeContents(editor());
            before.setEnd(node, offset);
            return before.toString().length;
        };
        const start = measure(range.startContainer, range.startOffset);
        const end = measure(range.endContainer, range.endOffset);
        const last = editor().textContent.length;
        const atBreak = start === end && !closest(range.startContainer, 'p, div, li, pre, blockquote')?.textContent;
        change();
        if (atBreak || end > last) return;
        const locate = (offset) => {
            const walker = document.createTreeWalker(editor(), NodeFilter.SHOW_TEXT);
            let left = offset;
            let node = null;
            while (walker.nextNode()) {
                node = walker.currentNode;
                if (left <= node.length) return [node, left];
                left -= node.length;
            }
            return node ? [node, node.length] : null;
        };
        const from = locate(start);
        const to = locate(end);
        if (!from || !to) return;
        const next = document.createRange();
        next.setStart(...from);
        next.setEnd(...to);
        selectRange(next);
    }

    function leaveLists() {
        for (let depth = 0; depth < 8; depth += 1) {
            const ctx = context();
            const list = ctx?.item && closest(ctx.start, 'ul, ol');
            if (!list) return;
            const task = taskItem(ctx);
            const box = task && checkboxOf(task);
            if (box) keepSelection(() => removeCheckbox(box));
            exec(list.nodeName === 'OL' ? 'insertOrderedList' : 'insertUnorderedList');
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

    function setStyle(id, ctx) {
        if (ctx.pre) {
            codeBlockOff(ctx.pre);
            return;
        }
        if (ctx.item && id !== 'paragraph') leaveLists();
        exec('formatBlock', id === 'paragraph' ? 'p' : id);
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

    function codeBlockOn() {
        // On an empty page, or straight after a divider, the text has no block of its own yet.
        const blocksNow = topBlocks(context());
        if (!blocksNow.length || blocksNow.some((node) => !TOP_BLOCK.test(node.nodeName))) exec('formatBlock', 'p');
        const ctx = context();
        const blocks = ctx ? topBlocks(ctx).filter((node) => node.nodeType === Node.ELEMENT_NODE) : [];
        if (!blocks.length || blocks.some((node) => !TOP_BLOCK.test(node.nodeName))) {
            announce('Select plain paragraphs to make a code block');
            return;
        }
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

    function codeBlockOff(pre) {
        keepSelection(() => {
            // Highlighting makes the code a block of its own, which the commands would then keep.
            pre.querySelectorAll('code').forEach((code) => code.removeAttribute('class'));
            select(pre);
            exec('removeFormat');
            exec('formatBlock', 'p');
        });
    }

    function toggleInlineCode(ctx) {
        if (ctx.code) {
            keepSelection(() => {
                select(ctx.code);
                exec('removeFormat');
            });
            return;
        }
        const text = window.getSelection().toString();
        if (!text.trim()) {
            announce('Select the text to show as code');
            return;
        }
        if (/\n/.test(text)) {
            announce('Select text in one paragraph, or use Code block');
            return;
        }
        wrapInline(ctx.range, 'code', escapeHtml(text));
    }

    // At the start or end of a line, browsers drop a tag inserted around part of the text. The
    // whole line goes back in with the tag in place, which they keep.
    function wrapInline(range, tag, html) {
        const isBlock = (node) => /^(BLOCKQUOTE|DIV|H[1-6]|HR|INPUT|LI|OL|P|PRE|TABLE|UL)$/.test(node?.nodeName);
        const block = closest(range.commonAncestorContainer, 'p, div, li, h1, h2, h3, h4, h5, h6, td, th, blockquote') || editor();
        const childOf = (node) => { while (node && node.parentNode !== block) node = node.parentNode; return node; };
        let first = childOf(range.startContainer);
        let last = childOf(range.endContainer);
        const wrapped = `<${tag}>${html}</${tag}>`;
        if (!first || !last) {
            exec('insertHTML', wrapped);
            return;
        }
        while (first.previousSibling && !isBlock(first.previousSibling)) first = first.previousSibling;
        while (last.nextSibling && !isBlock(last.nextSibling)) last = last.nextSibling;
        const before = document.createRange();
        before.setStartBefore(first);
        before.setEnd(range.startContainer, range.startOffset);
        const after = document.createRange();
        after.setStart(range.endContainer, range.endOffset);
        after.setEndAfter(last);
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
        const whole = document.createRange();
        whole.setStartBefore(first);
        whole.setEndAfter(last);
        keepSelection(() => {
            selectRange(whole);
            exec('insertHTML', line);
        });
        if (!start && !after.toString()) window.getSelection().collapseToEnd();
    }

    function boldInHeading(ctx) {
        if (ctx.strong) {
            keepSelection(() => {
                select(ctx.strong);
                exec('removeFormat');
            });
            return;
        }
        if (ctx.range.collapsed) {
            announce('Headings are already bold');
            return;
        }
        const holder = document.createElement('div');
        holder.append(ctx.range.cloneContents());
        wrapInline(ctx.range, 'strong', holder.innerHTML);
    }

    function toggleQuote(ctx) {
        if (!ctx.quote) {
            exec('formatBlock', 'blockquote');
            return;
        }
        const quote = closest(ctx.start, 'blockquote');
        keepSelection(() => {
            select(quote);
            exec('outdent');
        });
    }

    // Chrome can move the caret to the start of the line when it makes a list.
    function toggleList(command) {
        if (editor().textContent) keepSelection(() => exec(command));
        else exec(command);
    }

    const checkboxOf = (item) => item.querySelector(':scope > input[type="checkbox"]');

    function selectedItems(ctx) {
        if (ctx.range.collapsed) return [closest(ctx.start, 'li')].filter(Boolean);
        const items = Array.from(editor().querySelectorAll('li')).filter((item) => ctx.range.intersectsNode(item));
        return items.filter((item) => !items.some((other) => other !== item && item.contains(other)));
    }

    function toggleTaskList(ctx) {
        let items = selectedItems(ctx);
        if (!items.length) {
            if (ctx.heading) exec('formatBlock', 'p');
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
            else if (!box) {
                caretAt(item);
                exec('insertHTML', '<input type="checkbox">&nbsp;');
            }
        });
        if (empty) change();
        else keepSelection(change);
    }

    function apply(id, ctx, exact) {
        if (id === 'taskList') toggleTaskList(ctx);
        else if (/^h[1-6]$/.test(id)) setStyle(!exact && currentStyle(ctx) === id ? 'paragraph' : id, ctx);
        else if (id === 'paragraph') setStyle(id, ctx);
        else if (id === 'code') toggleInlineCode(ctx);
        else if (id === 'fencedCode') { if (ctx.pre) codeBlockOff(ctx.pre); else codeBlockOn(); }
        else if (id === 'blockquote') toggleQuote(ctx);
        else if (id === 'bold' && ctx.heading) boldInHeading(ctx);
        else if (RICH_EXEC[id]) {
            if (/List$/.test(id) && ctx.heading) exec('formatBlock', 'p');
            if (/List$/.test(id)) toggleList(RICH_EXEC[id]);
            else exec(RICH_EXEC[id]);
        } else return false;
        return true;
    }

    // `exact` is a menu choice: picking the style that is already set keeps it. Shortcuts toggle.
    function run(id, { exact = false } = {}) {
        if (blockRichMutation()) return false;
        editor().focus({ preventScroll: true });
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
        let done = false;
        running = true;
        try {
            done = apply(id, ctx, exact);
        } finally {
            running = false;
        }
        // The new block may still be empty. Keep it, so typing goes into the style that was picked.
        syncFromRich({ keepEmpty: true });
        enableRichTasks();
        renderFormatState();
        return done;
    }

    // ---------- keys inside blocks ----------

    function emptyBlock(node) {
        return node && !/\S/.test(node.textContent) && !node.querySelector('img, hr, table, input');
    }

    function edit(change) {
        running = true;
        try {
            change();
        } finally {
            running = false;
        }
        syncFromRich({ keepEmpty: true });
        enableRichTasks();
        renderFormatState();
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
                    if (item && item !== task && !checkboxOf(item)) {
                        caretAt(item);
                        exec('insertHTML', '<input type="checkbox">&nbsp;');
                    }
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

    // An empty line saves nothing, so it needs no undo step.
    function lineAfter(block) {
        const line = document.createElement('p');
        line.append(document.createElement('br'));
        block.after(line);
        caretAt(line);
        line.scrollIntoView({ block: 'nearest' });
        renderFormatState();
    }

    // True when nothing but the rest of this visual line is left in the block.
    function onLastLine(range, block) {
        const rest = document.createRange();
        rest.setStart(range.endContainer, range.endOffset);
        rest.setEnd(block, block.childNodes.length);
        if (/\n./.test(rest.toString())) return false;
        const rects = Array.from(rest.getClientRects()).filter((rect) => rect.height);
        if (!rects.length) return true;
        return Math.max(...rects.map((rect) => rect.top)) - rects[0].top < rects[0].height * 0.7;
    }

    // A quote, code block or table that ends the document would otherwise trap the caret.
    function leaveBlock(event, ctx, force) {
        let block = ctx.end;
        while (block && block.parentNode !== editor()) block = block.parentNode;
        if (!block || !/^(PRE|BLOCKQUOTE|TABLE)$/.test(block.nodeName)) return;
        const next = block.nextElementSibling;
        if (!force && (next || !ctx.range.collapsed || !onLastLine(ctx.range, block))) return;
        event.preventDefault();
        if (force && next && emptyBlock(next)) {
            caretAt(next);
            return;
        }
        lineAfter(block);
    }

    function onKeydown(event) {
        if (event.isComposing || event.keyCode === 229 || event.shiftKey || event.altKey || event.defaultPrevented) return;
        const modifier = event.metaKey || event.ctrlKey;
        if (event.key !== 'Enter' && !(event.key === 'ArrowDown' && !modifier)) return;
        const ctx = context();
        if (!ctx) return;
        if (event.key === 'Enter' && !modifier) {
            if (ctx.pre) {
                // Safari would split the code into two blocks.
                if (blockRichMutation(event)) return;
                event.preventDefault();
                edit(() => exec('insertLineBreak'));
            } else if (ctx.range.collapsed && !ctx.cell) onEnter(event, ctx);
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
        const selection = window.getSelection();
        const ctx = selection?.rangeCount && editor().contains(selection.anchorNode) ? context() : null;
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
                if (id === 'taskList' && state.preferences.flavor !== 'GFM') return false;
                const button = Array.from(document.querySelectorAll('.format-tool[data-command]'))
                    .find((tool) => (TOOLBAR_COMMAND_IDS[tool.dataset.command] || tool.dataset.command) === id);
                return !button?.getClientRects().length;
            }).map(([id, name, keys]) => ({ id, name, keys, role: id === 'rule' || id === 'link' ? 'menuitem' : 'menuitemcheckbox', checked: isActive(id, ctx) }));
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
        panel.style.top = `${anchor.bottom + 6}px`;
        panel.style.maxHeight = `${Math.max(120, bottom - anchor.bottom - 14)}px`;
    }

    function show(menu, { keyboard = false, last = false } = {}) {
        close({ restore: false });
        if (blockRichMutation()) return;
        menu.range = richSelectionRange();
        menu.revision = state.documentRevision;
        menu.keyboard = keyboard;
        buildMenu(menu);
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
        if (restore && hadFocus) menu.trigger.focus({ preventScroll: true });
    }

    function choose(menu, item) {
        if (item.getAttribute('aria-disabled') === 'true') return;
        const { range, revision } = menu;
        close({ restore: false });
        editor().focus({ preventScroll: true });
        if (range && revision === state.documentRevision && editor().contains(range.startContainer) && editor().contains(range.endContainer)) selectRange(range);
        run(item.dataset.id, { exact: true });
    }

    function onMenuKeydown(event) {
        const menu = openMenu;
        if (!menu || event.isComposing) return;
        const items = menuItems(menu);
        const index = items.indexOf(document.activeElement);
        const stop = () => { event.preventDefault(); event.stopPropagation(); };
        if (event.key === 'Escape') { stop(); close(); }
        else if (event.key === 'ArrowDown') { stop(); focusItem(menu, index + 1); }
        else if (event.key === 'ArrowUp') { stop(); focusItem(menu, index < 0 ? -1 : index - 1); }
        else if (index < 0) { if (!/^(Shift|Alt|Control|Meta)$/.test(event.key)) close({ restore: false }); }
        else if (event.key === 'Home') { stop(); focusItem(menu, 0); }
        else if (event.key === 'End') { stop(); focusItem(menu, -1); }
        else if (event.key === 'Enter' || event.key === ' ') { stop(); choose(menu, items[index]); }
        else if (event.key === 'Tab') close();
        else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey) {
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
            else show(menu, { keyboard: event.detail === 0 });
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
        document.addEventListener('keydown', onMenuKeydown, true);
        document.addEventListener('pointerdown', (event) => {
            if (openMenu && !openMenu.panel.contains(event.target) && !openMenu.trigger.contains(event.target)) close({ restore: false });
        }, true);
        window.addEventListener('resize', () => close({ restore: false }));
        new ResizeObserver(() => fitToolbar()).observe(document.querySelector('.edit-header'));
        document.fonts?.ready.then(() => fitToolbar({ force: true }));
        render();
    }

    window.PlainRichFormat = { init, run, render, running: () => running, menuOpen: () => Boolean(openMenu), closeMenu: close };
}());
