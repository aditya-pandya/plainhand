const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'site/index.html'), 'utf8');
const siteCss = fs.readFileSync(path.join(root, 'site/styles.css'), 'utf8');
const appCss = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const lightThemes = ['default', 'paper', 'sage', 'blueprint', 'saffron', 'iris'];
const darkThemes = ['midnight', 'onyx', 'ember', 'evergreen', 'amethyst', 'graphite'];

function properties(css, selector) {
  const block = css.split(selector)[1]?.match(/^[^{]*\{([^}]*)\}/)?.[1];
  assert.ok(block, `Missing CSS rule for ${selector}`);
  return new Map([...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+)(?:;|$)/g)]
    .map(([, name, value]) => [name, value.trim().toLowerCase()]));
}

test('website offers all twelve app palettes in order with named swatches', () => {
  const swatches = [...html.matchAll(/<button\b[^>]*\bdata-theme="([^"]+)"[^>]*>[\s\S]*?<span\b[^>]*class="sw-name"[^>]*>([^<]+)<\/span>\s*<\/button>/g)]
    .map(([, value, label]) => [value, label]);
  assert.deepEqual(swatches, [...lightThemes, ...darkThemes]
    .map(theme => [theme, theme[0].toUpperCase() + theme.slice(1)]));
});

test('dark website previews and swatches use the app palette colors', () => {
  const previewTokens = {
    '--t-bg': '--bg-app', '--t-bg2': '--bg-alt', '--t-surface': '--surface',
    '--t-ink': '--text-primary', '--t-ink2': '--text-secondary',
    '--t-accent': '--accent-primary', '--t-on-accent': '--accent-contrast'
  };
  const swatchTokens = {
    '--sw-bg': '--bg-app', '--sw-ink': '--text-primary', '--sw-accent': '--accent-primary'
  };

  for (const theme of darkThemes) {
    const palette = properties(appCss, `:root[data-palette="dark-${theme}"]`);
    const preview = properties(siteCss, `:root[data-theme="${theme}"]`);
    const siteSwatch = properties(siteCss, `.sw[data-theme="${theme}"]`);
    const appSwatch = properties(appCss, `.setting-option[data-setting-value="${theme}"]`);
    for (const [actual, expected] of Object.entries(previewTokens)) {
      assert.ok(palette.has(expected), `${theme} missing app color ${expected}`);
      assert.equal(preview.get(actual), palette.get(expected), `${theme} website preview ${actual}`);
    }
    for (const [actual, expected] of Object.entries(swatchTokens)) {
      assert.equal(siteSwatch.get(actual), palette.get(expected), `${theme} website swatch ${actual}`);
      assert.equal(appSwatch.get(actual), palette.get(expected), `${theme} app swatch ${actual}`);
    }
  }
});
