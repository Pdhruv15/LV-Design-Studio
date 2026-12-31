import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { MvSyncCubicleType, MvSyncPanel, Project } from '../types';
import {
  SYNC_BREAKER_A,
  SYNC_BREAKER_KA,
  syncPanel,
  syncPanelsOf,
  type SyncCubicleRow
} from '../calc/mvSyncPanel';
import {
  addCubicle,
  duplicateCubicle,
  moveCubicle,
  moveToSection,
  patchSyncPanel,
  removeCubicle,
  suggestPanels
} from '../model/mvSyncEdit';
import {
  applyMvSyncEdits,
  applySyncSettingsEdits,
  buildMvSyncSheet,
  buildSyncSectionSheet,
  buildSyncSettingsSheet,
  buildSyncSharingSheet,
  DEFAULT_CONTROL_SUPPLY,
  SYNC_STATUS
} from '../docs/mvSyncSheet';
import { fmtFixed as fmt, fmtUpTo } from '../util/format';
import SyncPanelDiagram from '../diagram/SyncPanelDiagram';
import ClassicGrid, { type ClassicGridHandle } from './grid/ClassicGrid';
import MvFormHead from './MvFormHead';
import MvMenu, { type MvMenuItem } from './MvMenu';
import MvSyncDialog from './MvSyncDialog';
import { useMvRibbon, type MvRibbonTools } from './mvRibbon';

const FIXED_TYPES: ReadonlySet<MvSyncCubicleType> = new Set(['bus-section', 'bus-riser']);
const RATED_KVS = [12, 24, 36] as const;
const OPERATIONS: readonly { value: NonNullable<MvSyncPanel['operation']>; label: string }[] = [
  { value: 'island', label: 'Island' },
  { value: 'short-parallel', label: 'Island, short parallel on return' },
  { value: 'continuous', label: 'Continuous parallel' }
];
const CONTROL_SUPPLIES = ['110 V DC', '48 V DC', '24 V DC', '230 V AC'] as const;
const COUNT_WORD: Record<number, string> = {
  1: 'ONE SET',
  2: 'TWO SETS',
  3: 'THREE SETS',
  4: 'FOUR SETS',
  5: 'FIVE SETS',
  6: 'SIX SETS'
};
const ADD_LABEL: Record<'generator' | 'outgoing' | 'bus-vt' | 'spare', string> = {
  generator: 'generator panel',
  outgoing: 'outgoing panel',
  'bus-vt': 'bus VT panel',
  spare: 'spare panel'
};

/** MV side → Sync panel tab: one panel at a time (chips when there are several), section chips when the panel has two
 * bus sections, panel settings bar, the cubicle schedule, totals and notes, load sharing, bus sections and settings, then the single line drawn from the same rows. */
export default function MvSyncView({
  project,
  onChange,
  onStatus,
  onSettings,
  onRibbon
}: {
  project: Project;
  onChange: (p: Project) => void;
  onStatus: (m: string) => void;
  onSettings?: () => void;
  onRibbon?: (t: MvRibbonTools | undefined) => void;
}) {
  const panels = useMemo(() => syncPanelsOf(project), [project]);
  const [panelId, setPanelId] = useState<string>();
  const panel = panels.find((p) => p.id === panelId) ?? panels[0];

  useEffect(() => {
    if (!panel) onRibbon?.(undefined);
  }, [panel, onRibbon]);

  if (!panel) {
    return (
      <div className="md-form">
        <p className="m">No sync panel yet. It appears when a grid source has two or more generator sets: add them in Grid &amp; generators.</p>
      </div>
    );
  }

  return (
    <MvSyncPanelView
      project={project}
      panels={panels}
      panel={panel}
      onSelectPanel={setPanelId}
      onChange={onChange}
      onStatus={onStatus}
      onSettings={onSettings}
      onRibbon={onRibbon}
    />
  );
}

