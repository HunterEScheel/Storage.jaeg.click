import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Dialog } from './components/Dialog';
import { Preview } from './components/Preview';
import { deleteFiles, fetchFiles, makeFolder, moveFiles, saveFile } from './lib/drive';
import {
  allFolders,
  baseName,
  cleanName,
  cleanPath,
  formatSize,
  join,
  kindOf,
  listFolder,
  parentOf,
  search,
  type DriveFile,
} from './lib/paths';
import { supabase } from './lib/supabase';
import { dangerButton, inputClass, messageOf, primaryButton, subtleButton } from './ui';
import { readDrop, useUploads, type UploadRow } from './useUploads';

const ICONS = { stl: '🧊', image: '🖼️', pdf: '📕', text: '📜', other: '📦' };

/** What an action applies to: one file, or a folder and everything in it. */
interface Target {
  path: string;
  folder: boolean;
}
type Open = { do: 'new-folder' } | { do: 'move' | 'delete'; target: Target } | null;

/** The open folder is in the address (`?folder=a/b`), so Back works and a folder can be bookmarked. */
function useFolder(): [string, (folder: string) => void] {
  const read = () => cleanPath(new URLSearchParams(window.location.search).get('folder') ?? '');
  const [folder, setFolder] = useState(read);
  useEffect(() => {
    const onPop = () => setFolder(read());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const go = useCallback((next: string) => {
    window.history.pushState(null, '', next ? `?${new URLSearchParams({ folder: next })}` : '/');
    setFolder(next);
  }, []);
  return [folder, go];
}

export function DriveApp() {
  const [files, setFiles] = useState<DriveFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [folder, go] = useFolder();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Open>(null);
  const [viewing, setViewing] = useState<DriveFile | null>(null);
  const [dragging, setDragging] = useState(false);
  const filePicker = useRef<HTMLInputElement>(null);
  const folderPicker = useRef<HTMLInputElement>(null);

  const latest = useRef(0);
  const refresh = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const all = await fetchFiles();
      if (mine === latest.current) {
        setFiles(all);
        setError(null);
      }
    } catch (e) {
      if (mine === latest.current) setError(messageOf(e));
    }
  }, []);
  useEffect(() => void refresh(), [refresh]);

  const paths = useMemo(() => new Set(files?.map((f) => f.path)), [files]);
  const exists = useCallback((path: string) => paths.has(path), [paths]);
  const uploads = useUploads(exists, refresh);
  const { add } = uploads;

  const searching = query.trim() !== '';
  const shown = useMemo(
    () => (searching ? { folders: [], files: search(files ?? [], query) } : listFolder(files ?? [], folder)),
    [files, folder, query, searching],
  );
  const total = useMemo(() => (files ?? []).reduce((sum, f) => sum + f.size, 0), [files]);

  function picked(input: HTMLInputElement) {
    add(
      [...(input.files ?? [])].map((file) => ({ file, relativePath: file.webkitRelativePath || file.name })),
      folder,
    );
    input.value = '';
  }

  return (
    <div
      className="mx-auto min-h-screen max-w-5xl space-y-4 p-4"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files') || files === null) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDragging(false)}
      onDrop={(e) => {
        if (files === null) return;
        e.preventDefault();
        setDragging(false);
        readDrop(e.dataTransfer).then(
          (dropped) => add(dropped, folder),
          (e) => setError(messageOf(e)),
        );
      }}
    >
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-semibold">Storage</h1>
        {files && <span className="text-xs text-zinc-500">{formatSize(total)} used</span>}
        <div className="ml-auto flex gap-4 text-xs text-zinc-500">
          <a href="https://jaeg.click" className="hover:text-zinc-300">
            jaeg.click
          </a>
          <button onClick={() => void supabase.auth.signOut()} className="hover:text-zinc-300">
            Sign out
          </button>
        </div>
      </header>

      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          aria-label="Search the whole drive"
          placeholder="Search the whole drive"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className={`${inputClass} min-w-48 flex-1 basis-60`}
        />
        <button className={subtleButton} disabled={!files} onClick={() => setOpen({ do: 'new-folder' })}>
          New folder
        </button>
        <button className={subtleButton} disabled={!files} onClick={() => folderPicker.current!.click()}>
          Upload folder
        </button>
        <button className={primaryButton} disabled={!files} onClick={() => filePicker.current!.click()}>
          Upload files
        </button>
        <input ref={filePicker} type="file" multiple hidden onChange={(e) => picked(e.target)} />
        <input
          ref={folderPicker}
          type="file"
          hidden
          {...{ webkitdirectory: '' }}
          onChange={(e) => picked(e.target)}
        />
      </div>

      {error && (
        <p role="alert" className="flex items-center gap-3 rounded-md bg-red-500/10 px-3 py-2 text-sm text-red-300">
          <span className="flex-1">{error}</span>
          <button className="underline" onClick={() => void refresh()}>
            Reload
          </button>
        </p>
      )}

      {searching ? (
        <p className="text-sm text-zinc-400">
          {shown.files.length} {shown.files.length === 1 ? 'match' : 'matches'}
        </p>
      ) : (
        <Breadcrumbs folder={folder} go={go} />
      )}

      <ul
        className={`divide-y divide-zinc-800 overflow-hidden rounded-xl bg-zinc-900 ring-1 ${
          dragging ? 'ring-2 ring-indigo-500' : 'ring-zinc-800'
        }`}
      >
        {shown.folders.map((f) => (
          <Row
            key={f.path}
            icon="📁"
            name={f.name}
            detail={`${f.count} ${f.count === 1 ? 'file' : 'files'} · ${formatSize(f.size)}`}
            onOpen={() => go(f.path)}
          >
            <Actions target={{ path: f.path, folder: true }} setOpen={setOpen} />
          </Row>
        ))}
        {shown.files.map((f) => (
          <Row
            key={f.path}
            icon={ICONS[kindOf(f.path)]}
            name={baseName(f.path)}
            under={searching ? parentOf(f.path) || 'Top folder' : undefined}
            detail={formatSize(f.size)}
            onOpen={() => setViewing(f)}
          >
            <RowButton label={`Download ${baseName(f.path)}`} onClick={() => saveFile(f.path).catch((e) => setError(messageOf(e)))}>
              Download
            </RowButton>
            <Actions target={{ path: f.path, folder: false }} setOpen={setOpen} />
          </Row>
        ))}
        {!shown.folders.length && !shown.files.length && (
          <li className="p-10 text-center text-sm text-zinc-500">
            {files === null
              ? error
                ? 'The drive could not be loaded.'
                : 'Loading…'
              : searching
                ? 'Nothing matches.'
                : 'Nothing here yet. Drop files or folders anywhere on this page.'}
          </li>
        )}
      </ul>

      <Uploads {...uploads} />

      {viewing && <Preview key={viewing.path} file={viewing} onClose={() => setViewing(null)} />}
      {open?.do === 'new-folder' && (
        <NewFolder folder={folder} files={files!} onClose={() => setOpen(null)} onDone={refresh} />
      )}
      {open?.do === 'move' && (
        <Move target={open.target} files={files!} onClose={() => setOpen(null)} onDone={refresh} />
      )}
      {open?.do === 'delete' && (
        <Delete target={open.target} files={files!} onClose={() => setOpen(null)} onDone={refresh} />
      )}
    </div>
  );
}

