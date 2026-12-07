# Paper implementation notes

## Changed

- Replaced the previous multi-mode interface with the Paper two-pane editor, centered micro-wordmark, focus-revealed nine-glyph toolbar, Markdown syntax render layer, reader, settings surface, drag/drop state, and footer command bar.
- Added synchronous rich-text ↔ Markdown editing with the bundled Marked, Turndown, Turndown GFM, and highlight.js libraries. GFM/CommonMark now rebuilds both converter configurations; smart quotes are applied only to reader text nodes outside code.
- Added Paper preferences and document persistence under `inkdown.prefs` and `inkdown.doc`, with migration from `inkdown_settings`/`inkdown_content` and `rtmd_settings`/`rtmd_content`.
- Rewired browser file input/download and Electron/Tauri open, save, menu-action, and open-file flows to the new document handlers.
- Kept the macOS overlay titlebar and traffic-light position, enabled Tauri window transparency/private API support, exposed `startDragging`, added its capability permission, and added a Tauri-only titlebar inset. Removed Electron vibrancy so the shell obeys Paper's no-blur/no-glass rule.

## Implementation choices and deviations

- The Markdown syntax colors use a non-interactive layer beneath a transparent `contenteditable` surface. This matches the prototype's render-layer behavior while preserving a plain editable DOM, native caret, selection, and undo history.
- No visual or interaction behavior was intentionally omitted. The prototype's hand-written Markdown converters were intentionally not carried over, as required by the implementation spec.

## Verification

- Passed `node --check` for `app.js`, both desktop bridges, Electron main/preload, and the Tauri runner.
- Parsed the edited JSON configs, ran `git diff --check`, confirmed every `getElementById` reference exists with no duplicate IDs, and confirmed the Tauri drag permission is present in the generated capability schema.
- Did not run Cargo/Tauri builds, per instruction. A graphical capture could not run in this sandbox: the in-app browser has no available backend, the installed Electron package lacks its binary and cannot download it, and macOS Quick Look is blocked by the sandbox. Visual verification is therefore limited to source/spec review here.

## Surgical polish fixes

- Overrode Turndown's list-item rule so unordered and ordered markers use one following space (`- item` and `1. item`) while retaining four-space indentation for continuation lines and nested lists.
- Added a Turndown rule that converts every `pre` element, including bare `pre` elements without an inner `code`, to a triple-backtick fenced block.
- Removed eager highlight.js script and theme stylesheet tags. The app now injects the bundled local assets on the first rendered `pre code`, lets conversion/rendering continue immediately, and highlights the current code blocks when the script finishes loading.

## October 2026 usability pass

Goal: keep Paper's quiet look but make every action findable without prior knowledge.

- Top bar replaces the centered micro-wordmark: wordmark and open file name on the left, an Edit/Read switch in the middle, Open, appearance and Settings on the right. The bar is still the window drag region (buttons opt out), with a left inset for the macOS traffic lights in both Electron and Tauri.
- Footer is now a status bar: word and character count, a plain-language status line (converts as you type, saved or auto-save off, copied), and Clear. Clear keeps the two-step confirm and the 8 second Undo, and now also restores the file name.
- Formatting toolbar is always visible, dimmed until the rich pane is focused, with 28px targets, icons for code, quote, lists and divider, and grouping rules.
- First-run empty state in the rich pane: what Inkdown does, a primary Paste button, Open file, and the drop hint. The Markdown placeholder says it can be edited too, and a small sync mark on the divider shows the panes are linked.
- Copy is the only filled button and is disabled with Save when the document is empty. The Markdown pane has a light tint so source and rendered sides read differently.
- Contrast and size raised: labels 12px in sentence case, tertiary text darkened, the heavy focus outline on the editors removed in favour of the pane label brightening.
- Settings is an opaque sheet with segmented controls, a close button and a shortcuts list. Visible toasts confirm open, save, download and cleared data.
- Deviation from the Paper spec: segmented controls use a 1px inset ring for the active option (no drop shadows were added).

