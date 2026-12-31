import { useEffect, useId, useMemo, useRef } from 'react';
import type { Project } from '../types';
import type { SyncPanelResult } from '../calc/mvSyncPanel';
import { Sym, SYM_SCALE } from './symbolLibrary';
import { SYNC_FRAME, SYNC_ROWS as R, syncPanelGeom, type SyncColumn } from './syncPanelLayout';

const INK = 'var(--canvas-ink)', MUT = 'var(--mut)', BUS = 'var(--bus)', ACC = 'var(--acc)', CUR = 'var(--res-cur)', LOCK = 'var(--warn)', FILL = 'var(--panel)';

// Text is styled inline: the app's own rule for drawing text would override plain attributes.
const Wire = ({ x, y1, y2 }: { x: number; y1: number; y2: number }) => <line x1={x} y1={y1} x2={x} y2={y2} stroke={INK} strokeWidth={1.6} />;
/** Half the breaker symbol's length: the lines on both sides stop there. */
const CB = 16 * SYM_SCALE.switch;
/** The bus section breaker, larger to stand out on the thick busbar. */
const BUS_CB_SCALE = 1.25;
const Breaker = ({ x, y, s = SYM_SCALE.switch }: { x: number; y: number; s?: number }) => <Sym id="cb" x={x} y={y} s={s} tint={INK} />;
const Busbar = ({ x1, x2 }: { x1: number; x2: number }) => <line x1={x1} y1={R.bus} x2={x2} y2={R.bus} stroke={BUS} strokeWidth={5} strokeLinecap="round" />;
const Dot = ({ x }: { x: number }) => <circle cx={x} cy={R.bus} r={4} fill={BUS} />;
/** Two-winding transformer, its windings meeting at y + 9. */
const Windings = ({ x, y, r = 14 }: { x: number; y: number; r?: number }) => (
  <g fill="none" stroke={INK} strokeWidth={r > 10 ? 1.6 : 1.4}>
    <circle cx={x} cy={y} r={r} />
    <circle cx={x} cy={y + r * 1.29} r={r} />
  </g>
);
const Tag = ({ no, name, x, y, anchor }: { no: string; name: string; x: number; y: number; anchor?: 'middle' }) => (
  <text x={x} y={y} textAnchor={anchor} style={{ fill: ACC, fontSize: 12.5, fontWeight: 700 }}>{no} <tspan style={{ fill: INK, fontWeight: 600 }}>· {name}</tspan></text>
);

function Incomer({ c }: { c: SyncColumn }) {
  const { x, gen, row } = c;
  return (
    <g>
      {gen ? (
        <g opacity={gen.off ? 0.5 : undefined}>
          <circle cx={x} cy={R.gen} r={22} fill={FILL} stroke={INK} strokeWidth={1.8} strokeDasharray={gen.off ? '5 4' : undefined} />
          <text x={x} y={R.gen + 6} textAnchor="middle" style={{ fill: INK, fontSize: 16, fontWeight: 700 }}>G</text>
          <text x={x + 32} y={R.gen - 6} style={{ fill: INK, fontSize: 13, fontWeight: 700 }}>{gen.label}</text>
          <text x={x + 32} y={R.gen + 11} style={{ fill: MUT, fontSize: 11.5 }}>{gen.rating}</text>
          <Wire x={x} y1={R.gen + 22} y2={gen.ratio ? R.tx - 14 : R.upCb - CB} />
          {gen.ratio && (
            <>
              <Windings x={x} y={R.tx} />
              <text x={x + 24} y={R.tx + 13} style={{ fill: MUT, fontSize: 11 }}>{gen.ratio}</text>
              <Wire x={x} y1={R.tx + 32} y2={R.upCb - CB} />
            </>
          )}
        </g>
      ) : (
        <>
          <line x1={x} y1={R.tx + 32} x2={x} y2={R.upCb - CB} stroke={MUT} strokeWidth={1.5} strokeDasharray="4 4" />
          <text x={x + 14} y={R.tx + 40} style={{ fill: MUT, fontSize: 12 }}>No set chosen</text>
        </>
      )}
      <text x={x + 14} y={R.upCb - 34} style={{ fill: MUT, fontSize: 11 }}>{c.cable}</text>
      <Breaker x={x} y={R.upCb} />
      <text x={x - 18} y={R.upCb - 1} textAnchor="end" style={{ fill: ACC, fontSize: 12.5, fontWeight: 700 }}>{row.no}</text>
      <text x={x - 18} y={R.upCb + 14} textAnchor="end" style={{ fill: MUT, fontSize: 11 }}>{c.rating}</text>
      <text x={x + 18} y={R.upCb - 1} style={{ fill: INK, fontSize: 11.5 }}>{row.name}</text>
      <text x={x + 18} y={R.upCb + 14} style={{ fill: CUR, fontSize: 11 }}>{c.meter}</text>
      <Wire x={x} y1={R.upCb + CB} y2={R.bus} />
    </g>
  );
}

