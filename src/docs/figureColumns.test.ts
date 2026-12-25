import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { centreFigures, figureParts } from './figureColumns';
import { printDoc } from './printDoc';

const table = (...rows: string[]) => `<table><tbody>${rows.map((r) => `<tr>${r}</tr>`).join('')}</tbody></table>`;
/** Where the decimal point of each number cell stands, from the middle of the cell. */
const points = (html: string) => [...html.matchAll(/<td class="n[^"]*"(?: style="([^"]*)")?>(.*?)<\/td>/g)].flatMap(([, style = '', text]) => {
  const p = figureParts(text.replace(/<[^>]*>/g, '').replace('&lt;', '<'));
  const pad = (k: string) => Number(new RegExp(`--${k}:([\\d.]+)ch`).exec(style)?.[1] ?? 0);
  return p ? [(pad('l') + p.left - p.right - pad('r')) / 2] : [];
});

describe('number columns of a printed report', () => {
  it('puts the decimal points of a column in one line and leaves the text as it was', () => {
    const src = table(...['350', '43.7', '4.6', '1,234.5', '+0.55', '12 %', '&lt; 0.1 s'].map((v) => `<td>x</td><td class="n">${v}</td>`));
    const html = centreFigures(src);
    expect(points(html)).toHaveLength(7);
    for (const p of points(html)) expect(p).toBeCloseTo(points(html)[0], 2);
    expect(html.replace(/ style="[^"]*"/g, '')).toBe(src);
  });
  it('a column of like figures needs no space, and a note, range or dash is centred as it is', () => {
    expect(centreFigures(table('<td class="n">10</td>', '<td class="n">25</td>'))).not.toContain('style');
    const html = centreFigures(table('<td class="n">0.05</td>', '<td class="n">&gt; 500 (RCD)</td>', '<td class="n">—</td>', '<td class="n">1–3</td>'));
    expect(html).not.toContain('style');
  });
  it('counts merged cells, so each figure is lined up with its own column', () => {
    const html = centreFigures(table(
      '<td rowspan="2">A</td><td class="n">1.25</td><td class="n">100</td>', '<td class="n">10.5</td><td class="n">5</td>', '<td colspan="2">Total</td><td class="n"><b>105</b></td>'));
    expect(html).toContain('<td class="n" style="--l:1ch">1.25');
    expect(html).toContain('<td class="n" style="--r:1ch">10.5');
    expect(html).toContain('<td class="n" style="--l:2ch">5');
    expect(html).toContain('<td class="n"><b>105');
  });
  it('each table on its own; a style already on the cell is kept', () => {
    const html = centreFigures(table('<td class="n" style="color:#000">5</td>', '<td class="n">10</td>') + table('<td class="n">7</td>'));
    expect(html).toContain('style="--l:1ch;color:#000"');
    expect(html).toContain('<td class="n">7</td>');
  });
  it('a priced document keeps its amounts on the right and centres its quantities', () => {
    const body = table('<td class="n qty">5</td><td class="n">9.00</td>', '<td class="n qty">12.5</td><td class="n">1,250.00</td>');
    const o = { title: 'T', headRight: 'H', footer: 'F', body };
    const priced = printDoc(sampleProject, { ...o, priced: true });
    expect(priced).toContain('td.n:not(.qty) { text-align: right !important; }');
    expect(priced).toContain('<td class="n">9.00</td>');
    expect(priced).toContain('<td class="n qty" style="--l:1ch;--r:1.5ch">5</td>');
    expect(printDoc(sampleProject, o)).not.toContain('td.n:not(.qty)');
  });
});
