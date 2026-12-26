const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { install } = require('../markdown-speed.js');

// Two separate copies of the library: one as it comes, one with the checks.
function load() {
    const file = path.join(__dirname, '..', 'vendor', 'marked.min.js');
    delete require.cache[require.resolve(file)];
    return require(file);
}
const plain = load();
const fast = install(load());

const same = (source) => {
    for (const gfm of [true, false]) {
        const options = { gfm, breaks: gfm };
        assert.deepEqual(JSON.parse(JSON.stringify(fast.lexer(source, options))), JSON.parse(JSON.stringify(plain.lexer(source, options))), JSON.stringify(source));
        assert.equal(fast.parse(source, options), plain.parse(source, options), JSON.stringify(source));
    }
};

test('every kind of block is read the same', () => {
    [
        '', '\n', ' ', '---', '   ***', '    ***', '\t---', '_ _ _\ntext', '- - -', '-', '-\n', '- a\n- - -\n- b', '- a\n---\n- b',
        '> a\nb\n\n   > c', '    > d', '>', '1. a\n2. b', '1) a', '1234567890. a', '+ a\n\n  b\n\n  - c\n    ***\n  - d', '* a\n* * *\n* b',
        '<div>\n\n</div>', '   <!-- a\n\nb -->', '    <b>', '<?php ?>', '<!DOCTYPE html>', '<https://a.b>', '< a', '</p>',
        '| a | b |\n| --- | --- |\n| c | d |', 'a | b\n--- | ---\nc | d', 'a | b\n   :-: | -:\nc', 'a\n    | - |', 'a | b\n', 'a\n-\nb', 'a\n---', 'a\n===',
        '- | a | b |\n  | - | - |\n  | c | d |', '> - a\n>   ---\n> - b', '- a\n\n      code\n\n- <i>b</i>', '[a]: b\n- c', '- [ ] a\n- [x] b\n  ***',
        '\u00a0- a', '\u2003> a', 'a\r\n- b\r\n---\r\n'
    ].forEach(same);
});

test('random documents are read the same', () => {
    const pieces = ['- ', '* ', '+ ', '1. ', '12) ', '> ', '<b>', '</div>', '<!-- ', ' -->', '---', '***', '___', '- - -', '| a | b |', '| - | :-: |', '--- | ---', '```', '~~~', '# ', '    ', '  ', ' ', '\t', 'word', '*x*', '`c`', '[l](u)', '[r]: u', '\\', '=', '\n', '\n', '\n', '\n\n', '\n\n'];
    let seed = 20261226;
    const next = (limit) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return Math.floor((seed / 0x80000000) * limit); };
    for (let count = 0; count < 6000; count += 1) same(Array.from({ length: 2 + next(24) }, () => pieces[next(pieces.length)]).join(''));
});
