#!/usr/bin/env node
'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { notarize } = require('@electron/notarize');
const { validateFeedURL, isDeveloperIDApp } = require('../electron/updates');
const pkg = require('../package.json');

class ReleaseConfigurationError extends Error {}

function notarizationCredentials(env) {
  if (env.APPLE_ID || env.APPLE_APP_SPECIFIC_PASSWORD) {
    if (env.APPLE_ID && env.APPLE_APP_SPECIFIC_PASSWORD && env.APPLE_TEAM_ID) {
      return { appleId: env.APPLE_ID, appleIdPassword: env.APPLE_APP_SPECIFIC_PASSWORD, teamId: env.APPLE_TEAM_ID };
    }
  } else if (env.APPLE_API_KEY || env.APPLE_API_KEY_ID || env.APPLE_API_ISSUER) {
    if (env.APPLE_API_KEY && env.APPLE_API_KEY_ID && env.APPLE_API_ISSUER) {
      return { appleApiKey: env.APPLE_API_KEY, appleApiKeyId: env.APPLE_API_KEY_ID, appleApiIssuer: env.APPLE_API_ISSUER };
    }
  } else if (env.APPLE_KEYCHAIN_PROFILE) {
    return { keychainProfile: env.APPLE_KEYCHAIN_PROFILE, ...(env.APPLE_KEYCHAIN && { keychain: env.APPLE_KEYCHAIN }) };
  }
  throw new ReleaseConfigurationError('Configure complete electron-builder notarization credentials');
}

function makeUpdateFeed(version, publishedAt) {
  const url = `https://github.com/aditya-pandya/plainhand/releases/download/v${version}/Plainhand-${version}-arm64.zip`;
  return {
    currentRelease: version,
    releases: [{
      version,
      updateTo: { version, url, name: `Plainhand ${version}`, notes: '', pub_date: publishedAt }
    }]
  };
}

async function release() {
  if (process.platform !== 'darwin') throw new ReleaseConfigurationError('macOS is required for release signing');
  const env = process.env;
  const credentials = notarizationCredentials(env);
  try {
    validateFeedURL(env.PLAINHAND_UPDATE_FEED_URL);
  } catch {
    throw new ReleaseConfigurationError('Set PLAINHAND_UPDATE_FEED_URL to a permanent HTTPS update feed');
  }
  if (!env.CSC_LINK) {
    const identities = execFileSync('/usr/bin/security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8' });
    if (!identities.includes('Developer ID Application:')) throw new ReleaseConfigurationError('No Developer ID Application signing identity is available');
  }
  if (env.CSC_IDENTITY_AUTO_DISCOVERY === 'false' || env.CSC_NAME === '-') {
    throw new ReleaseConfigurationError('Developer ID signing must be enabled for release');
  }
  execFileSync('/usr/bin/xcrun', ['--find', 'notarytool'], { stdio: 'ignore' });

  // Keep signed release output separate from local preview output.
  const root = path.resolve(__dirname, '..');
  const destination = path.join(root, 'dist', 'signed-mac', pkg.version);
  if (fs.existsSync(destination)) throw new ReleaseConfigurationError('A verified release already exists for this version');
  fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
  const output = fs.mkdtempSync(path.join(root, 'dist', '.signed-mac-'));
  try {
    const builder = path.join(root, 'node_modules', '.bin', 'electron-builder');
    execFileSync(builder, [
      '--mac', 'dmg', 'zip', '--arm64', '--publish', 'never',
      '--config.directories.output=' + output,
      '--config.forceCodeSigning=true', '--config.mac.hardenedRuntime=true',
      '--config.mac.notarize=true'
    ], { cwd: root, env: { ...env, PLAINHAND_SIGNED_RELEASE: '1' }, stdio: 'inherit' });

    const appPath = path.join(output, 'mac-arm64', 'Plainhand.app');
    const dmgPath = path.join(output, `Plainhand-${pkg.version}-arm64.dmg`);
    const zipPath = path.join(output, `Plainhand-${pkg.version}-arm64.zip`);
    if (!isDeveloperIDApp(appPath)) throw new Error('Release app did not pass Developer ID verification');
    execFileSync('/usr/bin/xcrun', ['stapler', 'validate', appPath], { stdio: 'inherit' });
    await notarize({ appPath: dmgPath, ...credentials });
    execFileSync('/usr/bin/xcrun', ['stapler', 'validate', dmgPath], { stdio: 'inherit' });

    // Ensure ZIP contains the same stapled app that was verified above.
    const temporary = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'plainhand-release-'));
    try {
      execFileSync('/usr/bin/ditto', ['-x', '-k', zipPath, temporary], { stdio: 'inherit' });
      const zipApp = path.join(temporary, 'Plainhand.app');
      if (!isDeveloperIDApp(zipApp)) throw new Error('ZIP app did not pass Developer ID verification');
      execFileSync('/usr/bin/xcrun', ['stapler', 'validate', zipApp], { stdio: 'inherit' });
    } finally {
      fs.rmSync(temporary, { recursive: true, force: true });
    }
    fs.writeFileSync(path.join(output, 'feed.json'), JSON.stringify(makeUpdateFeed(pkg.version, new Date().toISOString()), null, 2) + '\n');
    // Electron's native updater consumes only the verified ZIP and static feed.
    // A DMG blockmap generated before stapling is now stale.
    fs.rmSync(dmgPath + '.blockmap', { force: true });
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.renameSync(output, destination);
    console.log('Verified signed and notarized DMG and ZIP in ' + destination);
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
}

if (require.main === module) release().catch(error => {
  // Credential-bearing subprocess errors can print secret arguments.
  console.error(error instanceof ReleaseConfigurationError ? error.message : 'Signed release failed; check signing identity, notarization credentials, update feed and builder output.');
  process.exitCode = 1;
});

module.exports = { notarizationCredentials, makeUpdateFeed };
