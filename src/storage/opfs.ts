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

export async function getOpfsUsage(): Promise<{ count: number; bytes: number }> {
  try {
    const dir = await getBooksDir();
    let count = 0;
    let bytes = 0;
    const entries = (
      dir as FileSystemDirectoryHandle & {
        entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
      }
    ).entries();
    for await (const [, handle] of entries) {
      if (handle.kind === 'file') {
        const file = await (handle as FileSystemFileHandle).getFile();
        count++;
        bytes += file.size;
      }
    }
    return { count, bytes };
  } catch {
    return { count: 0, bytes: 0 };
  }
}

export async function purgeAllBookFiles(): Promise<{ count: number; bytes: number }> {
  const dir = await getBooksDir();
  let count = 0;
  let bytes = 0;
  const names: string[] = [];
  const entries = (
    dir as FileSystemDirectoryHandle & {
      entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
    }
  ).entries();

  for await (const [name, handle] of entries) {
    if (handle.kind === 'file') {
      const file = await (handle as FileSystemFileHandle).getFile();
      bytes += file.size;
      count++;
    }
    names.push(name);
  }

  for (const name of names) {
    await dir.removeEntry(name, { recursive: true });
  }

  return { count, bytes };
}
