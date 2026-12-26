import { BookLocation, BookRecord, ReadingStatus } from '../types/book';
import { hashFile } from './hash';
import {
  deleteBookFile,
  getBookFile,
  getOpfsUsage,
  purgeAllBookFiles,
  saveBookFile,
} from './opfs';

export const STORAGE_KEY = 'pdffox_books_v1';

type BooksMap = Record<string, BookRecord>;

function readBooksMap(): BooksMap {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as BooksMap) : {};
  } catch {
    return {};
  }
}

function writeBooksMap(map: BooksMap): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
}

function titleFromFileName(fileName: string): string {
  return fileName.replace(/\.(pdf|epub)$/i, '').replace(/[_-]+/g, ' ').trim() || fileName;
}

export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

export function isEpubFile(file: File): boolean {
  return file.type === 'application/epub+zip' || /\.epub$/i.test(file.name);
}

export function isSupportedBookFile(file: File): boolean {
  return isPdfFile(file) || isEpubFile(file);
}

export async function getAllBooks(): Promise<BookRecord[]> {
  const map = readBooksMap();
  return Object.values(map).sort((a, b) => {
    const timeA = a.lastReadAt || a.addedAt;
    const timeB = b.lastReadAt || b.addedAt;
    return timeB - timeA;
  });
}

export async function getBook(id: string): Promise<BookRecord | null> {
  const map = readBooksMap();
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
  const map = readBooksMap();
  const existing = map[id];
  if (!existing) return null;

  const updated: BookRecord = {
    ...existing,
    ...patch,
  };
  map[id] = updated;
  writeBooksMap(map);
  return updated;
}

export interface IngestResult {
  added: number;
  skipped: number;
  failed: number;
}

export async function ingestBookFiles(
  files: FileList | File[],
  onProgress?: (done: number, total: number, fileName: string) => void
): Promise<IngestResult> {
  const supported = Array.from(files).filter(isSupportedBookFile);
  const result: IngestResult = { added: 0, skipped: 0, failed: 0 };
  if (supported.length === 0) return result;

  const map = readBooksMap();
  const now = Date.now();

  for (let i = 0; i < supported.length; i++) {
    const file = supported[i];
    onProgress?.(i + 1, supported.length, file.name);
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
        const format = isEpubFile(file) ? 'epub' : 'pdf';
        map[id] = {
          id,
          format,
          title: titleFromFileName(file.name),
          fileName: file.name,
          fileSize: file.size,
          totalPages: 0,
          status: 'queued',
          location:
            format === 'epub'
              ? { cfi: '', percentage: 0 }
              : {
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

  writeBooksMap(map);
  return result;
}

export async function deleteBook(id: string): Promise<void> {
  const map = readBooksMap();
  delete map[id];
  writeBooksMap(map);
  await deleteBookFile(id);
}

export async function getStorageUsage(): Promise<{ count: number; bytes: number }> {
  return getOpfsUsage();
}

export async function purgeAllStorage(): Promise<{ count: number; bytes: number }> {
  const res = await purgeAllBookFiles();
  window.localStorage.removeItem(STORAGE_KEY);
  return res;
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
  const map = readBooksMap();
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
  writeBooksMap(map);
  return updated;
}

export function getReaderUrl(book: BookRecord): string {
  const page = book.format === 'epub' ? 'viewer/epub.html' : 'viewer/pdf.html';
  return `./${page}?id=${encodeURIComponent(book.id)}`;
}
