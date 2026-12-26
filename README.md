# pdffox

> **Note:** This project is AI-generated. I'm a backend engineer who just wanted a quick way to keep track of my local PDFs and EPUBs and where I left off reading across browser restarts, so I hacked this together in 15m for personal use.

A local-first PDF & EPUB library and reading-progress tracker web app. Keeps your book list and exact reading position (`page`/`scrollTop`/`zoom` for PDFs, `cfi`/`percentage` for EPUBs) across browser restarts without relying on open tabs or browser extensions.

## Features

- **PDF & EPUB Support:** Bundled `pdfjs-dist` reader for PDFs and `epubjs` reader for EPUBs.
- **Folder & File Import:** Import a whole directory (`+ Folder`), individual files (`+ Files`), or drag-and-drop onto the Library page.
- **SHA-256 Deduplication:** Files are hashed on import so re-importing your folder skips existing books and preserves reading progress.
- **Persistent Browser Storage:** Book binaries live in **OPFS** (Origin Private File System) and reading state lives in `localStorage` (auto-syncing across open tabs). Uses `navigator.storage.persist()` (or **Protect Storage**) to guard against automatic eviction, plus a **Purge** button to clear cached OPFS binaries anytime.
- **Linear-Style Library UI:** Dense, keyboard-navigable book list, Continue Reading banner, status filters with counts, and JSON state **Export** / **Import**.
- **Reader Upgrades:** Auto-hiding floating toolbar, 2px top reading progress bar, **Night** mode toggle, collapsible Table of Contents, and In-PDF search (`/` or `⌘F`).
- **Vim Mode (Toggleable):** `j`/`k`, `Ctrl+d`/`Ctrl+u`, `gg`/`G`, `h`/`l`, `o`/`Enter`, `/`, `?` cheat-sheet—toggleable via **Vim: ON / OFF** in the Library or readers.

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

> **Note:** OPFS and `localStorage` are scoped to the origin (`scheme + host + port`), so use a consistent URL/port (e.g. `http://localhost:4173` via `npm run preview`, or deploy `dist/` to Cloudflare Workers/Pages via `wrangler.jsonc`).

## Project Structure

```text
src/
├── index.html          # Library entry page
├── library/            # Dense bookshelf UI, folder/file import, purge, JSON backup
├── storage/            # SHA-256 hashing, OPFS binary store, localStorage repo
├── types/book.ts       # BookRecord & PDF/EPUB location types
├── utils/vim-help.ts   # Shared Vim mode state & keybindings modal
└── viewer/             # Bundled pdfjs-dist (pdf.*) & epubjs (epub.*) readers
```
