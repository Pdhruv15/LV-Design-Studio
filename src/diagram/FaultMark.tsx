import type { FaultPoint } from '../types';
import { textWidth } from './panelLabels';

/** The bolt's outline from its tip (0, 0), leaning right: 12 wide, 18 high. */
const BOLT: readonly (readonly [number, number])[] = [[0, 0], [10, -9], [6, -9], [12, -18], [5, -18], [1, -8], [5, -8]];
/** From the place of the fault to the start of the mark's text, and the gap between the number and its Ik″. */
const TEXT_IN = 16, GAP = 5;
const ID_PX = 11, IK_PX = 10.5;

/** A fault point mark on the SLD: a small solid bolt whose tip is at the place of the fault, with the mark's number
 * (F1, F2…) and its Ik″ on one line beside it, no box. It leans right on a busbar and left (`left`) on a cable, where
 * the cable's own text is on the right. `ikBelow` puts the Ik″ under the number, where the mark stands between two
 * end boards. Colours come from the theme variables, which print as black on white. */
export function FaultMark({ point, x, y, left, ik, sel, ikBelow }: { point: FaultPoint; x: number; y: number; left?: boolean; ik?: number; sel?: boolean; ikBelow?: boolean }) {
  const k = left ? -1 : 1, anchor = left ? 'end' : 'start';
  const d = BOLT.map(([px, py], i) => `${i ? 'L' : 'M'}${x + k * px} ${y + py}`).join(' ') + ' Z';
  const ikText = ik !== undefined && Number.isFinite(ik) ? `${ik.toFixed(1)} kA` : undefined;
  const idW = textWidth(point.id, ID_PX, true), ikW = ikText ? textWidth(ikText, IK_PX, true) : 0;
  const tx = x + k * TEXT_IN, ty = y - 7;
  // One line reads "F2 35.9 kA" both ways: on the left the Ik″ ends at the text start and the number stands before it.
  const idX = ikText && !ikBelow && left ? tx - ikW - GAP : tx;
  const ikX = ikBelow || left ? tx : tx + idW + GAP;
  return (
    <g className="fault-mark" data-lv-id={`fault:${point.id}`} pointerEvents="none">
      {sel && <circle className="sel-ring" cx={x + k * (TEXT_IN + idW / 2)} cy={y - 10} r={Math.max(30, (idW + ikW) / 2 + 24)} />}
      <title>{`Fault point ${point.id}${point.name ? ` — ${point.name}` : ''}`}</title>
      <path d={d} style={{ fill: 'var(--tx)', stroke: 'none' }} />
      <text x={idX} y={ty} textAnchor={anchor} style={{ fill: 'var(--tx)', fontSize: ID_PX, fontWeight: 700 }}>{point.id}</text>
      {ikText && <text className="res r-fault" x={ikX} y={ikBelow ? ty + 13 : ty} textAnchor={anchor}>{ikText}</text>}
    </g>
  );
}
