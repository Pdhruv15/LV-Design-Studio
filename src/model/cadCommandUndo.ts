import type { CadTool } from '../components/cad/cadState';
import { rotatePrompt, scalePrompt, type RotateOpt, type ScaleOpt } from './cadTransformOpts';

/**
 * In-command Undo (U / UNDO): steps back one point, drawn segment, continued dimension or sub-step
 * inside a running CAD command without ending it and without undoing anything committed to the
 * project before the command started.
 */

type Pt = [number, number];

/** One committed sketch item (or batch of items) created inside the currently running command. */
export type CommandUndoEntry =
  | { kind: 'line'; id: string; from: Pt }
  | { kind: 'items'; ids: string[] };

export type AngUndoState = 'none' | 'seg1' | 'vertex' | 'v' | 'vp1' | 'vp1p2' | 'picked';
export type MgUndoState = 'choose' | 'radius' | 'angle' | 'angleSecond' | null;

export interface CommandUndoState {
  tool: CadTool;
  points: readonly Pt[];
  steps: readonly CommandUndoEntry[];
  objectMode?: boolean;
  cloudPoly?: boolean;
  cloudAskStep?: 'arc' | 'object' | 'reverse' | null;
  ellAxis?: boolean;
  xClipOutline?: boolean;
  cropStep?: 'pick' | 'confirm' | 'outline' | 'centre' | 'radius' | 'object' | 'side' | null;
  donutStep?: 'inside' | 'outside' | 'centre' | null;
  donutInside?: number;
  donutOutside?: number;
  radPick?: boolean;
  arcPick?: boolean;
  jogPick?: boolean;
  jogHasOverride?: boolean;
  ordActive?: boolean;
  angState?: AngUndoState;
  clFirst?: boolean;
  edStep?: boolean;
  edAsk?: 'offset' | 'radius' | 'd1' | 'd2' | 'erase' | 'factor' | 'type' | 'ascale' | null;
  edScaleFactor?: string;
  stretchBox?: boolean;
  rotOpt?: RotateOpt | null;
  scaleOpt?: ScaleOpt | null;
  mtAskStep?: 'height' | 'just' | 'width' | 'ntwidth' | null;
  angleSecond?: boolean;
  mgState?: MgUndoState;
  /** The tool's starting prompt (e.g. PROMPT[tool] or editPrompt(tool, edSet)). */
  startPrompt: string;
  /** Optional start prompt for ROUTE when in optimal / ELV mode. */
  cableStartPrompt?: string;
}

export interface CommandUndoPatch {
  points?: Pt[];
  steps?: CommandUndoEntry[];
  removeIds?: string[];
  objectMode?: false;
  clearCloudAsk?: true;
  clearCircleDia?: true;
  clearXClipOutline?: true;
  cropStep?: 'outline' | 'centre';
  donutStep?: 'inside' | 'outside';
  clearRadPick?: true;
  clearArcPick?: true;
  jogBack?: 'override' | 'all';
  clearOrdPick?: true;
  angBack?: 'p2' | 'p1' | 'v' | 'all';
  clearClFirst?: true;
  clearEdStep?: true;
  edAsk?: 'd1' | null;
  clearStretchBox?: true;
  rotOpt?: RotateOpt | null;
  scaleOpt?: ScaleOpt | null;
  clearMtAsk?: true;
  angleBack?: true;
  mgBack?: 'first' | 'choose';
}

export interface CommandUndoResult {
  undone: boolean;
  message: string;
  patch: CommandUndoPatch;
}

/** True when a trimmed, upper-cased typed line requests in-command Undo. */
export const isCommandUndo = (c: string): boolean => c === 'U' || c === 'UNDO';

/** Point-by-point commands: U never leaves them, even with nothing to step back. Elsewhere it then undoes as usual. */
export const OWNS_UNDO: ReadonlySet<CadTool> = new Set<CadTool>(['line', 'xline', 'ray', 'pline', 'area', 'trace', 'revcloud', 'wipeout', 'tray', 'cable', 'em', 'xclip', 'dist', 'dimcont', 'dimbase']);