function MvSyncPanelView({
  project,
  panels,
  panel,
  onSelectPanel,
  onChange,
  onStatus,
  onSettings,
  onRibbon
}: {
  project: Project;
  panels: MvSyncPanel[];
  panel: MvSyncPanel;
  onSelectPanel: (id: string) => void;
  onChange: (p: Project) => void;
  onStatus: (m: string) => void;
  onSettings?: () => void;
  onRibbon?: (t: MvRibbonTools | undefined) => void;
}) {
  const [section, setSection] = useState<'A' | 'B' | undefined>();
  const [active, setActive] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<string>();
  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: MvMenuItem[] }>();
  const [shown, setShown] = useState<{ id: string }>();
  const mainGrid = useRef<ClassicGridHandle | null>(null);

  const result = useMemo(() => syncPanel(project, panel), [project, panel]);
  const shownSection = result.sectionsCount === 2 ? section : undefined;
  const sheet = useMemo(() => buildMvSyncSheet(project, result, { section: shownSection }), [project, result, shownSection]);
  const sharingSheet = useMemo(() => buildSyncSharingSheet(result), [result]);
  const sectionSheet = useMemo(() => buildSyncSectionSheet(result), [result]);
  const settingsSheet = useMemo(() => buildSyncSettingsSheet(result), [result]);

  const countA = result.rows.filter((r) => r.cubicle.section === 'A' && !FIXED_TYPES.has(r.cubicle.type)).length;
  const countB = result.rows.filter((r) => r.cubicle.section === 'B' && !FIXED_TYPES.has(r.cubicle.type)).length;

  const rowAt = (y: number | null) => (y === null ? undefined : sheet.rows[y]);
  const cubicleAt = (y: number | null) => {
    const r = rowAt(y);
    return r?.type === 'cubicle' ? r.row : undefined;
  };
  const act = cubicleAt(active);
  const editingRow = editingId ? result.rows.find((r) => r.cubicle.id === editingId) : undefined;

  function patchBar(patch: Partial<Omit<MvSyncPanel, 'id'>>, label: string) {
    const next = patchSyncPanel(project, panel.id, patch);
    if (next !== project) {
      onChange(next);
      onStatus(`Updated ${label} (undo with ⌘Z)`);
    }
  }

  function addPanel(type: 'generator' | 'outgoing' | 'bus-vt' | 'spare') {
    const inShown = act && !FIXED_TYPES.has(act.cubicle.type)
      && (shownSection === undefined || act.cubicle.section === shownSection);
    const targetSec: 'A' | 'B' = shownSection
      ?? (inShown ? (result.sectionsCount === 1 ? 'A' : act.cubicle.section) : (result.sectionsCount === 2 ? 'B' : 'A'));
    const afterId = inShown ? act.cubicle.id : undefined;
    const next = addCubicle(project, panel.id, type, targetSec, afterId);
    if (next !== project) {
      onChange(next);
      onStatus(`Added ${ADD_LABEL[type]} (undo with ⌘Z)`);
    }
  }

  function runSuggest() {
    const isStored = (project.mvSyncPanels ?? []).some((p) => p.id === panel.id && !!p.cubicles);
    const before = result.rows.length;
    const next = suggestPanels(project, panel.id);
    const after = next.mvSyncPanels?.find((p) => p.id === panel.id)?.cubicles?.length ?? before;
    const added = Math.max(0, after - before);
    if (isStored && added === 0) {
      onStatus('All suggested panels are already present');
      return;
    }
    if (next !== project) {
      onChange(next);
      onStatus(added > 0
        ? `Added ${added} suggested panel${added === 1 ? '' : 's'} (undo with ⌘Z)`
        : 'Panel layout saved from suggestion (undo with ⌘Z)');
    }
  }

  function deleteCubicle(r: SyncCubicleRow) {
    if (FIXED_TYPES.has(r.cubicle.type)) return;
    const next = removeCubicle(project, panel.id, r.cubicle.id);
    if (next !== project) {
      onChange(next);
      onStatus(`Removed ${r.no} ${r.name} (undo with ⌘Z)`);
    }
  }

  function insertBelow(r: SyncCubicleRow) {
    const next = addCubicle(project, panel.id, 'spare', r.cubicle.section, r.cubicle.id);
    if (next !== project) {
      onChange(next);
      onStatus(`Added a spare after ${r.no} ${r.name} (undo with ⌘Z)`);
    }
  }

  function duplicateRow(r: SyncCubicleRow) {
    const next = duplicateCubicle(project, panel.id, r.cubicle.id);
    if (next !== project) {
      onChange(next);
      onStatus(`Duplicated ${r.no} ${r.name} (undo with ⌘Z)`);
    }
  }

  function moveRow(r: SyncCubicleRow, dir: 'left' | 'right') {
    const next = moveCubicle(project, panel.id, r.cubicle.id, dir);
    if (next !== project) {
      onChange(next);
      onStatus(`Moved ${r.no} ${r.name} ${dir} (undo with ⌘Z)`);
    }
  }

  function moveRowSection(r: SyncCubicleRow, to: 'A' | 'B') {
    const next = moveToSection(project, panel.id, r.cubicle.id, to);
    if (next !== project) {
      onChange(next);
      onStatus(`Moved ${r.no} ${r.name} to section ${to} (undo with ⌘Z)`);
    }
  }

  async function pasteClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (!mainGrid.current?.cmds.paste(text)) onStatus('Paste: click a cell on the grid first');
    } catch {
      onStatus('Paste: press Ctrl/⌘ V on the grid');
    }
  }

  function open(y: number): boolean {
    const r = cubicleAt(y);
    if (!r) return false;
    setEditingId(r.cubicle.id);
    return true;
  }

  function rowMenu(e: MouseEvent<HTMLElement>) {
    const at = (e.target as HTMLElement).closest<HTMLElement>('[data-cell]')?.dataset.cell?.split(':').map(Number);
    const r = at ? cubicleAt(at[0]) : undefined;
    if (!at || !r) return;
    e.preventDefault();
    mainGrid.current?.cmds.select({ y: at[0], x: at[1] });

    const fixed = FIXED_TYPES.has(r.cubicle.type);
    const sameSec = result.rows.filter((x) => x.cubicle.section === r.cubicle.section && !FIXED_TYPES.has(x.cubicle.type));
    const posInSec = sameSec.findIndex((x) => x.cubicle.id === r.cubicle.id);
    const canLeft = !fixed && posInSec > 0;
    const canRight = !fixed && posInSec >= 0 && posInSec < sameSec.length - 1;
    const otherSec: 'A' | 'B' = r.cubicle.section === 'A' ? 'B' : 'A';
    const canMoveSec = !fixed && result.sectionsCount === 2;

    const items: MvMenuItem[] = [
      { label: 'Edit panel…', onClick: () => setEditingId(r.cubicle.id) },
      {
        label: 'Insert panel below',
        disabled: fixed,
        title: fixed ? 'Insert it from a row of section A or B' : 'Adds a spare after this row',
        onClick: () => insertBelow(r)
      },
      {
        label: 'Duplicate',
        disabled: fixed,
        title: fixed ? `${r.name} cannot be duplicated` : undefined,
        onClick: () => duplicateRow(r)
      },
      {
        label: 'Move left',
        disabled: !canLeft,
        title: fixed ? `${r.name} cannot be moved` : !canLeft ? 'Already first in its section' : undefined,
        onClick: () => moveRow(r, 'left')
      },
      {
        label: 'Move right',
        disabled: !canRight,
        title: fixed ? `${r.name} cannot be moved` : !canRight ? 'Already last in its section' : undefined,
        onClick: () => moveRow(r, 'right')
      },
      {
        label: `Move to section ${otherSec}`,
        disabled: !canMoveSec,
        title: result.sectionsCount < 2
          ? 'This panel has only one bus section'
          : fixed
            ? `${r.name} sits between the two sections`
            : undefined,
        onClick: () => moveRowSection(r, otherSec)
      },
      'separator',
      { label: 'Copy', shortcut: '⌘C', onClick: () => { if (!mainGrid.current?.cmds.copy()) onStatus('Copy: select cells first'); } },
      { label: 'Paste', shortcut: '⌘V', onClick: () => void pasteClipboard() },
      { label: 'Fill down', shortcut: '⌘D', onClick: () => mainGrid.current?.cmds.fillDown() },
      'separator',
      {
        label: 'Show on diagram',
        disabled: r.cubicle.type === 'bus-riser',
        title: r.cubicle.type === 'bus-riser' ? 'The bus riser is not drawn on the single line' : 'Frames this panel on the single line below',
        onClick: () => setShown({ id: r.cubicle.id })
      },
      'separator',
      {
        label: 'Remove panel',
        danger: true,
        disabled: fixed,
        title: fixed ? `${r.name} cannot be deleted: change Bus sections to 1 to remove it` : undefined,
        onClick: () => deleteCubicle(r)
      }
    ];
    setMenu({ x: e.clientX, y: e.clientY, title: `${r.no} · ${r.name}`, items });
  }

  useMvRibbon(onRibbon, {
    row: act ? `${act.no} · ${act.name}` : undefined,
    rowBlock: act && FIXED_TYPES.has(act.cubicle.type) ? `${act.name} cannot be deleted` : undefined,
    add: {
      label: 'Add panel',
      title: 'Add a cubicle — the arrow beside it for generator, outgoing, bus VT or spare',
      menu: [
        { label: 'Generator panel', title: 'Add a generator incomer cubicle', kind: 'generator' },
        { label: 'Outgoing panel', title: 'Add an outgoing feeder cubicle', kind: 'outgoing' },
        { label: 'Bus VT panel', title: 'Add a bus VT cubicle', kind: 'bus-vt' },
        { label: 'Spare', title: 'Add a spare cubicle', kind: 'spare' }
      ]
    }
  }, {
    onAdd: (k) => addPanel(k === 'generator' || k === 'outgoing' || k === 'bus-vt' || k === 'spare' ? k : 'spare'),
    onFillDown: () => mainGrid.current?.cmds.fillDown(),
    onEditRow: () => { if (act) setEditingId(act.cubicle.id); },
    onDeleteRow: () => { if (act && !FIXED_TYPES.has(act.cubicle.type)) deleteCubicle(act); },
    onCopy: () => { if (!mainGrid.current?.cmds.copy()) onStatus('Copy: select cells first'); },
    onPaste: () => void pasteClipboard()
  });

  const renderMainCell = (y: number, x: number, value: string) => {
    const r = sheet.rows[y];
    if ((r?.type === 'subtotal' || r?.type === 'total') && value !== '') return <b style={{ color: 'var(--tx)' }}>{value}</b>;
    if (r?.type !== 'cubicle' || x !== SYNC_STATUS || value === '') return undefined;
    if (r.severity === 'none') return undefined;
    const tip = r.row.checks.map((c) => `${c.label}: ${c.text}`).join(' · ');
    return <span className={r.severity} title={tip || undefined}>{value}</span>;
  };

  const rowAction = (y: number) => {
    const r = cubicleAt(y);
    if (!r || FIXED_TYPES.has(r.cubicle.type)) return null;
    return (
      <button
        type="button"
        className="icon-btn"
        aria-label={`Delete ${r.no} ${r.name}`}
        title={`Delete ${r.no} ${r.name}`}
        onClick={() => deleteCubicle(r)}
      >
        <Trash2 size={14} />
      </button>
    );
  };

  const renderSharingCell = (y: number, x: number, value: string) => {
    const r = sharingSheet.rows[y];
    if (!r || (x !== 5 && x !== 6)) return undefined;
    if (x === 5 && r.status !== 'bad' && r.status !== 'warn') return undefined;
    const cls = r.status === 'info' ? 'm' : r.status;
    return <span className={cls}>{r.status === 'ok' ? `✓ ${value}` : value}</span>;
  };

  const renderSectionCell = (y: number, x: number, value: string) => {
    const r = sectionSheet?.rows[y];
    if (!r || (x !== 4 && x !== 7)) return undefined;
    if (x === 4 && r.status !== 'bad') return undefined;
    const cls = r.status === 'info' ? 'm' : r.status;
    return <span className={cls}>{r.status === 'ok' ? `✓ ${value}` : value}</span>;
  };

  // Footer loading row: all active sets except standby sets.
  const allActive = result.sharing.length ? result.sharing[result.sharing.length - 1].sets : [];
  const standbyCount = allActive.filter((s) => s.standby).length;
  const dutyCount = standbyCount > 0 ? Math.max(1, allActive.length - standbyCount) : allActive.length;
  const loadingRow = result.sharing.find((r) => r.running === dutyCount) ?? result.sharing[result.sharing.length - 1];
  const loadingLabel = loadingRow ? `LOADING, ${COUNT_WORD[loadingRow.running] ?? `${loadingRow.running} SETS`}` : 'LOADING';
  const loadingBasis = loadingRow && loadingRow.capacityKw > 0 && loadingRow.capacityKva > 0
    && (loadingRow.loadKva / loadingRow.capacityKva) > (loadingRow.loadKw / loadingRow.capacityKw) + 1e-9
    ? 'kVA'
    : 'kW';
  const loadingText = loadingRow?.loadingPct !== undefined ? `${fmt(loadingRow.loadingPct, 1)} % of ${loadingBasis}` : '—';
  const busFaultText = `${result.busFaultKa !== undefined ? `${fmt(result.busFaultKa, 1)} kA` : '—'} of ${fmtUpTo(result.withstandKa, 1)} kA`;

  const opLabel = OPERATIONS.find((o) => o.value === result.operation)?.label ?? result.operation;
  const customControl = panel.controlSupply && !(CONTROL_SUPPLIES as readonly string[]).includes(panel.controlSupply);
  const customBusbar = panel.busbarA !== undefined && !(SYNC_BREAKER_A as readonly number[]).includes(panel.busbarA);
  const customWithstand = panel.withstandKa !== undefined && !(SYNC_BREAKER_KA as readonly number[]).includes(panel.withstandKa);
  const customRatedKv = panel.ratedKv !== undefined && !(RATED_KVS as readonly number[]).includes(panel.ratedKv);

  return (
    <div className="md-form">
      {(panels.length > 1 || result.sectionsCount === 2) && (
        <div className="ls-nav">
          {panels.length > 1 && (
            <div className="ls-panels">
              {panels.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`chip${p.id === panel.id ? ' on' : ''}`}
                  onClick={() => { onSelectPanel(p.id); setSection(undefined); setActive(null); }}
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}
          {panels.length > 1 && result.sectionsCount === 2 && <span className="ls-nav-sep" aria-hidden />}
          {result.sectionsCount === 2 && (
            <div className="ls-panels">
              <button type="button" className={`chip${shownSection === undefined ? ' on' : ''}`} onClick={() => { setSection(undefined); setActive(null); }}>Whole panel</button>
              <button type="button" className={`chip${shownSection === 'A' ? ' on' : ''}`} onClick={() => { setSection('A'); setActive(null); }}>Section A ({countA})</button>
              <button type="button" className={`chip${shownSection === 'B' ? ' on' : ''}`} onClick={() => { setSection('B'); setActive(null); }}>Section B ({countB})</button>
            </div>
          )}
        </div>
      )}

      <MvFormHead project={project} form={sheet.form} />

      <div className="ls-head">
        <label>
          Rated voltage
          <select
            aria-label="Rated voltage"
            value={panel.ratedKv === undefined ? '' : String(panel.ratedKv)}
            onChange={(e) => patchBar({ ratedKv: e.target.value ? Number(e.target.value) : undefined }, 'rated voltage')}
          >
            <option value="">{panel.ratedKv === undefined ? (result.ratedKv ? `${result.ratedKv} kV (suggested)` : 'Suggested') : 'Suggested'}</option>
            {customRatedKv && <option value={String(panel.ratedKv)}>{panel.ratedKv} kV</option>}
            {RATED_KVS.map((kv) => <option key={kv} value={String(kv)}>{kv} kV</option>)}
          </select>
        </label>

        <label>
          Busbar
          <select
            aria-label="Busbar"
            value={result.busbarSuggested ? '' : String(panel.busbarA)}
            onChange={(e) => patchBar({ busbarA: e.target.value ? Number(e.target.value) : undefined }, 'busbar rating')}
          >
            <option value="">{result.busbarSuggested ? `${result.busbarA} A (suggested)` : 'Suggested'}</option>
            {customBusbar && <option value={String(panel.busbarA)}>{panel.busbarA} A</option>}
            {SYNC_BREAKER_A.map((a) => <option key={a} value={String(a)}>{a} A</option>)}
          </select>
        </label>

        <label>
          Bus sections
          <select
            aria-label="Bus sections"
            value={panel.sections === undefined ? '' : String(panel.sections)}
            onChange={(e) => {
              const v = e.target.value ? (Number(e.target.value) as 1 | 2) : undefined;
              if (v === 1) setSection(undefined);
              patchBar({ sections: v }, 'bus sections');
            }}
          >
            <option value="">{panel.sections === undefined ? `${result.sectionsCount} (suggested)` : 'Suggested'}</option>
            <option value="1">1</option>
            <option value="2">2</option>
          </select>
        </label>

        {result.sectionsCount === 2 && (
          <label>
            Bus section breaker
            <select
              aria-label="Bus section breaker"
              value={panel.busSectionOpen === undefined ? '' : panel.busSectionOpen ? 'open' : 'closed'}
              onChange={(e) => patchBar(
                { busSectionOpen: e.target.value === '' ? undefined : e.target.value === 'open' },
                'bus section breaker'
              )}
            >
              <option value="">{panel.busSectionOpen === undefined ? 'Normally closed (suggested)' : 'Suggested'}</option>
              <option value="closed">Normally closed</option>
              <option value="open">Normally open</option>
            </select>
          </label>
        )}

        <label>
          Withstand
          <select
            aria-label="Withstand"
            value={result.withstandSuggested ? '' : String(panel.withstandKa)}
            onChange={(e) => patchBar({ withstandKa: e.target.value ? Number(e.target.value) : undefined }, 'withstand rating')}
          >
            <option value="">{result.withstandSuggested ? `${fmtUpTo(result.withstandKa, 1)} kA ${fmtUpTo(result.withstandS, 1)} s (suggested)` : 'Suggested'}</option>
            {customWithstand && <option value={String(panel.withstandKa)}>{fmtUpTo(panel.withstandKa, 1)} kA {fmtUpTo(result.withstandS, 1)} s</option>}
            {SYNC_BREAKER_KA.map((ka) => (
              <option key={ka} value={String(ka)}>{fmtUpTo(ka, 1)} kA {fmtUpTo(result.withstandS, 1)} s</option>
            ))}
          </select>
        </label>

        <label>
          Operation
          <select
            aria-label="Operation"
            value={panel.operation === undefined ? '' : panel.operation}
            onChange={(e) => patchBar(
              { operation: e.target.value ? (e.target.value as NonNullable<MvSyncPanel['operation']>) : undefined },
              'operating mode'
            )}
          >
            <option value="">{panel.operation === undefined ? `${opLabel} (suggested)` : 'Suggested'}</option>
            {OPERATIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>

        <label>
          Control supply
          <select
            aria-label="Control supply"
            value={!panel.controlSupply ? '' : panel.controlSupply}
            onChange={(e) => patchBar({ controlSupply: e.target.value || undefined }, 'control supply')}
          >
            <option value="">{!panel.controlSupply ? `${DEFAULT_CONTROL_SUPPLY} (suggested)` : 'Suggested'}</option>
            {customControl && <option value={panel.controlSupply}>{panel.controlSupply}</option>}
            {CONTROL_SUPPLIES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
      </div>

      <div className="ls-actions">
        <span className="seg">
          <button type="button" onClick={() => addPanel('generator')}><Plus size={14} /> Generator panel</button>
          <button type="button" onClick={() => addPanel('outgoing')}><Plus size={14} /> Outgoing panel</button>
          <button type="button" onClick={() => addPanel('bus-vt')}><Plus size={14} /> Bus VT panel</button>
          <button type="button" onClick={() => addPanel('spare')}><Plus size={14} /> Spare</button>
        </span>
        <span className="ls-sep" />
        <button type="button" className="chip" onClick={runSuggest}>Suggest panels</button>
      </div>

      <div onContextMenu={rowMenu}>
        <ClassicGrid
          className="gx-sync"
          model={sheet}
          handle={mainGrid}
          rowAction={rowAction}
          renderCell={renderMainCell}
          onCellOpen={open}
          onActive={(y) => setActive((q) => (q === y ? q : y))}
          onStatus={onStatus}
          onEdits={(edits) => {
            const r = applyMvSyncEdits(project, panel.id, sheet, edits);
            if (r.project !== project) {
              onChange(r.project);
              if (r.messages.length) onStatus(r.messages[r.messages.length - 1]);
            }
            return { changed: r.project !== project, rejected: r.rejected };
          }}
        />
      </div>

      <div className="md-foot">
        <div className="md-demand">
          <span>INSTALLED: <b>{fmt(result.totals.installedKva, 0)} kVA / {fmt(result.totals.installedKw, 0)} kW</b></span>
          <span>FIRM (ONE SET OUT): <b>{fmt(result.totals.firmKva, 0)} kVA / {fmt(result.totals.firmKw, 0)} kW</b></span>
          <span>DEMAND: <b>{fmt(result.totals.demandKva, 0)} kVA / {fmt(result.totals.demandKw, 0)} kW</b></span>
          <span>{loadingLabel}: <b className={loadingRow?.status === 'bad' || loadingRow?.status === 'warn' ? loadingRow.status : undefined}>{loadingText}</b></span>
          <span>BUS FAULT: <b className={result.withstandCheck.status === 'bad' ? 'bad' : undefined}>{busFaultText}</b></span>
          {onSettings && <button type="button" className="chip" onClick={onSettings}>Edit form details…</button>}
        </div>
        {result.notes.map((n) => <p key={n} className="m" style={{ margin: '4px 0 0' }}>{n}</p>)}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0 24px', alignItems: 'flex-start' }}>
      <div>
      <div style={{ marginTop: 10 }}>
        <p style={{ margin: '0 0 6px', fontWeight: 700 }}>Load sharing and starting</p>
        <ClassicGrid
          model={sharingSheet}
          renderCell={renderSharingCell}
          onStatus={onStatus}
          onEdits={() => ({ changed: false, rejected: [] })}
        />
      </div>

      {sectionSheet && (
        <div style={{ marginTop: 10 }}>
          <p style={{ margin: '0 0 6px', fontWeight: 700 }}>Bus sections</p>
          <ClassicGrid
            model={sectionSheet}
            renderCell={renderSectionCell}
            onStatus={onStatus}
            onEdits={() => ({ changed: false, rejected: [] })}
          />
        </div>
      )}

      </div>
      <div style={{ marginTop: 10 }}>
        <p style={{ margin: '0 0 6px', fontWeight: 700 }}>Settings</p>
        <ClassicGrid
          model={settingsSheet}
          onStatus={onStatus}
          onEdits={(edits) => {
            const r = applySyncSettingsEdits(project, panel.id, settingsSheet, edits);
            if (r.project !== project) {
              onChange(r.project);
              if (r.messages.length) onStatus(r.messages[r.messages.length - 1]);
            }
            return { changed: r.project !== project, rejected: r.rejected };
          }}
        />
      </div>

      </div>

      <div style={{ marginTop: 14 }}>
        <p style={{ margin: '0 0 6px', fontWeight: 700 }}>Single line of the panel</p>
        <SyncPanelDiagram project={project} result={result} shown={shown} />
      </div>

      {menu && <MvMenu x={menu.x} y={menu.y} title={menu.title} items={menu.items} onClose={() => setMenu(undefined)} />}
      {editingRow && (
        <MvSyncDialog
          project={project}
          panelId={panel.id}
          result={result}
          row={editingRow}
          onClose={() => setEditingId(undefined)}
          onSave={(next, message) => {
            if (next !== project) {
              onChange(next);
              onStatus(message);
            }
            setEditingId(undefined);
          }}
        />
      )}
    </div>
  );
}
