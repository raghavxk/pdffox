import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  EventBus,
  PDFFindController,
  PDFLinkService,
  PDFViewer,
} from 'pdfjs-dist/web/pdf_viewer.mjs';
import 'pdfjs-dist/web/pdf_viewer.css';

import { getBook, updateBookProgress } from '../storage/library';
import { getBookFile } from '../storage/opfs';
import { BookRecord, PdfLocation, isPdfLocation } from '../types/book';
import {
  VIM_MODE_KEY,
  createVimHelpModal,
  isVimModeEnabled,
  setVimModeEnabled,
} from '../utils/vim-help';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const NIGHT_MODE_KEY = 'pdffox_night_mode_v1';

const toolbarEl = document.getElementById('toolbar') as HTMLElement;
const topProgressFill = document.getElementById('top-progress-fill') as HTMLDivElement;
const container = document.getElementById('viewer-container') as HTMLDivElement;
const viewerEl = document.getElementById('viewer') as HTMLDivElement;
const titleEl = document.getElementById('book-title') as HTMLSpanElement;
const pageInput = document.getElementById('page-input') as HTMLInputElement;
const pageTotalEl = document.getElementById('page-total') as HTMLSpanElement;
const zoomSelect = document.getElementById('zoom-select') as HTMLSelectElement;
const backBtn = document.getElementById('back-library') as HTMLButtonElement;
const outlineBtn = document.getElementById('toggle-outline') as HTMLButtonElement;
const outlineSidebar = document.getElementById('outline-sidebar') as HTMLElement;
const outlineList = document.getElementById('outline-list') as HTMLElement;
const prevBtn = document.getElementById('prev-page') as HTMLButtonElement;
const nextBtn = document.getElementById('next-page') as HTMLButtonElement;
const zoomInBtn = document.getElementById('zoom-in') as HTMLButtonElement;
const zoomOutBtn = document.getElementById('zoom-out') as HTMLButtonElement;
const toggleFindBtn = document.getElementById('toggle-find') as HTMLButtonElement;
const toggleNightBtn = document.getElementById('toggle-night') as HTMLButtonElement;
const toggleVimBtn = document.getElementById('toggle-vim') as HTMLButtonElement;
const toggleDoneBtn = document.getElementById('toggle-done') as HTMLButtonElement;
const findBar = document.getElementById('find-bar') as HTMLDivElement;
const findInput = document.getElementById('find-input') as HTMLInputElement;
const findCountEl = document.getElementById('find-count') as HTMLSpanElement;
const findPrevBtn = document.getElementById('find-prev') as HTMLButtonElement;
const findNextBtn = document.getElementById('find-next') as HTMLButtonElement;
const findCloseBtn = document.getElementById('find-close') as HTMLButtonElement;
const errorBox = document.getElementById('error-box') as HTMLDivElement;

let currentBook: BookRecord | null = null;
let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
let pdfViewer: PDFViewer | null = null;
let eventBus: EventBus | null = null;
let isRestored = false;
let saveTimer: number | null = null;
let hideToolbarTimer: number | null = null;
let isToolbarHovered = false;

function showError(msg: string): void {
  errorBox.textContent = msg;
  errorBox.classList.remove('hidden');
}

function updateTopProgress(page: number, total: number): void {
  if (total <= 0) return;
  const pct = Math.min(100, Math.max(0, (page / total) * 100));
  topProgressFill.style.width = `${pct}%`;
}

function updateDoneButton(status: BookRecord['status']): void {
  const isDone = status === 'finished';
  toggleDoneBtn.textContent = isDone ? 'Completed' : 'Done';
  toggleDoneBtn.classList.toggle('done', isDone);
}

function applyNightMode(enabled: boolean): void {
  viewerEl.classList.toggle('night-pages', enabled);
  toggleNightBtn.classList.toggle('active', enabled);
  window.localStorage.setItem(NIGHT_MODE_KEY, enabled ? '1' : '0');
}

