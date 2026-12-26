const BOOKS_DIR = 'pdffox-books';

async function getBooksDir(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(BOOKS_DIR, { create: true });
}

export async function saveBookFile(id: string, file: Blob): Promise<void> {
  const dir = await getBooksDir();
  const handle = await dir.getFileHandle(`${id}.bin`, { create: true });
  const writable = await handle.createWritable();
  try {
    await writable.write(file);
  } finally {
    await writable.close();
  }
}

export async function getBookFile(id: string): Promise<File | null> {
  try {
    const dir = await getBooksDir();
    const handle = await dir.getFileHandle(`${id}.bin`);
    return await handle.getFile();
  } catch (err) {
    if (err instanceof DOMException && err.name === 'NotFoundError') {
      return null;
    }
    throw err;
  }
}

export async function deleteBookFile(id: string): Promise<void> {
  try {
    const dir = await getBooksDir();
    await dir.removeEntry(`${id}.bin`);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'NotFoundError') {
      return;
    }
    throw err;
  }
}