export const pushLineUndo = (steps: readonly CommandUndoEntry[], id: string, from: Pt): CommandUndoEntry[] =>
  [...steps, { kind: 'line', id, from }];

export const pushItemsUndo = (steps: readonly CommandUndoEntry[], ids: readonly string[]): CommandUndoEntry[] =>
  (ids.length ? [...steps, { kind: 'items', ids: [...ids] }] : [...steps]);

/** Summarises DIMANGULAR's pick state so stepCommandUndo stays independent of UI types. */
export function angUndoState(angPick: { seg1?: [Pt, Pt]; v?: Pt; p1?: Pt; p2?: Pt; vertex?: true } | null): AngUndoState {
  if (!angPick) return 'none';
  if (angPick.vertex) {
    if (angPick.v && angPick.p1 && angPick.p2) return 'vp1p2';
    if (angPick.v && angPick.p1) return 'vp1';
    if (angPick.v) return 'v';
    return 'vertex';
  }
  if (angPick.seg1) return 'seg1';
  return 'picked';
}

const cmdPrefix = (startPrompt: string, tool: CadTool): string => startPrompt.trim().split(/\s+/)[0] || tool.toUpperCase();
const promptBody = (prompt: string): string => { const i = prompt.indexOf('  '); return i >= 0 ? prompt.slice(i + 2) : prompt; };
const nothing = (prefix: string): CommandUndoResult => ({ undone: false, message: `${prefix}  Nothing to undo in this command.`, patch: {} });

const CROP_OUTLINE_BODY = 'Click the corners of the crop outline, Enter to finish (two corners: a rectangle), or [Circle/Object]:';
const ALIGN_BODY = ['Specify first source point:', 'Specify first destination point:', 'Specify second source point or <continue>:', 'Specify second destination point:'];

function stepBackRotateRef(opt: RotateOpt): RotateOpt | undefined {
  if (!opt.ref) return undefined;
  switch (opt.ref.step) {
    case 'ang': return { copy: opt.copy };
    case 'p2': return { copy: opt.copy, ref: { step: 'ang' } };
    case 'new': return { copy: opt.copy, ref: { step: 'ang' } };
    case 'newP1': return { copy: opt.copy, ref: { step: 'new', refAngle: opt.ref.refAngle } };
    case 'newP2': return { copy: opt.copy, ref: { step: 'newP1', refAngle: opt.ref.refAngle } };
  }
}

function stepBackScaleRef(opt: ScaleOpt): ScaleOpt | undefined {
  if (!opt.ref) return undefined;
  switch (opt.ref.step) {
    case 'len': return { copy: opt.copy };
    case 'p2': return { copy: opt.copy, ref: { step: 'len' } };
    case 'new': return { copy: opt.copy, ref: { step: 'len' } };
    case 'newP1': return { copy: opt.copy, ref: { step: 'new', refLen: opt.ref.refLen } };
    case 'newP2': return { copy: opt.copy, ref: { step: 'newP1', refLen: opt.ref.refLen } };
  }
}

