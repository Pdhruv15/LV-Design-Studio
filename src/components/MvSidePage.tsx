import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import type { Project, Rmu } from '../types';
import { Page } from './ui';
import { substationSchedule } from '../calc/substationSchedule';
import { rmuChecks } from '../calc/hvSupply';
import { mvFirmKva, mvRatedKva, mvSourcesOf } from '../calc/mvSources';
import { saveRmu } from '../model/rmuEdit';
import { addMvSource } from '../model/hvSupply';
import { addTransformerOnRmu } from '../model/mvGrow';
import { fmtFixed as fmt } from '../util/format';
import { substationGrid } from '../model/substationGrid';
import HvSupplyCard from './HvSupplyCard';
import RmuEditForm from './RmuEditForm';
import MvSubstationsView from './MvSubstationsView';
import SubstationsCard from './SubstationsCard';
import TransformersTab from './TransformersTab';
import MvMenu, { type MvMenuItem } from './MvMenu';
import { mvSourceMenu, useMvDialogs } from './MvEditDialogs';
import { focusSubstation, mvTree } from '../model/mvTree';

const kva = (v?: number) => (v === undefined ? '—' : `${fmt(v, 0)}`);

/** MV side: everything above the LV main boards on one page, next to the SLD, in four tabs: the Substations grid (one
 * row per transformer), the transformers, the RMUs (the SLD's Edit RMU form in place) and the grid supply with the
 * generators. The LV side stays on the SLD and the load schedules. */
type Tab = 'subs' | 'tx' | 'rmus' | 'grid';

export default function MvSidePage({ project, onChange, onCreate, onStatus, rmu, onRmu, onOpenSchedule, onShowOnSld, focus, onFocus, onSettings }: {
  project: Project;
  onChange: (p: Project) => void;
  onCreate: (next: Project, message: string) => void;
  onStatus: (m: string) => void;
  /** The RMU open in the RMUs tab (kept by the app, so the SLD can open one here). */
  rmu?: string;
  onRmu: (name: string | undefined) => void;
  /** Open a main board's load schedule / show it on the SLD (right-click menus); the menu items are left out without them. */
  onOpenSchedule?: (boardId: string) => void;
  onShowOnSld?: (boardId: string) => void;
  /** The node the left tree picked (`n` tells a second pick of the same node apart): the page shows its tab and marks its substation. */
  focus?: { id: string; n: number };
  onFocus?: (f: { id: string; n: number } | undefined) => void;
  /** Opens Project settings (the form's "Edit form details…"). */
  onSettings?: () => void;
}) {
  const [tab, setTab] = useState<Tab>(rmu ? 'rmus' : 'subs');
  useEffect(() => { if (rmu) setTab('rmus'); }, [rmu]);
  useEffect(() => { if (focus) setTab(/^(gen|grid):|^gens$/.test(focus.id) ? 'grid' : 'subs'); }, [focus]);
  const focusSs = useMemo(() => (focus ? focusSubstation(mvTree(project), focus.id) : undefined), [focus, project]);
  const s = useMemo(() => substationSchedule(project), [project]);
  const units = s.total.transformers;
  const rmus = new Set([...(project.rmus ?? []).map((r) => r.name), ...project.boards.map((b) => b.rmu?.trim()).filter(Boolean)]).size;
  const named = s.rows.filter((r) => r.named).length;
  const tabs: [Tab, string, number?][] = [['subs', 'Substations', named], ['tx', 'Transformers', units], ['rmus', 'RMUs', rmus], ['grid', 'Grid & generators']];
  // Loop buttons of the Substations tab: how many substations each loop holds, and the ones on no loop.
  const loops = project.mvLoops ?? [];
  const grid = useMemo(() => substationGrid(project), [project]);
  const [loop, setLoop] = useState<string>();
  const shownLoop = loop === undefined || loop === '' || loops.some((l) => l.id === loop) ? loop : undefined;
  const noLoop = grid.substations.filter((x) => !x.loopId || !loops.some((l) => l.id === x.loopId)).length;
  const chip = (id: string | undefined, label: string) => <button key={id ?? 'all'} type="button" className={`chip${shownLoop === id ? ' on' : ''}`} onClick={() => setLoop(id)}>{label}</button>;
  return (
    <Page title="MV side" intro="Substations, the MV supply, generators, transformers and RMUs. The LV side stays on the SLD and the load schedules.">
      <div className="ls-nav">
        <div className="seg form-tabs" role="tablist" aria-label="MV side">
          {tabs.map(([id, label, n]) => <button key={id} type="button" role="tab" id={`mv-tab-${id}`} aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}{n !== undefined && <> <span className="m">({n})</span></>}</button>)}
        </div>
        {tab === 'subs' && <>
          <span className="ls-nav-sep" aria-hidden />
          <div className="ls-panels">
            {chip(undefined, 'All loops')}
            {loops.map((l) => chip(l.id, `${l.name} (${grid.substations.filter((x) => x.loopId === l.id).length})`))}
            {loops.length > 0 && noLoop > 0 && chip('', `No loop (${noLoop})`)}
          </div>
        </>}
      </div>
      <div className="mv-main" role="tabpanel" aria-labelledby={`mv-tab-${tab}`}>
        {tab === 'subs' && <MvSubstationsView project={project} onChange={onChange} onStatus={onStatus} onOpenSchedule={onOpenSchedule} onShowOnSld={onShowOnSld} focus={focusSs} focusKey={focus?.n} onShowAll={() => onFocus?.(undefined)} loop={shownLoop} onSettings={onSettings} />}
        {tab === 'tx' && <TransformersTab project={project} onChange={onChange} onCreate={onCreate} onStatus={onStatus} onOpenSchedule={onOpenSchedule} onShowOnSld={onShowOnSld} onSettings={onSettings} />}
        {tab === 'rmus' && <RmuPanel project={project} onChange={onChange} onStatus={onStatus} rmu={rmu} onRmu={onRmu} onShowOnSld={onShowOnSld} />}
        {tab === 'grid' && <>
          <HvSupplyCard part="grid" project={project} onChange={onChange} />
          <GeneratorsRow project={project} onChange={onChange} onStatus={onStatus} />
          <HvSupplyCard part="sources" project={project} onChange={onChange} onStatus={onStatus} />
          <SubstationsCard project={project} onChange={onChange} onStatus={onStatus} />
        </>}
      </div>
    </Page>
  );
}

