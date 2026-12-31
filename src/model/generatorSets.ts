import type { Board, Project } from '../types';

/** One standby generator may feed several boards, each through its own changeover (an EMDB and a fire board). The set is on
 * one of them; the others name it in `standby.sharedWith` and carry the same rating, reactances and connection. */

type Boards = Pick<Project, 'boards'>;
const SET_DATA = ['kva', 'xdPct', 'raPct', 'xdTransientPct', 'link'] as const;
type Standby = NonNullable<Board['standby']>;
const dataOf = (s: Standby) => JSON.stringify(SET_DATA.map((k) => s[k] ?? null));
const withDataOf = (s: Standby, from: Standby): Standby => {
  const next: Standby = { ...s, kva: from.kva };
  for (const k of ['xdPct', 'raPct', 'xdTransientPct'] as const) if (from[k] === undefined) delete next[k]; else next[k] = from[k];
  if (from.link) next.link = from.link; else delete next.link;
  return next;
};

/** The board that has the generator feeding `b`: itself, unless it shares the set of another board. */
export function generatorLead(p: Boards, b: Board): Board {
  const id = b.standby?.sharedWith, lead = id && id !== b.id ? p.boards.find((x) => x.id === id) : undefined;
  return lead?.standby && !lead.standby.sharedWith ? lead : b;
}
/** The board whose generator `b` shares, as a drawing names it: also when that board is not in the part drawn. */
export function sharedGeneratorOf(p: Boards, b: Board): string | undefined {
  const id = b.standby?.sharedWith;
  return id && (generatorLead(p, b) !== b || !p.boards.some((x) => x.id === id)) ? id : undefined;
}
/** The boards that have a generator of their own: one for each set. */
export const generatorBoards = (p: Boards): Board[] => p.boards.filter((b) => b.standby && generatorLead(p, b) === b);
/** Every board the generator on `lead` feeds, that one first. */
export const boardsOnGenerator = (p: Boards, lead: Board): Board[] => [lead, ...p.boards.filter((b) => b.id !== lead.id && b.standby && generatorLead(p, b).id === lead.id)];

/** Boards whose generator's board is gone (or has no set any more): the first of them takes the set over. */
export function keepGeneratorSets(boards: Board[]): Board[] {
  if (!boards.some((b) => b.standby?.sharedWith)) return boards;
  const heir = new Map<string, string>();
  return boards.map((b) => {
    const id = b.standby?.sharedWith;
    if (!id || generatorLead({ boards }, b) !== b) return b;
    const to = heir.get(id);
    if (to) return { ...b, standby: { ...b.standby!, sharedWith: to } };
    heir.set(id, b.id);
    const { sharedWith: _gone, ...own } = b.standby!;
    return { ...b, standby: own };
  });
}

/** After an edit of one board: the other boards on its generator take the set's rating and connection from it. */
export function withGeneratorInStep(boards: Board[], editedId: string): Board[] {
  const kept = keepGeneratorSets(boards);
  if (!kept.some((b) => b.standby?.sharedWith)) return kept;
  const b = kept.find((x) => x.id === editedId);
  if (!b?.standby) return kept;
  const on = new Set(boardsOnGenerator({ boards: kept }, generatorLead({ boards: kept }, b)).map((x) => x.id)), from = b.standby;
  return kept.map((x) => (x.id !== b.id && on.has(x.id) && dataOf(x.standby!) !== dataOf(from) ? { ...x, standby: withDataOf(x.standby!, from) } : x));
}

/** Change the set on `leadId`: its rating or its connection, on every board it feeds. */
export const setGenerator = (project: Project, leadId: string, patch: Partial<Pick<Standby, 'kva' | 'link'>>): Project => ({
  ...project, boards: withGeneratorInStep(project.boards.map((b) => (b.id === leadId && b.standby ? { ...b, standby: { ...b.standby, ...patch } } : b)), leadId)
});

/** `s` on the set of `leadId`. Running in parallel with the supply is a matter of the set: its fault current is counted on the board that has it. */
const onSetOf = (leadId: string, lead: Standby, s: Standby): Standby => {
  const { parallel: _once, ...rest } = s;
  return withDataOf({ ...rest, sharedWith: leadId }, lead);
};

/** Put a board on the generator of `leadId`, or give it a set of its own again. */
export function shareGenerator(project: Project, leadId: string, boardId: string, on: boolean): Project {
  const lead = project.boards.find((b) => b.id === leadId);
  if (!lead?.standby || lead.standby.sharedWith || boardId === leadId) return project;
  return {
    ...project,
    boards: keepGeneratorSets(project.boards.map((b) => {
      if (b.id !== boardId) return b.standby?.sharedWith === boardId && on ? { ...b, standby: onSetOf(leadId, lead.standby!, b.standby) } : b;
      if (on) return { ...b, standby: onSetOf(leadId, lead.standby!, b.standby ?? { kva: 0 }) };
      if (b.standby?.sharedWith !== leadId) return b;
      // Its own set again: the same rating, with its own connection to enter.
      const { sharedWith: _set, link: _link, ...own } = b.standby;
      return { ...b, standby: own };
    }))
  };
}

/** Boards a generator can be asked to feed besides its own: emergency boards and boards with a changeover. */
const EMERGENCY = new Set(['EMDB', 'LV-EMDB', 'FP']);
export const generatorCandidates = (p: Boards, lead: Board): Board[] =>
  p.boards.filter((b) => b.id !== lead.id && !b.existing && (b.standby || (b.kind && EMERGENCY.has(b.kind))));
