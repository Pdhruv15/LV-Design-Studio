import { toDxf, type DxfBlock, type DxfPrimitive } from '../docs/dxf';

/** The two floor plans of the sample G+1 villa (18 × 14 m on wall centrelines, 200 mm walls), drawn from one list of rooms
 * and walls, in millimetres. The project keeps the same rooms, so the plan, the room schedule and the lighting agree.
 * `npm run samples` writes the drawings to electron/samples, from where the app opens them. */
export const PLAN_W = 18, PLAN_H = 14; // metres
const WALL = 0.2;

/** A room between wall centrelines (metres): its room type, the lighting circuit it is on and its luminaire. */
export interface PlanRoom { name: string; type: string; box: [x1: number, y1: number, x2: number, y2: number]; circuit: string; luminaire: 'dl10' | 'dl18'; /** How far up the room its name stands (0–1), clear of the lights. */ nameAt?: number }
/** A wall on its centreline with openings [from its start (m), width (m), what stands in it]. */
type Wall = [x1: number, y1: number, x2: number, y2: number, openings?: [number, number, 'door' | 'open'][]];
export interface VillaPlan { file: string; level: string; title: string; rooms: PlanRoom[]; walls: Wall[]; boards: [id: string, x: number, y: number][]; labels: [text: string, x: number, y: number][] }

const STAIR: PlanRoom['box'] = [9.8, 7.2, 12.6, 11.4];

export const GROUND_PLAN: VillaPlan = {
  file: 'villa-ground-floor.dxf', level: 'G', title: 'G+1 VILLA - GROUND FLOOR PLAN (SAMPLE, NOT FOR CONSTRUCTION)',
  rooms: [
    { name: 'Garage', type: 'parking', box: [0, 0, 6.6, 5.4], circuit: 'DB-GF-B2', luminaire: 'dl18' },
    { name: "Driver's room", type: 'bedroom', box: [6.6, 0, 9.8, 3.2], circuit: 'DB-GF-Y2', luminaire: 'dl10' },
    { name: 'Electrical room', type: 'plant', box: [6.6, 3.2, 8.2, 5.4], circuit: 'DB-GF-B2', luminaire: 'dl10' },
    { name: 'Powder room', type: 'bathroom', box: [8.2, 3.2, 9.8, 5.4], circuit: 'DB-GF-R1', luminaire: 'dl10' },
    { name: 'Entrance hall', type: 'lobby', box: [9.8, 0, 12, 5.4], circuit: 'DB-GF-Y1', luminaire: 'dl10' },
    { name: 'Majlis', type: 'living', box: [12, 0, 18, 5.4], circuit: 'DB-GF-R1', luminaire: 'dl18' },
    { name: 'Ground floor corridor', type: 'lobby', box: [0, 5.4, 18, 7.2], circuit: 'DB-GF-Y1', luminaire: 'dl10' },
    { name: "Maid's room", type: 'bedroom', box: [0, 7.2, 3.4, 10.4], circuit: 'DB-GF-Y2', luminaire: 'dl10' },
    { name: "Maid's bathroom", type: 'bathroom', box: [0, 10.4, 3.4, 12], circuit: 'DB-GF-Y2', luminaire: 'dl10' },
    { name: 'Pump room', type: 'plant', box: [0, 12, 3.4, 14], circuit: 'DB-GF-B2', luminaire: 'dl18' },
    { name: 'Guest bedroom', type: 'bedroom', box: [3.4, 7.2, 6.8, 12], circuit: 'DB-GF-R2', luminaire: 'dl10' },
    { name: 'Guest bathroom', type: 'bathroom', box: [3.4, 12, 6.8, 14], circuit: 'DB-GF-R2', luminaire: 'dl10' },
    { name: 'Kitchen', type: 'kitchen', box: [6.8, 7.2, 9.8, 14], circuit: 'DB-GF-B1', luminaire: 'dl18' },
    { name: 'Laundry', type: 'store', box: [9.8, 11.4, 12.6, 14], circuit: 'DB-GF-B1', luminaire: 'dl18' },
    { name: 'Living room', type: 'living', box: [12.6, 7.2, 18, 14], circuit: 'DB-GF-Y1', luminaire: 'dl18' }
  ],
  walls: [
    [0, 0, 18, 0, [[0.8, 5, 'open'], [7.7, 0.9, 'door'], [10.3, 1.2, 'door']]], [18, 0, 18, 14], [0, 14, 18, 14], [0, 0, 0, 14, [[12.5, 0.9, 'door']]],
    [0, 5.4, 18, 5.4, [[5.2, 0.9, 'door'], [6.95, 0.9, 'door'], [10, 1.8, 'open']]],
    [0, 7.2, 18, 7.2, [[1.2, 0.9, 'door'], [4.6, 0.9, 'door'], [7.8, 0.9, 'door'], [10, 2.4, 'open'], [14.5, 1.2, 'door']]],
    [6.6, 0, 6.6, 5.4], [9.8, 0, 9.8, 5.4, [[4, 0.8, 'door']]], [12, 0, 12, 5.4, [[2, 1, 'door']]], [6.6, 3.2, 9.8, 3.2], [8.2, 3.2, 8.2, 5.4],
    [3.4, 7.2, 3.4, 14], [6.8, 7.2, 6.8, 14], [9.8, 7.2, 9.8, 14, [[5, 0.8, 'door']]], [12.6, 7.2, 12.6, 14],
    [0, 10.4, 3.4, 10.4, [[1.2, 0.8, 'door']]], [0, 12, 3.4, 12], [3.4, 12, 6.8, 12, [[1.2, 0.8, 'door']]], [9.8, 11.4, 12.6, 11.4]
  ],
  boards: [['MDB-1', 7.4, 3.6], ['DB-GF', 9.2, 7]],
  labels: [['STAIR UP', 11.2, 9.6]]
};

