import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import type { Project } from '../types';
import { Page } from './ui';
import { substationSchedule } from '../calc/substationSchedule';
import { mvFirmKva, mvRatedKva, mvSourcesOf } from '../calc/mvSources';
import { addMvSource } from '../model/hvSupply';
import { fmtFixed as fmt } from '../util/format';
import { substationGrid } from '../model/substationGrid';
import { rmuSections } from '../docs/mvRmuSheet';
import HvSupplyCard from './HvSupplyCard';
import MvRmusView from './MvRmusView';
import MvSubstationsView from './MvSubstationsView';
import SubstationsCard from './SubstationsCard';
import TransformersTab from './TransformersTab';
import MvMenu, { type MvMenuItem } from './MvMenu';
import { mvSourceMenu, useMvDialogs } from './MvEditDialogs';
import { focusSubstation, mvTree } from '../model/mvTree';

const kva = (v?: number) => (v === undefined ? '—' : `${fmt(v, 0)}`);

/** MV side: everything above the LV main boards on one page, next to the SLD, in four tabs: the Substations grid (one
 * row per transformer), the transformers, the RMUs (one table, like the load schedule) and the grid supply with the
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
  // The RMUs tab counts RMUs per loop instead of substations.
  const rmuSecs = useMemo(() => (tab === 'rmus' ? rmuSections(project).sections : []), [tab, project]);
  const loopCount = (id: string) => (tab === 'rmus' ? rmuSecs.find((x) => x.loop?.id === id)?.names.length ?? 0 : grid.substations.filter((x) => x.loopId === id).length);
  const noLoopCount = tab === 'rmus' ? rmuSecs.find((x) => !x.loop)?.names.length ?? 0 : noLoop;
  const chip = (id: string | undefined, label: string) => <button key={id ?? 'all'} type="button" className={`chip${shownLoop === id ? ' on' : ''}`} onClick={() => setLoop(id)}>{label}</button>;
  return (
    <Page title="MV side" intro="Substations, the MV supply, generators, transformers and RMUs. The LV side stays on the SLD and the load schedules.">
      <div className="ls-nav">
        <div className="seg form-tabs" role="tablist" aria-label="MV side">
          {tabs.map(([id, label, n]) => <button key={id} type="button" role="tab" id={`mv-tab-${id}`} aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}{n !== undefined && <> <span className="m">({n})</span></>}</button>)}
        </div>
        {(tab === 'subs' || tab === 'rmus') && <>
          <span className="ls-nav-sep" aria-hidden />
          <div className="ls-panels">
            {chip(undefined, 'All loops')}
            {loops.map((l) => chip(l.id, `${l.name} (${loopCount(l.id)})`))}
            {loops.length > 0 && noLoopCount > 0 && chip('', `No loop (${noLoopCount})`)}
          </div>
        </>}
      </div>
      <div className="mv-main" role="tabpanel" aria-labelledby={`mv-tab-${tab}`}>
        {tab === 'subs' && <MvSubstationsView project={project} onChange={onChange} onStatus={onStatus} onOpenSchedule={onOpenSchedule} onShowOnSld={onShowOnSld} focus={focusSs} focusKey={focus?.n} onShowAll={() => onFocus?.(undefined)} loop={shownLoop} onSettings={onSettings} />}
        {tab === 'tx' && <TransformersTab project={project} onChange={onChange} onCreate={onCreate} onStatus={onStatus} onOpenSchedule={onOpenSchedule} onShowOnSld={onShowOnSld} onSettings={onSettings} />}
        {tab === 'rmus' && <MvRmusView project={project} onChange={onChange} onStatus={onStatus} onShowOnSld={onShowOnSld} loop={shownLoop} rmu={rmu} onRmu={onRmu} onSettings={onSettings} />}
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
