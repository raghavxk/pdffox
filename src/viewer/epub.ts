import ePub, { Book, NavItem, Rendition } from 'epubjs';

import { getBook, updateBookProgress } from '../storage/library';
import { getBookFile } from '../storage/opfs';
import { BookRecord, EpubLocation, isPdfLocation } from '../types/book';
import {
  VIM_MODE_KEY,
  createVimHelpModal,
  isVimModeEnabled,
  setVimModeEnabled,
} from '../utils/vim-help';

const NIGHT_MODE_KEY = 'pdffox_night_mode_v1';
const FONT_SIZE_KEY = 'pdffox_epub_font_pct_v1';

const toolbarEl = document.getElementById('toolbar') as HTMLElement;
const topProgressFill = document.getElementById('top-progress-fill') as HTMLDivElement;
const titleEl = document.getElementById('book-title') as HTMLSpanElement;
const progressLabel = document.getElementById('progress-label') as HTMLSpanElement;
const fontLabel = document.getElementById('font-label') as HTMLSpanElement;
const backBtn = document.getElementById('back-library') as HTMLButtonElement;
const outlineBtn = document.getElementById('toggle-outline') as HTMLButtonElement;
const outlineSidebar = document.getElementById('outline-sidebar') as HTMLElement;
const outlineList = document.getElementById('outline-list') as HTMLElement;
const prevBtn = document.getElementById('prev-page') as HTMLButtonElement;
const nextBtn = document.getElementById('next-page') as HTMLButtonElement;
const edgePrevBtn = document.getElementById('edge-prev') as HTMLButtonElement;
const edgeNextBtn = document.getElementById('edge-next') as HTMLButtonElement;
const fontDecBtn = document.getElementById('font-dec') as HTMLButtonElement;
const fontIncBtn = document.getElementById('font-inc') as HTMLButtonElement;
const toggleNightBtn = document.getElementById('toggle-night') as HTMLButtonElement;
const toggleVimBtn = document.getElementById('toggle-vim') as HTMLButtonElement;
const toggleDoneBtn = document.getElementById('toggle-done') as HTMLButtonElement;
const errorBox = document.getElementById('error-box') as HTMLDivElement;

let currentBook: BookRecord | null = null;
let epubBook: Book | null = null;
let rendition: Rendition | null = null;
let currentCfi = '';
let currentPct = 0;
let isRestored = false;
let saveTimer: number | null = null;
let hideToolbarTimer: number | null = null;
let isToolbarHovered = false;
let fontPct = Number.parseInt(window.localStorage.getItem(FONT_SIZE_KEY) || '100', 10) || 100;

function showError(msg: string): void {
  errorBox.textContent = msg;
  errorBox.classList.remove('hidden');
}

function updateProgressUi(pct: number): void {
  const clamped = Math.min(100, Math.max(0, Math.round(pct)));
  topProgressFill.style.width = `${clamped}%`;
  progressLabel.textContent = `${clamped}%`;
}

function updateDoneButton(status: BookRecord['status']): void {
  const isDone = status === 'finished';
  toggleDoneBtn.textContent = isDone ? 'Completed' : 'Done';
  toggleDoneBtn.classList.toggle('done', isDone);
}

function applyNightMode(enabled: boolean): void {
  document.body.classList.toggle('light-reader', !enabled);
  toggleNightBtn.classList.toggle('active', enabled);
  window.localStorage.setItem(NIGHT_MODE_KEY, enabled ? '1' : '0');
  rendition?.themes.select(enabled ? 'night' : 'light');
}

function applyFontSize(pct: number): void {
  fontPct = Math.min(180, Math.max(70, pct));
  fontLabel.textContent = `${fontPct}%`;
  window.localStorage.setItem(FONT_SIZE_KEY, String(fontPct));
  rendition?.themes.fontSize(`${fontPct}%`);
}

function showToolbarTemporarily(): void {
  toolbarEl.classList.remove('auto-hidden');
  if (hideToolbarTimer !== null) {
    window.clearTimeout(hideToolbarTimer);
  }
  hideToolbarTimer = window.setTimeout(() => {
    const keepVisible = isToolbarHovered || !outlineSidebar.classList.contains('hidden');
    if (!keepVisible) {
      toolbarEl.classList.add('auto-hidden');
    }
  }, 2400);
}

