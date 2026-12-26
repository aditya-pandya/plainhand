const fs = require('node:fs');
const path = require('node:path');

const isMarkdown = filePath => ['.md', '.markdown'].includes(path.extname(filePath).toLowerCase());
const sameName = (a, b) => a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase();

/**
 * Documents opened or saved in this session, and the file on disk that each path led to. A path can be a
 * link, and a link can be pointed at another file later. Saving goes only to the file that was opened.
 */
class DocumentFiles {
  #targets = new Map();

  has(filePath) { return this.#targets.has(path.resolve(filePath)); }
  isWritable(filePath) {
    const target = this.#targets.get(path.resolve(filePath));
    return Boolean(target) && isMarkdown(target);
  }
  /** Call once the file has been read or written. */
  remember(filePath, target = fs.realpathSync(filePath)) { this.#targets.set(path.resolve(filePath), target); }

  async read(filePath) {
    const target = await fs.promises.realpath(filePath);
    if (!(await fs.promises.stat(target)).isFile()) throw new Error('Choose a document file');
    return { target, content: await fs.promises.readFile(target, 'utf8') };
  }

  /** The opened file, if this path still leads to it. `missing` when nothing is there any more. */
  async #find(filePath) {
    const opened = this.#targets.get(path.resolve(filePath));
    try {
      return { target: opened, moved: await fs.promises.realpath(filePath) !== opened };
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
    const isLink = await fs.promises.lstat(filePath).then(info => info.isSymbolicLink(), () => false);
    const folder = await fs.promises.realpath(path.dirname(filePath)).catch(() => '');
    const samePlace = !isLink && folder === path.dirname(opened) && sameName(path.basename(filePath), path.basename(opened));
    return { target: opened, missing: true, moved: !samePlace };
  }

  /** Saves, or says why not: `conflict` with `diskContent` when the file changed, `requiresSaveAs` when the path now leads elsewhere. */
  async write(filePath, content, { expectedContent, force = false } = {}) {
    if (typeof filePath !== 'string' || !this.isWritable(filePath)) throw new Error('The file must be opened or saved in Plainhand first');
    if (typeof content !== 'string') throw new TypeError('File content must be text');
    const { target, missing, moved } = await this.#find(filePath);
    if (moved) return { conflict: true, requiresSaveAs: true };
    if (force !== true) {
      if (typeof expectedContent !== 'string') throw new TypeError('Expected file content must be text');
      if (missing) return { conflict: true };
      const diskContent = await fs.promises.readFile(target, 'utf8');
      if (diskContent !== expectedContent) return { conflict: true, diskContent };
    }
    await fs.promises.writeFile(target, content, 'utf8');
    return { canceled: false };
  }
}

module.exports = { DocumentFiles };
