import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const tokens = readFileSync(join(__dirname, 'tokens.css'), 'utf8');
const styles = readFileSync(join(root, 'styles.css'), 'utf8');

/** `--name: value` pairs inside the first block whose selector matches. */
function block(selector: string): Record<string, string> {
  const start = tokens.indexOf(selector + ' {');
  expect(start, `${selector} block`).toBeGreaterThanOrEqual(0);
  const body = tokens.slice(tokens.indexOf('{', start) + 1, tokens.indexOf('\n}', start));
  const out: Record<string, string> = {};
  for (const m of body.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}
const dark = block(':root');
const light = { ...dark, ...block(':root[data-theme="light"]') };
// The cascade on a blueprint root: the palette block beats the light block (same specificity,
// later in the file), and the combined block beats both.
const bpDark = { ...dark, ...block(':root[data-palette="blueprint"]') };
const bpLight = { ...dark, ...block(':root[data-theme="light"]'), ...block(':root[data-palette="blueprint"]'), ...block(':root[data-palette="blueprint"][data-theme="light"]') };
const THEMES = [['graphite dark', dark], ['graphite light', light], ['blueprint dark', bpDark], ['blueprint light', bpLight]] as const;

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** sRGB #rrggbb to CIE 1976 L*a*b* (D65). */
const lab = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const xyz = [
    (0.4124564 * c[0] + 0.3575761 * c[1] + 0.1804375 * c[2]) / 0.95047,
    0.2126729 * c[0] + 0.7151522 * c[1] + 0.072175 * c[2],
    (0.0193339 * c[0] + 0.119192 * c[1] + 0.9503041 * c[2]) / 1.08883
  ].map((v) => (v > 216 / 24389 ? Math.cbrt(v) : (24389 / 27 * v + 16) / 116));
  return [116 * xyz[1] - 16, 500 * (xyz[0] - xyz[1]), 200 * (xyz[1] - xyz[2])];
};
const deltaE = (a: string, b: string) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : []; });
/** `a` at `k` over `b`, as #rrggbb. */
const over = (a: string, b: string, k: number) =>
  '#' + [1, 3, 5].map((i) => Math.round(k * parseInt(a.slice(i, i + 2), 16) + (1 - k) * parseInt(b.slice(i, i + 2), 16)).toString(16).padStart(2, '0')).join('');

