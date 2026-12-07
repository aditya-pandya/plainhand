# Asterism is now Plainhand (draft)

Draft release notes for the first release under the new name. Not published. The version number is not set yet.

## What changed

- The app is renamed from Asterism to Plainhand. A plain hand is clear, legible handwriting, and Plainhand is a Markdown editor for plain text anyone can read raw.
- New mark: a printer's pointing hand, the manicule, replaces the three asterisks.
- The website moves to plainhand.adityapandya.com and the repository to github.com/aditya-pandya/plainhand. GitHub keeps redirects from the old repository names.
- Downloads are named `Plainhand-<version>-<arch>.dmg` and `.zip`.

## What stays the same

- Your drafts and settings. Saved-data keys (`inkdown.*`) and the bundle identifier `com.apandya.inkdown` are unchanged.
- The Mac app keeps using an existing `Inkdown` data folder, then an existing `Asterism` data folder in `~/Library/Application Support`, and only creates a `Plainhand` folder on a fresh install. Nothing is moved or copied.
- Older release notes keep the names they were published under.

## Upgrading

Install Plainhand in Applications and remove Asterism. Open Plainhand and your recovery drafts and preferences are still there. If macOS shows the first-launch warning again, follow the steps in the README.