## Asterism rename and motion polish

- Product renamed to Asterism in `package.json`, Electron and Tauri (window title, app menu, bundle name). The bundle ID and Tauri identifier stay `com.apandya.inkdown` so Tauri's saved data does not move. Electron names its data folder after the app, so `electron/main.js` keeps using an existing `Inkdown` folder and only creates `Asterism` on a fresh install. Saved-data keys stay `inkdown.*`. Cargo crate names are unchanged because the Rust toolchain was not available to rebuild them.
- New macOS icon set from `assets/asterism-app-icon.svg` (824px rounded square inside a 1024px canvas): `build/icon.icns` and `src-tauri/icons/`.
- Copy, Save and Clear use `aria-disabled` instead of `disabled`, so keyboard focus is kept when they dim.
- Added: copy icon crossfade to a check, a short colour transition on theme change (only while the mode actually changes), a staggered empty-state entrance, a word-count nudge when the count changes, a fade when clearing, and a scale-in for the drop overlay. All skip under reduced motion.
- Verified in the packaged Electron shell: legacy and fresh data folders, persistence across relaunch, and the interactions above. Tauri was not built.
- Rust crate renamed to `asterism` (lib `asterism_lib`). The Tauri app built with `npm run tauri:build` and launched as `Asterism.app` (bundle ID unchanged). The Settings footer shows the package version, so bump `index.html` together with `package.json` and `src-tauri/tauri.conf.json` on each release.

## Plainhand rename (December 2026)

- Product renamed from Asterism to Plainhand. The mark is a manicule (printer's pointing hand) in `assets/plainhand-app-icon.svg`, drawn as a uniform 56-unit rounded stroke (cuff, thumb, long index finger, folded fingers underneath). `assets/plainhand-app-icon-small.svg` is a solid silhouette of the same hand with the finger separations cut as negative space, used for 16 to 64 px renders and the favicon. Candidates and the comparison sheet are in `design/manicule-v2/` (picked: candidate a for large sizes, candidate b's silhouette for small). `assets/plainhand-wordmark.svg` is Bricolage Grotesque 800 outlined to paths. Review sheet: `design/plainhand-review.png`.
- Data safety: saved-data keys (`inkdown.*`, `inkdown_content`, `inkdown_settings`) and the bundle ID `com.apandya.inkdown` are unchanged. `electron/user-data.js` pins userData to an existing `Inkdown` folder, else an existing `Asterism` folder, else Electron's default (`Plainhand`). Covered by `tests/user-data.test.js`.
- Session-only CSS highlight names are now `plainhand-find` and `plainhand-find-active`. The Rust crate is `plainhand` (lib `plainhand_lib`).
- Site: the closing `***` of the hero document now resolves into the manicule, stroked on by the same wave that sets the page. Hosting: `plainhand-site` at plainhand.adityapandya.com (not deployed).

## Loop mark (1.4.0-preview.2)

- Replaced the manicule with concept C2, a single looped pen stroke (picked from `design/logo-concepts/`). It is one open path with round caps, so it can be written on with `stroke-dashoffset`. Review sheet: `design/loop-review.png`.
- Two weights from the same centreline: `assets/plainhand-app-icon.svg` and `assets/plainhand-mark.svg` (stroke 44, mark box 236 249 593 544) for 128 px and up, and `assets/plainhand-app-icon-small.svg` with the favicons and in-page glyphs (stroke 80, a wider loop, box 202 219 645 590) for 64 px and below. Both are nudged to sit optically centred on the tile.
- `build/icon.icns`, `icon.ico` and `src-tauri/icons/` are regenerated from those SVGs, using the small variant at 64 px and below.
- Site: the hero and closing marks write the loop with the same wave timing (`stroke-dashoffset` on one `pathLength="1"` path) and settle gently, with no pointing nudge. Reduced motion shows the mark fully drawn. The top bar and name use the small variant.
- App: wordmark glyph, empty-state mark (written once) and the reader's thematic break (a small masked loop) all use the new mark.

