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
const topicTabs = () => [...document.querySelectorAll<HTMLButtonElement>('.spx-set-nav [role="tab"]')];
const topicTab = (name: string) => topicTabs().find((b) => b.querySelector('.spx-set-tab-name')?.textContent === name)!;
const openTopic = (name: string) => act(() => topicTab(name).click());
const summaryOf = (name: string) => topicTab(name).querySelector('.spx-set-tab-sum')!.textContent;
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

  it('updates live summaries for all six topics', () => {
    render({ ...sampleProject, drawing: { ...sampleProject.drawing, logo: TINY_PNG } });
    tabTo('Specification');

    expect(summaryOf('Document')).toBe('Electrical specification');
    expect(summaryOf('Cover and contents')).toBe('Cover, contents');
    expect(summaryOf('Page')).toBe('A4 portrait');
    expect(summaryOf('Header and footer')).toBe('Text only');
    expect(summaryOf('Styles')).toBe('Standard');
    expect(summaryOf('Design parameters')).toBe('None yet');

    commit('Document number', 'SPEC-E-001');
    expect(summaryOf('Document')).toBe('SPEC-E-001');

    openTopic('Cover and contents');
    act(() => document.querySelector<HTMLInputElement>('#spx-toc-on')!.click());
    expect(summaryOf('Cover and contents')).toBe('Cover only');
    act(() => document.querySelector<HTMLInputElement>('#spx-cov-on')!.click());
    expect(summaryOf('Cover and contents')).toBe('None');
    act(() => document.querySelector<HTMLInputElement>('#spx-toc-on')!.click());
    expect(summaryOf('Cover and contents')).toBe('Contents only');

    openTopic('Page');
    choose('Paper', 'A3');
    choose('Orientation', 'landscape');
    expect(summaryOf('Page')).toBe('A3 landscape');

    openTopic('Header and footer');
    commit('Watermark', 'DRAFT');
    expect(summaryOf('Header and footer')).toBe('Text only, watermark DRAFT');
    choose('Logo position', 'header-left');
    expect(summaryOf('Header and footer')).toBe('Logo, watermark DRAFT');

    openTopic('Styles');
    choose('Text size', '11');
    expect(summaryOf('Styles')).toBe('Arial 11 pt');
    const saveOfficeBtn = [...document.querySelectorAll<HTMLButtonElement>('.spx-set-main button')].find((b) => b.textContent === 'Save as my office style')!;
    act(() => saveOfficeBtn.click());
    expect(summaryOf('Styles')).toBe('My office style');

    openTopic('Design parameters');
    const addParamBtn = [...document.querySelectorAll<HTMLButtonElement>('.spx-set-main button')].find((b) => b.textContent === 'Add parameter')!;
    act(() => addParamBtn.click());
    act(() => addParamBtn.click());
    expect(summaryOf('Design parameters')).toBe('2 set');
  });

  it('supports arrow, Home and End keys with roving tabIndex on the topic list', () => {
    render(sampleProject);
    tabTo('Specification');

    const tabs = topicTabs();
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[0].tabIndex).toBe(0);
    expect(tabs[1].tabIndex).toBe(-1);

    const key = (el: HTMLElement, k: string) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });
    act(() => tabs[0].focus());
    key(tabs[0], 'ArrowDown');
    expect(topicTab('Cover and contents').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(topicTab('Cover and contents'));
    expect(topicTab('Cover and contents').tabIndex).toBe(0);
    expect(topicTab('Document').tabIndex).toBe(-1);

    key(topicTab('Cover and contents'), 'End');
    expect(topicTab('Design parameters').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(topicTab('Design parameters'));

    key(topicTab('Design parameters'), 'ArrowDown');
    expect(topicTab('Document').getAttribute('aria-selected')).toBe('true');

    key(topicTab('Document'), 'ArrowUp');
    expect(topicTab('Design parameters').getAttribute('aria-selected')).toBe('true');

    key(topicTab('Design parameters'), 'Home');
    expect(topicTab('Document').getAttribute('aria-selected')).toBe('true');
  });

  it('ribbon buttons open their matching topic', () => {
    render({ ...sampleProject, spec: { ...starterSpec(sampleProject), setup: { paper: 'A3', logo: TINY_PNG, logoPlace: 'header-left' } } });
    tabTo('Specification');

    act(() => tool('Design parameters').click());
    expect(topicTab('Design parameters').getAttribute('aria-selected')).toBe('true');
    expect(tool('Design parameters').getAttribute('aria-pressed')).toBe('true');
    expect(tool('Document styles').getAttribute('aria-pressed')).toBe('false');

    act(() => tool('Document styles').click());
    expect(topicTab('Styles').getAttribute('aria-selected')).toBe('true');
    expect(tool('Document styles').getAttribute('aria-pressed')).toBe('true');
    expect(tool('Design parameters').getAttribute('aria-pressed')).toBe('false');

    act(() => tool('Add detail').click());
    expect(topicTab('Document').getAttribute('aria-selected')).toBe('true');
    expect(last.spec!.info!.details!.length).toBe(1);

    act(() => tool('Choose logo').click());
    expect(topicTab('Header and footer').getAttribute('aria-selected')).toBe('true');

    act(() => tool('Cover page').click());
    expect(topicTab('Cover and contents').getAttribute('aria-selected')).toBe('true');

    act(() => tool('Use project logo').click());
    expect(topicTab('Header and footer').getAttribute('aria-selected')).toBe('true');

    act(() => tool('Contents page').click());
    expect(topicTab('Cover and contents').getAttribute('aria-selected')).toBe('true');

    act(() => tool('Default page setup').click());
    expect(topicTab('Page').getAttribute('aria-selected')).toBe('true');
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
