import { ask } from './ConfirmDialog';
import { useState } from 'react';
import type { Board, Project } from '../types';
import SupplyFields from './SupplyFields';
import { fedFromOfBoard, suppliedFromText } from '../model/supplyEdit';
import BoardFields, { BOARD_FIELD_GROUPS, type BoardFieldGroup } from './BoardFields';
import { Modal } from './ui';

type Tab = BoardFieldGroup | 'transformer';

/** Double-click edit dialog for a board (and, for a main board, its
 * transformer). Changes apply on Save. */
export default function BoardEditForm({
  project,
  board,
  onSave,
  onDelete,
  onEditIncomer,
  onClose
}: {
  project: Project;
  board: Board;
  onSave: (b: Board) => void;
  onDelete?: () => void;
  onEditIncomer?: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Board>(board);
  const [tab, setTab] = useState<Tab>('board');
  const isMain = !board.upstreamId;
  const sc = !!project.purpose; // a study (short circuit or voltage drop): only the groups that carry source and transformer data
  const tabs: [Tab, string][] = [...BOARD_FIELD_GROUPS.filter(([g]) => !sc || g === 'board' || g === 'incomer'), ...(isMain ? [['transformer', 'Supply'] as [Tab, string]] : [])];
  const subBoards = project.boards.filter((b) => b.upstreamId === board.id).length;
  const feeders = project.feeders.filter((f) => f.boardId === board.id).length;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.name.trim()) { setTab('board'); return; }
    onSave(draft);
  }

  return (
    <Modal onClose={onClose} onSubmit={submit}>
      <h3>Edit board: {board.id}</h3>
      <p className="m">{!isMain ? `Supplied from ${board.upstreamId}.` : fedFromOfBoard(draft) === 'transformer' ? 'Main board, supplied by the transformer.' : fedFromOfBoard(draft) === 'unset' ? 'First board, supply not set.' : `First board, fed from ${suppliedFromText(project, draft).replace(/^A board not/, 'a board not')}.`} {feeders} outgoing feeder(s).</p>
      <div className="tabs feeder-tabs" role="tablist">
        {tabs.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      <div className="board-tab-body">
        {tab === 'transformer'
          ? <SupplyFields project={project} board={draft} onChange={setDraft} shortCircuit={sc} />
          : <BoardFields board={draft} onChange={setDraft} section="general" building={project.building} earthing={project.earthingPlan} groups={[tab]} shortCircuit={sc} />}
      </div>
      <div className="modal-actions">
        {onDelete && (
          <button
            type="button"
            className="chip bad-btn"
            onClick={async () => {
              const extra = subBoards ? ` and the ${subBoards} board(s) fed from it` : '';
              if (await ask(`Delete ${board.id}, its ${feeders} feeder(s)${extra}? This can't be undone.`)) onDelete();
            }}
          >
            Delete board
          </button>
        )}
        {onEditIncomer && <button type="button" className="chip" onClick={onEditIncomer}>Edit incomer cable…</button>}
        <span className="sp" />
        <button type="button" className="chip" onClick={onClose}>Cancel</button>
        <button type="submit" className="chip primary">Save changes</button>
      </div>
    </Modal>
  );
}