function showToolbarTemporarily(): void {
  toolbarEl.classList.remove('auto-hidden');
  if (hideToolbarTimer !== null) {
    window.clearTimeout(hideToolbarTimer);
  }
  hideToolbarTimer = window.setTimeout(() => {
    const keepVisible =
      isToolbarHovered ||
      !findBar.classList.contains('hidden') ||
      !outlineSidebar.classList.contains('hidden') ||
      document.activeElement === pageInput ||
      document.activeElement === zoomSelect;
    if (!keepVisible) {
      toolbarEl.classList.add('auto-hidden');
    }
  }, 2400);
}

function openFindBar(): void {
  findBar.classList.remove('hidden');
  toggleFindBtn.classList.add('active');
  showToolbarTemporarily();
  findInput.focus();
  findInput.select();
}

function closeFindBar(): void {
  findBar.classList.add('hidden');
  toggleFindBtn.classList.remove('active');
  findCountEl.textContent = '';
  eventBus?.dispatch('findbarclose', {});
}

function dispatchFind(findPrevious: boolean, type: '' | 'again' = 'again'): void {
  const query = findInput.value;
  if (!eventBus) return;
  if (!query) {
    findCountEl.textContent = '';
    eventBus.dispatch('findbarclose', {});
    return;
  }
  eventBus.dispatch('find', {
    type,
    query,
    caseSensitive: false,
    entireWord: false,
    highlightAll: true,
    findPrevious,
  });
}

