import type { Board, BusTie, Project } from '../types';

/** The interlock between the incomers of main boards and the bus couplers joining them: at most as many breakers closed
 * as there are transformers, so two transformers never feed one busbar. */
export interface InterlockGroup {
  /** A, B, C … in the order of the project's couplers. */
  id: string;
  boards: string[];
  ties: string[];
  /** Breakers that may be closed at once, of all in the group (incomers, couplers and standby transformer breakers). */
  closed: number;
  of: number;
}

const mainWithTx = (p: Project, id: string): Board | undefined => p.boards.find((b) => b.id === id && !b.upstreamId && !!b.sourceKva);
/** A coupler between two transformer-fed main boards. */
export const joinsTx = (p: Project, t: BusTie) => t.a !== t.b && !!mainWithTx(p, t.a) && !!mainWithTx(p, t.b);
/** Normally open and not set to None. A normally closed coupler runs the transformers in parallel: nothing to interlock. */
export const isLocked = (p: Project, t: BusTie) => !t.closed && t.interlock !== false && joinsTx(p, t);

/** Couplers in chains, each with the main boards it joins. */
export function chains(ties: BusTie[]): { boards: string[]; ties: BusTie[] }[] {
  const out: { boards: string[]; ties: BusTie[] }[] = [];
  for (const t of ties) {
    const met = out.filter((g) => g.boards.includes(t.a) || g.boards.includes(t.b));
    const g = met[0] ?? { boards: [], ties: [] };
    if (!met.length) out.push(g);
    for (const o of met.slice(1)) { g.boards.push(...o.boards); g.ties.push(...o.ties); out.splice(out.indexOf(o), 1); }
    g.ties.push(t);
    g.boards = [...new Set([...g.boards, t.a, t.b])];
  }
  return out;
}

export function interlockGroups(p: Project): InterlockGroup[] {
  return chains((p.ties ?? []).filter((t) => isLocked(p, t))).map((g, i) => {
    const standby = (p.standbyTxs ?? []).reduce((n, s) => n + s.boards.filter((id) => g.boards.includes(id)).length, 0);
    return { id: i < 26 ? String.fromCharCode(65 + i) : `A${i - 25}`, boards: g.boards, ties: g.ties.map((t) => t.id), closed: g.boards.length, of: g.boards.length + g.ties.length + standby };
  });
}
export const interlockOfTie = (p: Project, tieId: string): InterlockGroup | undefined => (p.ties?.length ? interlockGroups(p).find((g) => g.ties.includes(tieId)) : undefined);
/** "INTERLOCK A: 2 OF 3 CLOSED", as the drawings write it under a coupler. */
export const interlockText = (g: InterlockGroup): string => `INTERLOCK ${g.id}: ${g.closed} OF ${g.of} CLOSED`;
/** "INTERLOCK A" beside a main board's incomer. */
export const incomerInterlock = (p: Project, boardId: string): string | undefined => {
  const g = p.ties?.length ? interlockGroups(p).find((x) => x.boards.includes(boardId)) : undefined;
  return g && `INTERLOCK ${g.id}`;
};

/** Poles of a coupler: 4 unless set to 3. */
export const tiePoles = (t: BusTie): '4P' | 'TP' => (t.poles === 3 ? 'TP' : '4P');
/** Poles of a transformer-fed main board's incomer: 4, or 3 when its couplers are 3-pole (all switch the neutral, or none does). */
export const mainIncomerPoles = (p: Project, boardId: string): '4P' | 'TP' => {
  const own = (p.ties ?? []).filter((t) => t.a === boardId || t.b === boardId);
  return own.length && own.every((t) => t.poles === 3) ? 'TP' : '4P';
};

/** The mark of a coupler to a main board drawn on another sheet: "To MDB-2 through BC-1", its breaker, its interlock and that sheet. */
export function couplerLines(p: Project, t: BusTie, other: string, sheet?: string): string[] {
  const g = interlockOfTie(p, t.id);
  return [`TO ${other} THROUGH ${t.id}`, `${t.ratingA} A ${tiePoles(t)}, ${t.closed ? 'N/C' : 'N/O'}`, ...(g ? [interlockText(g)] : []), ...(sheet ? [`SHEET ${sheet}`] : [])];
}