async function flushProgress(): Promise<void> {
  if (!currentBook || !isRestored || !currentCfi) return;
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer);
    saveTimer = null;
  }

  const location: EpubLocation = {
    cfi: currentCfi,
    percentage: currentPct,
  };
  const nextStatus = currentBook.status === 'queued' ? 'reading' : currentBook.status;

  const updated = await updateBookProgress(currentBook.id, {
    location,
    status: nextStatus,
    lastReadAt: Date.now(),
  });

  if (updated) {
    currentBook = updated;
    updateDoneButton(updated.status);
  }
}

function scheduleSave(): void {
  if (!isRestored) return;
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer);
  }
  saveTimer = window.setTimeout(() => {
    void flushProgress();
  }, 400);
}

function renderToc(items: NavItem[], depth = 0): void {
  for (const item of items) {
    const btn = document.createElement('button');
    btn.className = 'outline-item';
    btn.type = 'button';
    btn.style.paddingLeft = `${8 + depth * 14}px`;
    btn.textContent = item.label.trim() || '(Untitled section)';
    btn.addEventListener('click', () => {
      if (item.href && rendition) {
        void rendition.display(item.href);
      }
    });
    outlineList.appendChild(btn);
    if (item.subitems && item.subitems.length > 0) {
      renderToc(item.subitems, depth + 1);
    }
  }
}

async function init(): Promise<void> {
  const nightEnabled = window.localStorage.getItem(NIGHT_MODE_KEY) === '1';
  applyNightMode(nightEnabled);
  applyFontSize(fontPct);
  showToolbarTemporarily();

  const params = new URLSearchParams(window.location.search);
  const id = params.get('id');
  if (!id) {
    showError('Missing book ID in URL.');
    return;
  }

  const book = await getBook(id);
  if (!book) {
    showError('Book not found in library.');
    return;
  }
  currentBook = book;
  document.title = `${book.title} — pdffox`;
  titleEl.textContent = book.title;
  updateDoneButton(book.status);

  const file = await getBookFile(id);
  if (!file) {
    showError('EPUB binary missing from local browser storage. Try re-importing it in Library.');
    return;
  }

  const buffer = await file.arrayBuffer();
  epubBook = ePub(buffer);
  await epubBook.ready;

  rendition = epubBook.renderTo('epub-viewer', {
    width: '100%',
    height: '100%',
    spread: 'none',
  });

  rendition.themes.register('night', {
    body: {
      background: '#09090b !important',
      color: '#e4e4e7 !important',
      'line-height': '1.65 !important',
    },
    'p, li, div, span, h1, h2, h3, h4, h5, h6': {
      color: 'inherit !important',
    },
    a: {
      color: '#fb923c !important',
    },
  });

  rendition.themes.register('light', {
    body: {
      background: '#f5f3ee !important',
      color: '#1c1917 !important',
      'line-height': '1.65 !important',
    },
    a: {
      color: '#c2410c !important',
    },
  });

  applyNightMode(nightEnabled);
  applyFontSize(fontPct);

  const savedLoc: EpubLocation =
    !isPdfLocation(book.location) && book.location.cfi
      ? book.location
      : { cfi: '', percentage: 0 };

  if (savedLoc.percentage > 0) {
    updateProgressUi(savedLoc.percentage);
  }

  rendition.on('relocated', (loc: { start?: { cfi?: string } }) => {
    const cfi = loc?.start?.cfi;
    if (!cfi) return;
    currentCfi = cfi;
    if (epubBook && epubBook.locations.length() > 0) {
      const ratio = epubBook.locations.percentageFromCfi(cfi);
      if (Number.isFinite(ratio)) {
        currentPct = Math.round(ratio * 100);
        updateProgressUi(currentPct);
      }
    }
    scheduleSave();
  });

  rendition.on('keydown', handleVimKey);

  await rendition.display(savedLoc.cfi || undefined);
  isRestored = true;

  // Generate location index in the background for accurate percentage progress
  void epubBook.locations.generate(1200).then(() => {
    if (currentCfi && epubBook) {
      const ratio = epubBook.locations.percentageFromCfi(currentCfi);
      if (Number.isFinite(ratio)) {
        currentPct = Math.round(ratio * 100);
        updateProgressUi(currentPct);
        void flushProgress();
      }
    }
  });

  const nav = await epubBook.loaded.navigation;
  if (nav?.toc?.length) {
    renderToc(nav.toc);
  } else {
    outlineList.innerHTML = '<div style="padding:10px;color:#71717a;">No table of contents</div>';
  }
}

toolbarEl.addEventListener('mouseenter', () => {
  isToolbarHovered = true;
  toolbarEl.classList.remove('auto-hidden');
});
toolbarEl.addEventListener('mouseleave', () => {
  isToolbarHovered = false;
  showToolbarTemporarily();
});
window.addEventListener('mousemove', (e) => {
  if (e.clientY < 80) showToolbarTemporarily();
});