function BusVt({ c }: { c: SyncColumn }) {
  const { x } = c;
  return (
    <g>
      <Windings x={x} y={R.upCb - 26} r={11} />
      <Wire x={x} y1={R.upCb - 1} y2={R.bus} />
      <Tag no={c.row.no} name={c.row.name} x={x + 20} y={R.upCb - 27} />
      <text x={x + 20} y={R.upCb - 11} style={{ fill: INK, fontSize: 11.5 }}>{c.rating}</text>
      <text x={x + 20} y={R.upCb + 5} style={{ fill: MUT, fontSize: 11 }}>{c.meter}</text>
    </g>
  );
}

function Outgoing({ c }: { c: SyncColumn }) {
  const { x, to, interlock } = c;
  return (
    <g>
      <Wire x={x} y1={R.bus} y2={R.downCb - CB} />
      <Breaker x={x} y={R.downCb} />
      <Tag no={c.row.no} name={c.row.name} x={x + 20} y={R.downCb - 1} />
      <text x={x + 20} y={R.downCb + 15} style={{ fill: MUT, fontSize: 11 }}>{c.rating}{c.rating && c.meter && ' · '}<tspan style={{ fill: CUR }}>{c.meter}</tspan></text>
      {interlock && (
        <g>
          <line x1={x - 9} y1={R.downCb} x2={x - 105} y2={R.downCb} stroke={LOCK} strokeWidth={1.5} strokeDasharray="5 4" />
          <polygon points={`${x - 112},${R.downCb} ${x - 103},${R.downCb - 4.5} ${x - 103},${R.downCb + 4.5}`} fill={LOCK} />
          <text x={x - 58} y={R.downCb - 8} textAnchor="middle" style={{ fill: LOCK, fontSize: 10.5 }}>Interlock</text>
          <rect x={x - 112 - interlock.width} y={R.downCb - 15} width={interlock.width} height={30} rx={5} fill={FILL} stroke={LOCK} strokeWidth={1.2} strokeDasharray="4 3" />
          <text x={x - 112 - interlock.width / 2} y={R.downCb + 4} textAnchor="middle" style={{ fill: INK, fontSize: 11.5 }}>{interlock.text}</text>
        </g>
      )}
      <text x={x + 16} y={R.downCb + 46} style={{ fill: MUT, fontSize: 11 }}>{c.cable}</text>
      {to?.transformer ? (
        <>
          <Wire x={x} y1={R.downCb + CB} y2={R.downEnd - 38} />
          <Windings x={x} y={R.downEnd - 24} />
          <Wire x={x} y1={R.downEnd + 8} y2={R.downEnd + 24} />
          <text x={x + 24} y={R.downEnd - 17} style={{ fill: INK, fontSize: 12.5, fontWeight: 600 }}>{to.text}</text>
          <text x={x + 24} y={R.downEnd - 1} style={{ fill: MUT, fontSize: 11 }}>{to.sub}</text>
        </>
      ) : (
        <>
          <Wire x={x} y1={R.downCb + CB} y2={R.downEnd} />
          <polygon points={`${x},${R.downEnd + 9} ${x - 5},${R.downEnd - 2} ${x + 5},${R.downEnd - 2}`} fill={INK} />
          <text x={x} y={R.to} textAnchor="middle" style={{ fill: INK, fontSize: 12.5, fontWeight: 600 }}>{to?.text}</text>
          {to?.sub && <text x={x} y={R.to + 15} textAnchor="middle" style={{ fill: MUT, fontSize: 11 }}>{to.sub}</text>}
        </>
      )}
    </g>
  );
}

