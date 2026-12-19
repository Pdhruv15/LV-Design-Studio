// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { printableSvg } from './exportSvg';

describe('printed SLD colours', () => {
  vi.stubGlobal('SVGTextElement', class {}); // not in jsdom

  it('prints revision clouds and cable references black, other colours as mapped', () => {
    document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">
      <g class="rev-cloud"><path d="M0 0 H10" style="stroke: rgb(255, 93, 108)"/></g>
      <circle class="cable-ref-c" r="7" style="stroke: rgb(255, 93, 108)"/>
      <line class="other" x2="10" style="stroke: rgb(1, 2, 3)"/></svg>`;
    const out = printableSvg(document.querySelector('svg')!, 100, 50);
    const doc = new DOMParser().parseFromString(out, 'image/svg+xml');
    expect(doc.querySelector('.rev-cloud path')?.getAttribute('style')).toContain('stroke:#000000');
    expect(doc.querySelector('.cable-ref-c')?.getAttribute('style')).toContain('stroke:#000000');
    expect(doc.querySelector('.other')?.getAttribute('style')).toContain('stroke:rgb(1, 2, 3)');
  });

  it('drops the check-status dots and prints failing circuits black', () => {
    document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">
      <circle class="status-dot" r="4" style="fill: rgb(46, 204, 113)"/>
      <line class="ln bad" x2="10" style="stroke: rgb(255, 93, 108)"/>
      <circle class="load warn" r="18" style="stroke: rgb(255, 180, 0); fill: rgb(255, 255, 255)"/>
      <g class="icon bad"><path d="M0 0 H5" style="stroke: rgb(255, 93, 108); fill: rgb(255, 93, 108)"/></g></svg>`;
    const out = printableSvg(document.querySelector('svg')!, 100, 50);
    const doc = new DOMParser().parseFromString(out, 'image/svg+xml');
    expect(doc.querySelector('.status-dot')).toBeNull();
    expect(doc.querySelector('.ln')?.getAttribute('style')).toContain('stroke:#000000');
    expect(doc.querySelector('.load')?.getAttribute('style')).toContain('stroke:#000000');
    expect(doc.querySelector('.icon path')?.getAttribute('style')).toMatch(/stroke:#000000.*fill:#000000/);
  });

  it('prints status colours, result labels and phase tags black', () => {
    const tokens: [string, string][] = [['--ok', 'rgb(55, 214, 122)'], ['--warn', 'rgb(245, 192, 75)'], ['--bad', 'rgb(255, 93, 108)'], ['--res-cur', 'rgb(127, 209, 255)'], ['--res-fault', 'rgb(255, 159, 67)'], ['--res-pf', 'rgb(183, 132, 255)'], ['--ph-r', 'rgb(255, 107, 107)'], ['--ph-y', 'rgb(245, 192, 74)'], ['--ph-b', 'rgb(74, 168, 255)'], ['--ph-ryb', 'rgb(183, 132, 254)']];
    for (const [v, c] of tokens) document.documentElement.style.setProperty(v, c);
    const seen = (v: string) => getComputedStyle(Object.assign(document.createElement('span'), { style: `color: var(${v})` })).color;
    document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${tokens.map(([v], i) => `<text class="t${i}" style="fill: ${seen(v)}">x</text>`).join('')}</svg>`;
    const doc = new DOMParser().parseFromString(printableSvg(document.querySelector('svg')!, 100, 50), 'image/svg+xml');
    tokens.forEach((_, i) => expect(doc.querySelector(`.t${i}`)?.getAttribute('style')).toContain('fill:#000000'));
    for (const [v] of tokens) document.documentElement.style.removeProperty(v);
  });

  it('prints muted lines black and way numbers solid black, keeping panel frames and muted texts grey', () => {
    document.documentElement.style.setProperty('--mut', 'rgb(1, 2, 3)');
    const muted = getComputedStyle(Object.assign(document.createElement('span'), { style: 'color: var(--mut)' })).color;
    document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">
      <line class="ln" x2="10" style="stroke: ${muted}"/>
      <rect class="frame-ln" width="10" height="5" style="stroke: ${muted}; fill: none"/>
      <text class="acc-t way-no" style="fill: ${muted}; opacity: 0.8">4</text>
      <text class="acc-t" style="fill: ${muted}">36 kA</text></svg>`;
    const out = printableSvg(document.querySelector('svg')!, 100, 50);
    const doc = new DOMParser().parseFromString(out, 'image/svg+xml');
    expect(doc.querySelector('.ln')?.getAttribute('style')).toContain('stroke:#000000');
    expect(doc.querySelector('.frame-ln')?.getAttribute('style')).toContain('stroke:#444444');
    const way = doc.querySelector('.way-no')?.getAttribute('style');
    expect(way).toContain('fill:#000000');
    expect(way).toContain('opacity:1');
    expect(doc.querySelector('text:not(.way-no)')?.getAttribute('style')).toContain('fill:#444444');
    document.documentElement.style.removeProperty('--mut');
  });

  it('prints MV cables solid black and the RMU box white', () => {
    document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">
      <line class="ln mv" x2="10" style="stroke: rgb(245, 179, 1); fill: none; opacity: 0.7"/>
      <path class="ln mv" d="M0 0V5H9" style="stroke: rgb(245, 179, 1); fill: none; opacity: 0.7"/>
      <rect class="sym rmu-box" width="40" height="30" style="stroke: rgb(1, 2, 3); fill: color(srgb 0.25 0.23 0.16)"/>
      <rect class="sym" width="40" height="30" style="stroke: rgb(1, 2, 3); fill: rgb(9, 9, 9)"/></svg>`;
    const out = printableSvg(document.querySelector('svg')!, 100, 50);
    const doc = new DOMParser().parseFromString(out, 'image/svg+xml');
    for (const el of doc.querySelectorAll('.ln.mv')) {
      const style = el.getAttribute('style');
      expect(style).toContain('stroke:#000000');
      expect(style).toContain('opacity:1');
      expect(style).not.toContain('fill:#000000'); // an unfilled line stays unfilled
    }
    expect(doc.querySelector('.rmu-box')?.getAttribute('style')).toContain('fill:#ffffff');
    expect(doc.querySelector('rect:not(.rmu-box)')?.getAttribute('style')).toContain('fill:rgb(9, 9, 9)');
  });
});
