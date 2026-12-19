import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CalcRun } from '../calc/runs';
import { applyHierarchy } from '../model/hierarchy';
import { builtInTemplate } from '../model/folderTemplateBuiltins';
import type { Board, Project } from '../types';
import { answerQuestion, resolveGoto, type Answer, type AnswerRow, type GoItem } from '../assistant/answer';
import { readCommand, type SetupCommand } from '../assistant/reader';
import { previewSetup, type SetupPreview } from '../assistant/setup';
import { normalizeBoardTag } from '../assistant/terms';
import type { Command } from './CommandPalette';
import { projectFolderOf } from './projectFolderActions';

const MAX_EXCHANGES = 20;
const TAG_IN_ASK_RE = /[A-Z]{2,5}-[A-Z0-9-]+/g;
const TAG_IN_TEXT_RE = /[A-Za-z]{1,6}(?:-[A-Za-z0-9]+)+/g;

const SETUP_EXAMPLES = [
  '1 MDB feeding 3 SMDBs',
  'Building A with basement, ground, 1st to 3rd floor and roof',
  'Use the consultant job folder',
  'Rename SMDBs by level',
] as const;

const RENAME_PREVIEW_LIMIT = 50;
const TYPED_UNDO_RE = /^(?:please\s+)?undo(?:\s+(?:that|it|last(?:\s+(?:action|step|change))?))?[.!?]*$/i;

const ASK_EXAMPLES = [
  'What is failing?',
  'Boards over 80% loaded',
] as const;

export interface AssistantPanelProps {
  project: Project;
  run: CalcRun | undefined;
  resultsStale: boolean;
  commands: Command[];
  onApply: (next: Project, message: string, addedIds?: string[]) => void;
  onUndo: () => void;
  onRedo?: () => void;
  onOpenBoard: (id: string) => void;
  onGo: (go: NonNullable<AnswerRow['go']>) => void;
  onEditBoard: (id: string) => void;
  onOpenBuildHierarchy: () => void;
  onClose: () => void;
  onPreview?: (p: { project: Project; ids: string[] } | undefined) => void;
  initialText?: string;
}

type Reply =
  | { kind: 'setup'; command: SetupCommand; preview: SetupPreview; alreadyHasFolder?: boolean; updatedNotice?: boolean }
  | { kind: 'answer'; answer: Answer }
  | { kind: 'no-run' }
  | { kind: 'goto-opened'; label: string }
  | { kind: 'goto-choices'; choices: GoItem[] }
  | { kind: 'text'; text: string }
  | { kind: 'undone'; targetId: number; message: string }
  | { kind: 'refused'; message: string; editBoardId?: string };

interface Exchange {
  id: number;
  input: string;
  reply: Reply;
  status?: 'pending' | 'confirm' | 'applied' | 'cancelled' | 'undone';
  appliedMessage?: string;
  appliedProject?: Project;
  undoneProject?: Project;
}

function undoneText(message: string): string {
  return message.replace(/\.+$/, '');
}

function boardKindName(kind: Board['kind']): string {
  switch (kind) {
    case 'MDB':
    case 'LV-MDB':
      return 'Main distribution board';
    case 'SMDB':
      return 'Sub-main board';
    case 'DB':
      return 'Distribution board';
    default:
      return kind ?? 'Board';
  }
}

function indentedBoards(boards: Board[]): Array<{ board: Board; depth: number }> {
  const byId = new Map<string, Board>(boards.map((b) => [b.id, b]));
  const children = new Map<string, Board[]>();
  const roots: Board[] = [];
  for (const b of boards) {
    if (b.upstreamId && byId.has(b.upstreamId)) {
      const list = children.get(b.upstreamId) ?? [];
      list.push(b);
      children.set(b.upstreamId, list);
    } else {
      roots.push(b);
    }
  }
  const out: Array<{ board: Board; depth: number }> = [];
  const seen = new Set<string>();
  const visit = (b: Board, depth: number) => {
    if (seen.has(b.id)) return;
    seen.add(b.id);
    out.push({ board: b, depth });
    for (const c of children.get(b.id) ?? []) visit(c, depth + 1);
  };
  for (const r of roots) visit(r, 0);
  for (const b of boards) visit(b, 0);
  return out;
}

function extractAskTags(text: string): string[] {
  const found = text.match(TAG_IN_ASK_RE) ?? [];
  const unique: string[] = [];
  for (const t of found) {
    if (!unique.includes(t)) unique.push(t);
  }
  return unique;
}

