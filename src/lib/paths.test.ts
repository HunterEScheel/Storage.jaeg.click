import { describe, expect, it } from 'vitest';
import { allFolders, cleanName, cleanPath, formatSize, freePath, kindOf, listFolder, PLACEHOLDER, search } from './paths';

const file = (path: string, size = 10) => ({ path, size, updatedAt: '2026-01-01T00:00:00Z' });

describe('cleanName', () => {
  it.each([
    ['Dragon [supported].stl', 'Dragon (supported).stl'],
    ['café.stl', 'cafe.stl'],
    ['part #3 50%?.stl', 'part _3 50__.stl'],
    ['龍.stl', '_.stl'],
    ["it's & co, v+2 (1).stl", "it's & co, v+2 (1).stl"],
    ['..', '_'],
  ])('%s → %s', (from, to) => expect(cleanName(from)).toBe(to));

  it('cannot climb out of a folder', () => expect(cleanPath('/a//../b/')).toBe('a/_/b'));
});

describe('freePath', () => {
  const taken = (list: string[]) => (p: string) => list.includes(p);
  it('keeps a free name', () => expect(freePath('a/b.stl', taken([]))).toBe('a/b.stl'));
  it('numbers a taken one', () =>
    expect(freePath('a/b.stl', taken(['a/b.stl', 'a/b (2).stl']))).toBe('a/b (3).stl'));
  it('handles names with no extension', () => expect(freePath('README', taken(['README']))).toBe('README (2)'));
});

describe('listFolder', () => {
  const files = [file('a/x10.stl'), file('a/x2.stl'), file('a/sub/y.stl', 5), file('ab/z.stl'), file(`empty/${PLACEHOLDER}`, 0)];
  it('shows folders with totals at the top', () =>
    expect(listFolder(files, '').folders).toEqual([
      { name: 'a', path: 'a', size: 25, count: 3 },
      { name: 'ab', path: 'ab', size: 10, count: 1 },
      { name: 'empty', path: 'empty', size: 0, count: 0 },
    ]));
  it('shows only direct files, numbers in order, and not a similarly named folder', () => {
    const inA = listFolder(files, 'a');
    expect(inA.files.map((f) => f.path)).toEqual(['a/x2.stl', 'a/x10.stl']);
    expect(inA.folders.map((f) => f.path)).toEqual(['a/sub']);
  });
  it('hides the placeholder', () => expect(listFolder(files, 'empty').files).toEqual([]));
  it('knows every folder', () => expect(allFolders(files)).toEqual(['a', 'a/sub', 'ab', 'empty']));
  it('searches folder names too', () => expect(search(files, 'SUB y').map((f) => f.path)).toEqual(['a/sub/y.stl']));
});

it('kinds and sizes', () => {
  expect(kindOf('A/B.STL')).toBe('stl');
  expect(kindOf('stl')).toBe('other');
  expect([0, 1536, 1048570, 524288000].map(formatSize)).toEqual(['0 B', '1.5 KB', '1.0 MB', '500 MB']);
});
