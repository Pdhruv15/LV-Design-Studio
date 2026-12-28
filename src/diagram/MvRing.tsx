import type { FaultPoint, GridSource } from '../types';
import { FaultMark } from './FaultMark';
import MvSwitchboard from './MvSwitchboard';
import { Sym, SYM_SCALE } from './symbolLibrary';
import type { PsGeom } from './mvPrimaryGeom';
import { meshFrameTop, type MeshGeom } from './mvMeshGeom';
import { MV_ROWS as Y, MV_SLOT, RING_Y, sourceLabels, type MvGeom, type RmuGeom } from './mvArrangement';
import { psFrameTop } from './mvPrimaryGeom';

/** The 11 kV side of the system SLD in its ring arrangement (see mvArrangement.ts): substation frames, the ring from each
 * grid source through the RMUs' ring switches, each RMU's tee-offs down to its transformers, and stubs to what is
 * drawn elsewhere. The transformers themselves are drawn with their main boards, under the tee-offs. */
export default function MvRing({ geom, rmuTitle, sourceTitle, onFrameOpen, onEditRmu, faultPoints, faultIk, selectedFault }: {
  geom: MvGeom;
  /** Tooltip of an RMU: its label, what it feeds and its ratings. */
  rmuTitle: (name: string) => string;
  /** Tooltip of a grid source. */
  sourceTitle: (g?: GridSource) => string | undefined;
  /** Double-click a substation frame (the MV overview: show that substation). */
  onFrameOpen?: (name: string) => void;
  /** Double-click or F2 on an RMU symbol: open the RMU edit dialog. */
  onEditRmu?: (name: string) => void;
  /** Fault points on an RMU or on a transformer's primary, marked as on a busbar. */
  faultPoints?: FaultPoint[];
  /** Ik″ (kA) printed beside each mark, by mark number, and the mark picked in the fault table. */
  faultIk?: Record<string, number>;
  selectedFault?: string | null;
}) {
  const s = SYM_SCALE.switch;
  const dy = geom.swbDy;
  const ringY = RING_Y + dy;
  const frameTop = (f: MvGeom['frames'][number]) => (f.mesh ? meshFrameTop() : f.foot ? psFrameTop() : Y.frameTop);
  // The name of a mesh RMU that fails its check stands above the warning's lines.
  const meshNameX = (g: RmuGeom) => [...geom.frames.filter((f) => f.mesh).map((f) => ({ x: f.footX!, x1: f.x1, x2: f.x2 })), ...geom.psNames.filter((n) => n.mesh).map((n) => ({ x: n.x, x1: g.x1, x2: g.x2 }))]
    .find((n) => n.x1 <= g.textX && g.textX <= n.x2)?.x ?? g.textX;
  const meshUnder = (x: number) => 14 * Math.max(0, ...geom.rmus.filter((g) => g.mesh && meshNameX(g) === x).map((g) => geom.mesh?.warnings.get(g.item.name)?.length ?? 0));
  return (
    <g className="mvRing-ring">
      {geom.frames.map((f) => (
        <g key={`ss-${f.name}-${f.x1}`} className="ss-frame" data-ss={f.name} onDoubleClick={onFrameOpen ? () => onFrameOpen(f.name) : undefined}>
          <title>{`Substation ${f.name}${f.sub ? ` · ${f.sub}` : ''}${onFrameOpen ? ' — double-click to show it' : ''}`}</title>
          <rect x={f.x1} y={frameTop(f) + dy} width={f.x2 - f.x1} height={geom.frameBottom - (frameTop(f) + dy)} className="frame-ln" style={{ strokeDasharray: '12 4 2 4' }} />
          {f.foot ? (
            <>
              <text className="b" x={f.footX} y={geom.frameBottom - (f.mesh ? meshUnder(f.footX!) : 0) - (f.sub ? 20 : 8)} textAnchor="middle">{f.foot}</text>
              {f.sub && <text className="m" x={f.footX} y={geom.frameBottom - (f.mesh ? meshUnder(f.footX!) : 0) - 7} textAnchor="middle">{f.sub}</text>}
            </>
          ) : (
            <>
              <text className="b" x={f.x1 + 9} y={Y.title + dy}>{f.name}</text>
              {f.sub && <text className="m" x={f.x1 + 9} y={Y.subtitle + dy}>{f.sub}</text>}
            </>
          )}
        </g>
      ))}
      {geom.runs.map((r, i) => (
        <g key={`run-${i}`} className="mvRing-run" data-loop={r.loop?.id}>
          {r.switchboard && <MvSwitchboard geom={r.switchboard} sourceTitle={sourceTitle} />}
          {r.segs.map(([a, b]) => <line key={`${a}-${b}`} x1={a} y1={ringY} x2={b} y2={ringY} className="ln mv" />)}
          {r.dots.map((x) => <circle key={x} cx={x} cy={ringY} r="2.5" className="dot" />)}
          {r.head.kind === 'source' ? (
            !r.switchboard && (
              <g className="mvRing-source">
                {sourceTitle(r.source) && <title>{sourceTitle(r.source)}</title>}
                <circle cx={r.head.x} cy={ringY} r="11" className="sym" />
                <path d={`M${r.head.x - 5} ${ringY} q2.5 -6 5 0 t5 0`} className="ln" />
                {(() => {
                  const rows = sourceLabels(r.source, r.loop);
                  const above = rows.filter((t) => !t.below), below = rows.filter((t) => t.below);
                  return [
                    ...above.map((t, k) => <text key={`a${k}`} className={t.b ? 'b' : 'm'} x={r.head.x - 11} y={ringY - 17 - (above.length - 1 - k) * 13}>{t.text}</text>),
                    ...below.map((t, k) => <text key={`b${k}`} className="m" x={r.head.x - 11} y={ringY + 27 + k * 12}>{t.text}</text>)
                  ];
                })()}
              </g>
            )
          ) : (
            <g className="mvRing-stub">
              <circle cx={r.head.x} cy={ringY} r="2.5" className="sym" />
              <text className="m" x={r.head.x + 2} y={ringY - 6} style={{ fontSize: 10 }}>{r.head.text}</text>
            </g>
          )}
          {r.tail && (
            <g className={r.tail.kind === 'to' ? 'mvRing-stub' : 'mvRing-end'}>
              {r.tail.kind === 'to'
                ? <circle cx={r.tail.x} cy={ringY} r="2.5" className="sym" />
                : <path d={`M${r.tail.x - 8} ${ringY - 4}L${r.tail.x} ${ringY}L${r.tail.x - 8} ${ringY + 4}`} className="ln" />}
              <text className="m" x={r.tail.x - 2} y={ringY - 6} textAnchor="end" style={{ fontSize: 10 }}>{r.tail.text}</text>
            </g>
          )}
        </g>
      ))}
      {geom.ps.map((p, i) => <Feeders key={`ps-${i}`} ps={p} sourceTitle={sourceTitle} />)}
      {geom.psNames.map((n) => <text key={n.text} className="b" x={n.x} y={geom.frameBottom - (n.mesh ? meshUnder(n.x) : 0) - 8} textAnchor="middle">{n.text}</text>)}
      {geom.mesh && <Mesh mesh={geom.mesh} />}
      {geom.mesh && geom.rmus.filter((g) => g.mesh).flatMap((g) => (geom.mesh!.warnings.get(g.item.name) ?? []).map((t, k, all) => <text key={`${g.item.name}-${t}`} className="res bad" x={meshNameX(g)} y={geom.frameBottom - 8 - 14 * (all.length - 1 - k)} textAnchor="middle">{t}</text>))}
      {geom.taps.filter((t) => !geom.ps.length || geom.runs.some((r) => r.segs.some(([a, b]) => t.x >= a - 1 && t.x <= b + 1))).map((t) => <line key={`tap-${t.boardId}`} x1={t.x} y1={ringY} x2={t.x} y2={Y.txTop + dy} className="ln mv" />)}
      {geom.rmus.map((g) => <Rmu key={`rmu-${g.item.name}`} g={g} s={s} dy={dy} title={rmuTitle(g.item.name)} failed={!!geom.mesh?.warnings.has(g.item.name)} onEditRmu={onEditRmu} />)}
      {geom.rmus.flatMap((g) => (faultPoints ?? []).filter((p) => p.rmuName?.trim() === g.item.name).map((p, i) => <FaultMark key={p.id} point={p} x={g.mesh ? g.x2 - 14 : g.x1 + 14 + i * 80} y={Y.bus + dy + (g.mesh ? i * 30 + (g.ways.some((w) => w.open && w.x + 31 > g.x2 - 14) ? 16 : 0) : 0)} ikBelow={g.mesh} ik={faultIk?.[p.id]} sel={selectedFault === p.id} />))}
      {geom.taps.flatMap((t) => (faultPoints ?? []).filter((p) => p.txBoardId === t.boardId).map((p) => <FaultMark key={p.id} point={p} x={t.x} y={Y.txTop + dy} ik={faultIk?.[p.id]} sel={selectedFault === p.id} />))}
    </g>
  );
}

