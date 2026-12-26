// Safari's engine reads on through the whole document when one of these Markdown rules doesn't match
// at the start, so parsing time grew with the square of the length. Each rule needs a certain
// character first. Skip the rule when that character isn't there: the result is the same.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else {
        root.MarkdownSpeed = api;
        if (typeof marked !== 'undefined') api.install(marked);
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const SPACE = 32;

    // The first character after up to three spaces, or '' when there are more.
    function firstCharacter(source, from = 0) {
        let at = from;
        while (source.charCodeAt(at) === SPACE) at += 1;
        return at - from > 3 ? '' : source.charAt(at);
    }

    const startsWith = (characters) => (source) => {
        const first = firstCharacter(source);
        return first !== '' && characters.includes(first);
    };

    const CAN_START = {
        hr: startsWith('-_*'),
        blockquote: startsWith('>'),
        list: startsWith('*+-0123456789'),
        html: startsWith('<'),
        // A table is known by its second line.
        table(source) {
            const end = source.indexOf('\n');
            if (end < 0) return false;
            const second = firstCharacter(source, end + 1);
            return second !== '' && '|:-'.includes(second);
        }
    };

    // The rules themselves are checked, not the functions around them, so deeply nested lists need no
    // more of the call stack than before.
    const checked = new WeakMap();
    function withChecks(rules) {
        if (!rules?.block) return rules;
        if (!checked.has(rules.block)) {
            const block = { ...rules.block };
            for (const [name, canStart] of Object.entries(CAN_START)) {
                const rule = block[name];
                block[name] = {
                    exec: (source) => (canStart(source) ? rule.exec(source) : null),
                    test: (source) => canStart(source) && rule.test(source)
                };
            }
            checked.set(rules.block, block);
            checked.set(block, block);
        }
        return { ...rules, block: checked.get(rules.block) };
    }

    function install(markdown) {
        const tokenizer = markdown.defaults.tokenizer || new markdown.Tokenizer();
        let rules;
        // Every new lexer hands its rules to the tokenizer.
        Object.defineProperty(tokenizer, 'rules', {
            configurable: true,
            enumerable: true,
            get: () => rules,
            set: (next) => { rules = withChecks(next); }
        });
        markdown.setOptions({ tokenizer });
        return markdown;
    }

    return { install };
});
