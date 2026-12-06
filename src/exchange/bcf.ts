import { DOMParser } from '@xmldom/xmldom';
import JSZip from 'jszip';
import { CATEGORY_LABEL, SEVERITY_LABEL, STATUS_LABEL, newComment, withComment, type CommentCategory, type CommentSeverity, type ReviewComment } from '../model/reviewComments';
import type { Project } from '../types';
import { sha256Hex } from '../util/sha256';

/** Design review comments as BCF 2.1 (BIM Collaboration Format, buildingSMART): one topic per comment, its history
 * notes and response as BCF comments. Reading a BCF file (2.1 or 3.0) adds the topics it does not know as new review
 * comments and appends the BCF comments not seen before to the matching comment's history. A BCF status never closes
 * or reopens a comment: the reviewer does that in the app (reviewComments.ts); it is noted in the history instead. */

export interface BcfNote { guid: string; date?: string; author?: string; text: string }
export interface BcfTopic { guid: string; title: string; status?: string; type?: string; priority?: string; labels: string[]; description?: string; author?: string; date?: string; assignedTo?: string; comments: BcfNote[] }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const el = (tag: string, v: string | undefined) => (v ? `<${tag}>${esc(v)}</${tag}>` : '');

/** A stable UUID (version 4 layout) from a text, so the same comment always exports with the same GUID. */
export function guidOf(text: string): string {
  const h = sha256Hex(text);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const projectKey = (p: Project) => p.id ?? p.name ?? 'project';
/** The comment's topic GUID: the one it came with from BCF, else one made from the project and comment ID. */
export const topicGuid = (p: Project, c: ReviewComment) => c.bcfGuid ?? guidOf(`${projectKey(p)}/${c.id}`);

/** The BCF comments the app writes for a comment: each history step with a note, then the response. */
function notesOf(p: Project, c: ReviewComment): BcfNote[] {
  const t = topicGuid(p, c);
  const out = c.history.flatMap((h, i): BcfNote[] => (h.note ? [{ guid: h.bcf ?? guidOf(`${t}/h${i}`), date: h.at, author: h.by, text: h.bcf ? h.note : `[${STATUS_LABEL[h.status]}] ${h.note}` }] : []));
  if (c.response) out.push({ guid: guidOf(`${t}/response`), date: c.history[c.history.length - 1]?.at ?? c.createdAt, text: `Response: ${c.response}${c.evidence ? `\nEvidence: ${c.evidence}` : ''}` });
  return out;
}

/** The project's review comments as a BCF 2.1 zip (.bcf). */
export async function bcfExport(p: Project, comments = p.reviewComments ?? []): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file('bcf.version', '<?xml version="1.0" encoding="UTF-8"?>\n<Version VersionId="2.1"><DetailedVersion>2.1</DetailedVersion></Version>\n');
  zip.file('project.bcfp', `<?xml version="1.0" encoding="UTF-8"?>\n<ProjectExtension><Project ProjectId="${guidOf(projectKey(p))}">${el('Name', p.name)}</Project><ExtensionSchema></ExtensionSchema></ProjectExtension>\n`);
  for (const c of comments) {
    const g = topicGuid(p, c);
    const desc = [c.finding, c.criterion && `Criterion: ${c.criterion}`, c.requiredAction && `Required action: ${c.requiredAction}`, c.ref && `Refers to ${c.ref.kind} ${c.ref.id}`, c.sheet && `Sheet ${c.sheet}`].filter(Boolean).join('\n');
    const title = `${c.id}: ${c.finding.split('\n')[0]}`.slice(0, 200);
    const notes = notesOf(p, c).map((n) => `<Comment Guid="${n.guid}">${el('Date', n.date)}${el('Author', n.author || 'LV Design Studio')}${el('Comment', n.text)}<Topic Guid="${g}"/></Comment>`).join('');
    zip.file(`${g}/markup.bcf`, `<?xml version="1.0" encoding="UTF-8"?>\n<Markup><Topic Guid="${g}" TopicType="${esc(c.kind ?? 'finding')}" TopicStatus="${esc(STATUS_LABEL[c.status])}">${el('Title', title)}${el('Priority', SEVERITY_LABEL[c.severity])}${el('Labels', CATEGORY_LABEL[c.category])}${el('CreationDate', c.createdAt)}${el('CreationAuthor', c.raisedBy || 'LV Design Studio')}${el('AssignedTo', c.assignedTo)}${el('Description', desc)}</Topic>${notes}</Markup>\n`);
  }
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

const kids = (e: Element, tag: string) => Array.from(e.childNodes).filter((n): n is Element => n.nodeType === 1 && (n as Element).localName === tag);
const text = (e: Element | undefined, tag: string) => { const k = e && kids(e, tag)[0]; const t = k?.textContent?.trim(); return t || undefined; };

/** The topics of a BCF zip (2.1 or 3.0). Throws when the file is not BCF. */
export async function readBcf(bytes: Uint8Array): Promise<BcfTopic[]> {
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(bytes); } catch { throw new Error('Not a BCF file (a .bcf / .bcfzip zip).'); }
  const files = Object.values(zip.files).filter((f) => !f.dir && /(^|\/)markup\.bcf$/i.test(f.name));
  if (!files.length) throw new Error('The BCF file has no topics (markup.bcf).');
  if (files.length > 5000) throw new Error('The BCF file has more than 5000 topics.');
  const topics: BcfTopic[] = [];
  for (const f of files) {
    const doc = new DOMParser().parseFromString(await f.async('string'), 'text/xml');
    const topic = Array.from(doc.getElementsByTagName('Topic')).find((t) => t.parentNode && (t.parentNode as Element).localName === 'Markup');
    const guid = topic?.getAttribute('Guid')?.trim().toLowerCase();
    if (!topic || !guid) continue;
    const comments = Array.from(doc.getElementsByTagName('Comment')).filter((c) => c.getAttribute('Guid')).map((c): BcfNote => ({
      guid: c.getAttribute('Guid')!.trim().toLowerCase(), date: text(c, 'Date'), author: text(c, 'Author'), text: text(c, 'Comment') ?? ''
    })).filter((c) => c.text);
    topics.push({
      guid, title: text(topic, 'Title') ?? 'BCF topic', status: topic.getAttribute('TopicStatus') || undefined, type: topic.getAttribute('TopicType') || undefined,
      priority: text(topic, 'Priority'), labels: [...kids(topic, 'Labels'), ...kids(topic, 'Labels').flatMap((l) => kids(l, 'Label'))].map((l) => l.textContent?.trim() ?? '').filter((l) => l && !/</.test(l)),
      description: text(topic, 'Description'), author: text(topic, 'CreationAuthor'), date: text(topic, 'CreationDate'), assignedTo: text(topic, 'AssignedTo'), comments
    });
  }
  return topics;
}