backBtn.addEventListener('click', async () => {
  await flushProgress();
  window.location.href = '../';
});

outlineBtn.addEventListener('click', () => {
  outlineSidebar.classList.toggle('hidden');
  outlineBtn.classList.toggle('active', !outlineSidebar.classList.contains('hidden'));
  showToolbarTemporarily();
});

prevBtn.addEventListener('click', () => void rendition?.prev());
nextBtn.addEventListener('click', () => void rendition?.next());
edgePrevBtn.addEventListener('click', () => void rendition?.prev());
edgeNextBtn.addEventListener('click', () => void rendition?.next());

fontDecBtn.addEventListener('click', () => applyFontSize(fontPct - 10));
fontIncBtn.addEventListener('click', () => applyFontSize(fontPct + 10));

toggleNightBtn.addEventListener('click', () => {
  applyNightMode(document.body.classList.contains('light-reader'));
});

toggleDoneBtn.addEventListener('click', async () => {
  if (!currentBook) return;
  const nextStatus = currentBook.status === 'finished' ? 'reading' : 'finished';
  const updated = await updateBookProgress(currentBook.id, {
    status: nextStatus,
    lastReadAt: Date.now(),
  });
  if (updated) {
    currentBook = updated;
    updateDoneButton(updated.status);
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    void flushProgress();
  }
});

window.addEventListener('pagehide', () => {
  void flushProgress();
});

const vimHelp = createVimHelpModal('EPUB Vim Bindings', [
  { key: 'j / l / →', desc: 'Next page' },
  { key: 'k / h / ←', desc: 'Previous page' },
  { key: 'gg / G', desc: 'Jump to start / end of book' },
  { key: '+ / - / 0', desc: 'Font size larger / smaller / 100%' },
  { key: 'o / t', desc: 'Toggle TOC / floating toolbar' },
  { key: 'Esc / ?', desc: 'Close / toggle help' },
]);

function syncVimUi(): void {
  const on = isVimModeEnabled();
  toggleVimBtn.classList.toggle('active', on);
  if (!on) vimHelp.close();
}

toggleVimBtn.addEventListener('click', () => {
  setVimModeEnabled(!isVimModeEnabled());
  syncVimUi();
});

syncVimUi();

window.addEventListener('storage', (e) => {
  if (e.key === VIM_MODE_KEY) syncVimUi();
});

let lastGTime = 0;

function handleVimKey(e: KeyboardEvent): void {
  const vimOn = isVimModeEnabled();
  if (e.key === 'Escape' && vimHelp.isOpen()) {
    vimHelp.close();
    return;
  }
  if (vimOn && e.key === '?') {
    e.preventDefault();
    vimHelp.toggle();
    return;
  }
  if (vimHelp.isOpen()) return;

  if (vimOn && e.key === 'g') {
    const now = Date.now();
    if (now - lastGTime < 500) {
      void rendition?.display(0);
      lastGTime = 0;
    } else {
      lastGTime = now;
    }
    return;
  }
  if (vimOn && e.key === 'G' && epubBook) {
    const spine = epubBook.spine as unknown as { last?: () => { href?: string } };
    const last = spine.last?.();
    if (last?.href) void rendition?.display(last.href);
    return;
  }

  if (e.key === 'ArrowRight' || (vimOn && (e.key === 'j' || e.key === 'l' || e.key === 'n'))) {
    void rendition?.next();
  } else if (
    e.key === 'ArrowLeft' ||
    (vimOn && (e.key === 'k' || e.key === 'h' || e.key === 'p'))
  ) {
    void rendition?.prev();
  } else if (e.key === '=' || e.key === '+') {
    applyFontSize(fontPct + 10);
  } else if (e.key === '-') {
    applyFontSize(fontPct - 10);
  } else if (vimOn && e.key === '0') {
    applyFontSize(100);
  } else if (vimOn && e.key === 'o') {
    outlineBtn.click();
  } else if (vimOn && e.key === 't') {
    if (toolbarEl.classList.contains('auto-hidden')) {
      showToolbarTemporarily();
    } else {
      toolbarEl.classList.add('auto-hidden');
    }
  }
}

window.addEventListener('keydown', handleVimKey);

void init().catch((err) => {
  console.error('pdffox epub error:', err);
  showError(`Failed to open EPUB: ${err instanceof Error ? err.message : String(err)}`);
});
