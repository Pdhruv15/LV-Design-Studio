import { useState } from 'react';
import { ChevronDown, ChevronRight, X } from 'lucide-react';
import { ask } from '../ConfirmDialog';
import { CheckedNum } from '../ui';
import type { LaPanel, LaResult, LoadAssessment } from '../../calc/loadAssessment';
import { addPanel, lvStage, placePart, removePanel, setLineRemark, setMain, setPanel, setParts, setStandbyA, suggestAgain, type LvLine, type LvPart, type LvState, type LvSubstation } from '../../calc/laPanels';
import { LA_LV } from '../../calc/laTags';
import { LaCompareTable } from './LaPanelsDialog';
import type { Project } from '../../types';
import { STANDARD_BREAKER_A } from '../../calc/sizing';

const f0 = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 0 });
const f1 = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct = (v: number) => `${Math.round(v * 100)} %`;
const cls = (s: LvState) => (s === 'ok' ? '' : ` ${s}`);
const RATINGS = STANDARD_BREAKER_A.filter((a) => a >= 63);

function Text({ value, label, onSet }: { value: string; label: string; onSet: (v: string) => void }) {
  return <input className="bi-text" aria-label={label} defaultValue={value} key={value} onBlur={(e) => e.target.value !== value && onSet(e.target.value.trim())} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />;
}
/** An incomer rating: the app's own, or one picked (then marked as an override, with the way back in the list). */
function Rating({ value, override, label, onSet }: { value?: number; override: boolean; label: string; onSet: (v: number | undefined) => void }) {
  const list = value && !RATINGS.includes(value) ? [...RATINGS, value].sort((a, b) => a - b) : RATINGS;
  return (
    <select className="bi-sel" aria-label={label} value={value ?? ''} onChange={(e) => onSet(+e.target.value || undefined)}>
      {override ? <option value="">Automatic</option> : value === undefined && <option value="">—</option>}
      {list.map((a) => <option key={a} value={a}>{f0(a)}</option>)}
    </select>
  );
}

/** Stage 4 of the supply chain: the LV panels of each substation, then the load lines placed on them. The app fills a
 * first suggestion; every cell that can be typed or picked starts from what is shown. */