function Breadcrumbs({ folder, go }: { folder: string; go: (folder: string) => void }) {
  const parts = folder ? folder.split('/') : [];
  return (
    <nav aria-label="Folder" className="flex flex-wrap items-center gap-1 text-sm text-zinc-400">
      <button className="rounded px-1 hover:text-zinc-100" onClick={() => go('')}>
        Top folder
      </button>
      {parts.map((part, i) => (
        <span key={i} className="flex items-center gap-1">
          /
          <button className="rounded px-1 hover:text-zinc-100" onClick={() => go(parts.slice(0, i + 1).join('/'))}>
            {part}
          </button>
        </span>
      ))}
    </nav>
  );
}

function Row({
  icon,
  name,
  under,
  detail,
  onOpen,
  children,
}: {
  icon: string;
  name: string;
  under?: string;
  detail: string;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 px-3 hover:bg-zinc-800/50">
      <button onClick={onOpen} className="flex min-w-0 flex-1 basis-60 items-center gap-3 py-3 text-left">
        <span aria-hidden>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{name}</span>
          {under && <span className="block truncate text-xs text-zinc-500">{under}</span>}
        </span>
        <span className="shrink-0 text-xs text-zinc-500">{detail}</span>
      </button>
      <span className="ml-auto flex gap-1 pb-2 sm:pb-0">{children}</span>
    </li>
  );
}

function RowButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      aria-label={label}
      onClick={onClick}
      className="rounded px-2 py-1 text-xs text-zinc-400 hover:bg-zinc-700 hover:text-zinc-100"
    >
      {children}
    </button>
  );
}

function Actions({ target, setOpen }: { target: Target; setOpen: (open: Open) => void }) {
  const name = baseName(target.path);
  return (
    <>
      <RowButton label={`Move or rename ${name}`} onClick={() => setOpen({ do: 'move', target })}>
        Move
      </RowButton>
      <RowButton label={`Delete ${name}`} onClick={() => setOpen({ do: 'delete', target })}>
        Delete
      </RowButton>
    </>
  );
}

interface DialogProps {
  files: DriveFile[];
  onClose: () => void;
  onDone: () => Promise<void>;
}

/** Runs a change, then reloads the list, also after a failure: part of it may have happened. */
function useChange({ onClose, onDone }: Pick<DialogProps, 'onClose' | 'onDone'>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(change: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await change();
      await onDone();
      onClose();
    } catch (e) {
      setError(messageOf(e));
      await onDone();
      setBusy(false);
    }
  }
  return { busy, error, setError, run };
}

/** Whether a file or folder already has this path. */
const isTaken = (files: DriveFile[], path: string) =>
  files.some((f) => f.path === path || f.path.startsWith(`${path}/`));

const affected = (files: DriveFile[], { path, folder }: Target) =>
  files.map((f) => f.path).filter((p) => (folder ? p.startsWith(`${path}/`) : p === path));

function NewFolder({ folder, files, onClose, onDone }: DialogProps & { folder: string }) {
  const [name, setName] = useState('');
  const { busy, error, setError, run } = useChange({ onClose, onDone });
  function submit(e: FormEvent) {
    e.preventDefault();
    const path = join(folder, cleanName(name.replaceAll('/', '_')));
    if (isTaken(files, path)) setError('Something here already has that name.');
    else void run(() => makeFolder(path));
  }
  return (
    <Dialog title="New folder" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <input
          autoFocus
          required
          pattern=".*\S.*"
          aria-label="Folder name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button className={primaryButton} disabled={busy}>
          Create
        </button>
      </form>
    </Dialog>
  );
}

