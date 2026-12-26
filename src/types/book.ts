export type BookFormat = 'pdf' | 'epub';

export type ReadingStatus = 'queued' | 'reading' | 'finished';

export interface PdfLocation {
  page: number;
  scrollTop: number;
  zoom: string;
}

export interface EpubLocation {
  cfi: string;
  percentage: number;
}

export type BookLocation = PdfLocation | EpubLocation;

export interface BookRecord {
  id: string; // SHA-256 hex digest of the file bytes
  format: BookFormat;
  title: string;
  fileName: string;
  fileSize: number;
  totalPages: number;
  status: ReadingStatus;
  location: BookLocation;
  addedAt: number;
  lastReadAt: number;
}

export function isPdfLocation(loc: BookLocation): loc is PdfLocation {
  return 'page' in loc;
}

export function computeProgressPercent(book: BookRecord): number {
  if (book.status === 'finished') return 100;
  if (book.format === 'pdf' && isPdfLocation(book.location) && book.totalPages > 0) {
    return Math.min(100, Math.max(0, Math.round((book.location.page / book.totalPages) * 100)));
  }
  if (book.format === 'epub' && !isPdfLocation(book.location)) {
    return Math.min(100, Math.max(0, Math.round(book.location.percentage)));
  }
  return 0;
}
