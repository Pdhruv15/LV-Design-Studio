import { typedPoint } from './cadSketch';

/** Pure command-line option state, prompts, step transitions and preview math for Design CAD's ROTATE and SCALE
 * [Copy/Reference] options. */

type Pt = [number, number];

export type RotateRef =
  | { step: 'ang' }
  | { step: 'p2'; p1: Pt }
  | { step: 'new'; refAngle: number }
  | { step: 'newP1'; refAngle: number }
  | { step: 'newP2'; refAngle: number; newP1: Pt };

export type RotateOpt = { copy: boolean; ref?: RotateRef };

export type ScaleRef =
  | { step: 'len' }
  | { step: 'p2'; p1: Pt }
  | { step: 'new'; refLen: number }
  | { step: 'newP1'; refLen: number }
  | { step: 'newP2'; refLen: number; newP1: Pt };

export type ScaleOpt = { copy: boolean; ref?: ScaleRef };

export type RotateStepResult =
  | { kind: 'stay'; opt: RotateOpt; messages: string[]; echo?: string }
  | { kind: 'apply'; angle: number; copy: boolean; echo?: string }
  | { kind: 'pass' };

export type ScaleStepResult =
  | { kind: 'stay'; opt: ScaleOpt; messages: string[]; echo?: string }
  | { kind: 'apply'; factor: number; saveFactor?: string; copy: boolean; echo?: string }
  | { kind: 'pass' };

const EPS = 1e-9;
const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const degToRad = (deg: number) => (deg * Math.PI) / 180;
const isNum = (s: string) => /^-?(?:\d+\.?\d*|\.\d+)$/.test(s.trim());
const isCoord = (s: string) => /[,<]/.test(s);

/** The current ROTATE prompt at or after the angle step. */
export function rotatePrompt(opt?: RotateOpt | null, grip = false): string {
  const pre = grip ? 'ROTATE  About the grip. ' : 'ROTATE  ';
  if (!opt?.ref) {
    return opt?.copy
      ? `${pre}Copy — specify rotation angle (degrees) or [Reference]:`
      : `${pre}Specify rotation angle (degrees) or [Copy/Reference]:`;
  }
  switch (opt.ref.step) {
    case 'ang': return 'ROTATE  Specify reference angle <0>:';
    case 'p2': return 'ROTATE  Specify second point:';
    case 'new': return 'ROTATE  Specify new angle (degrees) or [Points]:';
    case 'newP1': return 'ROTATE  Specify first point:';
    case 'newP2': return 'ROTATE  Specify second point:';
  }
}

/** The current SCALE prompt at or after the scale-factor step. */
export function scalePrompt(factor: string, opt?: ScaleOpt | null): string {
  if (!opt?.ref) {
    return opt?.copy
      ? `SCALE  Copy — specify scale factor or [Reference] <${factor}>:`
      : `SCALE  Specify scale factor or [Copy/Reference] <${factor}>:`;
  }
  switch (opt.ref.step) {
    case 'len': return 'SCALE  Specify reference length <1>:';
    case 'p2': return 'SCALE  Specify second point:';
    case 'new': return 'SCALE  Specify new length or [Points]:';
    case 'newP1': return 'SCALE  Specify first point:';
    case 'newP2': return 'SCALE  Specify second point:';
  }
}

/** Point click after ROTATE's base point has been picked. */
export function rotateClick(base: Pt, at: Pt, opt?: RotateOpt | null): RotateStepResult {
  const cur: RotateOpt = opt ?? { copy: false };
  if (!cur.ref) return { kind: 'apply', angle: Math.atan2(at[1] - base[1], at[0] - base[0]), copy: cur.copy };
  switch (cur.ref.step) {
    case 'ang': {
      const next: RotateOpt = { copy: cur.copy, ref: { step: 'p2', p1: at } };
      return { kind: 'stay', opt: next, messages: [rotatePrompt(next)] };
    }
    case 'p2': {
      if (dist(cur.ref.p1, at) < EPS) return { kind: 'stay', opt: cur, messages: ['ROTATE  The two points are the same. Specify second point:'] };
      const refAngle = Math.atan2(at[1] - cur.ref.p1[1], at[0] - cur.ref.p1[0]);
      const next: RotateOpt = { copy: cur.copy, ref: { step: 'new', refAngle } };
      return { kind: 'stay', opt: next, messages: [rotatePrompt(next)] };
    }
    case 'new': {
      if (dist(base, at) < EPS) return { kind: 'stay', opt: cur, messages: ['ROTATE  Pick a point away from the base point. Specify new angle (degrees) or [Points]:'] };
      const newAngle = Math.atan2(at[1] - base[1], at[0] - base[0]);
      return { kind: 'apply', angle: newAngle - cur.ref.refAngle, copy: cur.copy };
    }
    case 'newP1': {
      const next: RotateOpt = { copy: cur.copy, ref: { step: 'newP2', refAngle: cur.ref.refAngle, newP1: at } };
      return { kind: 'stay', opt: next, messages: [rotatePrompt(next)] };
    }
    case 'newP2': {
      if (dist(cur.ref.newP1, at) < EPS) return { kind: 'stay', opt: cur, messages: ['ROTATE  The two points are the same. Specify second point:'] };
      const newAngle = Math.atan2(at[1] - cur.ref.newP1[1], at[0] - cur.ref.newP1[0]);
      return { kind: 'apply', angle: newAngle - cur.ref.refAngle, copy: cur.copy };
    }
  }
}

