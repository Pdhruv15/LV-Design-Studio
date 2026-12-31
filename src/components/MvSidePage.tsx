import { useEffect, useMemo, useRef, useState } from 'react';
import { mvSourceChecks } from '../calc/mvChecks';
import { suggestCubicles, syncPanelsOf } from '../calc/mvSyncPanel';
import type { Project } from '../types';
import { Page } from './ui';
import { substationSchedule } from '../calc/substationSchedule';
import { substationGrid } from '../model/substationGrid';
import { rmuSections } from '../docs/mvRmuSheet';
import HvSupplyCard from './HvSupplyCard';
import MvGridView from './MvGridView';
import MvRmusView from './MvRmusView';
import MvSubstationsView from './MvSubstationsView';
import MvSyncView from './MvSyncView';
import SubstationsCard from './SubstationsCard';
import TransformersTab from './TransformersTab';
import { focusSubstation, mvTree } from '../model/mvTree';
import type { MvRibbonTools, MvSideRibbon } from './mvRibbon';

/** MV side: everything above the LV main boards on one page, next to the SLD, in five tabs: the Substations grid (one
 * row per transformer), the transformers, the RMUs (one table, like the load schedule), the grid supply with the
 * generators (two tables: the MV sources and the MV loops), and the synchronising panel schedule. The LV side stays on
 * the SLD and the load schedules. */
type Tab = 'subs' | 'tx' | 'rmus' | 'grid' | 'sync';

export default function MvSidePage({ project, onChange, onCreate, onStatus, rmu, onRmu, onOpenSchedule, onShowOnSld, focus, onFocus, onSettings, onRibbon }: {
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
  /** The ribbon's MV side tools: the tab on screen and what its row tools can do (undefined when the page goes). */
  onRibbon?: (t: MvSideRibbon | undefined) => void;
}) {
  const [tab, setTab] = useState<Tab>(rmu ? 'rmus' : 'subs');
  useEffect(() => { if (rmu) setTab('rmus'); }, [rmu]);
  useEffect(() => { if (focus) setTab(/^(gen|grid):|^gens$/.test(focus.id) ? 'grid' : 'subs'); }, [focus]);
  const pub = useRef(onRibbon);
  pub.current = onRibbon;
  const publish = useMemo(() => (t: MvRibbonTools | undefined) => pub.current?.(t && { ...t, tab }), [tab]);
  const focusSs = useMemo(() => (focus ? focusSubstation(mvTree(project), focus.id) : undefined), [focus, project]);
  const s = useMemo(() => substationSchedule(project), [project]);
  const units = s.total.transformers;
  const rmus = new Set([...(project.rmus ?? []).map((r) => r.name), ...project.boards.map((b) => b.rmu?.trim()).filter(Boolean)]).size;
  const named = s.rows.filter((r) => r.named).length;
  const syncCount = useMemo(
    () => syncPanelsOf(project).reduce((n, p) => n + (p.cubicles ?? suggestCubicles(project, p)).length, 0),
    [project]
  );
  const tabs: [Tab, string, number?][] = [['subs', 'Substations', named], ['tx', 'Transformers', units], ['rmus', 'RMUs', rmus], ['grid', 'Grid & generators'], ['sync', 'Sync panel', syncCount]];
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
        {tab === 'subs' && <MvSubstationsView project={project} onChange={onChange} onStatus={onStatus} onOpenSchedule={onOpenSchedule} onShowOnSld={onShowOnSld} focus={focusSs} focusKey={focus?.n} onShowAll={() => onFocus?.(undefined)} loop={shownLoop} onSettings={onSettings} onRibbon={publish} />}
        {tab === 'tx' && <TransformersTab project={project} onChange={onChange} onCreate={onCreate} onStatus={onStatus} onOpenSchedule={onOpenSchedule} onShowOnSld={onShowOnSld} onSettings={onSettings} onRibbon={publish} />}
        {tab === 'rmus' && <MvRmusView project={project} onChange={onChange} onStatus={onStatus} onShowOnSld={onShowOnSld} loop={shownLoop} rmu={rmu} onRmu={onRmu} onSettings={onSettings} onRibbon={publish} />}
        {tab === 'grid' && <>
          <MvGridView project={project} onChange={onChange} onStatus={onStatus} onSettings={onSettings} onRibbon={publish} />
          {(project.gridSources?.length ?? 0) > 0 && <HvSupplyCard part="grid-details" project={project} onChange={onChange} />}
          {((project.mvSources?.length ?? 0) > 0 || (!!project.mvLinks?.length && mvSourceChecks(project).length > 0)) && <HvSupplyCard part="source-details" project={project} onChange={onChange} onStatus={onStatus} />}
          <SubstationsCard project={project} onChange={onChange} onStatus={onStatus} />
        </>}
        {tab === 'sync' && <MvSyncView project={project} onChange={onChange} onStatus={onStatus} onSettings={onSettings} onRibbon={publish} />}
      </div>
    </Page>
  );
}
