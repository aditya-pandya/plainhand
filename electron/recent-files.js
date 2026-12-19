'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const DOCUMENT_EXTENSIONS = new Set(['.md', '.markdown', '.txt', '.html', '.htm']);
const MAX_RECENTS = 20;
const isDocumentPath = filePath => typeof filePath === 'string' &&
  path.isAbsolute(filePath) && DOCUMENT_EXTENSIONS.has(path.extname(filePath).toLowerCase());

class RecentFiles {
  constructor(storagePath) {
    this.storagePath = storagePath;
    this.entries = [];
    try {
      const stored = JSON.parse(fs.readFileSync(storagePath, 'utf8'));
      if (Array.isArray(stored)) {
        const ids = new Set();
        const paths = new Set();
        this.entries = stored.filter(entry => {
          if (typeof entry?.id !== 'string' || !isDocumentPath(entry.filePath) ||
              ids.has(entry.id) || paths.has(entry.filePath)) return false;
          ids.add(entry.id);
          paths.add(entry.filePath);
          return true;
        }).slice(0, MAX_RECENTS);
      }
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn('Could not load recent documents');
    }
  }

  list() {
    return this.entries.map(({ id, filePath }) => ({ id, name: path.basename(filePath) }));
  }

  resolve(id) {
    return this.entries.find(entry => entry.id === id)?.filePath;
  }

  // Call exclusively after main-process open/save authorization and success.
  record(filePath) {
    if (!isDocumentPath(filePath)) return undefined;
    filePath = path.resolve(filePath);
    const id = this.entries.find(entry => entry.filePath === filePath)?.id ?? randomUUID();
    const entries = [{ id, filePath }, ...this.entries.filter(entry => entry.filePath !== filePath)]
      .slice(0, MAX_RECENTS);
    this.entries = entries;
    try {
      this.persist(entries);
    } catch {
      console.warn('Could not persist recent documents');
    }
    return id;
  }

  clear() {
    this.persist([]);
    this.entries = [];
    return [];
  }

  persist(entries) {
    fs.mkdirSync(path.dirname(this.storagePath), { recursive: true });
    const temporaryPath = this.storagePath + '.tmp';
    fs.writeFileSync(temporaryPath, JSON.stringify(entries), { mode: 0o600 });
    fs.renameSync(temporaryPath, this.storagePath);
  }
}

module.exports = { RecentFiles, DOCUMENT_EXTENSIONS, isDocumentPath };