function Move({ target, files, onClose, onDone }: DialogProps & { target: Target }) {
  const [name, setName] = useState(baseName(target.path));
  const [into, setInto] = useState(parentOf(target.path));
  const { busy, error, setError, run } = useChange({ onClose, onDone });
  const folders = useMemo(() => allFolders(files), [files]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const to = join(cleanPath(into), cleanName(name.replaceAll('/', '_')));
    if (to === target.path) return onClose();
    if (target.folder && to.startsWith(`${target.path}/`)) return setError("A folder can't go inside itself.");
    if (isTaken(files, to)) return setError('Something there already has that name.');
    void run(() =>
      moveFiles(affected(files, target).map((path) => [path, to + path.slice(target.path.length)])),
    );
  }
  return (
    <Dialog title={`Move or rename ${baseName(target.path)}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <label className="block space-y-1 text-xs text-zinc-400">
          Name
          <input
            required
            pattern=".*\S.*"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={`${inputClass} text-zinc-100`}
          />
        </label>
        <label className="block space-y-1 text-xs text-zinc-400">
          Folder (empty for the top folder; a new one is created)
          <input
            list="folders"
            value={into}
            onChange={(e) => setInto(e.target.value)}
            className={`${inputClass} text-zinc-100`}
          />
        </label>
        <datalist id="folders">
          {folders.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button className={primaryButton} disabled={busy}>
          {busy ? 'Moving…' : 'Save'}
        </button>
      </form>
    </Dialog>
  );
}

function Delete({ target, files, onClose, onDone }: DialogProps & { target: Target }) {
  const { busy, error, run } = useChange({ onClose, onDone });
  const paths = affected(files, target);
  const count = target.folder ? listFolder(files, parentOf(target.path)).folders.find((f) => f.path === target.path)?.count : 1;
  return (
    <Dialog title={`Delete ${baseName(target.path)}?`} onClose={onClose}>
      <p className="text-sm text-zinc-400">
        {target.folder ? `The folder and ${count ?? 0} ${count === 1 ? 'file' : 'files'} in it` : 'The file'} will be
        gone from the drive. Only a server backup could bring it back.
      </p>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button className={dangerButton} disabled={busy} onClick={() => void run(() => deleteFiles(paths))}>
          {busy ? 'Deleting…' : 'Delete'}
        </button>
        <button className={subtleButton} disabled={busy} onClick={onClose}>
          Keep
        </button>
      </div>
    </Dialog>
  );
}

function Uploads({
  rows,
  cancel,
  clearFinished,
  active,
}: {
  rows: UploadRow[];
  cancel: (row: UploadRow) => void;
  clearFinished: () => void;
  active: boolean;
}) {
  if (!rows.length) return null;
  const done = rows.filter((r) => r.state === 'done').length;
  const failed = rows.filter((r) => r.state === 'failed').length;
  return (
    <section
      aria-label="Uploads"
      className="sticky bottom-4 ml-auto max-w-md rounded-xl bg-zinc-900 text-sm shadow-xl ring-1 ring-zinc-700"
    >
      <header className="flex items-center gap-3 px-3 py-2">
        <span className="flex-1 font-medium" role="status">
          {active ? `Uploading: ${done} of ${rows.length} done` : `${done} uploaded`}
          {failed > 0 && <span className="text-red-400"> · {failed} failed</span>}
        </span>
        <button className="text-xs text-zinc-400 hover:text-zinc-100" onClick={clearFinished}>
          Clear finished
        </button>
      </header>
      <ul className="max-h-60 divide-y divide-zinc-800 overflow-y-auto border-t border-zinc-800">
        {rows.map((row) => (
          <li key={row.id} className="space-y-1 px-3 py-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="min-w-0 flex-1 truncate">{row.path}</span>
              <span className={row.state === 'failed' ? 'text-red-400' : 'text-zinc-500'}>
                {row.state === 'sending'
                  ? `${row.size ? Math.floor((row.sent / row.size) * 100) : 0}%`
                  : { waiting: 'Waiting', done: 'Done', failed: 'Failed' }[row.state]}
              </span>
              {(row.state === 'sending' || row.state === 'waiting') && (
                <button aria-label={`Cancel ${row.path}`} onClick={() => cancel(row)} className="text-zinc-400 hover:text-zinc-100">
                  ✕
                </button>
              )}
            </div>
            {row.state === 'sending' && (
              <div className="h-1 rounded bg-zinc-800">
                <div
                  className="h-1 rounded bg-indigo-500"
                  style={{ width: `${row.size ? (row.sent / row.size) * 100 : 0}%` }}
                />
              </div>
            )}
            {row.error && <p className="break-words text-xs text-red-400">{row.error}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
