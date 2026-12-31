// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SpecPage from './SpecPage';
import { sampleProject } from '../../data/sampleProject';
import { starterSpec } from '../../model/specStarter';
import type { Project } from '../../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

let root: Root, host: HTMLDivElement, last: Project;
const status: string[] = [];

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  status.length = 0;
  localStorage.clear();
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
});

const render = (p: Project) => {
  last = p;
  act(() => root.render(<SpecPage project={p} onChange={(x) => render(x)} onStatus={(m) => status.push(m)} onUndo={vi.fn()} />));
};
const tabTo = (name: string) => act(() => [...document.querySelectorAll<HTMLButtonElement>('.prb-tab')].find((t) => t.textContent === name)!.click());
const tool = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.prb button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === label)!;
const RIBBON: Record<string, string> = { Document: 'Document details', Page: 'Page setup' };
const openTopic = (name: string) => {
  act(() => document.querySelector<HTMLButtonElement>('.spx-dlg-head button')?.click());
  act(() => tool(RIBBON[name] ?? name).click());
};
const openName = () => document.querySelector('.spx-dlg-head h3')?.textContent ?? null;
const box = (label: string) => document.querySelector<HTMLInputElement>(`.spx-setup [aria-label="${label}"]`)!;
const commit = (label: string, value: string) => act(() => {
  const el = box(label);
  el.value = value;
  el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
});
const choose = (label: string, value: string) => act(() => {
  const el = document.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
  el.value = value;
  el.dispatchEvent(new Event('change', { bubbles: true }));
});

