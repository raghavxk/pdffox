# pdffox

> **Note:** This project is AI-generated. I'm a backend engineer who just wanted a quick way to keep track of my local PDFs and where I left off reading across browser restarts, so I hacked this together in 15m for personal use.

A local PDF library and reading-progress tracker for Firefox (MV3). Keeps your book list and exact reading position (`page`, `scrollTop`, `zoom`) across browser restarts without relying on open tabs.

## Features

- **Folder & File Import:** Import a whole PDF directory (`Import Folder`), individual files, or drag-and-drop onto the Library page.
- **SHA-256 Deduplication:** Files are hashed on import so re-importing your folder skips existing books and preserves reading progress.
- **Persistent Local Storage:** PDF binaries live in **OPFS** (Origin Private File System) and reading state lives in `browser.storage.local`.
- **Bundled PDF.js Reader:** Restores page, scroll offset, and zoom level on open; debounces saves (400 ms) and flushes on tab hide/close.
- **Table of Contents & Shortcuts:** Collapsible outline sidebar, `ArrowLeft`/`ArrowRight` (or `p`/`n`) for pages, `+`/`-` for zoom.
- **Backup & Restore:** Export/import reading progress as JSON from the Library.

## Architecture

- **Why a bundled viewer?** Firefox blocks content scripts from running inside its built-in `pdf.js` viewer, so `pdffox` bundles `pdfjs-dist` inside the extension (`viewer/pdf.html`).
- **Why OPFS + Folder Import?** Firefox does not support `showDirectoryPicker()` (File System Access API), so local PDFs are ingested into OPFS keyed by SHA-256 hash.
- **EPUB-ready schema:** `BookRecord` (`src/types/book.ts`) stores `format: 'pdf' | 'epub'` and a format-specific `location` payload so EPUB support can be added without migrating existing metadata.

## Build & Install (Firefox)

```bash
npm install
npm run build
```

1. Open `about:debugging#/runtime/this-firefox` in Firefox.
2. Click **Load Temporary Add-on…** and select `dist/manifest.json`.
3. The **Library** tab opens automatically on install (or click the **pdffox** toolbar icon → **Library**).

> **Note:** Temporary add-ons unload when Firefox restarts, though your OPFS books and `storage.local` progress remain saved under `pdffox@local.extension`. For permanent installation, use Firefox Developer Edition/Nightly with `xpinstall.signatures.required = false` or sign as an unlisted add-on via Mozilla's Add-on Developer Hub.

## Project Structure

```text
src/
├── background/index.ts   # Opens Library on install
├── library/              # Bookshelf UI, folder/file import, JSON backup
├── popup/                # Toolbar quick-resume popup
├── storage/              # SHA-256 hashing, OPFS binary store, storage.local repo
├── types/book.ts         # BookRecord & location types
└── viewer/               # Bundled pdfjs-dist reader with TOC & state sync
```