/** Typed input after ROTATE's base point has been picked. */
export function rotateTyped(raw: string, base: Pt, cursor: Pt | null, opt?: RotateOpt | null): RotateStepResult {
  const trimmed = raw.trim(), c = trimmed.toUpperCase();
  const cur: RotateOpt = opt ?? { copy: false };
  const withEcho = (r: RotateStepResult): RotateStepResult => (r.kind === 'pass' ? r : { ...r, echo: `  ${trimmed}` });
  if (!cur.ref) {
    if (c === 'C' || c === 'COPY') {
      const next: RotateOpt = { copy: true };
      return { kind: 'stay', opt: next, messages: ['ROTATE  Rotating a copy of the selected objects.', rotatePrompt(next)] };
    }
    if (c === 'R' || c === 'REFERENCE') {
      const next: RotateOpt = { copy: cur.copy, ref: { step: 'ang' } };
      return { kind: 'stay', opt: next, messages: [rotatePrompt(next)] };
    }
    if (isNum(c)) return { kind: 'apply', angle: degToRad(Number(c)), copy: cur.copy };
    if (isCoord(trimmed)) {
      const p = typedPoint(trimmed, base, cursor);
      if (p) return withEcho(rotateClick(base, p, cur));
    }
    return { kind: 'pass' };
  }
  switch (cur.ref.step) {
    case 'ang': {
      if (!c) {
        const next: RotateOpt = { copy: cur.copy, ref: { step: 'new', refAngle: 0 } };
        return { kind: 'stay', opt: next, messages: [rotatePrompt(next)] };
      }
      if (isNum(c)) {
        const next: RotateOpt = { copy: cur.copy, ref: { step: 'new', refAngle: degToRad(Number(c)) } };
        return { kind: 'stay', opt: next, messages: [rotatePrompt(next)] };
      }
      if (isCoord(trimmed)) {
        const p = typedPoint(trimmed, base, cursor);
        if (p) return withEcho(rotateClick(base, p, cur));
      }
      return { kind: 'stay', opt: cur, messages: [`ROTATE  Type an angle in degrees or pick two points. ${rotatePrompt(cur)}`] };
    }
    case 'p2': {
      const p = typedPoint(trimmed, cur.ref.p1, cursor);
      if (p) return withEcho(rotateClick(base, p, cur));
      return { kind: 'stay', opt: cur, messages: [rotatePrompt(cur)] };
    }
    case 'new': {
      if (c === 'P' || c === 'POINTS') {
        const next: RotateOpt = { copy: cur.copy, ref: { step: 'newP1', refAngle: cur.ref.refAngle } };
        return { kind: 'stay', opt: next, messages: [rotatePrompt(next)] };
      }
      if (isNum(c)) return { kind: 'apply', angle: degToRad(Number(c)) - cur.ref.refAngle, copy: cur.copy };
      if (isCoord(trimmed)) {
        const p = typedPoint(trimmed, base, cursor);
        if (p) return withEcho(rotateClick(base, p, cur));
      }
      return { kind: 'stay', opt: cur, messages: [`ROTATE  Type an angle in degrees, pick a point, or P for two points. ${rotatePrompt(cur)}`] };
    }
    case 'newP1': {
      if (isCoord(trimmed)) {
        const p = typedPoint(trimmed, base, cursor);
        if (p) return withEcho(rotateClick(base, p, cur));
      }
      return { kind: 'stay', opt: cur, messages: [rotatePrompt(cur)] };
    }
    case 'newP2': {
      const p = typedPoint(trimmed, cur.ref.newP1, cursor);
      if (p) return withEcho(rotateClick(base, p, cur));
      return { kind: 'stay', opt: cur, messages: [rotatePrompt(cur)] };
    }
  }
}

