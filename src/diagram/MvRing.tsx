import type { FaultPoint, GridSource } from '../types';
import { FaultMark } from './FaultMark';
import MvSwitchboard from './MvSwitchboard';
import { Sym, SYM_SCALE } from './symbolLibrary';
import { MV_ROWS as Y, MV_SLOT, RING_Y, sourceLabels, type MvGeom, type RmuGeom } from './mvArrangement';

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
  return (
    <g className="mvRing-ring">
      {geom.frames.map((f) => (
        <g key={`ss-${f.name}-${f.x1}`} className="ss-frame" data-ss={f.name} onDoubleClick={onFrameOpen ? () => onFrameOpen(f.name) : undefined}>
          <title>{`Substation ${f.name}${f.sub ? ` · ${f.sub}` : ''}${onFrameOpen ? ' — double-click to show it' : ''}`}</title>
          <rect x={f.x1} y={Y.frameTop + dy} width={f.x2 - f.x1} height={geom.frameBottom - (Y.frameTop + dy)} className="frame-ln" style={{ strokeDasharray: '12 4 2 4' }} />
          <text className="b" x={f.x1 + 9} y={Y.title + dy}>{f.name}</text>
          {f.sub && <text className="m" x={f.x1 + 9} y={Y.subtitle + dy}>{f.sub}</text>}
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
      {geom.taps.map((t) => <line key={`tap-${t.boardId}`} x1={t.x} y1={ringY} x2={t.x} y2={Y.txTop + dy} className="ln mv" />)}
      {geom.rmus.map((g) => <Rmu key={`rmu-${g.item.name}`} g={g} s={s} dy={dy} title={rmuTitle(g.item.name)} onEditRmu={onEditRmu} />)}
      {geom.rmus.flatMap((g) => (faultPoints ?? []).filter((p) => p.rmuName?.trim() === g.item.name).map((p, i) => <FaultMark key={p.id} point={p} x={g.x1 + 14 + i * 80} y={Y.bus + dy} ik={faultIk?.[p.id]} sel={selectedFault === p.id} />))}
      {geom.taps.flatMap((t) => (faultPoints ?? []).filter((p) => p.txBoardId === t.boardId).map((p) => <FaultMark key={p.id} point={p} x={t.x} y={Y.txTop + dy} ik={faultIk?.[p.id]} sel={selectedFault === p.id} />))}
    </g>
  );
}

/** One RMU: its box, ring switches from the ring line down to its busbar (N/O beside the normally open one), and the
 * tee-offs below with the cable to each transformer (a jog where the transformer is not right under it), a stub to one
 * drawn elsewhere, or SPARE. */
function Rmu({ g, s, dy, title, onEditRmu }: { g: RmuGeom; s: number; dy: number; title: string; onEditRmu?: (name: string) => void }) {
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
      <rect x={g.x1} y={Y.boxTop + dy} width={g.x2 - g.x1} height={Y.boxBottom - Y.boxTop} rx="3" className="sym rmu-box" />
      <line x1={g.ways[0].x} y1={Y.bus + dy} x2={g.outX === g.inX ? Math.max(last, g.ways[0].x) : g.outX} y2={Y.bus + dy} className="ln" style={{ strokeWidth: 2.2 }} />
      {g.ways.map((w, i) => w.kind === 'ring' ? (
        <g key={i} className="rmu-ring-sw">
          <line x1={w.x} y1={RING_Y + dy} x2={w.x} y2={Y.ringSw + dy} className="ln mv" />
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
      <text className="b" x={g.textX} y={Y.name + dy} textAnchor="middle">{it.name}</text>
      {it.config && <text className="m" x={g.textX} y={Y.config + dy} textAnchor="middle">{it.config}</text>}
      {g.nop && <text className="b" x={g.nop.x} y={Y.ringSw + dy + 16} textAnchor={g.nop.anchor} data-nop={it.normallyOpen}>N/O</text>}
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