/** Generator sets on the MV side, one card each, and the sync panel they run on together. */
function GeneratorsRow({ project, onChange, onStatus }: { project: Project; onChange: (p: Project) => void; onStatus: (m: string) => void }) {
  const dialogs = useMvDialogs({ project, onChange, onStatus });
  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: MvMenuItem[] }>();
  const gens = mvSourcesOf(project).filter((s) => s.kind === 'generator');
  const running = gens.filter((g) => !g.off);
  const sets = running.reduce((n, g) => n + (g.units ?? 1), 0);
  return (
    <section className="card">
      <h4>Generators and sync panel</h4>
      {!gens.length ? (
        <p className="m">No generators on the MV side. <button type="button" className="chip" onClick={() => onChange(addMvSource(project, 'generator'))}>Add genset</button></p>
      ) : (
        <div className="mv-tx-cards">
          {gens.map((g) => (
            <article key={g.id} className="mv-tx-card" aria-label={g.name} onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, title: g.name, items: mvSourceMenu(project, g.id, onChange, onStatus, dialogs.open) }); }}
              onDoubleClick={(e: MouseEvent<HTMLElement>) => { if (!(e.target as HTMLElement).closest('select,input,button,label')) dialogs.open({ kind: 'generator', id: g.id }); }}>
              <header><b>{g.name}</b> <span className="m">· section {g.section ?? 'A'}{g.off ? ' · out of service' : ''}</span></header>
              <dl className="mv-tx-stats">
                <dt>Sets</dt><dd>{g.units ?? 1} × {kva(g.kva)} kVA{g.nPlusOne ? ' (N+1)' : ''}</dd>
                <dt>Rated</dt><dd>{kva(mvRatedKva(g))} kVA</dd>
                <dt>Firm</dt><dd>{kva(mvFirmKva(g))} kVA</dd>
                <dt>X″d</dt><dd>{g.xdPct ?? 15} %</dd>
              </dl>
            </article>
          ))}
          <article className="mv-tx-card" aria-label="Sync panel">
            <header><b>Sync panel</b> <span className="m">· {running.length} source{running.length === 1 ? '' : 's'} in service</span></header>
            <dl className="mv-tx-stats">
              <dt>Sets</dt><dd>{sets}</dd>
              <dt>Rated</dt><dd>{kva(running.reduce((t, g) => t + mvRatedKva(g), 0))} kVA</dd>
              <dt>Firm (N−1)</dt><dd>{kva(running.reduce((t, g) => t + mvFirmKva(g), 0))} kVA</dd>
            </dl>
          </article>
        </div>
      )}
      <p className="m">Edit the sets, X″d, N+1 and step-up transformers in MV sources below.</p>
      {menu && <MvMenu x={menu.x} y={menu.y} title={menu.title} items={menu.items} onClose={() => setMenu(undefined)} />}
      {dialogs.node}
    </section>
  );
}