const severityOf = (p?: string): CommentSeverity => (/critical|blocker|high|urgent/i.test(p ?? '') ? 'critical' : /major|normal|medium/i.test(p ?? '') ? 'major' : /minor|low/i.test(p ?? '') ? 'minor' : 'observation');
const categoryOf = (labels: string[]): CommentCategory =>
  (Object.entries(CATEGORY_LABEL).find(([, l]) => labels.some((x) => x.toLowerCase() === l.toLowerCase()))?.[0] as CommentCategory | undefined) ?? 'other';
const iso = (d: string | undefined, now: string) => (d && !Number.isNaN(Date.parse(d)) ? new Date(d).toISOString() : now);

export interface BcfApplied { project: Project; added: string[]; updated: string[]; skipped: number }

/** Takes BCF topics into the review comments: unknown topics become new comments (status open), and BCF comments not
 * seen before are appended to the matching comment's history as notes (the comment's status is kept). */
export function applyBcf(p0: Project, topics: BcfTopic[], o: { by?: string; now?: Date } = {}): BcfApplied {
  const now = o.now ?? new Date(), at = now.toISOString();
  let p = p0;
  const added: string[] = [], updated: string[] = [];
  let skipped = 0;
  for (const t of topics) {
    const existing = (p.reviewComments ?? []).find((c) => topicGuid(p, c).toLowerCase() === t.guid);
    let c: ReviewComment = existing ?? {
      ...newComment(p, { category: categoryOf(t.labels), severity: severityOf(t.priority), finding: [t.title, t.description].filter(Boolean).join('\n\n'), assignedTo: t.assignedTo, raisedBy: t.author || o.by }, now),
      bcfGuid: t.guid
    };
    if (!existing) c = { ...c, createdAt: iso(t.date, at), history: [{ ...c.history[0], at: iso(t.date, at) }] };
    const known = new Set(existing ? notesOf(p, existing).map((n) => n.guid) : []);
    const fresh = t.comments.filter((n) => !known.has(n.guid));
    const closedThere = existing && t.status && /closed|resolved|done/i.test(t.status) && existing.status !== 'closed' && existing.status !== 'withdrawn';
    if (existing && !fresh.length && !closedThere) { skipped++; continue; }
    c = {
      ...c,
      history: [...c.history, ...fresh.map((n) => ({ status: c.status, at: iso(n.date, at), by: n.author, note: n.text.slice(0, 4000), bcf: n.guid })),
        ...(closedThere ? [{ status: c.status, at, by: o.by, note: `BCF status "${t.status}"; close the comment here once checked.` }] : [])]
    };
    p = withComment(p, c);
    (existing ? updated : added).push(c.id);
  }
  return { project: p, added, updated, skipped };
}
