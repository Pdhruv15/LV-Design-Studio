import type { GridSource } from '../types';
import { SourceSym } from './sourceSymbol';
import { Sym, SYM_SCALE } from './symbolLibrary';
import { SWB_ROWS as R, type MvCouplerGeom, type MvSourceColGeom, type MvSwitchboardGeom } from './mvSwitchboardLayout';

const DASH_LINE = { strokeDasharray: '5 3' } as const;

/** MV switchboard between a grid source and its ring (or 11 kV line): grid incomer, MV source columns with optional
 * step-up transformers and breakers, Section A busbar, optional bus coupler and Section B busbar, bus fault totals,
 * and the ring feeder dropping from Section A. Uses only standard SLD classes so print stays strictly black-and-white. */
export default function MvSwitchboard({ geom, sourceTitle }: {
  geom: MvSwitchboardGeom;
  sourceTitle?: (g?: GridSource) => string | undefined;
}) {
  const s = SYM_SCALE.switch;
  const gTitle = sourceTitle?.(geom.source);
  return (
    <g className="mvSwb" data-grid={geom.source?.id ?? ''} data-drop={`mvswb:${geom.source?.id ?? ''}`}>
      {/* Switchboard enclosure */}
      <rect x={geom.x1} y={R.boxTop} width={geom.x2 - geom.x1} height={R.boxBottom - R.boxTop} rx={4} className="sym mvSwb-box" />
      <text className="m" x={geom.ringFeedX + 10} y={R.titleY} style={{ fontSize: 10 }}>{geom.title}</text>

      {/* Grid incomer into Section A */}
      <g className={geom.grid.off ? 'mvSwb-grid mvSwb-off' : 'mvSwb-grid'}>
        {gTitle && <title>{gTitle}</title>}
        <g style={geom.grid.off ? DASH_LINE : undefined}>
          <SourceSym kind="utility" x={geom.grid.x} y={R.srcY} />
        </g>
        {geom.grid.labels.map((t, i) => (
          <text key={i} className={t.b ? 'b' : 'm'} x={geom.grid.x + 18} y={R.nameY + i * 13}>{t.text}</text>
        ))}
        <line x1={geom.grid.x} y1={R.srcY + 11} x2={geom.grid.x} y2={R.cbTop} className={geom.grid.off ? 'ln' : 'ln mv'} style={geom.grid.off ? DASH_LINE : undefined} />
        {geom.grid.off ? (
          <>
            <OpenBreaker x={geom.grid.x} yTop={R.cbTop} />
            <OffMark x={geom.grid.x + 12} y={R.cbCy} id="grid" />
          </>
        ) : (
          <Sym id="cb" x={geom.grid.x} y={R.cbCy} s={s} />
        )}
        <line x1={geom.grid.x} y1={R.cbBottom} x2={geom.grid.x} y2={R.busY} className="ln" style={geom.grid.off ? DASH_LINE : undefined} />
      </g>

      {/* MV source columns above Bus A / Bus B */}
      {geom.sources.map((col) => <SourceColumn key={col.source.id} col={col} s={s} />)}

      {/* Busbar A + Bus A label and Ik″ */}
      <line x1={geom.busA.x1} y1={R.busY} x2={geom.busA.x2} y2={R.busY} className="bus" data-bus="A" />
      <text className="b" x={geom.busA.labelX} y={R.busLabelY} style={{ fontSize: 10.5 }}>BUS A</text>
      {geom.busA.faultText && (
        <text className="m" x={geom.busA.labelX} y={R.busFaultY} style={{ fontSize: 10 }} data-bus-fault="A">{geom.busA.faultText}</text>
      )}

      {/* Bus coupler and Busbar B when any source sits in Section B */}
      {geom.coupler && <BusCoupler coupler={geom.coupler} />}
      {geom.busB && (
        <>
          <line x1={geom.busB.x1} y1={R.busY} x2={geom.busB.x2} y2={R.busY} className="bus" data-bus="B" />
          <text className="b" x={geom.busB.labelX} y={R.busLabelY} style={{ fontSize: 10.5 }}>BUS B</text>
          {geom.busB.faultText && (
            <text className="m" x={geom.busB.labelX} y={R.busFaultY} style={{ fontSize: 10 }} data-bus-fault="B">{geom.busB.faultText}</text>
          )}
        </>
      )}

      {/* Ring feeder leaving Section A downward */}
      <g className="mvSwb-ring-out">
        <line x1={geom.ringFeedX} y1={R.busY} x2={geom.ringFeedX} y2={R.ringCbTop} className="ln" />
        <Sym id="cb" x={geom.ringFeedX} y={R.ringCbCy} s={s} />
        <line x1={geom.ringFeedX} y1={R.ringCbBottom} x2={geom.ringFeedX} y2={geom.ringY} className="ln mv" />
      </g>
    </g>
  );
}