function Spare({ c }: { c: SyncColumn }) {
  const { x } = c;
  return (
    <g>
      <Wire x={x} y1={R.bus} y2={R.downCb - CB} />
      <Breaker x={x} y={R.downCb} />
      <text x={x + 18} y={R.downCb - 1} style={{ fill: ACC, fontSize: 12.5, fontWeight: 700 }}>{c.row.no}</text>
      <text x={x + 18} y={R.downCb + 14} style={{ fill: MUT, fontSize: 11 }}>{c.rating}</text>
      <line x1={x} y1={R.downCb + CB} x2={x} y2={R.downCb + 67} stroke={MUT} strokeWidth={1.5} strokeDasharray="4 4" />
      <text x={x} y={R.downCb + 87} textAnchor="middle" style={{ fill: MUT, fontSize: 12 }}>{c.row.name}</text>
    </g>
  );
}

const DRAW = { generator: Incomer, 'bus-vt': BusVt, outgoing: Outgoing, spare: Spare } as const;

/** Single line of an MV synchronising panel, drawn from the rows of its schedule: the sets and their step-up
 * transformers above the busbar, bus section breaker and riser between the two sections, feeders below.
 * `shown` is the cubicle picked with "Show on diagram": framed, and brought into view on each new pick. */
export default function SyncPanelDiagram({ project, result, shown }: {
  project: Project;
  result: SyncPanelResult;
  shown?: { id: string };
}) {
  const g = useMemo(() => syncPanelGeom(project, result), [project, result]);
  const svg = useRef<SVGSVGElement>(null);
  const grid = useId();
  useEffect(() => {
    if (!shown) return;
    const el = [...(svg.current?.querySelectorAll('[data-cubicle]') ?? [])].find((e) => e.getAttribute('data-cubicle') === shown.id);
    el?.scrollIntoView?.({ block: 'center', inline: 'center', behavior: 'smooth' });
  }, [shown]);

  const frame = (id: string, x1: number, x2: number, y1: number, y2: number) => shown?.id === id && (
    <rect data-shown="" x={x1 - 8} y={y1} width={x2 - x1 + 16} height={y2 - y1} rx={6} fill={ACC} fillOpacity={0.08} stroke={ACC} strokeWidth={1.4} />
  );
  const { breaker, riser } = g.coupler ?? {};
  /** The outline of a cubicle between the sections; the picked one is framed like any other. */
  const cubicle = (c: { row: { cubicle: { id: string } }; x: number; half: number }) => {
    const w = c.half + SYNC_FRAME, y1 = R.name - 24, y2 = R.bus + 56;
    return frame(c.row.cubicle.id, c.x - w + 8, c.x + w - 8, y1, y2)
      || <rect x={c.x - w} y={y1} width={2 * w} height={y2 - y1} rx={5} fill="none" stroke={MUT} strokeWidth={1.2} strokeDasharray="5 4" />;
  };
  const keyX = g.width - 420;

  return (
    <div style={{ background: 'var(--canvas-bg)', border: '1px solid var(--line)', borderRadius: 8, overflowX: 'auto' }}>
      <svg
        ref={svg}
        viewBox={`0 0 ${g.width} ${R.height}`}
        role="img"
        aria-label={`Single line of ${result.panel.name}`}
        style={{ display: 'block', width: '100%', minWidth: g.width * 0.6, maxWidth: g.width, height: 'auto' }}
      >
        <defs>
          <pattern id={`${grid}a`} width={20} height={20} patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="var(--canvas-grid)" /></pattern>
          <pattern id={`${grid}b`} width={100} height={100} patternUnits="userSpaceOnUse">
            <rect width={100} height={100} fill={`url(#${grid}a)`} />
            <path d="M100 0H0V100" fill="none" stroke="var(--canvas-grid-major)" strokeOpacity={0.6} />
          </pattern>
        </defs>
        <rect width={g.width} height={R.height} fill={`url(#${grid}b)`} />
        <text x={28} y={26} style={{ fill: BUS, fontSize: 13.5, fontWeight: 700 }}>{g.title}</text>

        {g.coupler && (
          <g>
            {breaker ? (
              <>
                <Busbar x1={g.coupler.x1} x2={breaker.x - 16 * BUS_CB_SCALE - 2} />
                <Busbar x1={breaker.x + 16 * BUS_CB_SCALE + 2} x2={g.coupler.x2} />
              </>
            ) : <Busbar x1={g.coupler.x1} x2={g.coupler.x2} />}
            {breaker && (
              <g data-cubicle={breaker.row.cubicle.id}>
                {cubicle(breaker)}
                <g transform={`rotate(90 ${breaker.x} ${R.bus})`}><Breaker x={breaker.x} y={R.bus} s={BUS_CB_SCALE} /></g>
                <Tag no={breaker.row.no} name={breaker.row.name} x={breaker.x} y={R.name} anchor="middle" />
                <text x={breaker.x} y={R.bus + 28} textAnchor="middle" style={{ fill: MUT, fontSize: 11 }}>{breaker.rating}{breaker.rating && breaker.ct && ' · '}<tspan style={{ fill: CUR }}>{breaker.ct}</tspan></text>
                <text x={breaker.x} y={R.bus + 43} textAnchor="middle" style={{ fill: result.normal === 'open' ? LOCK : INK, fontSize: 11 }}>{breaker.position}</text>
              </g>
            )}
            {riser && (
              <g data-cubicle={riser.row.cubicle.id}>
                {cubicle(riser)}
                <Tag no={riser.row.no} name={riser.row.name} x={riser.x} y={R.name} anchor="middle" />
              </g>
            )}
          </g>
        )}

        {g.buses.map((b) => (
          <g key={b.section} data-bus={b.section}>
            <Busbar x1={b.x1} x2={b.x2} />
            <text x={b.labelX} y={b.labelY} textAnchor="middle" style={{ fill: BUS, fontSize: 12, fontWeight: 700 }}>{b.label}</text>
          </g>
        ))}

        {g.columns.map((c) => {
          const { id, type } = c.row.cubicle;
          const Draw = DRAW[type as keyof typeof DRAW];
          return (
            <g key={id} data-cubicle={id}>
              {c.up
                ? frame(id, c.x - c.left, c.x + c.right, type === 'generator' ? R.gen - 28 : R.upCb - 46, R.upCb + 24)
                : frame(id, c.x - c.left, c.x + c.right, R.downCb - 24, type === 'spare' ? R.downCb + 96 : R.to + (c.to?.sub && !c.to.transformer ? 20 : 8))}
              <Draw c={c} />
              <Dot x={c.x} />
            </g>
          );
        })}

        <g transform={`translate(${keyX}, ${R.key})`}>
          <circle cx={10} cy={10} r={8} fill={FILL} stroke={INK} strokeWidth={1.4} />
          <text x={10} y={13.5} textAnchor="middle" style={{ fill: INK, fontSize: 9, fontWeight: 700 }}>G</text>
          <text x={24} y={14} style={{ fill: MUT, fontSize: 11 }}>Generator</text>
          <Windings x={105} y={7} r={5.5} />
          <text x={117} y={14} style={{ fill: MUT, fontSize: 11 }}>Transformer</text>
          <Sym id="cb" x={208} y={10} s={SYM_SCALE.legend} tint={INK} />
          <text x={219} y={14} style={{ fill: MUT, fontSize: 11 }}>Circuit breaker</text>
          <line x1={316} y1={10} x2={346} y2={10} stroke={LOCK} strokeWidth={1.5} strokeDasharray="5 3" />
          <text x={353} y={14} style={{ fill: MUT, fontSize: 11 }}>Interlock</text>
        </g>
      </svg>
    </div>
  );
}