export const FIRST_PLAN: VillaPlan = {
  file: 'villa-first-floor.dxf', level: '1', title: 'G+1 VILLA - FIRST FLOOR PLAN (SAMPLE, NOT FOR CONSTRUCTION)',
  rooms: [
    { name: 'Family lounge', type: 'living', box: [12, 0, 18, 5.4], circuit: 'DB-FF-B1', luminaire: 'dl18' },
    { name: 'First floor corridor', type: 'lobby', box: [4.8, 5.4, 18, 7.2], circuit: 'DB-FF-Y2', luminaire: 'dl10' },
    { name: 'Stair', type: 'lobby', box: STAIR, circuit: 'DB-FF-Y2', luminaire: 'dl10' },
    { name: 'Bedroom 1', type: 'bedroom', box: [12.6, 7.2, 18, 14], circuit: 'DB-FF-R1', luminaire: 'dl10' },
    { name: 'Bathroom 1', type: 'bathroom', box: [9.8, 11.4, 12.6, 14], circuit: 'DB-FF-R1', luminaire: 'dl10' },
    { name: 'Bedroom 2', type: 'bedroom', box: [4.8, 7.2, 9.8, 14], circuit: 'DB-FF-Y1', luminaire: 'dl10', nameAt: 0.5 },
    { name: 'Bathroom 2', type: 'bathroom', box: [2, 7.2, 4.8, 10.2], circuit: 'DB-FF-Y1', luminaire: 'dl10' }
  ],
  walls: [
    [12, 0, 18, 0], [18, 0, 18, 14], [4.8, 14, 18, 14], [12, 0, 12, 5.4],
    [4.8, 5.4, 18, 5.4, [[3.5, 1.2, 'door'], [9, 1.2, 'door']]], [4.8, 5.4, 4.8, 14, [[3, 0.8, 'door']]],
    [2, 7.2, 18, 7.2, [[4.5, 0.9, 'door'], [8, 2.4, 'open'], [12.5, 0.9, 'door']]],
    [2, 7.2, 2, 10.2], [2, 10.2, 4.8, 10.2], [9.8, 7.2, 9.8, 14], [12.6, 7.2, 12.6, 14, [[5, 0.8, 'door']]], [9.8, 11.4, 12.6, 11.4]
  ],
  boards: [['DB-FF', 5.4, 7]],
  labels: [['STAIR DOWN', 11.2, 9.6], ['BALCONY', 9.3, 4.2], ['LOWER ROOF', 3.4, 2.8]]
};
export const VILLA_PLANS = [GROUND_PLAN, FIRST_PLAN];

const round = (v: number) => Math.round(v * 1000) / 1000;
/** A room's outline at its wall faces (metres). */
export function roomOutline({ box: [x1, y1, x2, y2] }: Pick<PlanRoom, 'box'>): [number, number][] {
  const t = WALL / 2, [a, b, c, d] = [x1 + t, y1 + t, x2 - t, y2 - t].map(round);
  return [[a, b], [c, b], [c, d], [a, d]];
}

