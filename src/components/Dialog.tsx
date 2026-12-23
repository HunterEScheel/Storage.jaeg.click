import { useEffect, useRef, type ReactNode } from 'react';

/** A native modal dialog: Escape closes it and focus stays inside. */
export function Dialog({
  title,
  onClose,
  wide,
  children,
}: {
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      className={`m-auto w-full rounded-xl bg-zinc-900 text-zinc-100 ring-1 ring-zinc-700 backdrop:bg-black/70 ${
        wide ? 'h-[92dvh] max-w-6xl' : 'max-w-md'
      }`}
    >
      <div className={`flex flex-col gap-4 p-4 ${wide ? 'h-full' : ''}`}>
        <header className="flex items-start gap-3">
          <h2 className="min-w-0 flex-1 break-words font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="px-2 text-zinc-400 hover:text-zinc-100">
            ✕
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