function findNamedBoardInText(project: Project, text: string): Board | undefined {
  const candidates = text.match(TAG_IN_TEXT_RE) ?? [];
  for (const raw of candidates) {
    const lower = raw.toLowerCase();
    const exact = project.boards.find((b) => b.id.toLowerCase() === lower);
    if (exact) return exact;
    const norm = normalizeBoardTag(raw);
    if (norm) {
      const byNorm = project.boards.find((b) => normalizeBoardTag(b.id) === norm);
      if (byNorm) return byNorm;
    }
  }
  return undefined;
}

export default function AssistantPanel({
  project,
  run,
  resultsStale,
  commands,
  onApply,
  onUndo,
  onRedo,
  onOpenBoard,
  onGo,
  onEditBoard,
  onOpenBuildHierarchy,
  onClose,
  onPreview,
  initialText,
}: AssistantPanelProps) {
  const [draft, setDraft] = useState('');
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  // The app stores an applied project with its own additions (ids), so the project to compare for Undo is the first
  // one received after the apply, not the object that was handed over.
  const pendingCapture = useRef<{ id: number; before: Project } | null>(null);
  const pendingUndoCapture = useRef<{ id: number; before: Project } | null>(null);
  useEffect(() => {
    const pending = pendingCapture.current;
    if (pending && project !== pending.before) {
      pendingCapture.current = null;
      setExchanges((prev) => prev.map((ex) => (ex.id === pending.id ? { ...ex, appliedProject: project } : ex)));
    }
    const pendingUndo = pendingUndoCapture.current;
    if (pendingUndo && project !== pendingUndo.before) {
      pendingUndoCapture.current = null;
      setExchanges((prev) => prev.map((ex) => (ex.id === pendingUndo.id ? { ...ex, undoneProject: project } : ex)));
    }
  }, [project]);
  const nextIdRef = useRef(1);
  const inputRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const submittedInitialRef = useRef<string | undefined>(undefined);
  const previewKeyRef = useRef<string | undefined>(undefined);
  const previewProjectRef = useRef<Project | undefined>(undefined);
  const inputId = useId();

  const commandMap = useMemo(() => new Map(commands.map((c) => [c.id, c])), [commands]);

  // Keep latest props available for submitting without stale closures
  const latestRef = useRef({ project, run, resultsStale, commands, commandMap, onPreview, exchanges, onUndo });
  latestRef.current = { project, run, resultsStale, commands, commandMap, onPreview, exchanges, onUndo };

  const submit = useCallback((raw: string) => {
    const text = raw.trim();
    if (!text) return;
    const {
      project: curProject,
      run: curRun,
      resultsStale: curStale,
      commands: curCommands,
      commandMap: curMap,
      exchanges: curExchanges,
      onUndo: curOnUndo,
    } = latestRef.current;

    if (TYPED_UNDO_RE.test(text)) {
      let target: Exchange | undefined;
      for (let i = curExchanges.length - 1; i >= 0; i--) {
        const ex = curExchanges[i];
        if (ex.status === 'applied' && ex.appliedProject !== undefined && curProject === ex.appliedProject) {
          target = ex;
          break;
        }
      }
      const id = nextIdRef.current++;
      if (!target) {
        setExchanges((prev) => [
          ...prev.slice(-(MAX_EXCHANGES - 1)),
          { id, input: text, reply: { kind: 'text', text: 'Nothing to undo.' } },
        ]);
        setDraft('');
        return;
      }
      curOnUndo();
      pendingCapture.current = null;
      pendingUndoCapture.current = { id, before: curProject };
      const msg =
        target.appliedMessage ??
        (target.reply.kind === 'setup' && 'summary' in target.reply.preview ? target.reply.preview.summary : 'Last action');
      const targetId = target.id;
      setExchanges((prev) => [
        ...prev.slice(-(MAX_EXCHANGES - 1)).map((ex) =>
          ex.id === targetId ? { ...ex, status: 'undone' as const, undoneProject: undefined } : ex,
        ),
        { id, input: text, reply: { kind: 'undone', targetId, message: msg }, status: 'undone' },
      ]);
      setDraft('');
      return;
    }

    const r = readCommand(text);
    let reply: Reply;
    let status: Exchange['status'];

    switch (r.type) {
      case 'setup': {
        const preview = previewSetup(curProject, r.command);
        const alreadyHasFolder = preview.kind === 'jobFolder' && Boolean(curProject.folder);
        reply = { kind: 'setup', command: r.command, preview, alreadyHasFolder };
        if (
          (preview.kind === 'boards' || preview.kind === 'building' || preview.kind === 'details' || preview.kind === 'edit' || preview.kind === 'change' || preview.kind === 'rename') ||
          (preview.kind === 'jobFolder' && !alreadyHasFolder)
        ) {
          status = 'pending';
        }
        break;
      }
      case 'question': {
        if (!curRun) {
          reply = { kind: 'no-run' };
        } else {
          reply = { kind: 'answer', answer: answerQuestion(curProject, curRun, r.question, { resultsStale: curStale }) };
        }
        break;
      }
      case 'goto': {
        const goItems: GoItem[] = curCommands.map(({ id, label, hint, group }) => ({ id, label, hint, group }));
        const res = resolveGoto(r, goItems);
        if ('pick' in res) {
          curMap.get(res.pick.id)?.run();
          reply = { kind: 'goto-opened', label: res.pick.label };
        } else if ('choices' in res) {
          reply = { kind: 'goto-choices', choices: res.choices };
        } else {
          reply = { kind: 'text', text: res.none };
        }
        break;
      }
      case 'unclear': {
        reply = { kind: 'text', text: r.ask };
        break;
      }
      case 'refused': {
        const board = findNamedBoardInText(curProject, text);
        reply = { kind: 'refused', message: r.message, editBoardId: board?.id };
        break;
      }
    }

    const id = nextIdRef.current++;
    setExchanges((prev) => [...prev.slice(-(MAX_EXCHANGES - 1)), { id, input: text, reply, status }]);
    setDraft('');
  }, []);

  useEffect(() => {
    const trimmed = initialText?.trim();
    if (!trimmed) {
      submittedInitialRef.current = undefined;
      return;
    }
    if (submittedInitialRef.current === trimmed) return;
    submittedInitialRef.current = trimmed;
    submit(trimmed);
  }, [initialText, submit]);

  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [exchanges]);

  useEffect(() => {
    const last = exchanges[exchanges.length - 1];
    let nextPreview: { project: Project; ids: string[] } | undefined;
    let nextKey: string | undefined;
    if (
      last &&
      last.reply.kind === 'setup' &&
      last.reply.preview.kind === 'boards' &&
      last.status === 'pending'
    ) {
      const fresh = previewSetup(project, last.reply.command);
      if (fresh.kind === 'boards' && fresh.plan.ok) {
        const ids = [
          ...fresh.plan.boards.map((b) => b.id),
          ...fresh.plan.feeders.map((f) => f.id),
        ];
        nextKey = `${last.id}|${ids.join(',')}`;
        nextPreview = { project: applyHierarchy(project, fresh.plan), ids };
      }
    }
    if (nextKey === previewKeyRef.current && (nextKey === undefined || previewProjectRef.current === project)) {
      return;
    }
    previewKeyRef.current = nextKey;
    previewProjectRef.current = nextKey === undefined ? undefined : project;
    latestRef.current.onPreview?.(nextPreview);
  }, [project, exchanges]);

  useEffect(() => () => {
    previewKeyRef.current = undefined;
    previewProjectRef.current = undefined;
    latestRef.current.onPreview?.(undefined);
  }, []);

  const fillExample = (text: string) => {
    setDraft(text);
    inputRef.current?.focus();
  };

  const markExchange = (id: number, patch: Partial<Exchange>) => {
    setExchanges((prev) => prev.map((ex) => (ex.id === id ? { ...ex, ...patch } : ex)));
  };

  const refreshAndCheck = (
    ex: Exchange,
    command: SetupCommand,
    shown: Extract<SetupPreview, { kind: 'boards' | 'building' | 'details' | 'edit' | 'change' | 'jobFolder' | 'rename' }>,
  ): SetupPreview | null => {
    const fresh = previewSetup(project, command);
    const alreadyHasFolder = fresh.kind === 'jobFolder' && Boolean(project.folder);
    const pairsChanged =
      fresh.kind === 'rename' &&
      shown.kind === 'rename' &&
      (fresh.pairs.length !== shown.pairs.length ||
        fresh.pairs.some((p, i) => p.from !== shown.pairs[i]?.from || p.to !== shown.pairs[i]?.to));
    const changed =
      fresh.kind !== shown.kind ||
      fresh.summary !== shown.summary ||
      pairsChanged ||
      (fresh.kind === 'jobFolder' && alreadyHasFolder);
    if (changed) {
      const nextStatus: Exchange['status'] =
        (fresh.kind === 'boards' || fresh.kind === 'building' || fresh.kind === 'details' || fresh.kind === 'edit' || fresh.kind === 'change' || fresh.kind === 'rename') ||
        (fresh.kind === 'jobFolder' && !alreadyHasFolder)
          ? 'pending'
          : undefined;
      markExchange(ex.id, {
        reply: { kind: 'setup', command, preview: fresh, alreadyHasFolder, updatedNotice: true },
        status: nextStatus,
      });
      return null;
    }
    return fresh;
  };

  const recordApply = (exId: number, reply: Reply, appliedMessage: string) => {
    pendingUndoCapture.current = null;
    pendingCapture.current = { id: exId, before: project };
    setExchanges((prev) =>
      prev.map((item) => {
        if (item.id === exId) {
          return { ...item, reply, status: 'applied', appliedMessage, undoneProject: undefined };
        }
        if (item.undoneProject !== undefined) {
          return { ...item, undoneProject: undefined };
        }
        return item;
      }),
    );
  };

  const applyBoards = (
    ex: Exchange,
    command: SetupCommand,
    preview: Extract<SetupPreview, { kind: 'boards' }>,
  ) => {
    const fresh = refreshAndCheck(ex, command, preview);
    if (!fresh || fresh.kind !== 'boards') return;
    const next = applyHierarchy(project, fresh.plan);
    const addedIds = fresh.plan.boards.map((b) => b.id);
    const message = `Created ${fresh.plan.boards.length} panels and ${fresh.plan.feeders.length} incomers by the assistant — loads and sizing pending. One Undo removes this batch.`;
    onApply(next, message, addedIds);
    recordApply(ex.id, { kind: 'setup', command, preview: fresh }, message);
  };

  const applyNextProject = (
    ex: Exchange,
    command: SetupCommand,
    preview: Extract<SetupPreview, { kind: 'building' | 'details' | 'edit' }>,
  ) => {
    const fresh = refreshAndCheck(ex, command, preview);
    if (!fresh || (fresh.kind !== 'building' && fresh.kind !== 'details' && fresh.kind !== 'edit')) return;
    onApply(fresh.next, fresh.summary);
    recordApply(ex.id, { kind: 'setup', command, preview: fresh }, fresh.summary);
  };

  const applyJobFolder = (
    ex: Exchange,
    command: SetupCommand,
    preview: Extract<SetupPreview, { kind: 'jobFolder' }>,
  ) => {
    const fresh = refreshAndCheck(ex, command, preview);
    if (!fresh || fresh.kind !== 'jobFolder') return;
    const tpl = builtInTemplate(fresh.templateId);
    if (!tpl) return;
    const next: Project = { ...project, folder: projectFolderOf(tpl) };
    const message = `Job folder template set: ${tpl.name}. Make the folders from Overview › Project folder.`;
    onApply(next, message);
    recordApply(ex.id, { kind: 'setup', command, preview: fresh }, message);
  };

  const applyRename = (
    ex: Exchange,
    command: SetupCommand,
    preview: Extract<SetupPreview, { kind: 'rename' }>,
  ) => {
    const fresh = refreshAndCheck(ex, command, preview);
    if (!fresh || fresh.kind !== 'rename' || !fresh.next || fresh.problems.length > 0) return;
    const count = fresh.pairs.length;
    const noun = count === 1 ? 'panel' : 'panels';
    const message = `Renamed ${count} ${noun} by the assistant`;
    onApply(fresh.next, message, undefined);
    recordApply(ex.id, { kind: 'setup', command, preview: fresh }, message);
  };

  const applyChange = (
    ex: Exchange,
    command: SetupCommand,
    preview: Extract<SetupPreview, { kind: 'change' }>,
  ) => {
    const fresh = refreshAndCheck(ex, command, preview);
    if (!fresh || fresh.kind !== 'change') return;
    const message = `${fresh.summary} (by the assistant)`;
    onApply(fresh.next, message, undefined);
    recordApply(ex.id, { kind: 'setup', command, preview: fresh }, message);
  };

  const cancelRename = (ex: Exchange) => {
    markExchange(ex.id, { status: 'cancelled' });
    setDraft(ex.input);
  };

  const handleUndo = (ex: Exchange) => {
    onUndo();
    pendingCapture.current = null;
    pendingUndoCapture.current = { id: ex.id, before: project };
    markExchange(ex.id, { status: 'undone', undoneProject: undefined });
  };

  const handleRedo = (ex: Exchange) => {
    if (!onRedo) return;
    onRedo();
    const targetId = ex.reply.kind === 'undone' ? ex.reply.targetId : ex.id;
    pendingUndoCapture.current = null;
    pendingCapture.current = { id: targetId, before: project };
    setExchanges((prev) =>
      prev.map((item) => {
        if (item.id === ex.id && ex.reply.kind === 'undone') {
          return { ...item, status: 'applied', undoneProject: undefined };
        }
        if (item.id === targetId) {
          return { ...item, status: 'applied', undoneProject: undefined };
        }
        return item;
      }),
    );
  };

  const latestUndoableId = useMemo(() => {
    for (let i = exchanges.length - 1; i >= 0; i--) {
      const ex = exchanges[i];
      if (ex.status === 'applied' && ex.appliedProject !== undefined && project === ex.appliedProject) {
        return ex.id;
      }
    }
    return null;
  }, [exchanges, project]);

  const latestRedoableId = useMemo(() => {
    if (!onRedo) return null;
    for (let i = exchanges.length - 1; i >= 0; i--) {
      const ex = exchanges[i];
      if (ex.status === 'undone' && ex.undoneProject !== undefined && project === ex.undoneProject) {
        return ex.id;
      }
    }
    return null;
  }, [exchanges, onRedo, project]);

  const canUndo = (ex: Exchange) => latestUndoableId === ex.id;
  const undoBlocked = (ex: Exchange) =>
    ex.status === 'applied' && ex.appliedProject !== undefined && latestUndoableId !== ex.id;
  const canRedo = (ex: Exchange) => latestRedoableId === ex.id;

  const renderUndoneCard = (ex: Exchange, message: string) => (
    <div className="asst-card">
      <p className="asst-note">Undone: {undoneText(message)}.</p>
      {canRedo(ex) && (
        <div className="asst-actions">
          <button type="button" className="chip sm" onClick={() => handleRedo(ex)}>Redo</button>
        </div>
      )}
    </div>
  );

  const renderSetupReply = (
    ex: Exchange,
    command: SetupCommand,
    preview: SetupPreview,
    alreadyHasFolder?: boolean,
    updatedNotice?: boolean,
  ) => {
    const staleAction = preview.kind === 'rename' || preview.kind === 'change' ? 'Continue' : 'Create';
    const staleNotice = updatedNotice ? (
      <p className="asst-note">The project changed, so the preview was updated. Check it and press {staleAction} again.</p>
    ) : null;

    if (preview.kind === 'boards') {
      const count = preview.plan.boards.length;
      const noun = count === 1 ? 'board' : 'boards';
      const firstBoard = preview.plan.boards[0];
      const firstMdb = preview.plan.boards.find((b) => b.kind === 'MDB' || b.kind === 'LV-MDB');

      if (ex.status === 'undone') {
        return renderUndoneCard(ex, ex.appliedMessage ?? preview.summary);
      }

      if (ex.status === 'applied') {
        return (
          <div className="asst-card">
            <div className="asst-card-title">Created {count} {noun}</div>
            <p className="asst-note">{ex.appliedMessage ?? preview.summary}</p>
            <div className="asst-actions">
              {canUndo(ex) && (
                <button type="button" className="chip sm" onClick={() => handleUndo(ex)}>Undo</button>
              )}
              {firstBoard && (
                <button type="button" className="chip sm" onClick={() => onOpenBoard(firstBoard.id)}>
                  Open {firstBoard.id}
                </button>
              )}
            </div>
            {undoBlocked(ex) && <p className="asst-note">Undo the newer step first</p>}
            <div className="asst-next">
              <div className="asst-ex-title">Next, by you</div>
              <ul>
                {firstMdb && <li>Set the supply on {firstMdb.id}</li>}
                <li>Add loads in each board&apos;s schedule</li>
                <li>Run calculations to size cables and breakers</li>
              </ul>
            </div>
          </div>
        );
      }

      if (ex.status === 'cancelled') {
        return <div className="asst-card"><p className="asst-note">Cancelled.</p></div>;
      }

      const rows = indentedBoards(preview.plan.boards);
      const warns = preview.plan.checks.filter((c) => c.level === 'warn');

      return (
        <div className="asst-card">
          {staleNotice}
          <div className="asst-card-title">Ready to create {count} {noun}</div>
          <div className="asst-tree">
            {rows.map(({ board, depth }) => (
              <div key={board.id} className="asst-tree-row" style={{ paddingLeft: depth * 14 }}>
                <b>{board.id}</b>
                <span className="m">{boardKindName(board.kind)}</span>
              </div>
            ))}
          </div>
          {warns.map((w, i) => (
            <p key={i} className="asst-note">{w.text}</p>
          ))}
          <p className="asst-note">Cable and breaker sizes stay as placeholders.</p>
          <button type="button" className="linkish asst-link" onClick={onOpenBuildHierarchy}>
            Edit names and connections in Build hierarchy
          </button>
          <div className="asst-actions">
            <button type="button" className="chip primary sm" onClick={() => applyBoards(ex, command, preview)}>
              Create {count} {noun}
            </button>
            <button type="button" className="chip sm" onClick={() => markExchange(ex.id, { status: 'cancelled' })}>
              Cancel
            </button>
          </div>
        </div>
      );
    }

    if (preview.kind === 'rename') {
      const count = preview.pairs.length;
      const noun = count === 1 ? 'panel' : 'panels';

      if (ex.status === 'undone') {
        return renderUndoneCard(ex, ex.appliedMessage ?? preview.summary);
      }

      if (ex.status === 'applied') {
        return (
          <div className="asst-card">
            <div className="asst-card-title">Renamed {count} {noun}</div>
            <p className="asst-note">{ex.appliedMessage ?? preview.summary}</p>
            {canUndo(ex) && (
              <div className="asst-actions">
                <button type="button" className="chip sm" onClick={() => handleUndo(ex)}>Undo</button>
              </div>
            )}
            {undoBlocked(ex) && <p className="asst-note">Undo the newer step first</p>}
          </div>
        );
      }

      if (ex.status === 'cancelled') {
        return <div className="asst-card"><p className="asst-note">Cancelled.</p></div>;
      }

      if (ex.status === 'confirm') {
        return (
          <div className="asst-card">
            <p className="asst-note">Step 2 of 2</p>
            <p>Rename {count} {noun}? This can be undone.</p>
            <div className="asst-actions">
              <button
                type="button"
                className="chip primary sm"
                disabled={preview.problems.length > 0 || !preview.next}
                onClick={() => applyRename(ex, command, preview)}
              >
                Rename {count} {noun}
              </button>
              <button type="button" className="chip sm" onClick={() => cancelRename(ex)}>
                Cancel
              </button>
            </div>
          </div>
        );
      }

      const shownPairs = preview.pairs.slice(0, RENAME_PREVIEW_LIMIT);
      const remaining = preview.pairs.length - shownPairs.length;

      return (
        <div className="asst-card">
          {staleNotice}
          <p className="asst-note">Step 1 of 2</p>
          <div className="asst-card-title">Ready to rename {count} {noun}</div>
          <div className="asst-tree">
            {shownPairs.map((p) => (
              <div key={p.from} className="asst-tree-row">
                <b>{p.from} → {p.to}</b>
                {p.level && <span className="m">{p.level}</span>}
              </div>
            ))}
          </div>
          {remaining > 0 && <p className="asst-more">+{remaining} more</p>}
          {preview.skipped > 0 && (
            <p className="asst-note">
              {preview.skipped} {preview.skipped === 1 ? 'panel has' : 'panels have'} no level and{' '}
              {preview.skipped === 1 ? 'keeps its name' : 'keep their names'}.
            </p>
          )}
          {preview.problems.map((p, i) => (
            <p key={i} className="asst-note">{p}</p>
          ))}
          <div className="asst-actions">
            <button
              type="button"
              className="chip primary sm"
              disabled={preview.problems.length > 0 || !preview.next}
              onClick={() => markExchange(ex.id, { status: 'confirm' })}
            >
              Continue
            </button>
            <button type="button" className="chip sm" onClick={() => cancelRename(ex)}>
              Cancel
            </button>
          </div>
        </div>
      );
    }

    if (preview.kind === 'change') {
      if (ex.status === 'undone') {
        return renderUndoneCard(ex, ex.appliedMessage ?? preview.summary);
      }
      if (ex.status === 'applied') {
        return (
          <div className="asst-card">
            <p>{ex.appliedMessage ?? preview.summary}</p>
            {canUndo(ex) && (
              <div className="asst-actions">
                <button type="button" className="chip sm" onClick={() => handleUndo(ex)}>Undo</button>
              </div>
            )}
            {undoBlocked(ex) && <p className="asst-note">Undo the newer step first</p>}
          </div>
        );
      }
      if (ex.status === 'cancelled') {
        return <div className="asst-card"><p className="asst-note">Cancelled.</p></div>;
      }
      if (ex.status === 'confirm') {
        return (
          <div className="asst-card">
            <p className="asst-note">Step 2 of 2</p>
            <p>{preview.confirm}</p>
            <div className="asst-actions">
              <button type="button" className="chip primary sm" onClick={() => applyChange(ex, command, preview)}>
                {preview.verb}
              </button>
              <button type="button" className="chip sm" onClick={() => cancelRename(ex)}>
                Cancel
              </button>
            </div>
          </div>
        );
      }
      return (
        <div className="asst-card">
          {staleNotice}
          <p className="asst-note">Step 1 of 2</p>
          <p>{preview.summary}</p>
          <div className="asst-actions">
            <button type="button" className="chip primary sm" onClick={() => markExchange(ex.id, { status: 'confirm' })}>
              Continue
            </button>
            <button type="button" className="chip sm" onClick={() => cancelRename(ex)}>
              Cancel
            </button>
          </div>
        </div>
      );
    }

    if (preview.kind === 'building' || preview.kind === 'details' || preview.kind === 'edit') {
      if (ex.status === 'undone') {
        return renderUndoneCard(ex, ex.appliedMessage ?? preview.summary);
      }
      if (ex.status === 'applied') {
        return (
          <div className="asst-card">
            <p>{ex.appliedMessage ?? preview.summary}</p>
            {canUndo(ex) && (
              <div className="asst-actions">
                <button type="button" className="chip sm" onClick={() => handleUndo(ex)}>Undo</button>
              </div>
            )}
            {undoBlocked(ex) && <p className="asst-note">Undo the newer step first</p>}
          </div>
        );
      }
      if (ex.status === 'cancelled') {
        return <div className="asst-card"><p className="asst-note">Cancelled.</p></div>;
      }
      return (
        <div className="asst-card">
          {staleNotice}
          <p>{preview.summary}</p>
          <div className="asst-actions">
            <button type="button" className="chip primary sm" onClick={() => applyNextProject(ex, command, preview)}>
              Create
            </button>
            <button type="button" className="chip sm" onClick={() => markExchange(ex.id, { status: 'cancelled' })}>
              Cancel
            </button>
          </div>
        </div>
      );
    }

    if (preview.kind === 'jobFolder') {
      if (alreadyHasFolder) {
        return (
          <div className="asst-card">
            {staleNotice}
            <p className="asst-note">This project already has a job folder.</p>
          </div>
        );
      }
      if (ex.status === 'undone') {
        return renderUndoneCard(ex, ex.appliedMessage ?? preview.summary);
      }
      if (ex.status === 'applied') {
        return (
          <div className="asst-card">
            <p>{ex.appliedMessage ?? preview.summary}</p>
            {canUndo(ex) && (
              <div className="asst-actions">
                <button type="button" className="chip sm" onClick={() => handleUndo(ex)}>Undo</button>
              </div>
            )}
            {undoBlocked(ex) && <p className="asst-note">Undo the newer step first</p>}
          </div>
        );
      }
      if (ex.status === 'cancelled') {
        return <div className="asst-card"><p className="asst-note">Cancelled.</p></div>;
      }
      return (
        <div className="asst-card">
          {staleNotice}
          <p>{preview.summary}</p>
          <div className="asst-actions">
            <button type="button" className="chip primary sm" onClick={() => applyJobFolder(ex, command, preview)}>
              Set up
            </button>
            <button type="button" className="chip sm" onClick={() => markExchange(ex.id, { status: 'cancelled' })}>
              Cancel
            </button>
          </div>
        </div>
      );
    }

    if (preview.kind === 'ask') {
      const tags = command.kind === 'boards' ? extractAskTags(preview.ask) : [];
      return (
        <div className="asst-card">
          {staleNotice}
          <p>{preview.ask}</p>
          {tags.length > 0 && (
            <>
              <div className="asst-chips">
                {tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className="chip sm"
                    onClick={() => submit(`${ex.input} under ${tag}`)}
                  >
                    {tag}
                  </button>
                ))}
              </div>
              <p className="asst-note">Or type the board&apos;s name.</p>
            </>
          )}
        </div>
      );
    }

    return (
      <div className="asst-card">
        {staleNotice}
        <p>{preview.message}</p>
      </div>
    );
  };

  const renderReply = (ex: Exchange) => {
    const { reply } = ex;
    switch (reply.kind) {
      case 'setup':
        return renderSetupReply(ex, reply.command, reply.preview, reply.alreadyHasFolder, reply.updatedNotice);
      case 'no-run':
        return <div className="asst-card"><p className="asst-note">No calculation results yet. Press Run (F5) first.</p></div>;
      case 'answer': {
        const { answer } = reply;
        return (
          <div className="asst-card">
            <div className="asst-card-title">{answer.title}</div>
            {answer.note && <p className="asst-note">{answer.note}</p>}
            {answer.rows.length > 0 && (
              <div className="asst-rows">
                {answer.rows.map((row, idx) =>
                  row.go ? (
                    <button
                      key={`${row.label}-${idx}`}
                      type="button"
                      className="asst-row asst-row-btn"
                      onClick={() => onGo(row.go!)}
                    >
                      <span className="asst-row-label">{row.label}</span>
                      {row.value && <span className="asst-row-val">{row.value}</span>}
                    </button>
                  ) : (
                    <div key={`${row.label}-${idx}`} className="asst-row">
                      <span className="asst-row-label">{row.label}</span>
                      {row.value && <span className="asst-row-val">{row.value}</span>}
                    </div>
                  ),
                )}
              </div>
            )}
            {answer.more > 0 && <p className="asst-more">and {answer.more} more</p>}
          </div>
        );
      }
      case 'goto-opened':
        return <div className="asst-card"><p>Opened {reply.label}</p></div>;
      case 'goto-choices':
        return (
          <div className="asst-card">
            <div className="asst-card-title">Choose where to go</div>
            <div className="asst-rows">
              {reply.choices.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  className="asst-row asst-row-btn"
                  onClick={() => commandMap.get(ch.id)?.run()}
                >
                  <span className="asst-row-label">{ch.label}</span>
                  {ch.hint && <span className="asst-row-val">{ch.hint}</span>}
                </button>
              ))}
            </div>
          </div>
        );
      case 'refused':
        return (
          <div className="asst-card">
            <p>{reply.message}</p>
            {reply.editBoardId && (
              <div className="asst-actions">
                <button type="button" className="chip sm" onClick={() => onEditBoard(reply.editBoardId!)}>
                  Open {reply.editBoardId} properties
                </button>
              </div>
            )}
          </div>
        );
      case 'undone':
        if (ex.status === 'applied') {
          return <div className="asst-card"><p className="asst-note">Redone: {undoneText(reply.message)}.</p></div>;
        }
        return renderUndoneCard(ex, reply.message);
      case 'text':
        return <div className="asst-card"><p>{reply.text}</p></div>;
    }
  };

  return (
    <aside
      className="asst"
      aria-label="Assistant"
      onKeyDown={(e) => {
        if (e.defaultPrevented) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div className="asst-head">
        <div className="asst-head-row">
          <h2 className="asst-title">Assistant</h2>
          <span className="asst-badge">Offline · rules</span>
          <span className="sp" />
          <button type="button" className="asst-close" aria-label="Close assistant" onClick={onClose}>×</button>
        </div>
        <p className="asst-intro">
          Sets up boards, levels, project details and the job folder, and answers questions about this project. Nothing changes until you press Create.
        </p>
      </div>

      <div className="asst-body" ref={bodyRef}>
        {exchanges.length === 0 ? (
          <div className="asst-empty">
            <div className="asst-ex-title">Also at setup</div>
            <div className="asst-ex-list">
              {SETUP_EXAMPLES.map((ex) => (
                <button key={ex} type="button" className="asst-ex" onClick={() => fillExample(ex)}>
                  {ex}
                </button>
              ))}
            </div>
            <div className="asst-ex-title">Try asking</div>
            <div className="asst-ex-list">
              {ASK_EXAMPLES.map((ex) => (
                <button key={ex} type="button" className="asst-ex" onClick={() => fillExample(ex)}>
                  {ex}
                </button>
              ))}
            </div>
          </div>
        ) : (
          exchanges.map((ex) => (
            <div key={ex.id} className="asst-turn">
              <div className="asst-user">{ex.input}</div>
              {renderReply(ex)}
            </div>
          ))
        )}
      </div>

      <form
        className="asst-foot"
        onSubmit={(e) => {
          e.preventDefault();
          submit(draft);
        }}
      >
        <label className="asst-label" htmlFor={inputId}>Setup command or question</label>
        <input
          id={inputId}
          ref={inputRef}
          className="asst-input"
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="e.g. 1 MDB feeding 3 SMDBs"
        />
        <p className="asst-privacy">Runs on this computer. Reads only what you type.</p>
      </form>
    </aside>
  );
}
