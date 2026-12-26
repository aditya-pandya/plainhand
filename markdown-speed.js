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

    // Reading a list tries the divider rule on every item, so that rule needs the same check in there.
    const checked = new WeakMap();
    function withCheckedDivider(rules) {
        if (!checked.has(rules)) {
            const { hr } = rules.block;
            const divider = {
                exec: (source) => (CAN_START.hr(source) ? hr.exec(source) : null),
                test: (source) => CAN_START.hr(source) && hr.test(source)
            };
            const copy = { ...rules, block: { ...rules.block, hr: divider } };
            checked.set(rules, copy);
            checked.set(copy, copy);
        }
        return checked.get(rules);
    }

    function install(markdown) {
        const { list } = markdown.Tokenizer.prototype;
        const tokenizer = {};
        // false hands over to the original rule. undefined means that it doesn't match.
        for (const [name, canStart] of Object.entries(CAN_START)) {
            tokenizer[name] = (source) => (canStart(source) ? false : undefined);
        }
        tokenizer.list = function (source) {
            if (!CAN_START.list(source)) return undefined;
            const { rules } = this;
            this.rules = withCheckedDivider(rules);
            try {
                return list.call(this, source);
            } finally {
                this.rules = rules;
            }
        };
        markdown.use({ tokenizer });
        return markdown;
    }

    return { install };
});