/** Point click after SCALE's base point has been picked. */
export function scaleClick(base: Pt, at: Pt, defaultFactor: string, opt?: ScaleOpt | null): ScaleStepResult {
  const cur: ScaleOpt = opt ?? { copy: false };
  if (!cur.ref) {
    const k = Number(defaultFactor);
    if (!(k > 0)) return { kind: 'stay', opt: cur, messages: [`SCALE  The factor must be above 0. ${scalePrompt(defaultFactor, cur)}`] };
    return { kind: 'apply', factor: k, saveFactor: defaultFactor, copy: cur.copy };
  }
  switch (cur.ref.step) {
    case 'len': {
      const next: ScaleOpt = { copy: cur.copy, ref: { step: 'p2', p1: at } };
      return { kind: 'stay', opt: next, messages: [scalePrompt(defaultFactor, next)] };
    }
    case 'p2': {
      const d = dist(cur.ref.p1, at);
      if (!(d > EPS)) return { kind: 'stay', opt: cur, messages: ['SCALE  The two points are the same. Specify second point:'] };
      const next: ScaleOpt = { copy: cur.copy, ref: { step: 'new', refLen: d } };
      return { kind: 'stay', opt: next, messages: [scalePrompt(defaultFactor, next)] };
    }
    case 'new': {
      const d = dist(base, at);
      if (!(d > EPS)) return { kind: 'stay', opt: cur, messages: ['SCALE  Pick a point away from the base point. Specify new length or [Points]:'] };
      return { kind: 'apply', factor: d / cur.ref.refLen, copy: cur.copy };
    }
    case 'newP1': {
      const next: ScaleOpt = { copy: cur.copy, ref: { step: 'newP2', refLen: cur.ref.refLen, newP1: at } };
      return { kind: 'stay', opt: next, messages: [scalePrompt(defaultFactor, next)] };
    }
    case 'newP2': {
      const d = dist(cur.ref.newP1, at);
      if (!(d > EPS)) return { kind: 'stay', opt: cur, messages: ['SCALE  The two points are the same. Specify second point:'] };
      return { kind: 'apply', factor: d / cur.ref.refLen, copy: cur.copy };
    }
  }
}

/** Typed input after SCALE's base point has been picked. */
export function scaleTyped(raw: string, base: Pt, cursor: Pt | null, defaultFactor: string, opt?: ScaleOpt | null): ScaleStepResult {
  const trimmed = raw.trim(), c = trimmed.toUpperCase();
  const cur: ScaleOpt = opt ?? { copy: false };
  const withEcho = (r: ScaleStepResult): ScaleStepResult => (r.kind === 'pass' ? r : { ...r, echo: `  ${trimmed}` });
  if (!cur.ref) {
    if (!c) {
      const k = Number(defaultFactor);
      if (!(k > 0)) return { kind: 'stay', opt: cur, messages: [`SCALE  The factor must be above 0. ${scalePrompt(defaultFactor, cur)}`] };
      return { kind: 'apply', factor: k, saveFactor: defaultFactor, copy: cur.copy };
    }
    if (c === 'C' || c === 'COPY') {
      const next: ScaleOpt = { copy: true };
      return { kind: 'stay', opt: next, messages: ['SCALE  Scaling a copy of the selected objects.', scalePrompt(defaultFactor, next)] };
    }
    if (c === 'R' || c === 'REFERENCE') {
      const next: ScaleOpt = { copy: cur.copy, ref: { step: 'len' } };
      return { kind: 'stay', opt: next, messages: [scalePrompt(defaultFactor, next)] };
    }
    if (isNum(c)) {
      const k = Number(c);
      if (!(k > 0)) return { kind: 'stay', opt: cur, messages: [`SCALE  The factor must be above 0. ${scalePrompt(defaultFactor, cur)}`] };
      return { kind: 'apply', factor: k, saveFactor: String(k), copy: cur.copy };
    }
    return { kind: 'pass' };
  }
  switch (cur.ref.step) {
    case 'len': {
      if (!c) {
        const next: ScaleOpt = { copy: cur.copy, ref: { step: 'new', refLen: 1 } };
        return { kind: 'stay', opt: next, messages: [scalePrompt(defaultFactor, next)] };
      }
      if (isNum(c)) {
        const d = Number(c);
        if (!(d > 0)) return { kind: 'stay', opt: cur, messages: [`SCALE  The length must be above 0. ${scalePrompt(defaultFactor, cur)}`] };
        const next: ScaleOpt = { copy: cur.copy, ref: { step: 'new', refLen: d } };
        return { kind: 'stay', opt: next, messages: [scalePrompt(defaultFactor, next)] };
      }
      if (isCoord(trimmed)) {
        const p = typedPoint(trimmed, base, cursor);
        if (p) return withEcho(scaleClick(base, p, defaultFactor, cur));
      }
      return { kind: 'stay', opt: cur, messages: [`SCALE  Type a length above 0 or pick two points. ${scalePrompt(defaultFactor, cur)}`] };
    }
    case 'p2': {
      const p = typedPoint(trimmed, cur.ref.p1, cursor);
      if (p) return withEcho(scaleClick(base, p, defaultFactor, cur));
      return { kind: 'stay', opt: cur, messages: [scalePrompt(defaultFactor, cur)] };
    }
    case 'new': {
      if (c === 'P' || c === 'POINTS') {
        const next: ScaleOpt = { copy: cur.copy, ref: { step: 'newP1', refLen: cur.ref.refLen } };
        return { kind: 'stay', opt: next, messages: [scalePrompt(defaultFactor, next)] };
      }
      if (isNum(c)) {
        const d = Number(c);
        if (!(d > 0)) return { kind: 'stay', opt: cur, messages: [`SCALE  The length must be above 0. ${scalePrompt(defaultFactor, cur)}`] };
        return { kind: 'apply', factor: d / cur.ref.refLen, copy: cur.copy };
      }
      if (isCoord(trimmed)) {
        const p = typedPoint(trimmed, base, cursor);
        if (p) return withEcho(scaleClick(base, p, defaultFactor, cur));
      }
      return { kind: 'stay', opt: cur, messages: [`SCALE  Type a length above 0, pick a point, or P for two points. ${scalePrompt(defaultFactor, cur)}`] };
    }
    case 'newP1': {
      if (isCoord(trimmed)) {
        const p = typedPoint(trimmed, base, cursor);
        if (p) return withEcho(scaleClick(base, p, defaultFactor, cur));
      }
      return { kind: 'stay', opt: cur, messages: [scalePrompt(defaultFactor, cur)] };
    }
    case 'newP2': {
      const p = typedPoint(trimmed, cur.ref.newP1, cursor);
      if (p) return withEcho(scaleClick(base, p, defaultFactor, cur));
      return { kind: 'stay', opt: cur, messages: [scalePrompt(defaultFactor, cur)] };
    }
  }
}