const BOARD: DxfBlock = {
  name: 'DB-PANEL', items: [{ type: 'polyline', layer: '0', points: [[-400, -100], [400, -100], [400, 100], [-400, 100]], closed: true }],
  attdefs: [{ tag: 'TAG', prompt: 'Board', value: '', x: 0, y: 160, height: 150, align: 'center' }]
};
const LAYERS = { 'A-WALL': 8, 'A-DOOR': 30, 'A-ROOM': 9, 'A-ROOM-NAME': 7, 'A-STAIR': 8, 'E-BOARD': 1, NOTES: 7 };

/** The plan as a DXF drawing in millimetres. */
export function villaPlanDxf(plan: VillaPlan): string {
  const out: DxfPrimitive[] = [];
  const line = (layer: string, a: [number, number], b: [number, number]) => out.push({ type: 'line', layer, x1: a[0] * 1000, y1: a[1] * 1000, x2: b[0] * 1000, y2: b[1] * 1000 });
  const text = (layer: string, x: number, y: number, height: number, value: string) => out.push({ type: 'text', layer, x: x * 1000, y: y * 1000, height, text: value.toUpperCase(), align: 'center' });
  const mm = (pts: [number, number][]) => pts.map(([x, y]): [number, number] => [x * 1000, y * 1000]);
  for (const [x1, y1, x2, y2, openings = []] of plan.walls) {
    const flat = y1 === y2, length = flat ? x2 - x1 : y2 - y1, t = WALL / 2;
    const at = (s: number, off: number): [number, number] => (flat ? [x1 + s, y1 + off] : [x1 + off, y1 + s]);
    // Outside corners close: the two faces run half a wall past each end.
    let from = -t;
    for (const [s, width] of [...openings, [length + t, 0] as const]) {
      out.push({ type: 'polyline', layer: 'A-WALL', points: mm([at(from, -t), at(s, -t), at(s, t), at(from, t)]), closed: true });
      from = s + width;
    }
    for (const [s, width, what] of openings) if (what === 'door') {
      const hinge = at(s, t), leaf = at(s, t + width), end = at(s + width, t);
      line('A-DOOR', hinge, leaf);
      out.push({ type: 'polyline', layer: 'A-DOOR', points: mm([leaf, end]), bulges: [(flat ? -1 : 1) * Math.tan(Math.PI / 8), 0] });
    }
  }
  for (const r of plan.rooms) {
    const [x1, y1, x2, y2] = r.box, narrow = x2 - x1 < 3;
    out.push({ type: 'polyline', layer: 'A-ROOM', points: mm(roomOutline(r)), closed: true });
    if (r.name !== 'Stair') text('A-ROOM-NAME', (x1 + x2) / 2, y1 + (y2 - y1) * (r.nameAt ?? (y2 - y1 < 2.1 ? 0.2 : 0.38)), Math.min(200, ((x2 - x1 - 0.4) * 1000) / (r.name.length * 0.65), narrow ? 150 : 200), r.name);
  }
  const [sx1, sy1, sx2, sy2] = STAIR;
  for (let y = sy1 + 0.9; y < sy2 - 0.3; y += 0.3) if (Math.abs(y - 9.7) > 0.3) line('A-STAIR', [sx1 + 0.1, round(y)], [sx2 - 0.1, round(y)]);
  for (const [value, x, y] of plan.labels) text('NOTES', x, y, 150, value);
  if (plan.level === '1') { // the balcony parapet and the edge of the ground floor below
    out.push({ type: 'polyline', layer: 'NOTES', points: mm([[6.6, 5.3], [6.6, 3.2], [11.9, 3.2]]) });
    out.push({ type: 'polyline', layer: 'NOTES', points: mm([[11.9, 0], [0, 0], [0, 14], [4.7, 14]]) });
  }
  for (const [id, x, y] of plan.boards) out.push({ type: 'insert', layer: 'E-BOARD', name: BOARD.name, x: x * 1000, y: y * 1000, block: BOARD, attribs: [{ tag: 'TAG', value: id, x: x * 1000, y: y * 1000 + 160, height: 150, align: 'center' }] });
  text('NOTES', PLAN_W / 2, -1, 250, plan.title);
  return toDxf(out, LAYERS, { insunits: 4 });
}
