#!/usr/bin/env node

// Release notes: each change adds a small file in release-notes/, and one release gathers them into What's new
// and raises the version once, so changes in progress at the same time do not clash over the version number.
import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { syncReadme } from './public-site.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NOTES_DIR = join(ROOT, 'release-notes');
const WHATS_NEW_FILE = join(ROOT, 'src/model/whatsNew.ts');
const PACKAGE_FILE = join(ROOT, 'package.json');
const LOCK_FILE = join(ROOT, 'package-lock.json');
const LIST_START = 'export const RELEASES: Release[] = [\n';
const KEYS = ['title', 'text', 'action', 'actionLabel'];
const MAX = { title: 160, text: 1_200, actionLabel: 40 };

/** The pages a What's new button can open, read from the WhatsNewAction type so there is one list. */
export function actionsIn(whatsNew) {
  const union = /export type WhatsNewAction = ([^;]+);/.exec(whatsNew);
  if (!union) throw new Error('WhatsNewAction is missing from src/model/whatsNew.ts');
  return [...union[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
}

/** What is wrong with one waiting note, in words; empty when it is right. */
export function noteProblems(name, content, actions) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*\.json$/.test(name)) return [`${name}: name the file after its topic, like cad-overkill-arcs.json`];
  let note;
  try { note = JSON.parse(content); } catch { return [`${name}: not valid JSON`]; }
  if (!note || typeof note !== 'object' || Array.isArray(note)) return [`${name}: must be one note, { "title", "text" }`];
  const out = [];
  for (const key of Object.keys(note)) if (!KEYS.includes(key)) out.push(`${name}: "${key}" is not a field of a note`);
  for (const key of ['title', 'text', 'actionLabel']) {
    const value = note[key];
    if (value === undefined && key === 'actionLabel') continue;
    if (typeof value !== 'string' || !value.trim()) out.push(`${name}: ${key} is missing`);
    else if (value !== value.trim() || /[\p{Cc}\u2028\u2029]/u.test(value)) out.push(`${name}: ${key} must be one line, with no space at its ends`);
    else if (value.length > MAX[key]) out.push(`${name}: ${key} is longer than ${MAX[key]} characters`);
  }
  if (note.action !== undefined && !actions.includes(note.action)) out.push(`${name}: action must be one of ${actions.join(', ')}`);
  if ((note.action === undefined) !== (note.actionLabel === undefined)) out.push(`${name}: action and actionLabel go together`);
  return out;
}

/** The waiting notes in file name order. The folder's README is the only other file allowed. */
export function readNotes(dir = NOTES_DIR) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => name !== 'README.md' && !name.startsWith('.')).sort()
    .map((name) => ({ name, content: readFileSync(join(dir, name), 'utf8') }));
}

export function checkNotes(notes = readNotes(), whatsNew = readFileSync(WHATS_NEW_FILE, 'utf8')) {
  const actions = actionsIn(whatsNew);
  return notes.flatMap((note) => noteProblems(note.name, note.content, actions));
}

const quoted = (value) => `'${value.replace(/[\\']/g, '\\$&')}'`;

/** The changed files of a release as text: nothing is written here, so a problem leaves every file as it was. */
export function buildRelease({ notes, whatsNew, pkg, lock, date }) {
  if (!notes.length) throw new Error('No release notes are waiting in release-notes/');
  const problems = checkNotes(notes, whatsNew);
  if (problems.length) throw new Error(problems.join('\n'));
  const packageJson = JSON.parse(pkg);
  const lockJson = JSON.parse(lock);
  const current = /^(\d+)\.(\d+)\.\d+$/.exec(packageJson.version);
  if (!current) throw new Error('package.json version is invalid');
  if (lockJson.version !== packageJson.version || lockJson.packages[''].version !== packageJson.version) throw new Error('package-lock.json and package.json have different versions');
  // As displayVersion in src/model/appVersion.ts: the minor number has three digits.
  const shown = (minor) => `${current[1]}.${String(minor).padStart(3, '0')}`;
  const listed = whatsNew.indexOf(LIST_START);
  const newest = listed < 0 ? undefined : /version: '([^']+)'/.exec(whatsNew.slice(listed))?.[1];
  if (newest !== shown(Number(current[2]))) throw new Error(`The newest release in What's new (${newest ?? 'none'}) is not the version in package.json (${shown(Number(current[2]))})`);
  const minor = Number(current[2]) + 1;
  const items = notes.map(({ content }) => {
    const note = JSON.parse(content);
    return `      { ${KEYS.filter((key) => note[key] !== undefined).map((key) => `${key}: ${quoted(note[key])}`).join(', ')} }`;
  });
  const entry = `  {\n    version: '${shown(minor)}', date: '${date}',\n    items: [\n${items.join(',\n')}\n    ]\n  },\n`;
  const at = listed + LIST_START.length;
  packageJson.version = lockJson.version = lockJson.packages[''].version = `${current[1]}.${minor}.0`;
  return {
    version: shown(minor),
    whatsNew: whatsNew.slice(0, at) + entry + whatsNew.slice(at),
    pkg: `${JSON.stringify(packageJson, null, 2)}\n`,
    lock: `${JSON.stringify(lockJson, null, 2)}\n`
  };
}

const today = () => {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
};

function prepare() {
  const notes = readNotes();
  const [whatsNew, pkg, lock] = [WHATS_NEW_FILE, PACKAGE_FILE, LOCK_FILE].map((file) => readFileSync(file, 'utf8'));
  const release = buildRelease({ notes, whatsNew, pkg, lock, date: today() });
  writeFileSync(WHATS_NEW_FILE, release.whatsNew, 'utf8');
  writeFileSync(PACKAGE_FILE, release.pkg, 'utf8');
  writeFileSync(LOCK_FILE, release.lock, 'utf8');
  syncReadme();
  for (const note of notes) unlinkSync(join(NOTES_DIR, note.name));
  console.log(`Version ${release.version} is ready with ${notes.length} note${notes.length === 1 ? '' : 's'}. Commit it on a branch and open its pull request.`);
}

function main(args) {
  if (args.length === 1 && args[0] === 'check') {
    const notes = readNotes();
    const problems = checkNotes(notes);
    if (problems.length) throw new Error(problems.join('\n'));
    return console.log(`Release notes OK: ${notes.length} waiting.`);
  }
  if (args.length === 1 && args[0] === 'prepare') return prepare();
  throw new Error('Usage: release-notes.mjs check | prepare');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { main(process.argv.slice(2)); } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