/** Computes one in-command Undo step for the active tool without ending it. */
export function stepCommandUndo(s: CommandUndoState): CommandUndoResult {
  const prefix = cmdPrefix(s.startPrompt, s.tool);
  const startBody = promptBody(s.startPrompt);

  if (s.tool === 'line') {
    if (s.steps.length > 0) {
      const last = s.steps[s.steps.length - 1];
      if (last.kind === 'line') {
        return {
          undone: true,
          message: 'LINE  Last segment undone. Specify next point or Enter to stop:',
          patch: { steps: s.steps.slice(0, -1), removeIds: [last.id], points: [last.from] }
        };
      }
    }
    if (s.points.length > 0) {
      return { undone: true, message: `LINE  First point undone. ${startBody}`, patch: { points: [] } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'xline' || s.tool === 'ray') {
    if (s.steps.length > 0) {
      const last = s.steps[s.steps.length - 1];
      const ids = last.kind === 'items' ? last.ids : [last.id];
      return {
        undone: true,
        message: `${prefix}  Last ${s.tool === 'xline' ? 'construction line' : 'ray'} undone. Specify through point or Enter to stop:`,
        patch: { steps: s.steps.slice(0, -1), removeIds: ids }
      };
    }
    if (s.points.length > 0) {
      return { undone: true, message: `${prefix}  Point undone. ${startBody}`, patch: { points: [] } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'dimcont' || s.tool === 'dimbase') {
    if (s.steps.length > 0) {
      const last = s.steps[s.steps.length - 1];
      const ids = last.kind === 'items' ? last.ids : [last.id];
      return {
        undone: true,
        message: `${prefix}  Last dimension undone. ${startBody}`,
        patch: { steps: s.steps.slice(0, -1), removeIds: ids }
      };
    }
    return nothing(prefix);
  }

  if (s.tool === 'point') {
    if (s.steps.length > 0) {
      const last = s.steps[s.steps.length - 1];
      const ids = last.kind === 'items' ? last.ids : [last.id];
      return {
        undone: true,
        message: `POINT  Last point undone. ${startBody}`,
        patch: { steps: s.steps.slice(0, -1), removeIds: ids }
      };
    }
    return nothing(prefix);
  }

  if (s.tool === 'donut') {
    if (s.donutStep === 'centre' && s.steps.length > 0) {
      const last = s.steps[s.steps.length - 1];
      const ids = last.kind === 'items' ? last.ids : [last.id];
      return {
        undone: true,
        message: 'DONUT  Last donut undone. Specify centre of donut:',
        patch: { steps: s.steps.slice(0, -1), removeIds: ids }
      };
    }
    if (s.donutStep === 'centre') {
      return {
        undone: true,
        message: `DONUT  Stepped back. Specify outside diameter of donut <${s.donutOutside ?? 0}>:`,
        patch: { donutStep: 'outside' }
      };
    }
    if (s.donutStep === 'outside') {
      return {
        undone: true,
        message: `DONUT  Stepped back. Specify inside diameter of donut <${s.donutInside ?? 0}>:`,
        patch: { donutStep: 'inside' }
      };
    }
    return nothing(prefix);
  }

  if (s.tool === 'pline') {
    if (s.points.length > 1) {
      return {
        undone: true,
        message: 'PLINE  Last point undone. Specify next point or [Close], Enter to finish:',
        patch: { points: s.points.slice(0, -1) }
      };
    }
    if (s.points.length === 1) {
      return { undone: true, message: `PLINE  Start point undone. ${startBody}`, patch: { points: [] } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'area' || s.tool === 'trace') {
    if (s.tool === 'area' && s.objectMode) {
      return { undone: true, message: `AREA  Stepped back. ${startBody}`, patch: { objectMode: false } };
    }
    if (s.points.length > 1) {
      return {
        undone: true,
        message: `${prefix}  Last point undone. Specify next corner point or press Enter to close:`,
        patch: { points: s.points.slice(0, -1) }
      };
    }
    if (s.points.length === 1) {
      return { undone: true, message: `${prefix}  First corner undone. ${startBody}`, patch: { points: [] } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'revcloud' || s.tool === 'wipeout') {
    if (s.tool === 'revcloud' && (s.cloudAskStep === 'arc' || s.cloudAskStep === 'object')) {
      return { undone: true, message: `REVCLOUD  Stepped back. ${startBody}`, patch: { clearCloudAsk: true } };
    }
    if (s.cloudPoly) {
      if (s.points.length > 1) {
        const next = s.points.slice(0, -1);
        return {
          undone: true,
          message: `${prefix}  Last point undone. Specify next point${next.length >= 3 ? ', Enter or C to close' : ''}:`,
          patch: { points: next }
        };
      }
      if (s.points.length === 1) {
        return { undone: true, message: `${prefix}  First point undone. Specify first point:`, patch: { points: [] } };
      }
      return nothing(prefix);
    }
    if (s.points.length > 0) {
      return { undone: true, message: `${prefix}  First corner undone. ${startBody}`, patch: { points: [] } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'tray' || s.tool === 'cable' || s.tool === 'em' || s.tool === 'xclip') {
    if (s.tool === 'xclip' && s.xClipOutline) {
      return { undone: true, message: `XCLIP  Stepped back. ${startBody}`, patch: { clearXClipOutline: true } };
    }
    if (s.points.length > 1) {
      const next = s.points.slice(0, -1);
      const tail = next.length >= 2 ? ', Enter to finish' : '';
      const msg = s.tool === 'em'
        ? `EM  Last point undone. Specify next point of the escape route${tail}:`
        : s.tool === 'xclip'
          ? `XCLIP  Last corner undone. Next corner${tail}:`
          : `${prefix}  Last point undone. Specify next point${tail}:`;
      return { undone: true, message: msg, patch: { points: next } };
    }
    if (s.points.length === 1) {
      const body = s.tool === 'cable' && s.cableStartPrompt ? promptBody(s.cableStartPrompt) : startBody;
      return { undone: true, message: `${prefix}  Start point undone. ${body}`, patch: { points: [] } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'crop') {
    if (s.cropStep === 'outline') {
      if (s.points.length > 1) {
        const next = s.points.slice(0, -1);
        return {
          undone: true,
          message: `CROP  Last corner undone. Next corner${next.length >= 2 ? ', Enter to finish' : ''}:`,
          patch: { points: next }
        };
      }
      if (s.points.length === 1) {
        return { undone: true, message: `CROP  First corner undone. ${CROP_OUTLINE_BODY}`, patch: { points: [] } };
      }
    }
    if (s.cropStep === 'radius') {
      return { undone: true, message: 'CROP  Stepped back. Centre of the circle:', patch: { cropStep: 'centre' } };
    }
    if (s.cropStep === 'centre' || s.cropStep === 'object') {
      return { undone: true, message: `CROP  Stepped back. ${CROP_OUTLINE_BODY}`, patch: { cropStep: 'outline' } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'dist') {
    if (s.points.length > 0) {
      return { undone: true, message: `DI  First point undone. ${startBody}`, patch: { points: [] } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'rect' || s.tool === 'polygon' || s.tool === 'zoomwin' || s.tool === 'mleader' || s.tool === 'leader') {
    if (s.points.length > 0) {
      return { undone: true, message: `${prefix}  First point undone. ${startBody}`, patch: { points: [] } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'circle' || s.tool === 'circled' || s.tool === 'circle2p') {
    if (s.points.length > 0) {
      return {
        undone: true,
        message: `CIRCLE  Point undone. ${startBody}`,
        patch: { points: [], ...(s.tool === 'circle' ? { clearCircleDia: true } : {}) }
      };
    }
    return nothing(prefix);
  }

  if (s.tool === 'circle3p' || s.tool === 'arc' || s.tool === 'arcsce' || s.tool === 'ellipse' || s.tool === 'arl') {
    if (s.points.length >= 2) {
      const next = s.points.slice(0, -1);
      const second = s.tool === 'circle3p' ? 'Specify second point on the circle:'
        : s.tool === 'arc' ? 'Specify second point:'
          : s.tool === 'arcsce' ? 'Specify center point:'
            : s.tool === 'ellipse' ? (s.ellAxis ? 'Specify other end of the axis:' : 'Specify end of the axis:')
              : 'Click the end of the line:';
      return { undone: true, message: `${prefix}  Point undone. ${second}`, patch: { points: next } };
    }
    if (s.points.length === 1) {
      return { undone: true, message: `${prefix}  First point undone. ${startBody}`, patch: { points: [] } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'mtext') {
    if (s.mtAskStep === 'height' || s.mtAskStep === 'just' || s.mtAskStep === 'width') {
      return { undone: true, message: 'MTEXT  Stepped back. Opposite corner or [Height/Justify/Width]:', patch: { clearMtAsk: true } };
    }
    if (s.points.length > 0) {
      return { undone: true, message: `MTEXT  First corner undone. ${startBody}`, patch: { points: [] } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'dim' || s.tool === 'dimlin' || s.tool === 'dimal') {
    if (s.tool === 'dim' && s.radPick) {
      return { undone: true, message: `DIM  Selection undone. ${startBody}`, patch: { clearRadPick: true } };
    }
    if (s.points.length >= 2) {
      return {
        undone: true,
        message: `${prefix}  Second point undone. Specify second extension line origin:`,
        patch: { points: s.points.slice(0, -1) }
      };
    }
    if (s.points.length === 1) {
      return { undone: true, message: `${prefix}  First point undone. ${startBody}`, patch: { points: [] } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'dimrad' || s.tool === 'dimdia') {
    if (s.radPick) return { undone: true, message: `${prefix}  Selection undone. ${startBody}`, patch: { clearRadPick: true } };
    return nothing(prefix);
  }

  if (s.tool === 'dimarc') {
    if (s.arcPick) return { undone: true, message: `DIMARC  Selection undone. ${startBody}`, patch: { clearArcPick: true } };
    return nothing(prefix);
  }

  if (s.tool === 'dimjog') {
    if (s.jogHasOverride) {
      return { undone: true, message: 'DIMJOGGED  Center override undone. Specify center location override:', patch: { jogBack: 'override' } };
    }
    if (s.jogPick) {
      return { undone: true, message: `DIMJOGGED  Selection undone. ${startBody}`, patch: { jogBack: 'all' } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'dimord') {
    if (s.ordActive) return { undone: true, message: `DIMORDINATE  Point undone. ${startBody}`, patch: { clearOrdPick: true } };
    return nothing(prefix);
  }

  if (s.tool === 'dimang') {
    if (s.angState === 'vp1p2') return { undone: true, message: 'DIMANGULAR  Second endpoint undone. Specify second angle endpoint:', patch: { angBack: 'p2' } };
    if (s.angState === 'vp1') return { undone: true, message: 'DIMANGULAR  First endpoint undone. Specify first angle endpoint:', patch: { angBack: 'p1' } };
    if (s.angState === 'v') return { undone: true, message: 'DIMANGULAR  Vertex undone. Specify angle vertex:', patch: { angBack: 'v' } };
    if (s.angState && s.angState !== 'none') return { undone: true, message: `DIMANGULAR  Selection undone. ${startBody}`, patch: { angBack: 'all' } };
    return nothing(prefix);
  }

  if (s.tool === 'centerline') {
    if (s.clFirst) return { undone: true, message: `CENTERLINE  First line undone. ${startBody}`, patch: { clearClFirst: true } };
    return nothing(prefix);
  }

  if (s.tool === 'angle') {
    if (s.angleSecond) return { undone: true, message: `ANGLE  First line undone. ${startBody}`, patch: { angleBack: true } };
    return nothing(prefix);
  }

  if (s.tool === 'measuregeom') {
    if (s.mgState === 'angleSecond') return { undone: true, message: 'MEASUREGEOM  First line undone. Select arc or first line:', patch: { mgBack: 'first' } };
    if (s.mgState === 'angle' || s.mgState === 'radius') return { undone: true, message: `MEASUREGEOM  Stepped back. ${startBody}`, patch: { mgBack: 'choose' } };
    return nothing(prefix);
  }

  if (s.tool === 'copy') {
    if (s.steps.length > 0) {
      const last = s.steps[s.steps.length - 1];
      const ids = last.kind === 'items' ? last.ids : [last.id];
      return {
        undone: true,
        message: 'COPY  Last copy undone. Specify second point:',
        patch: { steps: s.steps.slice(0, -1), removeIds: ids }
      };
    }
    if (s.points.length > 0) {
      return { undone: true, message: 'COPY  Base point undone. Specify base point:', patch: { points: [] } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'move') {
    if (s.points.length > 0) return { undone: true, message: 'MOVE  Base point undone. Specify base point:', patch: { points: [] } };
    return nothing(prefix);
  }

  if (s.tool === 'rotate') {
    if (s.rotOpt?.ref) {
      const next = stepBackRotateRef(s.rotOpt);
      if (next) return { undone: true, message: `ROTATE  Stepped back. ${promptBody(rotatePrompt(next))}`, patch: { rotOpt: next } };
    }
    if (s.points.length > 0) {
      return { undone: true, message: 'ROTATE  Base point undone. Specify base point:', patch: { points: [], rotOpt: null } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'mirror') {
    if (s.edAsk === 'erase' && s.points.length >= 2) {
      return {
        undone: true,
        message: 'MIRROR  Second point undone. Specify second point of the mirror line:',
        patch: { edAsk: null, points: [s.points[0]] }
      };
    }
    if (s.points.length > 0) {
      return { undone: true, message: 'MIRROR  First point undone. Specify first point of the mirror line:', patch: { points: [] } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'scale') {
    if (s.scaleOpt?.ref) {
      const next = stepBackScaleRef(s.scaleOpt);
      if (next) {
        return {
          undone: true,
          message: `SCALE  Stepped back. ${promptBody(scalePrompt(s.edScaleFactor ?? '1', next))}`,
          patch: { scaleOpt: next }
        };
      }
    }
    if (s.edAsk === 'factor' && s.points.length > 0) {
      return { undone: true, message: 'SCALE  Base point undone. Specify base point:', patch: { edAsk: null, points: [], scaleOpt: null } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'align') {
    if (s.edAsk === 'ascale' && s.points.length > 0) {
      const next = s.points.slice(0, -1);
      return { undone: true, message: `ALIGN  Last point undone. ${ALIGN_BODY[next.length] ?? ALIGN_BODY[3]}`, patch: { edAsk: null, points: next } };
    }
    if (s.points.length > 0) {
      const next = s.points.slice(0, -1);
      return { undone: true, message: `ALIGN  Last point undone. ${ALIGN_BODY[next.length] ?? ALIGN_BODY[0]}`, patch: { points: next } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'stretch') {
    if (s.points.length > 0) return { undone: true, message: 'STRETCH  Base point undone. Specify base point:', patch: { points: [] } };
    if (s.stretchBox) return { undone: true, message: `STRETCH  Window undone. ${startBody}`, patch: { clearStretchBox: true } };
    return nothing(prefix);
  }

  if (s.tool === 'offset' || s.tool === 'fillet' || s.tool === 'chamfer' || s.tool === 'break') {
    if (s.edStep) return { undone: true, message: `${prefix}  Selection undone. ${startBody}`, patch: { clearEdStep: true } };
    if (s.tool === 'chamfer' && s.edAsk === 'd2') {
      return { undone: true, message: 'CHAMFER  Stepped back. Specify first chamfer distance:', patch: { edAsk: 'd1' } };
    }
    if ((s.tool === 'fillet' && s.edAsk === 'radius') || (s.tool === 'chamfer' && s.edAsk === 'd1')) {
      return { undone: true, message: `${prefix}  Stepped back. ${startBody}`, patch: { edAsk: null } };
    }
    return nothing(prefix);
  }

  if (s.tool === 'tcen') {
    if (s.points.length > 0) return { undone: true, message: 'TCEN  First point undone. Specify first point:', patch: { points: [] } };
    return nothing(prefix);
  }

  return nothing(prefix);
}
