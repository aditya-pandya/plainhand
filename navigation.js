(function () {
    'use strict';

    // Reader navigation: footnotes, back history, collapsible sections. Classic script; no app globals until called.
    const OPEN = '\uE000';
    const CLOSE = '\uE001';
    const SENTINEL = /\uE000([^\uE001]*)\uE001/g;
    const HEADINGS = 'h1, h2, h3, h4, h5, h6';
    const LITERAL = 'code, pre, a, kbd, samp, h1, h2, h3, h4, h5, h6';
    const MAX_HISTORY = 50;

    let defs = new Map(); // id -> markdown body (first definition wins)
    let history = [];
    let collapsed = new Set();
    let root = null;
    let view = null;
    let backButton = null;

    const levelOf = (node) => (/^H[1-6]$/.test(node?.tagName || '') ? Number(node.tagName[1]) : 0);
    const isEnd = (node) => node.classList?.contains('footnotes');

    // ---- Source preparation: pull out [^id]: definitions, tag references that have one ----

    function prepare(markdown) {
        defs = new Map();
        const source = String(markdown || '');
        if (!source.includes('[^')) return source;
        const lines = source.split('\n');
        const kept = [];
        let fence = '';
        const startsBlock = (line) => /^ {0,3}(?:#{1,6}(?:\s|$)|>|`{3,}|~{3,}|(?:[-*_][ \t]*){3,}$)/.test(line)
            || /^ {0,3}\[\^[^\]\s]+\]:/.test(line);
        for (let i = 0; i < lines.length; i += 1) {
            const line = lines[i];
            const fenceMatch = line.match(/^ {0,3}(`{3,}|~{3,})/);
            if (fence) {
                if (fenceMatch && fenceMatch[1][0] === fence[0] && fenceMatch[1].length >= fence.length && /^ {0,3}[`~]+\s*$/.test(line)) fence = '';
                kept.push(line);
                continue;
            }
            if (fenceMatch) {
                fence = fenceMatch[1];
                kept.push(line);
                continue;
            }
            const def = line.match(/^ {0,3}\[\^([^\]\s]+)\]:[ \t]*(.*)$/);
            if (!def) {
                kept.push(line);
                continue;
            }
            const body = [def[2]];
            while (i + 1 < lines.length) {
                const next = lines[i + 1];
                if (!next.trim()) {
                    let j = i + 1;
                    while (j < lines.length && !lines[j].trim()) j += 1;
                    if (j < lines.length && /^(?: {4}|\t)/.test(lines[j])) {
                        body.push(...lines.slice(i + 1, j + 1).map((part) => part.replace(/^(?: {1,4}|\t)/, '')));
                        i = j;
                        continue;
                    }
                    break;
                }
                if (/^(?: {2,}|\t)/.test(next)) body.push(next.replace(/^(?: {1,4}|\t)/, ''));
                else if (startsBlock(next)) break;
                else body.push(next);
                i += 1;
            }
            if (!defs.has(def[1])) defs.set(def[1], body.join('\n').trim());
            kept.push('');
        }
        if (!defs.size) return source;
        // Escaped (\[^x]), link ([^x](..)) and undefined references stay literal.
        return kept.join('\n').replace(/(\\*)\[\^([^\]\s]+)\](?![([])/g, (all, slashes, id) => (
            slashes.length % 2 || !defs.has(id) ? all : `${slashes}${OPEN}${id}${CLOSE}`));
    }

    // ---- Footnotes ----

    function uniqueId(base, taken) {
        let id = base;
        for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
        taken.add(id);
        return id;
    }

    function buildFootnotes(container) {
        const taken = new Set(Array.from(container.querySelectorAll('[id]'), (node) => node.id));
        const numbers = new Map();
        const uses = new Map(); // id -> [{ ref }]
        const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
        const nodes = [];
        while (walker.nextNode()) if (walker.currentNode.nodeValue.includes(OPEN)) nodes.push(walker.currentNode);
        nodes.forEach((node) => {
            const literal = node.parentElement?.closest(LITERAL);
            const parts = node.nodeValue.split(SENTINEL); // text, id, text, id, ...
            const fragment = document.createDocumentFragment();
            parts.forEach((part, index) => {
                if (index % 2 === 0) {
                    if (part) fragment.append(part);
                    return;
                }
                if (literal || !defs.has(part)) {
                    fragment.append(`[^${part}]`);
                    return;
                }
                if (!numbers.has(part)) numbers.set(part, numbers.size + 1);
                const number = numbers.get(part);
                const list = uses.get(part) || [];
                uses.set(part, list);
                const sup = document.createElement('sup');
                const ref = document.createElement('a');
                ref.className = 'footnote-ref';
                ref.id = uniqueId(list.length ? `fnref-${number}-${list.length + 1}` : `fnref-${number}`, taken);
                ref.setAttribute('aria-label', `Footnote ${number}`);
                ref.textContent = String(number);
                list.push(ref);
                sup.append(ref);
                fragment.append(sup);
            });
            node.replaceWith(fragment);
        });

        const ids = [...numbers.keys(), ...[...defs.keys()].filter((id) => !numbers.has(id))];
        if (!ids.length || typeof markdownToHtml !== 'function') return;
        const section = document.createElement('section');
        section.className = 'footnotes';
        section.setAttribute('aria-label', 'Footnotes');
        const list = document.createElement('ol');
        ids.forEach((id, index) => {
            const number = index + 1;
            const item = document.createElement('li');
            item.id = uniqueId(`fn-${number}`, taken);
            item.tabIndex = -1;
            item.innerHTML = markdownToHtml(defs.get(id)); // sanitized by the app
            item.querySelectorAll(HEADINGS).forEach((heading) => {
                const paragraph = document.createElement('p');
                paragraph.append(...heading.childNodes);
                heading.replaceWith(paragraph);
            });
            (uses.get(id) || []).forEach((ref, n) => {
                ref.setAttribute('href', `#${item.id}`);
                const back = document.createElement('a');
                back.className = 'footnote-back';
                back.href = `#${ref.id}`;
                back.dataset.n = n ? String(n + 1) : '';
                back.setAttribute('aria-label', `Back to reference ${number}${n ? ` (${n + 1})` : ''}`);
                const last = item.lastElementChild;
                (last && last.tagName === 'P' ? last : item).append(' ', back);
            });
            list.append(item);
        });
        section.append(list);
        container.append(section);
    }

    // ---- Collapsible sections ----

    function apply() {
        if (!root) return;
        let level = 0;
        for (const child of root.children) {
            const own = levelOf(child);
            if (isEnd(child)) level = 0;
            if (level && !(own && own <= level)) {
                child.classList.add('section-collapsed');
                continue;
            }
            level = 0;
            child.classList.remove('section-collapsed');
            if (own && collapsed.has(child)) level = own;
        }
        root.querySelectorAll('.section-toggle').forEach((button) => {
            const open = !collapsed.has(button.parentElement);
            button.setAttribute('aria-expanded', String(open));
            button.setAttribute('aria-label', open ? 'Collapse section' : 'Expand section');
        });
    }

    function addToggles() {
        collapsed = new Set();
        const children = Array.from(root.children);
        children.forEach((child, index) => {
            const own = levelOf(child);
            const next = children[index + 1];
            if (!own || !next || isEnd(next) || (levelOf(next) && levelOf(next) <= own)) return;
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'section-toggle';
            button.setAttribute('aria-expanded', 'true');
            button.setAttribute('aria-label', 'Collapse section');
            child.setAttribute('aria-label', child.textContent.replace(/\s+/g, ' ').trim());
            child.classList.add('has-section-toggle');
            child.prepend(button);
        });
    }

    function toggle(heading, force) {
        const shouldCollapse = force ?? !collapsed.has(heading);
        if (shouldCollapse) collapsed.add(heading);
        else collapsed.delete(heading);
        apply();
    }

    function expandAll() {
        collapsed.clear();
        apply();
    }

    // Expand whatever hides `node` (an element or text node inside the reader).
    function reveal(node) {
        if (!root || !collapsed.size) return;
        let block = node?.nodeType === 3 ? node.parentElement : node;
        while (block && block.parentElement !== root) block = block.parentElement;
        if (!block) return;
        let min = levelOf(block) || Infinity;
        for (let sibling = block.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
            const own = levelOf(sibling);
            if (own && own < min) {
                collapsed.delete(sibling);
                min = own;
            }
        }
        apply();
    }

    // ---- Back history ----

    function visibleAnchor() {
        const top = view.getBoundingClientRect().top;
        for (const child of root.children) {
            if (child.classList.contains('section-collapsed')) continue;
            const rect = child.getBoundingClientRect();
            if (rect.bottom > top + 1) return { el: child, offset: rect.top - top, focus: false };
        }
        return null;
    }

    function mark(anchor) {
        if (!root || !view || view.hidden || anchor?.classList?.contains('footnote-back')) return;
        let entry = null;
        if (anchor && root.contains(anchor)) {
            entry = { el: anchor, offset: anchor.getBoundingClientRect().top - view.getBoundingClientRect().top, focus: true };
        } else entry = visibleAnchor();
        if (!entry) return;
        history.push(entry);
        if (history.length > MAX_HISTORY) history.shift();
        syncBack();
    }

    function back() {
        const entry = history.pop();
        syncBack();
        if (!entry || !entry.el.isConnected) return false;
        reveal(entry.el);
        view.scrollTop += entry.el.getBoundingClientRect().top - view.getBoundingClientRect().top - entry.offset;
        if (entry.focus) entry.el.focus?.({ preventScroll: true });
        return true;
    }

    function syncBack() {
        if (backButton) backButton.hidden = !history.length;
    }

    function landed(target) {
        if (target?.matches?.('.footnotes li, .footnote-ref')) target.focus?.({ preventScroll: true });
    }

    // ---- Called by app.js ----

    function decorate(container) {
        root = container;
        history = [];
        syncBack();
        buildFootnotes(container); // also restores literal [^id] text
        addToggles();
        defs = new Map();
    }

    function withExpanded(fn) {
        const hidden = root ? Array.from(root.querySelectorAll('.section-collapsed')) : [];
        hidden.forEach((node) => node.classList.remove('section-collapsed'));
        try { return fn(); } finally { hidden.forEach((node) => node.classList.add('section-collapsed')); }
    }

    // Copy: no controls, no dead footnote links, plain text includes collapsed sections.
    function cleanCopy(clone) {
        clone.querySelectorAll('.section-toggle, .footnote-back').forEach((node) => node.remove());
        clone.querySelectorAll('.footnote-ref').forEach((ref) => ref.replaceWith(ref.textContent));
        clone.querySelectorAll('.section-collapsed').forEach((node) => node.classList.remove('section-collapsed'));
        clone.querySelectorAll('[aria-label], [tabindex]').forEach((node) => {
            node.removeAttribute('aria-label');
            node.removeAttribute('tabindex');
        });
    }

    function copyText() {
        return withExpanded(() => root?.innerText || root?.textContent || '');
    }

    function init() {
        view = document.getElementById('readerView');
        if (!view || view.dataset.navigationReady) return;
        view.dataset.navigationReady = 'true';
        const actions = view.querySelector('.reader-actions');
        backButton = document.getElementById('readerBack');
        if (!backButton && actions) {
            backButton = document.createElement('button');
            backButton.type = 'button';
            backButton.id = 'readerBack';
            backButton.className = 'text-button';
            backButton.textContent = 'Back';
            backButton.title = 'Back to previous passage (Cmd/Ctrl+[)';
            backButton.hidden = true;
            actions.prepend(backButton);
        }
        backButton?.addEventListener('click', back);
        syncBack();
        view.addEventListener('click', (event) => {
            const button = event.target.closest?.('.section-toggle');
            if (button && view.contains(button)) {
                event.preventDefault();
                toggle(button.parentElement);
            }
        });
        document.addEventListener('keydown', (event) => {
            if (event.key !== '[' || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.isComposing) return;
            if (view.hidden || !history.length) return;
            event.preventDefault();
            back();
        });
        let printed = [];
        window.addEventListener('beforeprint', () => {
            printed = root ? Array.from(root.querySelectorAll('.section-collapsed')) : [];
            printed.forEach((node) => node.classList.remove('section-collapsed'));
        });
        window.addEventListener('afterprint', () => {
            printed.forEach((node) => node.isConnected && node.classList.add('section-collapsed'));
            printed = [];
        });
    }

    window.PlainNavigation = { init, prepare, decorate, mark, back, reveal, landed, expandAll, cleanCopy, copyText };
}());
