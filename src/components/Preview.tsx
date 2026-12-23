import { lazy, Suspense, useEffect, useState } from 'react';
import { readFile, saveFile } from '../lib/drive';
import { baseName, formatSize, kindOf, type DriveFile } from '../lib/paths';
import { messageOf, primaryButton, subtleButton } from '../ui';
import { Dialog } from './Dialog';

const StlViewer = lazy(() => import('./StlViewer'));

/** Bigger than this, opening a file waits for a click: it's a real download, held in memory. */
const ASK_ABOVE = 100 * 1024 * 1024;
const TEXT_LIMIT = 1024 * 1024;

export function Preview({ file, onClose }: { file: DriveFile; onClose: () => void }) {
  const kind = kindOf(file.path);
  const [wanted, setWanted] = useState(file.size <= ASK_ABOVE);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (kind === 'other' || !wanted) return;
    let stale = false;
    readFile(file.path).then(
      (b) => !stale && setBlob(b),
      (e) => !stale && setError(messageOf(e)),
    );
    return () => {
      stale = true;
    };
  }, [file.path, kind, wanted]);

  return (
    <Dialog title={baseName(file.path)} onClose={onClose} wide>
      <div className="flex min-h-0 flex-1 flex-col">
        {error ? (
          <p className="m-auto text-sm text-red-400">{error}</p>
        ) : kind === 'other' ? (
          <p className="m-auto text-sm text-zinc-400">There's no preview for this type of file.</p>
        ) : !wanted ? (
          <button className={`${primaryButton} m-auto`} onClick={() => setWanted(true)}>
            Open preview ({formatSize(file.size)})
          </button>
        ) : !blob ? (
          <p className="m-auto text-sm text-zinc-400">Loading {formatSize(file.size)}…</p>
        ) : kind === 'stl' ? (
          <Suspense fallback={<p className="m-auto text-sm text-zinc-400">Loading the viewer…</p>}>
            <StlViewer blob={blob} />
          </Suspense>
        ) : kind === 'text' ? (
          <TextView blob={blob} />
        ) : (
          <BlobView blob={blob} name={baseName(file.path)} pdf={kind === 'pdf'} />
        )}
      </div>
      <footer className="flex items-center gap-3 text-xs text-zinc-400">
        <span className="flex-1">
          {formatSize(file.size)} · {new Date(file.updatedAt).toLocaleString()}
        </span>
        <button className={subtleButton} onClick={() => saveFile(file.path).catch((e) => setError(messageOf(e)))}>
          Download
        </button>
      </footer>
    </Dialog>
  );
}

function BlobView({ blob, name, pdf }: { blob: Blob; name: string; pdf: boolean }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  if (!src) return null;
  return pdf ? (
    <iframe src={src} title={name} className="min-h-0 w-full flex-1 rounded-lg bg-white" />
  ) : (
    <img src={src} alt={name} className="m-auto max-h-full min-h-0 max-w-full object-contain" />
  );
}

function TextView({ blob }: { blob: Blob }) {
  const [text, setText] = useState('');
  useEffect(() => {
    let stale = false;
    void blob
      .slice(0, TEXT_LIMIT)
      .text()
      .then((t) => !stale && setText(t));
    return () => {
      stale = true;
    };
  }, [blob]);
  return (
    <>
      <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-zinc-950 p-4 text-sm">
        {text}
      </pre>
      {blob.size > TEXT_LIMIT && <p className="pt-2 text-xs text-zinc-400">Only the first 1 MB is shown.</p>}
    </>
  );
}
