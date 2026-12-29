import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain Node script without types
import { actionsIn, buildRelease, checkNotes, noteProblems, readNotes } from '../scripts/release-notes.mjs';
import { RELEASES } from '../src/model/whatsNew';

const file = (name: string) => readFileSync(path.resolve(__dirname, '..', name), 'utf8');
const whatsNew = file('src/model/whatsNew.ts');
const pkg = file('package.json');
const lock = file('package-lock.json');
const note = (name: string, value: unknown) => ({ name, content: JSON.stringify(value) });

describe('release notes', () => {
  it('every waiting note is written correctly', () => {
    expect(checkNotes(readNotes(), whatsNew)).toEqual([]);
  });

  it('says what is wrong with a note', () => {
    const actions = actionsIn(whatsNew);
    expect(actions).toContain('cad');
    const problems = (value: unknown, name = 'topic.json') => noteProblems(name, JSON.stringify(value), actions).join(' ');
    expect(problems({ title: 'A', text: 'B' })).toBe('');
    expect(problems({ title: 'A', text: 'B', action: 'cad', actionLabel: 'Open Design CAD' })).toBe('');
    expect(problems({ title: 'A' })).toContain('text is missing');
    expect(problems({ title: ' ', text: 'B' })).toContain('title is missing');
    expect(problems({ title: 'A', text: 'B\nC' })).toContain('one line');
    expect(problems({ title: 'A', text: 'B', version: '2.720' })).toContain('"version" is not a field');
    expect(problems({ title: 'A', text: 'B', action: 'nowhere', actionLabel: 'Open' })).toContain('action must be one of');
    expect(problems({ title: 'A', text: 'B', action: 'cad' })).toContain('go together');
    expect(problems([{ title: 'A', text: 'B' }])).toContain('one note');
    expect(problems({ title: 'A', text: 'B' }, 'My note.txt')).toContain('name the file');
    expect(noteProblems('topic.json', '{', actions).join(' ')).toContain('not valid JSON');
  });

  it('a release gathers the notes into one new entry and raises the version once', () => {
    const [major, minor] = JSON.parse(pkg).version.split('.').map(Number);
    const tricky = "The board's name, a \\ and `${this}`";
    const notes = [note('a.json', { title: 'First', text: tricky }), note('b.json', { title: 'Second', text: 'Two', action: 'cad', actionLabel: 'Open Design CAD' })];
    const out = buildRelease({ notes, whatsNew, pkg, lock, date: '2027-01-02' });
    const version = `${major}.${String(minor + 1).padStart(3, '0')}`;
    expect(out.version).toBe(version);
    // Read back as the app would: the new entry first, then every release as it was.
    const list = out.whatsNew.slice(out.whatsNew.indexOf('Release[] = [') + 'Release[] = '.length);
    const releases = new Function(`return ${list.slice(0, list.indexOf('\n];') + 2)}`)();
    expect(releases[0]).toEqual({ version, date: '2027-01-02', items: [{ title: 'First', text: tricky }, { title: 'Second', text: 'Two', action: 'cad', actionLabel: 'Open Design CAD' }] });
    expect(releases.slice(1)).toEqual(RELEASES);
    // Only the version changes in the package files: one line in package.json, two in the lock file.
    const changed = (a: string, b: string) => { const before = a.split('\n'); return b.split('\n').filter((line, i) => line !== before[i]).map((line) => line.trim()); };
    const line = `"version": "${major}.${minor + 1}.0",`;
    expect(changed(pkg, out.pkg)).toEqual([line]);
    expect(changed(lock, out.lock)).toEqual([line, line]);
  });

  it('refuses a release with no notes, a wrong note or versions out of step', () => {
    const good = [note('a.json', { title: 'A', text: 'B' })];
    const make = (over: object) => () => buildRelease({ notes: good, whatsNew, pkg, lock, date: '2027-01-02', ...over });
    expect(make({ notes: [] })).toThrow('No release notes');
    expect(make({ notes: [note('a.json', { title: 'A' })] })).toThrow('text is missing');
    expect(make({ whatsNew: whatsNew.replace(/version: '[^']+'/, "version: '1.000'") })).toThrow('is not the version');
    expect(make({ lock: lock.replace(/"version": "[^"]+"/, '"version": "1.0.0"') })).toThrow('different versions');
  });
});
