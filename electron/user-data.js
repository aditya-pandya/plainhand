'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Saved documents and settings live in the renderer's local storage inside the
// userData folder, and Electron names that folder after the app. The app has
// been called Inkdown, then Asterism, and is now Plainhand, so reuse whichever
// earlier folder already exists. Order: Inkdown, then Asterism, else null (the
// caller keeps Electron's default, which is a fresh Plainhand folder).
const LEGACY_FOLDER_NAMES = ['Inkdown', 'Asterism'];

function resolveUserDataPath(appDataPath, exists = fs.existsSync) {
  for (const name of LEGACY_FOLDER_NAMES) {
    const candidate = path.join(appDataPath, name);
    if (exists(candidate)) return candidate;
  }
  return null;
}

module.exports = { resolveUserDataPath, LEGACY_FOLDER_NAMES };