/** The MV mesh: its links (dashed when normally open, the jumpers solid), intakes and current labels. */
function Mesh({ mesh }: { mesh: MeshGeom }) {
  return (
    <g className="mvRing-mesh">
      {mesh.links.map((l) => (
        <g key={l.name} data-link={l.name}>
          <title>{l.title}</title>
          <path d={l.d} className="ln mv" fill="none" style={l.open ? { strokeDasharray: '6 4' } : undefined} />
          {l.arcs && <path d={l.arcs} className="ln mv" fill="none" />}
        </g>
      ))}
      {mesh.supplies.map((v) => (
        <g key={`${v.cx}-${v.cy}`} className="mvRing-source">
          <path d={v.lead} className="ln mv" />
          <circle cx={v.cx} cy={v.cy} r="12" className="sym" />
          <path d={`M${v.cx - 6} ${v.cy} q3 -7 6 0 t6 0`} className="ln" />
          {v.rows.map((r) => <text key={r.text} className={r.cls === 'b' ? 'b' : r.cls === 'm' ? 'm' : `res ${r.cls}`} x={r.x} y={r.y} textAnchor="middle">{r.text}</text>)}
        </g>
      ))}
      {mesh.bars.map((b) => (
        <g key={`${b.x}-${b.y1}`}>
          <line x1={b.x} y1={b.y1} x2={b.x} y2={b.y2} className="ln" style={{ strokeWidth: 2.4 }} />
          {b.bad && <rect x={b.x - 7} y={b.y1 - 3} width="14" height={b.y2 - b.y1 + 6} rx="3" style={{ fill: 'none', stroke: 'var(--bad)', strokeWidth: 2.4 }} />}
        </g>
      ))}
      {mesh.breakers.map(([x, y]) => <Sym key={`cb-${x}-${y}`} id="cb" x={x} y={y} s={SYM_SCALE.switch} />).map((el, i) => <g key={el.key} transform={`rotate(-90 ${mesh.breakers[i][0]} ${mesh.breakers[i][1]})`}>{el}</g>)}
      {mesh.leads.map((d) => <path key={d} d={d} className="ln mv" />)}
      {mesh.dots.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.5" className="dot sym-fill" />)}
      {mesh.stubs.map((t) => <text key={`${t.text}-${t.x}`} className="m" x={t.x} y={t.y} textAnchor={t.anchor} style={{ fontSize: 10 }}>{t.text}</text>)}
      {mesh.labels.map((t) => <text key={t.text} className="res r-cur" x={t.x} y={t.y} textAnchor="middle">{t.text}</text>)}
    </g>
  );
}

/** The line style of each feeder of a group: the first solid, the others dashed. */
const DASH = [undefined, '9 3', '3 3', '12 3 3 3'];

/** Feeders with a changeover: their supply (one busbar with a breaker each for one supply) and their cables. */
function Feeders({ ps, sourceTitle }: { ps: PsGeom; sourceTitle: (g?: GridSource) => string | undefined }) {
  return (
    <g className="mvRing-feeders">
      {ps.supplies.map((v) => (
        <g key={`s-${v.y}`} className="mvRing-source">
          {sourceTitle(v.source) && <title>{sourceTitle(v.source)}</title>}
          <circle cx={v.x} cy={v.y} r="12" className="sym" />
          <path d={`M${v.x - 6} ${v.y} q3 -7 6 0 t6 0`} className="ln" />
          {v.rows.map((t, k) => <text key={t} className="m" x={v.x - 12} y={v.textY + k * 12}>{t}</text>)}
        </g>
      ))}
      {ps.links.map((l) => <line key={`l-${l.x1}-${l.y}`} x1={l.x1} y1={l.y} x2={l.x2} y2={l.y} className="ln" />)}
      {ps.bars.map((b) => <line key={`b-${b.y1}`} x1={b.x} y1={b.y1} x2={b.x} y2={b.y2} className="ln" style={{ strokeWidth: 2.4 }} />)}
      {ps.breakers.map((b) => <g key={`cb-${b.y}`} transform={`rotate(-90 ${b.x} ${b.y})`}><Sym id="cb" x={b.x} y={b.y} s={SYM_SCALE.switch} /></g>)}
      {ps.labels.map((t) => <text key={t.text} className="b" x={t.x} y={t.y}>{t.text}</text>)}
      {ps.cables.map((c, i) => <path key={i} d={c.d} className="ln mv" fill="none" data-loop={c.loopId} style={DASH[c.feeder % DASH.length] ? { strokeDasharray: DASH[c.feeder % DASH.length] } : undefined} />)}
      {ps.dots.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.5" className="dot" />)}
      {ps.stubs.map((t) => <text key={`${t.text}-${t.x}`} className="m" x={t.x} y={t.y} textAnchor={t.anchor} style={{ fontSize: 10 }}>{t.text}</text>)}
    </g>
  );
}

/** One RMU: its box, ring switches from the ring line down to its busbar (N/O beside the normally open one), and the
 * tee-offs below with the cable to each transformer (a jog where the transformer is not right under it), a stub to one
 * drawn elsewhere, or SPARE. */
function Rmu({ g, s, dy, title, failed, onEditRmu }: { g: RmuGeom; s: number; dy: number; title: string; /** The rating check fails: a red box. */ failed?: boolean; onEditRmu?: (name: string) => void }) {
  const it = g.item;
  const last = g.ways[g.ways.length - 1].x;
  const teeSym = it.tOff === 'vcb' ? 'cb' : 'fusesw';
  return (
    <g
      className="rmu"
      data-rmu={it.name}
      data-drop={`rmu:${it.name}`}
      onDoubleClick={onEditRmu ? () => onEditRmu(it.name) : undefined}
      tabIndex={onEditRmu ? 0 : undefined}
      onKeyDown={onEditRmu ? (e) => { if (e.key === 'F2') { e.preventDefault(); onEditRmu(it.name); } } : undefined}
    >
      <title>{title}</title>
      <rect x={g.x1} y={Y.boxTop + dy} width={g.x2 - g.x1} height={Y.boxBottom - Y.boxTop} rx="3" className="sym rmu-box" style={failed ? { stroke: 'var(--bad)', strokeWidth: 2.4 } : undefined} />
      <line x1={g.mesh ? Math.min(...g.ways.map((w) => w.x)) : g.ways[0].x} y1={Y.bus + dy} x2={g.mesh ? Math.max(...g.ways.map((w) => w.x)) : g.outX === g.inX ? Math.max(last, g.ways[0].x) : g.outX} y2={Y.bus + dy} className="ln" style={{ strokeWidth: 2.2 }} />
      {g.mesh && g.ways.map((w, i) => <circle key={`dot-${i}`} cx={w.x} cy={Y.bus + dy} r="2.5" className="dot sym-fill rmu-dot" />)}
      {g.ways.map((w, i) => w.kind === 'ring' && g.mesh ? (
        <g key={i} className="rmu-ring-sw">
          {w.open && <rect x={w.x - 11} y={Y.boxTop + dy + 2} width="42" height="33" rx="3" style={{ fill: 'none', stroke: 'var(--warn)', strokeWidth: 1.2 }} />}
          <line x1={w.x} y1={Y.boxTop + dy} x2={w.x} y2={Y.ringSw + dy} className="ln mv" style={w.open ? { strokeDasharray: '6 4' } : undefined} />
          <Sym id={w.breaker ? 'cb' : 'isolator'} x={w.x} y={Y.ringSw + dy + 16 * s} s={s} />
          <line x1={w.x} y1={Y.ringSw + dy + MV_SLOT} x2={w.x} y2={Y.bus + dy} className="ln" />
          {w.open && <text className="res warn" x={w.x + 8} y={Y.ringSw + dy + 16} data-nop="mesh">N/O</text>}
        </g>
      ) : w.kind === 'ring' ? (
        <g key={i} className="rmu-ring-sw">
          {g.ps
            ? <><line x1={w.x} y1={g.ps.term} x2={w.x} y2={Y.ringSw + dy} className="ln" /><circle cx={w.x} cy={g.ps.term} r="2.5" className="dot" /></>
            : <line x1={w.x} y1={RING_Y + dy} x2={w.x} y2={Y.ringSw + dy} className="ln mv" />}
          <Sym id="isolator" x={w.x} y={Y.ringSw + dy + 16 * s} s={s} />
          <line x1={w.x} y1={Y.ringSw + dy + MV_SLOT} x2={w.x} y2={Y.bus + dy} className="ln" />
        </g>
      ) : (
        <g key={i} className={w.kind === 'tee' ? 'rmu-tee' : 'rmu-ring-spare'}>
          {w.kind === 'tee' && !w.boardId && <title>Spare tee-off: right-click → Add transformer and main board</title>}
          <line x1={w.x} y1={Y.bus + dy} x2={w.x} y2={Y.teeSw + dy} className="ln" />
          <Sym id={w.kind === 'tee' ? teeSym : 'isolator'} x={w.x} y={Y.teeSw + dy + 16 * s} s={s} />
          {w.kind === 'tee' && w.boardId ? (
            <line x1={w.x} y1={Y.teeSw + dy + MV_SLOT} x2={w.x} y2={Y.boxBottom + dy} className="ln" />
          ) : (
            <>
              <line x1={w.x} y1={Y.teeSw + dy + MV_SLOT} x2={w.x} y2={Y.teeSw + dy + MV_SLOT + 4} className="ln" />
              <line x1={w.x - 5} y1={Y.teeSw + dy + MV_SLOT + 4} x2={w.x + 5} y2={Y.teeSw + dy + MV_SLOT + 4} className="ln" />
              <text className="m" x={w.x} y={Y.boxBottom + dy - 3} textAnchor="middle" style={{ fontSize: 8 }}>{w.kind === 'tee' ? 'SPARE' : `R${3 + g.ways.slice(0, i).filter((v) => v.kind === 'ring-spare').length}`}</text>
            </>
          )}
        </g>
      ))}
      {!g.ps && !g.mesh && <text className="b" x={g.textX} y={Y.name + dy} textAnchor="middle">{it.name}</text>}
      {!g.ps && !g.mesh && it.config && <text className="m" x={g.textX} y={Y.config + dy} textAnchor="middle">{it.config}</text>}
      {g.ps?.interlock && (
        <g className="rmu-interlock">
          <line x1={g.ps.interlock.x1 + 3} y1={Y.ringSw + dy + 6} x2={g.ps.interlock.x2 - 3} y2={Y.ringSw + dy + 6} className="ln" style={{ strokeDasharray: '3 3' }} />
          <text className="b" x={g.textX} y={Y.ringSw + dy + 22} textAnchor="middle" style={{ fontSize: 10 }}>IL</text>
        </g>
      )}
      {g.nop && <text className="b" x={g.nop.x} y={Y.ringSw + dy + 16} textAnchor={g.nop.anchor} data-nop={it.normallyOpen ?? 'alternate'}>{g.nop.text ?? 'N/O'}</text>}
      {g.note?.lines.map((t, k) => <text key={t} className="m" x={g.note!.x} y={Y.teeSw + dy + 11 + k * 10} style={{ fontSize: 9 }}>{t}</text>)}
      {g.ways.filter((w) => w.kind === 'tee' && w.boardId).map((w) => {
        const stub = g.stubs.find((t) => t.x === w.x);
        if (stub) {
          const end = w.x + stub.dir * 40;
          return (
            <g key={`c-${w.x}`} className="mvRing-stub">
              <path d={`M${w.x} ${Y.boxBottom + dy}V${Y.stub + dy}H${end}`} className="ln mv" />
              <circle cx={end + stub.dir * 2.2} cy={Y.stub + dy} r="2.2" className="sym" />
              <text className="m" x={w.x + stub.dir * 46} y={Y.stub + dy + 4} textAnchor={stub.dir > 0 ? 'start' : 'end'} style={{ fontSize: 10 }}>{stub.text}</text>
            </g>
          );
        }
        return <TeeCable key={`c-${w.x}`} x={w.x} to={g.txX.get(w.boardId!)!} dy={dy} />;
      })}
    </g>
  );
}

/** MV cable from a tee-off to its transformer: straight down, or across at the jog row to a transformer beside it. */
function TeeCable({ x, to, dy }: { x: number; to: number; dy: number }) {
  return Math.abs(x - to) < 0.5
    ? <line x1={x} y1={Y.boxBottom + dy} x2={x} y2={Y.txTop + dy} className="ln mv" />
    : <path d={`M${x} ${Y.boxBottom + dy}V${Y.jog + dy}H${to}V${Y.txTop + dy}`} className="ln mv" />;
}