export function LoadPanelsTab({ a, r, onChange, onAddPanels, project }: { a: LoadAssessment; r: LaResult; onChange: (a: LoadAssessment) => void; onAddPanels?: () => void; project?: Project }) {
  // Opening and closing rows is a view only: totals and warnings stay on the closed row.
  const [shut, setShut] = useState<ReadonlySet<string>>(new Set());
  const [shutLines, setShutLines] = useState<ReadonlySet<string>>(new Set());
  const x = lvStage(a, r);
  if (!x) return <p className="lg-hint">No substation to put panels in yet: enter the load, pick the transformers, then the number of substations on the Substations tab.</p>;

  const detailed = !!project?.boards.some((b) => b.laDetailed);
  const flip = (set: ReadonlySet<string>, k: string) => { const n = new Set(set); if (!n.delete(k)) n.add(k); return n; };
  const arrow = (open: boolean, what: string, onClick: () => void) => (
    <button className="lv-tw" aria-expanded={open} aria-label={`${open ? 'Close' : 'Open'} ${what}`} onClick={onClick}>{open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}</button>
  );
  const twist = (k: string) => arrow(!shut.has(k), k, () => setShut(flip(shut, k)));
  const subRefs = x.subs.map((s) => s.ref), mainRefs = x.mains.map((m) => m.id);
  const show = (closed: string[], lines: boolean) => { setShut(new Set(closed)); setShutLines(new Set(lines ? [] : subRefs)); };
  const again = async () => {
    if (!x.suggested && !(await ask('Put the app’s suggestion back? The panels and places you changed are replaced. The names and incomers of the main boards and the remarks stay.'))) return;
    onChange(suggestAgain(a));
  };
  const remove = async (id: string, lines: number) => {
    if (lines && !(await ask(`Remove ${id}? Its ${lines} load line${lines === 1 ? ' has' : 's have'} to be placed on another panel.`))) return;
    onChange(removePanel(a, x, id));
  };
  const about = (s: LvSubstation) => `${s.name ? `${s.name} · ` : ''}${s.duty} duty${s.standby ? ' + 1 standby' : ''} × ${f0(x.txKva)} kVA`;

  const panelRows = x.subs.flatMap((s, ss) => {
    const rows = [
      <tr key={s.ref} className="lg-gv">
        <td className="l">{twist(s.ref)}{s.ref}</td><td className="l" colSpan={3}>{about(s)}</td><td>{s.lineCount}</td><td>{f1(s.diversifiedKva)}</td><td>{f1(s.designKva)}</td><td /><td /><td />
        <td>{f1(s.essentialKva)}</td><td className={s.loading > 1.0005 ? 'bad' : s.loading >= 0.95 ? 'warn' : undefined}>{pct(s.loading)}</td><td className={`l ${s.state === 'ok' ? 'ok' : s.state}`}>{s.note}</td><td />
      </tr>
    ];
    if (shut.has(s.ref)) return rows;
    for (const m of s.mains) {
      rows.push(
        <tr key={m.id} className="lv-main">
          <td className="l lv-1">{twist(m.id)}{m.id}</td><td><Text value={m.name} label={`Name of ${m.id}`} onSet={(v) => onChange(setMain(a, m.id, { name: v }))} /></td><td className="l c">MDB</td><td className="l c">{m.tx}</td>
          <td className="c">{m.lines}</td><td className="c">{f1(m.diversifiedKva)}</td><td className="c">{f1(m.designKva)}</td><td className="c">{f0(m.designA)}</td>
          <td className={m.override ? 'ovr' : undefined}><Rating value={m.incomer} override={m.override} label={`Incomer of ${m.id}`} onSet={(v) => onChange(setMain(a, m.id, { incomerA: v }))} /></td>
          <td className="c">{m.busbarA ? f0(m.busbarA) : '—'}</td><td className="c">{f1(m.essentialKva)}</td>
          <td className={`c ${m.loading > 1.0005 ? 'bad' : m.loading >= 0.95 ? 'warn' : 'ok'}`}>{pct(m.loading)}</td><td className={`l c${cls(m.state)}`}>{m.note}</td><td className="c" />
        </tr>
      );
      if (shut.has(m.id)) continue;
      for (const p of m.panels) rows.push(
        <tr key={p.id}>
          <td className="l c lv-2">{p.id}</td><td><Text value={p.name} label={`Name of ${p.id}`} onSet={(v) => v && onChange(setPanel(a, x, p.id, { name: v }))} /></td>
          <td><select className="bi-sel" aria-label={`Type of ${p.id}`} value={p.kind} onChange={(e) => onChange(setPanel(a, x, p.id, { kind: e.target.value as LaPanel['kind'] }))}><option value="lv">LV panel</option><option value="essential">ESMDB</option></select></td>
          <td><select className="bi-sel" aria-label={`${p.id} fed from`} value={p.main} onChange={(e) => onChange(setPanel(a, x, p.id, { main: e.target.value }))}>{mainRefs.map((id) => <option key={id} value={id}>{id}</option>)}</select></td>
          <td className="c">{p.lines}</td><td className="c">{f1(p.diversifiedKva)}</td><td className="c">{f1(p.designKva)}</td><td className="c">{f0(p.designA)}</td>
          <td className={p.override ? 'ovr' : undefined}><Rating value={p.incomer} override={p.override} label={`Incomer of ${p.id}`} onSet={(v) => onChange(setPanel(a, x, p.id, { incomerA: v }))} /></td>
          <td className="c">{p.busbarA ? f0(p.busbarA) : '—'}</td><td className="c">{f1(p.essentialKva)}</td>
          <td className={`c${cls(p.state)}`}>{p.incomer ? pct(p.loading) : '—'}</td><td className={`l c${cls(p.state)}`}>{p.note}</td>
          <td className="c"><button className="lv-x" aria-label={`Remove ${p.id}`} title={`Remove ${p.id}`} onClick={() => void remove(p.id, p.lines)}><X size={12} aria-hidden /></button></td>
        </tr>
      );
    }
    if (s.standby) rows.push(
      <tr key={s.standby.id}>
        <td className="l c lv-1"><span className="lv-tw" /><b>{s.standby.id}</b></td><td className="l c">Standby incomer</td><td className="l c">Breaker{s.duty > 1 ? 's' : ''}</td><td className="l c">{s.standby.id}</td>
        <td className="c" /><td className="c" /><td className="c" /><td className="c" />
        <td className={s.standby.override ? 'ovr' : undefined}><Rating value={s.standby.ratingA} override={s.standby.override} label={`Breakers of ${s.standby.id}`} onSet={(v) => onChange(setStandbyA(a, ss, v))} /></td>
        <td className="c" /><td className="c" /><td className="c" /><td className="l c">{s.duty > 1 ? `to ${s.mains.map((m) => m.id.replace(/^.*\d/, '')).join(' or ')}, open` : 'normally open'}</td><td className="c" />
      </tr>
    );
    return rows;
  });

  const pick = (l: LvLine, p: LvPart, which: 'normal' | 'essential') => {
    const kva = which === 'normal' ? p.normalKva : p.essentialKva, on = p[which];
    if (!kva) return <td className="c" />;
    const list = x.panels.filter((q) => q.ss === l.ss && q.kind === (which === 'normal' ? 'lv' : 'essential'));
    return (
      <td className={on ? undefined : 'lv-open'}>
        <select className="bi-sel" aria-label={`Panel for the ${which} part of line ${p.ref}`} value={on ?? ''} onChange={(e) => onChange(placePart(a, x, p, which, e.target.value))}>
          <option value="">— pick a panel</option>{list.map((q) => <option key={q.id} value={q.id}>{q.id}</option>)}
        </select>
      </td>
    );
  };
  const open = (v: number) => (v < 0.05 ? '✓' : `${f1(v)} open`);
  const lineRows = x.subs.flatMap((s) => [
    <tr key={s.ref} className="lg-gv">
      <td className="l" colSpan={4}>{arrow(!shutLines.has(s.ref), `the lines of ${s.ref}`, () => setShutLines(flip(shutLines, s.ref)))}{s.ref}{s.name ? ` ${s.name}` : ''} · {s.lineCount} line{s.lineCount === 1 ? '' : 's'}</td>
      <td>{f1(s.diversifiedKva)}</td><td>{f1(s.normalKva)}</td><td /><td>{f1(s.essentialKva)}</td><td /><td className={s.openKva < 0.05 ? 'ok' : 'warn'}>{open(s.openKva)}</td><td />
    </tr>,
    ...(shutLines.has(s.ref) ? [] : s.lines.flatMap((l) => l.parts.map((p) => (
      <tr key={`${l.id}:${p.index}`}>
        <td className="c">{p.ref}</td><td className="l c">{l.ref} · {l.name}</td><td className="c">{p.index ? '' : +l.sharePct.toFixed(1)}</td>
        {p.index ? <td className="c" /> : <td><CheckedNum value={l.parts.length} shown={String(l.parts.length)} label={`Parts of line ${l.no}`} rule={{ min: 1, max: 26 }} onSet={(v) => onChange(setParts(a, x, l.id, v))} /></td>}
        <td className="c">{f1(p.diversifiedKva)}</td><td className="c">{p.normalKva ? f1(p.normalKva) : '—'}</td>{pick(l, p, 'normal')}
        <td className="c">{p.essentialKva ? f1(p.essentialKva) : '—'}</td>{pick(l, p, 'essential')}
        <td className={`c ${p.openKva < 0.05 ? 'ok' : 'warn'}`}>{p.openKva < 0.05 ? '✓' : 'not placed'}</td>
        {p.index ? <td className="c" /> : <td><Text value={l.remarks} label={`Remarks on line ${l.no}`} onSet={(v) => onChange(setLineRemark(a, l.id, v))} /></td>}
      </tr>
    ))))
  ]);
  const col = (ws: number[]) => <colgroup>{ws.map((w, i) => <col key={i} style={w ? { width: w } : undefined} />)}</colgroup>;
  const head = (xs: string[]) => <thead><tr>{xs.map((h, i) => <th key={i} aria-label={h ? undefined : 'Remove'}>{h}</th>)}</tr></thead>;

  return (
    <div>
      <div className="lv-h">Panels <span className="m">substation → main LV panel, a section per transformer → LV panels</span>
        <span className="lv-show">Show
          <button className="chip" onClick={() => show(subRefs, false)}>Substations</button><button className="chip" onClick={() => show(mainRefs, false)}>Main boards</button><button className="chip" onClick={() => show([], true)}>All panels</button></span>
        {onAddPanels && <button className="chip primary" onClick={onAddPanels}>Add panels to the SLD…</button>}
      </div>
      <table className="lg-table lg-sum lg-cells">
        {col([102, 0, 104, 106, 40, 74, 64, 62, 86, 58, 64, 60, 146, 22])}
        {head(['Ref', 'Name', 'Type', 'Fed from', 'Load lines', 'Diversified kVA', 'Design kVA', 'Design current A', 'Incomer A', 'Busbar A', 'Essential kVA', 'Loading', 'Check', ''])}
        <tbody>
          {panelRows}
          <tr className="lg-gv"><td className="l">Σ</td><td className="l" colSpan={3}>Site</td><td>{x.subs.reduce((s, y) => s + y.lineCount, 0)}</td><td>{f1(x.diversifiedKva)}</td><td>{f1(x.designKva)}</td><td /><td /><td /><td>{f1(x.essentialKva)}</td><td />
            <td className={`l ${x.matches ? 'ok' : 'warn'}`}>{x.matches ? '✓ = site max. demand' : `site is ${f1(x.ss.mdKva)} kVA`}</td><td /></tr>
        </tbody>
      </table>
      <div className="bi-actions" style={{ margin: '6px 0 0' }}><button className="chip" onClick={() => onChange(addPanel(a, x).a)}>+ Add panel</button><button className="chip" disabled={detailed} title={detailed ? 'A panel is in detailed design on the SLD: a new suggestion could put its load on another panel too' : undefined} onClick={() => void again()}>Suggest again</button></div>
      <p className="lg-hint">Design kVA: an LV panel is the sum of its lines; main boards, substations and the site add the diversity between groups ({(a.supply.coincidence || 1).toFixed(2)}) and spare ({+(a.supply.sparePct || 0).toFixed(1)} %). An LV panel’s incomer is loaded to 85 % at most. LV bus fault level {f1(x.faultKa)} kA, board rating {+x.ss.boardKa.toFixed(1)} kA (from Substations).</p>
      {project?.boards.some((b) => b.generated?.startsWith(LA_LV)) && <><div className="lv-h">Load assessment and SLD</div><LaCompareTable project={project} /></>}
      <div className="lv-h">Load lines to place <span className="m">grouped by substation, open and close the same way; pick the panel for each part</span></div>
      <table className="lg-table lg-sum lg-cells">
        {col([40, 190, 64, 46, 78, 72, 140, 72, 122, 82, 0])}
        {head(['Line', 'Group', 'Share %', 'Parts', 'Diversified kVA', 'Normal kVA', 'Panel for the normal part', 'Essential kVA', 'Panel for the essential part', 'Check', 'Remarks'])}
        <tbody>
          {lineRows}
          <tr className="lg-gv"><td>Σ</td><td className="l" colSpan={3}>All lines</td><td>{f1(x.diversifiedKva)}</td><td>{f1(x.normalKva)}</td><td /><td>{f1(x.essentialKva)}</td><td /><td className={x.openKva < 0.05 ? 'ok' : 'warn'}>{open(x.openKva)}</td><td /></tr>
        </tbody>
      </table>
    </div>
  );
}
