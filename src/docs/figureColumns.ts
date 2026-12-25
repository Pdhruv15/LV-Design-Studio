/** Number columns of the printed reports: the figures stand in the middle of their column with the decimal points
 * in one line. A cell is centred by its text, so a figure that is shorter than the longest one on either side of the
 * point gets the missing width as empty space there (`--l`, `--r`, drawn by `td.n` in CELL_CSS). The text is not changed. */

/** A plain figure: sign, whole part, decimals and a short unit or footnote mark. Anything longer (a note, a range) is centred as it is. */
const FIGURE = /^([Σ+\-−±≤≥<>~]?\s?)([\d,]+)(\.\d+)?(\s?(?:%|\*|[A-Za-z]{1,4}))?$/;

/** Printed width in Arial, in digits (the CSS unit `ch`). */
const WIDE: Record<string, number> = { ',': 0.5, '.': 0.5, ' ': 0.5, '\u00a0': 0.5, '-': 0.6, '%': 1.6, '*': 0.7, W: 1.7, m: 1.5 };
const width = (text: string) => [...text].reduce((sum, ch) => sum + (WIDE[ch] ?? 1), 0);

/** The width of a figure before and after its decimal point; undefined for a text that is not a plain figure. */
export function figureParts(text: string): { left: number; right: number } | undefined {
  const m = FIGURE.exec(text.trim());
  return m ? { left: width(m[1] + m[2]), right: width((m[3] ?? '') + (m[4] ?? '')) } : undefined;
}

const plain = (html: string) => html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const span = (attrs: string, name: 'colspan' | 'rowspan') => Number(new RegExp(`\\b${name}="(\\d+)"`).exec(attrs)?.[1] ?? 1);
const hasClass = (attrs: string, name: string) => (/\bclass="([^"]*)"/.exec(attrs)?.[1] ?? '').split(/\s+/).includes(name);
const ch = (n: number) => `${Number(n.toFixed(2))}ch`;

function centreTable(table: string, cls: string): string {
  /** Cells of one printed column: same first column and same number of columns. */
  const columns = new Map<string, { left: number; right: number }>();
  const cells: ({ key: string; left: number; right: number } | undefined)[] = [];
  const taken: number[] = []; // rows still covered by a rowspan, per column
  for (const row of table.match(/<tr\b[\s\S]*?<\/tr>/g) ?? []) {
    let col = 0;
    for (const [, tag, attrs, inner] of row.matchAll(/<(t[dh])\b([^>]*)>([\s\S]*?)<\/t[dh]>/g)) {
      while (taken[col] > 0) taken[col++]--;
      const cols = span(attrs, 'colspan'), rows = span(attrs, 'rowspan');
      const parts = tag === 'td' && hasClass(attrs, cls) ? figureParts(plain(inner)) : undefined;
      const key = `${col}:${cols}`;
      if (parts) {
        const max = columns.get(key);
        columns.set(key, { left: Math.max(parts.left, max?.left ?? 0), right: Math.max(parts.right, max?.right ?? 0) });
      }
      if (tag === 'td') cells.push(parts && { key, ...parts });
      for (let i = 0; i < cols; i++) taken[col++] = rows - 1;
    }
    for (; col < taken.length; col++) if (taken[col] > 0) taken[col]--;
  }
  let i = 0;
  return table.replace(/<td\b([^>]*)>/g, (tag, attrs: string) => {
    const cell = cells[i++];
    if (!cell) return tag;
    const max = columns.get(cell.key)!;
    const pad = [max.left > cell.left && `--l:${ch(max.left - cell.left)}`, max.right > cell.right && `--r:${ch(max.right - cell.right)}`].filter(Boolean).join(';');
    if (!pad) return tag;
    return /\bstyle="/.test(attrs) ? tag.replace(/\bstyle="/, `style="${pad};`) : `<td${attrs} style="${pad}">`;
  });
}

/** Lines up the figures in the `cls` cells of every table of a printed document. */
export const centreFigures = (html: string, cls = 'n'): string => html.replace(/<table\b[\s\S]*?<\/table>/g, (t) => centreTable(t, cls));
