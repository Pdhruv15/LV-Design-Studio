import { normalizeSpaces } from './terms';

/** Other fixed ways to ask for a new revision: "cut a tender revision called X", "bump the rev for X", "log an IFC
 * release noted as X". The description is copied exactly as typed. Anything looser is left for the model. */

const LEAD =
  '(?:(?:hey|hi|hello|please|pls|plz|kindly|quick(?:\\s+one)?|go\\s+ahead\\s+and|(?:can|could|would)\\s+(?:you|u)|help(?:\\s+me)?(?:\\s+to)?)[,:\\s]+)*';
const VERB =
  '(?:issue|cut|log(?:\\s+submission)?|create|make|stamp|record|publish|tag|bump|freeze|raise|book|save|post|release|mark|lock\\s+in|freeze\\s+(?:the\\s+design\\s+)?and\\s+(?:stamp|issue|cut))';
const KIND = '(?:(?:new|next|formal|tender|ifc|as-?built|submission|design)\\s+)*';
// "as" joins, but not the "as" of "as-built".
const NOTED =
  '(?:for|as|under|called|named|marked|titled|labelled|(?:noted|described|tagged)\\s+as|with\\s+(?:the\\s+)?(?:description|note|title|name))(?!-)';

const REVISION_RE = new RegExp(
  `^${LEAD}${VERB}\\s+(?:(?:a|an|the|one)\\s+)?${KIND}(?:revision|rev)(?:\\s+(?:snapshot|note))?(\\s*(?::|-|\\b${NOTED}\\b\\s*:?)\\s*|\\s+)(.+)$`,
  'i',
);
/** "release" alone is also a verb and a status, so as a noun it needs a joining word before the description. */
const RELEASE_RE = new RegExp(
  `^${LEAD}${VERB}\\s+(?:(?:a|an|the|one)\\s+)?${KIND}(?:release|snapshot)(\\s*(?::|-|\\b${NOTED}\\b\\s*:?)\\s*)(.+)$`,
  'i',
);

const RELEASE_VERB_RE = new RegExp(`^${LEAD}release\\s`, 'i');
const SENT_TO_RE = /\s+to\s+(?:the\s+)?(?:client|consultant|contractor|owner|authority)$/i;

/** What follows is a page, a drawing item or another place, not the name of a revision. */
const NOT_A_NAME_RE =
  /^(?:(?:history|clouds?|table|list|register|log|tab|page|panel|block|column|schedule|report|number|date|letters?|of|on|in|to|from|by|with|and|or|it|this|that|them|again|now|today)\b|[^a-z0-9])/i;

export function parseRevisionSentence(rawLine: string): string | null {
  const line = normalizeSpaces(rawLine)
    .replace(/[.,;:!?]+$/g, '')
    .replace(/(?:[,\s]+(?:please|pls|plz|thanks|thank\s+you|thx))+$/i, '')
    .trim();
  const m = REVISION_RE.exec(line) ?? RELEASE_RE.exec(line);
  if (!m) return null;
  // "release Rev B for tender to client" says who receives it; "issue a revision for handover to client" names it.
  const name = (RELEASE_VERB_RE.test(line) ? m[2].replace(SENT_TO_RE, '') : m[2]).trim();
  if (!name || NOT_A_NAME_RE.test(name)) return null;
  // "issue rev B" and "issue Rev 02 for construction" give the revision its own mark, so the mark stays.
  const marked = /^[a-z]$/i.test(name) || (!m[1].trim() && /^(?:[a-z]\d?|\d{1,3})(?=\s|$)/i.test(name));
  return marked ? `Rev ${name.charAt(0).toUpperCase()}${name.slice(1)}` : name;
}
