import {
  STORAGE_KEY,
  deleteBook,
  exportLibraryJson,
  getAllBooks,
  getReaderUrl,
  getStorageUsage,
  importProgressJson,
  ingestBookFiles,
  purgeAllStorage,
  updateBookProgress,
} from '../storage/library';
import { BookRecord, ReadingStatus, computeProgressPercent, isPdfLocation } from '../types/book';
import {
  VIM_MODE_KEY,
  createVimHelpModal,
  isVimModeEnabled,
  setVimModeEnabled,
} from '../utils/vim-help';

const gridEl = document.getElementById('grid') as HTMLElement;
const listHeaderEl = document.getElementById('list-header') as HTMLElement;
const continueEl = document.getElementById('continue-section') as HTMLElement;
const emptyEl = document.getElementById('empty-state') as HTMLElement;
const searchEl = document.getElementById('search') as HTMLInputElement;
const bannerEl = document.getElementById('status-banner') as HTMLElement;
const dropOverlay = document.getElementById('drop-overlay') as HTMLElement;

const folderInput = document.getElementById('folder-input') as HTMLInputElement;
const filesInput = document.getElementById('files-input') as HTMLInputElement;
const exportBtn = document.getElementById('export-btn') as HTMLButtonElement;
const importStateInput = document.getElementById('import-state-input') as HTMLInputElement;
const persistBtn = document.getElementById('persist-btn') as HTMLButtonElement;
const purgeBtn = document.getElementById('purge-btn') as HTMLButtonElement;
const vimBtn = document.getElementById('vim-btn') as HTMLButtonElement;
const kbdFooter = document.getElementById('kbd-footer') as HTMLElement;
const filterButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.filter-btn'));

let books: BookRecord[] = [];
let filteredBooks: BookRecord[] = [];
let activeFilter: 'all' | ReadingStatus = 'all';
let selectedIndex = -1;

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatRelativeTime(ts: number): string {
  if (!ts) return '—';
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return 'now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function showBanner(msg: string, autoHideMs = 0): void {
  bannerEl.textContent = msg;
  bannerEl.classList.remove('hidden');
  if (autoHideMs > 0) {
    setTimeout(() => {
      if (bannerEl.textContent === msg) {
        bannerEl.classList.add('hidden');
      }
    }, autoHideMs);
  }
}

function updateCounts(): void {
  const counts = {
    all: books.length,
    reading: books.filter((b) => b.status === 'reading').length,
    queued: books.filter((b) => b.status === 'queued').length,
    finished: books.filter((b) => b.status === 'finished').length,
  };
  for (const [key, val] of Object.entries(counts)) {
    const el = document.querySelector(`[data-count="${key}"]`);
    if (el) el.textContent = String(val);
  }
}

function renderContinueBanner(): void {
  const recent = books.find((b) => b.status === 'reading' && b.lastReadAt > 0);
  if (!recent) {
    continueEl.classList.add('hidden');
    continueEl.innerHTML = '';
    return;
  }

  const pct = computeProgressPercent(recent);
  const pageText =
    recent.format === 'pdf' && isPdfLocation(recent.location) && recent.totalPages > 0
      ? `p. ${recent.location.page}/${recent.totalPages} · ${pct}%`
      : `${pct}%`;

  continueEl.classList.remove('hidden');
  continueEl.innerHTML = '';

  const left = document.createElement('div');
  left.className = 'continue-left';
  const label = document.createElement('span');
  label.className = 'continue-label';
  label.textContent = `Continue Reading · ${formatRelativeTime(recent.lastReadAt)}`;
  const title = document.createElement('span');
  title.className = 'continue-title';
  title.textContent = recent.title;
  left.append(label, title);

  const right = document.createElement('div');
  right.className = 'continue-right';
  const stats = document.createElement('span');
  stats.className = 'continue-stats';
  stats.textContent = pageText;
  const resumeBtn = document.createElement('span');
  resumeBtn.className = 'btn btn-primary';
  resumeBtn.textContent = 'Resume →';
  right.append(stats, resumeBtn);

  continueEl.append(left, right);
  continueEl.onclick = () => {
    window.open(getReaderUrl(recent), '_blank');
  };
}

function updateSelectionUi(): void {
  const rows = gridEl.querySelectorAll<HTMLElement>('.book-row');
  rows.forEach((row, idx) => {
    row.classList.toggle('selected', idx === selectedIndex);
  });
  if (selectedIndex >= 0 && rows[selectedIndex]) {
    rows[selectedIndex].scrollIntoView({ block: 'nearest' });
  }
}

