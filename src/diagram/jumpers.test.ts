import { describe, expect, it } from 'vitest';
import { jumperPaths, type Point } from './jumpers';

const across: Point[] = [[0, 10], [100, 10]];
const down = (x: number): Point[] => [[x, 0], [x, 20]];
const arcs = (d: string) => (d.match(/A/g) ?? []).length;

describe('jumperPaths', () => {
  it('hops the horizontal line over a crossing vertical, which stays straight', () => {
    const [h, v] = jumperPaths([across, down(50)]);
    expect(h).toBe('M0 10 L45 10 A5 5 0 0 1 50 5 A5 5 0 0 1 55 10 L100 10');
    expect(v).toBe('M50 0 L50 20');
  });
  it('hops over the top when the line runs right to left', () => {
    expect(jumperPaths([[[100, 10], [0, 10]], down(50)])[0]).toBe('M100 10 L55 10 A5 5 0 0 0 50 5 A5 5 0 0 0 45 10 L0 10');
  });
  it('draws no arc where lines join, meet at a corner or run along each other', () => {
    expect(jumperPaths([across, [[50, 10], [50, 30]]]).every((d) => !arcs(d))).toBe(true); // tee
    expect(jumperPaths([across, [[100, 0], [100, 20]]]).every((d) => !arcs(d))).toBe(true); // end
    expect(jumperPaths([across, [[50, 0], [50, 10], [60, 10]]]).every((d) => !arcs(d))).toBe(true); // corner
    expect(jumperPaths([across, [[20, 10], [80, 10]]]).every((d) => !arcs(d))).toBe(true); // overlap
    expect(jumperPaths([across, down(50)], [[50, 10]]).every((d) => !arcs(d))).toBe(true); // junction dot
  });
  it('merges crossings closer than a diameter into one longer hop', () => {
    expect(jumperPaths([across, down(50), down(58)])[0]).toBe('M0 10 L45 10 A5 5 0 0 1 50 5 L58 5 A5 5 0 0 1 63 10 L100 10');
    expect(arcs(jumperPaths([across, down(50), down(62)])[0])).toBe(4);
  });
  it('hops over a slanted line', () => {
    expect(arcs(jumperPaths([across, [[40, 0], [60, 20]]])[0])).toBe(2);
  });
});