describe('design tokens', () => {
  it('keeps the default theme on the graphite palette', () => {
    // Neutral charcoal with the brand amber accent (since v2.032); status colours unchanged.
    expect(dark).toMatchObject({
      '--bg': '#15171A', '--panel': '#1D2024', '--p2': '#26292E', '--line': '#353A41', '--tx': '#E6E8EB', '--mut': '#A3ABB5',
      '--acc': '#F5B301', '--elv-dev': '#ff5fa2', '--bus': '#ffb347', '--ok': '#37d67a', '--warn': '#f5c04a', '--bad': '#ff5d6c',
      '--line-strong': '#4A5058', '--on-acc': '#1D2024', '--field-line': '#6C7580', '--field-line-hover': '#8A939E',
      '--space-1': '4px', '--space-2': '8px', '--space-3': '12px', '--space-4': '16px', '--space-5': '24px',
      '--control-h': '32px', '--control-h-sm': '26px', '--radius-sm': '6px', '--radius-md': '9px', '--radius-lg': '12px',
      '--fs-xs': '11px', '--fs-sm': '12px', '--fs-md': '13px'
    });
  });

  it.each(THEMES)('meets WCAG AA contrast in the %s theme', (_, t) => {
    for (const fg of ['--tx', '--mut', '--acc', '--ok', '--warn', '--bad']) {
      for (const bg of ['--bg', '--panel', '--p2']) expect(contrast(t[fg], t[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(t['--on-acc'], t['--acc']), 'text on accent').toBeGreaterThanOrEqual(4.5);
    for (const bg of ['--panel', '--p2']) expect(contrast(t['--field-line'], t[bg]), `field edge on ${bg}`).toBeGreaterThanOrEqual(3);
  });

  it.each(THEMES)('keeps ELV devices apart from the other drawing colours in the %s theme', (_, t) => {
    expect(contrast(t['--elv-dev'], t['--bg']), 'on --bg').toBeGreaterThanOrEqual(4.5);
    for (const bg of ['--panel', '--p2']) expect(contrast(t['--elv-dev'], t[bg]), `on ${bg}`).toBeGreaterThanOrEqual(3);
    for (const other of ['--warn', '--sel', '--acc', '--ok', '--res-cur']) expect(deltaE(t['--elv-dev'], t[other]), `colour difference to ${other}`).toBeGreaterThanOrEqual(10);
  });

  it('draws ELV devices in their own colour in the Design CAD and gallery rules', () => {
    for (const sel of ['.cad{', '.cad-gallery{']) {
      const start = styles.indexOf('\n' + sel);
      expect(start, sel).toBeGreaterThanOrEqual(0);
      expect(styles.slice(start, styles.indexOf('}', start)), sel).toContain('--cad-elv:var(--elv-dev)');
    }
  });

  it('gives the light theme the same token names as the dark one', () => {
    const lightOnly = block(':root[data-theme="light"]');
    const colourish = Object.keys(dark).filter((k) => /^#|^rgba|^0 /.test(dark[k]));
    expect(colourish.filter((k) => !(k in lightOnly))).toEqual([]);
  });

  it('gives both Blueprint blocks the same token names', () => {
    // The combined block must re-state every token of the Blueprint dark block: it ties with the
    // light block on specificity, so anything left out would show Blueprint dark values on light.
    expect(Object.keys(block(':root[data-palette="blueprint"][data-theme="light"]')).sort())
      .toEqual(Object.keys(block(':root[data-palette="blueprint"]')).sort());
  });

  it('defines every custom property the stylesheet uses, with or without a fallback', () => {
    const defined = new Set<string>([...tokens.matchAll(/(--[\w-]+)\s*:/g), ...styles.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
    // Properties set from components (style={{ '--side-w': … }}) also count.
    for (const f of walk(root)) for (const m of readFileSync(f, 'utf8').matchAll(/['"](--[\w-]+)['"]\s*[:\]]/g)) defined.add(m[1]);
    const used = [...styles.matchAll(/var\((--[\w-]+)[,)]/g)].map((m) => m[1]);
    expect([...new Set(used.filter((u) => !defined.has(u)))]).toEqual([]);
  });

  it.each(THEMES)('keeps the SLD grid when it moves to the shared drawing surface (%s)', (_, t) => {
    // The SLD drew its minor grid as --line at 55 % over --bg; the shared token is that colour, solid.
    expect(t['--canvas-grid']).toBe(over(t['--line'], t['--bg'], 0.55));
    expect([dark['--canvas-bg'], dark['--canvas-ink'], dark['--canvas-grid-major']]).toEqual(['var(--bg)', 'var(--tx)', 'var(--line)']);
  });

  it('keeps fixed colours to paper, print and text on a status fill', () => {
    // Screens take their colours from the tokens, so they follow both themes. A new fixed colour needs a reason here.
    const paper = new Set([
      '.chip.primary:hover:not(:disabled)', 'td.ec .ec-err', '.tray-section', '.tray-section figcaption', '.logo-box', '.logo-box .m',
      '.tbd-preview-wrap', '.tbd-preview', '.tbd-cell', '.tbd-cell:hover', '.tbd-cell.on', '.tbd-cap', '.tbd-print', '.ds-paper', '.ds-sheet',
      '.sg-thumb', '.sg-thumb iframe', '.sg-badge', '.sg-size', '.sld-print .cable-ref-c,.sheet .cable-ref-c', '.sheet-page', '.sheet-paper',
      '.hc-st', '.earth-drawing', '.paper-sheet', '.paper-sheet iframe', '.paper-guides', '.cad-bk-thumb', '.cad-filepaper'
    ]);
    const fixed = [...styles.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => /#[0-9a-f]{3,8}\b|rgba?\(/i.test(m[2])).map((m) => m[1].trim());
    expect(fixed.filter((sel) => !paper.has(sel))).toEqual([]);
    // Components: print CSS, paper markup and fallbacks for colours read from CSS. No more than today in each file.
    const known: Record<string, number> = {
      'components/BriefEditor.tsx': 1, 'components/EarthingView.tsx': 10, 'components/EnclosureSizing.tsx': 12, 'components/FileDialogs.tsx': 1,
      'components/Form4Sizing.tsx': 10, 'components/PaperPreview.tsx': 1, 'components/ProjectsDashboard.tsx': 1, 'components/cad/CadCanvas.tsx': 19, 'components/cad/CadFilePaper.tsx': 5,
      'components/docs/sheetRender.tsx': 1, 'components/sld/SheetMarkupLayer.tsx': 6, 'components/sld/SheetWorkspace.tsx': 8, 'diagram/symbolLibrary.tsx': 8,
      // The Dimension style preview is paper: the light theme's gold for the part being set, readable on white in both
      // themes, and the grey of the room's walls behind the dimensions.
      'components/cad/CadDialogs.tsx': 2,
      // The specification's page is paper: white, black text, and the shaded and red marks on project values;
      // plus the footer rule of the page, the white behind the logo preview and the grey page-break mark,
      // and the green mark of a clause reference (its ground and its dotted line).
      'components/spec/SpecPage.tsx': 19,
      // Its page preview is paper too: its five colours, named once on the sheet, and the white behind the logo.
      'components/spec/SpecSettings.tsx': 6
    };
    for (const f of walk(root).filter((p) => p.endsWith('.tsx') && !/\.test\./.test(p))) {
      const n = (readFileSync(f, 'utf8').match(/['"`(:\s]#[0-9a-f]{3,8}\b/gi) ?? []).length;
      const name = relative(root, f).split(sep).join('/');
      expect(n, name).toBeLessThanOrEqual(known[name] ?? 0);
    }
  });

  it('gives open dropdown lists the panel colours, since grid selects are transparent', () => {
    expect(styles).toMatch(/table\.ls input,table\.ls select\{background:transparent/);
    expect(styles).toContain(':where(select) :where(option,optgroup){background:var(--p2);color:var(--tx)}');
  });

  it('declares the segmented control once', () => {
    expect(styles.match(/(^|\n)\.seg\{/g)?.length).toBe(1);
  });
});