async function flushProgress(): Promise<void> {
  if (!currentBook || !pdfViewer || !pdfDoc || !isRestored) return;
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer);
    saveTimer = null;
  }

  const location: PdfLocation = {
    page: pdfViewer.currentPageNumber,
    scrollTop: Math.round(container.scrollTop),
    zoom: String(pdfViewer.currentScaleValue || pdfViewer.currentScale),
  };

  const nextStatus = currentBook.status === 'queued' ? 'reading' : currentBook.status;

  const updated = await updateBookProgress(currentBook.id, {
    location,
    totalPages: pdfDoc.numPages,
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

interface OutlineNode {
  title: string;
  dest: string | unknown[] | null;
  items?: OutlineNode[];
}

function renderOutlineNodes(
  nodes: OutlineNode[],
  linkService: PDFLinkService,
  depth = 0
): void {
  for (const node of nodes) {
    const btn = document.createElement('button');
    btn.className = 'outline-item';
    btn.type = 'button';
    btn.style.paddingLeft = `${8 + depth * 14}px`;
    btn.textContent = node.title || '(Untitled section)';
    btn.addEventListener('click', () => {
      if (node.dest) {
        void linkService.goToDestination(node.dest);
      }
    });
    outlineList.appendChild(btn);

    if (node.items && node.items.length > 0) {
      renderOutlineNodes(node.items, linkService, depth + 1);
    }
  }
}

async function init(): Promise<void> {
  applyNightMode(window.localStorage.getItem(NIGHT_MODE_KEY) === '1');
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
    showError('PDF binary missing from local browser storage. Try re-importing it in Library.');
    return;
  }

  const buffer = await file.arrayBuffer();
  eventBus = new EventBus();
  const linkService = new PDFLinkService({ eventBus });
  const findController = new PDFFindController({ linkService, eventBus });

  pdfViewer = new PDFViewer({
    container,
    viewer: viewerEl,
    eventBus,
    linkService,
    findController,
    textLayerMode: 1,
  });
  linkService.setViewer(pdfViewer);

  const loadingTask = pdfjsLib.getDocument({ data: buffer });
  pdfDoc = await loadingTask.promise;

  pageTotalEl.textContent = `/ ${pdfDoc.numPages}`;
  pageInput.max = String(pdfDoc.numPages);

  pdfViewer.setDocument(pdfDoc);
  linkService.setDocument(pdfDoc, null);
  findController.setDocument(pdfDoc);

  const savedLoc: PdfLocation = isPdfLocation(book.location)
    ? book.location
    : { page: 1, scrollTop: 0, zoom: 'page-width' };

  eventBus.on('pagesinit', () => {
    if (!pdfViewer || !pdfDoc) return;
    const zoom = savedLoc.zoom || 'page-width';
    pdfViewer.currentScaleValue = zoom;
    if (Array.from(zoomSelect.options).some((o) => o.value === zoom)) {
      zoomSelect.value = zoom;
    }

    const targetPage = Math.min(Math.max(1, savedLoc.page || 1), pdfDoc.numPages);
    pdfViewer.currentPageNumber = targetPage;
    pageInput.value = String(targetPage);
    updateTopProgress(targetPage, pdfDoc.numPages);

    window.requestAnimationFrame(() => {
      if (savedLoc.scrollTop > 0) {
        container.scrollTop = savedLoc.scrollTop;
      }
      isRestored = true;
      void flushProgress();
    });
  });

  eventBus.on('pagechanging', (evt: { pageNumber: number }) => {
    pageInput.value = String(evt.pageNumber);
    if (pdfDoc) updateTopProgress(evt.pageNumber, pdfDoc.numPages);
    scheduleSave();
  });

  eventBus.on('scalechanging', (evt: { scale: number; presetValue?: string }) => {
    const val = evt.presetValue || String(evt.scale);
    if (Array.from(zoomSelect.options).some((o) => o.value === val)) {
      zoomSelect.value = val;
    }
    scheduleSave();
  });

  eventBus.on(
    'updatefindmatchescount',
    (evt: { matchesCount: { current: number; total: number } }) => {
      const { current, total } = evt.matchesCount;
      findCountEl.textContent = total > 0 ? `${current}/${total}` : '0/0';
    }
  );

  eventBus.on(
    'updatefindcontrolstate',
    (evt: { state: number; matchesCount: { current: number; total: number } }) => {
      if (evt.state === 1) {
        findCountEl.textContent = '0/0';
      } else if (evt.matchesCount) {
        const { current, total } = evt.matchesCount;
        findCountEl.textContent = total > 0 ? `${current}/${total}` : '';
      }
    }
  );

  container.addEventListener('scroll', scheduleSave, { passive: true });

  const outline = (await pdfDoc.getOutline()) as OutlineNode[] | null;
  if (outline && outline.length > 0) {
    renderOutlineNodes(outline, linkService);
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

prevBtn.addEventListener('click', () => {
  if (pdfViewer && pdfViewer.currentPageNumber > 1) {
    pdfViewer.currentPageNumber -= 1;
  }
});

nextBtn.addEventListener('click', () => {
  if (pdfViewer && pdfDoc && pdfViewer.currentPageNumber < pdfDoc.numPages) {
    pdfViewer.currentPageNumber += 1;
  }
});

pageInput.addEventListener('change', () => {
  if (!pdfViewer || !pdfDoc) return;
  const num = Number.parseInt(pageInput.value, 10);
  if (Number.isFinite(num)) {
    pdfViewer.currentPageNumber = Math.min(Math.max(1, num), pdfDoc.numPages);
  }
});

zoomSelect.addEventListener('change', () => {
  if (pdfViewer) {
    pdfViewer.currentScaleValue = zoomSelect.value;
  }
});

zoomInBtn.addEventListener('click', () => {
  if (pdfViewer) {
    pdfViewer.currentScale = Math.min(4, pdfViewer.currentScale * 1.15);
  }
});

zoomOutBtn.addEventListener('click', () => {
  if (pdfViewer) {
    pdfViewer.currentScale = Math.max(0.25, pdfViewer.currentScale / 1.15);
  }
});

toggleNightBtn.addEventListener('click', () => {
  applyNightMode(!viewerEl.classList.contains('night-pages'));
});

toggleFindBtn.addEventListener('click', () => {
  if (findBar.classList.contains('hidden')) {
    openFindBar();
  } else {
    closeFindBar();
  }
});

findInput.addEventListener('input', () => dispatchFind(false, ''));
findInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    dispatchFind(e.shiftKey, 'again');
  } else if (e.key === 'Escape') {
    e.preventDefault();
    closeFindBar();
  }
});
findNextBtn.addEventListener('click', () => dispatchFind(false, 'again'));
findPrevBtn.addEventListener('click', () => dispatchFind(true, 'again'));
findCloseBtn.addEventListener('click', closeFindBar);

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

