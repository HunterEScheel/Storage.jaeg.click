/** File and folder logic with no network in it. A path is `folder/sub/name.ext`. */

export interface DriveFile {
  path: string;
  size: number;
  updatedAt: string;
}

export interface Folder {
  name: string;
  path: string;
  size: number;
  count: number;
}

export type Kind = 'stl' | 'image' | 'pdf' | 'text' | 'other';

/** Storage has no real folders, so an empty one is kept by a hidden file, as Supabase Studio does. */
export const PLACEHOLDER = '.emptyFolderPlaceholder';

/** Must match file_size_limit in jaeg.click's drive_0001_init.sql. */
export const MAX_FILE_BYTES = 500 * 1024 * 1024;

const TYPES: Record<string, [Kind, string]> = {
  stl: ['stl', 'model/stl'],
  png: ['image', 'image/png'],
  jpg: ['image', 'image/jpeg'],
  jpeg: ['image', 'image/jpeg'],
  gif: ['image', 'image/gif'],
  webp: ['image', 'image/webp'],
  avif: ['image', 'image/avif'],
  svg: ['image', 'image/svg+xml'],
  pdf: ['pdf', 'application/pdf'],
  txt: ['text', 'text/plain'],
  md: ['text', 'text/markdown'],
  csv: ['text', 'text/csv'],
  json: ['text', 'application/json'],
};

export const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));
export const join = (...parts: string[]) => parts.filter(Boolean).join('/');

const typeOf = (path: string): [Kind, string] =>
  TYPES[/\.([^./]+)$/.exec(path)?.[1].toLowerCase() ?? ''] ?? ['other', 'application/octet-stream'];
export const kindOf = (path: string) => typeOf(path)[0];
export const mimeOf = (path: string) => typeOf(path)[1];

/**
 * A name Storage accepts. It refuses accents, brackets and other non-ASCII, and
 * `#`, `?` and `%` would be read as part of the URL.
 */
export function cleanName(name: string): string {
  const cleaned = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/\[/g, '(')
    .replace(/\]/g, ')')
    .replace(/[^\w!\-.*'() &$@=;:+,]/gu, '_')
    .trim();
  return /^\.*$/.test(cleaned) ? '_' : cleaned;
}

export const cleanPath = (path: string) =>
  path
    .split('/')
    .filter((part) => part.trim())
    .map(cleanName)
    .join('/');

/** `path`, or `name (2).ext`, `name (3).ext`… if that's taken. Nothing is ever overwritten. */
export function freePath(path: string, taken: (path: string) => boolean): string {
  if (!taken(path)) return path;
  const name = baseName(path);
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let n = 2; ; n++) {
    const candidate = join(parentOf(path), `${stem} (${n})${ext}`);
    if (!taken(candidate)) return candidate;
  }
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/** What one folder shows: its direct subfolders (with totals) and its files. */
export function listFolder(files: DriveFile[], folder: string): { folders: Folder[]; files: DriveFile[] } {
  const prefix = folder ? `${folder}/` : '';
  const folders = new Map<string, Folder>();
  const here: DriveFile[] = [];
  for (const file of files) {
    if (!file.path.startsWith(prefix)) continue;
    const rest = file.path.slice(prefix.length);
    const slash = rest.indexOf('/');
    const hidden = baseName(rest) === PLACEHOLDER;
    if (slash < 0) {
      if (!hidden) here.push(file);
      continue;
    }
    const name = rest.slice(0, slash);
    const entry = folders.get(name) ?? { name, path: prefix + name, size: 0, count: 0 };
    if (!hidden) {
      entry.size += file.size;
      entry.count += 1;
    }
    folders.set(name, entry);
  }
  return {
    folders: [...folders.values()].sort((a, b) => byName(a.name, b.name)),
    files: here.sort((a, b) => byName(a.path, b.path)),
  };
}

/** Files whose path contains every word, wherever they are. */
export function search(files: DriveFile[], query: string): DriveFile[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return files
    .filter((f) => baseName(f.path) !== PLACEHOLDER && words.every((w) => f.path.toLowerCase().includes(w)))
    .sort((a, b) => byName(a.path, b.path));
}

/** Every folder in the drive, for the "move to" suggestions. */
export function allFolders(files: DriveFile[]): string[] {
  const found = new Set<string>();
  for (const { path } of files) {
    for (let dir = parentOf(path); dir; dir = parentOf(dir)) found.add(dir);
  }
  return [...found].sort(byName);
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = -1;
  do {
    value /= 1024;
    unit++;
  } while (value >= 1023.95 && unit < units.length - 1);
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}
