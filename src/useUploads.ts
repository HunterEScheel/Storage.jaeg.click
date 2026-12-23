import { useCallback, useEffect, useRef, useState } from 'react';
import { uploadFile } from './lib/drive';
import { cleanPath, formatSize, freePath, join, MAX_FILE_BYTES } from './lib/paths';

export interface UploadRow {
  id: number;
  path: string;
  size: number;
  sent: number;
  state: 'waiting' | 'sending' | 'done' | 'failed';
  error?: string;
}

/** A file, and where it sat inside the folder that was picked or dropped. */
export interface Incoming {
  file: File;
  relativePath: string;
}

const AT_ONCE = 2;

export function useUploads(exists: (path: string) => boolean, onUploaded: () => void) {
  const [rows, setRows] = useState<UploadRow[]>([]);
  const files = useRef(new Map<number, File>());
  const cancels = useRef(new Map<number, () => void>());
  const reserved = useRef(new Set<string>());
  const nextId = useRef(1);

  const patch = useCallback(
    (id: number, change: Partial<UploadRow>) =>
      setRows((all) => all.map((row) => (row.id === id ? { ...row, ...change } : row))),
    [],
  );

  const add = useCallback(
    (incoming: Incoming[], folder: string) => {
      const added = incoming.map(({ file, relativePath }): UploadRow => {
        const path = freePath(join(folder, cleanPath(relativePath)), (p) => exists(p) || reserved.current.has(p));
        const row = { id: nextId.current++, path, size: file.size, sent: 0 };
        if (file.size > MAX_FILE_BYTES) {
          return { ...row, state: 'failed', error: `Larger than the ${formatSize(MAX_FILE_BYTES)} limit` };
        }
        reserved.current.add(path);
        files.current.set(row.id, file);
        return { ...row, state: 'waiting' };
      });
      setRows((all) => [...all, ...added]);
    },
    [exists],
  );

  // Starts waiting uploads as slots free up.
  useEffect(() => {
    const free = AT_ONCE - cancels.current.size;
    const waiting = rows.filter((row) => row.state === 'waiting' && !cancels.current.has(row.id));
    for (const { id, path } of waiting.slice(0, Math.max(0, free))) {
      const finish = (change: Partial<UploadRow>) => {
        cancels.current.delete(id);
        files.current.delete(id);
        patch(id, change);
      };
      cancels.current.set(
        id,
        uploadFile(files.current.get(id)!, path, {
          progress: (sent) => patch(id, { sent }),
          done: () => {
            finish({ state: 'done' });
            onUploaded();
          },
          error: (error) => {
            reserved.current.delete(path);
            finish({ state: 'failed', error });
          },
        }),
      );
      patch(id, { state: 'sending' });
    }
  }, [rows, patch, onUploaded]);

  const cancel = useCallback((row: UploadRow) => {
    cancels.current.get(row.id)?.();
    cancels.current.delete(row.id);
    files.current.delete(row.id);
    reserved.current.delete(row.path);
    setRows((all) => all.filter((r) => r.id !== row.id));
  }, []);

  const clearFinished = useCallback(
    () => setRows((all) => all.filter((r) => r.state === 'waiting' || r.state === 'sending')),
    [],
  );

  const active = rows.some((r) => r.state === 'waiting' || r.state === 'sending');
  useEffect(() => {
    if (!active) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [active]);

  return { rows, add, cancel, clearFinished, active };
}

/** Everything in a drop, going into dropped folders. */
export async function readDrop(data: DataTransfer): Promise<Incoming[]> {
  // The entries have to be taken before the first await: the browser empties the list after.
  const entries = [...data.items].map((item) => item.webkitGetAsEntry()).filter((e) => e !== null);
  const found: Incoming[] = [];
  async function walk(entry: FileSystemEntry, prefix: string): Promise<void> {
    const relativePath = join(prefix, entry.name);
    if (entry.isFile) {
      const file = await new Promise<File>((ok, no) => (entry as FileSystemFileEntry).file(ok, no));
      found.push({ file, relativePath });
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    for (;;) {
      // Chrome hands over at most 100 at a time.
      const batch = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no));
      if (!batch.length) return;
      for (const child of batch) await walk(child, relativePath);
    }
  }
  for (const entry of entries) await walk(entry, '');
  return found;
}
