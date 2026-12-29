const STORAGE_KEYS = {
    document: 'inkdown.doc',
    documentMeta: 'inkdown.docMeta',
    draftSnapshot: 'inkdown.draftSnapshot',
    readingPosition: 'inkdown.readingPosition',
    preferences: 'inkdown.prefs',
    oldSettings: 'inkdown_settings',
    oldContent: 'inkdown_content',
    legacySettings: 'rtmd_settings',
    legacyContent: 'rtmd_content'
};

const DEFAULT_PREFERENCES = Object.freeze({
    appearance: 'light',
    lightTheme: 'default',
    darkTheme: 'midnight',
    flavor: 'GFM',
    readerWidth: '72',
    smartQuotes: true,
    textSize: '16',
    typeface: 'serif',
    lineSpacing: '1.62',
    margins: 'standard',
    printHeaderFooter: false,
    autoSave: true,
    outlineHidden: false,
    editorFormat: 'rich'
});

const SETTING_DEFINITIONS = [
    { key: 'appearance', name: 'Appearance', values: ['light', 'dark', 'auto'], labels: ['Light', 'Dark', 'Auto'] },
    { key: 'lightTheme', name: 'Light theme', values: ['default', 'paper', 'sage', 'blueprint', 'saffron', 'iris'], labels: ['Default', 'Paper', 'Sage', 'Blueprint', 'Saffron', 'Iris'] },
    { key: 'darkTheme', name: 'Dark theme', values: ['midnight', 'onyx', 'ember', 'evergreen', 'amethyst', 'graphite'], labels: ['Midnight', 'Onyx', 'Ember', 'Evergreen', 'Amethyst', 'Graphite'] },
    { key: 'flavor', name: 'Markdown', values: ['GFM', 'CommonMark'] },
    { key: 'readerWidth', name: 'Reader width', values: ['60', '72', 'Full'] },
    { key: 'smartQuotes', name: 'Smart quotes', values: [true, false], labels: ['On', 'Off'] },
    { key: 'textSize', name: 'Text size', values: ['14', '16', '18'] },
    { key: 'typeface', name: 'Typeface', values: ['serif', 'sans', 'mono'], labels: ['Serif', 'Sans', 'Mono'] },
    { key: 'lineSpacing', name: 'Line spacing', values: ['1.45', '1.62', '1.8'], labels: ['Tight', 'Normal', 'Relaxed'] },
    { key: 'margins', name: 'Margins', values: ['narrow', 'standard', 'wide'], labels: ['Narrow', 'Standard', 'Wide'] },
    { key: 'printHeaderFooter', name: 'Print header and page numbers', values: [true, false], labels: ['On', 'Off'] },
    { key: 'focusMode', name: 'Focus mode', action: 'toggleFocus', values: ['focus'], labels: ['Start'] },
    { key: 'exportPdf', name: 'PDF', action: 'exportPDF', values: ['pdf'], labels: ['Export'] },
    { key: 'autoSave', name: 'Auto-save', values: [true, false], labels: ['On', 'Off'] }
];

const ALLOWED_TAGS = new Set([
    'A', 'B', 'BLOCKQUOTE', 'BR', 'CODE', 'DEL', 'DIV', 'EM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'HR', 'I', 'IMG', 'LI', 'OL', 'P', 'PRE', 'S', 'STRIKE', 'STRONG', 'TABLE', 'TBODY', 'TD',
    'TFOOT', 'TH', 'THEAD', 'TR', 'U', 'UL'
]);

const state = {
    preferences: { ...DEFAULT_PREFERENCES },
    markdown: '',
    view: 'edit',
    settingsOpen: false,
    clearArmed: false,
    justCleared: false,
    copied: false,
    currentFileName: '',
    currentFilePath: '',
    currentFileKind: '',
    lastSavedMarkdown: '',
    lastDiskContent: '',
    fileConflict: false,
    recoveredDocument: false,
    recoveredSourcePath: '',
    recoveryBaseline: null,
    recoveryLastSavedMarkdown: '',
    recoveryKind: '',
    recoveryWriteFailed: false,
    positionId: '',
    documentRevision: 0,
    undoMarkdown: null,
    undoFileName: '',
    undoFilePath: '',
    undoFileKind: '',
    undoLastSavedMarkdown: '',
    undoLastDiskContent: '',
    undoFileConflict: false,
    undoRecoveredDocument: false,
    undoRecoveredSourcePath: '',
    undoRecoveryBaseline: null,
    undoRecoveryLastSavedMarkdown: '',
    undoRecoveryKind: '',
    dragDepth: 0,
    lastFocusedElement: null,
    tempFormat: null,
    findOpen: false,
    replaceOpen: false,
    findQuery: '',
    findMatches: [],
    findIndex: -1,
    findRangeAt: null,
    replacementUndoMarkdown: null,
    replacementRedoMarkdown: null,
    replacementNativeUndo: false,
    programmaticReplace: false,
    richEditAllowed: false,
    sourceOnlySnapshot: null,
    sourceGuardMode: ''
};

const elements = {
    app: document.getElementById('app'),
    wordmarkStrip: document.getElementById('wordmarkStrip'),
    editView: document.getElementById('editView'),
    richPane: document.getElementById('richPane'),
    richEditor: document.getElementById('richEditor'),
    sourceGuard: document.getElementById('sourceGuard'),
    richHelpButton: document.getElementById('richHelpButton'),
    markdownPane: document.getElementById('markdownPane'),
    toggleFormatButton: document.getElementById('toggleFormatButton'),
    richLabel: document.getElementById('richLabel'),
    markdownLabel: document.getElementById('markdownLabel'),
    markdownEditor: document.getElementById('markdownEditor'),
    markdownHighlight: document.getElementById('markdownHighlight'),
    readerView: document.getElementById('readerView'),
    readerContent: document.getElementById('readerContent'),
    documentStats: document.getElementById('documentStats'),
    wordCount: document.getElementById('wordCount'),
    characterCount: document.getElementById('characterCount'),
    hintText: document.getElementById('hintText'),
    reconnectFileButton: document.getElementById('reconnectFileButton'),
    clearButton: document.getElementById('clearButton'),
    openButton: document.getElementById('openButton'),
    viewEditButton: document.getElementById('viewEditButton'),
    viewReadButton: document.getElementById('viewReadButton'),
    settingsButton: document.getElementById('settingsButton'),
    settingsClose: document.getElementById('settingsClose'),
    themeButton: document.getElementById('themeButton'),
    pasteButton: document.getElementById('pasteButton'),
    emptyState: document.getElementById('emptyState'),
    emptyPasteButton: document.getElementById('emptyPasteButton'),
    emptyOpenButton: document.getElementById('emptyOpenButton'),
    emptyDraftsButton: document.getElementById('emptyDraftsButton'),
    savedDrafts: document.getElementById('savedDrafts'),
    clearConfirm: document.getElementById('clearConfirm'),
    clearConfirmDetail: document.getElementById('clearConfirmDetail'),
    clearCancelButton: document.getElementById('clearCancelButton'),
    clearConfirmButton: document.getElementById('clearConfirmButton'),
    saveCopyButton: document.getElementById('saveCopyButton'),
    savedDraftsHeading: document.getElementById('savedDraftsHeading'),
    draftList: document.getElementById('draftList'),
    docName: document.getElementById('docName'),
    toast: document.getElementById('toast'),
    copyButton: document.getElementById('copyButton'),
    downloadButton: document.getElementById('downloadButton'),
    fileInput: document.getElementById('fileInput'),
    dragOverlay: document.getElementById('dragOverlay'),
    settingsOverlay: document.getElementById('settingsOverlay'),
    settingsBackdrop: document.getElementById('settingsBackdrop'),
    settingsRows: document.getElementById('settingsRows'),
    clearSavedButton: document.getElementById('clearSavedButton'),
    statusMessage: document.getElementById('statusMessage'),
    findBar: document.getElementById('findBar'),
    findInput: document.getElementById('findInput'),
    findScope: document.getElementById('findScope'),
    findCount: document.getElementById('findCount'),
    findPrevious: document.getElementById('findPrevious'),
    findNext: document.getElementById('findNext'),
    findClose: document.getElementById('findClose'),
    replaceMain: document.getElementById('replaceMain'),
    replaceInput: document.getElementById('replaceInput'),
    replaceOne: document.getElementById('replaceOne'),
    replaceAll: document.getElementById('replaceAll'),
    replaceUndo: document.getElementById('replaceUndo'),
    linkDialog: document.getElementById('linkDialog'),
    linkInput: document.getElementById('linkInput'),
    linkDialogTitle: document.getElementById('linkDialogTitle'),
    linkTextField: document.getElementById('linkTextField'),
    linkTextLabel: document.getElementById('linkTextLabel'),
    linkTextInput: document.getElementById('linkTextInput'),
    linkRemove: document.getElementById('linkRemove'),
    linkInsert: document.getElementById('linkInsert'),
    blockStyleButton: document.getElementById('blockStyleButton'),
    blockStyleMenu: document.getElementById('blockStyleMenu'),
    moreFormatButton: document.getElementById('moreFormatButton'),
    moreFormatMenu: document.getElementById('moreFormatMenu'),
    linkError: document.getElementById('linkError'),
    linkCancel: document.getElementById('linkCancel'),
    jumpButton: document.getElementById('jumpButton'),
    jumpOverlay: document.getElementById('jumpOverlay'),
    jumpBackdrop: document.getElementById('jumpBackdrop'),
    jumpInput: document.getElementById('jumpInput'),
    jumpList: document.getElementById('jumpList'),
    jumpEmpty: document.getElementById('jumpEmpty'),
    copyFormattedButton: document.getElementById('copyFormattedButton'),
    linkFolderButton: document.getElementById('linkFolderButton'),
    shortcutList: document.getElementById('shortcutList'),
    shortcutsHeading: document.getElementById('shortcutsHeading'),
    outlineButton: document.getElementById('outlineButton'),
    outlinePanel: document.getElementById('outlinePanel'),
    outlineList: document.getElementById('outlineList'),
    outlineEmpty: document.getElementById('outlineEmpty'),
    outlineClose: document.getElementById('outlineClose'),
    outlineBackdrop: document.getElementById('outlineBackdrop')
};

let turndownService = null;
let highlightLoadPromise = null;
let clearArmTimer = null;
let undoTimer = null;
let copiedTimer = null;
let savedDataTimer = null;
let toastTimer = null;
const localImageCache = new Map();
// Browser file access (File System Access API). Handles live only in memory and are never persisted.
const browserFiles = !window.desktopBridge && window.PlainhandBrowserFiles?.create ? window.PlainhandBrowserFiles.create() : null;
let browserDocument = null;
let undoBrowserDocument = null;
let browserFolderLinked = false;
const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const MOTION_EASE = 'cubic-bezier(.22,1,.36,1)';
const MOTION_EASE_EXPO = 'cubic-bezier(.16,1,.3,1)';

function softEnter(element, { duration = 180, rise = 4 } = {}) {
    if (reducedMotion.matches || !element?.animate) return;
    element.animate([
        { opacity: 0, transform: `translateY(${rise}px)` },
        { opacity: 1, transform: 'translateY(0)' }
    ], { duration, easing: MOTION_EASE });
}

let themeTransitionTimer = null;
let themeRevealPoint = null;
let themeCommitToken = 0;

