# ![Plainhand icon](./assets/plainhand-app-icon.svg) Plainhand

> Formerly Asterism, and before that Inkdown. A plain hand is clear, legible handwriting, and Plainhand is for plain text anyone can read raw. The mark is a single looped pen stroke.

A minimal, local Markdown reader and editor for the browser and macOS.

Open a document to read it, then switch to Edit when you want to change it. Cmd+E toggles Reader and Edit, and double-clicking a passage in Reader edits it in place until you press Esc. In Edit, Cmd+Shift+E (Ctrl+Shift+E on Windows/Linux) switches between rich text and Markdown in place, and you can turn pasted rich text into clean Markdown. Find works in either view. No account or content upload.

![Plainhand macOS preview](./docs/assets/plainhand-macos-preview.png)

## Download

Download the Apple Silicon preview:

- [Plainhand-1.6.0-preview.4-arm64.dmg](https://github.com/aditya-pandya/plainhand/releases/download/v1.6.0-preview.4/Plainhand-1.6.0-preview.4-arm64.dmg)
- [Plainhand-1.6.0-preview.4-arm64.zip](https://github.com/aditya-pandya/plainhand/releases/download/v1.6.0-preview.4/Plainhand-1.6.0-preview.4-arm64.zip)
- Supported Macs: Apple Silicon only
- Signature: ad-hoc signed, not signed with a Developer ID certificate, and not notarized
- Updates: there is no automatic updater in this public preview, so install new versions manually

The preview has no Developer ID signature and is not notarized, so macOS may show a Gatekeeper warning.

### Why macOS warns you

Plainhand (formerly Asterism, and before that Inkdown) is a personal open-source project. The preview is ad-hoc signed, but it does not have a Developer ID signature or notarization. macOS Gatekeeper may show a warning the first time you open it.

The warning means macOS cannot verify a Developer ID identity for this build. Review the source and checks below before deciding whether to open it.

### How to inspect it

You do not have to take my word for it. Here is what you can check yourself:

- The full source code is in this public repository under the MIT license.
- The Mac app can start offline. Open the web editor while connected, then keep editing offline. Linked images may contact their hosts.
- The page has a strict Content-Security-Policy with `connect-src 'none'`. You can see it in [index.html](./index.html). Remote images can still load, including images in a Markdown file or pasted rich text.
- Recovery drafts stay in this app's local storage. Files you save go to the folder you choose, including a synced folder if you select one. Plainhand itself does not upload the document.
- You can skip the download and build it yourself from source with `npm install` and `npm run dist:mac` (see [Desktop Development](#desktop-development)).
- You can also use the [browser version](#browser-version) and avoid the macOS warning entirely.

### How to open it

1. Download `Plainhand-1.6.0-preview.4-arm64.dmg` using the link above.
2. Open the DMG and move Plainhand to Applications.
3. Control-click or right-click Plainhand, choose Open, then confirm Open.

If macOS still blocks it, open System Settings, go to Privacy & Security, and choose Open Anyway for Plainhand.

## 1.6.0-preview.4

The downloads above are 1.6.0-preview.4. You can also run it from source (see [Desktop Development](#desktop-development)). SHA-256 digests are listed on the GitHub release page.

- Word and character counts stay legible beside the file controls in narrow windows.
- Settings now explain which data stays on your device and when an image loads from a web server.

### 1.6.0-preview.3

- Insert tables and images in rich text. Type Markdown shortcuts as you write.
- Undo stays with the open document. Plainhand keeps newer edits when a save or paste finishes late.
- Find your place more easily with clearer keyboard focus and a steadier cursor in code blocks.
- The editor opens immediately. Save confirmations stay out of the way when the status bar already shows the result.

### 1.6.0-preview.2

- **Three new dark themes.** Evergreen (deep forest green with pale lime), Amethyst (blackened violet with electric lavender) and Graphite (cool charcoal with icy cyan) join Midnight, Onyx and Ember, for six light and six dark themes.
- **Theme swatch previews.** The app and the website show a swatch preview for each theme.

### 1.6.0-preview.1

- **Edit from Reader.** Double-click a passage in Reader to edit it in place. Press Esc to return to Reader with your edit kept and the passage still in view.
- **Reader navigation.** Footnotes link to their notes and back. Sections fold and unfold. After following a link or footnote, Back (Cmd+[ or Ctrl+[) returns to your previous place.
- **Typography.** Settings cover typeface, line spacing, margins, reader width, text size and smart quotes.
- **Focus mode.** Cmd+Shift+D (Ctrl+Shift+D) hides the surrounding controls. Esc or the same shortcut exits. The state is not saved.
- **Print and PDF.** Print the rendered document or export a PDF. The Print header and page numbers setting is off by default.
- **Finder.** File > Reveal in Finder shows the open file in the macOS app.
- **Three new light themes.** Blueprint, Saffron and Iris join Default, Paper and Sage.
- **Recent documents.** Open Recent lists files you opened or saved. In the macOS app, Clear Menu empties the list. In supported browsers, recents remember file handles in IndexedDB, so Plainhand reopens a file without storing a copy of its contents. The browser may ask for permission again, and if you decline, the file does not open. The recent list has a clear button that removes the handles. Auto-save separately keeps your draft in local storage. Nothing is uploaded.
- **Syntax preservation.** Markdown you do not touch keeps its original source, including spacing, comments and HTML blocks, when you edit another passage. Rich edits to a passage can still rewrite that passage's syntax. Unusual constructs the parser cannot map back to the source may be normalized.

A future signed release with an opt-in updater is described in [docs/native-release.md](./docs/native-release.md). No Developer ID signed or notarized downloads exist today.

## What It Does

- Open Markdown, text, and HTML files in Read view
- Switch between rich text and Markdown in place while editing, with Cmd+Shift+E (Ctrl+Shift+E)
- Format in rich text from the toolbar: paragraph or heading 1 to 6, bold, italic, links, quotes, bulleted, numbered and task lists, with underline, strikethrough, code blocks, images, tables and dividers under More formatting. Typing `#`, `-`, `1.` or `>` and a space at the start of a line works too, Tab moves through a table, and a typed web address becomes a link
- Find in Read and Edit, with next/previous matches and Markdown replace
- Use one text-size setting across reading and editing
- Choose from six light themes (Default, Paper, Sage, Blueprint, Saffron, Iris) and six dark schemes (Midnight in navy/mint, Onyx in black/gold, Ember in charcoal/copper, Evergreen in forest green/pale lime, Amethyst in blackened violet/electric lavender, Graphite in cool charcoal/icy cyan). Preview a theme by hovering or keyboard focus. Auto uses your saved light or dark theme
- Save opened Markdown files back to the same file on macOS, or use Save As
- In supported browsers, open Markdown with the browser file picker and save in place or with Save As; changed or missing files are protected by a conflict check. Other browsers download a copy instead. Link a folder to load nearby images and Markdown links
- Follow local Markdown links and view nearby images in the macOS app; jump to headings from in-document links
- Navigate a collapsible document outline in Read and Edit, with active-section tracking; toggle it with ⌘⌥O (Ctrl+Alt+O on Windows/Linux)
- Jump to any heading from the searchable heading list with ⌘⇧O (Ctrl+Shift+O)
- Convert pasted rich text to Markdown, then copy Markdown or copy the rendered formatting
- Print the rendered document
- Use formatting shortcuts, native document shortcuts, and smart Enter behavior for Markdown lists
- Keep editing offline once the web editor is open, or start the Mac app offline

Before the first formatted edit, Plainhand checks for common source-only syntax such as HTML comments and blocks (including `<details>`), link and footnote definitions, and YAML front matter outside code. It offers Markdown editing or an explicit conversion choice, with the option to restore the original source during that session. This guard catches common cases, but it does not cover every construct. Switching views preserves the source, but actual rich edits can convert syntax. Turning Auto-save off stops new recovery snapshots but keeps the last snapshot until you clear saved data in Settings.

On macOS, a recovered draft can offer **Reconnect file**. Choose the same file and Plainhand reconnects only when its raw contents still match the saved recovery baseline. If they differ, use Save As to choose a destination. Reconnection is available for recovered Markdown drafts.

## Browser Version

You can also use Plainhand as a static browser app:

Open the hosted browser app at [plainhand.adityapandya.com/app](https://plainhand.adityapandya.com/app/), or run it locally:

1. Clone or download this repository.
2. Open [index.html](./index.html) in a modern browser.
3. Open a file with Open when the browser supports the File System Access API, or paste or type your content. Other browsers can use the file input.
4. Read, edit, find, copy, or save. Supported browsers can save an opened Markdown file in place with conflict protection, use Save As, and link a folder for nearby images and links. Other browsers download a copy instead.

```bash
git clone https://github.com/aditya-pandya/plainhand.git
cd plainhand
open index.html
```

### Before changing the website

Run `npm run build:site && npm run check:site` and `npm test`. If the demo, copy, fonts or editor change, run `npm run test:site` with Electron installed. The test uses temporary local sessions. Confirm the sample sentence begins below the fold. Edit it using the pointer, press Escape, then repeat by touch using Reader. Test an arbitrary document, a long wrapped line and an oversize download too.

Keep the app’s Settings, the first download and the limitations section consistent. Distinguish local edits from network image requests and a loaded web tab from a cold launch. When changing an offline claim, open a fresh browser profile with the network disabled as well as an already loaded tab. A link to a ZIP belongs with its architecture, signing, first-launch and update instructions.

## Desktop Development

```bash
npm install
npm start
```

Build the Apple Silicon macOS preview:

```bash
npm run dist:mac
```

The build writes the app, DMG, and ZIP into `dist/`.

## Privacy

Plainhand keeps your content local. The packaged desktop app uses bundled JavaScript, CSS, icons, and syntax-highlighting assets instead of runtime CDN or web font loads.

The app can open normal external links only when you explicitly click them. It does not send editor content to an external service.

## Project Files

- [index.html](./index.html) - app structure
- [styles.css](./styles.css) - styling and themes
- [app.js](./app.js) - editor and conversion logic
- [rich-format.js](./rich-format.js) - formatting menus and commands in rich text
- [electron/main.js](./electron/main.js) - macOS desktop shell
- [electron/preload.js](./electron/preload.js) - desktop bridge
- [scripts/after-pack.js](./scripts/after-pack.js) - macOS package metadata cleanup
- [vendor/](./vendor) - bundled runtime libraries
- [assets/plainhand-mark.svg](./assets/plainhand-mark.svg) - primary app mark

## Release Notes

See [v1.6.0-preview.4](./docs/release-notes/v1.6.0-preview.4.md) for the current preview notes, [v1.6.0-preview.3](./docs/release-notes/v1.6.0-preview.3.md), [v1.6.0-preview.2](./docs/release-notes/v1.6.0-preview.2.md), [v1.6.0-preview.1](./docs/release-notes/v1.6.0-preview.1.md), [v1.5.0-preview.1](./docs/release-notes/v1.5.0-preview.1.md), [v1.4.0-preview.2](./docs/release-notes/v1.4.0-preview.2.md), [v1.4.0-preview.1](./docs/release-notes/v1.4.0-preview.1.md), [v1.3.0-preview.3](./docs/release-notes/v1.3.0-preview.3.md), [v1.3.0-preview.2](./docs/release-notes/v1.3.0-preview.2.md), [v1.3.0-preview.1](./docs/release-notes/v1.3.0-preview.1.md) for the preview notes, [v1.2.0 Asterism](./docs/release-notes/v1.2.0.md), and [v1.1.0 Apple Silicon Preview](./docs/release-notes/v1.1.0.md).

The [core product audit](./docs/CORE_AUDIT.md) records the current baseline, competitor references, and remaining gaps.

## License

MIT
