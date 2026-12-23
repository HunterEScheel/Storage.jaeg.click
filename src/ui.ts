export const inputClass =
  'w-full rounded-md bg-zinc-800 px-3 py-2 text-sm outline-none ring-1 ring-zinc-700 focus:ring-indigo-500';
export const primaryButton =
  'rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium hover:bg-indigo-500 disabled:opacity-40';
export const subtleButton =
  'rounded-md bg-zinc-800 px-3 py-2 text-sm ring-1 ring-zinc-700 hover:bg-zinc-700 disabled:opacity-40';
export const dangerButton = 'rounded-md bg-red-600 px-3 py-2 text-sm font-medium hover:bg-red-500 disabled:opacity-40';

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