describe('SpecSettings panel', () => {
  it('reaches every control label across the six topics with real associated labels', () => {
    render({ ...sampleProject, info: { ...sampleProject.info, owner: 'Owner Co', consultant: '', contractor: '' } });
    tabTo('Specification');

    // Document topic
    openTopic('Document');
    expect(box('Document title')).not.toBeNull();
    expect(box('Document number')).not.toBeNull();
    expect(box('Status')).not.toBeNull();
    expect(box('Client').placeholder).toBe('From the project: Owner Co');
    expect(box('Consultant').placeholder).toBe('Not in the project yet');
    expect(box('Main contractor').placeholder).toBe('Not in the project yet');
    expect(box('MEP contractor').placeholder).toBe('Not in the project yet');
    expect(document.querySelector('label[for="spx-doc-title"]')?.textContent).toBe('Document title');
    const addDetailBtn = [...document.querySelectorAll<HTMLButtonElement>('.spx-set-main button')].find((b) => b.textContent === 'Add detail')!;
    act(() => addDetailBtn.click());
    expect(box('Detail D1 name')).not.toBeNull();
    expect(box('Detail D1 value')).not.toBeNull();
    expect(document.querySelector('button[aria-label="Remove detail D1"]')).not.toBeNull();
    expect(document.querySelector('.spx-set-main')!.textContent).toContain('Field: {{detail.D1}}');

    // Cover and contents topic
    openTopic('Cover and contents');
    for (const label of ['Cover: Logo', 'Cover: Parties', 'Cover: Additional details', 'Cover: Revision table', 'Note on the cover']) {
      expect(document.querySelector(`[aria-label="${label}"]`)).not.toBeNull();
    }
    expect(document.querySelector('label[for="spx-cov-on"]')).not.toBeNull();
    expect(document.querySelector('label[for="spx-toc-on"]')).not.toBeNull();
    expect(document.querySelector('label[for="spx-toc-head"]')).not.toBeNull();
    expect(document.querySelector('label[for="spx-toc-pg"]')).not.toBeNull();

    // Page topic
    openTopic('Page');
    for (const label of ['Paper', 'Orientation', 'Margin top', 'Margin right', 'Margin bottom', 'Margin left']) {
      expect(document.querySelector(`[aria-label="${label}"]`)).not.toBeNull();
    }
    expect(document.querySelector('.spx-set-diagram')!.textContent).toContain('210');
    choose('Paper', 'A3');
    choose('Orientation', 'landscape');
    expect(document.querySelector('.spx-set-diagram')!.classList.contains('spx-set-diagram-land')).toBe(true);
    expect(document.querySelector('.spx-set-diagram')!.textContent).toContain('420');

    // Header and footer topic
    openTopic('Header and footer');
    for (const label of ['Header left', 'Header centre', 'Header right', 'Footer left', 'Footer centre', 'Footer right', 'Logo position', 'Watermark']) {
      expect(document.querySelector(`[aria-label="${label}"]`)).not.toBeNull();
    }
    expect(document.querySelector('label[for="spx-hf-insert"]')?.textContent).toBe('Insert field in Header left');

    // Styles topic
    openTopic('Styles');
    for (const label of ['Style', 'Font', 'Text size', 'Line spacing', 'Clause headings', 'Section title', 'Table heading', 'Number column']) {
      expect(document.querySelector(`select[aria-label="${label}"]`)).not.toBeNull();
    }

    // Design parameters topic has no preview
    openTopic('Design parameters');
    expect(document.querySelector('aside[aria-label="Page preview"]')).toBeNull();
    expect(document.querySelector('section[aria-label="Design parameters"]')).not.toBeNull();
  });

  it('shows no settings until a ribbon button asks, and closes again with the button or Escape', () => {
    render(sampleProject);
    tabTo('Specification');
    expect(openName()).toBeNull();
    expect(document.querySelector('.spx-cols')).not.toBeNull();

    for (const name of ['Document details', 'Cover and contents', 'Page setup', 'Header and footer', 'Styles', 'Design parameters']) {
      act(() => tool(name).click());
      expect(openName()).toBe(name);
      act(() => document.querySelector<HTMLButtonElement>(`[aria-label="Close ${name}"]`)!.click());
      expect(openName()).toBeNull();
    }
    act(() => tool('Page setup').click());
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(openName()).toBeNull();
  });

  it('ribbon toggles change the setup without opening a window', () => {
    render({ ...sampleProject, spec: { ...starterSpec(sampleProject), setup: { paper: 'A3', logo: TINY_PNG, logoPlace: 'header-left' } } });
    tabTo('Specification');
    for (const name of ['Choose logo', 'Cover page', 'Use project logo', 'Contents page', 'Default page setup']) {
      act(() => tool(name).click());
      expect(openName()).toBeNull();
    }
  });

  it('inserts fields at the remembered cursor position after blur in header and footer slots', () => {
    render(sampleProject);
    tabTo('Specification');
    openTopic('Header and footer');

    // Starts targeting Header left at its end
    expect(document.querySelector('label[for="spx-hf-insert"]')!.textContent).toBe('Insert field in Header left');
    const insertSel = () => document.querySelector<HTMLSelectElement>('#spx-hf-insert')!;
    act(() => { insertSel().value = 'doc.number'; insertSel().dispatchEvent(new Event('change', { bubbles: true })); });
    expect(last.spec!.setup!.header![0]).toBe('{{project.name}}{{doc.number}}');

    // Edit Footer centre, put caret in the middle, blur (as happens when clicking the select), then insert a field
    const footerMid = box('Footer centre');
    act(() => {
      footerMid.focus();
      footerMid.value = 'Issue  final';
      footerMid.setSelectionRange(6, 6);
      footerMid.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(document.querySelector('label[for="spx-hf-insert"]')!.textContent).toBe('Insert field in Footer centre');
    act(() => { insertSel().value = 'page'; insertSel().dispatchEvent(new Event('change', { bubbles: true })); });
    expect(last.spec!.setup!.footer![1]).toBe('Issue {{page}} final');
  });

  it('renders live preview for cover off, contents off, empty parties, A3 landscape, style, watermark, and logo', () => {
    const cleanProject: Project = {
      ...sampleProject,
      info: { owner: '', consultant: '', contractor: '' },
      drawing: { ...sampleProject.drawing, company: '', logo: TINY_PNG },
      revisions: []
    };
    render(cleanProject);
    tabTo('Specification');

    const aside = () => document.querySelector<HTMLElement>('aside[aria-label="Page preview"]')!;
    const caps = () => [...aside().querySelectorAll('.spx-set-sheet-cap')].map((x) => x.textContent);
    const sheets = () => [...aside().querySelectorAll<HTMLDivElement>('.spx-set-sheet')];

    openTopic('Styles');
    expect(aside().getAttribute('aria-hidden')).toBeNull();
    expect(caps()).toEqual(['Cover', 'Normal page']);
    // Empty parties and "From the project" placeholders never print on the cover
    expect(sheets()[0].textContent).not.toContain('From the project');
    expect(sheets()[0].textContent).not.toContain('Not in the project');
    expect(sheets()[0].querySelector('.spx-set-p-info')).toBeNull();

    // Cover topic shows Cover and Contents with real sections and dashes for page numbers
    openTopic('Cover and contents');
    expect(caps()).toEqual(['Cover', 'Contents']);
    expect(sheets()[1].textContent).toContain('General');
    expect(sheets()[1].querySelector('.spx-set-p-toc-pg')?.textContent).toBe('–');

    // Turn contents off -> Normal page takes its place
    act(() => document.querySelector<HTMLInputElement>('#spx-toc-on')!.click());
    expect(caps()).toEqual(['Cover', 'Normal page']);

    // Turn cover off -> First page replaces Cover
    act(() => document.querySelector<HTMLInputElement>('#spx-cov-on')!.click());
    expect(caps()).toEqual(['First page', 'Normal page']);
    // With the contents on they are on that first page, not on a page of their own
    act(() => document.querySelector<HTMLInputElement>('#spx-toc-on')!.click());
    expect(caps()).toEqual(['First page', 'Normal page']);
    expect(sheets()[0].querySelector('.spx-set-p-toc')).not.toBeNull();

    // Page topic: A3 landscape proportions, margin guides only on normal page, caption notes larger text
    openTopic('Page');
    choose('Paper', 'A3');
    choose('Orientation', 'landscape');
    expect(sheets()[1].style.aspectRatio).toBe('420 / 297');
    expect(sheets()[1].querySelector('.spx-set-p-guides')).not.toBeNull();
    expect(sheets()[0].querySelector('.spx-set-p-guides')).toBeNull();
    expect(aside().querySelector('.spx-set-prev-foot')!.textContent).toBe('A3 landscape · Margins 22 / 16 / 20 / 18 mm · Text drawn larger than it prints');

    // Header topic: watermark and logo replacing header-left text
    openTopic('Header and footer');
    commit('Watermark', 'DRAFT');
    expect(sheets()[1].querySelector('.spx-set-p-wm')?.textContent).toBe('DRAFT');
    choose('Logo position', 'header-left');
    expect(document.querySelector('.spx-set-main')!.textContent).toContain('Logo prints here');
    expect(document.querySelector('.spx-set-main')!.textContent).toContain('The project’s company logo');
    const headLeft = sheets()[1].querySelector('.spx-head span')!;
    expect(headLeft.querySelector('img')?.getAttribute('src')).toBe(TINY_PNG);
    expect(headLeft.textContent).toBe('');

    // Styles topic: capitals-line and grey table heading apply to preview
    openTopic('Styles');
    choose('Section title', 'capitals-line');
    choose('Table heading', 'grey');
    expect(sheets()[1].querySelector('.spx-set-p-cap')).not.toBeNull();
    expect(sheets()[1].querySelector('.spx-set-p-tb.spx-set-p-th-grey')).not.toBeNull();
  });
});
