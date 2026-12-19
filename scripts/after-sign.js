'use strict';

const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { isDeveloperIDApp } = require('../electron/updates');

module.exports = async context => {
  if (process.env.PLAINHAND_SIGNED_RELEASE !== '1') return;
  const appPath = path.join(context.appOutDir, context.packager.appInfo.productFilename + '.app');
  if (!isDeveloperIDApp(appPath)) throw new Error('Release requires a valid Developer ID Application signature');
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', appPath], { stdio: 'inherit' });
  execFileSync('/usr/bin/xcrun', ['stapler', 'validate', appPath], { stdio: 'inherit' });
};
