import { BookLocation, BookRecord, ReadingStatus } from '../types/book';
import { hashFile } from './hash';
import { deleteBookFile, getBookFile, saveBookFile } from './opfs';

const STORAGE_KEY = 'pdffox_books_v1';

type BooksMap = Record<string, BookRecord>;

async function readBooksMap(): Promise<BooksMap> {
  const res = await browser.storage.local.get(STORAGE_KEY);
  const raw = res[STORAGE_KEY];
  if (raw && typeof raw === 'object') {
    return raw as BooksMap;
  }
  return {};
}

async function writeBooksMap(map: BooksMap): Promise<void> {
  await browser.storage.local.set({ [STORAGE_KEY]: map });
}

function titleFromFileName(fileName: string): string {
  return fileName.replace(/\.(pdf|epub)$/i, '').replace(/[_-]+/g, ' ').trim() || fileName;
}

export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

export async function getAllBooks(): Promise<BookRecord[]> {
  const map = await readBooksMap();
  return Object.values(map).sort((a, b) => {
    const timeA = a.lastReadAt || a.addedAt;
    const timeB = b.lastReadAt || b.addedAt;
    return timeB - timeA;
  });
}

export async function getBook(id: string): Promise<BookRecord | null> {
  const map = await readBooksMap();
  return map[id] ?? null;
}

export async function updateBookProgress(
  id: string,
  patch: {
    location?: BookLocation;
    totalPages?: number;
    status?: ReadingStatus;
    lastReadAt?: number;
    title?: string;
  }
): Promise<BookRecord | null> {
  const map = await readBooksMap();
  const existing = map[id];
  if (!existing) return null;

  const updated: BookRecord = {
    ...existing,
    ...patch,
  };
  map[id] = updated;
  await writeBooksMap(map);
  return updated;
}

export interface IngestResult {
  added: number;
  skipped: number;
  failed: number;
}

export async function ingestPdfFiles(
  files: FileList | File[],
  onProgress?: (done: number, total: number, fileName: string) => void
): Promise<IngestResult> {
  const pdfs = Array.from(files).filter(isPdfFile);
  const result: IngestResult = { added: 0, skipped: 0, failed: 0 };
  if (pdfs.length === 0) return result;

  const map = await readBooksMap();
  const now = Date.now();

  for (let i = 0; i < pdfs.length; i++) {
    const file = pdfs[i];
    onProgress?.(i + 1, pdfs.length, file.name);
    try {
      const id = await hashFile(file);
      const existing = map[id];
      const hasBlob = existing ? (await getBookFile(id)) !== null : false;

      if (existing && hasBlob) {
        result.skipped++;
        continue;
      }

      await saveBookFile(id, file);

      if (!existing) {
        map[id] = {
          id,
          format: 'pdf',
          title: titleFromFileName(file.name),
          fileName: file.name,
          fileSize: file.size,
          totalPages: 0,
          status: 'queued',
          location: {
            page: 1,
            scrollTop: 0,
            zoom: 'page-width',
          },
          addedAt: now,
          lastReadAt: 0,
        };
      }
      result.added++;
    } catch (err) {
      console.error(`Failed to ingest ${file.name}:`, err);
      result.failed++;
    }
  }

  await writeBooksMap(map);
  return result;
}

export async function deleteBook(id: string): Promise<void> {
  const map = await readBooksMap();
  delete map[id];
  await Promise.all([writeBooksMap(map), deleteBookFile(id)]);
}

export async function exportLibraryJson(): Promise<string> {
  const books = await getAllBooks();
  return JSON.stringify({ version: 1, exportedAt: Date.now(), books }, null, 2);
}

export async function importProgressJson(jsonText: string): Promise<number> {
  const parsed = JSON.parse(jsonText) as { books?: BookRecord[] };
  if (!Array.isArray(parsed.books)) {
    throw new Error('Invalid backup format: missing books array');
  }
  const map = await readBooksMap();
  let updated = 0;
  for (const incoming of parsed.books) {
    if (!incoming?.id || !map[incoming.id]) continue;
    map[incoming.id] = {
      ...map[incoming.id],
      title: incoming.title || map[incoming.id].title,
      status: incoming.status || map[incoming.id].status,
      location: incoming.location || map[incoming.id].location,
      lastReadAt: Math.max(map[incoming.id].lastReadAt, incoming.lastReadAt || 0),
    };
    updated++;
  }
  await writeBooksMap(map);
  return updated;
}

export function getReaderUrl(book: BookRecord): string {
  const path = book.format === 'epub' ? 'viewer/epub.html' : 'viewer/pdf.html';
  return browser.runtime.getURL(`${path}?id=${encodeURIComponent(book.id)}`);
}
