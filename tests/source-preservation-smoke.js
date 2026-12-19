// Run with ./node_modules/.bin/electron tests/source-preservation-smoke.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'plainhand-preservation-'));
app.setPath('userData', profile);

async function main() {
    await app.whenReady();
    const win = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
    const evaluate = script => win.webContents.executeJavaScript(script);
    async function edit(source, mutation, expected) {
        const result = await evaluate(`(() => {
            setDocumentFromMarkdown(${JSON.stringify(source)});
            setEditFormat('rich', { explicit: false });
            const editor = elements.richEditor;
            ${mutation};
            syncFromRich();
            return { markdown: state.markdown, guard: state.sourceGuardMode };
        })()`);
        assert.equal(result.guard, '', `edit must be allowed for ${JSON.stringify(source)}`);
        assert.equal(result.markdown, expected);
    }
    try {
        await win.loadFile(path.join(__dirname, '..', 'index.html'));
        const source = '\n\nA Setext heading\n===============  \n\n\n+ list one\n+ list two\n\n~~~js\nlet x = 1;  \n~~~\n\n\nA hard break  \nsecond line\n\n __bold__ and _old text_ and `code`.  \n\n';
        await edit(source, `editor.querySelector('p:last-of-type em').textContent = 'new text'`, source.replace('_old text_', '_new text_'));
        const duplicate = '## Same ##\n\n## Same\n\n\nIntro\n\n';
        await edit(duplicate, `editor.querySelector('h2').remove()`, '## Same\n\n\nIntro\n\n');
        await edit(duplicate, `editor.querySelectorAll('h2')[1].remove()`, '## Same ##\n\n\nIntro\n\n');
        await edit(duplicate, `editor.querySelector('h2').insertAdjacentHTML('afterend', '<h2>Same</h2>')`, '## Same ##\n\n## Same\n\n## Same\n\n\nIntro\n\n');
        await edit('a\n\n\n\tcode\n\t\tline\n\n', `editor.querySelector('p').textContent = 'b'`, 'b\n\n\n\tcode\n\t\tline\n\n');
        // A real code edit with a delimiter-sized line needs a longer fence.
        await edit('```js\nlet x = 1;\n```\n', `editor.querySelector('code').textContent = 'let x = 1;\\n\`\`\`\\n'`, '```` js\nlet x = 1;\n```\n````\n');
        const guarded = '---\ntitle: Example\n---\n\n<!-- untouched note -->\n\nEdit me.\n\n';
        const preservedGuarded = await evaluate(`(() => {
            const original = ${JSON.stringify(guarded)};
            setDocumentFromMarkdown(original);
            blockRichMutation();
            const blocked = state.markdown === original && state.sourceGuardMode === 'warning';
            [...elements.sourceGuard.querySelectorAll('button')].find(button => button.textContent === 'Edit here anyway').click();
            elements.richEditor.querySelector('p:last-of-type').textContent = 'Edited me.';
            syncFromRich();
            return { blocked, markdown: state.markdown, canRestore: Boolean(elements.sourceGuard.querySelector('button')) };
        })()`);
        assert.deepEqual(preservedGuarded, { blocked: true, markdown: guarded.replace('Edit me.', 'Edited me.'), canRestore: true });
        const many = Array.from({ length: 300 }, (_, i) => `Paragraph ${i} contains _source_ syntax.`).join('\n\n\n');
        const largeEdit = await evaluate(`(() => {
            setDocumentFromMarkdown(${JSON.stringify(many)});
            const editor = elements.richEditor;
            const start = performance.now();
            editor.querySelectorAll('p')[151].firstChild.textContent = 'Changed paragraph 151 contains ';
            syncFromRich();
            return { markdown: state.markdown, duration: performance.now() - start };
        })()`);
        assert.equal(largeEdit.markdown, many.replace('Paragraph 151 contains ', 'Changed paragraph 151 contains '));
        console.log('300-paragraph edit took', largeEdit.duration.toFixed(1), 'ms');
        const imported = await evaluate(`(() => {
            setDocumentFromMarkdown('<!-- protected -->\\n\\nOriginal');
            setDocumentFromHtml('<p>Replacement</p>');
            const html = state.markdown;
            setDocumentFromMarkdown('<!-- protected -->\\n\\nOriginal');
            setDocumentFromText('Other replacement');
            return [html, state.markdown];
        })()`);
        assert.deepEqual(imported, ['Replacement', 'Other replacement']);
    } finally {
        win.destroy();
        fs.rmSync(profile, { recursive: true, force: true });
    }
}
main().then(() => { console.log('PASS source-preservation-smoke'); app.exit(0); }, error => { console.error(error); app.exit(1); });