function SourceColumn({ col, s }: { col: MvSourceColGeom; s: number }) {
  const dash = col.off ? DASH_LINE : undefined;
  const hasTx = col.stepUpLines.length > 0;
  return (
    <g className={col.off ? 'mvSwb-src mvSwb-off' : 'mvSwb-src'} data-mv-src={col.source.id}>
      <rect x={col.x1} y={24} width={col.x2 - col.x1} height={R.busY - 24} fill="none" stroke="none" pointerEvents="all" />
      <title>{`${col.name} · ${col.ratingText}${col.off ? ' (OFF)' : ''}`}</title>
      {col.syncBox && (
        <rect x={col.syncBox.x1} y={col.syncBox.y1} width={col.syncBox.x2 - col.syncBox.x1} height={col.syncBox.y2 - col.syncBox.y1} rx={3} className="frame-ln" />
      )}
      <g style={dash}>
        <SourceSym kind={col.source.kind} x={col.x} y={R.srcY} />
        {col.source.kind === 'other' && (
          <text x={col.x} y={R.srcY + 4} textAnchor="middle" className="b" style={{ fontSize: 11 }}>S</text>
        )}
      </g>
      <text className="b" x={col.x + 18} y={R.nameY}>{col.name}</text>
      <text className="m" x={col.x + 18} y={R.ratingY}>{col.ratingText}</text>
      {hasTx ? (
        <>
          <line x1={col.x} y1={R.srcY + 11} x2={col.x} y2={R.txY - 12} className="ln" style={dash} />
          <g style={dash}>
            <Sym id="tx" x={col.x} y={R.txY} s={s} />
          </g>
          {col.stepUpLines.map((t, i) => (
            <text key={i} className="m" x={col.x + 16} y={R.txY - 2 + i * 12} style={{ fontSize: i ? 9.5 : 10 }}>{t}</text>
          ))}
          <line x1={col.x} y1={R.txY + 12} x2={col.x} y2={R.cbTop} className={col.off ? 'ln' : 'ln mv'} style={dash} />
        </>
      ) : (
        <line x1={col.x} y1={R.srcY + 11} x2={col.x} y2={R.cbTop} className={col.off ? 'ln' : 'ln mv'} style={dash} />
      )}
      {col.off ? (
        <>
          <OpenBreaker x={col.x} yTop={R.cbTop} />
          <OffMark x={col.x + 12} y={R.cbCy} id={col.source.id} />
        </>
      ) : (
        <Sym id="cb" x={col.x} y={R.cbCy} s={s} />
      )}
      <line x1={col.x} y1={R.cbBottom} x2={col.x} y2={R.busY} className="ln" style={dash} />
    </g>
  );
}

function BusCoupler({ coupler }: { coupler: MvCouplerGeom }) {
  const { x, x1, x2, open } = coupler;
  const y = R.busY;
  return (
    <g className="mvSwb-coupler" data-coupler={open ? 'open' : 'closed'}>
      <text className="m" x={x} y={y - 16} textAnchor="middle" style={{ fontSize: 9.5 }}>Coupler</text>
      {open ? (
        <>
          <line x1={x1} y1={y} x2={x - 10} y2={y} className="ln" style={{ strokeWidth: 2 }} />
          <line x1={x + 10} y1={y} x2={x2} y2={y} className="ln" style={{ strokeWidth: 2 }} />
          <path d={`M${x - 13} ${y - 3}L${x - 7} ${y + 3} M${x - 7} ${y - 3}L${x - 13} ${y + 3}`} className="ln" />
          <path d={`M${x + 10} ${y}L${x - 7} ${y - 11}`} className="ln" style={{ strokeDasharray: '3 2' }} />
          <text className="b" x={x} y={y + 18} textAnchor="middle" style={{ fontSize: 9.5 }}>OPEN</text>
        </>
      ) : (
        <>
          <line x1={x1} y1={y} x2={x2} y2={y} className="ln" style={{ strokeWidth: 2.2 }} />
          <path d={`M${x - 5} ${y - 5}L${x + 5} ${y + 5} M${x + 5} ${y - 5}L${x - 5} ${y + 5}`} className="ln" style={{ strokeWidth: 1.6 }} />
          <text className="b" x={x} y={y + 18} textAnchor="middle" style={{ fontSize: 9.5 }}>CLOSED</text>
        </>
      )}
    </g>
  );
}

function OpenBreaker({ x, yTop }: { x: number; yTop: number }) {
  return (
    <g className="mvSwb-open-cb" style={{ strokeDasharray: '3 2' }}>
      <path d={`M${x} ${yTop}V${yTop + 3} M${x - 3} ${yTop}L${x + 3} ${yTop + 6} M${x + 3} ${yTop}L${x - 3} ${yTop + 6}`} className="ln" />
      <path d={`M${x} ${yTop + 24}V${yTop + 18}L${x - 10} ${yTop + 6}`} className="ln" />
    </g>
  );
}

function OffMark({ x, y, id }: { x: number; y: number; id: string }) {
  return (
    <g className="mvSwb-off-mark" data-off={id}>
      <rect x={x} y={y - 8} width={30} height={16} rx={3} className="sym" />
      <text className="b" x={x + 15} y={y + 3.5} textAnchor="middle" style={{ fontSize: 9.5 }}>OFF</text>
    </g>
  );
}
