# pdffox

> **Note:** This project is AI-generated. I'm a backend engineer who just wanted a quick way to keep track of my local PDFs and where I left off reading across browser restarts, so I hacked this together in 15m for personal use.

A local-first PDF library and reading-progress tracker web app. Keeps your book list and exact reading position (`page`, `scrollTop`, `zoom`) across browser restarts without relying on open tabs or browser extensions.

## Features

- **Folder & File Import:** Import a whole PDF directory (`Import Folder`), individual files, or drag-and-drop onto the Library page.
- **SHA-256 Deduplication:** Files are hashed on import so re-importing your folder skips existing books and preserves reading progress.
- **Persistent Browser Storage:** PDF binaries live in **OPFS** (Origin Private File System) and reading state lives in `localStorage` (auto-syncing across open tabs). Uses `navigator.storage.persist()` (or the **Protect Storage** button) so Firefox marks the origin as persistent and won't automatically evict your library under disk pressure.
- **Bundled PDF.js Reader:** Restores page, scroll offset, and zoom level on open; debounces saves (400 ms) and flushes on tab hide/close.
- **Table of Contents & Shortcuts:** Collapsible outline sidebar, `ArrowLeft`/`ArrowRight` (or `p`/`n`) for pages, `+`/`-` for zoom.
- **Backup & Restore:** Export/import reading progress as JSON from the Library.

## Run Locally

```bash
npm install
npm run dev
```

Or build and serve the static bundle:

```bash
npm run build
npm run preview
```

> **Note:** OPFS and `localStorage` are scoped to the origin (protocol + host + port), so use a consistent URL/port (e.g. `http://localhost:4173` via `npm run preview`, or deploy `dist/` to any static host).

## Project Structure

```text
src/
├── index.html          # Library entry page
├── library/            # Bookshelf UI, folder/file import, JSON backup
├── storage/            # SHA-256 hashing, OPFS binary store, localStorage repo
├── types/book.ts       # BookRecord & EPUB-ready location types
└── viewer/             # Bundled pdfjs-dist reader with TOC & state sync
```
