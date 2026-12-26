import {
  STORAGE_KEY,
  deleteBook,
  exportLibraryJson,
  getAllBooks,
  getReaderUrl,
  getStorageUsage,
  importProgressJson,
  ingestPdfFiles,
  purgeAllStorage,
  updateBookProgress,
} from '../storage/library';
import { BookRecord, ReadingStatus, computeProgressPercent, isPdfLocation } from '../types/book';

const gridEl = document.getElementById('grid') as HTMLElement;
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
const filterButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.filter-btn'));

let books: BookRecord[] = [];
let activeFilter: 'all' | ReadingStatus = 'all';

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatRelativeTime(ts: number): string {
  if (!ts) return 'Never opened';
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return 'Just now';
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

function render(): void {
  const q = searchEl.value.trim().toLowerCase();
  const filtered = books.filter((b) => {
    if (activeFilter !== 'all' && b.status !== activeFilter) return false;
    if (q && !b.title.toLowerCase().includes(q) && !b.fileName.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  gridEl.innerHTML = '';
  emptyEl.classList.toggle('hidden', books.length > 0);

  if (books.length > 0 && filtered.length === 0) {
    const noMatch = document.createElement('p');
    noMatch.style.color = '#a1a1aa';
    noMatch.textContent = 'No books match the current filter.';
    gridEl.appendChild(noMatch);
    return;
  }

  for (const book of filtered) {
    const pct = computeProgressPercent(book);
    const card = document.createElement('article');
    card.className = 'card';

    const top = document.createElement('div');
    top.className = 'card-top';
    top.addEventListener('click', () => {
      window.open(getReaderUrl(book), '_blank');
    });

    const title = document.createElement('h3');
    title.className = 'card-title';
    title.textContent = book.title;

    const badge = document.createElement('span');
    badge.className = `badge badge-${book.status}`;
    badge.textContent = book.status;

    top.append(title, badge);

    const meta = document.createElement('div');
    meta.className = 'card-meta';
    const pageInfo = document.createElement('span');
    if (book.format === 'pdf' && isPdfLocation(book.location) && book.totalPages > 0) {
      pageInfo.textContent = `Page ${book.location.page} of ${book.totalPages} · ${pct}%`;
    } else {
      pageInfo.textContent = formatBytes(book.fileSize);
    }
    const timeInfo = document.createElement('span');
    timeInfo.textContent = formatRelativeTime(book.lastReadAt);
    meta.append(pageInfo, timeInfo);

    const track = document.createElement('div');
    track.className = 'progress-track';
    const fill = document.createElement('div');
    fill.className = `progress-fill${book.status === 'finished' ? ' done' : ''}`;
    fill.style.width = `${pct}%`;
    track.appendChild(fill);

    const actions = document.createElement('div');
    actions.className = 'card-actions';

    const openBtn = document.createElement('button');
    openBtn.className = 'btn-sm open';
    openBtn.type = 'button';
    openBtn.textContent = book.status === 'reading' ? 'Resume' : 'Open';
    openBtn.addEventListener('click', () => {
      window.open(getReaderUrl(book), '_blank');
    });

    const right = document.createElement('div');
    right.className = 'card-actions-right';

    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'btn-sm';
    toggleBtn.type = 'button';
    toggleBtn.textContent = book.status === 'finished' ? 'Mark Reading' : 'Mark Done';
    toggleBtn.addEventListener('click', async () => {
      const nextStatus: ReadingStatus = book.status === 'finished' ? 'reading' : 'finished';
      await updateBookProgress(book.id, { status: nextStatus });
      await refresh();
    });

    const delBtn = document.createElement('button');
    delBtn.className = 'btn-sm danger';
    delBtn.type = 'button';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', async () => {
      if (!confirm(`Remove "${book.title}" from pdffox?`)) return;
      await deleteBook(book.id);
      await refresh();
    });

    right.append(toggleBtn, delBtn);
    actions.append(openBtn, right);

    card.append(top, meta, track, actions);
    gridEl.appendChild(card);
  }
}

async function updateStorageUsageUi(): Promise<void> {
  const { count, bytes } = await getStorageUsage();
  purgeBtn.textContent =
    count > 0 ? `Purge Storage (${formatBytes(bytes)})` : 'Purge Storage';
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
    persistBtn.textContent = 'Storage: Protected';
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
    showBanner('Persistent storage enabled — Firefox will not evict your library.', 5000);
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
  showBanner('Scanning and hashing PDFs...');
  const res = await ingestPdfFiles(files, (done, total, fileName) => {
    showBanner(`Importing ${done} / ${total}: ${fileName}`);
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

searchEl.addEventListener('input', render);

for (const btn of filterButtons) {
  btn.addEventListener('click', () => {
    activeFilter = (btn.dataset.filter as 'all' | ReadingStatus) || 'all';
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

// Auto-refresh when reading progress updates in another tab
window.addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY) {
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

void updatePersistUi();
void refresh();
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

void updatePersistUi();
void refresh();
