#!/usr/bin/env node

const fs = require('node:fs/promises');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const siteDirectory = path.join(root, 'dist', 'site');
const errors = [];

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function collectHtml(directory) {
  const htmlFiles = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) htmlFiles.push(...await collectHtml(filePath));
    else if (entry.isFile() && entry.name.endsWith('.html')) htmlFiles.push(filePath);
  }
  return htmlFiles;
}

function localTarget(siteRelativePath, reference) {
  reference = reference.trim().replace(/&amp;/gi, '&');
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(reference)) return null;
  const pathname = decodeURIComponent(reference.split(/[?#]/, 1)[0]);
  if (!pathname) return null;
  const target = pathname.startsWith('/')
    ? path.join(siteDirectory, pathname.slice(1))
    : path.resolve(siteDirectory, path.dirname(siteRelativePath), pathname);
  if (!target.startsWith(`${siteDirectory}${path.sep}`) && target !== siteDirectory) return null;
  return target;
}

async function checkReference(siteRelativePath, reference) {
  let target;
  try {
    target = localTarget(siteRelativePath, reference);
  } catch {
    errors.push(`${siteRelativePath}: invalid local reference: ${reference}`);
    return;
  }
  if (!target) return;
  const found = await exists(target) || await exists(path.join(target, 'index.html'));
  if (!found) errors.push(`${siteRelativePath}: local reference does not exist: ${reference}`);
}

function* htmlReferences(contents) {
  const attributes = /\b(src|href|srcset)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  for (const [, attribute, doubleQuoted, singleQuoted, unquoted] of contents.matchAll(attributes)) {
    const value = doubleQuoted ?? singleQuoted ?? unquoted;
    if (attribute.toLowerCase() !== 'srcset') {
      yield value;
      continue;
    }
    // A URL ends at whitespace; trailing commas separate candidates without
    // descriptors. Commas inside data URLs remain part of the URL.
    let remaining = value;
    while (remaining) {
      remaining = remaining.replace(/^[\s,]+/, '');
      const url = remaining.match(/^\S+/)?.[0];
      if (!url) break;
      remaining = remaining.slice(url.length);
      yield url.replace(/,+$/, '');
      if (!url.endsWith(',')) remaining = remaining.replace(/^[^,]*(?:,|$)/, '');
    }
  }
}

async function main() {
  const required = [
    'index.html',
    'styles.css',
    'site.js',
    'favicon.svg',
    '_headers',
    'app/index.html',
    'app/styles.css',
    'app/app.js',
    'app/editor-commands.js',
    'app/browser-files.js',
    'app/markdown-speed.js',
    'app/drafts.js',
    'app/source-preservation.js',
    'app/reading-edit.js',
    'app/rich-format.js',
    'app/navigation.js',
    'app/appearance.js',
    'app/recent-ui.js',
    'app/appearance.css',
    'app/navigation.css',
    'app/recent-ui.css',
    'app/favicon.svg',
    'app/vendor/marked.min.js',
    'app/vendor/turndown.js',
    'app/vendor/highlight.min.js',
  ];
  for (const relativePath of required) {
    if (!await exists(path.join(siteDirectory, relativePath))) errors.push(`Missing required output: ${relativePath}`);
  }

  const appHtml = await fs.readFile(path.join(siteDirectory, 'app', 'index.html'), 'utf8').catch(() => '');
  if (!appHtml.includes('<span id="appVersion">Plainhand Web ' + require('../package.json').version + '</span>')) {
    errors.push('Settings must display the version of this web build.');
  }
  const siteHtml = await fs.readFile(path.join(siteDirectory, 'index.html'), 'utf8').catch(() => '');
  if (!/<link\b[^>]*rel=["']canonical["'][^>]*href=["']https:\/\/plainhand\.adityapandya\.com\/?["']/i.test(siteHtml)
      && !/<link\b[^>]*href=["']https:\/\/plainhand\.adityapandya\.com\/?["'][^>]*rel=["']canonical["']/i.test(siteHtml)) {
    errors.push('Site HTML must include a canonical link for https://plainhand.adityapandya.com.');
  }

  // Check the shipped landing page and editor together, including no-JS copy.
  if (/everything stays on this device|runs (?:fully )?offline/i.test(appHtml + siteHtml) ||
      !/images.{0,40}hosts/i.test(appHtml) || !/images.{0,40}web/i.test(siteHtml) ||
      !/while connected.{0,60}offline/i.test(siteHtml)) {
    errors.push('Describe remote images and distinguish offline editing from launching the website.');
  }
  const macNote = /<p id="mac-preview">([^]*?)<\/p>/.exec(siteHtml)?.[1] || '';
  if (!/Apple Silicon/.test(macNote) || !/notarized/.test(macNote) || !/manual/i.test(macNote) ||
      !/first launch/.test(macNote) || !/href="#mac-preview"/.test(siteHtml) ||
      (siteHtml.match(/href="[^"]+\.zip"/g) || []).length !== 1 ||
      !macNote.includes('/releases/download/v' + require('../package.json').version + '/')) {
    errors.push('Keep the current Mac ZIP together with hardware, signing and update information.');
  }
  const headers = await fs.readFile(path.join(siteDirectory, '_headers'), 'utf8').catch(() => '');
  if (/x-robots-tag\s*:\s*noindex/i.test(headers)) {
    errors.push('Production site headers must not disallow indexing.');
  }
  for (const route of ['/', '/index.html', '/app/', '/app/index.html']) {
    const block = headers.split(/\n\s*\n/).find(group => group.startsWith(route + '\n'));
    if (!block || !/Cache-Control:.*\bno-transform\b/i.test(block)) {
      errors.push(`${route} must suppress automatic script injection without relaxing CSP.`);
    }
  }
  const imagePath = 'assets/plainhand-share.png';
  const imageURL = 'https://plainhand.adityapandya.com/' + imagePath;
  const preview = await fs.readFile(path.join(siteDirectory, imagePath)).catch(() => null);
  if (!preview || preview.length < 24 || preview.toString('ascii', 1, 4) !== 'PNG' ||
      preview.readUInt32BE(16) !== 1200 || preview.readUInt32BE(20) !== 630 ||
      !siteHtml.includes(`property="og:image" content="${imageURL}"`) ||
      !siteHtml.includes(`name="twitter:image" content="${imageURL}"`) ||
      !siteHtml.includes('name="twitter:card" content="summary_large_image"')) {
    errors.push('Both share previews must use the built 1200 × 630 Plainhand image.');
  }

  if (await exists(siteDirectory)) {
    const htmlFiles = await collectHtml(siteDirectory);
    for (const htmlFile of htmlFiles) {
      const contents = await fs.readFile(htmlFile, 'utf8');
      const siteRelativePath = path.relative(siteDirectory, htmlFile);
      for (const reference of htmlReferences(contents)) {
        await checkReference(siteRelativePath, reference);
      }
    }
    for (const entry of await fs.readdir(siteDirectory, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.css')) continue;
      const contents = await fs.readFile(path.join(siteDirectory, entry.name), 'utf8');
      const withoutComments = contents.replace(/\/\*[\s\S]*?\*\//g, '');
      for (const [, doubleQuoted, singleQuoted, unquoted] of withoutComments.matchAll(/\burl\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]*))\s*\)/gi)) {
        await checkReference(entry.name, doubleQuoted ?? singleQuoted ?? unquoted);
      }
    }
  } else {
    errors.push('Built site is missing; run npm run build:site first.');
  }

  if (errors.length) {
    console.error(`Site check failed (${errors.length} issue${errors.length === 1 ? '' : 's'}):\n- ${errors.join('\n- ')}`);
    process.exitCode = 1;
    return;
  }
  console.log('Site check passed: required assets and local HTML/CSS references exist.');
}

main().catch((error) => {
  console.error(`Site check failed: ${error.message}`);
  process.exitCode = 1;
});