// The circle reveal grows from wherever the change was requested (theme button or a settings swatch).
function themeRevealOrigin() {
    if (themeRevealPoint && performance.now() - themeRevealPoint.time < 1500) return themeRevealPoint;
    const rect = elements.themeButton.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function canRevealTheme() {
    return !reducedMotion.matches && typeof document.startViewTransition === 'function' && document.visibilityState === 'visible' && document.hasFocus();
}

function revealTheme(commit) {
    const { x, y } = themeRevealOrigin();
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const transition = document.startViewTransition(commit);
    transition.ready.then(() => {
        document.documentElement.animate(
            { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
            { duration: 620, easing: MOTION_EASE_EXPO, pseudoElement: '::view-transition-new(root)' }
        );
    }).catch(() => {});
}

function animateThemeChange() {
    if (reducedMotion.matches) return;
    const root = document.documentElement;
    root.classList.add('theme-transition');
    clearTimeout(themeTransitionTimer);
    themeTransitionTimer = setTimeout(() => root.classList.remove('theme-transition'), 260);
}

let lastStats = null;
let lastStatsNudge = 0;

function nudgeStats(words, characters) {
    const previous = lastStats;
    lastStats = { words, characters };
    if (!previous || reducedMotion.matches || !elements.documentStats.animate) return;
    if (previous.words === words && previous.characters === characters) return;
    // Plain typing changes the character count every keystroke: only nudge on a new word or a bulk change.
    const bulk = Math.abs(characters - previous.characters) > 1;
    if (previous.words === words && !bulk) return;
    const now = performance.now();
    if (now - lastStatsNudge < 400) return;
    lastStatsNudge = now;
    elements.documentStats.animate([
        { opacity: 1 },
        { opacity: 0.5, offset: 0.4 },
        { opacity: 1 }
    ], { duration: 180, easing: MOTION_EASE });
}

const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function safeUrl(value, image = false) {
    const url = String(value || '').trim();
    if (!url) return '';
    if (url.startsWith('#') || (url.startsWith('/') && !url.startsWith('//'))) return url;
    if (isRelativeResource(url)) return url;
    if (image && /^data:image\/(png|gif|jpe?g|webp);base64,/i.test(url)) return url;
    try {
        const parsed = new URL(url, window.location.href);
        const protocols = image ? ['http:', 'https:', 'file:'] : ['http:', 'https:', 'mailto:'];
        return protocols.includes(parsed.protocol) ? url : '';
    } catch {
        return '';
    }
}

function promoteInlineStyles(root) {
    root.querySelectorAll('[style]').forEach((node) => {
        const style = node.getAttribute('style') || '';
        const wrappers = [];
        if (/font-weight\s*:\s*(bold|[5-9]00)/i.test(style)) wrappers.push('strong');
        if (/font-style\s*:\s*italic/i.test(style)) wrappers.push('em');
        if (/text-decoration[^;]*(line-through|strikethrough)/i.test(style)) wrappers.push('del');
        if (/text-decoration[^;]*underline/i.test(style)) wrappers.push('u');
        wrappers.forEach((tagName) => {
            const wrapper = document.createElement(tagName);
            while (node.firstChild) wrapper.appendChild(node.firstChild);
            node.appendChild(wrapper);
        });
    });
}

function safeCodeLanguage(node) {
    if (node?.tagName !== 'CODE') return '';
    const classes = String(node.getAttribute('class') || '').split(/\s+/);
    const language = classes.find((className) => /^language-[a-z0-9_+#.-]{1,32}$/i.test(className));
    return language || '';
}

// Browsers can turn off <s> in the editor but not <del>. Both are written as ~~ in Markdown.
function useStrikeTag(root) {
    root.querySelectorAll('del').forEach((node) => {
        const strike = document.createElement('s');
        strike.append(...node.childNodes);
        node.replaceWith(strike);
    });
}

function sanitizeHtml(html, { preserveStyles = false } = {}) {
    const template = document.createElement('template');
    template.innerHTML = String(html || '');
    if (preserveStyles) {
        promoteInlineStyles(template.content);
        useStrikeTag(template.content);
    }

    const nodes = Array.from(template.content.querySelectorAll('*')).reverse();
    nodes.forEach((node) => {
        if (node.tagName === 'INPUT' && node.getAttribute('type')?.toLowerCase() === 'checkbox') {
            const checked = node.hasAttribute('checked');
            Array.from(node.attributes).forEach((attribute) => node.removeAttribute(attribute.name));
            node.setAttribute('type', 'checkbox');
            node.setAttribute('disabled', '');
            if (checked) node.setAttribute('checked', '');
            return;
        }
        if (!ALLOWED_TAGS.has(node.tagName)) {
            if (/^(SCRIPT|STYLE|LINK|META|IFRAME|OBJECT|EMBED|FORM|INPUT|BUTTON|SVG|CANVAS)$/i.test(node.tagName)) {
                node.remove();
            } else {
                node.replaceWith(...node.childNodes);
            }
            return;
        }

        const href = node.tagName === 'A' ? safeUrl(node.getAttribute('href')) : '';
        const src = node.tagName === 'IMG' ? safeUrl(node.getAttribute('src'), true) : '';
        const alt = node.tagName === 'IMG' ? node.getAttribute('alt') : '';
        const title = ['A', 'IMG'].includes(node.tagName) ? node.getAttribute('title') : '';
        const codeLanguage = safeCodeLanguage(node);
        const start = node.tagName === 'OL' && node.hasAttribute('start') ? Number(node.getAttribute('start')) : 1;
        const align = ['TH', 'TD'].includes(node.tagName) ? String(node.getAttribute('align') || '').trim().toLowerCase() : '';
        Array.from(node.attributes).forEach((attribute) => node.removeAttribute(attribute.name));
        if (['left', 'right', 'center'].includes(align)) node.setAttribute('align', align);
        if (href) {
            node.setAttribute('href', href);
            node.setAttribute('rel', 'noreferrer');
            node.setAttribute('target', '_blank');
        }
        if (src) node.setAttribute('src', src);
        if (alt) node.setAttribute('alt', alt);
        if (title) node.setAttribute('title', title);
        if (codeLanguage) node.setAttribute('class', codeLanguage);
        if (Number.isInteger(start) && start >= 0 && start !== 1 && start < 1e9) node.setAttribute('start', String(start));
    });

    return template.innerHTML;
}

// In a list with blank lines between its items, the checkbox sits in the item's first paragraph.
const TASK_BOX = 'li > input[type="checkbox"], li > p:first-child > input[type="checkbox"]';

// Set while the text is written with every mark that could mean something in Markdown.
let markEverything = false;

/** Marks up typed text that Markdown would read as something else, so it stays text. Turndown covers
 *  most of it, but leaves out a marker with nothing after it yet, tags, character codes, addresses,
 *  ~single tildes~ and the line under a table's header. */
function escapeTypedText(text, escape, isGfm) {
    if (markEverything) {
        // Marked skips bold and italics between < and >, even after a backslash.
        return text.replace(/[\\`*_~[\]<>&|@#:]/g, (mark) => (mark === '<' ? '&lt;' : `\\${mark}`)).replace(/^[-+=]/, '\\$&')
            .replace(/^(\d+)([.)])/, '$1\\$2').replace(/www\./gi, (start) => `${start.slice(0, 3)}\\.`);
    }
    let result = escape(text).replace(/&(?=#?\w+;)/g, '\\&');
    const lastEnd = result.lastIndexOf('>');
    result = result
        .replace(/<(?=[a-z/!?]|[^\s<>@]+@)/gi, (mark, at) => (!at || at < lastEnd ? '\\<' : mark))
        .replace(/^(#{1,6}|\+)(?=\s|$)/, '\\$1')
        .replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2');
    if (!isGfm) return result;
    const opening = text.search(/~[^\s~]/);
    if (opening >= 0 && /[^\s~]~~?(?!~)/.test(text.slice(opening + 1))) result = escapeEach(result, '~');
    return result
        .replace(/^(?=[^-]*-)[|:][|: -]*$/, '\\$&')
        .replace(/(https?|ftp)(?=:\/\/[a-z0-9-])/gi, '$1\\')
        .replace(/(www)(?=\.[a-z0-9-])/gi, '$1\\')
        .replace(/([a-z0-9._+-])(?=@[a-z0-9-]+\.[a-z0-9-])/gi, '$1\\');
}

/** Puts a backslash before each `character` that doesn't have one. */
function escapeEach(markdown, character) {
    return markdown.replace(new RegExp(`\\\\[\\s\\S]|\\${character}`, 'g'), (found) => (found === character ? `\\${found}` : found));
}

function createTurndownService() {
    if (typeof TurndownService === 'undefined') return null;
    const fencedPreReplacement = (node, options) => {
        // The last line break only ends the last line. Any before it are empty lines someone typed.
        const code = node.textContent.replace(/\n$/, '');
        const language = safeCodeLanguage(node.querySelector('code')).replace(/^language-/i, '');
        const longest = Math.max(0, ...(code.match(/`+/g) || []).map((run) => run.length));
        const fence = '`'.repeat(Math.max(3, longest + 1));
        return `\n\n${fence}${language ? ` ${language}` : ''}\n${code}\n${fence}\n\n`;
    };
    const service = new TurndownService({
        headingStyle: 'atx',
        hr: '---',
        bulletListMarker: '-',
        codeBlockStyle: 'fenced',
        fence: '```',
        emDelimiter: '*',
        strongDelimiter: '**',
        blankReplacement(content, node, options) {
            return node.nodeName === 'PRE' ? fencedPreReplacement(node, options) : (node.isBlock ? '\n\n' : '');
        }
    });

    const isGfm = state.preferences.flavor === 'GFM';
    if (isGfm && typeof turndownPluginGfm !== 'undefined') {
        service.use(turndownPluginGfm.gfm);
        service.addRule('paperTableCell', {
            filter: ['th', 'td'],
            replacement: (content, node) => `${node.previousSibling ? ' ' : '| '}${escapeEach(content, '|')} |`
        });
        // Between backticks, a table has no way to write a backslash before a bar.
        service.addRule('paperTableCode', {
            filter: (node) => node.nodeName === 'CODE' && node.textContent.includes('\\|') && Boolean(node.closest('th, td')),
            replacement: (content, node) => `<code>${node.textContent.replace(/[^\p{L}\p{N} ]/gu, (character) => `&#${character.codePointAt(0)};`)}</code>`
        });
    }

    const escape = service.escape.bind(service);
    service.escape = (text) => escapeTypedText(text, escape, isGfm);

    // Text inside a link can't become another link, so an address there needs no marks.
    const { inlineLink } = service.options.rules;
    service.addRule('paperLink', {
        filter: inlineLink.filter,
        replacement: (content, node, options) => inlineLink.replacement(node.querySelector('code, img') ? content :
            content.replace(/(https?|ftp|www)\\(?=:\/\/|\.)/gi, '$1').replace(/([a-z0-9._+-])\\(?=@)/gi, '$1'), node, options)
    });

    service.addRule('paperImage', {
        filter: 'img',
        replacement(content, node) {
            const src = node.getAttribute('src');
            if (!src) return '';
            const read = (name) => (node.getAttribute(name) || '').replace(/(\n+\s*)+/g, '\n');
            // Marked shows a backslash in a description as it is, except before a bracket.
            const alt = read('alt').replace(/&(?=#?\w+;)/g, '&amp;')
                .replace(/[\\`<]/g, (mark) => ({ '\\': '&#92;', '`': '&#96;', '<': '&lt;' })[mark])
                .replace(/[[\]]/g, '\\$&');
            const title = read('title').replace(/["\\]/g, '\\$&');
            return `![${alt}](${src}${title && ` "${title}"`})`;
        }
    });

    service.addRule('paperHeading', {
        filter: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
        // Number signs at the end of a heading would be left out of it.
        replacement: (content, node) => `\n\n${'#'.repeat(Number(node.nodeName[1]))} ${content.replace(/(^|\s)(#+)$/, '$1\\$2')}\n\n`
    });

    service.addRule('paperListItem', {
        filter: 'li',
        replacement(content, node, options) {
            // Items hold paragraphs when the list has blank lines between them. Keep the blank line,
            // except after the last item, where it would mean nothing.
            const spaced = /\n$/.test(content);
            let item = content.replace(/^\n+|\n+$/g, '').replace(/\n(?!\n)/g, '\n    ');
            const parent = node.parentNode;
            let prefix = `${options.bulletListMarker} `;
            if (parent.nodeName === 'OL') {
                const start = parent.getAttribute('start');
                const index = Array.prototype.indexOf.call(parent.children, node);
                prefix = `${start ? Number(start) + index : index + 1}. `;
            }
            item = item.replace(/^\[([ xX])\]\s+/, '[$1] ');
            return prefix + item + (node.nextElementSibling ? (spaced ? '\n\n' : '\n') : '');
        }
    });

    service.addRule('paperFencedCodeBlock', {
        filter: 'pre',
        replacement(content, node, options) {
            return fencedPreReplacement(node, options);
        }
    });

    service.addRule('paperTaskCheckbox', {
        filter(node) {
            return node.nodeName === 'INPUT' && String(node.getAttribute('type')).toLowerCase() === 'checkbox' &&
                node.matches(TASK_BOX);
        },
        replacement(content, node) {
            return node.checked || node.hasAttribute('checked') ? '[x] ' : '[ ] ';
        }
    });

    service.addRule('underline', {
        filter: 'u',
        replacement(content) {
            return content.trim() ? `<u>${content}</u>` : content;
        }
    });

    service.addRule('paperStrikethrough', {
        filter: ['del', 's', 'strike'],
        replacement(content) {
            if (!content.trim()) return content;
            return state.preferences.flavor === 'GFM' ? `~~${content}~~` : `<del>${content}</del>`;
        }
    });

    return service;
}

function configureConverters() {
    turndownService = createTurndownService();
    if (typeof marked !== 'undefined') {
        const isGfm = state.preferences.flavor === 'GFM';
        // Marked drops one empty line from the end of a code block. Add the line break it removes.
        const renderer = new marked.Renderer();
        const renderCode = renderer.code;
        renderer.code = function (code, ...rest) { return renderCode.call(this, `${code}\n`, ...rest); };
        marked.setOptions({
            renderer,
            gfm: isGfm,
            breaks: isGfm,
            mangle: false,
            headerIds: false
        });
    }
}

function markdownToHtml(markdown) {
    if (typeof marked === 'undefined') return '<p>Marked failed to load.</p>';
    try {
        return sanitizeHtml(marked.parse(String(markdown || '')));
    } catch (error) {
        console.error('Markdown conversion failed:', error);
        return '<p>Unable to render this Markdown.</p>';
    }
}

const isBlankText = (node) => node?.nodeType === Node.TEXT_NODE && !/[^ \t\r\n]/.test(node.data);

function lastContentNode(block) {
    let node = block.lastChild;
    while (isBlankText(node)) node = node.previousSibling;
    return node && /^(A|B|DEL|EM|I|S|SPAN|STRIKE|STRONG|U)$/.test(node.nodeName) ? lastContentNode(node) : node;
}

// Editing leaves text in pieces: bare spans, bold next to bold, bold inside code. Markdown has no
// way to write those, so put them together.
function joinPieces(root) {
    // Code holds plain text only. In a line of text, a line break, a picture or a link splits the
    // code around it, because Markdown can't have those inside.
    root.querySelectorAll('code').forEach((code) => {
        if (!code.firstElementChild) return;
        if (code.closest('pre') || !code.querySelector('br, img, a[href]')) {
            code.textContent = code.textContent;
            return;
        }
        const parts = [];
        const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        while (walker.nextNode()) {
            const node = walker.currentNode;
            const link = node.parentNode.closest('code a[href]');
            const last = parts[parts.length - 1];
            if (/^(BR|IMG)$/.test(node.nodeName)) parts.push({ node, link });
            else if (node.nodeType !== Node.TEXT_NODE) continue;
            else if (last && !last.node && last.link === link) last.text += node.data;
            else parts.push({ text: node.data, link });
        }
        code.replaceWith(...parts.map(({ node, text, link }) => {
            const part = node || document.createElement('code');
            if (!node) part.textContent = text;
            if (!link) return part;
            const copy = link.cloneNode(false);
            copy.append(part);
            return copy;
        }));
    });
    root.querySelectorAll('span:not([style])').forEach((span) => span.replaceWith(...span.childNodes));
    const kinds = { B: 'STRONG', I: 'EM', S: 'DEL', STRIKE: 'DEL' };
    const kind = (node) => (node?.nodeType === Node.ELEMENT_NODE && !node.hasAttribute('style') ? kinds[node.nodeName] || node.nodeName : '');
    const isStyle = (name) => /^(STRONG|EM|DEL|U)$/.test(name);
    // The tag of this kind around everything in a piece of styled text, however deep it is.
    const around = (node, name) => {
        for (let at = node; isStyle(kind(at)); at = at.firstChild) {
            if (kind(at) === name) return at;
            if (at.childNodes.length !== 1) return null;
        }
        return null;
    };
    const moveOutside = (node, name) => {
        const tag = around(node, name);
        if (tag === node) return node;
        tag.replaceWith(...tag.childNodes);
        node.before(tag);
        tag.append(node);
        return tag;
    };
    // The character that text starts or ends with once it is written, not counting its styles.
    const outer = (node, side) => {
        let at = node;
        while (at[side] && !/^(A|CODE)$/.test(at.nodeName)) at = at[side];
        if (at.nodeType !== Node.TEXT_NODE) return '!'; // a link, code or a picture starts and ends with a mark
        const characters = Array.from(at.data);
        return (side === 'firstChild' ? characters[0] : characters.at(-1)) || ' ';
    };
    const hasMore = (node, name) => ['STRONG', 'EM', 'DEL'].some((other) => other !== name && around(node, other));
    const isMark = (character) => /[\p{P}\p{S}]/u.test(character);
    const isLetter = (character) => !isMark(character) && /\S/.test(character);
    // In ~~a**!b**~~ the bold can't start, because its ** sits between a letter and a mark. ~~a~~**~~!b~~** works.
    const breaksWhenJoined = (left, right, name) => {
        if (!/^(DEL|U)$/.test(name) && !around(left, 'DEL') && !around(right, 'DEL')) return false;
        const [end, start] = [outer(left, 'lastChild'), outer(right, 'firstChild')];
        return (hasMore(right, name) && isLetter(end) && isMark(start)) || (hasMore(left, name) && isMark(end) && isLetter(start));
    };
    // Neighbours share one tag: *a**b***, because *a****b*** would be read back differently.
    const joinNeighbours = (parent) => {
        for (let node = parent.firstChild; node; node = node.nextSibling) {
            for (let next = node.nextSibling; kind(next); next = node.nextSibling) {
                const same = kind(node) === 'CODE' && kind(next) === 'CODE' ? 'CODE' : ['STRONG', 'EM', 'DEL', 'U'].find((name) => around(node, name) && around(next, name));
                if (!same || (same !== 'CODE' && breaksWhenJoined(node, next, same))) break;
                if (same !== 'CODE') {
                    node = moveOutside(node, same);
                    next = moveOutside(next, same);
                }
                node.append(...next.childNodes);
                next.remove();
            }
            if (node.nodeType === Node.ELEMENT_NODE && node.nodeName !== 'PRE') joinNeighbours(node);
        }
    };
    joinNeighbours(root);
    // Markdown can't end or start bold, a strike or a link with a line break.
    Array.from(root.querySelectorAll('strong, b, em, i, del, s, strike, u, a[href]')).reverse().forEach((node) => {
        while (node.childNodes.length > 1 && node.lastChild.nodeName === 'BR') node.after(node.lastChild);
        while (node.childNodes.length > 1 && node.firstChild.nodeName === 'BR') node.before(node.firstChild);
    });
    // Browsers leave a list inside the paragraph it came from, and an item inside the item above it.
    root.querySelectorAll('p > ul, p > ol').forEach((list) => list.parentNode?.nodeName === 'P' && list.parentNode.replaceWith(...list.parentNode.childNodes));
    // A heading made from one line of a paragraph can stay inside it too.
    new Set(Array.from(root.querySelectorAll('p > :is(h1, h2, h3, h4, h5, h6)'), (heading) => heading.parentNode)).forEach((block) => {
        const parts = [];
        Array.from(block.childNodes).forEach((node) => {
            const isHeading = /^H[1-6]$/.test(node.nodeName);
            const last = parts[parts.length - 1];
            if (isHeading || last?.nodeName !== 'P') parts.push(isHeading ? node : document.createElement('p'));
            if (!isHeading) parts[parts.length - 1].append(node);
        });
        block.replaceWith(...parts);
    });
    Array.from(root.querySelectorAll('li > li')).reverse().forEach((item) => {
        const parent = item.parentNode;
        while (item.nextSibling && item.nextSibling.nodeName !== 'LI') item.append(item.nextSibling);
        parent.after(item);
    });
    // One item with space around it makes the whole list spaced.
    root.querySelectorAll('ul, ol').forEach((list) => {
        const items = Array.from(list.children).filter((item) => item.nodeName === 'LI');
        if (!items.some((item) => item.querySelector(':scope > p'))) return;
        items.filter((item) => !item.querySelector(':scope > p')).forEach((item) => {
            const line = document.createElement('p');
            while (item.firstChild && !/^(BLOCKQUOTE|DIV|H[1-6]|HR|OL|PRE|TABLE|UL)$/.test(item.firstChild.nodeName)) line.append(item.firstChild);
            if (line.firstChild) item.prepend(line);
        });
    });
    // Formatting that starts before a checkbox wraps it too. The checkbox comes first in Markdown.
    root.querySelectorAll('li :is(strong, b, em, i, del, s, strike, u) > input[type="checkbox"]').forEach((box) => {
        let outer = box.parentNode;
        while (/^(STRONG|B|EM|I|DEL|S|STRIKE|U)$/.test(outer.parentNode.nodeName)) outer = outer.parentNode;
        outer.before(box, ' ');
    });
    root.normalize();
}

// While a person types, the browser keeps a <br> in each empty line so the caret has a place
// to sit. An empty line, list item or task is not content yet, so it must not reach the
// Markdown, or the source check below would reject the edit.
function dropEditingFillers(root) {
    // A task from the file stays when its label is deleted.
    const isKept = (block) => block.querySelector('input[data-saved-task]');
    root.querySelectorAll('pre br').forEach((br) => br.replaceWith('\n'));
    joinPieces(root);
    // Making a list out of a heading leaves the list inside the heading.
    root.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((heading) => {
        if (heading.querySelector('ul, ol')) heading.replaceWith(...heading.childNodes);
    });
    [root, ...root.querySelectorAll('p, div, li, blockquote, h1, h2, h3, h4, h5, h6, td, th')].forEach((block) => {
        for (let last = lastContentNode(block); last?.nodeName === 'BR'; last = lastContentNode(block)) last.remove();
    });
    root.querySelectorAll('br + p, br + div, br + h1, br + h2, br + h3, br + h4, br + h5, br + h6, br + ul, br + ol, br + pre, br + blockquote, br + table, br + hr').forEach((block) => {
        if (block.previousSibling.nodeName === 'BR') block.previousSibling.remove();
    });
    // Next to formatted text and at either end of a line, browsers type a space as a non-breaking
    // one. Save the plain space, or nothing at the end of a line.
    const isInline = (node) => /^(A|B|CODE|DEL|EM|I|S|SPAN|STRIKE|STRONG|U)$/.test(node?.nodeName);
    const beside = (node, side) => {
        let from = node;
        while (!from[side] && isInline(from.parentNode)) from = from.parentNode;
        const next = from[side];
        return next && !/^(BLOCKQUOTE|DIV|H[1-6]|HR|OL|P|PRE|TABLE|UL)$/.test(next.nodeName) ? next : null;
    };
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!/^\u00a0|\u00a0$/.test(node.data) || node.parentNode.closest('code, pre')) continue;
        const line = node.parentNode.closest('p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, div') || root;
        if (!/\S/.test(line.textContent) && !line.querySelector('img')) continue;
        const before = beside(node, 'previousSibling');
        const after = beside(node, 'nextSibling');
        if (!after) node.data = node.data.replace(/[ \u00a0]+$/, '');
        else if (/\S\u00a0$/.test(node.data) && /^\S/.test(after.textContent)) node.data = node.data.replace(/\u00a0$/, ' ');
        if (!before) node.data = node.data.replace(/^[ \u00a0]+/, '');
        else if (/\S$/.test(before.textContent) && (/^\u00a0\S/.test(node.data) || (node.data === '\u00a0' && /^\S/.test(after?.textContent)))) node.data = node.data.replace(/^\u00a0/, ' ');
    }
    Array.from(root.querySelectorAll('li, blockquote p, blockquote div, li p, li div, h1, h2, h3, h4, h5, h6')).reverse().forEach((block) => {
        if (/\S/.test(block.textContent) || block.querySelector('img, hr, pre, table, li') || isKept(block)) return;
        block.remove();
    });
    root.querySelectorAll('ul, ol, blockquote').forEach((block) => {
        if (!block.textContent.trim() && !block.querySelector('img, hr, pre, table, li')) block.remove();
    });
}

// Marks what came from the file, so it isn't mistaken for something the browser added while editing:
// tasks, and paragraphs that hold only a non-breaking space.
function markSavedTasks(root) {
    root.querySelectorAll(TASK_BOX).forEach((box) => box.setAttribute('data-saved-task', ''));
    root.querySelectorAll('p').forEach((line) => {
        if (/^\u00a0+$/.test(line.textContent) && !line.children.length) line.setAttribute('data-saved-blank', '');
    });
}

// Stand-ins for a saved space while Markdown is written. The first one that the text doesn't use is taken.
const SPACE_MARKS = Array.from({ length: 32 }, (_, index) => String.fromCharCode(0xfdd0 + index));
const isSavedBlank = (line) => /^\u00a0+$/.test(line.textContent) && !line.querySelector(':not(br)');

function richHtmlToMarkdown(root = elements.richEditor) {
    if (!turndownService) return root.innerText || root.textContent || '';
    const source = root.cloneNode(true);
    const blanks = Array.from(source.querySelectorAll('p[data-saved-blank]')).filter(isSavedBlank);
    const spaceMark = blanks.length ? SPACE_MARKS.find((mark) => !source.innerHTML.includes(mark)) : '';
    if (spaceMark) blanks.forEach((line) => { line.textContent = spaceMark.repeat(line.textContent.length); });
    dropEditingFillers(source);
    // Highlight.js may auto-detect and add a language class to unlabelled
    // code. Serialization must read the language declared by the source.
    source.querySelectorAll('pre code[data-asterism-code-language]').forEach((code) => {
        code.setAttribute('class', code.getAttribute('data-asterism-code-language'));
    });
    source.querySelectorAll('img[data-asterism-relative-src]').forEach((image) => {
        image.setAttribute('src', image.getAttribute('data-asterism-relative-src'));
        image.removeAttribute('data-asterism-relative-src');
    });
    const normalized = sanitizeHtml(source.innerHTML, { preserveStyles: true });
    try {
        // A checkbox with no label needs the space after it, or it reads as plain text.
        const markdown = turndownService.turndown(normalized).trim().replace(/(^|\n)([ >]*(?:[-*+]|\d+[.)]) +\[[ x]\])$/, '$1$2 ');
        return spaceMark ? markdown.replaceAll(spaceMark, '&nbsp;') : markdown;
    } catch (error) {
        console.error('Rich text conversion failed:', error);
        return root.innerText || root.textContent || '';
    }
}

function applyHighlightTheme() {
    const mode = resolvedTheme();
    const stylesheet = document.getElementById('highlight-theme');
    if (!stylesheet) return;
    const fileName = mode === 'dark' ? 'github-dark.min.css' : 'github.min.css';
    const href = `vendor/highlight/${fileName}`;
    if (stylesheet.getAttribute('href') !== href) stylesheet.setAttribute('href', href);
}

function loadHighlightAssets() {
    if (typeof hljs !== 'undefined') return Promise.resolve();
    if (highlightLoadPromise) return highlightLoadPromise;

    const stylesheet = document.createElement('link');
    stylesheet.rel = 'stylesheet';
    stylesheet.id = 'highlight-theme';
    stylesheet.href = `vendor/highlight/${resolvedTheme() === 'dark' ? 'github-dark.min.css' : 'github.min.css'}`;
    document.head.appendChild(stylesheet);
    applyHighlightTheme();

    highlightLoadPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'vendor/highlight.min.js';
        script.async = true;
        script.addEventListener('load', resolve, { once: true });
        script.addEventListener('error', () => reject(new Error('Unable to load highlight.js')), { once: true });
        document.head.appendChild(script);
    });
    return highlightLoadPromise;
}

// Coloring a block replaces everything in it, so put the caret back where it was.
function keepSelectionIn(block) {
    const selection = window.getSelection();
    const places = [[selection.anchorNode, selection.anchorOffset], [selection.focusNode, selection.focusOffset]];
    if (!places.some(([node]) => node && block.contains(node))) return () => {};
    const saved = places.map(([node, offset]) => {
        if (!block.contains(node)) return () => [node, offset];
        const before = document.createRange();
        before.selectNodeContents(block);
        before.setEnd(node, offset);
        const length = before.toString().length;
        return () => {
            const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
            let left = length;
            while (walker.nextNode()) {
                if (left <= walker.currentNode.data.length) return [walker.currentNode, left];
                left -= walker.currentNode.data.length;
            }
            return [block, block.childNodes.length];
        };
    });
    return () => selection.setBaseAndExtent(...saved[0](), ...saved[1]());
}

function applyCodeHighlighting(blocks) {
    blocks.forEach((block) => {
        const restore = keepSelectionIn(block);
        try {
            hljs.highlightElement(block);
        } catch (error) {
            console.warn('Code highlighting failed:', error);
        }
        restore();
    });
}

function highlightCode(root) {
    const blocks = Array.from(root.querySelectorAll('pre code'));
    if (!blocks.length) return;
    if (typeof hljs !== 'undefined') {
        applyCodeHighlighting(blocks);
        return;
    }
    // The first time, the script can take a while. Leave code alone that someone has edited since,
    // or undo would no longer work in it.
    const before = blocks.map((block) => block.textContent);
    loadHighlightAssets()
        .then(() => applyCodeHighlighting(blocks.filter((block, index) => block.isConnected && block.textContent === before[index])))
        .catch((error) => console.warn('Code highlighting unavailable:', error));
}

function renderInlineMarkers(text) {
    return escapeHtml(text).replace(/(\*\*|__|~~|`+)/g, '<span class="syntax-marker">$1</span>');
}

function renderMarkdownLine(line) {
    if (/^\s*```/.test(line) || /^\s*(---+|___+|\*\*\*+)\s*$/.test(line)) {
        return `<span class="syntax-marker">${escapeHtml(line)}</span>`;
    }

    const prefix = line.match(/^(\s*(?:#{1,6}\s+|>\s+|[-+*]\s+|\d+[.)]\s+))/);
    if (!prefix) return renderInlineMarkers(line);
    return `<span class="syntax-marker">${escapeHtml(prefix[0])}</span>${renderInlineMarkers(line.slice(prefix[0].length))}`;
}

function renderMarkdownHighlight() {
    elements.markdownHighlight.innerHTML = state.markdown.split('\n').map(renderMarkdownLine).join('\n');
    syncMarkdownScroll();
}

function syncMarkdownScroll() {
    elements.markdownHighlight.scrollTop = elements.markdownEditor.scrollTop;
    elements.markdownHighlight.scrollLeft = elements.markdownEditor.scrollLeft;
}

function getMarkdownEditorText() {
    const editor = elements.markdownEditor;
    // Canonical shape: text node(s) plus an optional trailing sentinel <br>. Read it exactly;
    // innerText would count the sentinel as an extra newline.
    const nodes = Array.from(editor.childNodes);
    const last = nodes[nodes.length - 1];
    const body = last && last.nodeName === 'BR' ? nodes.slice(0, -1) : nodes;
    if (body.every((node) => node.nodeType === Node.TEXT_NODE)) {
        return body.map((node) => node.data).join('').replace(/\r/g, '');
    }
    const text = (editor.innerText || '').replace(/\r/g, '');
    return text === '\n' ? '' : text;
}

// A final LF in a plain-text editor is a collapsed placeholder: the caret lands before it unless
// an explicit end <br> follows. Keep one text node and add the sentinel only when needed.
function ensureMarkdownEndSentinel() {
    const editor = elements.markdownEditor;
    const last = editor.lastChild;
    const hasBr = last && last.nodeName === 'BR';
    const body = Array.from(editor.childNodes).filter((node) => node !== (hasBr ? last : null));
    if (!body.every((node) => node.nodeType === Node.TEXT_NODE)) return;
    const endsWithLf = body.length > 0 && body[body.length - 1].data.endsWith('\n');
    if (endsWithLf && !hasBr) editor.appendChild(document.createElement('br'));
    else if (!endsWithLf && hasBr && body.length) last.remove();
}

// Both panes are rebuilt when a document opens or the other pane is edited. The browser's undo steps
// from before that still hold the old paragraphs, and would put them back into the new text. So keep
// a list of everything a pane has held since it was last rebuilt, and drop what undo adds to it.
const paneHistory = (() => {
    const panes = new Map();
    let caret = null;
    let undoing = false;
    const isHistory = (event) => /^history/.test(event.inputType);
    const remember = (known, node) => {
        known.add(node);
        node.childNodes.forEach((child) => remember(known, child));
    };
    // Takes out what undo brought back from before the rebuild, and says whether there was any.
    const settle = (pane) => {
        const records = [...pane.waiting, ...pane.observer.takeRecords()];
        pane.waiting = [];
        const old = undoing ? records.flatMap(({ addedNodes }) => Array.from(addedNodes)).filter((node) => !pane.known.has(node) && node.isConnected) : [];
        old.forEach((node) => node.remove());
        if (old.length) pane.observer.takeRecords();
        else records.forEach(({ addedNodes, removedNodes }) => [...addedNodes, ...removedNodes].forEach((node) => remember(pane.known, node)));
        return old.length > 0;
    };

    const isBlank = (node) => !node.textContent && !node.querySelector?.('img, hr, input, table');
    const finish = () => {
        if (undoing) panes.forEach((pane) => {
            // Undo either filled a line again or had no use for it.
            pane.cleared = pane.cleared.filter(isBlank);
            pane.cleared.forEach((node) => node.remove());
        });
        const dropped = Array.from(panes.values(), settle).includes(true);
        undoing = false;
        return dropped;
    };

    document.addEventListener('beforeinput', (event) => {
        finish();
        undoing = isHistory(event);
        if (!undoing) return;
        setTimeout(finish); // in case nothing was left to undo
        const selection = window.getSelection();
        caret = selection.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
        panes.forEach(({ cleared }, element) => {
            // In front, because the browser notes what came after anything it takes out.
            element.prepend(...cleared.filter((node) => isBlank(node) && !node.isConnected));
        });
    }, true);
    document.addEventListener('input', (event) => {
        if (!isHistory(event)) {
            if (!undoing) panes.forEach(settle); // so nothing is still waiting when undo comes
            return;
        }
        undoing = true;
        if (!finish()) return; // Safari can undo in both panes at once
        event.stopImmediatePropagation();
        if (caret?.startContainer.isConnected && caret.endContainer.isConnected && document.activeElement?.contains(caret.startContainer)) {
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(caret);
        }
    }, true);

    const rebuild = (element, fill) => {
        let pane = panes.get(element);
        if (!pane) {
            pane = {};
            // Safari can get here before the undo event does.
            pane.observer = new MutationObserver((records) => {
                pane.waiting.push(...records);
                if (!undoing) settle(pane);
            });
            pane.observer.observe(element, { childList: true, subtree: true });
            panes.set(element, pane);
        }
        fill();
        pane.observer.takeRecords();
        pane.waiting = [];
        pane.cleared = [];
        pane.known = new Set(); // a WeakSet forgets paragraphs that Safari can still bring back
        remember(pane.known, element);
    };

    // Deleting everything leaves an empty line, which would hide the placeholder. The browser needs
    // that line again to undo the deletion.
    const clear = (element) => {
        const pane = panes.get(element);
        if (pane) pane.cleared = Array.from(new Set([...pane.cleared, ...element.childNodes])).slice(-50);
        element.replaceChildren();
    };

    return { rebuild, clear };
})();

function setMarkdownEditorText(text) {
    paneHistory.rebuild(elements.markdownEditor, () => { elements.markdownEditor.textContent = text; });
    ensureMarkdownEndSentinel();
}

// The sanitizer emits disabled checkboxes; only the rich pane makes list-item ones interactive.
function enableRichTasks() {
    elements.richEditor.querySelectorAll(TASK_BOX).forEach((box) => {
        box.removeAttribute('disabled');
        box.setAttribute('aria-label', 'Task done');
    });
}

function toggleRichTask(box) {
    const next = !box.hasAttribute('checked');
    const selection = window.getSelection();
    const saved = selection.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    elements.richEditor.focus({ preventScroll: true });
    const target = document.createRange();
    target.selectNode(box);
    selection.removeAllRanges();
    selection.addRange(target);
    const done = document.execCommand('insertHTML', false,
        `<input type="checkbox" aria-label="Task done"${next ? ' checked=""' : ''}${box.hasAttribute('data-saved-task') ? ' data-saved-task=""' : ''}>`);
    if (!done) {
        // Fallback without native history: mutate directly and sync.
        selection.removeAllRanges();
        if (next) box.setAttribute('checked', '');
        else box.removeAttribute('checked');
        box.checked = next;
        syncFromRich();
    }
    enableRichTasks();
    if (saved && saved.startContainer.isConnected && saved.endContainer.isConnected) {
        selection.removeAllRanges();
        selection.addRange(saved);
    }
}

let sourcePreservationCheckpoint = null;
let sourcePreservationBlockedSource = null;

/** The same document with every mark that could mean something written as text. */
function literalMarkdown(root) {
    markEverything = true;
    try {
        return richHtmlToMarkdown(root);
    } finally {
        markEverything = false;
    }
}

function canonicalMarkdown(markdown) {
    const root = document.createElement('div');
    root.innerHTML = markdownToHtml(markdown);
    markSavedTasks(root);
    return richHtmlToMarkdown(root);
}

function captureSourcePreservation({ reuse = false } = {}) {
    sourcePreservationCheckpoint = SourcePreservation.capture(
        state.markdown, elements.richEditor, richHtmlToMarkdown, canonicalMarkdown,
        reuse ? sourcePreservationCheckpoint : null);
    if (!sourcePreservationCheckpoint) sourcePreservationBlockedSource = state.markdown;
    else if (sourcePreservationBlockedSource !== state.markdown) sourcePreservationBlockedSource = null;
    sourceOnlyCacheText = null;
}

// The converter puts line breaks between block elements. They are invisible, but Chrome's
// editing commands treat them as lines and leave a stray <br> behind.
function dropBlockWhitespace(root) {
    const isEdge = (node) => !node || (node.nodeType === Node.ELEMENT_NODE &&
        /^(BLOCKQUOTE|DIV|H[1-6]|HR|LI|OL|P|PRE|TABLE|TBODY|TD|TFOOT|TH|THEAD|TR|UL)$/.test(node.nodeName));
    [root, ...root.querySelectorAll('blockquote, ul, ol, li, table, thead, tbody, tr')].forEach((parent) => {
        Array.from(parent.childNodes).forEach((node) => {
            if (isBlankText(node) && isEdge(node.previousSibling) && isEdge(node.nextSibling)) node.remove();
        });
    });
}

function renderRichFromMarkdown({ reuse = false } = {}) {
    paneHistory.rebuild(elements.richEditor, () => { elements.richEditor.innerHTML = markdownToHtml(state.markdown); });
    useStrikeTag(elements.richEditor);
    dropBlockWhitespace(elements.richEditor);
    markSavedTasks(elements.richEditor);
    captureSourcePreservation({ reuse });
    enableRichTasks();
    hydrateLocalImages(elements.richEditor);
    elements.richEditor.querySelectorAll('pre code').forEach((code) => {
        code.setAttribute('data-asterism-code-language', safeCodeLanguage(code));
    });
    highlightCode(elements.richEditor);
    renderFormatState();
}

let sourceOnlyCacheText = null;
let sourceOnlyCacheResult = null;

function findSourceOnlyMarkdown(markdown) {
    const source = String(markdown || '');
    if (source === sourceOnlyCacheText && sourceOnlyCacheResult) return sourceOnlyCacheResult;
    const lines = source.split('\n');
    const found = { comments: 0, references: 0, footnotes: 0, frontMatter: 0, html: 0, fenceInfo: 0, unmapped: 0 };
    let fence = '';
    let frontMatterEnd = -1;
    if (/^---\s*$/.test(lines[0] || '')) {
        const end = lines.slice(1).findIndex((part) => /^(---|\.\.\.)\s*$/.test(part));
        if (end >= 0) {
            found.frontMatter = 1;
            frontMatterEnd = end + 1;
        }
    }
    lines.forEach((line, index) => {
        if (index <= frontMatterEnd) return;
        const fenceMatch = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
        if (fence) {
            const close = line.match(/^ {0,3}(`+|~+)[ ]*$/);
            if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = '';
            return;
        }
        if (fenceMatch) {
            fence = fenceMatch[1];
            const info = fenceMatch[2].trim();
            if (info && !/^[A-Za-z0-9_+#.-]{1,32}$/.test(info)) found.fenceInfo += 1;
            return;
        }
        if (/^(?: {4,}|\t)/.test(line)) return;
        if (/^\s{0,3}\[\^[^\]]+\]:/.test(line)) found.footnotes += 1;
        else if (/^\s{0,3}\[[^\]]+\]:/.test(line)) {
            const hasInlineDestination = /^\s{0,3}\[[^\]]+\]:\s*\S/.test(line);
            const hasContinuation = /^\s+\S/.test(lines[index + 1] || '');
            if (hasInlineDestination || hasContinuation) found.references += 1;
        }
    });
    const markdownBody = frontMatterEnd >= 0 ? lines.slice(frontMatterEnd + 1).join('\n') : source;
    // HTML always starts this way. Without it there is none to count, and this runs on every key.
    if (/<[a-z/!?]/i.test(markdownBody) && typeof marked !== 'undefined' && typeof marked.lexer === 'function') {
        const countHtmlTokens = (value) => {
            if (Array.isArray(value)) {
                value.forEach(countHtmlTokens);
                return;
            }
            if (!value || typeof value !== 'object') return;
            if (value.type === 'html') {
                const raw = String(value.raw || value.text || '');
                found.comments += (raw.match(/<!--/g) || []).length;
                if (raw.replace(/<!--[\s\S]*?-->/g, '').trim()) found.html += 1;
            }
            Object.values(value).forEach((child) => {
                if (Array.isArray(child) || (child && typeof child === 'object')) countHtmlTokens(child);
            });
        };
        try {
            countHtmlTokens(marked.lexer(markdownBody));
        } catch (error) {
            console.warn('Unable to inspect Markdown HTML tokens:', error);
        }
    }
    if (!sourceOnlyCount(found) && source === sourcePreservationBlockedSource) found.unmapped = 1;
    sourceOnlyCacheText = source;
    sourceOnlyCacheResult = found;
    return found;
}

function sourceOnlyCount(found) {
    return found.comments + found.references + found.footnotes + found.frontMatter + found.html + found.fenceInfo + found.unmapped;
}

function sourceOnlyDescription(found) {
    const parts = [];
    [['comments', 'comment', 'comments'], ['references', 'link definition', 'link definitions'], ['footnotes', 'footnote definition', 'footnote definitions']]
        .forEach(([key, singular, plural]) => {
            if (found[key]) parts.push(`${found[key]} ${found[key] === 1 ? singular : plural}`);
        });
    if (found.html) parts.push(`${found.html} HTML fragment${found.html === 1 ? '' : 's'}`);
    if (found.fenceInfo) parts.push(`${found.fenceInfo} code fence option${found.fenceInfo === 1 ? '' : 's'}`);
    if (found.frontMatter) parts.push(`${found.frontMatter} YAML front matter block${found.frontMatter === 1 ? '' : 's'}`);
    if (found.unmapped) parts.push('source formatting that cannot be matched safely to the formatted view');
    return parts.join(', ').replace(/, ([^,]*)$/, ' and $1');
}

function hideSourceGuard() {
    elements.richHelpButton.setAttribute('aria-expanded', 'false');
    elements.sourceGuard.hidden = true;
    elements.sourceGuard.replaceChildren();
    nameSourceGuard(false);
    state.sourceGuardMode = '';
}

// The warning takes the focus, so it needs a name of its own.
function nameSourceGuard(isWarning) {
    const guard = elements.sourceGuard;
    guard.toggleAttribute('tabindex', isWarning);
    if (isWarning) {
        guard.tabIndex = -1;
        guard.setAttribute('aria-labelledby', 'sourceGuardTitle');
        guard.setAttribute('aria-describedby', 'sourceGuardDetail');
    } else {
        guard.removeAttribute('aria-labelledby');
        guard.removeAttribute('aria-describedby');
    }
}

function showSourceGuard(mode, { focus = false } = {}) {
    const found = findSourceOnlyMarkdown(state.markdown);
    if (!sourceOnlyCount(found) && mode !== 'help' && mode !== 'converted') {
        hideSourceGuard();
        return;
    }
    const guard = elements.sourceGuard;
    guard.replaceChildren();
    guard.hidden = false;
    guard.className = `source-guard${mode === 'help' ? ' is-help' : ''}${mode === 'converted' ? ' is-converted' : ''}`;
    guard.setAttribute('role', mode === 'warning' ? 'alert' : 'status');
    guard.setAttribute('aria-live', mode === 'warning' ? 'assertive' : 'polite');
    nameSourceGuard(!['help', 'converted'].includes(mode));
    elements.richHelpButton.setAttribute('aria-expanded', 'false');
    if (mode === 'help') {
        const text = document.createElement('p');
        text.textContent = 'Formatted edits can simplify comments, link and footnote definitions, and YAML front matter. Markdown preserves exact source.';
        guard.append(text);
        state.sourceGuardMode = mode;
        return;
    }
    if (mode === 'converted') {
        const text = document.createElement('p');
        text.textContent = 'Formatted editing may convert source syntax. Restore replaces all formatted edits made since you allowed conversion.';
        const restore = document.createElement('button');
        restore.type = 'button';
        restore.className = 'button source-guard-primary';
        restore.textContent = 'Restore original Markdown';
        restore.addEventListener('click', () => {
            const original = state.sourceOnlySnapshot;
            state.sourceOnlySnapshot = null;
            state.richEditAllowed = false;
            hideSourceGuard();
            if (original !== null) setDocumentFromMarkdown(original);
            setEditFormat('markdown', { explicit: false });
        });
        guard.append(text, restore);
        state.sourceGuardMode = mode;
        return;
    }
    const title = document.createElement('strong');
    title.id = 'sourceGuardTitle';
    title.textContent = 'The formatted view can’t keep some of this document’s syntax.';
    const detail = document.createElement('p');
    detail.id = 'sourceGuardDetail';
    detail.textContent = `Editing here may remove or rewrite ${sourceOnlyDescription(found)}. Markdown keeps everything.`;
    const copy = document.createElement('div');
    copy.className = 'source-guard-copy';
    copy.append(title, detail);
    const actions = document.createElement('div');
    actions.className = 'source-guard-actions';
    const safe = document.createElement('button');
    safe.type = 'button';
    safe.className = 'button button-primary source-guard-primary';
    safe.textContent = 'Edit in Markdown';
    safe.addEventListener('click', () => {
        hideSourceGuard();
        setEditFormat('markdown', { explicit: false });
    });
    const anyway = document.createElement('button');
    anyway.type = 'button';
    anyway.className = 'button source-guard-secondary';
    anyway.textContent = 'Edit here anyway';
    anyway.addEventListener('click', () => {
        state.richEditAllowed = true;
        hideSourceGuard();
        elements.richEditor.focus();
    });
    actions.append(safe, anyway);
    guard.append(copy, actions);
    state.sourceGuardMode = mode;
    elements.richHelpButton.setAttribute('aria-expanded', 'false');
    // Not a button: this can appear while someone types, and the next space would press it.
    if (focus) guard.focus();
}

function blockRichMutation(event) {
    if (state.richEditAllowed || !sourceOnlyCount(findSourceOnlyMarkdown(state.markdown))) return false;
    if (event?.cancelable) event.preventDefault();
    if (state.sourceGuardMode !== 'warning') showSourceGuard('warning', { focus: true });
    return true;
}

// aria-disabled instead of the disabled attribute: a disabled button drops keyboard focus to <body>.
// Handlers already no-op (or announce) on an empty document.
function setActionEnabled(button, enabled) {
    if (enabled) button.removeAttribute('aria-disabled');
    else button.setAttribute('aria-disabled', 'true');
}

// innerText only separates blocks while the editor is on screen. In Markdown mode it is hidden.
function documentText() {
    const root = elements.richEditor;
    if (root.getClientRects().length) return root.innerText || '';
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let text = '';
    let block = null;
    while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.nodeName === 'BR') text += '\n';
        if (node.nodeType !== Node.TEXT_NODE) continue;
        const parent = node.parentElement.closest('p, div, li, h1, h2, h3, h4, h5, h6, td, th, pre, blockquote');
        if (block && parent !== block) text += '\n';
        text += node.data;
        block = parent;
    }
    return text;
}

function updateStats() {
    const text = documentText();
    const words = (text.trim().match(/\S+/g) || []).length;
    const characters = text.replace(/\n/g, '').length;
    elements.wordCount.textContent = `${words.toLocaleString()} ${words === 1 ? 'word' : 'words'}`;
    elements.characterCount.textContent = `${characters.toLocaleString()} ${characters === 1 ? 'character' : 'characters'}`;
    nudgeStats(words, characters);
    setActionEnabled(elements.copyButton, Boolean(state.markdown));
    setActionEnabled(elements.downloadButton, Boolean(state.markdown || state.currentFilePath));
    renderEmptyState();
    renderClearState();
    scheduleOutline();
}

let emptyShown = false;
let emptyWasEmpty = false;
let emptyEntrancePending = true;

function playEmptyEntrance() {
    if (reducedMotion.matches) return;
    const empty = elements.emptyState;
    empty.classList.remove('is-entering');
    void empty.offsetWidth;
    empty.classList.add('is-entering');
}

function renderEmptyState() {
    const isEmpty = !state.markdown && !elements.richEditor.innerText.trim();
    const show = isEmpty && !elements.richPane.classList.contains('is-focused');
    // Staggered entrance on first load and when the document becomes empty, not on every focus/blur.
    if (isEmpty && !emptyWasEmpty) emptyEntrancePending = true;
    if (!isEmpty) emptyEntrancePending = false;
    emptyWasEmpty = isEmpty;
    elements.emptyState.hidden = !show;
    if (!show) {
        elements.emptyState.classList.remove('is-entering');
    } else if (!emptyShown && emptyEntrancePending) {
        emptyEntrancePending = false;
        playEmptyEntrance();
    }
    emptyShown = show;
}

function renderDocName() {
    elements.docName.textContent = state.currentFileName + (state.recoveredDocument ? ' (recovered)' : state.currentFilePath &&
        (state.markdown !== state.lastSavedMarkdown || state.fileConflict) ? ' •' : '');
    elements.docName.hidden = !state.currentFileName;
    const compactName = document.getElementById('compactName');
    compactName.textContent = state.currentFileName;
    compactName.title = state.currentFileName;
    compactName.hidden = !state.currentFileName;
    document.title = state.currentFileName ? `${state.currentFileName} · Plainhand` : 'Plainhand';
    const savesToSource = Boolean(state.currentFilePath && state.currentFileKind === 'markdown');
    elements.downloadButton.title = platformLabel(savesToSource ? 'Save  ⌘S' : 'Save as .md  ⌘S');
    elements.downloadButton.setAttribute('aria-label', savesToSource ? 'Save file' : 'Save Markdown');
    // The Mac app has Save As in its File menu.
    elements.saveCopyButton.hidden = Boolean(window.desktopBridge) || !state.currentFileName;
}

const saveAsLabel = () => (window.desktopBridge ? 'Save As' : 'Save a copy');

/** Writing that is not in a file: an untitled page, or changes to a named one. */
function hasUnfiledWriting() {
    return Boolean(state.markdown.trim()) && (!state.currentFileName || state.markdown !== state.lastSavedMarkdown);
}

function hasUnpersistedDocument() {
    if (state.preferences.autoSave && !state.recoveryWriteFailed) return false;
    if (state.currentFileName) return state.recoveredDocument || state.markdown !== state.lastSavedMarkdown;
    return Boolean(state.markdown);
}

function renderStatusHint() {
    window.desktopBridge?.setUnsavedState?.({ needsPrompt: hasUnpersistedDocument() });
    elements.reconnectFileButton.hidden = !(state.recoveredDocument && state.recoveredSourcePath &&
        state.recoveryKind === 'markdown' && typeof state.recoveryBaseline === 'string' && window.desktopBridge?.openFile);
    let saveState = 'saved';
    let label;
    if (state.fileConflict) {
        saveState = 'warning';
        label = state.fileConflict === 'moved' ? `File moved or removed · ${saveAsLabel()} to keep it`
            : 'File changed outside Plainhand · Save to resolve';
    } else if (state.preferences.autoSave && state.recoveryWriteFailed && hasUnpersistedDocument()) {
        saveState = 'warning';
        label = 'Draft not saved · Save to keep your changes';
    } else if (state.recoveredDocument) {
        saveState = 'unsaved';
        label = state.recoveredSourcePath && window.desktopBridge
            ? 'Recovered draft · reconnect the original file or Save As'
            : `Recovered draft · ${state.currentFileName ? saveAsLabel() : 'Save'} to keep it`;
    } else if (state.currentFilePath && state.currentFileKind !== 'markdown') {
        saveState = 'unsaved';
        label = 'Imported document · save as Markdown to keep edits';
    } else if (state.currentFilePath && state.markdown !== state.lastSavedMarkdown) {
        saveState = 'unsaved';
        label = state.preferences.autoSave
            ? 'Unsaved file changes · recovery saved on this device'
            : 'Unsaved file changes';
    } else if (state.currentFilePath) {
        label = 'File saved';
    } else {
        // Browser imports have a name but no writable handle. A local draft
        // is distinct from saving changes back to the original file.
        const dirty = state.currentFileName ? state.markdown !== state.lastSavedMarkdown : hasUnpersistedDocument();
        if (dirty) {
            saveState = 'unsaved';
            label = state.preferences.autoSave
                ? 'Draft saved on this device · Save a copy to keep your file changes'
                : 'Unsaved document · Save to keep it';
        } else if (state.preferences.autoSave && state.recoveryWriteFailed) {
            // Nothing to lose, but nothing is stored either, for example after Clear all.
            saveState = 'off';
            label = 'No unsaved changes';
        } else {
            if (!state.preferences.autoSave) saveState = 'off';
            label = state.preferences.autoSave ? 'Draft saved on this device' : 'Auto-save off';
        }
    }
    // Replacing the same live-region text on each keystroke repeats the announcement.
    if (elements.hintText.textContent !== label) elements.hintText.textContent = label;
    elements.hintText.dataset.state = saveState;
}

let recoveryFailureAnnounced = false;

// Reading window.localStorage itself can throw when storage is blocked, so look it up on every use.
const storageArea = (name) => ({
    get length() { return window[name].length; },
    key: (index) => window[name].key(index),
    getItem: (key) => window[name].getItem(key),
    setItem: (key, value) => window[name].setItem(key, value),
    removeItem: (key) => window[name].removeItem(key)
});
// In a browser every tab has its own draft. The Mac app has one window and keeps its single snapshot.
const browserDrafts = !window.desktopBridge && window.PlainhandDrafts
    ? window.PlainhandDrafts.create({
        local: storageArea('localStorage'), session: storageArea('sessionStorage'), locks: navigator.locks || null, newId: newPositionId
    })
    : null;

function persistDocument() {
    if (!state.preferences.autoSave) return;
    const previouslyFailed = state.recoveryWriteFailed;
    try {
        const snapshot = {
            version: 1,
            positionId: state.positionId,
            markdown: state.markdown,
            name: state.currentFileName,
            filePath: state.currentFilePath || state.recoveredSourcePath,
            kind: state.recoveredDocument ? state.recoveryKind : state.currentFileKind,
            lastSavedMarkdown: state.recoveredDocument ? state.recoveryLastSavedMarkdown : state.lastSavedMarkdown,
            lastDiskContent: state.recoveredDocument ? state.recoveryBaseline : state.lastDiskContent
        };
        if (browserDrafts) {
            if (browserDrafts.write(snapshot).separate) announce('Also open in another tab · edits here are saved as a separate draft');
        } else {
            localStorage.setItem(STORAGE_KEYS.draftSnapshot, JSON.stringify(snapshot));
        }
        state.recoveryWriteFailed = false;
        recoveryFailureAnnounced = false;
    } catch (error) {
        state.recoveryWriteFailed = true;
        console.warn('Unable to save the document:', error);
    }
    if (previouslyFailed !== state.recoveryWriteFailed) renderStatusHint();
    // Once per failure episode, and only when there are edits the failed write leaves unprotected.
    if (state.recoveryWriteFailed && !recoveryFailureAnnounced && hasUnpersistedDocument()) {
        recoveryFailureAnnounced = true;
        announce('Draft not saved · Save to keep your changes');
    }
    if (state.recoveryWriteFailed || browserDrafts) return;
    try {
        localStorage.setItem(STORAGE_KEYS.document, state.markdown);
        localStorage.setItem(STORAGE_KEYS.documentMeta, JSON.stringify({ name: state.currentFileName }));
    } catch (error) {
        console.warn('Unable to update legacy document storage:', error);
    }
}

function cancelUndoOnEdit() {
    if (!state.justCleared) return;
    clearTimeout(undoTimer);
    state.justCleared = false;
    state.undoMarkdown = null;
    renderClearState();
}

/** An edit put a link or picture into a code block, where saving would drop its address. */
function codeGainedContent() {
    const list = (root) => Array.from(root.querySelectorAll('pre img, pre a[href]'), (node) => node.nodeName +
        (node.getAttribute('href') || node.getAttribute('data-asterism-relative-src') || node.getAttribute('src')));
    const now = list(elements.richEditor);
    if (!now.length) return false;
    const root = document.createElement('div');
    root.innerHTML = markdownToHtml(state.markdown);
    const saved = list(root);
    return now.some((item) => {
        const at = saved.indexOf(item);
        if (at >= 0) saved.splice(at, 1);
        return at < 0;
    });
}

function syncFromRich({ flash = false, replacing = false, keepEmpty = false, history = false } = {}) {
    if (!replacing && !state.richEditAllowed && sourceOnlyCount(findSourceOnlyMarkdown(state.markdown))) {
        renderRichFromMarkdown();
        showSourceGuard('warning', { focus: true });
        return;
    }
    if (!replacing && state.richEditAllowed && state.sourceOnlySnapshot === null && sourceOnlyCount(findSourceOnlyMarkdown(state.markdown))) {
        state.sourceOnlySnapshot = state.markdown;
    }
    if (!replacing && codeGainedContent()) {
        renderRichFromMarkdown();
        announce('A code block can’t hold a link or picture, so that edit was undone');
        return;
    }
    // A guarded edit passed: keep this rich session editable even if it generates source-only syntax.
    state.richEditAllowed = true;
    cancelUndoOnEdit();
    clearReplacementUndo();
    editorCarets.markdown = null; // the source text is rewritten below; its remembered offsets are stale
    if (!keepEmpty && !elements.richEditor.innerText.trim() && !elements.richEditor.querySelector('img, hr, pre, table, input[data-saved-task]') &&
        !Array.from(elements.richEditor.querySelectorAll('p[data-saved-blank]')).some(isSavedBlank)) {
        paneHistory.clear(elements.richEditor);
    }
    const previousMarkdown = state.markdown;
    if (!replacing && sourcePreservationCheckpoint?.source === previousMarkdown && sourcePreservationBlockedSource !== previousMarkdown) {
        const next = SourcePreservation.preserve(sourcePreservationCheckpoint,
            elements.richEditor, richHtmlToMarkdown, canonicalMarkdown, { history, literal: literalMarkdown });
        if (!next && state.sourceOnlySnapshot === null) {
            // Keep the exact source if the proposed Markdown cannot be matched
            // to the edited view, and require the same explicit conversion
            // consent as other source-only features.
            state.richEditAllowed = false;
            renderRichFromMarkdown();
            sourcePreservationBlockedSource = previousMarkdown;
            sourceOnlyCacheText = null;
            showSourceGuard('warning', { focus: true });
            announce('The formatted edit was not applied. Edit in Markdown or allow conversion.');
            return;
        }
        if (next) {
            sourcePreservationCheckpoint = next;
            state.markdown = next.source;
        } else {
            state.markdown = richHtmlToMarkdown();
            captureSourcePreservation();
        }
    } else {
        state.markdown = richHtmlToMarkdown();
        captureSourcePreservation();
    }
    if (state.markdown !== previousMarkdown) rotatePositionId();
    setMarkdownEditorText(state.markdown);
    renderMarkdownHighlight();
    updateStats();
    persistDocument();
    renderDocName();
    renderStatusHint();
    refreshFind();
    if (state.sourceOnlySnapshot !== null) showSourceGuard('converted');
    if (flash) {
        elements.markdownHighlight.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'cubic-bezier(.4,0,.2,1)' });
    }
}

function syncFromMarkdown() {
    state.richEditAllowed = false;
    sourcePreservationBlockedSource = null;
    state.sourceOnlySnapshot = null;
    hideSourceGuard();
    cancelUndoOnEdit();
    if (!state.programmaticReplace) clearReplacementUndo();
    editorCarets.rich = null; // the rich pane is rebuilt below; its remembered range is stale
    const previousMarkdown = state.markdown;
    state.markdown = getMarkdownEditorText();
    if (state.markdown !== previousMarkdown) rotatePositionId();
    if (!state.markdown) elements.markdownEditor.textContent = '';
    renderMarkdownHighlight();
    renderRichFromMarkdown({ reuse: true });
    updateStats();
    persistDocument();
    renderDocName();
    renderStatusHint();
    refreshFind();
}

function setDocumentFromMarkdown(markdown, { persist = true } = {}) {
    state.richEditAllowed = false;
    sourcePreservationBlockedSource = null;
    state.sourceOnlySnapshot = null;
    hideSourceGuard();
    state.markdown = String(markdown || '').replace(/\r\n?/g, '\n');
    rotatePositionId();
    setMarkdownEditorText(state.markdown);
    renderMarkdownHighlight();
    renderRichFromMarkdown();
    updateStats();
    if (persist) persistDocument();
    closeReader();
    renderDocName();
    renderStatusHint();
    refreshFind();
    refreshOutline();
}

function bodyHtmlFromDocument(html) {
    const parsed = new DOMParser().parseFromString(String(html || ''), 'text/html');
    return parsed.body ? parsed.body.innerHTML : String(html || '');
}

function setDocumentFromHtml(html) {
    state.richEditAllowed = false;
    sourcePreservationBlockedSource = null;
    state.sourceOnlySnapshot = null;
    hideSourceGuard();
    paneHistory.rebuild(elements.richEditor, () => { elements.richEditor.innerHTML = sanitizeHtml(bodyHtmlFromDocument(html), { preserveStyles: true }); });
    syncFromRich({ flash: true, replacing: true });
    closeReader();
    refreshOutline();
}

function setDocumentFromText(text) {
    state.richEditAllowed = false;
    sourcePreservationBlockedSource = null;
    state.sourceOnlySnapshot = null;
    hideSourceGuard();
    paneHistory.rebuild(elements.richEditor, () => { elements.richEditor.textContent = String(text || ''); });
    syncFromRich({ flash: true, replacing: true });
    closeReader();
    refreshOutline();
}

// The setting definitions are the single source of valid appearance and palette values.
function settingValues(key) {
    return SETTING_DEFINITIONS.find((definition) => definition.key === key)?.values || [];
}

function normalizePreferences(candidate = {}) {
    const appearance = settingValues('appearance').includes(candidate.appearance) ? candidate.appearance : DEFAULT_PREFERENCES.appearance;
    const lightTheme = settingValues('lightTheme').includes(candidate.lightTheme) ? candidate.lightTheme : DEFAULT_PREFERENCES.lightTheme;
    const legacyDark = candidate.darkTheme === 'default' ? 'onyx' : candidate.darkTheme;
    const darkTheme = settingValues('darkTheme').includes(legacyDark) ? legacyDark : DEFAULT_PREFERENCES.darkTheme;
    const flavor = String(candidate.flavor || '').toLowerCase() === 'commonmark' ? 'CommonMark' : 'GFM';
    const readerWidth = ['60', '72', 'Full'].includes(String(candidate.readerWidth)) ? String(candidate.readerWidth) : DEFAULT_PREFERENCES.readerWidth;
    const textSize = ['14', '16', '18'].includes(String(candidate.textSize)) ? String(candidate.textSize) : DEFAULT_PREFERENCES.textSize;
    return {
        appearance,
        lightTheme,
        darkTheme,
        flavor,
        readerWidth,
        smartQuotes: typeof candidate.smartQuotes === 'boolean' ? candidate.smartQuotes : DEFAULT_PREFERENCES.smartQuotes,
        textSize,
        typeface: settingValues('typeface').includes(candidate.typeface) ? candidate.typeface : DEFAULT_PREFERENCES.typeface,
        lineSpacing: settingValues('lineSpacing').includes(String(candidate.lineSpacing)) ? String(candidate.lineSpacing) : DEFAULT_PREFERENCES.lineSpacing,
        margins: settingValues('margins').includes(candidate.margins) ? candidate.margins : DEFAULT_PREFERENCES.margins,
        printHeaderFooter: typeof candidate.printHeaderFooter === 'boolean' ? candidate.printHeaderFooter : DEFAULT_PREFERENCES.printHeaderFooter,
        autoSave: typeof candidate.autoSave === 'boolean' ? candidate.autoSave : DEFAULT_PREFERENCES.autoSave,
        outlineHidden: typeof candidate.outlineHidden === 'boolean' ? candidate.outlineHidden : DEFAULT_PREFERENCES.outlineHidden,
        editorFormat: candidate.editorFormat === 'markdown' ? 'markdown' : 'rich'
    };
}

function migrateOldPreferences(old = {}) {
    const themeMap = { system: 'auto', auto: 'auto', light: 'light', dark: 'dark', black: 'dark' };
    const maxWidth = Number(old.contentMaxWidth);
    const readerWidth = maxWidth >= 1100 ? 'Full' : (maxWidth && maxWidth <= 700 ? '60' : '72');
    const size = Number(old.contentFontSize || 16);
    const textSize = String([14, 16, 18].reduce((best, value) => Math.abs(value - size) < Math.abs(best - size) ? value : best, 16));
    return normalizePreferences({
        appearance: themeMap[old.themeMode || old.theme] || 'auto',
        flavor: String(old.markdownFlavor || 'gfm').toLowerCase() === 'gfm' ? 'GFM' : 'CommonMark',
        readerWidth,
        smartQuotes: typeof old.smartQuotes === 'boolean' ? old.smartQuotes : true,
        textSize,
        autoSave: typeof old.autoSave === 'boolean' ? old.autoSave : true
    });
}

function readJsonStorage(keys) {
    for (const key of keys) {
        try {
            const raw = localStorage.getItem(key);
            if (raw) return JSON.parse(raw);
        } catch (error) {
            console.warn(`Unable to read ${key}:`, error);
        }
    }
    return null;
}

function loadPreferences() {
    const current = readJsonStorage([STORAGE_KEYS.preferences]);
    if (current) {
        state.preferences = normalizePreferences(current);
        return;
    }
    const old = readJsonStorage([STORAGE_KEYS.oldSettings, STORAGE_KEYS.legacySettings]);
    state.preferences = old ? migrateOldPreferences(old) : { ...DEFAULT_PREFERENCES };
    savePreferences();
}

function loadDocument({ migrate = true } = {}) {
    try {
        const current = localStorage.getItem(STORAGE_KEYS.document);
        if (current !== null) return current;
    } catch (error) {
        console.warn('Unable to read the current document:', error);
    }

    const old = readJsonStorage([STORAGE_KEYS.oldContent, STORAGE_KEYS.legacyContent]);
    if (!old) return '';
    let migrated = '';
    if (old.mode !== 'rtToMd' && typeof old.markdown === 'string') migrated = old.markdown;
    if ((old.mode === 'rtToMd' || !migrated) && old.richText && turndownService) {
        migrated = turndownService.turndown(sanitizeHtml(old.richText, { preserveStyles: true })).trim();
    }
    if (!migrated && typeof old.markdown === 'string') migrated = old.markdown;
    if (migrate && state.preferences.autoSave) {
        try {
            localStorage.setItem(STORAGE_KEYS.document, migrated);
        } catch (error) {
            console.warn('Unable to migrate the saved document:', error);
        }
    }
    return migrated;
}

function savePreferences() {
    try {
        localStorage.setItem(STORAGE_KEYS.preferences, JSON.stringify(state.preferences));
    } catch (error) {
        console.warn('Unable to save preferences:', error);
    }
}

// Transient display state, never saved: a hover/focus preview of one palette, and (only under Auto, only while
// Settings is open) the family the person just picked, so the chosen palette shows even if the system disagrees.
let themePreview = null;
let familyOverride = null;

function systemMode() {
    return systemTheme.matches ? 'dark' : 'light';
}

function resolvedTheme() {
    if (themePreview) return themePreview.mode;
    if (state.preferences.appearance === 'auto') return familyOverride || systemMode();
    return state.preferences.appearance;
}

function paletteFor(mode, value) {
    return `${mode}-${value}`;
}

// Show a palette over the document at once: no persistence, no reveal, no re-render of the text.
function previewTheme(key, value) {
    const mode = key === 'darkTheme' ? 'dark' : 'light';
    const palette = paletteFor(mode, value);
    const hadPreview = themePreview;
    themePreview = null;
    const savedMode = resolvedTheme();
    if (palette === paletteFor(savedMode, state.preferences[savedMode === 'dark' ? 'darkTheme' : 'lightTheme'])) {
        if (hadPreview) applyTheme(); // pointing back at the saved palette: show it again
        return;
    }
    themePreview = { mode, palette };
    themeCommitToken += 1; // cancels any reveal commit still queued
    document.documentElement.dataset.mode = mode;
    elements.app.dataset.mode = mode;
    document.documentElement.dataset.palette = palette;
    elements.app.dataset.palette = palette;
    applyHighlightTheme();
}

function clearThemePreview() {
    if (!themePreview) return;
    themePreview = null;
    applyTheme();
}

// Settings swatch click: switch to that palette's family (manual modes) or keep Auto and show it until close.
function chooseThemeFromSettings(key, value) {
    const family = key === 'darkTheme' ? 'dark' : key === 'lightTheme' ? 'light' : null;
    if (!family) clearThemePreview(); // a non-theme control never commits a lingering swatch preview
    themePreview = null; // the preview already painted this palette; applyTheme then sees no change to animate
    if (family) {
        if (state.preferences.appearance === 'auto') familyOverride = family === systemMode() ? null : family;
        else state.preferences.appearance = family; // saved by the setPreference below
    }
    setPreference(key, value);
}

function applyTheme({ animate = false } = {}) {
    themePreview = null;
    const mode = resolvedTheme();
    const palette = paletteFor(mode, state.preferences[mode === 'dark' ? 'darkTheme' : 'lightTheme']);
    const changed = document.documentElement.dataset.mode !== mode || document.documentElement.dataset.palette !== palette;
    const label = { light: 'Light', dark: 'Dark', auto: 'Auto (match system)' }[state.preferences.appearance];
    elements.themeButton.dataset.appearance = state.preferences.appearance;
    elements.themeButton.title = `Appearance: ${label}. Click to change`;
    elements.themeButton.setAttribute('aria-label', `Appearance: ${label}`);
    // A reveal commits asynchronously; a newer theme choice invalidates any commit still queued.
    const token = ++themeCommitToken;
    const commit = () => {
        if (token !== themeCommitToken) return;
        document.documentElement.dataset.mode = mode;
        elements.app.dataset.mode = mode;
        document.documentElement.dataset.palette = palette;
        elements.app.dataset.palette = palette;
        applyHighlightTheme();
    };
    if (animate && changed && canRevealTheme()) {
        revealTheme(commit);
        return;
    }
    if (animate && changed) animateThemeChange();
    commit();
}

function applyTextSize() {
    elements.app.style.setProperty('--document-text-size', `${state.preferences.textSize}px`);
}

function setPreference(key, value) {
    state.preferences[key] = value;
    if (key === 'appearance') familyOverride = null;
    savePreferences();
    if (['appearance', 'lightTheme', 'darkTheme'].includes(key)) applyTheme({ animate: true });
    if (key === 'textSize') applyTextSize();
    if (['typeface', 'lineSpacing', 'margins'].includes(key)) window.PlainAppearance?.applyTypography?.();
    if (key === 'flavor') {
        configureConverters();
        renderRichFromMarkdown();
        updateStats();
    }
    if (key === 'autoSave') {
        persistDocument();
        renderStatusHint();
    }
    if (key === 'readerWidth') elements.editView.dataset.width = state.preferences.readerWidth;
    if (state.view === 'reader' && ['readerWidth', 'smartQuotes', 'flavor'].includes(key)) renderReader();
    if (key === 'flavor' || key === 'smartQuotes') refreshFind({ reset: true });
    renderSettingsRows();
}

function renderSettingsRows() {
    elements.settingsRows.replaceChildren();
    // Pressing anything other than a swatch (some browsers never blur a clicked button) drops a lingering
    // preview. Only the preview: an Auto family override is left alone.
    elements.settingsOverlay.onpointerdown = (event) => {
        if (!event.target.closest?.('.setting-option[data-setting-key$="Theme"]')) clearThemePreview();
    };
    SETTING_DEFINITIONS.forEach((definition) => {
        const row = document.createElement('div');
        row.className = 'setting-row';
        const name = document.createElement('span');
        name.textContent = definition.name;
        const options = document.createElement('span');
        options.className = 'setting-options';
        options.setAttribute('role', 'group');
        options.setAttribute('aria-label', definition.name);

        definition.values.forEach((value, index) => {
            const option = document.createElement('button');
            option.className = 'setting-option';
            option.textContent = definition.labels ? definition.labels[index] : String(value);
            option.dataset.settingKey = definition.key;
            option.dataset.settingValue = String(value);
            if (definition.action) {
                // One-shot commands (Focus mode, PDF): close Settings first, then run the module action.
                option.type = 'button';
                option.addEventListener('click', () => {
                    closeSettings();
                    window.PlainAppearance?.[definition.action]?.();
                });
                options.appendChild(option);
                return;
            }
            option.classList.toggle('is-active', state.preferences[definition.key] === value);
            option.setAttribute('aria-pressed', String(state.preferences[definition.key] === value));
            option.addEventListener('click', () => {
                const restoreFocus = state.settingsOpen;
                chooseThemeFromSettings(definition.key, value);
                if (restoreFocus) {
                    const selected = [...elements.settingsRows.querySelectorAll('.setting-option')]
                        .find((button) => button.dataset.settingKey === definition.key && button.dataset.settingValue === String(value));
                    selected?.focus();
                }
            });
            if (definition.key === 'lightTheme' || definition.key === 'darkTheme') {
                const preview = () => previewTheme(definition.key, value);
                // Touch taps go straight to click; hover previews are for pointers and keyboard focus.
                option.addEventListener('pointerenter', (event) => { if (event.pointerType !== 'touch') preview(); });
                option.addEventListener('focus', preview);
                option.addEventListener('pointerleave', () => {
                    clearThemePreview();
                    const focused = document.activeElement;
                    if (focused !== option && focused?.matches?.('.setting-option[data-setting-key$="Theme"]:focus-visible')) {
                        previewTheme(focused.dataset.settingKey, focused.dataset.settingValue);
                    }
                });
                option.addEventListener('blur', clearThemePreview);
            }
            options.appendChild(option);
        });

        row.append(name, options);
        elements.settingsRows.appendChild(row);
    });
}

function openSettings() {
    closeOutlineDrawer({ restore: false });
    state.settingsOpen = true;
    state.lastFocusedElement = document.activeElement;
    renderSettingsRows();
    renderSavedDrafts({ fresh: true });
    elements.settingsOverlay.getAnimations?.().forEach((animation) => animation.cancel());
    elements.settingsOverlay.classList.remove('is-closing');
    elements.settingsOverlay.hidden = false;
    requestAnimationFrame(() => elements.settingsRows.querySelector('.setting-option.is-active')?.focus());
}

function closeSettings() {
    if (!state.settingsOpen) return;
    closeClearConfirm({ restore: false });
    state.settingsOpen = false;
    if (themePreview || familyOverride) {
        // Back to the saved appearance. A bare preview just snaps back; leaving an Auto family override
        // (system mode returns) reveals from the theme button.
        const reveal = Boolean(familyOverride);
        familyOverride = null;
        if (reveal) themeRevealPoint = null;
        applyTheme({ animate: reveal });
    }
    const overlay = elements.settingsOverlay;
    const panel = overlay.querySelector('.settings-panel');
    overlay.classList.add('is-closing');
    if (reducedMotion.matches || !overlay.animate) {
        overlay.hidden = true;
    } else {
        panel?.animate([
            { transform: 'translateX(0)' },
            { transform: 'translateX(16px)' }
        ], { duration: 160, easing: MOTION_EASE });
        overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: MOTION_EASE, fill: 'forwards' });
        setTimeout(() => {
            if (state.settingsOpen) return;
            overlay.hidden = true;
            overlay.getAnimations().forEach((animation) => animation.cancel());
        }, 140);
    }
    state.lastFocusedElement?.focus?.();
}

function toggleSettings() {
    if (state.settingsOpen) closeSettings();
    else openSettings();
}

function smartenText(text) {
    return String(text)
        .replace(/(^|[\s([{—-])"/g, '$1“')
        .replace(/"/g, '”')
        .replace(/(^|[\s([{—-])'/g, '$1‘')
        .replace(/'/g, '’');
}

function applySmartQuotes(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
            if (node.parentElement?.closest('code, pre')) return NodeFilter.FILTER_REJECT;
            const link = node.parentElement?.closest('a');
            if (link && /^(?:[a-z][a-z\d+.-]*:|www\.)/i.test(link.textContent.trim())) return NodeFilter.FILTER_REJECT;
            return NodeFilter.FILTER_ACCEPT;
        }
    });
    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);
    textNodes.forEach((node) => { node.nodeValue = smartenText(node.nodeValue); });
}

function addReaderHeadingAnchors() {
    const counts = new Map();
    elements.readerContent.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((heading) => {
        const slug = heading.textContent.toLowerCase().trim()
            .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '')
            .replace(/\s/g, '-') || 'section';
        const count = counts.get(slug) || 0;
        counts.set(slug, count + 1);
        heading.id = count ? `${slug}-${count}` : slug;
    });
}

function renderReader() {
    if (!state.markdown) {
        elements.readerContent.innerHTML = '<p class="empty-reader">Nothing to read yet.</p>';
        window.PlainNavigation?.decorate?.(elements.readerContent); // drops Back history and hides Back
    } else {
        elements.readerContent.innerHTML = markdownToHtml(window.PlainNavigation?.prepare?.(state.markdown) ?? state.markdown);
        addReaderHeadingAnchors();
        window.PlainNavigation?.decorate?.(elements.readerContent);
        hydrateLocalImages(elements.readerContent);
        if (state.preferences.smartQuotes) applySmartQuotes(elements.readerContent);
        highlightCode(elements.readerContent);
    }
    elements.readerContent.classList.toggle('is-width-60', state.preferences.readerWidth === '60');
    elements.readerContent.classList.toggle('is-width-full', state.preferences.readerWidth === 'Full');
    scheduleOutlineActive();
}

function activeFormat() {
    const format = state.tempFormat || state.preferences.editorFormat;
    return format === 'markdown' ? 'markdown' : 'rich';
}

function activeEditorElement() {
    return activeFormat() === 'markdown' ? elements.markdownEditor : elements.richEditor;
}

function scrollFraction(node) {
    const range = node.scrollHeight - node.clientHeight;
    return range > 0 ? node.scrollTop / range : 0;
}

function applyScrollFraction(node, fraction) {
    const range = node.scrollHeight - node.clientHeight;
    node.scrollTop = range > 0 ? Math.round(range * Math.min(1, Math.max(0, fraction))) : 0;
    if (node === elements.markdownEditor) syncMarkdownScroll();
}

// Reader resume: a per-document id plus a content-free scroll location, valid only while the id still matches.
let readingSaveTimer = 0;
let readingRestorePending = false;
function newPositionId() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Any new, cleared, restored or edited document gets a new id; a mismatch orphans the old location.
function rotatePositionId() {
    state.positionId = newPositionId();
    clearTimeout(readingSaveTimer);
}

function readerPositionSnapshot() {
    const view = elements.readerView;
    const blocks = elements.readerContent.children;
    if (!blocks.length) return null;
    const range = view.scrollHeight - view.clientHeight;
    if (view.scrollTop <= 1) return { index: 0, count: blocks.length, offset: 0, fraction: 0 };
    const top = view.getBoundingClientRect().top;
    let low = 0;
    let high = blocks.length - 1;
    if (elements.readerContent.querySelector('.section-collapsed')) { // hidden blocks break the bisection
        const shown = Array.from(blocks).findIndex((block) => !block.classList.contains('section-collapsed') && block.getBoundingClientRect().bottom > top + 1);
        low = Math.max(0, shown);
        high = low;
    }
    while (low < high) { // first block that still reaches into the viewport
        const mid = (low + high) >> 1;
        if (blocks[mid].getBoundingClientRect().bottom > top + 1) high = mid;
        else low = mid + 1;
    }
    const rect = blocks[low].getBoundingClientRect();
    return {
        index: low,
        count: blocks.length,
        offset: Math.max(0, Math.min(Math.round(top - rect.top), Math.round(rect.height))),
        fraction: range > 0 ? Math.min(1, view.scrollTop / range) : 0
    };
}

function flushReadingPosition({ force = false } = {}) {
    clearTimeout(readingSaveTimer);
    if (readingRestorePending || state.view !== 'reader' || elements.readerView.hidden || (document.hidden && !force) ||
        !state.markdown || !state.positionId || !state.preferences.autoSave || state.recoveryWriteFailed) return;
    const position = readerPositionSnapshot();
    if (!position) return;
    try {
        const saved = { version: 1, positionId: state.positionId, ...position };
        if (browserDrafts) browserDrafts.savePosition(saved);
        else localStorage.setItem(STORAGE_KEYS.readingPosition, JSON.stringify(saved));
    } catch (error) { /* resume is optional */ }
}

function scheduleReadingSave() {
    if (readingRestorePending) return;
    clearTimeout(readingSaveTimer);
    readingSaveTimer = setTimeout(flushReadingPosition, 500);
}

function restoreReadingPosition(saved) {
    const view = elements.readerView;
    const cancel = () => { readingRestorePending = false; };
    readingRestorePending = true;
    ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((type) => {
        window.addEventListener(type, cancel, { once: true, passive: true });
    });
    const apply = () => {
        const pending = readingRestorePending;
        readingRestorePending = false;
        if (!pending || state.view !== 'reader' || state.positionId !== saved.positionId || view.scrollTop > 2) return;
        const blocks = elements.readerContent.children;
        if (saved.index === 0 && saved.offset === 0 && saved.fraction === 0) return;
        if (blocks.length === saved.count && blocks[saved.index]) {
            const target = view.scrollTop + blocks[saved.index].getBoundingClientRect().top - view.getBoundingClientRect().top + saved.offset;
            view.scrollTop = Math.max(0, Math.min(Math.round(target), view.scrollHeight - view.clientHeight));
        } else {
            applyScrollFraction(view, saved.fraction);
        }
    };
    Promise.resolve(document.fonts?.ready).catch(() => {}).then(() => requestAnimationFrame(apply));
}

function setupReadingPosition(saved) {
    elements.readerView.addEventListener('scroll', scheduleReadingSave, { passive: true });
    window.addEventListener('pagehide', () => flushReadingPosition({ force: true }));
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flushReadingPosition({ force: true });
    });
    if (!saved || state.view !== 'reader') return;
    restoreReadingPosition(saved);
}

const editorCarets = { rich: null, markdown: null };

// A new or cleared document must not inherit the previous caret, selection, temporary format or scroll.
function resetEditorViewState() {
    editorCarets.rich = null;
    editorCarets.markdown = null;
    state.tempFormat = null;
    renderFormat();
    [elements.readerView, elements.richEditor, elements.markdownEditor].forEach((node) => { node.scrollTop = 0; });
    syncMarkdownScroll();
}

function rememberCaret(format) {
    if (format === 'markdown') {
        const selection = window.getSelection();
        if (selection?.rangeCount && elements.markdownEditor.contains(selection.anchorNode) &&
            elements.markdownEditor.contains(selection.focusNode)) {
            editorCarets.markdown = markdownSelectionOffsets();
        }
        return;
    }
    const selection = window.getSelection();
    if (selection?.rangeCount && elements.richEditor.contains(selection.anchorNode)) {
        editorCarets.rich = selection.getRangeAt(0).cloneRange();
    }
}

function focusActiveEditor() {
    const format = activeFormat();
    if (format === 'markdown') {
        elements.markdownEditor.focus({ preventScroll: true });
        const caret = editorCarets.markdown;
        if (caret) {
            const length = getMarkdownEditorText().length;
            setMarkdownSelection(Math.min(caret.start, length), Math.min(caret.end, length));
        }
        syncMarkdownScroll();
        return;
    }
    elements.richEditor.focus({ preventScroll: true });
    const range = editorCarets.rich;
    if (range && range.startContainer.isConnected && range.endContainer.isConnected && elements.richEditor.contains(range.startContainer)) {
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
    }
}

function renderFormat() {
    const format = activeFormat();
    const target = format === 'markdown' ? 'Rich text' : 'Markdown';
    elements.editView.dataset.format = format;
    elements.editView.dataset.width = state.preferences.readerWidth;
    elements.richPane.hidden = format !== 'rich';
    elements.markdownPane.hidden = format !== 'markdown';
    if (elements.toggleFormatButton) {
        elements.toggleFormatButton.title = `Switch to ${target} (${platformLabel(IS_MAC ? '⌘⇧E' : 'Ctrl+Shift+E')})`;
        elements.toggleFormatButton.setAttribute('aria-checked', String(format === 'markdown'));
    }
}

// Switch the one visible editor. Both stay mounted and in sync, so nothing is reserialized here.
function setEditFormat(format, { focus = true, explicit = true } = {}) {
    window.PlainRichFormat?.closeMenu({ restore: false });
    const next = format === 'markdown' ? 'markdown' : 'rich';
    const previous = activeFormat();
    if (next === previous) {
        renderFormat();
        if (focus && state.view === 'edit') focusActiveEditor();
        return;
    }
    const previousEditor = activeEditorElement();
    const hadFocus = document.activeElement === previousEditor;
    const fraction = scrollFraction(previousEditor);
    rememberCaret(previous);
    if (previous === 'markdown') {
        if (state.replaceOpen) {
            state.replaceOpen = false;
            elements.replaceMain.hidden = true;
        }
        clearReplacementUndo();
    }
    if (explicit) {
        state.preferences.editorFormat = next;
        state.tempFormat = null;
        savePreferences();
    } else {
        // Temporary reveal (guards, Replace): the remembered preference is untouched.
        state.tempFormat = next;
    }
    renderFormat();
    if (state.view === 'edit') {
        applyScrollFraction(activeEditorElement(), fraction);
        if (focus || hadFocus) focusActiveEditor();
        syncMarkdownScroll();
    }
    updateScrolledChrome();
    refreshFind({ reset: true });
    renderStatusHint();
    scheduleOutlineActive();
}

function toggleFormat() {
    if (state.view !== 'edit') return;
    setEditFormat(activeFormat() === 'markdown' ? 'rich' : 'markdown');
}

function openReader() {
    window.PlainRichFormat?.closeMenu({ restore: false });
    closeOutlineDrawer({ restore: false });
    closeSettings();
    const fromEdit = state.view === 'edit';
    const editor = activeEditorElement();
    const fraction = fromEdit ? scrollFraction(editor) : 0;
    const hadFocus = fromEdit && elements.editView.contains(document.activeElement);
    if (fromEdit) rememberCaret(activeFormat());
    // Reader offsets are rendered text, not source: replace must not stay armed here. Find stays open.
    if (state.replaceOpen) {
        state.replaceOpen = false;
        elements.replaceMain.hidden = true;
    }
    clearReplacementUndo();
    state.view = 'reader';
    renderReader();
    elements.editView.hidden = true;
    elements.readerView.hidden = false;
    if (fromEdit) applyScrollFraction(elements.readerView, fraction);
    if (hadFocus) elements.viewReadButton.focus({ preventScroll: true });
    softEnter(elements.readerView, { duration: 420, rise: 12 });
    renderViewSwitch();
    refreshFind({ reset: true });
}

function renderViewSwitch() {
    const reading = state.view === 'reader';
    elements.viewEditButton.classList.toggle('is-active', !reading);
    elements.viewReadButton.classList.toggle('is-active', reading);
    elements.viewEditButton.setAttribute('aria-pressed', String(!reading));
    elements.viewReadButton.setAttribute('aria-pressed', String(reading));
    elements.viewEditButton.parentElement?.classList.toggle('is-reading', reading);
    updateScrolledChrome();
    scheduleOutlineActive();
}

function closeReader({ focus = false, save = false } = {}) {
    if (state.view !== 'reader') return;
    if (save) flushReadingPosition(); // only for the user leaving Reader, never after a document swap
    closeOutlineDrawer({ restore: false });
    const fraction = scrollFraction(elements.readerView);
    const hadFocus = focus || elements.readerView.contains(document.activeElement) || document.activeElement === elements.viewReadButton;
    state.view = 'edit';
    elements.readerView.hidden = true;
    elements.editView.hidden = false;
    renderFormat();
    applyScrollFraction(activeEditorElement(), fraction);
    if (hadFocus) focusActiveEditor();
    softEnter(elements.editView, { duration: 320, rise: 0 });
    renderViewSwitch();
    refreshFind({ reset: true });
}

function toggleReader() {
    if (state.view === 'reader') closeReader({ focus: true, save: true });
    else openReader();
}

function clearFindHighlights() {
    window.CSS?.highlights?.delete('plainhand-find');
    window.CSS?.highlights?.delete('plainhand-find-active');
}

function clearReplacementUndo() {
    state.replacementUndoMarkdown = null;
    state.replacementRedoMarkdown = null;
    state.replacementNativeUndo = false;
    elements.replaceUndo.hidden = true;
}

function findTarget() {
    if (state.view === 'reader') return 'reader';
    return activeFormat();
}

function findRoot(target) {
    if (target === 'reader') return elements.readerContent;
    if (target === 'markdown') return elements.markdownHighlight;
    return elements.richEditor;
}

function createFindRangeMapper(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let position = 0;
    while (walker.nextNode()) {
        const node = walker.currentNode;
        const length = node.nodeValue.length;
        if (!length) continue;
        nodes.push({ node, start: position, end: position + length });
        position += length;
    }

    function pointAt(offset) {
        let low = 0;
        let high = nodes.length - 1;
        while (low <= high) {
            const mid = (low + high) >> 1;
            const item = nodes[mid];
            if (offset < item.start) high = mid - 1;
            else if (offset > item.end) low = mid + 1;
            else return { node: item.node, offset: offset - item.start };
        }
        return null;
    }

    return (start, end) => {
        const first = pointAt(start);
        const last = pointAt(end);
        if (!first || !last) return null;
        const range = document.createRange();
        range.setStart(first.node, first.offset);
        range.setEnd(last.node, last.offset);
        return range;
    };
}

function matchOffsets(text, query) {
    if (!query) return [];
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const expression = new RegExp(escaped, 'gi');
    const matches = [];
    for (const match of text.matchAll(expression)) {
        matches.push({ start: match.index, end: match.index + match[0].length });
    }
    return matches;
}

function scrollToFindMatch() {
    const match = state.findMatches[state.findIndex];
    const range = match && state.findRangeAt?.(match.start, match.end);
    if (!range) return;
    const target = findTarget();
    if (target === 'reader') window.PlainNavigation?.reveal?.(range.startContainer);
    const scroller = target === 'reader' ? elements.readerView
        : target === 'markdown' ? elements.markdownEditor : elements.richEditor;
    const rect = range.getBoundingClientRect();
    const viewport = scroller.getBoundingClientRect();
    if (rect.top < viewport.top + 24 || rect.bottom > viewport.bottom - 24) {
        scroller.scrollTop += rect.top - viewport.top - viewport.height / 3;
    }
}

const MAX_VISIBLE_FIND_HIGHLIGHTS = 300;

function paintFind({ scroll = false } = {}) {
    clearFindHighlights();
    const target = findTarget();
    elements.findScope.textContent = { reader: 'Read', rich: 'Formatted', markdown: 'Markdown' }[target];
    elements.findCount.textContent = !state.findQuery ? ''
        : state.findMatches.length ? `${state.findIndex + 1} of ${state.findMatches.length}` : 'No matches';
    elements.findPrevious.disabled = !state.findMatches.length;
    elements.findNext.disabled = !state.findMatches.length;
    elements.replaceOne.disabled = !state.replaceOpen || !state.findMatches.length;
    elements.replaceAll.disabled = !state.replaceOpen || !state.findMatches.length;

    if (window.CSS?.highlights && window.Highlight) {
        const first = Math.max(0, state.findIndex - MAX_VISIBLE_FIND_HIGHLIGHTS / 2);
        const visible = state.findMatches.slice(first, first + MAX_VISIBLE_FIND_HIGHLIGHTS);
        const all = visible.map((match) => state.findRangeAt?.(match.start, match.end)).filter(Boolean);
        if (all.length) window.CSS.highlights.set('plainhand-find', new window.Highlight(...all));
        const activeMatch = state.findMatches[state.findIndex];
        const active = activeMatch && state.findRangeAt?.(activeMatch.start, activeMatch.end);
        if (active) window.CSS.highlights.set('plainhand-find-active', new window.Highlight(active));
    }
    if (scroll) scrollToFindMatch();
}

function refreshFind({ reset = false, scroll = false } = {}) {
    if (!state.findOpen) return;
    const target = findTarget();
    const root = findRoot(target);
    const text = target === 'markdown' ? state.markdown : root.textContent || '';
    state.findMatches = matchOffsets(text, state.findQuery);
    state.findRangeAt = createFindRangeMapper(root);
    if (reset) state.findIndex = state.findMatches.length ? 0 : -1;
    else if (state.findIndex >= state.findMatches.length) state.findIndex = state.findMatches.length - 1;
    else if (state.findIndex < 0 && state.findMatches.length) state.findIndex = 0;
    paintFind({ scroll });
}

function openFind({ replace = false } = {}) {
    closeOutlineDrawer({ restore: false });
    if (replace && state.view === 'reader') closeReader();
    if (replace && activeFormat() !== 'markdown') setEditFormat('markdown', { focus: false, explicit: false });
    const selected = window.getSelection()?.toString() || '';
    if (!state.findOpen && selected && selected.length <= 100 && !selected.includes('\n')) {
        elements.findInput.value = selected;
    }
    state.findOpen = true;
    state.replaceOpen = replace;
    state.findQuery = elements.findInput.value;
    elements.findBar.hidden = false;
    elements.replaceMain.hidden = !replace;
    refreshFind({ reset: true, scroll: true });
    requestAnimationFrame(() => {
        elements.findInput.focus();
        elements.findInput.select();
    });
}

function closeFind() {
    if (!state.findOpen) return;
    state.findOpen = false;
    state.replaceOpen = false;
    state.findMatches = [];
    state.findIndex = -1;
    state.findRangeAt = null;
    elements.findBar.hidden = true;
    clearFindHighlights();
    if (state.view === 'reader') elements.viewReadButton.focus();
    else focusActiveEditor();
}

function moveFind(direction) {
    if (!state.findOpen) {
        openFind();
        return;
    }
    if (!state.findMatches.length) return;
    state.findIndex = (state.findIndex + direction + state.findMatches.length) % state.findMatches.length;
    paintFind({ scroll: true });
}

function replaceMarkdown(nextMarkdown, message) {
    if (nextMarkdown === state.markdown) return;
    state.replacementUndoMarkdown = state.markdown;
    state.replacementRedoMarkdown = null;
    elements.replaceUndo.hidden = false;
    if (activeFormat() !== 'markdown') setEditFormat('markdown', { focus: false, explicit: false });
    const editor = elements.markdownEditor;
    editor.focus();
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(editor);
    selection.removeAllRanges();
    selection.addRange(range);
    state.programmaticReplace = true;
    let nativeUndo = document.execCommand('insertText', false, nextMarkdown);
    state.programmaticReplace = false;
    // Native insertText can add div/br newline artifacts; the source must equal the requested string.
    // When it does not, restore the exact value and fall back to the custom snapshot undo.
    if (!nativeUndo || state.markdown !== nextMarkdown) {
        nativeUndo = false;
        setDocumentFromMarkdown(nextMarkdown);
    }
    state.replacementNativeUndo = nativeUndo;
    refreshFind();
    announce(message);
}

function replaceOneMatch() {
    const match = state.findMatches[state.findIndex];
    if (!state.replaceOpen || !match || findTarget() !== 'markdown') return;
    const replacement = elements.replaceInput.value;
    replaceMarkdown(
        state.markdown.slice(0, match.start) + replacement + state.markdown.slice(match.end),
        'Replaced one match'
    );
}

function replaceAllMatches() {
    if (!state.replaceOpen || !state.findMatches.length || findTarget() !== 'markdown') return;
    let updated = state.markdown;
    const replacement = elements.replaceInput.value;
    for (const match of [...state.findMatches].reverse()) {
        updated = updated.slice(0, match.start) + replacement + updated.slice(match.end);
    }
    replaceMarkdown(updated, `Replaced ${state.findMatches.length} matches`);
}

function undoReplacement() {
    if (state.replacementUndoMarkdown === null || state.view === 'reader') return;
    if (state.replacementNativeUndo) {
        const previous = state.replacementUndoMarkdown;
        if (activeFormat() !== 'markdown') setEditFormat('markdown', { focus: false, explicit: false });
        elements.markdownEditor.focus();
        document.execCommand('undo');
        if (state.markdown !== previous) setDocumentFromMarkdown(previous);
        clearReplacementUndo();
        announce('Replacement undone');
        return;
    }
    state.replacementRedoMarkdown = state.markdown;
    const previous = state.replacementUndoMarkdown;
    state.replacementUndoMarkdown = null;
    elements.replaceUndo.hidden = true;
    setDocumentFromMarkdown(previous);
    announce('Replacement undone');
}

function redoReplacement() {
    if (state.replacementRedoMarkdown === null || state.view === 'reader') return;
    state.replacementUndoMarkdown = state.markdown;
    const next = state.replacementRedoMarkdown;
    state.replacementRedoMarkdown = null;
    elements.replaceUndo.hidden = false;
    setDocumentFromMarkdown(next);
    announce('Replacement redone');
}

function renderClearState() {
    const button = elements.clearButton;
    button.classList.toggle('is-emphasized', state.justCleared);
    button.classList.toggle('is-armed', state.clearArmed && !state.justCleared);
    if (state.justCleared) button.textContent = 'Undo clear';
    else if (state.clearArmed) button.textContent = 'Click again to clear';
    else button.textContent = 'Clear';
    setActionEnabled(button, state.justCleared || Boolean(state.markdown));
}

const CLEAR_FADE_MS = 140;

// Old content is cloned into inert ghosts that fade out on top while the real panes are already cleared.
function snapshotPaneGhosts() {
    if (reducedMotion.matches || state.view !== 'edit' || !state.markdown) return [];
    const sources = [
        { source: elements.richEditor, host: elements.richPane.querySelector('.pane-body') },
        { source: elements.markdownHighlight, host: elements.markdownPane.querySelector('.pane-body') }
    ];
    return sources.map(({ source, host }) => {
        const ghost = document.createElement('div');
        ghost.className = 'clear-ghost';
        ghost.setAttribute('aria-hidden', 'true');
        ghost.inert = true;
        const copy = source.cloneNode(true);
        ['id', 'contenteditable', 'role', 'aria-labelledby', 'aria-hidden', 'data-placeholder'].forEach((name) => copy.removeAttribute(name));
        ghost.appendChild(copy);
        return { ghost, host, copy, scrollTop: source.scrollTop, scrollLeft: source.scrollLeft };
    });
}

function playClearFade(ghosts) {
    document.querySelectorAll('.clear-ghost').forEach((node) => node.remove());
    ghosts.forEach(({ ghost, host, copy, scrollTop, scrollLeft }) => {
        host.appendChild(ghost);
        copy.scrollTop = scrollTop;
        copy.scrollLeft = scrollLeft;
        const remove = () => ghost.remove();
        const animation = ghost.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: CLEAR_FADE_MS, easing: MOTION_EASE, fill: 'forwards' });
        if (animation) animation.addEventListener('finish', remove, { once: true });
        setTimeout(remove, CLEAR_FADE_MS + 200);
    });
}

function clearNow({ withUndo = true, confirmNew = false } = {}) {
    const dirtyFile = state.currentFilePath && state.markdown !== state.lastSavedMarkdown;
    if ((dirtyFile || (confirmNew && hasUnfiledWriting())) &&
        !window.confirm(dirtyFile
            ? `Discard unsaved changes to ${state.currentFileName}?`
            : 'Start a new document? This text is not saved in a file.')) return;
    window.PlainRecent?.beforeClear?.({ withUndo });
    const ghosts = snapshotPaneGhosts();
    clearTimeout(clearArmTimer);
    clearTimeout(undoTimer);
    state.clearArmed = false;
    state.richEditAllowed = false;
    state.sourceOnlySnapshot = null;
    hideSourceGuard();
    state.undoMarkdown = withUndo ? state.markdown : null;
    state.undoFileName = withUndo ? state.currentFileName : '';
    state.undoFilePath = withUndo ? state.currentFilePath : '';
    state.undoFileKind = withUndo ? state.currentFileKind : '';
    state.undoLastSavedMarkdown = withUndo ? state.lastSavedMarkdown : '';
    state.undoLastDiskContent = withUndo ? state.lastDiskContent : '';
    state.undoFileConflict = withUndo ? state.fileConflict : false;
    state.undoRecoveredDocument = withUndo ? state.recoveredDocument : false;
    state.undoRecoveredSourcePath = withUndo ? state.recoveredSourcePath : '';
    state.undoRecoveryBaseline = withUndo ? state.recoveryBaseline : null;
    state.undoRecoveryLastSavedMarkdown = withUndo ? state.recoveryLastSavedMarkdown : '';
    state.undoRecoveryKind = withUndo ? state.recoveryKind : '';
    undoBrowserDocument = withUndo ? browserDocument : null;
    browserDocument = null;
    state.justCleared = withUndo && Boolean(state.markdown);
    state.markdown = '';
    sourcePreservationBlockedSource = null;
    rotatePositionId();
    state.documentRevision += 1;
    state.currentFileName = '';
    state.currentFilePath = '';
    state.currentFileKind = '';
    state.lastSavedMarkdown = '';
    state.lastDiskContent = '';
    state.fileConflict = false;
    state.recoveredDocument = false;
    state.recoveredSourcePath = '';
    state.recoveryBaseline = null;
    state.recoveryLastSavedMarkdown = '';
    state.recoveryKind = '';
    localImageCache.clear();
    clearReplacementUndo();
    resetEditorViewState();
    renderDocName();
    paneHistory.rebuild(elements.richEditor, () => { elements.richEditor.innerHTML = ''; });
    captureSourcePreservation();
    paneHistory.rebuild(elements.markdownEditor, () => { elements.markdownEditor.textContent = ''; });
    renderMarkdownHighlight();
    updateStats();
    closeReader();
    refreshOutline();
    try {
        if (browserDrafts) browserDrafts.clear();
        else [STORAGE_KEYS.document, STORAGE_KEYS.documentMeta, STORAGE_KEYS.draftSnapshot, STORAGE_KEYS.readingPosition]
            .forEach((key) => localStorage.removeItem(key));
    } catch (error) {
        console.warn('Unable to clear the saved document:', error);
    }
    if (state.justCleared) {
        undoTimer = setTimeout(() => {
            state.justCleared = false;
            state.undoMarkdown = null;
            renderClearState();
        }, 8000);
    }
    renderClearState();
    renderEmptyDrafts();
    playClearFade(ghosts);
    renderStatusHint();
    refreshFind({ reset: true });
}

function undoClear() {
    clearTimeout(undoTimer);
    const markdown = state.undoMarkdown || '';
    state.justCleared = false;
    state.undoMarkdown = null;
    state.currentFileName = state.undoFileName;
    state.documentRevision += 1;
    state.currentFilePath = state.undoFilePath;
    state.currentFileKind = state.undoFileKind;
    state.lastSavedMarkdown = state.undoLastSavedMarkdown;
    state.lastDiskContent = state.undoLastDiskContent;
    state.fileConflict = state.undoFileConflict;
    state.recoveredDocument = state.undoRecoveredDocument;
    state.recoveredSourcePath = state.undoRecoveredSourcePath;
    state.recoveryBaseline = state.undoRecoveryBaseline;
    state.recoveryLastSavedMarkdown = state.undoRecoveryLastSavedMarkdown;
    state.recoveryKind = state.undoRecoveryKind;
    browserDocument = undoBrowserDocument;
    undoBrowserDocument = null;
    window.PlainRecent?.reactivate?.();
    renderDocName();
    renderClearState();
    setDocumentFromMarkdown(markdown);
    [elements.richPane, elements.markdownPane].forEach((pane) => softEnter(pane.querySelector('.pane-body'), { duration: 160, rise: 3 }));
}

function handleClear() {
    if (state.justCleared) {
        undoClear();
        return;
    }
    if (!state.markdown) return;
    if (!state.clearArmed) {
        state.clearArmed = true;
        renderClearState();
        clearTimeout(clearArmTimer);
        clearArmTimer = setTimeout(() => {
            state.clearArmed = false;
            renderClearState();
        }, 3500);
        return;
    }
    clearNow();
}

function askToClearSaved() {
    const recents = window.PlainRecent?.supported?.() ? ' and the list of recent documents' : '';
    const drafts = browserDrafts ? 'Every saved draft' : 'The saved draft';
    elements.clearConfirmDetail.textContent = `${drafts}${recents ? ', your settings' : ' and your settings'}${recents} will be removed from this device. ` +
        'Files you saved stay. Text open now stays until you close it. This can’t be undone.';
    elements.clearSavedButton.hidden = true;
    elements.clearConfirm.hidden = false;
    elements.clearCancelButton.focus();
    elements.clearConfirm.scrollIntoView({ block: 'nearest' });
}

function closeClearConfirm({ restore = true } = {}) {
    if (elements.clearConfirm.hidden) return;
    elements.clearConfirm.hidden = true;
    elements.clearSavedButton.hidden = false;
    if (restore) elements.clearSavedButton.focus();
}

async function clearSavedData() {
    closeClearConfirm();
    try {
        Object.values(STORAGE_KEYS).forEach((key) => localStorage.removeItem(key));
        browserDrafts?.clearAll();
    } catch (error) {
        console.warn('Unable to clear saved data:', error);
        state.recoveryWriteFailed = true;
        renderStatusHint();
        announce('Unable to clear saved data');
        return;
    }
    let recentCleared = true;
    try {
        recentCleared = (await window.PlainRecent?.clearAll?.()) !== false;
    } catch (error) {
        recentCleared = false;
    }
    state.recoveryWriteFailed = true;
    renderStatusHint();
    window.PlainRecent?.refresh?.();
    renderSavedDrafts({ fresh: true });
    renderEmptyDrafts();
    if (!recentCleared) {
        announce('Unable to clear recent documents');
        return;
    }
    elements.clearSavedButton.textContent = 'Cleared ✓';
    clearTimeout(savedDataTimer);
    savedDataTimer = setTimeout(() => { elements.clearSavedButton.textContent = 'Clear all…'; }, 1600);
    announce('Saved data cleared', { toast: false });
}

function announce(message, { toast = true, live = true } = {}) {
    if (live) {
        elements.statusMessage.textContent = '';
        requestAnimationFrame(() => { elements.statusMessage.textContent = message; });
    }
    if (!toast) return;
    elements.toast.textContent = message;
    elements.toast.classList.remove('is-leaving');
    elements.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        if (reducedMotion.matches) {
            elements.toast.hidden = true;
            return;
        }
        elements.toast.classList.add('is-leaving');
        toastTimer = setTimeout(() => {
            elements.toast.hidden = true;
            elements.toast.classList.remove('is-leaving');
        }, 160);
    }, 1800);
}

async function copyMarkdown() {
    if (!state.markdown) {
        announce('Nothing to copy yet');
        return;
    }
    let copied = false;
    try {
        await navigator.clipboard.writeText(state.markdown);
        copied = true;
    } catch {
        const textarea = document.createElement('textarea');
        textarea.value = state.markdown;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        copied = document.execCommand('copy');
        textarea.remove();
    }
    if (!copied) return;
    state.copied = true;
    const label = elements.copyButton.querySelector('.copy-label');
    label.textContent = 'Copied';
    softEnter(label, { duration: 160, rise: 3 });
    elements.copyButton.classList.add('is-copied');
    announce('Markdown copied to clipboard', { toast: false });
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => {
        state.copied = false;
        label.textContent = 'Copy';
        softEnter(label, { duration: 160, rise: 3 });
        elements.copyButton.classList.remove('is-copied');
        renderStatusHint();
    }, 1400);
}

function deriveFileName() {
    if (state.currentFileName) return state.currentFileName.replace(/\.(html?|txt|markdown)$/i, '.md');
    const heading = state.markdown.match(/^#{1,6}\s+(.+)$/m)?.[1] || 'untitled';
    const slug = heading.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
    return `${slug || 'untitled'}.md`;
}

function markFileSaved(filePath, savedMarkdown, documentRevision, recentId) {
    if (state.documentRevision !== documentRevision) return;
    const previousHint = elements.hintText.textContent;
    state.currentFilePath = filePath;
    state.currentFileName = filePath.split(/[\\/]/).pop();
    state.currentFileKind = /\.(md|markdown)$/i.test(filePath) ? 'markdown' : 'text';
    state.lastSavedMarkdown = savedMarkdown;
    state.lastDiskContent = savedMarkdown;
    state.fileConflict = false;
    state.recoveredDocument = false;
    state.recoveredSourcePath = '';
    state.recoveryBaseline = null;
    state.recoveryLastSavedMarkdown = '';
    state.recoveryKind = '';
    renderDocName();
    renderStatusHint();
    persistDocument();
    window.PlainRecent?.saved?.({ recentId, handle: browserDocument?.handle });
    announceSaveResult(savedMarkdown, previousHint);
}

function fileErrorMessage(error, action) {
    if (action === 'read') {
        return error?.name === 'NotAllowedError' || error?.name === 'SecurityError'
            ? 'Permission to read this folder was not granted · link the folder again'
            : 'Could not read this folder · link the folder again';
    }
    if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') return `Permission to ${action} this file was not granted · ${action === 'save' ? `${saveAsLabel()} instead` : 'choose the file again'}`;
    if (error?.name === 'NotFoundError') return action === 'save' ? `That file is no longer available · ${saveAsLabel()} instead` : 'That file is no longer available';
    return action === 'save' ? `Could not save this file · try ${saveAsLabel()}` : `Could not ${action} this file · try opening it again`;
}

function announceSaveResult(savedContent, previousHint) {
    if (state.markdown !== savedContent) {
        announce('Saved previous edits · newer changes remain');
        return;
    }
    // The status hint is already a live region. Focus mode hides it visually
    // using opacity, while the compact layout removes it from the accessibility tree.
    const hintAvailable = elements.hintText.textContent === 'File saved' && elements.hintText.getClientRects().length > 0;
    const hintAnnounced = hintAvailable && previousHint !== 'File saved';
    const needsToast = !hintAvailable || document.getElementById('app').dataset.focus === 'on';
    announce('File saved', { toast: needsToast, live: !hintAnnounced });
}

// Returns true when a browser file operation handled the request (including cancel or failure).
async function performBrowserSave({ saveAs, filename, content, documentRevision }) {
    const doc = browserDocument;
    const stale = () => state.documentRevision !== documentRevision || browserDocument !== doc;
    try {
        if (!saveAs && doc && state.currentFileKind === 'markdown' && !state.recoveredDocument) {
            let result = await browserFiles.save({ document: doc, content, expectedContent: state.lastDiskContent });
            // Overwriting is agreed for the text found on disk. If that changes too, this asks again.
            while (result?.conflict) {
                if (stale()) return true;
                state.fileConflict = result.missing ? 'moved' : true;
                renderDocName();
                renderStatusHint();
                if (result.requiresSaveAs && !result.missing) {
                    announce('Choose where to save this file');
                    return await saveBrowserCopy();
                }
                if (result.missing) {
                    queuedSave = null;
                    announce(`That file is no longer available · ${saveAsLabel()} instead`);
                    return true;
                }
                const message = 'This file changed outside Plainhand. Overwrite the disk version with your current document?';
                if (!window.confirm(message)) {
                    queuedSave = null;
                    announce('File not saved');
                    return true;
                }
                result = await browserFiles.save({ document: doc, content: state.markdown, expectedContent: result.diskContent });
            }
            if (result?.canceled) return true;
            if (result && !result.unavailable && !result.requiresSaveAs) {
                if (stale()) {
                    announce('Saved · the open document changed meanwhile');
                    return true;
                }
                browserDocument = { ...doc, expectedContent: result.expectedContent };
                markFileSaved(result.filePath || doc.filePath, result.content, documentRevision);
                return true;
            }
        }
        return await saveBrowserCopy();
    } catch (error) {
        console.error('Save failed:', error);
        queuedSave = null;
        announce(fileErrorMessage(error, 'save'));
        return true;
    }
    async function saveBrowserCopy() {
        const saved = await browserFiles.saveAs({ content, suggestedName: filename });
        if (saved?.canceled) {
            queuedSave = null;
            return true;
        }
        if (!saved || saved.unavailable) return false;
        if (stale()) {
            announce('Saved a copy · the open document changed meanwhile');
            return true;
        }
        browserDocument = saved;
        checkFolderForDocument();
        markFileSaved(saved.filePath, saved.content, documentRevision);
        return true;
    }
}

let activeSavePromise = null;
let queuedSave = null;

async function performSaveMarkdown({ saveAs = false } = {}) {
    if (!state.markdown && !state.currentFilePath) {
        announce('Nothing to save yet');
        return;
    }
    const filename = deriveFileName();
    const content = state.markdown;
    const documentRevision = state.documentRevision;
    if (!window.desktopBridge && browserFiles?.supported && await performBrowserSave({ saveAs, filename, content, documentRevision })) return;
    if (!saveAs && state.currentFilePath && state.currentFileKind === 'markdown' && window.desktopBridge?.writeFile) {
        try {
            const filePath = state.currentFilePath;
            const options = { filePath, content, expectedContent: state.lastDiskContent };
            let savedContent = content;
            let result = await window.desktopBridge.writeFile(options);
            // Overwriting is agreed for the text found on disk. If that changes too, this asks again.
            while (result?.conflict && !result.requiresSaveAs) {
                if (state.documentRevision !== documentRevision) return;
                state.fileConflict = true;
                renderDocName();
                renderStatusHint();
                if (!window.confirm('This file changed outside Plainhand. Overwrite the disk version with your current document?')) {
                    queuedSave = null;
                    announce('File not saved');
                    return;
                }
                savedContent = state.markdown;
                const agreed = typeof result.diskContent === 'string' ? { expectedContent: result.diskContent } : { force: true };
                result = await window.desktopBridge.writeFile({ ...options, content: savedContent, ...agreed });
            }
            if (result?.requiresSaveAs) {
                // The path is a link that leads to another file now.
                queuedSave = null;
                if (state.documentRevision !== documentRevision) return;
                state.fileConflict = 'moved';
                renderDocName();
                renderStatusHint();
                announce(`This name now leads to a different file · ${saveAsLabel()} instead`);
                return;
            }
            if (!result?.canceled && state.documentRevision === documentRevision) {
                markFileSaved(result.filePath || filePath, savedContent, documentRevision, result.recentId);
            }
        } catch (error) {
            console.error('Save failed:', error);
            announce(fileErrorMessage(error, 'save'));
        }
        return;
    }
    if (window.desktopBridge?.saveFile) {
        try {
            const result = await window.desktopBridge.saveFile({
                content,
                defaultPath: filename,
                filters: [{ name: 'Markdown', extensions: ['md', 'markdown'] }]
            });
            if (result?.canceled) queuedSave = null;
            else if (state.documentRevision === documentRevision) {
                markFileSaved(result.filePath, content, documentRevision, result.recentId);
            }
        } catch (error) {
            console.error('Save failed:', error);
            announce(fileErrorMessage(error, 'save'));
        }
        return;
    }
    const blob = new Blob([content], { type: 'text/markdown' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    announce(`Download started for ${filename}`);
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

async function saveMarkdown({ saveAs = false } = {}) {
    if (activeSavePromise) {
        if (window.desktopBridge?.saveFile || (!window.desktopBridge && browserFiles?.supported)) queuedSave = { saveAs, revision: state.documentRevision };
        return activeSavePromise;
    }
    const operation = performSaveMarkdown({ saveAs });
    activeSavePromise = operation;
    try {
        await operation;
    } finally {
        activeSavePromise = null;
        const next = queuedSave;
        queuedSave = null;
        if (next && next.revision === state.documentRevision &&
            (next.saveAs || state.markdown !== state.lastSavedMarkdown || state.fileConflict)) {
            void saveMarkdown({ saveAs: next.saveAs });
        }
    }
}

function inferDocumentKind(name, content, explicitKind) {
    if (explicitKind) return explicitKind;
    if (/\.html?$/i.test(name || '')) return 'html';
    if (/\.(md|markdown)$/i.test(name || '')) return 'markdown';
    if (/<(html|body|p|div|h1|h2|blockquote|ul|ol)\b/i.test(content || '')) return 'html';
    return 'text';
}

function isRelativeResource(value) {
    const source = String(value || '').trim();
    return Boolean(source && !source.startsWith('#') && !source.startsWith('/') && !source.includes('\\') &&
        !source.startsWith('//') && !/^[a-z][a-z\d+.-]*:/i.test(source));
}

function requestLocalImage(baseFilePath, src) {
    if (window.desktopBridge?.readRelativeImage) return window.desktopBridge.readRelativeImage({ baseFilePath, src });
    if (browserFiles && browserFolderLinked && browserDocument) return browserFiles.readRelativeImage({ document: browserDocument, src });
    return null;
}

function hydrateLocalImages(root) {
    const baseFilePath = state.currentFilePath;
    if (!baseFilePath || !(window.desktopBridge?.readRelativeImage || (browserFiles && browserFolderLinked && browserDocument))) return;
    const revision = state.documentRevision;
    root.querySelectorAll('img[src]').forEach((image) => {
        const src = image.getAttribute('src');
        if (!isRelativeResource(src)) return;
        image.setAttribute('data-asterism-relative-src', src);
        image.removeAttribute('src');
        const key = `${baseFilePath}\n${src}`;
        if (!localImageCache.has(key)) {
            if (localImageCache.size > 40) localImageCache.clear();
            try {
                localImageCache.set(key, Promise.resolve(requestLocalImage(baseFilePath, src)));
            } catch (error) {
                localImageCache.set(key, Promise.reject(error));
            }
        }
        localImageCache.get(key).then((dataUrl) => {
            if (state.documentRevision === revision && image.isConnected && dataUrl) image.src = dataUrl;
        }).catch((error) => {
            localImageCache.delete(key);
            if (image.isConnected) image.title = error?.message || 'Local image could not be opened';
        });
    });
}

async function handleDocumentLinkClick(event) {
    const anchor = event.target.closest?.('a[href]');
    if (!anchor) return;
    if (!elements.readerContent.contains(anchor) && !elements.richEditor.contains(anchor)) return;
    if (state.view === 'edit' && !event.metaKey && !event.ctrlKey) return;
    const href = anchor.getAttribute('href');
    if (href.startsWith('#')) {
        event.preventDefault();
        if (state.view === 'edit') openReader();
        let fragment;
        try { fragment = decodeURIComponent(href.slice(1)); } catch { fragment = href.slice(1); }
        const target = Array.from(elements.readerContent.querySelectorAll('[id]')).find((node) => node.id === fragment);
        if (target) {
            window.PlainNavigation?.mark?.(anchor);
            window.PlainNavigation?.reveal?.(target);
            target.scrollIntoView({ block: 'start' });
            window.PlainNavigation?.landed?.(target);
        } else if (!fragment) elements.readerView.scrollTop = 0;
        else announce('Heading not found');
        return;
    }
    if (!isRelativeResource(href)) return;
    event.preventDefault();
    if (!/\.(md|markdown|txt|html?)$/i.test(href.split(/[?#]/)[0])) {
        announce('This linked file type cannot be opened here');
        return;
    }
    if (!window.desktopBridge && browserFiles?.supported) {
        if (!browserFolderLinked || !browserDocument) {
            announce('Use Link folder… to open nearby documents');
            return;
        }
        try {
            const documentRevision = state.documentRevision;
            const result = await browserFiles.openRelative({ document: browserDocument, href });
            if (result && !result.canceled && state.documentRevision === documentRevision) loadDocumentData(result);
        } catch (error) {
            console.error('Linked document could not be opened:', error);
            announce(error?.message || 'Linked document could not be opened');
        }
        return;
    }
    if (!state.currentFilePath || !window.desktopBridge?.openRelativeFile) {
        announce('Open local document links in the Mac app');
        return;
    }
    try {
        const documentRevision = state.documentRevision;
        const result = await window.desktopBridge.openRelativeFile({ baseFilePath: state.currentFilePath, href });
        if (result && !result.canceled && state.documentRevision === documentRevision) loadDocumentData(result);
    } catch (error) {
        console.error('Linked document could not be opened:', error);
        announce('Linked document could not be opened');
    }
}

function confirmReplaceDocument(replacement = 'another file') {
    if (!state.markdown && !(state.currentFilePath && state.markdown !== state.lastSavedMarkdown)) return true;
    if (state.currentFilePath && state.markdown === state.lastSavedMarkdown) return true;
    const message = state.currentFilePath && state.markdown !== state.lastSavedMarkdown
        ? `Discard unsaved changes to ${state.currentFileName} and replace it with ${replacement}?`
        : `Replace the current document with ${replacement}?`;
    return window.confirm(message);
}

function loadDocumentData(data = {}) {
    const { name = '', filePath = '', content = '', kind = '' } = data;
    if (!confirmReplaceDocument()) return;
    window.PlainRecent?.beforeSwitch?.();
    browserDocument = browserFiles && data.browserFile && data.handle ? data : null;
    if (!browserDocument && browserFolderLinked) {
        browserFolderLinked = false;
        elements.linkFolderButton.textContent = 'Link folder…';
    }
    checkFolderForDocument();
    localImageCache.clear();
    state.documentRevision += 1;
    state.currentFileName = name;
    state.currentFilePath = filePath;
    state.recoveredDocument = false;
    state.recoveredSourcePath = '';
    state.recoveryBaseline = null;
    state.recoveryLastSavedMarkdown = '';
    state.recoveryKind = '';
    renderDocName();
    resetEditorViewState();
    const resolvedKind = inferDocumentKind(name, content, kind);
    state.currentFileKind = resolvedKind;
    if (resolvedKind === 'html') setDocumentFromHtml(content);
    else if (resolvedKind === 'markdown') setDocumentFromMarkdown(content);
    else setDocumentFromText(content);
    state.lastSavedMarkdown = state.markdown;
    state.lastDiskContent = String(content || '');
    state.fileConflict = false;
    renderDocName();
    renderStatusHint();
    persistDocument();
    openReader();
    resetEditorViewState();
    announce(name ? `Opened ${name}` : 'Document opened', { toast: !name });
    window.PlainRecent?.loaded?.(data);
}

async function openDocument() {
    if (window.desktopBridge?.openFile) {
        try {
            const result = await window.desktopBridge.openFile();
            if (result && !result.canceled) loadDocumentData(result);
        } catch (error) {
            console.error('Open failed:', error);
            announce('Could not open this file');
        }
        return;
    }
    if (!window.desktopBridge && browserFiles?.supported) {
        try {
            const result = await browserFiles.openMarkdown();
            if (result?.canceled) return;
            if (result && !result.unavailable) {
                loadDocumentData(result);
                return;
            }
        } catch (error) {
            console.error('Open failed:', error);
            announce(fileErrorMessage(error, 'open'));
            return;
        }
    }
    elements.fileInput.value = '';
    elements.fileInput.click();
}

async function reconnectRecoveredFile() {
    if (!state.recoveredDocument || !state.recoveredSourcePath || !window.desktopBridge?.openFile) return;
    const documentRevision = state.documentRevision;
    const expectedPath = state.recoveredSourcePath;
    const expectedBaseline = state.recoveryBaseline;
    try {
        const result = await window.desktopBridge.openFile();
        if (!result || result.canceled) return;
        if (state.documentRevision !== documentRevision || !state.recoveredDocument ||
            state.recoveredSourcePath !== expectedPath || state.recoveryBaseline !== expectedBaseline) return;
        const kind = inferDocumentKind(result.name, result.content, result.kind);
        if (result.filePath !== expectedPath) {
            announce('That is a different file · use Save As');
            return;
        }
        if (kind !== 'markdown') {
            announce('That file is not Markdown · use Save As');
            return;
        }
        if (result.content !== expectedBaseline) {
            announce('The original file has changed · use Save As');
            return;
        }
        state.currentFilePath = result.filePath;
        state.currentFileName = result.name || result.filePath.split(/[\\/]/).pop();
        state.currentFileKind = 'markdown';
        state.lastSavedMarkdown = state.recoveryLastSavedMarkdown;
        state.lastDiskContent = state.recoveryBaseline;
        state.fileConflict = false;
        state.recoveredDocument = false;
        state.recoveredSourcePath = '';
        state.recoveryBaseline = null;
        state.recoveryLastSavedMarkdown = '';
        state.recoveryKind = '';
        renderDocName();
        renderStatusHint();
        persistDocument();
        window.PlainRecent?.saved?.({ recentId: result.recentId });
        announce('File reconnected');
    } catch (error) {
        console.error('Reconnect failed:', error);
        announce('Could not reconnect this file · use Save As');
    }
}

function loadBrowserFile(file) {
    if (!file) return;
    if (!/\.(md|markdown|txt|html|htm)$/i.test(file.name)) {
        announce('Choose a .md, .txt, or .html file');
        return;
    }
    const reader = new FileReader();
    reader.addEventListener('load', () => loadDocumentData({ name: file.name, content: String(reader.result || ''), recentId: file.recentId }));
    reader.addEventListener('error', () => announce('Could not open this file'));
    reader.readAsText(file);
}

async function readClipboard() {
    if (navigator.clipboard?.read) {
        for (const item of await navigator.clipboard.read()) {
            if (!item.types.includes('text/html')) continue;
            const read = async (type) => (item.types.includes(type) ? (await item.getType(type)).text() : '');
            return { html: await read('text/html'), text: await read('text/plain') };
        }
    }
    return { html: '', text: await navigator.clipboard.readText() };
}

/** Reading the clipboard can wait for permission. Tells whether the page is still as it was. */
function samePageCheck() {
    const page = () => [state.documentRevision, state.markdown, state.view, activeFormat()];
    const before = page();
    return () => page().every((value, index) => value === before[index]);
}

/** The toolbar's Paste does what ⌘V does. On a blank page the text is read as Markdown. */
async function pasteAtCursor() {
    if (!state.markdown && !state.currentFileName) {
        replaceWithClipboard();
        return;
    }
    if (blockRichMutation()) return;
    const range = window.PlainRichFormat?.range() || null;
    const isSamePage = samePageCheck();
    let clip;
    try {
        clip = await readClipboard();
    } catch {
        if (isSamePage()) placeRichCaret(range);
        announce(`Press ${platformLabel('⌘')}V to paste here`);
        return;
    }
    if (!clip.html && !clip.text) {
        announce('Clipboard is empty');
        return;
    }
    if (!isSamePage()) {
        announce('The text changed. Try pasting again');
        return;
    }
    placeRichCaret(range);
    insertRichContent(clip);
}

function placeRichCaret(range) {
    const editor = elements.richEditor;
    editor.focus({ preventScroll: Boolean(range) });
    const target = range || document.createRange();
    if (!range) {
        const last = editor.lastElementChild;
        if (last && !last.matches('table, pre, hr')) target.selectNodeContents(last);
        else target.selectNodeContents(editor);
        target.collapse(false);
    }
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(target);
}

async function replaceWithClipboard() {
    const isSamePage = samePageCheck();
    try {
        const { html, text } = await readClipboard();
        if (!html && !text) {
            announce('Clipboard is empty');
            return;
        }
        if (!isSamePage()) {
            announce('The text changed. Try pasting again');
            return;
        }
        if (!confirmReplaceDocument('the clipboard')) return;
        window.PlainRecent?.beforeClear?.({ withUndo: false });
        state.documentRevision += 1;
        browserDocument = null;
        checkFolderForDocument();
        localImageCache.clear();
        state.currentFileName = '';
        state.currentFilePath = '';
        state.currentFileKind = '';
        state.lastSavedMarkdown = '';
        state.lastDiskContent = '';
        state.fileConflict = false;
        state.recoveredDocument = false;
        state.recoveredSourcePath = '';
        state.recoveryBaseline = null;
        state.recoveryLastSavedMarkdown = '';
        state.recoveryKind = '';
        renderDocName();
        if (html) setDocumentFromHtml(html);
        else setDocumentFromMarkdown(text);
        focusActiveEditor();
    } catch {
        if (isSamePage()) focusActiveEditor();
        announce(`Press ${platformLabel('⌘')}V to paste here`);
    }
}

let insertingRich = false;

function insertRichContent({ html, text }) {
    const at = window.getSelection().anchorNode;
    if (html && (at?.nodeType === Node.ELEMENT_NODE ? at : at?.parentElement)?.closest('pre')) {
        // Code is plain text. A link or picture inside it could not be saved.
        text = text || new DOMParser().parseFromString(html, 'text/html').body.textContent;
        html = '';
    }
    insertingRich = true; // the browser reports each step; save once at the end
    try {
        if (html) window.PlainRichFormat.insertInline(sanitizeHtml(html, { preserveStyles: true }));
        else document.execCommand('insertText', false, text || '');
    } finally {
        insertingRich = false;
    }
    syncFromRich({ flash: true });
    enableRichTasks();
}

function insertRichClipboard(event) {
    if (blockRichMutation(event)) return;
    event.preventDefault();
    const html = event.clipboardData?.getData('text/html');
    insertRichContent({ html, text: event.clipboardData?.getData('text/plain') });
}

function insertPlainClipboard(event) {
    event.preventDefault();
    const pasted = (event.clipboardData?.getData('text/plain') || '').replace(/\r\n?/g, '\n');
    if (!pasted) return;
    const text = getMarkdownEditorText();
    const { start, end } = markdownSelectionOffsets();
    const next = text.slice(0, start) + pasted + text.slice(end);
    if (next === text) return;
    applySourceEdit(text, { markdown: next, selectionStart: start + pasted.length, selectionEnd: start + pasted.length });
    if (state.markdown !== next) syncFromMarkdown();
}

function renderFormatState() {
    window.PlainRichFormat?.render();
}

function cycleTheme() {
    const choices = ['light', 'dark', 'auto'];
    const next = choices[(choices.indexOf(state.preferences.appearance) + 1) % choices.length];
    setPreference('appearance', next);
    const icon = elements.themeButton.querySelector(`.theme-${next}`);
    if (!reducedMotion.matches && icon?.animate) {
        icon.animate([
            { opacity: 0, transform: 'rotate(-60deg)' },
            { opacity: 1, transform: 'rotate(0)' }
        ], { duration: 200, easing: MOTION_EASE });
    }
}

// ---- Editing commands (shared by shortcuts, toolbar and native menu actions) ----

const TOOLBAR_COMMAND_IDS = {
    bold: 'bold', italic: 'italic', underline: 'underline', strikeThrough: 'strike', code: 'code',
    quote: 'blockquote', link: 'link', taskList: 'taskList', insertUnorderedList: 'bulletList', insertOrderedList: 'orderedList', insertHorizontalRule: 'rule'
};
const RICH_EXEC = { bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strikeThrough', bulletList: 'insertUnorderedList', orderedList: 'insertOrderedList', rule: 'insertHorizontalRule', indent: 'indent', outdent: 'outdent' };
let tabReleased = false;

function markdownSelectionOffsets() {
    const editor = elements.markdownEditor;
    const length = getMarkdownEditorText().length;
    const selection = window.getSelection();
    if (!selection?.rangeCount || !editor.contains(selection.anchorNode) || !editor.contains(selection.focusNode)) {
        return { start: length, end: length };
    }
    const offset = (node, at) => {
        const range = document.createRange();
        range.selectNodeContents(editor);
        range.setEnd(node, at);
        return Math.min(range.toString().length, length);
    };
    const a = offset(selection.anchorNode, selection.anchorOffset);
    const b = offset(selection.focusNode, selection.focusOffset);
    return { start: Math.min(a, b), end: Math.max(a, b) };
}

function setMarkdownSelection(start, end = start) {
    const range = createFindRangeMapper(elements.markdownEditor)(start, end);
    const selection = window.getSelection();
    selection.removeAllRanges();
    if (range) selection.addRange(range);
    else {
        const empty = document.createRange();
        empty.selectNodeContents(elements.markdownEditor);
        empty.collapse(true);
        selection.addRange(empty);
    }
}

function scrollMarkdownTo(start, end) {
    const range = createFindRangeMapper(elements.markdownEditor)(start, end);
    if (!range) return;
    const rect = range.getBoundingClientRect();
    const viewport = elements.markdownEditor.getBoundingClientRect();
    if (rect.top < viewport.top + 24 || rect.bottom > viewport.bottom - 24) {
        elements.markdownEditor.scrollTop += rect.top - viewport.top - viewport.height / 3;
    }
}

function applySourceEdit(text, out) {
    let prefix = 0;
    const max = Math.min(text.length, out.markdown.length);
    while (prefix < max && text[prefix] === out.markdown[prefix]) prefix += 1;
    if (prefix > 0 && /[\ud800-\udbff]/.test(text[prefix - 1])) prefix -= 1;
    let suffix = 0;
    while (suffix < max - prefix && text[text.length - 1 - suffix] === out.markdown[out.markdown.length - 1 - suffix]) suffix += 1;
    if (suffix > 0 && /[\udc00-\udfff]/.test(text[text.length - suffix])) suffix -= 1;
    const insert = out.markdown.slice(prefix, out.markdown.length - suffix);
    if (activeFormat() !== 'markdown') setEditFormat('markdown', { focus: false, explicit: false });
    elements.markdownEditor.focus();
    setMarkdownSelection(prefix, text.length - suffix);
    // execCommand keeps the native undo stack intact; typing and command undo share it.
    // insertText turns LF into <div> blocks here, so multi-line inserts go through escaped insertHTML.
    const done = !insert
        ? document.execCommand('delete')
        : insert.includes('\n')
            ? document.execCommand('insertHTML', false, escapeHtml(insert))
            : document.execCommand('insertText', false, insert);
    if (!done || getMarkdownEditorText() !== out.markdown || elements.markdownEditor.textContent !== out.markdown) {
        setMarkdownEditorText(out.markdown);
        syncFromMarkdown();
    } else {
        ensureMarkdownEndSentinel();
    }
    setMarkdownSelection(out.selectionStart, out.selectionEnd);
}

function runSourceCommand(id, { quiet = false } = {}) {
    const api = window.PlainhandCommands;
    const command = id === 'quote' ? 'blockquote' : id;
    if (!api?.applyCommand || !command) {
        if (!quiet) announce('That formatting is not available in Markdown');
        return false;
    }
    if (command === 'table' && state.preferences.flavor !== 'GFM') {
        announce('Tables need the GFM setting for Markdown');
        return false;
    }
    const text = getMarkdownEditorText();
    const { start, end } = markdownSelectionOffsets();
    let out;
    try {
        out = api.applyCommand(text, start, end, command);
    } catch {
        if (!quiet) announce('That formatting is not available in Markdown');
        return false;
    }
    if (!out || typeof out.markdown !== 'string' || out.markdown === text) return false;
    applySourceEdit(text, out);
    return true;
}

function richSelectionRange() {
    const selection = window.getSelection();
    if (!selection?.rangeCount || !elements.richEditor.contains(selection.anchorNode)) return null;
    return selection.getRangeAt(0).cloneRange();
}

const linkDialogState = { range: null, link: null, image: false, revision: 0, opener: null };

function linkDialogOpen() {
    return !elements.linkDialog.hidden;
}

function closeLinkDialog({ restore = true } = {}) {
    if (!linkDialogOpen()) return;
    const { opener, range } = linkDialogState;
    elements.linkDialog.hidden = true;
    elements.linkError.hidden = true;
    elements.linkError.textContent = '';
    linkDialogState.range = null;
    linkDialogState.link = null;
    linkDialogState.opener = null;
    if (restore) {
        if (opener && document.contains(opener) && opener !== document.body) opener.focus({ preventScroll: true });
        else elements.richEditor.focus({ preventScroll: true });
        // Safari forgets where the caret was once the address field has the focus.
        if (document.activeElement === elements.richEditor && range?.startContainer.isConnected && range.endContainer.isConnected) {
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
        }
    }
}

// With text selected, or the caret in a link, only the address is needed. Otherwise ask for both.
function openLinkDialog(range, link = null, { image = false } = {}) {
    const adding = image || (!link && range.collapsed);
    linkDialogState.range = range.cloneRange();
    linkDialogState.link = link;
    linkDialogState.image = image;
    linkDialogState.revision = state.documentRevision;
    linkDialogState.opener = document.activeElement;
    elements.linkInput.value = link?.getAttribute('href') || '';
    elements.linkTextInput.value = '';
    elements.linkTextField.hidden = !adding;
    elements.linkRemove.hidden = !link;
    elements.linkInsert.textContent = link ? 'Save' : image ? 'Add image' : 'Add link';
    elements.linkDialogTitle.textContent = image ? 'Image address' : 'Link address';
    elements.linkTextLabel.textContent = image ? 'Description' : 'Text';
    elements.linkTextInput.placeholder = image ? 'What the image shows' : '';
    elements.linkInput.placeholder = image ? 'https://example.com/photo.jpg or photo.jpg' : 'https://example.com';
    if (image) elements.linkError.after(elements.linkTextField);
    else elements.linkDialog.prepend(elements.linkTextField);
    elements.linkError.hidden = true;
    elements.linkError.textContent = '';
    let rect = (link || range).getBoundingClientRect();
    if (!rect.width && !rect.height) {
        const node = range.startContainer;
        rect = (node.nodeType === 1 ? node : node.parentElement).getBoundingClientRect();
    }
    const dialog = elements.linkDialog;
    dialog.hidden = false;
    const width = dialog.offsetWidth || 340;
    const height = dialog.offsetHeight || 120;
    const left = Math.max(12, Math.min(rect.left || 12, window.innerWidth - width - 12));
    let top = Math.min(rect.bottom || 60, (rect.top || 60) + 60) + 8;
    if (top + height > window.innerHeight - 12) top = Math.max(12, (rect.top || 60) - height - 8);
    dialog.style.left = `${left}px`;
    dialog.style.top = `${top}px`;
    const first = adding && !image ? elements.linkTextInput : elements.linkInput;
    first.focus();
    first.select();
}

function openImageDialog(range) {
    openLinkDialog(range, null, { image: true });
}

// People type "example.com" and "me@example.com". Without a scheme those would become links to
// a file next to the document. Names such as notes.md are left alone.
function completeLinkAddress(value) {
    const address = String(value || '').trim();
    if (/^[^\s@/:?#]+@[^\s@/:?#]+\.[a-z]{2,}$/i.test(address)) return `mailto:${address}`;
    const host = address.match(/^((?:[a-z0-9-]+\.)+[a-z]{2,})(?::\d+)?(?:[/?#]|$)/i)?.[1];
    if (!host || /\.(md|markdown|mdown|txt|html?|pdf|png|jpe?g|gif|webp|heic|tiff?|svg|csv|tsv|json|xml|ya?ml|toml|docx?|xlsx?|pptx?|numbers|key|rtf|odt|epub|zip|mp[34]|m4a|wav|mov|css|js|ts)$/i.test(host)) return address;
    return `https://${address}`;
}

// Puts the saved selection back, or explains why it can't.
function takeLinkSelection() {
    const { range, link } = linkDialogState;
    const valid = range && linkDialogState.revision === state.documentRevision && range.startContainer.isConnected &&
        range.endContainer.isConnected && elements.richEditor.contains(range.commonAncestorContainer) && (!link || link.isConnected);
    closeLinkDialog({ restore: false });
    if (!valid) {
        announce(`The text changed. Try adding the ${linkDialogState.image ? 'image' : 'link'} again`);
        return null;
    }
    if (blockRichMutation()) return null;
    elements.richEditor.focus();
    const selection = window.getSelection();
    if (link) range.selectNodeContents(link);
    selection.removeAllRanges();
    selection.addRange(range);
    return range;
}

function imageAddress(value) {
    const typed = String(value || '').trim();
    const isFileName = /^[^/:?#]+\.(png|jpe?g|gif|webp|avif|heic|tiff?|svg|bmp)$/i.test(typed);
    const address = isFileName ? typed : completeLinkAddress(typed);
    // A path from the top of the disk would only work on this machine.
    if (/^(#|[/\\]|(data|file|mailto):)/i.test(address) || !safeUrl(address, true)) return '';
    try {
        // Spelled the way Markdown will read it back. Brackets would end the address early.
        const encoded = encodeURI(address).replace(/(?:%25[0-9a-f]{2})+/gi, (codes) => {
            const kept = codes.replace(/%25/g, '%');
            try { decodeURIComponent(kept); return kept; } catch { return codes; } // the % is part of the name
        });
        return safeUrl(encoded.replace(/&(?=#?\w+;)/g, '%26').replace(/[()]/g, (bracket) => (bracket === '(' ? '%28' : '%29')), true);
    } catch {
        return ''; // half of a character
    }
}

function submitImage() {
    const src = imageAddress(elements.linkInput.value);
    if (!src) {
        elements.linkError.textContent = elements.linkInput.value.trim() ? 'Use a web address, or the name of a file next to this document' : 'Enter an image address';
        elements.linkError.hidden = false;
        elements.linkInput.focus();
        return;
    }
    const alt = elements.linkTextInput.value.replace(/\s+/g, ' ').trim();
    const range = takeLinkSelection();
    if (!range) return;
    range.collapse(false); // the selected text stays
    const selection = window.getSelection();
    selection.collapseToEnd();
    const { endContainer: text, endOffset: at } = range;
    const spaces = text.nodeType === Node.TEXT_NODE ? [text.data[at - 1], text.data[at]] : [];
    window.PlainRichFormat.insertInline(`<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" data-new-image>`);
    const image = elements.richEditor.querySelector('img[data-new-image]');
    image?.removeAttribute('data-new-image');
    // Browsers turn a space beside something they insert into one that doesn't break.
    [image?.previousSibling, image?.nextSibling].forEach((node, side) => {
        const edge = side ? 0 : node?.data?.length - 1;
        if (spaces[side] === ' ' && node?.nodeType === Node.TEXT_NODE && node.data[edge] === '\u00a0') node.replaceData(edge, 1, ' ');
    });
    syncFromRich();
    hydrateLocalImages(elements.richEditor);
    renderFormatState();
    if (isRelativeResource(src) && !elements.richEditor.querySelector('img[data-asterism-relative-src]')) announce('Image added · it shows once this document’s folder is linked');
}

function submitLinkDialog() {
    const { link, image } = linkDialogState;
    if (image) {
        submitImage();
        return;
    }
    if (link && elements.linkInput.value === link.getAttribute('href')) {
        closeLinkDialog();
        return;
    }
    const href = safeUrl(completeLinkAddress(elements.linkInput.value));
    if (!href) {
        elements.linkError.textContent = elements.linkInput.value.trim() ? 'That link address is not allowed' : 'Enter a link address';
        elements.linkError.hidden = false;
        elements.linkInput.focus();
        return;
    }
    const text = elements.linkTextInput.value.trim() || elements.linkInput.value.trim();
    const range = takeLinkSelection();
    if (!range) return;
    // Editing keeps the link's title and any bold or italic inside it.
    if (link) window.PlainRichFormat.rewriteTag(link, (copy) => copy.setAttribute('href', href));
    else if (range.collapsed) window.PlainRichFormat.insertInline(`<a href="${escapeHtml(href)}">${escapeHtml(text)}</a>`);
    else document.execCommand('createLink', false, href);
    window.getSelection().collapseToEnd();
    syncFromRich();
    renderFormatState();
}

function removeLink() {
    if (!takeLinkSelection()) return;
    document.execCommand('unlink');
    window.getSelection().collapseToEnd();
    syncFromRich();
    renderFormatState();
}

// True when `offset` sits inside a fenced code block (including its opening and closing lines).
function insideFencedCode(text, offset) {
    let pos = 0;
    let open = null;
    for (const line of text.split('\n')) {
        const lineStart = pos;
        pos += line.length + 1;
        const fence = line.match(/^ {0,3}(?:\s*(?:[-*+]|\d+[.)])\s+)?(`{3,}|~{3,})(.*)$/) || line.match(/^\s*(`{3,}|~{3,})(.*)$/);
        if (!open) {
            if (fence && !(fence[1][0] === '`' && fence[2].includes('`'))) {
                open = { char: fence[1][0], length: fence[1].length, start: lineStart };
                if (offset >= lineStart && offset <= lineStart + line.length) return true;
            }
            continue;
        }
        const closes = fence && fence[1][0] === open.char && fence[1].length >= open.length && !fence[2].trim();
        if (closes) {
            if (offset > open.start && offset <= lineStart) return true;
            open = null;
        }
    }
    return Boolean(open && offset > open.start);
}

function runRichCommand(id) {
    return window.PlainRichFormat ? window.PlainRichFormat.run(id) : false;
}

function runEditorCommand(id, { pane } = {}) {
    if (state.view === 'reader') return false;
    const active = document.activeElement;
    if (active && active !== elements.markdownEditor && active !== elements.richEditor &&
        (active.matches?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])') || active.closest?.('dialog, [role="dialog"]'))) return false;
    const target = pane || (active === elements.markdownEditor ? 'markdown'
        : active === elements.richEditor ? 'rich' : activeFormat());
    return target === 'markdown' ? runSourceCommand(id) : runRichCommand(id);
}

function runFormattingCommand(command) {
    runEditorCommand(TOOLBAR_COMMAND_IDS[command] || command, { pane: activeFormat() });
}

function editorCommandFor(event) {
    if (event.altKey && !event.shiftKey) {
        if (event.code === 'KeyC') return 'code';
        if (/^Digit[1-6]$/.test(event.code)) return `h${event.code.slice(5)}`;
        return event.code === 'Digit0' ? 'paragraph' : '';
    }
    if (event.altKey) return '';
    const key = event.key.toLowerCase();
    if (!event.shiftKey) return { b: 'bold', i: 'italic', k: 'link', u: 'underline' }[key] || '';
    if (key === 'x') return 'strike';
    if (key === 'k') return 'fencedCode';
    return { Digit7: 'orderedList', Digit8: 'bulletList', Digit9: 'taskList' }[event.code] || '';
}

// ---- Jump to heading ----

let jumpItems = [];
let jumpVisible = [];
let jumpIndex = 0;
let jumpReturnFocus = null;

function headingLabel(token) {
    try {
        const html = sanitizeHtml(marked.parseInline(token.text || ''));
        const text = new DOMParser().parseFromString(html, 'text/html').body.textContent;
        return text.replace(/\s+/g, ' ').trim() || 'Untitled heading';
    } catch {
        return String(token.text || '').trim() || 'Untitled heading';
    }
}

// Headings come from the Markdown parser, so code blocks never contribute.
function parseHeadings(markdown) {
    if (typeof marked === 'undefined' || typeof marked.lexer !== 'function' || !markdown) return [];
    let tokens;
    try { tokens = marked.lexer(markdown); } catch { return []; }
    const found = [];
    let line = 0;
    const visit = (token, context) => {
        if (token.type === 'heading') {
            let at = context ? -1 : line;
            if (context) {
                const needle = String(token.raw).split('\n')[0].trim();
                for (let i = context.from; i < context.lines.length; i += 1) {
                    if (context.lines[i].includes(needle)) {
                        at = context.start + i;
                        context.from = i + 1;
                        break;
                    }
                }
            }
            found.push({ index: found.length, level: token.depth, label: headingLabel(token), line: at });
        } else if (token.type === 'blockquote' || token.type === 'list') {
            const inner = context || { start: line, lines: String(token.raw).split('\n'), from: 0 };
            const children = token.type === 'list' ? token.items.flatMap((item) => item.tokens || []) : token.tokens || [];
            children.forEach((child) => visit(child, inner));
        }
    };
    tokens.forEach((token) => {
        visit(token, null);
        line += (String(token.raw).match(/\n/g) || []).length;
    });
    return found;
}

function jumpOpen() {
    return !elements.jumpOverlay.hidden;
}

function normalizeSearch(value) {
    return String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase();
}

function renderJumpList() {
    const query = normalizeSearch(elements.jumpInput.value.trim());
    jumpVisible = query ? jumpItems.filter((item) => normalizeSearch(item.label).includes(query)) : jumpItems.slice();
    jumpIndex = Math.min(jumpIndex, Math.max(0, jumpVisible.length - 1));
    elements.jumpList.replaceChildren();
    jumpVisible.forEach((item, position) => {
        const option = document.createElement('li');
        option.className = 'jump-item';
        option.id = `jumpOption${position}`;
        option.setAttribute('role', 'option');
        option.dataset.level = String(item.level);
        option.textContent = item.label;
        option.addEventListener('mousedown', (event) => event.preventDefault());
        option.addEventListener('click', () => chooseJump(position));
        elements.jumpList.appendChild(option);
    });
    elements.jumpEmpty.hidden = jumpVisible.length > 0;
    if (!jumpVisible.length) {
        elements.jumpEmpty.textContent = jumpItems.length ? 'No headings match your filter.' : 'This document has no headings yet.';
    }
    markJumpSelection();
}

function markJumpSelection() {
    [...elements.jumpList.children].forEach((option, position) => {
        option.setAttribute('aria-selected', String(position === jumpIndex));
        if (position === jumpIndex) option.scrollIntoView({ block: 'nearest' });
    });
    if (jumpVisible.length) elements.jumpInput.setAttribute('aria-activedescendant', `jumpOption${jumpIndex}`);
    else elements.jumpInput.removeAttribute('aria-activedescendant');
}

function openJump() {
    closeOutlineDrawer({ restore: false });
    if (jumpOpen()) return;
    if (state.settingsOpen) closeSettings();
    jumpReturnFocus = document.activeElement;
    jumpItems = parseHeadings(state.markdown);
    jumpIndex = 0;
    elements.jumpInput.value = '';
    elements.jumpOverlay.hidden = false;
    renderJumpList();
    elements.jumpInput.focus();
}

function closeJump({ restore = true } = {}) {
    if (!jumpOpen()) return;
    elements.jumpOverlay.hidden = true;
    if (restore && jumpReturnFocus?.isConnected) jumpReturnFocus.focus?.();
    jumpReturnFocus = null;
}

function toggleJump() {
    if (jumpOpen()) closeJump();
    else openJump();
}

function chooseJump(position) {
    const item = jumpVisible[position];
    if (!item) return;
    const returnFocus = jumpReturnFocus;
    closeJump({ restore: false });
    jumpToHeading(item, returnFocus);
}

function jumpToHeading(item, returnFocus, list = jumpItems) {
    if (state.view === 'reader') {
        const headings = [...elements.readerContent.querySelectorAll('h1, h2, h3, h4, h5, h6')];
        let target = headings.length === list.length ? headings[item.index] : null;
        if (!target) {
            const nth = list.filter((other) => other.index < item.index && other.label === item.label).length;
            target = headings.filter((heading) => heading.textContent.replace(/\s+/g, ' ').trim() === item.label)[nth];
        }
        if (!target) {
            announce('Heading not found');
            returnFocus?.focus?.();
            return;
        }
        window.PlainNavigation?.mark?.();
        window.PlainNavigation?.reveal?.(target);
        target.scrollIntoView({ block: 'start' });
        target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
        return;
    }
    if (activeFormat() === 'rich') {
        const heading = elements.richEditor.querySelectorAll('h1, h2, h3, h4, h5, h6')[item.index];
        if (!heading) {
            announce('Could not locate that heading');
            returnFocus?.focus?.();
            return;
        }
        elements.richEditor.focus({ preventScroll: true });
        const range = document.createRange();
        range.selectNodeContents(heading);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        heading.scrollIntoView({ block: 'start' });
        return;
    }
    const lines = getMarkdownEditorText().split('\n');
    let line = item.line;
    if (line < 0 || line >= lines.length) {
        const needle = item.label;
        line = lines.findIndex((text) => /^\s{0,3}#{1,6}\s/.test(text) && text.includes(needle));
    }
    if (line < 0) {
        announce('Could not locate that heading in the Markdown');
        returnFocus?.focus?.();
        return;
    }
    let start = 0;
    for (let i = 0; i < line; i += 1) start += lines[i].length + 1;
    const end = start + lines[line].length;
    elements.markdownEditor.focus();
    setMarkdownSelection(start, end);
    scrollMarkdownTo(start, end);
}

function handleJumpKeydown(event) {
    if (event.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (!jumpVisible.length) return;
        jumpIndex = (jumpIndex + (event.key === 'ArrowDown' ? 1 : -1) + jumpVisible.length) % jumpVisible.length;
        markJumpSelection();
    } else if (event.key === 'Enter') {
        event.preventDefault();
        chooseJump(jumpIndex);
    } else if (event.key === 'Tab') {
        event.preventDefault();
    }
}

// ---- Document outline ----
// A quiet left rail built from parseHeadings(); clicks reuse jumpToHeading() so Reader, rich and
// Markdown stay on the same heading identity. Rebuilds only when the heading list changes.

const OUTLINE_QUERY = window.matchMedia('(min-width: 900px)');
let outlineItems = [];
let outlineSignature = null;
let outlineTimer = null;
let outlineForced = false;
let outlineDrawerOpen = false;
let outlineReturnFocus = null;
let outlineMapper = null;
let outlineMapperObserver = null;
let outlineFrame = 0;
let outlineActive = -1;
let outlineOffsets = null;
let outlineOffsetsFor = null;

function outlineWide() {
    return OUTLINE_QUERY.matches;
}

function outlineNeeded() {
    return outlineWide() ? !state.preferences.outlineHidden : outlineDrawerOpen;
}

function outlineBackground() {
    return [document.getElementById('wordmarkStrip'), elements.findBar, document.querySelector('.doc-stage'), document.querySelector('.statusbar')].filter(Boolean);
}

function outlineVisible() {
    if (!outlineWide()) return outlineDrawerOpen;
    return !state.preferences.outlineHidden && (outlineItems.length > 0 || outlineForced);
}

function renderOutlineChrome() {
    const visible = outlineVisible();
    elements.outlinePanel.hidden = !visible;
    const modal = visible && !outlineWide();
    elements.outlineBackdrop.hidden = !modal;
    const panel = elements.outlinePanel;
    if (modal) {
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'true');
        panel.setAttribute('aria-label', 'Document outline');
    } else {
        panel.removeAttribute('role');
        panel.removeAttribute('aria-modal');
        panel.removeAttribute('aria-label');
    }
    for (const el of outlineBackground()) el.inert = modal;
    elements.outlineButton.setAttribute('aria-expanded', String(visible));
    elements.outlineButton.title = platformLabel(`${visible ? 'Hide' : 'Show'} outline  ⌘⌥O`);
}

function renderOutlineList() {
    const list = elements.outlineList;
    const focusedIndex = list.contains(document.activeElement) ? Number(document.activeElement.dataset.index) : -1;
    const minLevel = outlineItems.reduce((min, item) => Math.min(min, item.level), 6);
    list.replaceChildren(...outlineItems.map((item) => {
        const row = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'outline-item';
        button.dataset.level = String(item.level);
        button.dataset.depth = String(Math.min(5, item.level - minLevel));
        button.dataset.index = String(item.index);
        button.title = item.label;
        button.textContent = item.label;
        row.appendChild(button);
        return row;
    }));
    list.hidden = outlineItems.length === 0;
    elements.outlineEmpty.hidden = outlineItems.length > 0;
    outlineActive = -1;
    if (focusedIndex >= 0) list.querySelector(`[data-index="${Math.min(focusedIndex, outlineItems.length - 1)}"]`)?.focus({ preventScroll: true });
}

function refreshOutline() {
    clearTimeout(outlineTimer);
    outlineTimer = null;
    if (!outlineNeeded()) {
        outlineSignature = null;
        renderOutlineChrome();
        return;
    }
    outlineItems = parseHeadings(state.markdown);
    const signature = outlineItems.map((item) => `${item.level}:${item.label}`).join('\n');
    if (signature !== outlineSignature) {
        outlineSignature = signature;
        renderOutlineList();
    }
    renderOutlineChrome();
    scheduleOutlineActive();
}

function scheduleOutline() {
    if (!outlineNeeded()) return;
    clearTimeout(outlineTimer);
    outlineTimer = setTimeout(refreshOutline, 160);
}

function outlineSource() {
    if (state.view === 'reader') return 'reader';
    return activeFormat();
}

function outlineMarkdownOffsets() {
    if (outlineOffsetsFor === state.markdown && outlineOffsets) return outlineOffsets;
    const lines = state.markdown.split('\n');
    const starts = [];
    let at = 0;
    lines.forEach((text) => { starts.push(at); at += text.length + 1; });
    outlineOffsets = outlineItems.map((item) => (item.line >= 0 && item.line < lines.length ? starts[item.line] : -1));
    outlineOffsetsFor = state.markdown;
    return outlineOffsets;
}

function computeOutlineActive() {
    const source = outlineSource();
    const container = source === 'reader' ? elements.readerView : source === 'markdown' ? elements.markdownEditor : elements.richEditor;
    const box = container.getBoundingClientRect();
    if (!box.height) return -1;
    const line = box.top + Math.min(96, box.height * 0.25);
    let tops;
    if (source === 'markdown') {
        if (outlineMapperObserver) {
            if (outlineMapperObserver.takeRecords().length) outlineMapper = null;
        } else outlineMapper = null;
        if (!outlineMapper) outlineMapper = createFindRangeMapper(elements.markdownEditor);
        const mapper = outlineMapper;
        tops = outlineMarkdownOffsets().map((start) => {
            const range = start >= 0 ? mapper(start, start + 1) : null;
            return range ? range.getBoundingClientRect().top : Infinity;
        });
    } else {
        const root = source === 'reader' ? elements.readerContent : elements.richEditor;
        const headings = root.querySelectorAll('h1, h2, h3, h4, h5, h6');
        if (headings.length !== outlineItems.length) return -1;
        tops = Array.from(headings, (heading) => (heading.classList.contains('section-collapsed') ? Infinity : heading.getBoundingClientRect().top));
    }
    let active = -1;
    for (let i = 0; i < tops.length; i += 1) if (tops[i] <= line) active = i;
    if (container.scrollTop > 0 && container.scrollTop + container.clientHeight >= container.scrollHeight - 2 && tops.length) active = tops.length - 1;
    return active;
}

function setOutlineActive(index) {
    if (index === outlineActive) return;
    const buttons = elements.outlineList.children;
    if (buttons[outlineActive]) buttons[outlineActive].firstChild.removeAttribute('aria-current');
    outlineActive = index;
    const button = buttons[index]?.firstChild;
    if (!button) return;
    button.setAttribute('aria-current', 'true');
    const list = elements.outlineList.getBoundingClientRect();
    const rect = button.getBoundingClientRect();
    if (rect.top < list.top) elements.outlineList.scrollTop -= list.top - rect.top + 8;
    else if (rect.bottom > list.bottom) elements.outlineList.scrollTop += rect.bottom - list.bottom + 8;
}

function updateOutlineActive() {
    outlineFrame = 0;
    if (!outlineVisible() || !outlineItems.length) return;
    setOutlineActive(computeOutlineActive());
}

function scheduleOutlineActive() {
    if (outlineFrame || !outlineVisible()) return;
    outlineFrame = requestAnimationFrame(updateOutlineActive);
}

function openOutlineDrawer() {
    if (outlineDrawerOpen) return;
    outlineReturnFocus = document.activeElement;
    outlineDrawerOpen = true;
    refreshOutline();
    updateOutlineActive();
    (elements.outlineList.querySelector('[aria-current="true"]') || elements.outlineList.querySelector('button') || elements.outlineClose).focus();
}

function closeOutlineDrawer({ restore = true } = {}) {
    if (!outlineDrawerOpen) return;
    outlineDrawerOpen = false;
    renderOutlineChrome();
    const target = outlineReturnFocus?.isConnected && outlineReturnFocus !== document.body ? outlineReturnFocus : elements.outlineButton;
    outlineReturnFocus = null;
    if (restore) target.focus?.();
}

function toggleOutline() {
    if (!outlineWide()) {
        if (outlineDrawerOpen) closeOutlineDrawer();
        else openOutlineDrawer();
        return;
    }
    if (outlineVisible()) {
        state.preferences.outlineHidden = true;
    } else {
        state.preferences.outlineHidden = false;
        outlineForced = true;
    }
    savePreferences();
    refreshOutline();
}

function chooseOutline(index) {
    const item = outlineItems[index];
    if (!item) return;
    setOutlineActive(index);
    if (!outlineWide()) closeOutlineDrawer({ restore: false });
    jumpToHeading(item, elements.outlineButton, outlineItems);
}

function bindOutlineEvents() {
    elements.outlineButton.addEventListener('click', toggleOutline);
    elements.outlineClose.addEventListener('click', () => closeOutlineDrawer());
    elements.outlineBackdrop.addEventListener('click', () => closeOutlineDrawer());
    elements.outlineList.addEventListener('click', (event) => {
        const button = event.target.closest('.outline-item');
        if (button) chooseOutline(Number(button.dataset.index));
    });
    elements.outlinePanel.addEventListener('keydown', (event) => {
        if (event.key !== 'Tab' || !outlineDrawerOpen) return;
        const focusable = [...elements.outlinePanel.querySelectorAll('button')].filter((b) => !b.disabled && b.offsetParent !== null);
        if (!focusable.length) return;
        const at = focusable.indexOf(document.activeElement);
        const next = focusable[(at + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length];
        event.preventDefault();
        next.focus();
    });
    elements.outlineList.addEventListener('keydown', (event) => {
        const keys = { ArrowDown: 1, ArrowUp: -1, Home: 'first', End: 'last' };
        if (!(event.key in keys) || event.altKey || event.metaKey || event.ctrlKey) return;
        const buttons = [...elements.outlineList.querySelectorAll('.outline-item')];
        const at = buttons.indexOf(document.activeElement);
        if (at < 0) return;
        event.preventDefault();
        const move = keys[event.key];
        const next = move === 'first' ? 0 : move === 'last' ? buttons.length - 1 : Math.min(buttons.length - 1, Math.max(0, at + move));
        buttons[next].focus();
    });
    elements.readerView.addEventListener('scroll', scheduleOutlineActive, { passive: true });
    elements.editView.addEventListener('scroll', (event) => {
        if (event.target !== elements.markdownEditor && event.target !== elements.richEditor) return;
        scheduleOutlineActive();
    }, { capture: true, passive: true });
    if (typeof MutationObserver === 'function') {
        outlineMapperObserver = new MutationObserver(() => { outlineMapper = null; });
        outlineMapperObserver.observe(elements.markdownEditor, { childList: true, characterData: true, subtree: true });
    }
    elements.editView.addEventListener('focusin', (event) => {
        if (event.target !== elements.markdownEditor && event.target !== elements.richEditor) return;
        scheduleOutlineActive();
    });
    OUTLINE_QUERY.addEventListener?.('change', () => {
        const hadFocus = elements.outlinePanel.contains(document.activeElement);
        outlineDrawerOpen = false;
        refreshOutline();
        if (hadFocus) elements.outlineButton.focus();
    });
}

// ---- Copy formatted, print, shortcut help ----

async function copyFormatted() {
    if (!state.markdown) {
        announce('Nothing to copy yet');
        return;
    }
    if (state.view !== 'reader') renderReader();
    const clone = elements.readerContent.cloneNode(true);
    window.PlainNavigation?.cleanCopy?.(clone);
    clone.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
    clone.querySelectorAll('img[data-asterism-relative-src]').forEach((image) => {
        if (!image.getAttribute('src')) image.setAttribute('src', image.getAttribute('data-asterism-relative-src'));
    });
    const html = sanitizeHtml(clone.innerHTML);
    const text = window.PlainNavigation?.copyText?.() ?? (elements.readerContent.innerText || elements.readerContent.textContent || '');
    try {
        if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
            await navigator.clipboard.write([new ClipboardItem({
                'text/html': new Blob([html], { type: 'text/html' }),
                'text/plain': new Blob([text], { type: 'text/plain' })
            })]);
            announce('Formatted text copied');
            return;
        }
    } catch (error) {
        console.warn('Rich clipboard write failed:', error);
    }
    const selection = window.getSelection();
    const saved = selection.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    const focused = document.activeElement;
    let copied = false;
    const holder = document.createElement('div');
    holder.setAttribute('aria-hidden', 'true');
    holder.style.cssText = 'position:fixed;left:-9999px;top:0;width:40rem;user-select:text;-webkit-user-select:text;';
    holder.innerHTML = html;
    document.body.append(holder);
    try {
        const range = document.createRange();
        range.selectNodeContents(holder);
        selection.removeAllRanges();
        selection.addRange(range);
        copied = document.execCommand('copy');
    } catch {
        copied = false;
    }
    holder.remove();
    selection.removeAllRanges();
    if (focused && focused !== document.body && document.contains(focused)) focused.focus({ preventScroll: true });
    if (saved) selection.addRange(saved);
    announce(copied ? 'Formatted text copied' : 'Could not copy formatted text · select the text and copy it, or use Copy Markdown');
}

function printDocument() {
    if (!state.markdown) {
        announce('Nothing to print yet');
        return;
    }
    // PlainAppearance renders the Reader, waits for images, adds the optional running header and restores the view.
    if (window.PlainAppearance?.print) {
        return window.PlainAppearance.print();
    }
    const previousView = state.view;
    if (previousView !== 'reader') renderReader();
    const restore = () => {
        window.removeEventListener('afterprint', restore);
        if (previousView !== 'reader' && state.view === previousView) renderViewSwitch();
    };
    window.addEventListener('afterprint', restore);
    window.print();
}

const SHORTCUTS = [
    ['Bold', ['Mod', 'B']], ['Italic', ['Mod', 'I']], ['Underline', ['Mod', 'U']], ['Link', ['Mod', 'K']],
    ['Strikethrough', ['Mod', 'Shift', 'X']], ['Inline code', ['Mod', 'Alt', 'C']], ['Code block', ['Mod', 'Shift', 'K']],
    ['Heading 1–6', ['Mod', 'Alt', '1–6']], ['Paragraph', ['Mod', 'Alt', '0']],
    ['Numbered list', ['Mod', 'Shift', '7']], ['Bulleted list', ['Mod', 'Shift', '8']], ['Task list', ['Mod', 'Shift', '9']],
    ['Heading as you type', ['#', 'Space']], ['List as you type', ['-', 'Space']], ['Quote as you type', ['>', 'Space']],
    ['Indent, or next table cell', ['Tab']], ['Outdent, or previous cell', ['Shift', 'Tab']], ['Leave the text', ['Esc', 'Tab']],
    ['Find', ['Mod', 'F']], ['Next / previous', ['Mod', 'G']], ['Replace', ['Alt', 'Mod', 'F']],
    ['Jump to heading', ['Mod', 'Shift', 'O']], ['Toggle outline', ['Mod', 'Alt', 'O']], ['Read / Edit', ['Mod', 'E']], ['Switch Rich text / Markdown', ['Mod', 'Shift', 'E']],
    ['Open file', ['Mod', 'O']], ['Save', ['Mod', 'S']], ['Save As', ['Mod', 'Shift', 'S']],
    ['Copy Markdown', ['Mod', 'Shift', 'C']], ['Print', ['Mod', 'P']], ['Export PDF', ['Mod', 'Shift', 'P']], ['New document', ['Mod', 'N']],
    ['Focus mode', ['Mod', 'Shift', 'D']], ['Recent files', ['Mod', 'Shift', 'R']], ['History back', ['Mod', '[']],
    ['Settings', ['Mod', ',']], ['Shortcut help', ['Mod', '/']]
];

function platformKey(token) {
    if (IS_MAC) return { Mod: '⌘', Shift: '⇧', Alt: '⌥' }[token] || token;
    return { Mod: 'Ctrl' }[token] || token;
}

function platformLabel(text) {
    return IS_MAC ? text : String(text).replace(/⌘/g, 'Ctrl+').replace(/⇧/g, 'Shift+').replace(/⌥/g, 'Alt+');
}

function renderShortcutList() {
    elements.shortcutList.replaceChildren();
    SHORTCUTS.filter(([name]) => name !== 'Recent files' || window.desktopBridge?.listRecentFiles).forEach(([name, keys]) => {
        const row = document.createElement('div');
        const term = document.createElement('dt');
        term.textContent = name;
        const definition = document.createElement('dd');
        keys.forEach((token) => {
            const key = document.createElement('kbd');
            key.textContent = platformKey(token);
            definition.appendChild(key);
        });
        row.append(term, definition);
        elements.shortcutList.appendChild(row);
    });
    if (!IS_MAC) {
        document.querySelectorAll('[title]').forEach((node) => { node.title = platformLabel(node.title); });
        elements.emptyState.querySelectorAll('kbd').forEach((node) => { node.textContent = platformLabel(node.textContent); });
    }
}

function showShortcutHelp() {
    closeJump({ restore: false });
    if (!state.settingsOpen) openSettings();
    requestAnimationFrame(() => {
        elements.shortcutsHeading.scrollIntoView({ block: 'start' });
        elements.shortcutsHeading.focus({ preventScroll: true });
    });
}

async function checkFolderForDocument() {
    if (!browserFolderLinked || !browserDocument) return;
    const doc = browserDocument;
    try {
        if (await browserFiles.pathForDocument(doc)) return;
    } catch { /* treat as outside the folder */ }
    if (browserDocument !== doc) return;
    browserFolderLinked = false;
    localImageCache.clear();
    elements.linkFolderButton.textContent = 'Link folder…';
    announce('This document is outside the linked folder · link its folder again');
}

async function linkFolder() {
    if (!browserFiles?.chooseFolder) return;
    try {
        const result = await browserFiles.chooseFolder();
        if (!result || result.canceled || result.unavailable) return;
        if (browserDocument) {
            const relative = await browserFiles.pathForDocument(browserDocument);
            if (!relative) {
                browserFolderLinked = false;
                elements.linkFolderButton.textContent = 'Link folder…';
                announce('That folder does not contain this document · choose its folder or a parent');
                return;
            }
        }
        browserFolderLinked = true;
        localImageCache.clear();
        renderRichFromMarkdown();
        if (state.view === 'reader') renderReader();
        elements.linkFolderButton.textContent = 'Folder linked';
        announce(browserDocument ? 'Folder linked · nearby images and links can open' : 'Folder linked · open or save a file inside it to use nearby images');
    } catch (error) {
        console.error('Folder link failed:', error);
        announce(fileErrorMessage(error, 'read'));
    }
}

function isTypingTarget(target) {
    return Boolean(target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));
}

function handleEscape(event) {
    if (linkDialogOpen()) {
        event.preventDefault();
        closeLinkDialog();
        return;
    }
    if ([elements.markdownEditor, elements.richEditor].includes(document.activeElement)) tabReleased = true;
    if (jumpOpen()) closeJump();
    else if (state.settingsOpen && !elements.clearConfirm.hidden) closeClearConfirm();
    else if (state.settingsOpen) closeSettings();
    else if (outlineDrawerOpen) {
        event.preventDefault();
        closeOutlineDrawer();
    }
    else if (state.findOpen) closeFind();
    else if (state.view === 'reader' && !event.defaultPrevented) closeReader({ save: true });
}

function handleGlobalKeydown(event) {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
        handleEscape(event);
        return;
    }
    if (linkDialogOpen()) {
        if (event.key === 'Tab') {
            const focusable = Array.from(elements.linkDialog.querySelectorAll('input, button')).filter((node) => node.getClientRects().length);
            const index = focusable.indexOf(document.activeElement);
            const next = focusable[(index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length];
            event.preventDefault();
            next.focus();
        }
        return;
    }
    const wasReleased = tabReleased;
    if (event.key !== 'Shift') tabReleased = false; // Shift comes first in Shift+Tab
    const modifier = event.metaKey || event.ctrlKey;
    const platformMod = IS_MAC ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    const key = event.key.toLowerCase();
    const dialogOpen = state.settingsOpen || jumpOpen();

    if (platformMod && !event.altKey && (event.key === '/' || event.code === 'Slash') && !event.shiftKey) {
        event.preventDefault();
        showShortcutHelp();
        return;
    }
    if (!modifier && !event.altKey && event.key === '?' && !dialogOpen && !isTypingTarget(event.target)) {
        event.preventDefault();
        showShortcutHelp();
        return;
    }
    if (platformMod && event.shiftKey && !event.altKey && key === 'o') {
        event.preventDefault();
        toggleJump();
        return;
    }
    if (dialogOpen) {
        if (modifier && key === ',' && !jumpOpen()) {
            event.preventDefault();
            toggleSettings();
        }
        return;
    }

    if (modifier && event.altKey && !event.shiftKey && event.code === 'KeyO' && !event.getModifierState?.('AltGraph')) {
        event.preventDefault();
        toggleOutline();
        return;
    }

    const inFindInput = [elements.findInput, elements.replaceInput].includes(document.activeElement);
    const inEditor = document.activeElement === elements.richEditor || document.activeElement === elements.markdownEditor;
    if (platformMod && inEditor && state.view === 'edit') {
        const command = editorCommandFor(event);
        if (command) {
            event.preventDefault();
            runEditorCommand(command);
            return;
        }
    }
    if (event.key === 'Enter' && !modifier && !event.altKey && !event.shiftKey && !event.isComposing && event.keyCode !== 229 &&
        document.activeElement === elements.markdownEditor && state.view === 'edit') {
        const { start, end } = markdownSelectionOffsets();
        const text = getMarkdownEditorText();
        if (insideFencedCode(text, start) || insideFencedCode(text, end)) return;
        if (runSourceCommand('continueList', { quiet: true })) event.preventDefault();
        return;
    }
    if (event.key === 'Tab' && !modifier && !event.altKey && document.activeElement === elements.markdownEditor && !wasReleased) {
        if (runSourceCommand(event.shiftKey ? 'outdent' : 'indent', { quiet: true })) event.preventDefault();
        return;
    }
    if (modifier && key === 'z' && !inFindInput && state.view !== 'reader' && !state.replacementNativeUndo && event.shiftKey && state.replacementRedoMarkdown !== null) {
        event.preventDefault();
        redoReplacement();
    } else if (modifier && key === 'z' && !inFindInput && state.view !== 'reader' && !state.replacementNativeUndo && !event.shiftKey && state.replacementUndoMarkdown !== null) {
        event.preventDefault();
        undoReplacement();
    } else if (modifier && key === 'f') {
        event.preventDefault();
        openFind({ replace: event.altKey });
    } else if (modifier && key === 'g') {
        event.preventDefault();
        moveFind(event.shiftKey ? -1 : 1);
    } else if (modifier && event.shiftKey && key === 'c') {
        event.preventDefault();
        copyMarkdown();
    } else if (modifier && key === ',') {
        event.preventDefault();
        toggleSettings();
    } else if (modifier && event.shiftKey && !event.altKey && key === 'e') {
        event.preventDefault();
        toggleFormat();
    } else if (modifier && key === 'e') {
        event.preventDefault();
        toggleReader();
    } else if (platformMod && !event.shiftKey && !event.altKey && key === 'p') {
        event.preventDefault();
        printDocument();
    } else if (modifier && key === 'o') {
        event.preventDefault();
        openDocument();
    } else if (modifier && key === 's') {
        event.preventDefault();
        saveMarkdown({ saveAs: event.shiftKey });
    } else if (modifier && key === 'n') {
        event.preventDefault();
        clearNow({ confirmNew: true });
    }
}

/** Open a dropped file with its link to the original where the browser or the Mac app can give one. */
async function openDroppedFile(dataTransfer) {
    const file = dataTransfer?.files?.[0];
    if (!file) return;
    // A drop can only be read during its own event, so ask for the handle before anything waits.
    const item = Array.from(dataTransfer.items || []).find((entry) => entry.kind === 'file');
    const canLink = !window.desktopBridge && browserFiles?.supported && browserFiles.openHandle;
    const pending = window.desktopBridge?.openDroppedFile ? window.desktopBridge.openDroppedFile(file)
        : canLink ? item?.getAsFileSystemHandle?.()?.then((handle) => browserFiles.openHandle(handle)) : null;
    try {
        const linked = await pending;
        if (linked) {
            loadDocumentData(linked);
            return;
        }
    } catch (error) {
        console.warn('Opening the dropped file as a copy:', error);
    }
    loadBrowserFile(file);
}

function setDragOverlay(visible) {
    elements.dragOverlay.hidden = !visible;
}

function setupDragAndDrop() {
    window.addEventListener('dragenter', (event) => {
        event.preventDefault();
        state.dragDepth += 1;
        setDragOverlay(true);
    });
    window.addEventListener('dragover', (event) => event.preventDefault());
    window.addEventListener('dragleave', (event) => {
        event.preventDefault();
        state.dragDepth = Math.max(0, state.dragDepth - 1);
        if (state.dragDepth === 0) setDragOverlay(false);
    });
    window.addEventListener('drop', (event) => {
        if (event.defaultPrevented) return;
        event.preventDefault();
        state.dragDepth = 0;
        setDragOverlay(false);
        openDroppedFile(event.dataTransfer);
    });
}

const NATIVE_FORMAT_IDS = { paragraph: 'paragraph', blockquote: 'blockquote', fencedCode: 'fencedCode', strike: 'strike' };

function setupDesktopIntegration() {
    if (window.desktopBridge?.isElectron) document.body.classList.add('is-desktop');
    if (window.desktopBridge?.isTauri) {
        document.body.classList.add('is-tauri');
        elements.wordmarkStrip.addEventListener('mousedown', (event) => {
            if (event.button === 0 && !event.target.closest('button')) window.desktopBridge.startDragging?.();
        });
    }

    window.desktopBridge?.onMenuAction?.((action) => {
        if (action === 'open-settings') openSettings();
        else if (action === 'new-document') clearNow({ confirmNew: true });
        else if (action === 'open-document') openDocument();
        else if (action === 'save-output') saveMarkdown();
        else if (action === 'save-as') saveMarkdown({ saveAs: true });
        else if (action === 'find') openFind();
        else if (action === 'replace') openFind({ replace: true });
        else if (action === 'find-next') moveFind(1);
        else if (action === 'find-previous') moveFind(-1);
        else if (action === 'jump-heading' || action === 'jump-to-heading') toggleJump();
        else if (action === 'toggle-outline') {
            if (!jumpOpen() && !state.settingsOpen) toggleOutline();
        }
        else if (action === 'toggle-reader') toggleReader();
        else if (action === 'toggle-format') toggleFormat();
        else if (action === 'print-document' || action === 'print') printDocument();
        else if (action === 'copy-formatted') copyFormatted();
        else if (action === 'show-shortcuts') showShortcutHelp();
        else if (typeof action === 'string' && (action.startsWith('format-') || action.startsWith('format:'))) {
            const id = NATIVE_FORMAT_IDS[action.slice(7)] || action.slice(7);
            if (!jumpOpen() && !state.settingsOpen) runEditorCommand(id);
        }
    });

    window.desktopBridge?.onOpenFile?.((fileData) => loadDocumentData(fileData));
    window.desktopBridge?.onOpenFileFailed?.(() => announce('Could not open this file'));
    window.desktopBridge?.onFileDrag?.((over) => setDragOverlay(over));
}

function bindEvents() {
    elements.linkDialog.addEventListener('submit', (event) => {
        event.preventDefault();
        submitLinkDialog();
    });
    elements.linkCancel.addEventListener('click', () => closeLinkDialog());
    document.addEventListener('pointerdown', (event) => {
        if (linkDialogOpen() && !elements.linkDialog.contains(event.target)) closeLinkDialog({ restore: false });
    });
    elements.richEditor.addEventListener('beforeinput', (event) => blockRichMutation(event));
    elements.richEditor.addEventListener('input', (event) => {
        if (event.target?.matches?.('input[type="checkbox"]')) return;
        // A command made of several edits is saved once, when it finishes.
        if (insertingRich || window.PlainRichFormat?.running()) return;
        if (blockRichMutation()) {
            renderRichFromMarkdown();
            return;
        }
        syncFromRich({ history: /^history/.test(event.inputType) });
        enableRichTasks();
    });
    elements.richEditor.addEventListener('click', (event) => {
        const box = event.target;
        if (!box?.matches?.(TASK_BOX)) return;
        if (blockRichMutation(event)) return;
        // Cancel the native toggle (keeps property and attribute in agreement) and replace the
        // box in one native edit transaction so undo/redo restore it.
        event.preventDefault();
        toggleRichTask(box);
    });
    elements.richEditor.addEventListener('compositionstart', (event) => blockRichMutation(event));
    elements.richEditor.addEventListener('drop', (event) => {
        if (blockRichMutation(event)) {
            state.dragDepth = 0;
            setDragOverlay(false);
        }
    });
    elements.richEditor.addEventListener('paste', insertRichClipboard);
    elements.richEditor.addEventListener('focus', () => {
        refreshFind({ reset: true });
        elements.richPane.classList.add('is-focused');
        renderEmptyState();
    });
    elements.richEditor.addEventListener('blur', () => setTimeout(() => {
        if (document.activeElement === elements.richEditor) return;
        elements.richPane.classList.remove('is-focused');
        renderEmptyState();
    }, 120));
    elements.markdownEditor.addEventListener('input', syncFromMarkdown);
    elements.markdownEditor.addEventListener('paste', insertPlainClipboard);
    elements.markdownEditor.addEventListener('scroll', syncMarkdownScroll);
    elements.markdownEditor.addEventListener('focus', () => {
        refreshFind({ reset: true });
        elements.markdownPane.classList.add('is-focused');
    });
    elements.markdownEditor.addEventListener('blur', () => elements.markdownPane.classList.remove('is-focused'));
    // Keep the editor's focus and selection through a real mouse click on the toggle.
    elements.toggleFormatButton?.addEventListener('mousedown', (event) => event.preventDefault());
    elements.toggleFormatButton?.addEventListener('click', toggleFormat);
    // Side labels are pointer-only hit targets: clicking the active side is a no-op, the other side selects it.
    for (const [label, format] of [[elements.richLabel, 'rich'], [elements.markdownLabel, 'markdown']]) {
        label?.addEventListener('mousedown', (event) => event.preventDefault());
        label?.addEventListener('click', () => {
            if (state.view === 'edit' && activeFormat() !== format) setEditFormat(format);
        });
    }
    elements.richHelpButton.addEventListener('click', () => {
        const open = elements.richHelpButton.getAttribute('aria-expanded') === 'true';
        elements.richHelpButton.setAttribute('aria-expanded', String(!open));
        if (open) {
            if (state.sourceGuardMode === 'converted') elements.sourceGuard.querySelector('.guard-help-note')?.remove();
            else hideSourceGuard();
        }
        else if (state.sourceGuardMode === 'converted') {
            const note = document.createElement('p');
            note.className = 'guard-help-note';
            note.textContent = 'Formatted edits can simplify comments, link and footnote definitions, and YAML front matter. Markdown preserves exact source.';
            elements.sourceGuard.prepend(note);
        }
        else showSourceGuard('help');
    });
    elements.sourceGuard.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && state.sourceGuardMode === 'warning') {
            event.preventDefault();
            hideSourceGuard();
            elements.richEditor.focus();
        }
    });

    elements.linkRemove.addEventListener('click', removeLink);
    document.querySelectorAll('.format-tool[data-command]').forEach((button) => {
        button.addEventListener('mousedown', (event) => event.preventDefault());
        button.addEventListener('click', () => runFormattingCommand(button.dataset.command));
    });

    [elements.pasteButton, elements.emptyPasteButton].forEach((button) => {
        button.addEventListener('mousedown', (event) => event.preventDefault());
        button.addEventListener('click', pasteAtCursor);
    });
    elements.emptyOpenButton.addEventListener('click', openDocument);
    elements.emptyDraftsButton.addEventListener('click', showSavedDrafts);
    elements.copyButton.addEventListener('click', copyMarkdown);
    elements.copyFormattedButton.addEventListener('click', copyFormatted);
    elements.jumpButton.addEventListener('click', toggleJump);
    bindOutlineEvents();
    elements.jumpBackdrop.addEventListener('click', () => closeJump());
    elements.jumpInput.addEventListener('input', () => { jumpIndex = 0; renderJumpList(); });
    elements.jumpInput.addEventListener('keydown', handleJumpKeydown);
    elements.linkFolderButton.addEventListener('click', linkFolder);
    elements.linkFolderButton.hidden = !(browserFiles && typeof window.showDirectoryPicker === 'function' && browserFiles.chooseFolder);
    elements.downloadButton.addEventListener('click', saveMarkdown);
    elements.clearButton.addEventListener('click', handleClear);
    elements.openButton.addEventListener('click', openDocument);
    elements.viewEditButton.addEventListener('click', () => closeReader({ focus: true, save: true }));
    elements.viewReadButton.addEventListener('click', openReader);
    elements.settingsButton.addEventListener('click', openSettings);
    elements.settingsClose.addEventListener('click', closeSettings);
    elements.themeButton.addEventListener('click', cycleTheme);
    elements.settingsBackdrop.addEventListener('click', closeSettings);
    elements.clearSavedButton.addEventListener('click', askToClearSaved);
    elements.clearCancelButton.addEventListener('click', () => closeClearConfirm());
    elements.clearConfirmButton.addEventListener('click', clearSavedData);
    elements.saveCopyButton.addEventListener('click', () => saveMarkdown({ saveAs: true }));
    elements.reconnectFileButton.addEventListener('click', reconnectRecoveredFile);
    elements.fileInput.addEventListener('change', () => loadBrowserFile(elements.fileInput.files?.[0]));
    elements.readerContent.addEventListener('click', handleDocumentLinkClick);
    elements.richEditor.addEventListener('click', handleDocumentLinkClick);
    elements.findInput.addEventListener('input', () => {
        state.findQuery = elements.findInput.value;
        refreshFind({ reset: true, scroll: true });
    });
    elements.findInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            moveFind(event.shiftKey ? -1 : 1);
        }
    });
    elements.findPrevious.addEventListener('click', () => moveFind(-1));
    elements.findNext.addEventListener('click', () => moveFind(1));
    elements.findClose.addEventListener('click', closeFind);
    elements.replaceOne.addEventListener('click', replaceOneMatch);
    elements.replaceAll.addEventListener('click', replaceAllMatches);
    elements.replaceUndo.addEventListener('click', undoReplacement);
    document.addEventListener('keydown', handleGlobalKeydown);
    if (!window.desktopBridge) {
        window.addEventListener('beforeunload', (event) => {
            if (!hasUnpersistedDocument()) return;
            event.preventDefault();
            event.returnValue = '';
        });
    }
    document.addEventListener('selectionchange', renderFormatState);
    bindChromeMotion();
    systemTheme.addEventListener?.('change', () => {
        if (state.preferences.appearance === 'auto') applyTheme({ animate: true });
    });
}

// Top bar hairline only once content scrolls under it.
function updateScrolledChrome() {
    const top = state.view === 'reader'
        ? elements.readerView.scrollTop
        : activeEditorElement().scrollTop;
    elements.app.classList.toggle('is-scrolled', top > 2);
}

function bindChromeMotion() {
    [elements.richEditor, elements.markdownEditor, elements.readerView].forEach((node) => {
        node.addEventListener('scroll', updateScrolledChrome, { passive: true });
    });
    // Formatting tools recede while a person types and come back on pointer movement.
    elements.richEditor.addEventListener('keydown', (event) => {
        if (!event.metaKey && !event.ctrlKey && event.key.length === 1) elements.app.classList.add('is-typing');
    });
    document.addEventListener('pointermove', () => elements.app.classList.remove('is-typing'), { passive: true });
    document.addEventListener('pointerdown', (event) => {
        themeRevealPoint = { x: event.clientX, y: event.clientY, time: performance.now() };
    }, { capture: true, passive: true });
}

// ---- Drafts ----

/** Show a stored draft. It stays detached from any file until that file is opened again. */
function restoreDraft(snapshot) {
    state.currentFileName = typeof snapshot.name === 'string' ? snapshot.name : '';
    state.recoveredDocument = true;
    state.recoveredSourcePath = typeof snapshot.filePath === 'string' ? snapshot.filePath : '';
    state.recoveryBaseline = typeof snapshot.lastDiskContent === 'string' ? snapshot.lastDiskContent : null;
    state.recoveryLastSavedMarkdown = typeof snapshot.lastSavedMarkdown === 'string' ? snapshot.lastSavedMarkdown : '';
    state.recoveryKind = typeof snapshot.kind === 'string' ? snapshot.kind : '';
    setDocumentFromMarkdown(snapshot.markdown, { persist: false });
    state.lastSavedMarkdown = state.recoveryLastSavedMarkdown;
    state.lastDiskContent = state.recoveryBaseline ?? '';
    if (typeof snapshot.positionId === 'string' && snapshot.positionId) state.positionId = snapshot.positionId;
}

function matchingPosition(stored) {
    return stored?.version === 1 && state.positionId === stored.positionId && Number.isInteger(stored.index) &&
        stored.index >= 0 && Number.isInteger(stored.count) && Number.isFinite(stored.offset) && stored.offset >= 0 &&
        Number.isFinite(stored.fraction) && stored.fraction >= 0 && stored.fraction <= 1 ? stored : null;
}

function loadBrowserDraft() {
    const contentKeys = [STORAGE_KEYS.draftSnapshot, STORAGE_KEYS.document, STORAGE_KEYS.oldContent, STORAGE_KEYS.legacyContent];
    try {
        // A tab still running the earlier version can write these again, so look every time.
        const stored = [...contentKeys, STORAGE_KEYS.documentMeta, STORAGE_KEYS.readingPosition]
            .map((key) => [key, localStorage.getItem(key)]).filter(([, value]) => value !== null);
        if (stored.some(([key]) => contentKeys.includes(key))) {
            const saved = readJsonStorage([STORAGE_KEYS.draftSnapshot]);
            const valid = saved?.version === 1 && typeof saved.markdown === 'string';
            const name = readJsonStorage([STORAGE_KEYS.documentMeta])?.name;
            const old = valid ? saved : { version: 1, markdown: loadDocument({ migrate: false }), name: typeof name === 'string' ? name : '' };
            if (typeof old.positionId !== 'string' || !old.positionId) old.positionId = newPositionId();
            if (old.markdown || old.name) {
                try {
                    browserDrafts.importLegacy(old, readJsonStorage([STORAGE_KEYS.readingPosition]), stored);
                } catch (error) {
                    console.warn('Unable to move the earlier draft:', error);
                    browserDrafts.clear();
                    return old; // still shown, and still where it was
                }
            } else {
                stored.forEach(([key, value]) => { if (localStorage.getItem(key) === value) localStorage.removeItem(key); });
            }
        }
    } catch (error) {
        console.warn('Unable to read an earlier draft:', error);
    }
    return browserDrafts.load();
}

function setupBrowserDrafts() {
    if (!browserDrafts) return;
    const check = () => {
        renderEmptyDrafts();
        if (!browserDrafts.isGone()) return;
        // Cleared from another tab. The text is only on this page until the next edit saves it again.
        browserDrafts.forget();
        state.recoveryWriteFailed = true;
        renderStatusHint();
        if (hasUnpersistedDocument()) announce('This draft was cleared in another tab · Save to keep it');
    };
    window.addEventListener('storage', (event) => {
        if (event.storageArea === window.localStorage && (event.key === null || event.key.startsWith('plainhand.draft'))) check();
    });
    window.addEventListener('pageshow', (event) => {
        if (!event.persisted) return;
        browserDrafts.resume();
        check();
    });
    renderEmptyDrafts();
    browserDrafts.tidy();
}

function renderEmptyDrafts() {
    elements.emptyDraftsButton.hidden = !browserDrafts || Boolean(state.markdown) || browserDrafts.others().length === 0;
}

function showSavedDrafts() {
    openSettings();
    requestAnimationFrame(() => requestAnimationFrame(() => {
        elements.savedDraftsHeading.scrollIntoView({ block: 'nearest' });
        elements.savedDraftsHeading.focus({ preventScroll: true });
    }));
}

const draftDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
let deletedDrafts = new Map(); // id -> what Undo needs, until Settings closes

function draftRow(item) {
    const row = document.createElement('li');
    row.className = 'draft-item';
    row.dataset.draft = item.id;
    const words = document.createElement('div');
    words.className = 'draft-words';
    const title = document.createElement('p');
    title.className = 'draft-title';
    title.textContent = item.title;
    const detail = document.createElement('p');
    detail.className = 'draft-detail';
    words.append(title, detail);
    row.append(words);
    const action = (label, name, run) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'setting-option';
        button.textContent = label;
        button.setAttribute('aria-label', name);
        button.addEventListener('click', run);
        row.append(button);
    };
    if (item.deleted) {
        detail.textContent = 'Deleted';
        action('Undo', `Undo deleting ${item.title}`, () => restoreDeletedDraft(item.id));
        return row;
    }
    detail.textContent = [item.name && `Changes to ${item.name}`, draftDate.format(item.savedAt), item.open && 'Already open in another tab'].filter(Boolean).join(' · ');
    if (!item.open) {
        action('Open', `Open ${item.title}`, () => openSavedDraft(item.id));
        action('Delete', `Delete ${item.title}`, () => deleteSavedDraft(item));
    }
    return row;
}

async function renderSavedDrafts({ fresh = false } = {}) {
    if (!browserDrafts) return;
    if (fresh) deletedDrafts = new Map();
    const draw = () => {
        const focused = document.activeElement?.closest?.('.draft-item')?.dataset.draft;
        const items = [...browserDrafts.others(), ...[...deletedDrafts.values()].map(({ item }) => ({ ...item, deleted: true }))]
            .sort((a, b) => b.savedAt - a.savedAt);
        elements.draftList.replaceChildren(...items.map(draftRow));
        elements.savedDrafts.hidden = !items.length;
        if (focused) focusDraft(focused);
    };
    draw();
    await browserDrafts.refreshOpen();
    draw();
}

function focusDraft(id) {
    const row = [...elements.draftList.children].find((node) => node.dataset.draft === id);
    (row?.querySelector('button:last-of-type') || elements.savedDraftsHeading).focus();
}

async function deleteSavedDraft(item) {
    let undo;
    try {
        undo = await browserDrafts.remove(item.id, item.savedAt);
    } catch (error) {
        announce('Could not delete this draft');
        return;
    }
    if (undo) deletedDrafts.set(item.id, { item, undo });
    renderSavedDrafts();
    renderEmptyDrafts();
    focusDraft(item.id);
    if (undo) announce('Draft deleted', { toast: false });
    else announce('This draft was opened or changed in another tab, so it was kept');
}

function restoreDeletedDraft(id) {
    let restored;
    try {
        restored = deletedDrafts.get(id)?.undo();
    } catch (error) {
        announce('Could not bring this draft back · storage is full');
        return;
    }
    deletedDrafts.delete(id);
    renderSavedDrafts();
    renderEmptyDrafts();
    focusDraft(restored);
    announce('Draft restored', { toast: false });
}

function openSavedDraft(id) {
    if (hasUnpersistedDocument() && !window.confirm('The text on this page is not saved. Open the draft anyway?')) return;
    flushReadingPosition({ force: true });
    const snapshot = browserDrafts.openDraft(id);
    if (!snapshot) {
        announce('That draft is no longer saved');
        renderSavedDrafts();
        return;
    }
    window.PlainRecent?.beforeClear?.({ withUndo: false });
    cancelUndoOnEdit(); // Undo for an earlier New must not land in this draft
    clearReplacementUndo();
    browserDocument = null;
    checkFolderForDocument();
    localImageCache.clear();
    state.documentRevision += 1;
    state.currentFilePath = '';
    state.currentFileKind = '';
    state.fileConflict = false;
    state.recoveryWriteFailed = false;
    resetEditorViewState();
    restoreDraft(snapshot);
    renderDocName();
    renderStatusHint();
    closeSettings();
    openReader();
    resetEditorViewState();
    const position = matchingPosition(browserDrafts.loadPosition());
    if (position) restoreReadingPosition(position);
    announce('Draft opened', { toast: false });
}

function initialize() {
    if (window.desktopBridge?.appVersion) {
        document.getElementById('appVersion').textContent = 'Plainhand ' + window.desktopBridge.appVersion;
    }
    loadPreferences();
    configureConverters();
    applyTheme();
    applyTextSize();
    renderSettingsRows();
    renderShortcutList();
    renderStatusHint();
    const snapshot = browserDrafts ? loadBrowserDraft() : readJsonStorage([STORAGE_KEYS.draftSnapshot]);
    const validSnapshot = snapshot?.version === 1 && typeof snapshot.markdown === 'string';
    const savedDocument = validSnapshot ? snapshot.markdown : browserDrafts ? '' : loadDocument();
    let savedPosition = null;
    renderFormat();
    if (validSnapshot) {
        restoreDraft(snapshot);
    } else {
        const legacyMeta = browserDrafts ? null : readJsonStorage([STORAGE_KEYS.documentMeta]);
        if (typeof legacyMeta?.name === 'string' && legacyMeta.name) {
            // Legacy local drafts did not preserve a safe disk baseline; keep them detached.
            state.currentFileName = legacyMeta.name;
            state.recoveredDocument = true;
        }
        setDocumentFromMarkdown(savedDocument, { persist: false });
    }
    if (validSnapshot && snapshot.markdown && state.preferences.autoSave && !state.recoveryWriteFailed) {
        if (!browserDrafts && (typeof snapshot.positionId !== 'string' || !snapshot.positionId)) {
            // Older snapshot: add the id once, only if storage still holds exactly what was loaded.
            try {
                const current = JSON.parse(localStorage.getItem(STORAGE_KEYS.draftSnapshot));
                if (current?.version === 1 && current.markdown === snapshot.markdown && !current.positionId) {
                    localStorage.setItem(STORAGE_KEYS.draftSnapshot, JSON.stringify({ ...current, positionId: state.positionId }));
                }
            } catch (error) { /* resume is optional */ }
        }
        savedPosition = matchingPosition(browserDrafts ? browserDrafts.loadPosition() : readJsonStorage([STORAGE_KEYS.readingPosition]));
    }
    renderDocName();
    renderStatusHint();
    bindEvents();
    setupDragAndDrop();
    setupDesktopIntegration();
    renderOutlineChrome();
    if (savedDocument) openReader();
    setupReadingPosition(savedPosition);
    setupBrowserDrafts();
}

initialize();
window.PlainAppearance?.init?.();
window.PlainNavigation?.init?.();
window.PlainReadingEdit?.init?.();
window.PlainRichFormat?.init?.();
window.PlainRecent?.init?.();
