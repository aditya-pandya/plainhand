/* Preserve Markdown spans associated with the editable blocks. The lexer identifies
 * source boundaries; DOM identity distinguishes visually identical sibling blocks. */
const SourcePreservation = (() => {
    const blockTags = new Set(['BLOCKQUOTE', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HR', 'OL', 'P', 'PRE', 'TABLE', 'UL']);

    function split(source) {
        const blocks = [];
        let offset = 0;
        let gap = '';
        // Marked expands leading tabs to spaces. Map the raw tokens back to the
        // original characters rather than using their normalized lengths.
        for (const token of marked.lexer(source)) {
            const raw = token.raw;
            if (typeof raw !== 'string') return null;
            const start = offset;
            for (let index = 0; index < raw.length;) {
                if (source[offset] === raw[index]) {
                    offset += 1;
                    index += 1;
                } else if (source[offset] === '\t' && raw.slice(index, index + 4) === '    ') {
                    offset += 1;
                    index += 4;
                } else {
                    return null;
                }
            }
            const original = source.slice(start, offset);
            if (token.type === 'space' || (token.type === 'html' && !original.replace(/<!--[\s\S]*?-->/g, '').trim())) {
                gap += original;
                continue;
            }
            const tail = original.match(/(?:\n[ \t]*)+$/)?.[0] || '';
            blocks.push({ raw: original.slice(0, original.length - tail.length), gap });
            gap = tail;
        }
        if (!/^\s*$/.test(source.slice(offset))) return null;
        return { blocks, trailing: gap + source.slice(offset) };
    }

    function editorBlocks(root, convert, previous = [], verified = null) {
        const cached = new Map(previous.map(block => [block.nodes[0], block]));
        const groups = [];
        let inline = [];
        const flushInline = () => {
            if (inline.length) groups.push(inline);
            inline = [];
        };
        for (const node of root.childNodes) {
            if (blockTags.has(node.nodeName)) {
                flushInline();
                groups.push([node]);
            } else if (node.nodeType !== Node.COMMENT_NODE) {
                inline.push(node);
            }
        }
        flushInline();
        return groups.filter(nodes => nodes.some(node => node.nodeType !== Node.TEXT_NODE || node.textContent.trim())).map(nodes => {
            const fingerprint = JSON.stringify(nodes.map(node => [node.nodeType, node.outerHTML ?? node.textContent]));
            const old = cached.get(nodes[0]);
            if (old?.fingerprint === fingerprint && old.nodes.length === nodes.length && old.nodes.every((node, index) => node === nodes[index])) {
                return { nodes, canonical: old.canonical, fingerprint };
            }
            const known = verified?.get(fingerprint);
            if (known) return { nodes, canonical: known.canonical, fingerprint };
            const container = document.createElement('div');
            nodes.forEach(node => container.append(node.cloneNode(true)));
            return { nodes, canonical: convert(container), fingerprint };
        }).filter(block => block.canonical);
    }

    function capture(source, root, convert, render, previous = null) {
        const parts = split(source);
        if (!parts) return null;
        // Consecutive source edits rebuild the rich DOM. Reuse verification only
        // for identical source and rendered blocks from the preceding capture.
        // This transient map owns no DOM references and is discarded each time.
        const verified = new Map();
        for (const block of previous?.blocks || []) {
            if (!block.verified) continue;
            let known = verified.get(block.fingerprint);
            if (!known) {
                known = { canonical: block.canonical, raw: new Set() };
                verified.set(block.fingerprint, known);
            }
            known.raw.add(block.raw);
        }
        const blocks = editorBlocks(root, convert, [], verified);
        if (parts.blocks.length !== blocks.length) return null;
        for (let index = 0; index < blocks.length; index++) {
            const part = parts.blocks[index];
            const block = blocks[index];
            const known = verified.get(block.fingerprint);
            if (!known?.raw.has(part.raw) && render(part.raw) !== block.canonical) return null;
            Object.assign(block, part, { verified: true });
        }
        return { source, blocks, trailing: parts.trailing };
    }

    // Restrict a changed block to a single contiguous edit where the canonical
    // and original text give an unambiguous location. Rendering the result
    // verifies that source delimiters still have the intended meaning.
    function patchBlock(old, next, render) {
        const before = old.canonical;
        const after = next.canonical;
        let prefix = 0;
        while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) prefix++;
        let suffix = 0;
        while (suffix < before.length - prefix && suffix < after.length - prefix &&
            before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix++;
        const removed = before.slice(prefix, before.length - suffix);
        const added = after.slice(prefix, after.length - suffix);
        const left = before.slice(0, prefix);
        const right = before.slice(before.length - suffix);
        let best = -1;
        let location = -1;
        // Matching surrounding text disambiguates repeated letters and words.
        // Equal scores are resolved only if there is exactly one candidate.
        for (let position = 0; position <= old.raw.length - removed.length; position++) {
            if (!old.raw.startsWith(removed, position)) continue;
            let l = 0;
            let r = 0;
            while (l < 32 && l < left.length && l < position && left[left.length - 1 - l] === old.raw[position - 1 - l]) l++;
            while (r < 32 && r < right.length && right[r] === old.raw[position + removed.length + r]) r++;
            const score = l + r;
            if (score > best) {
                best = score;
                location = position;
            } else if (score === best) {
                location = -1;
            }
        }
        if (location < 0 || (!best && old.raw !== before)) return null;
        const patched = old.raw.slice(0, location) + added + old.raw.slice(location + removed.length);
        return render(patched) === after ? patched : null;
    }

    function preserve(checkpoint, root, convert, render) {
        const previous = checkpoint.blocks;
        const next = editorBlocks(root, convert, previous);
        const unmatched = new Set(previous);
        const byNode = new Map(previous.flatMap(block => block.nodes.map(node => [node, block])));
        for (const block of next) {
            const matches = new Set(block.nodes.map(node => byNode.get(node)).filter(old => unmatched.has(old)));
            if (matches.size === 1) {
                block.old = matches.values().next().value;
                unmatched.delete(block.old);
            }
        }
        // Native undo and some editor operations replace DOM nodes. Preserve
        // their original source when order or a unique signature identifies it.
        const sameSignatures = next.length === previous.length && next.every((block, index) =>
            block.canonical === previous[index].canonical && (!block.old || block.old === previous[index]));
        if (sameSignatures) {
            next.forEach((block, index) => { block.old = previous[index]; });
        } else {
            const bySignature = new Map();
            const counts = new Map();
            for (const old of unmatched) {
                const matches = bySignature.get(old.canonical) || [];
                matches.push(old);
                bySignature.set(old.canonical, matches);
            }
            for (const block of next) {
                if (!block.old) counts.set(block.canonical, (counts.get(block.canonical) || 0) + 1);
            }
            for (const block of next) {
                if (block.old) continue;
                const matches = bySignature.get(block.canonical) || [];
                if (!matches.length) continue;
                if (matches.length !== 1 || counts.get(block.canonical) !== 1) return null;
                block.old = matches[0];
            }
        }
        for (const block of next) {
            const old = block.old;
            const exact = old?.canonical === block.canonical;
            block.raw = exact ? old.raw : (old && patchBlock(old, block, render)) ?? block.canonical;
        }
        const leading = previous[0]?.gap ?? checkpoint.trailing;
        let trailing = previous.length ? checkpoint.trailing : '';
        next.forEach((block, index) => {
            if (!index) block.gap = leading;
            else if (block.old && block.old !== previous[0]) block.gap = block.old.gap;
            else block.gap = '\n\n';
        });
        // Comments in a gap are independent of the visible block. Keep that
        // span when its neighbouring paragraph was deleted or moved to first.
        for (let index = 1; index < previous.length; index++) {
            const old = previous[index];
            if (!old.gap.includes('<!--') || next.findIndex(block => block.old === old) > 0) continue;
            const target = next.find(block => previous.indexOf(block.old) > index);
            if (target) target.gap = old.gap + target.gap;
            else trailing = old.gap + trailing;
        }
        let source = next.length ? next.map(block => block.gap + block.raw).join('') + trailing :
            (previous.length ? (leading.includes('<!--') || trailing.includes('<!--') ? leading + trailing : '') : checkpoint.source);
        // A simple paragraph edit bounded by blank lines cannot affect the
        // interpretation of neighbouring blocks. Validate just that paragraph.
        const sameOrder = next.length === previous.length && next.every((block, index) => block.old === previous[index]);
        const changed = next.filter(block => block.canonical !== block.old?.canonical);
        const simple = sameOrder && changed.every(block => {
            const index = next.indexOf(block);
            return block.nodes.length === 1 && block.nodes[0].nodeName === 'P' &&
                (!index || /\n[ \t]*\n/.test(block.gap)) &&
                (index === next.length - 1 || /\n[ \t]*\n/.test(next[index + 1].gap)) &&
                render(block.raw) === block.canonical;
        });
        if (!simple) {
            const expected = convert(root);
            if (render(source) !== expected) {
                // Add a blank line only across edited or reordered boundaries.
                // Existing untouched pairs must retain their exact separators.
                next.forEach((block, index) => {
                    if (!index) return;
                    const oldIndex = previous.indexOf(block.old);
                    const samePair = oldIndex > 0 && next[index - 1].old === previous[oldIndex - 1] &&
                        block.canonical === block.old.canonical &&
                        next[index - 1].canonical === next[index - 1].old.canonical;
                    if (!samePair && !/\n[ \t]*\n/.test(block.gap)) block.gap = '\n\n';
                });
                source = next.map(block => block.gap + block.raw).join('') + trailing;
                if (render(source) !== expected) return null;
            }
        }
        return { source, blocks: next.map(({ old, ...block }) => block), trailing: next.length ? trailing : source };
    }

    return { split, capture, preserve };
})();
