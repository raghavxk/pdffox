import { getAllBooks, getReaderUrl } from '../storage/library';
import { BookRecord, computeProgressPercent, isPdfLocation } from '../types/book';

const listEl = document.getElementById('book-list') as HTMLElement;
const searchEl = document.getElementById('search') as HTMLInputElement;
const footerEl = document.getElementById('footer') as HTMLElement;
const openLibraryBtn = document.getElementById('open-library') as HTMLButtonElement;

let allBooks: BookRecord[] = [];

async function openOrFocusUrl(url: string): Promise<void> {
  const tabs = await browser.tabs.query({});
  const existing = tabs.find((t) => t.url === url);
  if (existing?.id !== undefined) {
    await browser.tabs.update(existing.id, { active: true });
    if (existing.windowId !== undefined) {
      await browser.windows.update(existing.windowId, { focused: true });
    }
  } else {
    await browser.tabs.create({ url });
  }
  window.close();
}

function formatMeta(book: BookRecord): string {
  const pct = computeProgressPercent(book);
  if (book.status === 'finished') {
    return `Finished · ${book.totalPages || '?'} pages`;
  }
  if (book.format === 'pdf' && isPdfLocation(book.location) && book.totalPages > 0) {
    return `p. ${book.location.page} / ${book.totalPages} (${pct}%)`;
  }
  return 'Not started';
}

function render(query: string): void {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? allBooks.filter(
        (b) => b.title.toLowerCase().includes(q) || b.fileName.toLowerCase().includes(q)
      )
    : allBooks;

  listEl.innerHTML = '';

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent =
      allBooks.length === 0
        ? 'No books yet. Open Library to import your PDF folder.'
        : 'No matching books.';
    listEl.appendChild(empty);
    return;
  }

  for (const book of filtered) {
    const pct = computeProgressPercent(book);
    const btn = document.createElement('button');
    btn.className = 'book-item';
    btn.type = 'button';

    const title = document.createElement('div');
    title.className = 'book-title';
    title.textContent = book.title;

    const meta = document.createElement('div');
    meta.className = 'book-meta';
    const left = document.createElement('span');
    left.textContent = formatMeta(book);
    const right = document.createElement('span');
    right.textContent = book.status === 'reading' ? 'Reading' : book.status === 'finished' ? 'Done' : 'Queued';
    meta.append(left, right);

    const track = document.createElement('div');
    track.className = 'progress-track';
    const fill = document.createElement('div');
    fill.className = `progress-fill${book.status === 'finished' ? ' done' : ''}`;
    fill.style.width = `${pct}%`;
    track.appendChild(fill);

    btn.append(title, meta, track);
    btn.addEventListener('click', () => {
      void openOrFocusUrl(getReaderUrl(book));
    });

    listEl.appendChild(btn);
  }
}

async function init(): Promise<void> {
  allBooks = await getAllBooks();
  const readingCount = allBooks.filter((b) => b.status === 'reading').length;
  footerEl.textContent = `${allBooks.length} book${allBooks.length === 1 ? '' : 's'} · ${readingCount} reading`;
  render('');
}

searchEl.addEventListener('input', () => render(searchEl.value));
openLibraryBtn.addEventListener('click', () => {
  void openOrFocusUrl(browser.runtime.getURL('library/library.html'));
});

void init();
