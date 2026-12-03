import type { Project } from '../types';
import { fedFromOfBoard } from '../model/supplyEdit';
import { gridFaultMva, supplySourceLevel } from './electrical';
import type { TodoItem } from './dashboard';

/** The to-do list of a short circuit study project (`purpose = 'shortCircuit'`): only what a fault level needs.
 * A source without a fault level, a board that is not fed, a cable without a length. Ratings, breakers, busbars,
 * discrimination, earth loops, power factor and Icu are not part of it. */
export function shortCircuitTodo(project: Project): TodoItem[] {
  const todo: TodoItem[] = [];
  for (const g of project.gridSources ?? []) {
    if (!gridFaultMva(g)) todo.push({ status: 'warn', text: `${g.name}: no fault level entered (MVA or kA) — the network is taken as infinite`, go: { view: 'panels' } });
  }
  for (const b of project.boards) {
    const fed = b.upstreamId
      ? project.boards.some((u) => u.id === b.upstreamId) && project.feeders.some((f) => f.feedsBoardId === b.id && f.boardId === b.upstreamId)
      : fedFromOfBoard(b) !== 'unset';
    if (!fed) todo.push({ status: 'bad', text: `${b.id} is not fed — add its supply or the cable from ${b.upstreamId ?? 'a source'}`, go: { view: 'design', boardId: b.id } });
    else if (!b.upstreamId && fedFromOfBoard(b) === 'source' && supplySourceLevel(project, b).basis === 'assumed') todo.push({ status: 'warn', text: `${b.id}: no supply fault level entered — an assumed source is used`, go: { view: 'design', boardId: b.id } });
  }
  for (const f of project.feeders) {
    if (!(f.lengthM > 0)) todo.push({ status: 'warn', text: `${f.id} (${f.name}): cable length not entered`, go: { view: 'design', feederId: f.id } });
  }
  return todo;
}
