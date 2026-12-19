# Native macOS release

Plainhand currently targets Apple Silicon. The normal local preview build is
`npm run pack:mac` (directory app) or `npm run dist:mac` (DMG and ZIP). These
commands do not configure the updater. They remain usable without a Developer
ID certificate or notarization credentials.

## Signed distribution

On a Mac with a Developer ID Application certificate and its private key, Xcode
command-line tools including `notarytool`, and the project dependencies:

1. Provide the signing identity in the login keychain, or use electron-builder's
   `CSC_LINK` and `CSC_KEY_PASSWORD` environment variables. Optionally specify
   `CSC_NAME` to select an identity from the keychain.
2. Set one complete Apple notarization credential group in the local environment:
   `APPLE_KEYCHAIN_PROFILE` (optionally `APPLE_KEYCHAIN`), or
   `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`, or
   `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`.
   Keep credentials in the keychain or environment.
3. Set `PLAINHAND_UPDATE_FEED_URL` to the permanent HTTPS URL of the
   Squirrel.Mac static JSON update feed for this release channel. For example,
   use a feed hosted under the project's domain with a channel-specific path.
4. Run `npm run release:mac`.

The release script requires signing, hardened runtime and notarization.
Electron-builder's signing step notarizes and staples the app before the DMG
and ZIP are generated. An after-sign hook verifies Developer ID signing and
the app staple. The release script separately notarizes and validates the DMG
staple, then extracts the ZIP and verifies its included app and staple.
Verified output is placed in `dist/signed-mac/<version>/` only after all these
checks succeed.

The signed build generates `feed.json` using the versioned GitHub release
ZIP URL under `aditya-pandya/plainhand`. After the verified ZIP and DMG are
published to release tag `v<version>`, host that feed at the URL configured
in step 3. Keep preview and stable feed URLs separate so users can choose the
release channel. Publishing the release and feed is a separate step.

The app menu enables **Check for Updates…** and **Check Automatically for Updates**
only in a packaged Developer ID signed release with the configured HTTPS feed.
Automatic checks are off by default. Enabling them saves a local preference,
checks after 30 seconds and repeats daily while Plainhand runs. Manual checks
are available on demand. Electron's native Squirrel.Mac updater validates the
download against the running application's signature. No document content or
document path is included in update requests. The updater prompts before
restarting and the existing unsaved-draft guard applies.

Before announcing a signed release, install the DMG on a clean Mac, verify the
expected Gatekeeper behavior and test an upgrade from the previous signed
release on the intended channel. The current local development machine has
no Developer ID identity, so these signing and live update checks remain
pending.