const vimHelp = createVimHelpModal('PDF Vim Bindings', [
  { key: 'j / k', desc: 'Scroll down / up' },
  { key: 'Ctrl+d / Ctrl+u', desc: 'Scroll half page down / up' },
  { key: 'h / l or ← / →', desc: 'Previous / next page' },
  { key: 'gg / G', desc: 'First / last page' },
  { key: '/ or ⌘F', desc: 'Find in PDF (n / N next / prev)' },
  { key: '+ / - / 0', desc: 'Zoom in / out / fit width' },
  { key: 'o / t', desc: 'Toggle TOC / floating toolbar' },
  { key: 'Esc / ?', desc: 'Close overlays / toggle help' },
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

window.addEventListener('keydown', (e) => {
  const vimOn = isVimModeEnabled();
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    vimHelp.close();
    openFindBar();
    return;
  }
  if (e.key === 'Escape') {
    if (vimHelp.isOpen()) {
      vimHelp.close();
      return;
    }
    if (!findBar.classList.contains('hidden')) {
      e.preventDefault();
      closeFindBar();
      return;
    }
  }
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  if (vimOn && e.key === '?') {
    e.preventDefault();
    vimHelp.toggle();
    return;
  }
  if (vimHelp.isOpen() || !pdfViewer || !pdfDoc) return;

  const findOpen = !findBar.classList.contains('hidden') && Boolean(findInput.value);

  if (vimOn && e.key === '/') {
    e.preventDefault();
    openFindBar();
  } else if (vimOn && e.key === 'j') {
    e.preventDefault();
    container.scrollBy({ top: 90, behavior: 'smooth' });
  } else if (vimOn && e.key === 'k') {
    e.preventDefault();
    container.scrollBy({ top: -90, behavior: 'smooth' });
  } else if (vimOn && e.ctrlKey && e.key.toLowerCase() === 'd') {
    e.preventDefault();
    container.scrollBy({ top: Math.round(container.clientHeight * 0.55), behavior: 'smooth' });
  } else if (vimOn && e.ctrlKey && e.key.toLowerCase() === 'u') {
    e.preventDefault();
    container.scrollBy({ top: -Math.round(container.clientHeight * 0.55), behavior: 'smooth' });
  } else if (vimOn && e.key === 'g') {
    const now = Date.now();
    if (now - lastGTime < 500) {
      pdfViewer.currentPageNumber = 1;
      lastGTime = 0;
    } else {
      lastGTime = now;
    }
  } else if (vimOn && e.key === 'G') {
    pdfViewer.currentPageNumber = pdfDoc.numPages;
  } else if (vimOn && findOpen && e.key === 'n') {
    e.preventDefault();
    dispatchFind(false, 'again');
  } else if (vimOn && findOpen && e.key === 'N') {
    e.preventDefault();
    dispatchFind(true, 'again');
  } else if (e.key === 'ArrowRight' || (vimOn && (e.key === 'l' || e.key === 'n'))) {
    if (pdfViewer.currentPageNumber < pdfDoc.numPages) pdfViewer.currentPageNumber += 1;
  } else if (e.key === 'ArrowLeft' || (vimOn && (e.key === 'h' || e.key === 'p'))) {
    if (pdfViewer.currentPageNumber > 1) pdfViewer.currentPageNumber -= 1;
  } else if (e.key === '=' || e.key === '+') {
    pdfViewer.currentScale = Math.min(4, pdfViewer.currentScale * 1.15);
  } else if (e.key === '-') {
    pdfViewer.currentScale = Math.max(0.25, pdfViewer.currentScale / 1.15);
  } else if (vimOn && e.key === '0') {
    pdfViewer.currentScaleValue = 'page-width';
  } else if (vimOn && e.key === 'o') {
    outlineBtn.click();
  } else if (vimOn && e.key === 't') {
    if (toolbarEl.classList.contains('auto-hidden')) {
      showToolbarTemporarily();
    } else {
      toolbarEl.classList.add('auto-hidden');
    }
  }
});

void init().catch((err) => {
  console.error('pdffox reader error:', err);
  showError(`Failed to open PDF: ${err instanceof Error ? err.message : String(err)}`);
});