/** Every RMU with its checks; the chosen one opens the Edit RMU form in place. */
function RmuPanel({ project, onChange, onStatus, rmu, onRmu, onShowOnSld }: {
  project: Project; onChange: (p: Project) => void; onStatus: (m: string) => void; rmu?: string; onRmu: (name: string | undefined) => void; onShowOnSld?: (boardId: string) => void;
}) {
  const dialogs = useMvDialogs({ project, onChange, onStatus, onRmuRenamed: onRmu });
  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: MvMenuItem[] }>();
  function rmuMenu(e: MouseEvent<HTMLElement>, name: string) {
    e.preventDefault();
    const feeds = project.boards.find((b) => b.rmu?.trim() === name);
    const add = () => { const r = addTransformerOnRmu(project, name); if (r.project !== project) onChange(r.project); onStatus(r.message); };
    setMenu({ x: e.clientX, y: e.clientY, title: name, items: [
      { label: 'Edit RMU…', onClick: () => dialogs.open({ kind: 'rmu', name }) },
      { label: 'Add transformer', onClick: add },
      ...(feeds && onShowOnSld ? [{ label: 'Show on SLD', onClick: () => onShowOnSld(feeds.id) }] : []),
      'separator',
      { label: 'Delete RMU…', danger: true, disabled: !!feeds, title: feeds ? `${name} feeds ${feeds.id}: it cannot be deleted` : undefined, onClick: () => dialogs.open({ kind: 'delete-rmu', name }) }
    ] });
  }
  const checks = useMemo(() => rmuChecks(project), [project]);
  const names = useMemo(() => [...new Set([...checks.map((c) => c.rmu), ...(project.rmus ?? []).map((r) => r.name)])], [checks, project.rmus]);
  const [error, setError] = useState<string>();
  const open = rmu && names.includes(rmu) ? rmu : undefined;
  function save(from: string, draft: Rmu): string | undefined {
    const r = saveRmu(project, from, draft);
    if (r.problem) { setError(r.problem); return r.problem; }
    setError(undefined);
    if (r.project !== project) {
      onChange(r.project);
      onStatus(r.name !== from ? `Updated RMU ${from} → ${r.name} (undo with ⌘Z)` : `Updated ${r.name} (undo with ⌘Z)`);
      if (r.name !== from) onRmu(r.name);
    }
    return undefined;
  }
  return (
    <aside className="card mv-aside" aria-label="RMUs">
      <h4>RMUs</h4>
      {!names.length && <p className="m">No RMUs yet. Choose New RMU on a transformer card.</p>}
      <ul className="mv-rmu-list">{names.map((n) => {
        const c = checks.find((x) => x.rmu === n);
        const rec = project.rmus?.find((x) => x.name === n);
        const worst = c?.checks.some((k) => k.status === 'bad') ? 'bad' : c?.checks.some((k) => k.status === 'warn') ? 'warn' : c?.checks.length ? 'ok' : 'm';
        return (
          <li key={n} className={n === open ? 'on' : undefined} onContextMenu={(e) => rmuMenu(e, n)} onDoubleClick={() => dialogs.open({ kind: 'rmu', name: n })}>
            <button type="button" className="link" aria-pressed={n === open} onClick={() => onRmu(n === open ? undefined : n)}>{n}</button>
            <span className="m"> {rec?.config ?? ''}{c?.transformers.length ? ` → ${c.transformers.join(', ')}` : ''}</span>
            <span className={worst}> {worst === 'bad' ? '✕' : worst === 'warn' ? '!' : worst === 'ok' ? '✓' : ''}</span>
          </li>
        );
      })}</ul>
      {open && <>
        <RmuEditForm key={open} inline project={project} rmuName={open} onSave={(d) => save(open, d)} onClose={() => onRmu(undefined)} />
        {checks.find((x) => x.rmu === open)?.checks.map((k) => <div key={k.label} className={k.status}>{k.text}</div>)}
      </>}
      {error && !open && <p className="bad" role="alert">{error}</p>}
      {menu && <MvMenu x={menu.x} y={menu.y} title={menu.title} items={menu.items} onClose={() => setMenu(undefined)} />}
      {dialogs.node}
    </aside>
  );
}
