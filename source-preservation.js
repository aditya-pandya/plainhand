/* Preserve Markdown spans associated with the editable blocks. The lexer identifies
 * source boundaries; DOM identity distinguishes visually identical sibling blocks. */
const SourcePreservation = (() => {
    const blockTags = new Set(['BLOCKQUOTE', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HR', 'OL', 'P', 'PRE', 'TABLE', 'UL']);

    // Marked expands leading tabs to spaces. Map a raw token back to the
    // original characters rather than using its normalized length.
    function endOf(raw, source, offset) {
        if (typeof raw !== 'string') return null;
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
        return offset;
    }

    // The lexer leaves out the space after an empty checkbox that ends a list, without which it isn't a checkbox.
    function keepCheckboxSpace(block, gap) {
        if (!block || !/\[[ xX]\]$/.test(block.raw) || !/^[ \t]/.test(gap)) return gap;
        block.raw += gap[0];
        return gap.slice(1);
    }

    function split(source) {
        const blocks = [];
        let offset = 0;
        let gap = '';
        for (const token of marked.lexer(source)) {
            const start = offset;
            // The lexer turns a single space at the end of the source into a line break.
            offset = endOf(token.raw, source, start) ?? endOf(token.raw.replace(/\n$/, ''), source, start);
            if (offset === null) return null;
            const original = source.slice(start, offset);
            if (token.type === 'space' || (token.type === 'html' && !original.replace(/<!--[\s\S]*?-->/g, '').trim())) {
                gap += original;
                continue;
            }
            const tail = original.match(/(?:\n[ \t]*)+$/)?.[0] || '';
            gap = keepCheckboxSpace(blocks[blocks.length - 1], gap);
            blocks.push({ raw: original.slice(0, original.length - tail.length), gap });
            gap = tail;
        }
        if (!/^\s*$/.test(source.slice(offset))) return null;
        const trailing = keepCheckboxSpace(blocks[blocks.length - 1], gap + source.slice(offset));
        return { blocks, trailing };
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

    // A link that shows its own address needs no brackets. One that was written with them keeps them.
    const bareLinks = (markdown, source = '') => {
        const plain = (label) => label.replace(/\\(.)/g, '$1');
        const key = (label, address) => `${plain(label)} ${address}`.replace(/&amp;/g, '&');
        // An escaped bracket starts no link, and a picture is no link. Both are matched to step over them.
        const written = new Set(Array.from(source.matchAll(/\\.|!?\[((?:\\.|[^\\[\]\s])+)\]\([ \t]*<?([^()<>\s]+)/g), ([, label, address]) => label && key(label, address)));
        return markdown.replace(/\\.|!?\[((?:\\.|[^\\[\]\s])+)\]\(([^()\s]+)\)/g, (link, label, address) => {
            if (link[0] !== '[') return link;
            const text = plain(label);
            const spelled = text.replace(/[\u0080-\ud7ff\ue000-\uffff]|[\ud800-\udbff][\udc00-\udfff]/g, encodeURIComponent);
            const isWritten = written.has(key(label, text)) || written.has(key(label, address));
            return !isWritten && [text, spelled, `http://${spelled}`, `mailto:${spelled}`].includes(address) ? text : link;
        });
    };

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
        const patch = text => old.raw.slice(0, location) + text + old.raw.slice(location + removed.length);
        const bare = bareLinks(added, old.raw);
        if (bare !== added && render(patch(bare)) === after) return patch(bare);
        return render(patch(added)) === after ? patch(added) : null;
    }

    // The source of each top-level item: its marker, its text and the space after it.
    function listItems(source) {
        const [list] = marked.lexer(source);
        if (list?.type !== 'list') return null;
        const items = [];
        let offset = 0;
        for (const { raw } of list.items) {
            const end = endOf(raw, source, offset);
            const parts = end === null ? null : source.slice(offset, end).match(/^( {0,3})([-+*]|(\d{1,9})([.)]))([\s\S]*?)(\s*)$/);
            if (!parts) return null;
            const [, indent, marker, number, delimiter, text, tail] = parts;
            items.push({ indent, marker, number, delimiter, text, tail });
            offset = end;
        }
        return source.slice(offset).trim() ? null : items;
    }

    // Splitting or joining lists leaves blocks with no source of their own. Items that were not
    // edited keep theirs, and new ones take the marker the list was written with.
    function listSource(lists) {
        const known = lists.flatMap(list => {
            const before = listItems(list.canonical);
            const items = listItems(list.raw);
            return before && before.length === items?.length ? items.map((item, index) => ({ ...item, canonical: before[index] })) : [];
        });
        let cursor = 0;
        return (canonical, render) => {
            const items = known.length ? listItems(canonical) : null;
            if (!items) return null;
            const source = items.map((item, index) => {
                const matches = old => old.canonical.text === item.text;
                let at = known.findIndex((old, position) => position >= cursor && matches(old));
                if (at >= 0) cursor = at + 1;
                else at = known.findIndex(matches);
                const old = known[at];
                const like = old || known[Math.min(cursor, known.length - 1)];
                let marker = item.marker;
                if (!item.number && !like.number) marker = like.marker;
                else if (item.number && like.number) {
                    // A list numbered 1. 1. 1. stays that way after its first item.
                    const own = !old || !index || old.number === old.canonical.number;
                    marker = (own ? item.number : old.number) + like.delimiter;
                }
                const tail = index === items.length - 1 ? '' : old?.tail || (item.tail.includes('\n') ? item.tail : '\n');
                return (old?.indent || '') + marker + (old ? old.text : item.text) + tail;
            }).join('');
            return render(source) === canonical ? source : null;
        };
    }

    // Browsers leave a new list inside the paragraph it was made from.
    const listTag = block => {
        const node = block.nodes[0];
        const name = node.nodeName === 'P' && node.firstElementChild ? node.firstElementChild.nodeName : node.nodeName;
        return /^[OU]L$/.test(name) ? name : '';
    };

    // Two lists in a row would read as one. Markdown keeps them apart when their markers differ.
    // The marker changes on the list that was edited. An untouched one keeps its own in `written`
    // and gets it back once the lists are apart again.
    function separateLists(blocks, render) {
        const markOf = item => item.delimiter || item.marker;
        const isSame = (above, below) => {
            if (!above || !below || !listTag(above) || listTag(above) !== listTag(below)) return false;
            const [first, second] = [listItems(above.raw), listItems(below.raw)];
            return Boolean(first && second) && markOf(first[first.length - 1]) === markOf(second[0]);
        };
        const isUntouched = block => block.old?.canonical === block.canonical;
        const change = block => {
            const items = listItems(block.raw);
            const other = { '.': ')', ')': '.', '-': '*', '*': '-', '+': '-' }[markOf(items[0])];
            const raw = items.map(item => item.indent + (item.number || '') + other + item.text + item.tail).join('');
            if (render(raw) !== block.canonical) return false;
            block.written = block.raw;
            block.raw = raw;
            return true;
        };
        for (let index = 1; index < blocks.length; index++) {
            const [before, above, block] = [blocks[index - 2], blocks[index - 1], blocks[index]];
            if (!isSame(above, block)) continue;
            const raw = above.raw;
            if (isUntouched(block) && !isUntouched(above) && change(above)) {
                if (!isSame(before, above)) continue;
                above.raw = raw;
            }
            change(block);
        }
    }

    // The usual spelling, unless it would read back as something else and marking up all the text helps.
    function spell({ nodes, canonical, old }, render, literal) {
        const bare = bareLinks(canonical, old?.raw);
        if (bare !== canonical && render(bare) === canonical) return bare;
        if (!literal || render(canonical) === canonical) return canonical;
        const container = document.createElement('div');
        nodes.forEach(node => container.append(node.cloneNode(true)));
        const raw = literal(container);
        return render(raw) === canonical ? raw : canonical;
    }

    // Undo brings back blocks whose original spelling was replaced. Undo retraces the edits, so the
    // block returns to the same place in the document.
    const placeOf = (index, block) => `${index} ${block.canonical}`;

    function remember(lost, index, block) {
        const key = placeOf(index, block);
        lost.length += key.length + block.raw.length - (lost.raws.has(key) ? key.length + lost.raws.get(key).length : 0);
        lost.raws.delete(key);
        lost.raws.set(key, block.raw);
        for (const [oldest, raw] of lost.raws) {
            if (lost.raws.size <= 300 && lost.length <= 2e6) break;
            lost.raws.delete(oldest);
            lost.length -= oldest.length + raw.length;
        }
    }

    function preserve(checkpoint, root, convert, render, { history = false, literal = null } = {}) {
        // Code blocks can't hold a picture or a link, so saving would lose the picture or the address.
        if (root.querySelector('pre img, pre a[href]')) return null;
        const previous = checkpoint.blocks.map(({ written, ...block }) => ({ ...block, raw: written ?? block.raw }));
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
        const kept = new Set(next.filter(block => block.old?.canonical === block.canonical).map(block => block.old));
        const fromLists = listSource(previous.filter(block => !kept.has(block) && listTag(block)));
        const lost = checkpoint.lost || { raws: new Map(), length: 0 };
        next.forEach((block, index) => {
            const { old } = block;
            if (kept.has(old)) {
                block.raw = old.raw;
                return;
            }
            block.raw = history ? lost.raws.get(placeOf(index, block)) : undefined;
            block.raw ??= (old && patchBlock(old, block, render)) ?? (listTag(block) ? fromLists(block.canonical, render) : null) ?? spell(block, render, literal);
        });
        separateLists(next, render);
        previous.forEach((block, index) => {
            if (!kept.has(block) && block.raw !== block.canonical) remember(lost, index, block);
        });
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
        return { source, blocks: next.map(({ old, ...block }) => block), trailing: next.length ? trailing : source, lost };
    }

    return { split, capture, preserve };
})();
