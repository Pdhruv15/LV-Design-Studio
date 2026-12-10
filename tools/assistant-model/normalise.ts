/**
 * Text normalisation and word-overlap helpers for deduplication and no-leak checks.
 */

export function tokenise(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/** Lower case, strip punctuation, sort words. */
export function normalise(text: string): string {
  return tokenise(text).sort().join(' ');
}

export function wordSet(text: string): Set<string> {
  return new Set(tokenise(text));
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let inter = 0;
  for (const w of a) {
    if (b.has(w)) inter++;
  }
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}
