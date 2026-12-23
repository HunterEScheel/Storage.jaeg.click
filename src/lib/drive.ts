import { Upload } from 'tus-js-client';
import { anonKey, supabase, url } from './supabase';
import { baseName, join, mimeOf, PLACEHOLDER, type DriveFile } from './paths';

/** The private bucket, and what it lets the admin do, come from jaeg.click's drive_0001_init.sql. */
const bucket = () => supabase.storage.from('drive');
const PAGE = 1000; // the most rows the API returns at once

function check<T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}

export async function isAdmin(): Promise<boolean> {
  return check(await supabase.rpc('is_site_admin')) === true;
}

export async function fetchFiles(): Promise<DriveFile[]> {
  const files: DriveFile[] = [];
  for (;;) {
    const rows = check(await supabase.rpc('drive_files').range(files.length, files.length + PAGE - 1)) as {
      path: string;
      size: number | null;
      updated_at: string;
    }[];
    files.push(...rows.map((r) => ({ path: r.path, size: r.size ?? 0, updatedAt: r.updated_at })));
    if (rows.length < PAGE) return files;
  }
}

export async function readFile(path: string): Promise<Blob> {
  const blob = check(await bucket().download(path));
  // The type comes from the extension, never from what was stored, so a preview
  // can't be talked into running a file as a web page.
  return new Blob([blob], { type: mimeOf(path) });
}

/** Hands the file to the browser's own downloader, so a big one never has to fit in memory. */
export async function saveFile(path: string) {
  const { signedUrl } = check(await bucket().createSignedUrl(path, 60, { download: baseName(path) }));
  const link = document.createElement('a');
  link.href = signedUrl;
  link.click();
}

export async function makeFolder(folder: string) {
  check(await bucket().upload(join(folder, PLACEHOLDER), new Blob([]), { contentType: 'application/octet-stream' }));
}

/** Moves `from → to` pairs one by one. If one fails, the ones before it stay moved. */
export async function moveFiles(moves: [string, string][]) {
  for (const [from, to] of moves) check(await bucket().move(from, to));
}

export async function deleteFiles(paths: string[]) {
  for (let i = 0; i < paths.length; i += 100) {
    const batch = paths.slice(i, i + 100);
    const removed = check(await bucket().remove(batch));
    if (removed.length < batch.length) throw new Error('Some files could not be deleted.');
  }
}

/**
 * Uploads in 6 MB pieces (the size Supabase requires). Each request stays under
 * Cloudflare's 100 MB cap, and an interrupted upload carries on where it stopped
 * when the same file is added to the same folder again. Returns a cancel function.
 */
export function uploadFile(
  file: File,
  path: string,
  on: { progress: (sent: number) => void; done: () => void; error: (message: string) => void },
): () => void {
  const upload = new Upload(file, {
    endpoint: `${url}/storage/v1/upload/resumable`,
    chunkSize: 6 * 1024 * 1024,
    retryDelays: [0, 3000, 5000, 10000, 20000],
    headers: { apikey: anonKey },
    metadata: { bucketName: 'drive', objectName: path, contentType: mimeOf(path), cacheControl: '3600' },
    // The path is part of the key, so the same file sent to another folder is a
    // new upload rather than a resumption of the first.
    fingerprint: async () => ['drive', path, file.size, file.lastModified].join('|'),
    removeFingerprintOnSuccess: true,
    // Asked for on every piece: a long upload outlives a one-hour access token.
    onBeforeRequest: async (request) => {
      const { data } = await supabase.auth.getSession();
      request.setHeader('Authorization', `Bearer ${data.session?.access_token ?? ''}`);
    },
    onProgress: on.progress,
    onSuccess: on.done,
    onError: (error) => {
      const response = 'originalResponse' in error ? error.originalResponse : null;
      on.error(response?.getBody()?.trim() || error.message);
    },
  });
  let cancelled = false;
  void upload.findPreviousUploads().then((previous) => {
    if (cancelled) return;
    if (previous[0]) upload.resumeFromPreviousUpload(previous[0]);
    upload.start();
  });
  return () => {
    cancelled = true;
    void upload.abort(true).catch(() => {});
  };
}