function render(): void {
  updateCounts();
  renderContinueBanner();

  const q = searchEl.value.trim().toLowerCase();
  filteredBooks = books.filter((b) => {
    if (activeFilter !== 'all' && b.status !== activeFilter) return false;
    if (q && !b.title.toLowerCase().includes(q) && !b.fileName.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  if (selectedIndex >= filteredBooks.length) {
    selectedIndex = filteredBooks.length - 1;
  }

  gridEl.innerHTML = '';
  emptyEl.classList.toggle('hidden', books.length > 0);
  listHeaderEl.classList.toggle('hidden', filteredBooks.length === 0);

  if (books.length > 0 && filteredBooks.length === 0) {
    const noMatch = document.createElement('p');
    noMatch.style.color = '#71717a';
    noMatch.style.padding = '20px 12px';
    noMatch.textContent = 'No books match the current filter.';
    gridEl.appendChild(noMatch);
    return;
  }

  filteredBooks.forEach((book, idx) => {
    const pct = computeProgressPercent(book);
    const row = document.createElement('div');
    row.className = `book-row${idx === selectedIndex ? ' selected' : ''}`;
    row.addEventListener('click', () => {
      window.open(getReaderUrl(book), '_blank');
    });

    const main = document.createElement('div');
    main.className = 'row-main';
    const dot = document.createElement('span');
    dot.className = `status-dot dot-${book.status}`;
    dot.title = book.status;
    const title = document.createElement('span');
    title.className = 'row-title';
    title.textContent = book.title;
    title.title = book.fileName;
    const fmt = document.createElement('span');
    fmt.className = 'fmt-pill';
    fmt.textContent = book.format;
    main.append(dot, title, fmt);

    const prog = document.createElement('div');
    prog.className = 'row-progress';
    const track = document.createElement('div');
    track.className = 'mini-track';
    const fill = document.createElement('div');
    fill.className = `mini-fill${book.status === 'finished' ? ' done' : ''}`;
    fill.style.width = `${pct}%`;
    track.appendChild(fill);
    const progText = document.createElement('span');
    if (book.format === 'pdf' && isPdfLocation(book.location) && book.totalPages > 0) {
      progText.textContent = `${book.location.page}/${book.totalPages} (${pct}%)`;
    } else if (book.format === 'epub' && !isPdfLocation(book.location) && book.location.cfi) {
      progText.textContent = `${pct}%`;
    } else {
      progText.textContent = book.status === 'finished' ? '100%' : '—';
    }
    prog.append(track, progText);

    const size = document.createElement('span');
    size.className = 'row-size';
    size.textContent = formatBytes(book.fileSize);

    const time = document.createElement('span');
    time.className = 'row-time';
    time.textContent = formatRelativeTime(book.lastReadAt);

    const actions = document.createElement('div');
    actions.className = 'row-actions';
    actions.addEventListener('click', (e) => e.stopPropagation());

    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'btn-row';
    toggleBtn.type = 'button';
    toggleBtn.textContent = book.status === 'finished' ? 'Reopen' : 'Done';
    toggleBtn.addEventListener('click', async () => {
      const nextStatus: ReadingStatus = book.status === 'finished' ? 'reading' : 'finished';
      await updateBookProgress(book.id, { status: nextStatus });
      await refresh();
    });

    const delBtn = document.createElement('button');
    delBtn.className = 'btn-row danger';
    delBtn.type = 'button';
    delBtn.textContent = '×';
    delBtn.title = 'Delete from library';
    delBtn.addEventListener('click', async () => {
      if (!confirm(`Remove "${book.title}" from pdffox?`)) return;
      await deleteBook(book.id);
      await refresh();
    });

    actions.append(toggleBtn, delBtn);
    row.append(main, prog, size, time, actions);
    gridEl.appendChild(row);
  });
}

async function updateStorageUsageUi(): Promise<void> {
  const { count, bytes } = await getStorageUsage();
  purgeBtn.textContent = count > 0 ? `Purge (${formatBytes(bytes)})` : 'Purge';
}

async function refresh(): Promise<void> {
  books = await getAllBooks();
  render();
  void updateStorageUsageUi();
}

async function updatePersistUi(): Promise<void> {
  if (!navigator.storage?.persisted || !navigator.storage?.persist) return;
  persistBtn.classList.remove('hidden');
  const isPersisted = await navigator.storage.persisted();
  if (isPersisted) {
    persistBtn.textContent = 'OPFS: Protected';
    persistBtn.className = 'btn btn-persisted';
    persistBtn.title = 'Browser will not automatically evict your PDFs or progress';
  } else {
    persistBtn.textContent = 'Protect Storage';
    persistBtn.className = 'btn btn-ghost';
    persistBtn.title = 'Ask browser for persistent storage (prevents automatic eviction)';
  }
}

async function requestPersistence(silentIfDenied = false): Promise<void> {
  if (!navigator.storage?.persist) return;
  const already = await navigator.storage.persisted();
  if (already) return;
  const granted = await navigator.storage.persist();
  await updatePersistUi();
  if (granted) {
    showBanner('Persistent storage enabled — browser will not evict your library.', 5000);
  } else if (!silentIfDenied) {
    showBanner(
      'Persistent storage not granted yet. Bookmarking this page or allowing the browser prompt enables it.',
      6000
    );
  }
}

async function handleFiles(files: FileList | File[]): Promise<void> {
  if (!files || files.length === 0) return;
  void requestPersistence(true);
  showBanner('Scanning and hashing books...');
  const res = await ingestBookFiles(files, (done, total, fileName) => {
    showBanner(`Importing ${done}/${total}: ${fileName}`);
  });
  await refresh();
  showBanner(
    `Import complete: ${res.added} added, ${res.skipped} already in library${
      res.failed ? `, ${res.failed} failed` : ''
    }.`,
    5000
  );
}

folderInput.addEventListener('change', () => {
  if (folderInput.files) void handleFiles(folderInput.files);
  folderInput.value = '';
});

filesInput.addEventListener('change', () => {
  if (filesInput.files) void handleFiles(filesInput.files);
  filesInput.value = '';
});

searchEl.addEventListener('input', () => {
  selectedIndex = 0;
  render();
});

for (const btn of filterButtons) {
  btn.addEventListener('click', () => {
    activeFilter = (btn.dataset.filter as 'all' | ReadingStatus) || 'all';
    selectedIndex = 0;
    for (const b of filterButtons) b.classList.toggle('active', b === btn);
    render();
  });
}

exportBtn.addEventListener('click', async () => {
  const json = await exportLibraryJson();
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pdffox-state-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

importStateInput.addEventListener('change', async () => {
  const file = importStateInput.files?.[0];
  importStateInput.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    const count = await importProgressJson(text);
    await refresh();
    showBanner(`Restored reading progress for ${count} book(s).`, 5000);
  } catch (err) {
    showBanner(`Failed to import state: ${err instanceof Error ? err.message : String(err)}`, 6000);
  }
});

let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragDepth++;
  dropOverlay.classList.remove('hidden');
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.classList.add('hidden');
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.classList.add('hidden');
  if (e.dataTransfer?.files?.length) {
    void handleFiles(e.dataTransfer.files);
  }
});

const vimHelp = createVimHelpModal('Library Vim Bindings', [
  { key: 'j / k or ↓ / ↑', desc: 'Move selection down / up' },
  { key: 'Ctrl+d / Ctrl+u', desc: 'Jump half page down / up' },
  { key: 'gg / G', desc: 'Jump to top / bottom' },
  { key: 'Enter / o / l', desc: 'Open selected book' },
  { key: 'd', desc: 'Toggle Done / Reopen' },
  { key: 'x', desc: 'Delete selected book' },
  { key: '1 2 3 4', desc: 'All / Reading / Queued / Finished' },
  { key: '/ or ⌘K', desc: 'Filter books' },
  { key: 'Esc', desc: 'Clear search / close' },
]);

function syncVimUi(): void {
  const on = isVimModeEnabled();
  vimBtn.textContent = on ? 'Vim: ON' : 'Vim: OFF';
  vimBtn.style.borderColor = on ? 'rgba(249, 115, 22, 0.45)' : '';
  vimBtn.style.color = on ? '#fb923c' : '';
  kbdFooter.classList.toggle('hidden', !on);
  if (!on) vimHelp.close();
}

vimBtn.addEventListener('click', () => {
  setVimModeEnabled(!isVimModeEnabled());
  syncVimUi();
});

let lastGTime = 0;

window.addEventListener('keydown', (e) => {
  const inSearch = document.activeElement === searchEl;
  const vimOn = isVimModeEnabled();
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    vimHelp.close();
    searchEl.focus();
    searchEl.select();
    return;
  }
  if (vimOn && e.key === '?' && !inSearch) {
    e.preventDefault();
    vimHelp.toggle();
    return;
  }
  if (vimOn && e.key === '/' && !inSearch) {
    e.preventDefault();
    vimHelp.close();
    searchEl.focus();
    return;
  }
  if (e.key === 'Escape') {
    if (vimHelp.isOpen()) {
      vimHelp.close();
      return;
    }
    if (searchEl.value) {
      searchEl.value = '';
      render();
    }
    searchEl.blur();
    return;
  }
  if (vimHelp.isOpen()) return;
  if (inSearch && e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter') {
    return;
  }

  if (vimOn && !inSearch && ['1', '2', '3', '4'].includes(e.key)) {
    const idx = Number.parseInt(e.key, 10) - 1;
    filterButtons[idx]?.click();
    return;
  }

  if (filteredBooks.length === 0) return;

  if (vimOn && e.ctrlKey && e.key.toLowerCase() === 'd') {
    e.preventDefault();
    selectedIndex = Math.min(filteredBooks.length - 1, Math.max(0, selectedIndex) + 8);
    updateSelectionUi();
    return;
  }
  if (vimOn && e.ctrlKey && e.key.toLowerCase() === 'u') {
    e.preventDefault();
    selectedIndex = Math.max(0, (selectedIndex < 0 ? 0 : selectedIndex) - 8);
    updateSelectionUi();
    return;
  }

  if (vimOn && !inSearch && e.key === 'g') {
    const now = Date.now();
    if (now - lastGTime < 500) {
      selectedIndex = 0;
      updateSelectionUi();
      lastGTime = 0;
    } else {
      lastGTime = now;
    }
    return;
  }
  if (vimOn && !inSearch && e.key === 'G') {
    selectedIndex = filteredBooks.length - 1;
    updateSelectionUi();
    return;
  }

  if (e.key === 'ArrowDown' || (vimOn && !inSearch && e.key === 'j')) {
    e.preventDefault();
    selectedIndex = Math.min(filteredBooks.length - 1, selectedIndex + 1);
    updateSelectionUi();
  } else if (e.key === 'ArrowUp' || (vimOn && !inSearch && e.key === 'k')) {
    e.preventDefault();
    selectedIndex = Math.max(0, selectedIndex - 1);
    updateSelectionUi();
  } else if (
    (e.key === 'Enter' || (vimOn && !inSearch && (e.key === 'o' || e.key === 'l'))) &&
    selectedIndex >= 0 &&
    filteredBooks[selectedIndex]
  ) {
    e.preventDefault();
    window.open(getReaderUrl(filteredBooks[selectedIndex]), '_blank');
  } else if (vimOn && !inSearch && e.key === 'd' && selectedIndex >= 0 && filteredBooks[selectedIndex]) {
    e.preventDefault();
    const book = filteredBooks[selectedIndex];
    const nextStatus: ReadingStatus = book.status === 'finished' ? 'reading' : 'finished';
    void updateBookProgress(book.id, { status: nextStatus }).then(() => refresh());
  } else if (vimOn && !inSearch && e.key === 'x' && selectedIndex >= 0 && filteredBooks[selectedIndex]) {
    e.preventDefault();
    const book = filteredBooks[selectedIndex];
    if (confirm(`Remove "${book.title}" from pdffox?`)) {
      void deleteBook(book.id).then(() => refresh());
    }
  }
});

window.addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY) {
    void refresh();
  } else if (event.key === VIM_MODE_KEY) {
    syncVimUi();
  }
});

persistBtn.addEventListener('click', () => {
  void requestPersistence(false);
});

purgeBtn.addEventListener('click', async () => {
  const { count, bytes } = await getStorageUsage();
  if (count === 0 && books.length === 0) {
    showBanner('Browser storage is already empty.', 3000);
    return;
  }
  const ok = confirm(
    `Purge ${count} cached PDF(s) (${formatBytes(bytes)}) and clear library metadata from browser storage?\n\nYour original files on disk will not be touched.`
  );
  if (!ok) return;
  const res = await purgeAllStorage();
  await refresh();
  showBanner(`Purged ${res.count} cached PDF(s) (${formatBytes(res.bytes)} freed).`, 5000);
});

syncVimUi();
void updatePersistUi();
void refresh();