/** Live rotation angle (radians) for the shadow preview, or null while picking a reference angle. */
export function rotatePreviewAngle(base: Pt, cursor: Pt, typed: string, opt?: RotateOpt | null): number | null {
  const t = typed.trim();
  if (!opt?.ref) return t && isNum(t) ? degToRad(Number(t)) : Math.atan2(cursor[1] - base[1], cursor[0] - base[0]);
  if (opt.ref.step === 'new') {
    if (t && isNum(t)) return degToRad(Number(t)) - opt.ref.refAngle;
    return dist(base, cursor) < EPS ? null : Math.atan2(cursor[1] - base[1], cursor[0] - base[0]) - opt.ref.refAngle;
  }
  if (opt.ref.step === 'newP2') {
    return dist(opt.ref.newP1, cursor) < EPS ? null : Math.atan2(cursor[1] - opt.ref.newP1[1], cursor[0] - opt.ref.newP1[0]) - opt.ref.refAngle;
  }
  return null;
}

/** Live scale factor for the shadow preview, or null while picking a reference length. */
export function scalePreviewFactor(
  base: Pt,
  cursor: Pt,
  typed: readonly (string | undefined)[],
  defaultFactor: string,
  opt?: ScaleOpt | null
): number | null {
  const t = typed.map((x) => (x ?? '').trim()).find((x) => x && isNum(x));
  if (!opt?.ref) {
    const k = Number(t ?? defaultFactor);
    return k > 0 ? k : null;
  }
  if (opt.ref.step === 'new') {
    if (t) { const v = Number(t); return v > 0 ? v / opt.ref.refLen : null; }
    const d = dist(base, cursor);
    return d > EPS ? d / opt.ref.refLen : null;
  }
  if (opt.ref.step === 'newP2') {
    const d = dist(opt.ref.newP1, cursor);
    return d > EPS ? d / opt.ref.refLen : null;
  }
  return null;
}

/** Rubber line while picking the second point of a Reference angle or length. */
export function transformRubberLine(cursor: Pt, rotOpt?: RotateOpt | null, scaleOpt?: ScaleOpt | null): [Pt, Pt] | null {
  if (rotOpt?.ref?.step === 'p2') return [rotOpt.ref.p1, cursor];
  if (scaleOpt?.ref?.step === 'p2') return [scaleOpt.ref.p1, cursor];
  return null;
}
