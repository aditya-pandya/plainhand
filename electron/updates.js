'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function validateFeedURL(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('Update feed must be an HTTPS URL without credentials, query, or fragment');
  }
  return url.href;
}

function isDeveloperIDApp(appPath) {
  const display = spawnSync('/usr/bin/codesign', ['-dv', '--verbose=4', appPath], { encoding: 'utf8' });
  return display.status === 0 &&
    /^Authority=Developer ID Application:/m.test(display.stderr) &&
    spawnSync('/usr/bin/codesign', ['--verify', '--strict', appPath], { stdio: 'ignore' }).status === 0;
}

function configureUpdates({ app, dialog, confirmDiscardChanges, refreshMenu }) {
  // The marker is generated exclusively by the explicit signed release command.
  // Squirrel.Mac verifies downloaded updates against the running app's signature.
  if (process.platform !== 'darwin' || !app.isPackaged) return null;
  let feed;
  try {
    const settings = JSON.parse(fs.readFileSync(path.join(process.resourcesPath, 'release-update.json'), 'utf8'));
    feed = validateFeedURL(settings.feedURL);
    const appPath = path.join(process.resourcesPath, '..', '..');
    if (!isDeveloperIDApp(appPath)) return null;
  } catch {
    return null;
  }

  const { autoUpdater } = require('electron');
  return createUpdateController({
    autoUpdater, dialog, confirmDiscardChanges, refreshMenu, feed,
    preferencesPath: path.join(app.getPath('userData'), 'update-preferences.json')
  });
}

function createUpdateController({
  autoUpdater, dialog, confirmDiscardChanges, refreshMenu, feed, preferencesPath,
  scheduleTimeout = setTimeout, cancelTimeout = clearTimeout
}) {
  let enabled = false;
  try {
    enabled = JSON.parse(fs.readFileSync(preferencesPath, 'utf8')).enabled === true;
  } catch {
    // Default to local-only use.
  }
  let checking = false;
  let downloaded = false;
  let manual = false;
  let timer;
  const show = (message, detail) => dialog.showMessageBox({ type: 'info', message, detail });
  const check = (isManual = false) => {
    if (checking || downloaded) return;
    checking = true;
    manual = isManual;
    refreshMenu();
    try {
      autoUpdater.checkForUpdates();
    } catch {
      onFailure();
    }
  };
  const onFailure = () => {
    checking = false;
    if (manual) show('Could not check for updates', 'Please try again later.');
    manual = false;
    refreshMenu();
  };
  const install = () => {
    if (downloaded && confirmDiscardChanges()) autoUpdater.quitAndInstall();
  };
  function schedule() {
    cancelTimeout(timer);
    if (!enabled) return;
    timer = scheduleTimeout(function tick() {
      if (!enabled) return;
      check();
      timer = scheduleTimeout(tick, 24 * 60 * 60 * 1000);
      timer.unref();
    }, 30 * 1000);
    timer.unref();
  }

  autoUpdater.on('error', onFailure);
  autoUpdater.on('update-not-available', () => {
    checking = false;
    if (manual) show('Plainhand is up to date', 'No newer version is available.');
    manual = false;
    refreshMenu();
  });
  autoUpdater.on('update-downloaded', () => {
    checking = false;
    downloaded = true;
    manual = false;
    refreshMenu();
    dialog.showMessageBox({
      type: 'info',
      message: 'A Plainhand update is ready',
      detail: 'Restart to install the downloaded update, or continue working.',
      buttons: ['Later', 'Restart and Install'], defaultId: 0, cancelId: 0
    }).then(({ response }) => { if (response === 1) install(); });
  });
  try {
    autoUpdater.setFeedURL({ url: feed, serverType: 'json' });
  } catch {
    return null;
  }
  schedule();

  return {
    menuItems: () => [
      { label: 'Check Automatically for Updates', type: 'checkbox', checked: enabled,
        click: item => {
          try {
            fs.mkdirSync(path.dirname(preferencesPath), { recursive: true });
            fs.writeFileSync(preferencesPath + '.tmp', JSON.stringify({ enabled: item.checked }), { mode: 0o600 });
            fs.renameSync(preferencesPath + '.tmp', preferencesPath);
            enabled = item.checked;
            schedule();
          } catch {
            show('Could not save update preference', 'Please try again.');
          }
          refreshMenu();
        }
      },
      downloaded
        ? { label: 'Restart and Install Update…', click: install }
        : { label: checking ? 'Checking for Updates…' : 'Check for Updates…', enabled: !checking, click: () => check(true) }
    ]
  };
}

module.exports = { configureUpdates, createUpdateController, validateFeedURL, isDeveloperIDApp };
