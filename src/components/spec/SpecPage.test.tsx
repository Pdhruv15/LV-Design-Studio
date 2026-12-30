// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SpecPage from './SpecPage';

const saved: { name: string; bytes?: Uint8Array; html?: string; text?: string }[] = [];
vi.mock('../../util/files', async (orig) => ({
  ...(await orig<typeof import('../../util/files')>()),
  saveBinary: async (name: string, bytes: Uint8Array) => { saved.push({ name, bytes }); return `Saved ${name}`; },
  savePdf: async (name: string, html: string) => { saved.push({ name, html }); return `Saved ${name}`; },
  saveText: async (name: string, text: string) => { saved.push({ name, text }); return `C:/specs/${name}`; }
}));
import { sampleProject } from '../../data/sampleProject';
import { specView } from '../../model/specDoc';
import { starterSpec } from '../../model/specStarter';
import type { Project } from '../../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement, last: Project, changes: number;
const status: string[] = [];
const undo = vi.fn();
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); changes = 0; status.length = 0; undo.mockClear(); localStorage.clear(); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const render = (p: Project) => { last = p; act(() => root.render(<SpecPage project={p} onChange={(x) => { changes++; render(x); }} onStatus={(m) => status.push(m)} onUndo={undo} />)); };
const tool = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.prb button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === label)!;
const press = (label: string) => act(() => tool(label).click());
const tabTo = (name: string) => act(() => [...document.querySelectorAll<HTMLButtonElement>('.prb-tab')].find((t) => t.textContent === name)!.click());
const groupHead = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('.spx-grp-h')].find((b) => b.querySelector('.spx-grp-n')!.textContent === name)!;
const shown = () => [...document.querySelectorAll('.spx-sec-t')].map((x) => x.textContent);
/** The section's button in the list, its group opened first when it is closed. */
const sectionButton = (title: string) => {
  const at = () => [...document.querySelectorAll<HTMLButtonElement>('.spx-sec button')].find((b) => b.textContent?.endsWith(title));
  for (let i = 0; !at() && i < document.querySelectorAll('.spx-grp-h').length; i++) { const h = document.querySelectorAll<HTMLButtonElement>('.spx-grp-h')[i]; if (h.getAttribute('aria-expanded') === 'false') act(() => h.click()); }
  return at()!;
};
const clickSection = (title: string) => { const b = sectionButton(title); act(() => b.click()); };
const lines = () => [...document.querySelectorAll<HTMLDivElement>('.spx-line')];
const paper = () => document.querySelector('.spx-paper')!.textContent ?? '';
const edit = (text: string) => { const ta = document.querySelector<HTMLTextAreaElement>('.spx-line textarea')!; act(() => { ta.value = text; ta.setSelectionRange(text.length, text.length); ta.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); }); };
const spec = () => last.spec!;

describe('Specification page', () => {
  it('opens on the starter wording with the first section, filled from the project, and saves nothing yet', () => {
    render(sampleProject);
    expect(paper()).toContain('1 General requirements');
    expect(paper()).toContain(`electrical installation for ${sampleProject.name}`);
    expect(lines()[0].textContent).toBe('1.1Scope');
    expect(lines()[1].textContent!.startsWith('1.1.1')).toBe(true);
    expect(shown()).toEqual(['General requirements']);
    expect(changes).toBe(0);
  });

  it('a value from the project is shaded; one the project lacks is DATA REQUIRED and counted', () => {
    const p: Project = { ...sampleProject, boards: sampleProject.boards.map((b) => ({ ...b, busbarMaterial: undefined, ipRating: undefined, busbarIcwKa: undefined })), lightning: undefined, earthingPlan: undefined };
    render(p);
    clickSection('LV switchboards');
    expect(document.querySelectorAll('.spx-paper .spx-f').length).toBeGreaterThan(2);
    expect([...document.querySelectorAll('.spx-paper .spx-m')].map((m) => m.textContent)).toEqual(['DATA REQUIRED: Short-time withstand (1 s)', 'DATA REQUIRED: Degree of protection', 'DATA REQUIRED: Busbar material']);
    expect(document.querySelector('.spx-strip .bad')!.textContent).toContain('missing');
    expect([...document.querySelectorAll('.spx-field .bad')].length).toBe(3);
  });

  it('ticking a section includes it and renumbers the list', () => {
    render(sampleProject);
    expect(sectionButton('Structured cabling').textContent).toBe('–Structured cabling');
    act(() => document.querySelector<HTMLInputElement>('input[aria-label="Include Fire alarm"]')!.click());
    expect(spec().sections.find((s) => s.title === 'Fire alarm')!.included).toBe(true);
    expect(sectionButton('Fire alarm').textContent).toBe('11Fire alarm');
    expect(document.querySelector('.spx-strip')!.textContent).toContain('12 of 19 sections');
  });

  describe('the section list in groups', () => {
    const find = (v: string) => act(() => {
      const el = document.querySelector<HTMLInputElement>('input[aria-label="Find a section"]')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const step = (way: 'Previous' | 'Next') => document.querySelector<HTMLButtonElement>(`button[aria-label^="${way} section"]`);

    it('opens one group at a time, closes on a second click, and saves nothing', () => {
      render(sampleProject);
      act(() => groupHead('LV distribution').click());
      expect(shown()).toEqual(['LV switchboards', 'Distribution boards', 'Motor control centres', 'Busbar trunking']);
      act(() => groupHead('ELV systems').click());
      expect(shown()).toEqual(['Fire alarm', 'CCTV and access control', 'Structured cabling']);
      expect(groupHead('ELV systems').textContent).toBe('ELV systems0 of 3');
      act(() => groupHead('ELV systems').click());
      expect(shown()).toEqual([]);
      expect(changes).toBe(0);
    });

    it('counts the missing values of a group', () => {
      render(sampleProject);
      expect(groupHead('General').querySelector('.spx-grp-b')).toBeNull();
      expect(groupHead('LV distribution').querySelector('.spx-grp-b')!.textContent).toBe('1');
      expect(groupHead('Earthing and lightning').querySelector('.spx-grp-b')!.textContent).toBe('4');
    });

    it('finds a section by its title in every group; choosing it clears the search', () => {
      render(sampleProject);
      find('cab');
      expect(shown()).toEqual(['Cables and wiring', 'Cable containment', 'Structured cabling']);
      clickSection('Structured cabling');
      expect(paper()).toContain('Structured cabling');
      expect(document.querySelector<HTMLInputElement>('input[aria-label="Find a section"]')!.value).toBe('');
      expect(groupHead('ELV systems').getAttribute('aria-expanded')).toBe('true');
      find('zzz');
      expect(document.querySelector('.spx-secs')!.textContent).toContain('No section has “zzz” in its title.');
    });

    it('previous and next go through the included sections and open their group', () => {
      render(sampleProject);
      expect(step('Previous')).toBeNull();
      act(() => step('Next')!.click());
      expect(paper()).toContain('2 Distribution transformers');
      expect(groupHead('Supply and MV').getAttribute('aria-expanded')).toBe('true');
      clickSection('Testing, commissioning and handover');
      expect(step('Next')).toBeNull();
      act(() => step('Previous')!.click());
      expect(paper()).toContain('10 Lighting and emergency lighting'); // the ELV sections between are not included;
    });

    it('a new section is listed in the open group, and moves when its title says another', () => {
      render(sampleProject);
      act(() => groupHead('LV distribution').click());
      tabTo('File');
      press('Add section');
      const name = (v: string) => { const el = document.querySelector<HTMLInputElement>('input[aria-label="Section title"]')!; act(() => { el.value = v; el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }); };
      name('Special assemblies');
      expect(shown()).toEqual(['LV switchboards', 'Distribution boards', 'Motor control centres', 'Busbar trunking', 'Special assemblies']);
      act(() => groupHead('LV distribution').click());
      press('Rename section'); // opens the group again to show the box
      name('UPS systems');
      expect(shown().filter((t) => t === 'UPS systems')).toHaveLength(2); // the starter's own, and this one
      expect(groupHead('Supply and MV').getAttribute('aria-expanded')).toBe('true');
      expect(spec().sections[19].title).toBe('UPS systems');
    });
  });

  it('a section that is not included can still be read and edited, and says so', () => {
    render(sampleProject);
    clickSection('Fire alarm');
    expect(paper()).toContain('This section is not included in the specification');
    expect(lines().length).toBe(starterSpec().sections.find((s) => s.title === 'Fire alarm')!.clauses.length);
  });

  it('click a clause to edit its wording; the field stays a field', () => {
    render(sampleProject);
    act(() => lines()[1].click());
    const ta = document.querySelector<HTMLTextAreaElement>('.spx-line textarea')!;
    expect(ta.value).toContain('{{project.name}}');
    edit('This document covers the electrical works for {{project.name}}.');
    expect(spec().sections[0].clauses[1].text).toBe('This document covers the electrical works for {{project.name}}.');
    expect(changes).toBe(1);
    act(() => lines()[2].click());
    expect(lines()[1].textContent).toBe(`1.1.1This document covers the electrical works for ${sampleProject.name}.`);
    expect(changes).toBe(1);
  });

  it('Insert field puts a project value where the cursor was', () => {
    render(sampleProject);
    act(() => lines()[1].click());
    const ta = document.querySelector<HTMLTextAreaElement>('.spx-line textarea')!;
    // Going to the ribbon takes the cursor out of the clause: where it was is remembered.
    act(() => { ta.value = 'Supply: .'; ta.setSelectionRange(8, 8); ta.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
    const select = document.querySelector<HTMLSelectElement>('select[aria-label="Insert field"]')!;
    act(() => { select.value = 'project.voltage'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(spec().sections[0].clauses[1].text).toBe('Supply: {{project.voltage}}.');
    expect(select.querySelector('option[value="project.voltage"]')!.textContent).toBe(`System voltage — ${sampleProject.voltageV} V`);
  });

  it('Home tools: add a clause after the one selected, change its style, move it and delete it', () => {
    render(sampleProject);
    act(() => lines()[1].click());
    press('Add clause');
    expect(spec().sections[0].clauses[2].text).toBe('New clause.');
    expect(lines()[2].className).toContain('sel');
    press('Note');
    expect(spec().sections[0].clauses[2].kind).toBe('note');
    expect(tool('Note').getAttribute('aria-pressed')).toBe('true');
    press('Move up');
    expect(spec().sections[0].clauses[1].kind).toBe('note');
    press('Delete clause');
    expect(spec().sections[0].clauses.map((c) => c.text)).toEqual(starterSpec(sampleProject).sections[0].clauses.map((c) => c.text));
    expect(tool('Delete clause').disabled).toBe(true);
    press('Undo');
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('File tools: add, rename, move and delete a section; back to the starter wording', () => {
    render(sampleProject);
    tabTo('File');
    press('Add section');
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Section title"]')!;
    act(() => { input.value = 'Standby generator'; input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(spec().sections.map((s) => s.title)[19]).toBe('Standby generator');
    expect(paper()).toContain('No clauses yet');
    press('Move section up');
    expect(spec().sections.map((s) => s.title)[18]).toBe('Standby generator');
    press('Delete section');
    expect(spec().sections.length).toBe(19);
    press('Starter wording');
    expect(spec()).toEqual(starterSpec(sampleProject));
    expect(status[0]).toContain('starter wording is back');
  });

  it('Home tab groups are in order without Export Word, and no later-stage tool remains on any tab', () => {
    render(sampleProject);
    const groups = [...document.querySelectorAll('.prb-group')].map((g) => g.getAttribute('aria-label'));
    expect(groups).toEqual(['Clipboard', 'Font', 'Editing', 'Project data', 'Clauses', 'Styles']);
    expect(tool('Export Word')).toBeUndefined();
    const fontTools = [...document.querySelectorAll('.prb-group[aria-label="Font"] button')].map((b) => b.getAttribute('aria-label'));
    expect(fontTools).toEqual(['Bold', 'Italic', 'Underline', 'Align left', 'Justify', 'Clear format']);
    for (const tab of ['File', 'Home', 'Specification', 'Insert', 'Review']) {
      tabTo(tab);
      const later = [...document.querySelectorAll<HTMLButtonElement>('.prb button')].filter((b) => b.title.includes('later stage'));
      expect(later, tab).toEqual([]);
      if (tab === 'File' || tab === 'Specification' || tab === 'Review') expect(tool('Export Word')).toBeDefined();
      if (tab === 'Insert') expect(tool('Export Word')).toBeUndefined();
    }
    expect(document.body.textContent).not.toContain('Greyed tools come in later stages.');
    tabTo('Home');
    expect(document.querySelector<HTMLSelectElement>('select[aria-label="Insert field"]')!.disabled).toBe(true);
  });

  it('exports the specification to Word and to PDF, and says when values in it are DATA REQUIRED', async () => {
    saved.length = 0;
    render({ ...sampleProject, boards: sampleProject.boards.map((b) => ({ ...b, busbarMaterial: undefined })) });
    tabTo('File');
    await act(async () => { tool('Export Word').click(); await vi.waitFor(() => expect(saved.length).toBe(1)); });
    expect(saved[0].name).toMatch(/Electrical-specification\.docx$/);
    expect(new TextDecoder().decode(saved[0].bytes!.subarray(0, 2))).toBe('PK');
    await vi.waitFor(() => expect(status.some((m) => m.includes('DATA REQUIRED'))).toBe(true));
    await act(async () => { tool('Export PDF').click(); await vi.waitFor(() => expect(saved.length).toBe(2)); });
    expect(saved[1].name).toMatch(/Electrical-specification\.pdf$/);
    expect(saved[1].html).toContain('<h2>4 LV switchboards</h2>');
    expect(saved[1].html).toContain('DATA REQUIRED: Busbar material');
  });

  it('with no section included there is nothing to export', () => {
    const none = { ...starterSpec(), sections: starterSpec().sections.map((x) => ({ ...x, included: false })) };
    render({ ...sampleProject, spec: none });
    tabTo('File');
    expect(tool('Export Word').disabled).toBe(true);
  });

  it('indents a clause into a lettered item and back, and marks a page break before it', () => {
    render(sampleProject);
    act(() => lines()[2].click());
    expect(tool('Outdent').disabled).toBe(true);
    press('Indent');
    expect(lines()[2].textContent!.startsWith('a)')).toBe(true);
    expect(lines()[2].classList.contains('l1')).toBe(true);
    press('Indent');
    expect(spec().sections[0].clauses[2].level).toBe(2);
    expect(tool('Indent').disabled).toBe(true);
    press('Outdent'); press('Outdent');
    expect(lines()[2].textContent!.startsWith('1.1.2')).toBe(true);
    press('Page break');
    expect(spec().sections[0].clauses[2].breakBefore).toBe(true);
    expect(lines()[2].classList.contains('brk')).toBe(true);
    expect(tool('Page break').getAttribute('aria-pressed')).toBe('true');
  });

  it('makes a section an appendix: lettered, after the numbered sections', () => {
    render(sampleProject);
    tabTo('File');
    press('Appendix');
    expect(spec().sections[0].appendix).toBe(true);
    expect(sectionButton('General requirements').textContent).toBe('AGeneral requirements');
    expect(paper()).toContain('Appendix A — General requirements');
    expect(sectionButton('LV switchboards').textContent).toBe('3LV switchboards');
    press('Appendix');
    expect(sectionButton('General requirements').textContent).toBe('1General requirements');
  });

  describe('templates and the specification file', () => {
    const card = (label: string) => document.querySelector<HTMLElement>(`section[aria-label="${label}"]`);
    const setValue = (el: HTMLInputElement | HTMLSelectElement, v: string) => act(() => {
      const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, v);
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    });
    const now = () => last.spec ?? starterSpec(last);
    const click = (label: string) => act(() => [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.trim() === label || b.getAttribute('aria-label') === label)!.click());

    it('saves a heading with its clauses as a template and adds it in another section', () => {
      render(sampleProject);
      act(() => lines()[0].click()); // 1.1 Scope, a heading
      const under = now().sections[0].clauses.findIndex((c, i) => i > 0 && c.kind === 'heading');
      tabTo('File');
      press('Save as template');
      expect(card('Save as template')!.querySelector<HTMLSelectElement>('select')!.value).toBe('clauses');
      const saveButton = () => [...card('Save as template')!.querySelectorAll('button')].find((b) => b.textContent === 'Save template')!;
      expect(saveButton().disabled).toBe(true); // no name yet
      setValue(card('Save as template')!.querySelector<HTMLInputElement>('input[aria-label="Template name"]')!, 'Scope wording');
      act(() => saveButton().click());
      expect(status[status.length - 1]).toBe(`Template saved: Scope wording (clauses, ${under} lines)`);
      expect(card('Templates')!.textContent).toContain('Scope wording');
      expect(JSON.parse(localStorage.getItem('lvds.specTemplates')!)).toHaveLength(1);
      // use it in the second section
      clickSection('LV switchboards');
      const before = now().sections[7].clauses.length;
      click('Use template Scope wording');
      expect(now().sections[7].clauses.length).toBe(before + under);
      expect(now().sections[7].clauses[before].text).toBe(now().sections[0].clauses[0].text);
      expect(new Set(now().sections.flatMap((x) => x.clauses.map((c) => c.id))).size).toBe(now().sections.reduce((n, x) => n + x.clauses.length, 0));
      click('Delete template Scope wording');
      expect(card('Templates')!.textContent).toContain('No templates yet');
      expect(JSON.parse(localStorage.getItem('lvds.specTemplates')!)).toEqual([]);
    });

    it('saves the whole specification as a template; using it replaces the sections and says how to get back', () => {
      render(sampleProject);
      tabTo('File');
      press('Save as template');
      setValue(card('Save as template')!.querySelector<HTMLSelectElement>('select')!, 'spec');
      setValue(card('Save as template')!.querySelector<HTMLInputElement>('input[aria-label="Template name"]')!, 'Office standard');
      click('Save template');
      const titles = now().sections.map((x) => x.title);
      act(() => root.unmount()); root = createRoot(host);
      render({ ...sampleProject, spec: { title: 'Other', info: { number: 'X-1' }, sections: [{ id: 'S1', title: 'Only', included: true, clauses: [] }] } });
      tabTo('File');
      press('Templates');
      click('Use template Office standard');
      expect(now().sections.map((x) => x.title)).toEqual(titles);
      expect(now().info).toEqual({ number: 'X-1' });
      expect(status[status.length - 1]).toContain('undo to return to yours');
    });

    it('saves the specification as a file of its own and opens one', async () => {
      saved.length = 0;
      render(sampleProject);
      tabTo('File');
      await act(async () => { tool('Save specification as').click(); await vi.waitFor(() => expect(saved.length).toBe(1)); });
      expect(saved[0].name.endsWith('.lvspec')).toBe(true);
      expect(JSON.parse(saved[0].text!)).toMatchObject({ format: 'lvds-specification', spec: { title: 'Electrical specification' } });
      const open = async (name: string, text: string) => {
        const input = document.querySelector<HTMLInputElement>('input[aria-label="Specification file"]')!;
        Object.defineProperty(input, 'files', { configurable: true, value: [new File([text], name)] });
        await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); await vi.waitFor(() => expect(status[status.length - 1]).toContain(name)); });
      };
      await open('other.lvspec', JSON.stringify({ format: 'lvds-specification', version: 1, spec: { title: 'Opened', sections: [{ id: 'S9', title: 'From file', included: true, clauses: [] }] } }));
      expect(now().title).toBe('Opened');
      expect(sectionButton('From file')).toBeTruthy();
      const before = changes;
      await open('notes.lvspec', 'not a specification');
      expect(status[status.length - 1]).toBe('notes.lvspec: not a specification saved by LV Design Studio');
      expect(changes).toBe(before);
    });
  });

  describe('Review tab: the specification\'s own revisions', () => {
    const typeIn = (label: string, v: string) => act(() => {
      const el = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const card = (label: string) => document.querySelector<HTMLElement>(`section[aria-label="${label}"]`)!;
    const editFirstClause = (text: string) => {
      tabTo('Home');
      act(() => lines()[1].click());
      edit(text);
    };

    it('issues a revision, tracks the edits after it as the next draft, and shows them on the page and in the list', async () => {
      saved.length = 0;
      render(sampleProject);
      tabTo('Review');
      expect(tool('Issue revision').disabled).toBe(true); // no description yet
      expect(card('Revisions').textContent).toContain('None issued yet');
      typeIn('Revision description', 'Issued for tender'); typeIn('Revision by', 'PS');
      press('Issue revision');
      expect(spec().revisions!.map((r) => [r.id, r.description, r.by])).toEqual([['A', 'Issued for tender', 'PS']]);
      expect(status[status.length - 1]).toBe('Specification revision A issued');
      expect(document.querySelector('.spx-strip')!.textContent).toContain('Revision A issued');
      typeIn('Revision description', 'Again');
      expect(card('Revisions').textContent).toContain('Nothing has changed since revision A.');

      editFirstClause('A reworded first clause.');
      expect(lines()[1].classList.contains('rvc')).toBe(true);
      expect(lines()[1].getAttribute('data-rev')).toBe('B');
      expect(lines()[0].classList.contains('rvc')).toBe(false);
      expect(document.querySelector('.spx-strip')!.textContent).toContain('Draft of revision B · 1 change since A');
      tabTo('Review');
      expect(card('Changes').textContent).toContain('Changes in revision B (draft) — against revision A');
      expect(card('Changes').textContent).toContain('ChangedA reworded first clause.');

      press('Revision cloud'); press('Deleted text'); press('Change list page'); press('Highlight');
      expect(spec().marks).toEqual({ cloud: true, deleted: true, list: true, highlight: false });
      await act(async () => { tool('Export PDF').click(); await vi.waitFor(() => expect(saved.length).toBe(1)); });
      expect(saved[0].html).toContain('<h2>Changes in revision B (draft)</h2>');
      expect(saved[0].html).toContain('class="cl  cld"');

      typeIn('Revision description', 'Wording revised');
      press('Issue revision');
      expect(spec().revisions!.map((r) => r.id)).toEqual(['A', 'B']);
      expect(status[status.length - 1]).toBe('Specification revision B issued — 1 change against revision A');
      expect(card('Changes').textContent).toContain('Changes in revision B — against revision A');
      // a row of the list opens its section on the Home tab
      act(() => card('Changes').querySelector<HTMLElement>('tr.go')!.click());
      expect(document.querySelector('.spx-paper')).not.toBeNull();
      expect(lines()[1].classList.contains('rvc')).toBe(true);
    });

    it('takes a chosen revision id, refuses a repeated one, and withdraws the last revision', () => {
      render(sampleProject);
      tabTo('Review');
      typeIn('Revision id', 'P1'); typeIn('Revision description', 'Preliminary');
      press('Issue revision');
      expect(spec().revisions![0].id).toBe('P1');
      expect(document.querySelector<HTMLInputElement>('input[aria-label="Revision id"]')!.placeholder).toBe('P2');
      editFirstClause('Changed again.');
      tabTo('Review');
      typeIn('Revision id', 'p1'); typeIn('Revision description', 'x');
      expect(tool('Issue revision').disabled).toBe(true);
      expect(card('Revisions').textContent).toContain('Revision p1 is already issued.');
      press('Withdraw last');
      expect(spec().revisions).toEqual([]);
      expect(status[status.length - 1]).toContain('Revision P1 withdrawn');
      expect(tool('Withdraw last').disabled).toBe(true);
    });
  });

  describe('opening a Word document and linking its values', () => {
    const card = () => document.querySelector<HTMLElement>('section[aria-label="Link values to the project"]');
    const openFile = async (name: string, bytes: Uint8Array | string) => {
      const input = document.querySelector<HTMLInputElement>('input[aria-label="Word document"]')!;
      const file = new File([bytes as BlobPart], name);
      if (!file.arrayBuffer) Object.defineProperty(file, 'arrayBuffer', { value: async () => (typeof bytes === 'string' ? new TextEncoder().encode(bytes).buffer : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)) });
      Object.defineProperty(input, 'files', { configurable: true, value: [file] });
      await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); await vi.waitFor(() => expect(status[status.length - 1]).toContain(name), { timeout: 5000 }); });
    };

    it('reads the wording, keeps the document information and page setup, and offers the project values it found', async () => {
      const { Packer } = await import('docx');
      const { buildSpecDocx } = await import('../../docs/specWord');
      const name = sampleProject.name;
      const word: Project = { ...sampleProject, spec: { title: 'From Word', setup: { cover: { on: false }, contents: { on: false } }, sections: [{ id: 'S1', title: 'General', included: true, clauses: [
        { id: 'C1', kind: 'heading', text: 'Scope' }, { id: 'C2', kind: 'clause', text: `These works are for ${name}.` }, { id: 'C3', kind: 'clause', text: 'Nothing to link here.' }] }] } };
      const bytes = new Uint8Array(await Packer.toBuffer(buildSpecDocx(word, word.spec!)));
      render({ ...sampleProject, spec: { ...starterSpec(), info: { number: 'E-7' }, setup: { watermark: 'DRAFT' } } });
      tabTo('File');
      await openFile('office.docx', bytes);
      expect(spec().info).toEqual({ number: 'E-7' });
      expect(spec().setup).toEqual({ watermark: 'DRAFT' });
      const general = spec().sections.find((x) => x.title === 'General')!;
      expect(general.clauses.map((c) => c.text)).toEqual(['Scope', `These works are for ${name}.`, 'Nothing to link here.']);
      expect(status[status.length - 1]).toContain('Word document opened — office.docx');
      expect(status[status.length - 1]).toContain('undo to return');
      // the project name was found typed in the wording
      expect(card()!.textContent).toContain(`${name} → Project name`);
      act(() => [...card()!.querySelectorAll('button')].find((b) => b.textContent === 'Link the ticked values')!.click());
      expect(spec().sections.find((x) => x.title === 'General')!.clauses[1].text).toBe('These works are for {{project.name}}.');
      expect(status[status.length - 1]).toMatch(/^Linked to the project: \d+ place/);
      expect(card()).toBeNull();
    });

    it('a value that is unticked is left as typed', () => {
      const name = sampleProject.name;
      render({ ...sampleProject, spec: { title: 'x', sections: [{ id: 'S1', title: 'General', included: true, clauses: [{ id: 'C1', kind: 'clause', text: `For ${name}.` }] }] } });
      press('Link values');
      act(() => document.querySelector<HTMLInputElement>('input[aria-label="Link Project name"]')!.click());
      const go = [...card()!.querySelectorAll('button')].find((b) => b.textContent === 'Link the ticked values')!;
      expect(go.disabled).toBe(true);
      expect(spec().sections[0].clauses[0].text).toBe(`For ${name}.`);
    });

    it('says so when the file is not a Word document, and changes nothing', async () => {
      render(sampleProject);
      tabTo('File');
      const before = changes;
      await openFile('notes.docx', 'plain text');
      expect(status[status.length - 1]).toContain('notes.docx: The file is not a Word document (.docx)');
      expect(changes).toBe(before);
    });
  });

  describe('tables and pictures', () => {
    const paste = (target: Element, text: string) => act(() => {
      const e = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(e, 'clipboardData', { value: { getData: (t: string) => (t === 'text/plain' ? text : ''), files: [] } });
      target.dispatchEvent(e);
    });
    const page = () => document.querySelector('.spx-paper')!;
    const cellBox = (r: number, c: number) => document.querySelector<HTMLInputElement>(`.spx-tb input[aria-label$="row ${r} column ${c}"]`)!;
    const leave = (el: HTMLInputElement, v: string) => act(() => { el.focus(); el.value = v; el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
    const toolIn = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.spx-blk-tools button')].find((b) => b.textContent!.trim() === label)!;

    it('cells copied from a sheet and pasted on the page become a table after the clause being edited', () => {
      render(sampleProject);
      act(() => lines()[1].click());
      paste(page(), 'Board\tRating\nMDB-1\t1600 A\n');
      const c = spec().sections[0].clauses;
      expect(c[2]).toMatchObject({ kind: 'table', text: '', table: { rows: [['Board', 'Rating'], ['MDB-1', '1600 A']] } });
      expect(status[status.length - 1]).toBe('Table added from the copied cells: 2 rows × 2 columns');
      expect(document.querySelector('.spx-tb th input')).not.toBeNull(); // selected, ready to edit
    });

    it('plain text pasted on the page is left alone', () => {
      render(sampleProject);
      const before = changes;
      paste(page(), 'Only a sentence.');
      expect(changes).toBe(before);
    });

    it('edits a cell and the caption, adds and deletes rows and columns, and turns the header row off', () => {
      render(sampleProject);
      tabTo('Insert');
      press('Add table');
      const table = () => spec().sections[0].clauses.find((x) => x.kind === 'table')!;
      expect(table().table!.rows).toEqual([['', '', ''], ['', '', ''], ['', '', '']]);
      leave(cellBox(1, 1), 'Board');
      leave(document.querySelector<HTMLInputElement>('.spx-capin')!, 'Main boards');
      expect(table()).toMatchObject({ text: 'Main boards', table: { rows: [['Board', '', ''], ['', '', ''], ['', '', '']] } });
      act(() => cellBox(2, 2).focus());
      act(() => toolIn('Add row').click());
      act(() => toolIn('Add column').click());
      expect(table().table!.rows.map((r) => r.length)).toEqual([4, 4, 4, 4]);
      act(() => cellBox(4, 4).focus());
      act(() => toolIn('Delete row').click());
      expect(toolIn('Delete column').disabled).toBe(true); // no cell chosen after a delete
      act(() => cellBox(1, 4).focus());
      act(() => toolIn('Delete column').click());
      expect(table().table!.rows).toEqual([['Board', '', ''], ['', '', ''], ['', '', '']]);
      act(() => document.querySelector<HTMLInputElement>('.spx-blk-tools input[type="checkbox"]')!.click());
      expect(table().table!.header).toBe(false);
      expect(document.querySelector('.spx-tb th')).toBeNull();
      tabTo('Home');
      expect(tool('Clause heading').disabled).toBe(true);
      expect(tool('Indent').disabled).toBe(true);
    });

    it('copies one of the project sheets in as a table', () => {
      render({ ...sampleProject, sheets: { sheets: [{ id: 'SH1', name: 'Loads', cells: { A1: 'Load', B1: 'kW', A2: 'Total', B2: '=40+2' }, styles: {}, widths: {}, rows: 40, cols: 12 }] } } as Project);
      tabTo('Insert');
      act(() => { const sel = document.querySelector<HTMLSelectElement>('select[aria-label="Table from sheet"]')!; sel.value = 'SH1'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
      expect(spec().sections[0].clauses.find((x) => x.kind === 'table')!.table!.rows).toEqual([['Load', 'kW'], ['Total', '42']]);
      expect(status[status.length - 1]).toContain('sheet Loads: 2 × 2');
    });

    it('shows a picture with its numbered caption and sets its width', () => {
      const image = { src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAAoCAIAAAC6iKlyAAAAc0lEQVR4Xu3QQQ0AIBDAMMC/5yOIYK/WwJLtmVn8d/4neIyOGB0xOmJ0xOiI0RGjI0ZHjI4YHTE6YnTE6IjREaMjRkeMjhgdMTpidMToiNERoyNGR4yOGB0xOmJ0xOiI0RGjI0ZHjI4YHTE6YnTE6IjRkQub1QNNNLL5wAAAAABJRU5ErkJggg==', w: 120, h: 40 };
      const base = starterSpec();
      render({ ...sampleProject, spec: { ...base, sections: base.sections.map((x, i) => (i ? x : { ...x, clauses: [...x.clauses, { id: 'P1', kind: 'image' as const, text: 'Riser', image }] })) } });
      const pic = document.querySelector<HTMLElement>('[data-clause="P1"]')!;
      expect(pic.querySelector('.spx-cap')!.textContent).toBe('Figure 1 — Riser');
      expect(pic.querySelector<HTMLImageElement>('img')!.style.width).toBe('60%');
      act(() => pic.click());
      act(() => { const sel = document.querySelector<HTMLSelectElement>('select[aria-label="Picture width"]')!; sel.value = '40'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
      expect(spec().sections[0].clauses.find((x) => x.id === 'P1')!.image).toEqual({ ...image, widthPct: 40 });
    });
  });

  describe('Specification tab: document information and page setup', () => {
    const box = (label: string) => document.querySelector<HTMLInputElement>(`.spx-setup [aria-label="${label}"]`)!;
    const type = (label: string, v: string) => act(() => { const el = box(label); el.value = v; el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
    const choose = (label: string, v: string) => act(() => { const el = document.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!; el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); });
    const topicTo = (name: string) => act(() => [...document.querySelectorAll<HTMLButtonElement>('.spx-set-nav [role="tab"]')].find((b) => b.querySelector('.spx-set-tab-name')?.textContent === name)!.click());

    it('sets the number, status and a party; a blank party shows what the project has', () => {
      render({ ...sampleProject, info: { ...sampleProject.info, owner: 'Owner Co' } });
      tabTo('Specification');
      expect(box('Client').placeholder).toBe('From the project: Owner Co');
      type('Document number', 'E-001'); type('Status', 'For tender'); type('Main contractor', 'Build Co');
      expect(spec().info).toEqual({ number: 'E-001', status: 'For tender', mainContractor: 'Build Co' });
      expect(document.querySelector('.spx-strip span[title]')!.getAttribute('title')).toContain('E-001 · For tender');
      expect(changes).toBe(3);
    });

    it('adds a detail, uses it in a clause, and says so when a detail in use is removed', () => {
      render(sampleProject);
      tabTo('Specification');
      press('Add detail');
      type('Detail D1 name', 'Plot number'); type('Detail D1 value', '373-1245');
      expect(spec().info!.details).toEqual([{ id: 'D1', name: 'Plot number', value: '373-1245' }]);
      tabTo('Home');
      act(() => lines()[1].click());
      act(() => { const sel = document.querySelector<HTMLSelectElement>('select[aria-label="Insert field"]')!; sel.value = 'detail.D1'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
      act(() => lines()[0].click());
      expect(paper()).toContain('373-1245');
      tabTo('Specification');
      act(() => document.querySelector<HTMLButtonElement>('button[aria-label="Remove detail Plot number"]')!.click());
      expect(spec().info!.details).toEqual([]);
      expect(status[status.length - 1]).toContain('1 clause used it');
    });

    it('sets paper, margins, a footer slot, the logo position and the watermark; the preview and the PDF follow', async () => {
      saved.length = 0;
      render(sampleProject);
      tabTo('Specification');
      topicTo('Page');
      choose('Paper', 'A3'); choose('Orientation', 'landscape');
      type('Margin top', '30'); type('Margin left', '500');
      topicTo('Header and footer');
      type('Footer left', '{{doc.title}} — {{page}}/{{pages}}'); type('Watermark', 'DRAFT');
      expect(spec().setup).toMatchObject({ paper: 'A3', landscape: true, watermark: 'DRAFT' });
      expect(spec().setup!.marginsMm).toMatchObject({ top: 30, left: 60 });
      expect(document.querySelector('.spx-foot')!.textContent).toContain('Electrical specification — 1/1');
      expect(document.querySelector('.spx-strip span[title]')!.getAttribute('title')).toContain('A3 landscape · watermark DRAFT');
      await act(async () => { tool('Export PDF').click(); await vi.waitFor(() => expect(saved.length).toBe(1)); });
      expect(saved[0].html).toContain('size: A3 landscape; margin: 30mm');
      expect(saved[0].html).toContain('<div class="wm"><span>DRAFT</span></div>');
      press('Default page setup');
      expect(spec().setup).toBeUndefined();
    });

    it('turns the cover page and the contents page on and off, and sets what each shows', async () => {
      saved.length = 0;
      render(sampleProject);
      tabTo('Specification');
      topicTo('Cover and contents');
      expect(tool('Cover page').getAttribute('aria-pressed')).toBe('true');
      const tick = (label: string) => act(() => [...document.querySelectorAll<HTMLLabelElement>('.spx-tick')].find((l) => l.textContent!.trim() === label)!.querySelector('input')!.click());
      tick('List the clause headings'); tick('Revision table'); type('Note on the cover', 'Read with the drawings.');
      expect(spec().setup).toEqual({ contents: { headings: true }, cover: { revisions: false, note: 'Read with the drawings.' } });
      await act(async () => { tool('Export PDF').click(); await vi.waitFor(() => expect(saved.length).toBe(1)); });
      expect(saved[0].html).toContain('<section class="cover');
      expect(saved[0].html).toContain('class="l2"');
      press('Cover page'); press('Contents page');
      expect(spec().setup).toMatchObject({ cover: { on: false }, contents: { on: false } });
      expect(document.querySelector('.spx-strip span[title]')!.getAttribute('title')).toContain('No cover page · no contents page');
      expect(document.querySelector<HTMLInputElement>('input[aria-label="Cover: Logo"]')!.disabled).toBe(true);
    });

    it('the header on the page follows the header slots', () => {
      render({ ...sampleProject, spec: { ...starterSpec(), setup: { header: ['{{doc.number}}', 'Tender issue', ''] }, info: { number: 'E-9' } } });
      expect(document.querySelector('.spx-head')!.textContent).toBe('E-9Tender issue');
    });
  });
});

describe('Specification page — live schedules on the Insert tab', () => {
  const live = () => spec().sections[0].clauses.find((c) => c.schedule)!;
  const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.spx-blk-tools button')].find((b) => b.textContent === label)!;
  const boardCol = () => [...document.querySelectorAll('.spx-tb tr')].slice(1).map((r) => r.children[0].textContent);

  it('puts the board schedule in with its caption, live, and follows the project', () => {
    render(sampleProject);
    tabTo('Insert');
    press('Board schedule');
    expect(live()).toMatchObject({ kind: 'table', text: 'Board schedule', schedule: { kind: 'boards' } });
    expect(live().table).toBeUndefined(); // no copy of the rows is kept
    expect(status[status.length - 1]).toBe('Board schedule added: 5 rows, live: it follows the project');
    expect(boardCol()).toEqual(['MDB-1', 'SMDB-GF', 'DB-GF1', 'SMDB-FF', 'MCC-1']);
    expect(document.querySelectorAll('.spx-tb input')).toHaveLength(0);
    expect(document.querySelector('.spx-live')!.textContent).toBe('Live: follows the project');
    render({ ...last, boards: last.boards.filter((b) => b.id !== 'MCC-1'), feeders: last.feeders.filter((f) => f.boardId !== 'MCC-1' && f.feedsBoardId !== 'MCC-1') });
    expect(boardCol()).not.toContain('MCC-1');
  });

  it('chooses the boards, keeps at least one, and goes back to all', () => {
    render(sampleProject);
    tabTo('Insert');
    press('Load summary');
    act(() => button('Choose boards…').click());
    const box = (id: string) => [...document.querySelectorAll('.spx-boards label')].find((l) => l.textContent!.trim() === id)!.querySelector('input')!;
    for (const id of ['MDB-1', 'SMDB-GF', 'DB-GF1', 'SMDB-FF']) act(() => box(id).click());
    expect(live().schedule!.boardIds).toEqual(['MCC-1']);
    expect(boardCol()).toEqual(['MCC-1']);
    act(() => box('MCC-1').click());
    expect(live().schedule!.boardIds).toEqual(['MCC-1']);
    expect(status[status.length - 1]).toContain('keep at least one board');
    act(() => button('All boards').click());
    expect(live().schedule).toEqual({ kind: 'loads' });
  });

  it('changes to a table that can be edited', () => {
    render(sampleProject);
    tabTo('Insert');
    press('Transformer schedule');
    act(() => button('Change to a table I can edit').click());
    const c = spec().sections[0].clauses.find((x) => x.kind === 'table')!;
    expect(c.schedule).toBeUndefined();
    expect(c.table!.rows[1][0]).toBe('TX-1');
    expect(document.querySelectorAll('.spx-tb input').length).toBeGreaterThan(0);
  });

  it('follows a sheet, and says so when the sheet is gone', () => {
    const sheets = { sheets: [{ id: 'SH1', name: 'Finishes', cells: { A1: 'Panel', A2: 'MDB' }, styles: {}, widths: {}, rows: 40, cols: 12 }] };
    render({ ...sampleProject, sheets } as Project);
    tabTo('Insert');
    act(() => { const sel = document.querySelector<HTMLSelectElement>('select[aria-label="Live table from sheet"]')!; sel.value = 'SH1'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(live().schedule).toEqual({ kind: 'sheet', sheetId: 'SH1', sheetName: 'Finishes' });
    render({ ...last, sheets: { sheets: [] } } as unknown as Project);
    expect(document.querySelector('.spx-tb .spx-m')!.textContent).toBe('DATA REQUIRED: the sheet “Finishes” is no longer in the project');
    expect(button('Change to a table I can edit').disabled).toBe(true);
    expect(document.querySelector('.spx-strip .bad[title]')!.getAttribute('title')).toContain('Sheet Finishes');
  });
});

describe('Specification page — Match project on the Review tab', () => {
  const matchCard = () => document.querySelector<HTMLElement>('section[aria-label="Match the sections to the project"]');
  const checkbox = (title: string) => document.querySelector<HTMLInputElement>(`input[aria-label="Match ${title}"]`)!;
  const panelBtn = (startsWith: string) => [...matchCard()!.querySelectorAll<HTMLButtonElement>('.spx-blk-tools button')].find((b) => b.textContent!.startsWith(startsWith))!;

  it('opens the panel, sets default ticks, applies chosen rows in one save, preserves wording, and clears the summary count', () => {
    const base = starterSpec(sampleProject);
    // Custom wording in General requirements, Distribution transformers unticked, Solar PV removed,
    // Standby generators ticked (absent in sampleProject), Cable containment ticked (no trays).
    const custom = {
      ...base,
      sections: base.sections
        .filter((s) => s.id !== 'S6')
        .map((s) => (s.id === 'S1'
          ? { ...s, clauses: [{ id: 'C1', kind: 'clause' as const, text: 'Office wording stays.' }] }
          : s.id === 'S3' ? { ...s, included: false }
            : s.id === 'S4' ? { ...s, included: true } : s))
    };
    render({ ...sampleProject, spec: custom });

    // Summary line shows the count of match rows (2 add/tick + 2 untick = 4).
    expect(document.querySelector('.spx-strip')!.textContent).toContain('Match project: 4 to look at');

    // Open the panel on the Review tab; Revisions and Changes cards are replaced while open.
    tabTo('Review');
    expect(document.querySelector('section[aria-label="Revisions"]')).not.toBeNull();
    press('Match project');
    expect(matchCard()).not.toBeNull();
    expect(document.querySelector('section[aria-label="Revisions"]')).toBeNull();
    expect(document.querySelector('section[aria-label="Changes"]')).toBeNull();

    // Default ticks: add/tick rows start ticked, untick rows start unticked.
    expect(checkbox('Distribution transformers').checked).toBe(true);
    expect(checkbox('Solar PV').checked).toBe(true);
    expect(checkbox('Standby generators and changeover').checked).toBe(false);
    expect(checkbox('Cable containment').checked).toBe(false);
    expect(panelBtn('Apply').textContent).toBe('Apply 2 changes');
    // Untick rows display their section number and title as numbered on the page.
    expect(matchCard()!.textContent).toContain('In the project, not in the specification');
    expect(matchCard()!.textContent).toContain('In the specification, not found in the project');
    expect(matchCard()!.textContent).toContain('2 Standby generators and changeover');

    // Untick one add row (Solar PV) and tick one untick row (Standby generators) -> 2 changes: 1 ticked, 1 unticked.
    act(() => { checkbox('Solar PV').click(); });
    act(() => { checkbox('Standby generators and changeover').click(); });
    expect(panelBtn('Apply').textContent).toBe('Apply 2 changes');

    changes = 0;
    act(() => { panelBtn('Apply').click(); });
    expect(changes).toBe(1); // one save only, so one Undo takes it all back
    expect(status[status.length - 1]).toBe('Sections matched to the project: 1 ticked, 1 unticked (undo to return)');
    expect(matchCard()).not.toBeNull(); // panel stays open
    // Wording of untouched sections and unticked sections stays intact.
    expect(spec().sections.find((s) => s.id === 'S1')!.clauses[0].text).toBe('Office wording stays.');
    expect(spec().sections.find((s) => s.id === 'S4')!.included).toBe(false);
    expect(spec().sections.find((s) => s.id === 'S4')!.clauses.length).toBeGreaterThan(0);
    // Remaining rows: Solar PV (add, reset to ticked after Apply) and Cable containment (untick, starts unticked).
    expect(checkbox('Solar PV').checked).toBe(true);
    expect(checkbox('Cable containment').checked).toBe(false);
    expect(panelBtn('Apply').textContent).toBe('Apply 1 change');
    expect(document.querySelector('.spx-strip')!.textContent).toContain('Match project: 2 to look at');

    // Tick Cable containment and Apply both remaining rows.
    act(() => { checkbox('Cable containment').click(); });
    act(() => { panelBtn('Apply').click(); });
    expect(changes).toBe(2);
    expect(status[status.length - 1]).toBe('Sections matched to the project: 1 added, 1 unticked (undo to return)');
    expect(matchCard()!.textContent).toContain('The sections match the project.');
    expect(panelBtn('Apply').disabled).toBe(true);
    expect(document.querySelector('.spx-strip')!.textContent).not.toContain('Match project:');

    // Close restores Revisions and Changes.
    act(() => { panelBtn('Close').click(); });
    expect(matchCard()).toBeNull();
    expect(document.querySelector('section[aria-label="Revisions"]')).not.toBeNull();
  });
});

describe('Specification page — Check specification on the Review tab', () => {
  const checkCard = () => document.querySelector<HTMLElement>('section[aria-label="Check of the specification"]');
  const filterBtn = (startsWith: string) => [...checkCard()!.querySelectorAll<HTMLButtonElement>('.spx-blk-tools button')].find((b) => b.textContent!.startsWith(startsWith))!;

  it('opens above Revisions and Changes, filters, navigates to a clause, applies fixes in one save, and updates strip and badges', () => {
    const base = starterSpec(sampleProject);
    const custom = {
      ...base,
      sections: base.sections.map((s) => (s.id === 'S8'
        ? { ...s, clauses: [{ id: 'C900', kind: 'clause' as const, text: 'The main switchboard shall be rated 2,000 A.' }, ...s.clauses] }
        : s))
    };
    render({ ...sampleProject, spec: custom });

    // Summary strip shows the typed difference before Match project.
    const strip = document.querySelector('.spx-strip')!.textContent!;
    expect(strip).toContain('1 typed value differs from the project');
    expect(strip.indexOf('1 typed value differs')).toBeLessThan(strip.indexOf('Match project:'));

    // Section group badge counts missing + different in LV distribution (1 missing + 1 different = 2) with "to look at".
    const lvBadge = groupHead('LV distribution').querySelector('.spx-grp-b')!;
    expect(lvBadge.textContent).toBe('2');
    expect(lvBadge.getAttribute('aria-label')).toBe('2 to look at');
    expect(lvBadge.getAttribute('title')).toBe('2 to look at');
    // Earthing and lightning still has only missing values -> keeps "missing" label.
    expect(groupHead('Earthing and lightning').querySelector('.spx-grp-b')!.getAttribute('aria-label')).toBe('4 missing');

    // Open Check specification on the Review tab: sits above Revisions and Changes, which stay visible.
    tabTo('Review');
    expect(tool('Check specification').getAttribute('aria-pressed')).toBe('false');
    press('Check specification');
    expect(tool('Check specification').getAttribute('aria-pressed')).toBe('true');
    const card = checkCard()!;
    expect(card).not.toBeNull();
    const rev = document.querySelector('section[aria-label="Revisions"]')!;
    expect(rev).not.toBeNull();
    expect(document.querySelector('section[aria-label="Changes"]')).not.toBeNull();
    expect(card.compareDocumentPosition(rev) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Filter buttons show counts and switch the table; clicking a row opens its clause on Home and keeps the panel open.
    expect(filterBtn('All').getAttribute('aria-pressed')).toBe('true');
    expect(filterBtn('Different value').textContent).toBe('Different value 1');
    act(() => { filterBtn('Different value').click(); });
    expect(filterBtn('Different value').getAttribute('aria-pressed')).toBe('true');

    const openBtn = card.querySelector<HTMLButtonElement>('button[aria-label^="Open clause "]')!;
    act(() => { openBtn.click(); });
    expect(paper()).toContain('The main switchboard shall be rated 2,000 A.');
    expect(document.querySelector('.spx-line.sel')).not.toBeNull();

    // Returning to Review keeps the Check panel open.
    tabTo('Review');
    expect(checkCard()).not.toBeNull();

    // Applying the fix does not navigate away, uses one save, and resets the now-empty filter back to All.
    changes = 0;
    const fixBtn = checkCard()!.querySelector<HTMLButtonElement>('button.spx-fix')!;
    expect(fixBtn.textContent).toBe('Use Rated current');
    act(() => { fixBtn.click(); });
    expect(changes).toBe(1);
    expect(checkCard()).not.toBeNull();
    expect(status[status.length - 1]).toContain('Use Rated current: done in ');
    expect(status[status.length - 1]).toContain('(undo to return)');
    expect(filterBtn('All').getAttribute('aria-pressed')).toBe('true');
    expect(filterBtn('Different value').textContent).toBe('Different value 0');
    expect(document.querySelector('.spx-strip')!.textContent).not.toContain('typed value');

    // Close button closes the panel.
    act(() => { filterBtn('Close').click(); });
    expect(checkCard()).toBeNull();
  });

  it('shows the all-clear note when nothing needs attention', () => {
    const cleanProj: Project = {
      ...sampleProject,
      spec: {
        title: 'Clean spec',
        sections: [
          { id: 'S1', title: 'General requirements', included: true, clauses: [{ id: 'C1', kind: 'clause', text: 'Supply {{project.voltage}}, {{project.frequency}}.' }] },
          { id: 'S2', title: 'Distribution transformers', included: true, scopeKey: 'transformers', clauses: [{ id: 'C2', kind: 'clause', text: 'Rating {{tx.ratings}}.' }] },
          { id: 'S3', title: 'Solar PV', included: true, scopeKey: 'pv', clauses: [{ id: 'C3', kind: 'clause', text: 'PV system.' }] },
          { id: 'S4', title: 'Motor control centres', included: true, scopeKey: 'mcc', clauses: [{ id: 'C4', kind: 'clause', text: 'MCCs.' }] }
        ]
      }
    };
    render(cleanProj);
    tabTo('Review');
    press('Check specification');
    expect(checkCard()!.textContent).toContain('Nothing to look at: no missing data, every typed rating found in the project, and the sections match.');
  });

  it('Bold, Italic and Underline save unsaved typing in one step, keep selection across clicks, show preview and support shortcuts', () => {
    const p: Project = { ...sampleProject, spec: { title: 'Spec', sections: [{ id: 'S1', title: 'General', included: true, clauses: [
      { id: 'C1', kind: 'heading', text: 'Scope' },
      { id: 'C2', kind: 'clause', text: 'Use copper busbars.' },
      { id: 'C3', kind: 'note', text: 'Site note.' }
    ] }] } };
    render(p);
    // Nothing selected: font tools disabled
    for (const label of ['Bold', 'Italic', 'Underline', 'Align left', 'Justify', 'Clear format']) expect(tool(label).disabled).toBe(true);
    // Heading disables Bold, Align left and Justify; Note disables Italic
    act(() => lines()[0].click());
    expect([tool('Bold').disabled, tool('Italic').disabled, tool('Underline').disabled, tool('Align left').disabled, tool('Justify').disabled]).toEqual([true, false, false, true, true]);
    act(() => lines()[2].click());
    expect([tool('Bold').disabled, tool('Italic').disabled, tool('Align left').disabled]).toEqual([false, true, false]);

    // Clause: unsaved typing + Bold on selected word is ONE save, keeps selection so Italic hits the same word
    act(() => lines()[1].click());
    changes = 0;
    let ta = document.querySelector<HTMLTextAreaElement>('.spx-line textarea')!;
    act(() => { ta.value = 'Use tinned copper busbars.'; ta.setSelectionRange(11, 17); ta.dispatchEvent(new Event('select', { bubbles: true })); });
    press('Bold');
    expect(changes).toBe(1);
    expect(spec().sections[0].clauses[1]).toMatchObject({ text: 'Use tinned copper busbars.', marks: [{ start: 11, end: 17, b: true }] });
    expect(tool('Bold').getAttribute('aria-pressed')).toBe('true');
    const prev = document.querySelector<HTMLDivElement>('div.spx-prev[aria-label="How it prints"]')!;
    expect(prev.querySelector('b')!.textContent).toBe('copper');
    ta = document.querySelector<HTMLTextAreaElement>('.spx-line textarea')!;
    expect([ta.selectionStart, ta.selectionEnd]).toEqual([11, 17]);

    // Clicking Italic immediately applies to the same kept selection
    press('Italic');
    expect(spec().sections[0].clauses[1].marks).toEqual([{ start: 11, end: 17, b: true, i: true }]);
    // Ctrl+U shortcut in textarea
    ta = document.querySelector<HTMLTextAreaElement>('.spx-line textarea')!;
    act(() => { ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'u', ctrlKey: true, bubbles: true, cancelable: true })); });
    expect(spec().sections[0].clauses[1].marks).toEqual([{ start: 11, end: 17, b: true, i: true, u: true }]);

    // Insert field before a marked word moves its mark
    ta = document.querySelector<HTMLTextAreaElement>('.spx-line textarea')!;
    act(() => { ta.setSelectionRange(4, 4); ta.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); });
    const picker = document.querySelector<HTMLSelectElement>('select[aria-label="Insert field"]')!;
    act(() => { picker.value = 'main.id'; picker.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(spec().sections[0].clauses[1].text).toBe('Use {{main.id}}tinned copper busbars.');
    expect(spec().sections[0].clauses[1].marks).toEqual([{ start: 22, end: 28, b: true, i: true, u: true }]);
  });

  it('A press on a font tool leaves the cursor in the edit box, and words copied in the page paste without the clipboard', () => {
    render({ ...sampleProject, spec: { title: 'Spec', sections: [{ id: 'S1', title: 'General', included: true, clauses: [
      { id: 'C1', kind: 'clause', text: 'Use copper busbars.' }, { id: 'C2', kind: 'clause', text: 'Second.' }
    ] }] } });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    press('Paste');
    expect(status[status.length - 1]).toBe('The clipboard cannot be read here: click the page and press Ctrl+V');
    act(() => lines()[0].click());
    const ta = document.querySelector<HTMLTextAreaElement>('.spx-line textarea')!;
    ta.focus();
    const down = (el: Element) => { const e = new MouseEvent('mousedown', { bubbles: true, cancelable: true }); act(() => { el.dispatchEvent(e); }); return e.defaultPrevented; };
    expect([down(tool('Bold')), down(tool('Bold').querySelector('svg')!), down(tool('Copy')), down(tool('Add clause')), down(tool('Paste'))]).toEqual([true, true, true, false, false]);
    act(() => { ta.setSelectionRange(4, 11); ta.dispatchEvent(new Event('select', { bubbles: true })); });
    press('Copy');
    act(() => lines()[1].click());
    const second = document.querySelector<HTMLTextAreaElement>('.spx-line textarea')!;
    act(() => { second.focus(); second.setSelectionRange(0, 6); second.dispatchEvent(new Event('select', { bubbles: true })); });
    press('Paste');
    expect(spec().sections[0].clauses.map((c) => c.text)).toEqual(['Use copper busbars.', 'copper .']);
  });

  it('Align left, Justify, Clear format and Bullets work on clauses and keep bullets on Clear format', () => {
    const p: Project = { ...sampleProject, spec: { title: 'Spec', sections: [{ id: 'S1', title: 'General', included: true, clauses: [
      { id: 'C1', kind: 'clause', text: 'First clause.' },
      { id: 'C2', kind: 'clause', text: 'Second clause.' },
      { id: 'C3', kind: 'heading', text: 'Heading' }
    ] }] } };
    render(p);
    act(() => lines()[0].click());
    expect(tool('Align left').getAttribute('aria-pressed')).toBe('true');
    expect(tool('Justify').getAttribute('aria-pressed')).toBe('false');
    press('Justify');
    expect(spec().sections[0].clauses[0].align).toBe('justify');
    expect(lines()[0].classList.contains('j')).toBe(true);
    expect(tool('Justify').getAttribute('aria-pressed')).toBe('true');
    expect(tool('Align left').getAttribute('aria-pressed')).toBe('false');

    // Bullets: shows • at level 1, Outdent disabled at 1, Indent moves to 2, next clause keeps its number
    press('Bullets');
    expect(spec().sections[0].clauses[0].bullet).toBe(true);
    expect(tool('Bullets').getAttribute('aria-pressed')).toBe('true');
    expect(lines()[0].querySelector('span')!.textContent).toBe('•');
    expect(lines()[0].classList.contains('l1')).toBe(true);
    expect(lines()[1].querySelector('span')!.textContent).toBe('1.1');
    expect(tool('Outdent').disabled).toBe(true);
    press('Indent');
    expect(lines()[0].classList.contains('l2')).toBe(true);
    expect(tool('Indent').disabled).toBe(true);
    expect(tool('Outdent').disabled).toBe(false);

    // Bold whole clause, then Clear format clears marks and justify while keeping bullet
    press('Bold');
    expect(spec().sections[0].clauses[0].marks).toEqual([{ start: 0, end: 13, b: true }]);
    press('Clear format');
    expect(spec().sections[0].clauses[0]).toMatchObject({ bullet: true, level: 2 });
    expect(spec().sections[0].clauses[0].marks).toBeUndefined();
    expect(spec().sections[0].clauses[0].align).toBeUndefined();

    // Bullets disabled on heading
    act(() => lines()[2].click());
    expect(tool('Bullets').disabled).toBe(true);
  });

  it('Copy format applies to the next clause clicked and cancels on second press, Esc or section change', () => {
    const p: Project = { ...sampleProject, spec: { title: 'Spec', sections: [
      { id: 'S1', title: 'General', included: true, clauses: [
        { id: 'C1', kind: 'clause', text: 'Source.', bullet: true, align: 'justify', marks: [{ start: 0, end: 7, b: true }] },
        { id: 'C2', kind: 'clause', text: 'Target.' }
      ] },
      { id: 'S2', title: 'Boards', included: true, clauses: [{ id: 'C3', kind: 'clause', text: 'Other.' }] }
    ] } };
    render(p);
    act(() => lines()[0].click());
    press('Copy format');
    expect(tool('Copy format').getAttribute('aria-pressed')).toBe('true');
    expect(status[status.length - 1]).toBe('Format copied: click the clause that takes it');
    act(() => lines()[1].click());
    expect(tool('Copy format').getAttribute('aria-pressed')).toBe('false');
    expect(spec().sections[0].clauses[1]).toEqual({ id: 'C2', kind: 'clause', text: 'Target.', level: 1, bullet: true, align: 'justify', marks: [{ start: 0, end: 7, b: true }] });
    expect(lines()[1].classList.contains('sel')).toBe(true);

    // Second press cancels
    press('Copy format');
    expect(tool('Copy format').getAttribute('aria-pressed')).toBe('true');
    press('Copy format');
    expect(tool('Copy format').getAttribute('aria-pressed')).toBe('false');

    // Esc cancels
    press('Copy format');
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    expect(tool('Copy format').getAttribute('aria-pressed')).toBe('false');

    // Section change cancels
    press('Copy format');
    clickSection('Boards');
    expect(tool('Copy format').getAttribute('aria-pressed')).toBe('false');
  });

  it('Cut, Copy and Paste handle selected words, whole lines, cells, text into clauses, plain lines and clipboard errors', async () => {
    let clip = '';
    let failRead = false;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn(async (t: string) => { clip = t; }),
        readText: vi.fn(async () => { if (failRead) throw new Error('blocked'); return clip; })
      }
    });
    const p: Project = { ...sampleProject, spec: { title: 'Spec', sections: [{ id: 'S1', title: 'General', included: true, clauses: [
      { id: 'C1', kind: 'clause', text: 'Use copper busbars.', marks: [{ start: 4, end: 10, b: true }] },
      { id: 'C2', kind: 'clause', text: 'Second line.' }
    ] }] } };
    render(p);

    // Cut selected words in one save
    act(() => lines()[0].click());
    const ta = document.querySelector<HTMLTextAreaElement>('.spx-line textarea')!;
    act(() => { ta.setSelectionRange(4, 11); ta.dispatchEvent(new Event('select', { bubbles: true })); });
    changes = 0;
    press('Cut');
    expect(changes).toBe(1);
    expect(clip).toBe('copper ');
    expect(spec().sections[0].clauses[0].text).toBe('Use busbars.');

    // Copy whole line (no selection) then Paste inserts a clone with a new id after selected line
    act(() => lines()[1].click());
    press('Copy');
    expect(clip).toBe('Second line.');
    await act(async () => { tool('Paste').click(); await Promise.resolve(); });
    expect(spec().sections[0].clauses.map((c) => c.text)).toEqual(['Use busbars.', 'Second line.', 'Second line.']);
    expect(spec().sections[0].clauses[2].id).not.toBe('C2');

    // Paste multi-line text into an open clause replaces line ends with spaces at the caret
    const taPaste = document.querySelector<HTMLTextAreaElement>('.spx-line textarea')!;
    act(() => { taPaste.setSelectionRange(12, 12); taPaste.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); });
    clip = 'extra\ntext';
    await act(async () => { tool('Paste').click(); await Promise.resolve(); });
    expect(spec().sections[0].clauses[2].text).toBe('Second line.extra text');

    // Paste tab-separated cells creates a table
    clip = 'A\tB\n1\t2';
    await act(async () => { tool('Paste').click(); await Promise.resolve(); });
    expect(spec().sections[0].clauses[3].kind).toBe('table');

    // Paste multi-line plain text with no open text clause adds one clause per non-empty line
    clip = 'Line one\n\nLine two';
    await act(async () => { tool('Paste').click(); await Promise.resolve(); });
    expect(spec().sections[0].clauses.slice(-2).map((c) => c.text)).toEqual(['Line one', 'Line two']);

    // Clipboard read failure: uses kept line if available (after the selected table), else shows status message
    failRead = true;
    await act(async () => { tool('Paste').click(); await Promise.resolve(); await Promise.resolve(); });
    expect(spec().sections[0].clauses[4].text).toBe('Second line.');
    // After copying selected words, clipboard failure pastes those words
    act(() => lines()[0].click());
    const ta2 = document.querySelector<HTMLTextAreaElement>('.spx-line textarea')!;
    act(() => { ta2.setSelectionRange(0, 3); ta2.dispatchEvent(new Event('select', { bubbles: true })); });
    press('Copy');
    await act(async () => { tool('Paste').click(); await Promise.resolve(); await Promise.resolve(); });
    expect(spec().sections[0].clauses[0].text).toBe('Use busbars.');
    expect(status[status.length - 1]).toContain('Pasted what was last copied on this page');
  });

  it('Find and replace highlights hits, navigates across sections, replaces one or all in one save and keeps panel on Undo', () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const p: Project = { ...sampleProject, spec: { title: 'Spec', sections: [
      { id: 'S1', title: 'General', included: true, clauses: [
        { id: 'C1', kind: 'clause', text: 'Use copper and copper for {{main.id}}.' },
        { id: 'C2', kind: 'table', text: 'Copper table', table: { rows: [['Material'], ['copper']] } }
      ] },
      { id: 'S2', title: 'Cables', included: true, clauses: [
        { id: 'C3', kind: 'clause', text: 'Copper cables.' }
      ] }
    ] } };
    render(p);
    press('Find and replace');
    expect(tool('Find and replace').getAttribute('aria-pressed')).toBe('true');
    const card = () => document.querySelector<HTMLElement>('section.spx-card[aria-label="Find and replace"]');
    expect(card()).not.toBeNull();
    // Shown on File and Insert, hidden on Specification and Review
    tabTo('Insert'); expect(card()).not.toBeNull();
    tabTo('File'); expect(card()).not.toBeNull();
    tabTo('Specification'); expect(card()).toBeNull();
    tabTo('Review'); expect(card()).toBeNull();
    tabTo('Home'); expect(card()).not.toBeNull();

    // Default ticks: Match case off, Whole word on, This section only on
    const tick = (label: string) => [...card()!.querySelectorAll<HTMLLabelElement>('label.spx-tick')].find((l) => l.textContent?.includes(label))!.querySelector('input')!;
    expect([tick('Match case').checked, tick('Whole word').checked, tick('This section only').checked]).toEqual([false, true, true]);
    const findIn = card()!.querySelector<HTMLInputElement>('input[aria-label="Find"]')!;
    const repIn = card()!.querySelector<HTMLInputElement>('input[aria-label="Replace with"]')!;
    const btn = (name: string) => [...card()!.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === name)!;
    const setVal = (el: HTMLInputElement, val: string) => act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });

    setVal(findIn, 'copper');
    expect(card()!.textContent).toContain('Match 1 of 4. Project values are never changed by a replace.');
    // Highlights in clause, table caption and table cell
    expect(document.querySelectorAll('mark.spx-hit').length).toBe(4);
    expect(document.querySelectorAll('mark.spx-hit.cur').length).toBe(1);

    // Enter in Find advances to Match 2 and calls scrollIntoView
    act(() => { findIn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(card()!.textContent).toContain('Match 2 of 4.');
    expect(scrollIntoView).toHaveBeenCalled();

    // Uncheck This section only -> 5 matches across both sections; Previous wraps to S2
    act(() => { tick('This section only').click(); });
    expect(card()!.textContent).toContain('Match 1 of 5.');
    act(() => { btn('Previous').click(); });
    expect(card()!.textContent).toContain('Match 5 of 5.');
    expect(document.querySelector('.spx-paper h5')!.textContent).toContain('Cables');
    expect(document.querySelector('.spx-line.sel')).toBeNull();

    // Replace moves to the next match after the replaced text (wrapping to Match 1 in S1)
    setVal(repIn, 'tinned copper');
    act(() => { btn('Replace').click(); });
    expect(spec().sections[1].clauses[0].text).toBe('tinned copper cables.');
    expect(document.querySelector('.spx-paper h5')!.textContent).toContain('General');

    // Replace all is ONE save and reports count; Undo keeps panel
    setVal(repIn, 'aluminium');
    changes = 0;
    act(() => { btn('Replace all').click(); });
    expect(changes).toBe(1);
    expect(status[status.length - 1]).toBe('5 replaced (undo to return)');
    expect(card()!.textContent).toContain('No match.');
    press('Undo');
    expect(undo).toHaveBeenCalled();
    expect(card()).not.toBeNull();

    // Esc closes Find and replace
    act(() => { findIn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(card()).toBeNull();
  });
});

describe('Specification page — clause library beside the page', () => {
  const libCard = () => document.querySelector<HTMLElement>('section.spx-card[aria-label="Clause library"]');
  const setVal = (el: HTMLInputElement, v: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const seed = (list: object[]) => localStorage.setItem('lvds.specTemplates', JSON.stringify(list));
  const tpl = (id: string, name: string, kind: 'clauses' | 'section' | 'spec', clauses: { id: string; kind: 'heading' | 'clause' | 'note'; text: string }[], title = '', details?: { id: string; name: string }[]) => ({
    id, name, kind, updatedAt: '2026-04-01',
    sections: [{ id: 'T', title, included: true, clauses }],
    ...(details ? { details } : {}),
  });

  it('shows the empty note when nothing is saved, hides whole specifications, and disables Save this clause until one is selected', () => {
    seed([tpl('t-spec', 'Office standard', 'spec', [{ id: 'C1', kind: 'clause', text: 'Whole spec text.' }], 'General')]);
    render(sampleProject);
    const card = libCard()!;
    expect(card).not.toBeNull();
    expect(card.textContent).toContain('Nothing saved yet. Select a heading and use Save as template on the File tab: it can then be put in any project from here.');
    expect(card.textContent).not.toContain('Office standard');
    expect(card.querySelector('input[aria-label="Find in the library"]')).toBeNull();
    const saveBtn = [...card.querySelectorAll('button')].find((b) => b.textContent === 'Save this clause…')!;
    expect(saveBtn.disabled).toBe(true);
    // Select a clause on the page -> Save this clause opens the Save as template panel for clauses
    act(() => lines()[0].click());
    expect(saveBtn.disabled).toBe(false);
    act(() => saveBtn.click());
    const savePanel = document.querySelector<HTMLElement>('section[aria-label="Save as template"]')!;
    expect(savePanel).not.toBeNull();
    expect(savePanel.querySelector<HTMLSelectElement>('select')!.value).toBe('clauses');
    expect(document.activeElement).toBe(savePanel.querySelector('input[aria-label="Template name"]'));
    // Whole spec template stays in the File tab's Templates panel
    tabTo('File');
    press('Templates');
    expect(document.querySelector('section[aria-label="Templates"]')!.textContent).toContain('Office standard');
  });

  it('lists clauses first then sections by name, expands wording with field labels and 12-line limit, and filters when more than 5', () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ id: `L${i + 1}`, kind: 'clause' as const, text: i === 0 ? 'Voltage {{project.voltage}} and {{detail.D1}}.' : `Line ${i + 1} wording.` }));
    seed([
      tpl('t1', 'Zebra section', 'section', [{ id: 'C1', kind: 'clause', text: 'Busbar rating.' }], 'Switchgear'),
      tpl('t2', 'Beta clauses', 'clauses', many, '', [{ id: 'D1', name: 'Fault level' }]),
      tpl('t3', 'Alpha clauses', 'clauses', [{ id: 'C1', kind: 'clause', text: 'XLPE insulated cables.' }]),
      tpl('t4', 'Whole doc', 'spec', [{ id: 'C1', kind: 'clause', text: 'Ignored here.' }], 'General'),
      tpl('t5', 'Alpha section', 'section', [{ id: 'C1', kind: 'clause', text: 'Earth pit details.' }], 'Earthing'),
      tpl('t6', 'Delta clauses', 'clauses', [{ id: 'C1', kind: 'clause', text: 'Cable tray.' }]),
      tpl('t7', 'Gamma clauses', 'clauses', [{ id: 'C1', kind: 'clause', text: 'Conduit.' }]),
    ]);
    render(sampleProject);
    const card = libCard()!;
    const names = () => [...card.querySelectorAll<HTMLButtonElement>('.spx-lib-name')].map((b) => b.textContent);
    expect(names()).toEqual(['Alpha clauses', 'Beta clauses', 'Delta clauses', 'Gamma clauses', 'Alpha section', 'Zebra section']);
    expect(card.textContent).not.toContain('Whole doc');

    // Click name to expand wording: fields show as [label], at most 12 lines + "and 3 more lines"
    const betaBtn = [...card.querySelectorAll<HTMLButtonElement>('.spx-lib-name')].find((b) => b.textContent === 'Beta clauses')!;
    expect(betaBtn.getAttribute('aria-expanded')).toBe('false');
    act(() => betaBtn.click());
    expect(betaBtn.getAttribute('aria-expanded')).toBe('true');
    const prev = card.querySelector('.spx-lib-prev')!.textContent!;
    expect(prev).toContain('Voltage [System voltage] and [Fault level].');
    expect(prev).toContain('Line 12 wording.');
    expect(prev).not.toContain('Line 13 wording.');
    expect(prev).toContain('and 3 more lines');
    act(() => betaBtn.click());
    expect(betaBtn.getAttribute('aria-expanded')).toBe('false');
    expect(card.querySelector('.spx-lib-prev')).toBeNull();

    // Find box shown because there are 6 library templates (> 5): matches name, section title and wording
    const findIn = card.querySelector<HTMLInputElement>('input[aria-label="Find in the library"]')!;
    expect(findIn).not.toBeNull();
    expect(findIn.placeholder).toBe('Find a clause');
    setVal(findIn, 'xlpe'); // wording
    expect(names()).toEqual(['Alpha clauses']);
    setVal(findIn, 'EARTHING'); // section title
    expect(names()).toEqual(['Alpha section']);
    setVal(findIn, 'gamma'); // name
    expect(names()).toEqual(['Gamma clauses']);
    setVal(findIn, 'nothing-matches');
    expect(names()).toEqual([]);
    expect(card.textContent).toContain('No clause has “nothing-matches”.');

    // Insert tab's Clause library button scrolls into view and focuses the find box
    tabTo('Insert');
    const scrollSpy = vi.fn();
    card.scrollIntoView = scrollSpy;
    press('Clause library');
    expect(scrollSpy).toHaveBeenCalled();
    expect(document.activeElement).toBe(findIn);
  });

  it('inserts after the selected clause or at the end when none is selected, in one save', () => {
    seed([
      tpl('t1', 'MCCB note', 'clauses', [
        { id: 'C1', kind: 'heading', text: 'MCCB protection' },
        { id: 'C2', kind: 'clause', text: 'MCCBs shall be adjustable.' },
      ]),
    ]);
    render(sampleProject);
    const card = libCard()!;
    // With <= 5 templates, Insert tab button focuses the first button in the library card
    expect(card.querySelector('input[aria-label="Find in the library"]')).toBeNull();
    tabTo('Insert');
    press('Clause library');
    expect(document.activeElement).toBe(card.querySelector('button'));

    // Select the first clause (index 0) and insert -> goes right after index 0, in one save
    tabTo('Home');
    const initialCount = (last.spec ?? starterSpec(last)).sections[0].clauses.length;
    act(() => lines()[0].click());
    changes = 0;
    act(() => card.querySelector<HTMLButtonElement>('button[aria-label="Insert MCCB note"]')!.click());
    expect(changes).toBe(1);
    expect(spec().sections[0].clauses.length).toBe(initialCount + 2);
    expect(spec().sections[0].clauses[1].text).toBe('MCCB protection');
    expect(spec().sections[0].clauses[2].text).toBe('MCCBs shall be adjustable.');

    // No clause selected now -> inserting again appends at the end of the section, in one save
    changes = 0;
    act(() => card.querySelector<HTMLButtonElement>('button[aria-label="Insert MCCB note"]')!.click());
    expect(changes).toBe(1);
    const cls = spec().sections[0].clauses;
    expect(cls.length).toBe(initialCount + 4);
    expect(cls[cls.length - 2].text).toBe('MCCB protection');
    expect(cls[cls.length - 1].text).toBe('MCCBs shall be adjustable.');
  });
});

describe('Specification page — Compliance sheet on the Review tab', () => {
  const card = () => document.querySelector<HTMLElement>('section[aria-label="Specification compliance sheet"]');
  const ticks = () => [...card()!.querySelectorAll<HTMLLabelElement>('label.spx-tick')];
  const tickInput = (contains: string) => ticks().find((l) => l.textContent!.includes(contains))!.querySelector<HTMLInputElement>('input')!;
  const btn = (startsWith: string) => [...card()!.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.startsWith(startsWith))!;
  const setInput = (el: HTMLInputElement, value: string) => {
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  it('opens above Revisions and Changes, lists only included sections, supports All/None, keeps state when closed, and exports Excel without modifying the project', async () => {
    saved.length = 0;
    const base = starterSpec(sampleProject);
    const doc = {
      ...base,
      sections: [
        ...base.sections.map((s, i) => ({ ...s, included: i === 0 || s.title === 'LV switchboards' })),
        { id: 'S_EMPTY', title: 'Empty notes section', included: true, clauses: [{ id: 'CE1', kind: 'note' as const, text: 'Note only.' }] }
      ]
    };
    const p: Project = {
      ...sampleProject,
      boards: sampleProject.boards.map((b) => ({ ...b, ipRating: undefined })),
      spec: doc
    };
    render(p);
    changes = 0;

    tabTo('Review');
    const toggle = tool('Compliance sheet');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    act(() => toggle.click());
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    // Card renders above Revisions and Changes, which remain visible.
    expect(card()).not.toBeNull();
    const revCard = document.querySelector('section[aria-label="Revisions"]')!;
    expect(revCard).not.toBeNull();
    expect(document.querySelector('section[aria-label="Changes"]')).not.toBeNull();
    expect(Boolean(card()!.compareDocumentPosition(revCard) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);

    // Only included sections are listed; none start ticked.
    expect(ticks().length).toBe(3);
    expect(ticks().every((l) => !l.querySelector('input')!.checked)).toBe(true);
    expect(btn('Export').textContent).toBe('Export 0 sections to Excel');
    expect(btn('Export').disabled).toBe(true);
    expect(card()!.textContent).toContain('Tick at least one section.');

    // Ticking a section with 0 clauses keeps Export disabled.
    act(() => tickInput('Empty notes section').click());
    expect(btn('Export').textContent).toBe('Export 1 section to Excel');
    expect(btn('Export').disabled).toBe(true);
    expect(card()!.textContent).toContain('0 clauses to answer.');

    // All and None toggle every included section.
    act(() => btn('All').click());
    expect(ticks().every((l) => l.querySelector('input')!.checked)).toBe(true);
    expect(btn('Export').textContent).toBe('Export 3 sections to Excel');
    expect(btn('Export').disabled).toBe(false);
    // The count on the page is the count of rows the workbook asks for.
    const { complianceSections } = await import('../../docs/specCompliance');
    expect(card()!.textContent).toContain(`${complianceSections(specView(doc, p)).reduce((n, s) => n + s.clauses, 0)} clauses to answer.`);
    act(() => btn('None').click());
    expect(ticks().every((l) => !l.querySelector('input')!.checked)).toBe(true);
    expect(btn('Export').disabled).toBe(true);

    // Tick LV switchboards and enter submittal no. & title; close and reopen -> state stays, project unchanged.
    act(() => tickInput('LV switchboards').click());
    setInput(card()!.querySelector<HTMLInputElement>('input[aria-label="Submittal no."]')!, 'MS-012');
    setInput(card()!.querySelector<HTMLInputElement>('input[aria-label="Submittal title"]')!, 'Main LV switchboards');
    act(() => btn('Close').click());
    expect(card()).toBeNull();
    act(() => tool('Compliance sheet').click());
    expect(tickInput('LV switchboards').checked).toBe(true);
    expect(card()!.querySelector<HTMLInputElement>('input[aria-label="Submittal no."]')!.value).toBe('MS-012');
    expect(card()!.querySelector<HTMLInputElement>('input[aria-label="Submittal title"]')!.value).toBe('Main LV switchboards');
    expect(changes).toBe(0);
    expect(undo).not.toHaveBeenCalled();

    // Export with submittal number -> filename includes it, workbook has both sheets, status includes DATA REQUIRED count for chosen section.
    await act(async () => { btn('Export').click(); await vi.waitFor(() => expect(saved.length).toBe(1)); });
    expect(saved[0].name).toBe('Demonstration-Project-Not-for-Construction - Compliance sheet - MS-012.xlsx');
    await vi.waitFor(() => expect(status[status.length - 1]).toContain('Saved Demonstration-Project-Not-for-Construction - Compliance sheet - MS-012.xlsx'));
    expect(status[status.length - 1]).toContain('2 values in it are DATA REQUIRED');

    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(saved[0].bytes!.buffer as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Compliance sheet', 'Summary']);
    expect(wb.getWorksheet('Compliance sheet')!.getCell('A3').value).toBe('Submittal: MS-012 — Main LV switchboards');
    expect(changes).toBe(0);

    // Export only General requirements while LV switchboards is still included -> DATA REQUIRED in unchosen section is not counted.
    setInput(card()!.querySelector<HTMLInputElement>('input[aria-label="Submittal no."]')!, '');
    act(() => tickInput('LV switchboards').click());
    act(() => tickInput('General requirements').click());
    await act(async () => { btn('Export').click(); await vi.waitFor(() => expect(saved.length).toBe(2)); });
    expect(saved[1].name).toBe('Demonstration-Project-Not-for-Construction - Compliance sheet.xlsx');
    await vi.waitFor(() => expect(status[status.length - 1]).toBe('Saved Demonstration-Project-Not-for-Construction - Compliance sheet.xlsx'));

    // Tick LV switchboards again, then untick it in the specification -> it is no longer counted or exported.
    act(() => tickInput('LV switchboards').click());
    expect(btn('Export').textContent).toBe('Export 2 sections to Excel');
    tabTo('Home');
    const swToggle = [...document.querySelectorAll<HTMLDivElement>('.spx-sec')].find((el) => el.textContent!.includes('LV switchboards'))?.querySelector<HTMLInputElement>('input');
    if (!swToggle) {
      act(() => groupHead('LV distribution').click());
    }
    const swBox = [...document.querySelectorAll<HTMLDivElement>('.spx-sec')].find((el) => el.textContent!.includes('LV switchboards'))!.querySelector<HTMLInputElement>('input')!;
    act(() => swBox.click());

    tabTo('Review');
    expect(ticks().some((l) => l.textContent!.includes('LV switchboards'))).toBe(false);
    expect(btn('Export').textContent).toBe('Export 1 section to Excel');
    await act(async () => { btn('Export').click(); await vi.waitFor(() => expect(saved.length).toBe(3)); });
    expect(saved[2].name).toBe('Demonstration-Project-Not-for-Construction - Compliance sheet.xlsx');

    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.load(saved[2].bytes!.buffer as ArrayBuffer);
    const sum2 = wb2.getWorksheet('Summary')!;
    const secRows: string[] = [];
    let inTable = false;
    sum2.eachRow((row) => {
      const v = String(row.getCell(1).value ?? '');
      if (v === 'Section') { inTable = true; return; }
      if (inTable && v === 'Total') { inTable = false; return; }
      if (inTable) secRows.push(v);
    });
    expect(secRows).toEqual(['1 General requirements']);

    // Another project opened on this page starts with an empty submittal.
    render({ ...last, id: 'another-project' });
    expect(ticks().every((l) => !l.querySelector('input')!.checked)).toBe(true);
  });
});

describe('Specification page — live clause references', () => {
  const refCard = () => document.querySelector<HTMLElement>('section[aria-label="Clause reference"]');
  const refInput = () => refCard()!.querySelector<HTMLInputElement>('input[aria-label="Find a clause"]')!;
  const refOptions = () => [...refCard()!.querySelectorAll<HTMLButtonElement>('[role="option"]')];
  const cardBtn = (prefix: string) => [...refCard()!.querySelectorAll<HTMLButtonElement>('.spx-ref-go button')].find((b) => b.textContent!.startsWith(prefix))!;
  const sideTab = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('.spx-tabs [role="tab"]')].find((b) => b.textContent === name)!;
  const typeSearch = (v: string) => {
    const inp = refInput();
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(inp, v);
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  it('Insert tab has References group first and no Output group; File, Specification and Review keep Output', () => {
    render(sampleProject);
    tabTo('Insert');
    const groups = [...document.querySelectorAll('.prb-group')].map((g) => g.getAttribute('aria-label'));
    expect(groups[0]).toBe('References');
    expect(groups).not.toContain('Output');
    expect(tool('Export Word')).toBeUndefined();
    expect(tool('Export PDF')).toBeUndefined();
    expect(tool('Clause reference').getAttribute('aria-pressed')).toBe('false');
    press('Clause reference');
    expect(tool('Clause reference').getAttribute('aria-pressed')).toBe('true');
    expect(refCard()).not.toBeNull();
    for (const t of ['File', 'Specification', 'Review']) {
      tabTo(t);
      expect([...document.querySelectorAll('.prb-group')].map((g) => g.getAttribute('aria-label'))).toContain('Output');
    }
  });

  it('disabled states without a text clause, open note wording, search, 60-row cap, keyboard and double-click, Esc and Close', () => {
    const bigSpec = {
      title: 'Big spec',
      sections: [{
        id: 'S1', title: 'General', included: true,
        clauses: [
          { id: 'C1', kind: 'clause' as const, text: 'Alpha clause.' },
          { id: 'C2', kind: 'note' as const, text: 'A note line.' },
          { id: 'T1', kind: 'table' as const, text: 'Board table', table: { rows: [['A', 'B']] } },
          ...Array.from({ length: 65 }, (_, i) => ({ id: `K${i + 1}`, kind: 'clause' as const, text: `Extra item ${i + 1}.` }))
        ]
      }]
    };
    render({ ...sampleProject, spec: bigSpec });
    tabTo('Insert');
    press('Clause reference');
    // No clause open: Insert and Number only disabled
    expect(refCard()!.textContent).toContain('Click the clause it goes in first.');
    expect(cardBtn('Insert').disabled).toBe(true);
    expect(cardBtn('Number only').disabled).toBe(true);
    // Capped at 60 rows with total count note
    expect(refOptions()).toHaveLength(60);
    expect(refCard()!.textContent).toContain('60 of 68 shown: type more to find it.');

    // Selecting a table keeps Insert disabled
    act(() => lines()[2].click());
    expect(refCard()!.textContent).toContain('Click the clause it goes in first.');
    expect(cardBtn('Insert').disabled).toBe(true);

    // Selecting a note enables Insert and omits "Now in ..."
    act(() => lines()[1].click());
    expect(refCard()!.textContent).toContain('Goes in where the cursor is, and follows the clause when the numbers change.');
    expect(refCard()!.textContent).not.toContain('Now in');
    expect(cardBtn('Insert').disabled).toBe(false);

    // Selecting clause 1.1 shows "Now in clause 1.1." and omits C1 from the list
    act(() => lines()[0].click());
    expect(refCard()!.textContent).toContain('Now in clause 1.1.');
    expect(refOptions().some((o) => o.textContent!.includes('Alpha clause.'))).toBe(false);

    // Multi-word case-insensitive search (across number + text) + no match
    typeSearch('1.13 extra');
    expect(refOptions()).toHaveLength(1);
    expect(refOptions()[0].textContent).toContain('Extra item 12.');
    typeSearch('nothing matches this');
    expect(refOptions()).toHaveLength(0);
    expect(refCard()!.textContent).toContain('No clause found.');
    expect(cardBtn('Insert').disabled).toBe(true);

    // ArrowDown, ArrowUp + Enter insert chosen row; double-click inserts too
    typeSearch('extra 1');
    act(() => { refInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); });
    expect(refOptions()[1].getAttribute('aria-selected')).toBe('true');
    act(() => { refInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(spec().sections[0].clauses[0].text).toContain('{{ref.K2}}');
    act(() => { refInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })); });
    expect(refOptions()[0].getAttribute('aria-selected')).toBe('true');
    act(() => { refOptions()[0].dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
    expect(spec().sections[0].clauses[0].text).toContain('{{ref.K1}}');

    // Esc goes back to Sections; so does its tab
    act(() => { refInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(refCard()).toBeNull();
    press('Clause reference');
    expect(refCard()).not.toBeNull();
    act(() => sideTab('Sections').click());
    expect(refCard()).toBeNull();
    expect(document.querySelector('section[aria-label="Sections"] input[aria-label="Find a section"]')).not.toBeNull();
  });

  it('is a tab of the left panel: open on every page tab, the section list back for a rename', () => {
    render(sampleProject);
    act(() => sideTab('References').click());
    expect(refCard()).not.toBeNull();
    expect(document.querySelector('section[aria-label="Sections"]')).toBeNull();
    tabTo('Insert');
    expect(tool('Clause reference').getAttribute('aria-pressed')).toBe('true');
    tabTo('Home');
    expect(sideTab('References').getAttribute('aria-selected')).toBe('true');
    tabTo('File');
    press('Rename section');
    expect(sideTab('Sections').getAttribute('aria-selected')).toBe('true');
    expect(document.querySelector('input[aria-label="Section title"]')).not.toBeNull();
  });

  it('inserts full reference and number-only at the cursor (two inserts in a row), keeping the card open', () => {
    const d = {
      title: 'Spec',
      sections: [{
        id: 'S1', title: 'General', included: true,
        clauses: [
          { id: 'C1', kind: 'clause' as const, text: 'See  here.' },
          { id: 'C2', kind: 'clause' as const, text: 'Switchgear.' },
          { id: 'C3', kind: 'clause' as const, text: 'Cables.' }
        ]
      }]
    };
    render({ ...sampleProject, spec: d });
    act(() => lines()[0].click());
    const ta = document.querySelector<HTMLTextAreaElement>('.spx-line textarea')!;
    act(() => { ta.value = 'See  here.'; ta.setSelectionRange(4, 4); ta.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
    tabTo('Insert');
    press('Clause reference');
    // Pick Switchgear (1.2) and insert text, then pick Cables (1.3) and insert Number only right after it
    act(() => refOptions().find((o) => o.textContent!.includes('Switchgear'))!.click());
    expect(cardBtn('Insert').textContent).toBe('Insert “clause 1.2”');
    act(() => cardBtn('Insert').click());
    expect(refCard()).not.toBeNull();
    act(() => refOptions().find((o) => o.textContent!.includes('Cables'))!.click());
    act(() => cardBtn('Number only').click());
    expect(refCard()).not.toBeNull();
    expect(spec().sections[0].clauses[0].text).toBe('See {{ref.C2}}{{ref.C3.no}} here.');
    // Leave edit mode and verify on-page rendering
    act(() => lines()[1].click());
    const refSpans = [...document.querySelectorAll<HTMLSpanElement>('.spx-paper .spx-r')];
    expect(refSpans.map((s) => s.textContent)).toEqual(['clause 1.2', '1.3']);
    expect(refSpans[0].title).toBe('Reference: follows the clause number');
  });

  it('typing left unsaved for the search box is saved, and the cursor stays in the search box', () => {
    render({ ...sampleProject, spec: { title: 'Spec', sections: [{ id: 'S1', title: 'General', included: true, clauses: [{ id: 'C1', kind: 'clause' as const, text: 'See ' }, { id: 'C2', kind: 'clause' as const, text: 'Switchgear.' }] }] } });
    tabTo('Insert');
    press('Clause reference');
    act(() => lines()[0].click());
    const ta = document.querySelector<HTMLTextAreaElement>('.spx-line textarea')!;
    const search = refCard()!.querySelector<HTMLInputElement>('input[type="search"]')!;
    act(() => { ta.focus(); ta.value = 'As shown in '; ta.setSelectionRange(12, 12); });
    act(() => search.focus());
    expect(spec().sections[0].clauses[0].text).toBe('As shown in ');
    expect(document.activeElement).toBe(search);
    act(() => cardBtn('Insert').click());
    expect(spec().sections[0].clauses[0].text).toBe('As shown in {{ref.S1}}');
    // Back in the clause, the next insert goes on from there.
    expect(document.activeElement).toBe(document.querySelector('.spx-line textarea'));
  });

  it('strip, side list, library preview and check filter handle references; delete warns only when referenced', () => {
    const d = {
      title: 'Spec',
      sections: [
        { id: 'S1', title: 'General', included: true, clauses: [
          { id: 'C1', kind: 'clause' as const, text: 'Project {{project.name}}; see {{ref.C2}}, {{ref.X1}} and {{ref.GONE}}.' },
          { id: 'C2', kind: 'clause' as const, text: 'Target clause.' },
          { id: 'C3', kind: 'clause' as const, text: 'Unreferenced clause.' }
        ] },
        { id: 'S2', title: 'Unticked sec', included: false, clauses: [{ id: 'X1', kind: 'clause' as const, text: 'Off.' }] },
        { id: 'S3', title: 'Referenced sec', included: true, clauses: [{ id: 'R1', kind: 'clause' as const, text: 'Inside.' }] },
        { id: 'S4', title: 'Other', included: true, clauses: [{ id: 'O1', kind: 'clause' as const, text: 'See {{ref.S3}} and {{ref.R1}}.' }] }
      ]
    };
    render({ ...sampleProject, spec: d });
    // Strip counts only project values (1), not references, and shows 2 references to look at
    const strip = document.querySelector('.spx-strip')!.textContent!;
    expect(strip).toContain('1 project values');
    expect(strip).toContain('2 references to look at');
    expect(document.querySelector('.spx-strip .bad')!.textContent).toBe('2 references to look at');
    // Broken ref span has REFERENCE REQUIRED and the right title
    const brokenSpan = document.querySelector<HTMLSpanElement>('.spx-paper .spx-m')!;
    expect(brokenSpan.textContent).toBe('REFERENCE REQUIRED');
    expect(brokenSpan.title).toBe('The clause it refers to was deleted or is not included');
    // Side list leaves references out
    const sideCard = document.querySelector<HTMLElement>('section[aria-label="Project fields in this section"]')!;
    expect(sideCard.textContent).toContain('Project name');
    expect(sideCard.textContent).not.toContain('ref.');

    // Save C1 as template and inspect clause library preview -> shows [reference]
    act(() => lines()[0].click());
    tabTo('File');
    press('Save as template');
    const nameInp = document.querySelector<HTMLInputElement>('section[aria-label="Save as template"] input')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(nameInp, 'Ref clause');
      nameInp.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const saveBtn = [...document.querySelectorAll<HTMLButtonElement>('section[aria-label="Save as template"] button')].find((b) => b.textContent === 'Save template')!;
    act(() => saveBtn.click());
    const libBtn = document.querySelector<HTMLButtonElement>('section[aria-label="Clause library"] .spx-lib-name')!;
    act(() => libBtn.click());
    expect(document.querySelector('.spx-lib-prev')!.textContent).toContain('[reference]');

    // Check specification: References filter after Missing data, kind label Reference, Tick section fix works
    tabTo('Review');
    press('Check specification');
    const checkCard = document.querySelector<HTMLElement>('section[aria-label="Check of the specification"]')!;
    const filters = [...checkCard.querySelectorAll<HTMLButtonElement>('.spx-blk-tools button')].map((b) => b.textContent);
    expect(filters.indexOf('References 2')).toBe(filters.indexOf('Missing data 0') + 1);
    act(() => [...checkCard.querySelectorAll<HTMLButtonElement>('.spx-blk-tools button')].find((b) => b.textContent === 'References 2')!.click());
    const rows = [...checkCard.querySelectorAll('table tr')].slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0].children[1].textContent).toBe('Reference');
    // Tick section fix reduces broken references to 1
    const tickBtn = [...checkCard.querySelectorAll<HTMLButtonElement>('button.spx-fix')].find((b) => b.textContent === 'Tick section')!;
    act(() => tickBtn.click());
    expect(document.querySelector('.spx-strip .bad')!.textContent).toBe('1 reference to look at');

    // Deleting an unreferenced clause emits no status message; deleting a referenced clause emits the warning
    tabTo('Home');
    status.length = 0;
    act(() => lines()[2].click());
    press('Delete clause');
    expect(status).toEqual([]);
    act(() => lines()[1].click());
    press('Delete clause');
    expect(status[status.length - 1]).toBe('Clause deleted — 1 reference to it now shows REFERENCE REQUIRED (undo to return)');

    // Deleting a section referenced (both section id and clause id) emits Section deleted warning
    clickSection('Referenced sec');
    tabTo('File');
    status.length = 0;
    press('Delete section');
    expect(status[status.length - 1]).toBe('Section deleted — 2 references to it now show REFERENCE REQUIRED (undo to return)');
  });

  it('cut then paste of a whole line keeps its id so references stay good; copy or second paste gets a new id', () => {
    const origClipboard = navigator.clipboard;
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    try {
      const d = {
        title: 'Spec',
        sections: [
          { id: 'S1', title: 'First', included: true, clauses: [
            { id: 'C1', kind: 'clause' as const, text: 'See {{ref.C2}}.' },
            { id: 'C2', kind: 'clause' as const, text: 'Moveable clause.' }
          ] },
          { id: 'S2', title: 'Second', included: true, clauses: [
            { id: 'C3', kind: 'clause' as const, text: 'Anchor.' }
          ] }
        ]
      };
      render({ ...sampleProject, spec: d });
      // Cut whole line C2 from S1
      act(() => lines()[1].click());
      press('Cut');
      expect(spec().sections[0].clauses.map((c) => c.id)).toEqual(['C1']);
      // Paste into S2 -> keeps id C2 so C1 now reads "See clause 2.2."
      clickSection('Second');
      press('Paste');
      expect(spec().sections[1].clauses.map((c) => c.id)).toEqual(['C3', 'C2']);
      expect(specView(spec(), sampleProject).broken).toEqual([]);
      expect(specView(spec(), sampleProject).blocks[0].lines[0].runs[1]).toMatchObject({ value: 'clause 2.2' });
      // Second paste gets a new id (C2 is already in the document)
      press('Paste');
      expect(spec().sections[1].clauses).toHaveLength(3);
      expect(spec().sections[1].clauses[2].id).not.toBe('C2');
      // Copy then paste always gets a new id
      act(() => lines()[1].click());
      press('Copy');
      press('Paste');
      expect(spec().sections[1].clauses).toHaveLength(4);
      expect(new Set(spec().sections[1].clauses.map((c) => c.id)).size).toBe(4);
    } finally {
      Object.defineProperty(navigator, 'clipboard', { value: origClipboard, configurable: true });
    }
  });
});

describe('Specification page — design parameters', () => {
  const inputOf = (label: string) => document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
  const commit = (label: string, v: string) => act(() => {
    const el = inputOf(label);
    el.value = v;
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });

  it('opens the card from the Specification tab, shows project rows, edits parameters, and follows changes in clauses', () => {
    const p: Project = { ...sampleProject, groundTempC: undefined, soilResistivityKmW: undefined };
    render({ ...p, spec: {
      title: 'Electrical specification',
      sections: [{ id: 'S1', title: 'General', included: true, clauses: [
        { id: 'C1', kind: 'clause', text: 'Supply at {{project.voltage}} and ground {{project.ground}}.' },
        { id: 'C2', kind: 'clause', text: 'Outdoor equipment.' }
      ] }]
    } });

    tabTo('Specification');
    const btn = tool('Design parameters');
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelector('section[aria-label="Design parameters"]')).toBeNull();

    // Open card and check project rows
    act(() => btn.click());
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    const card = document.querySelector<HTMLElement>('section[aria-label="Design parameters"]')!;
    expect(card).not.toBeNull();
    // Project rows: System voltage (set, 1 clause), Ground temperature (unset but used -> shown as Not set), Soil (unset and unused -> hidden)
    const projRows = [...card.querySelectorAll('.spx-par-col')[0].querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
    expect(projRows.find((r) => r[0] === 'System voltage')).toEqual(['System voltage', `${sampleProject.voltageV} V`, '1']);
    expect(projRows.find((r) => r[0] === 'Ground temperature')).toEqual(['Ground temperature', 'Not set', '1']);
    expect(projRows.find((r) => r[0] === 'Soil thermal resistivity')).toBeUndefined();
    expect(card.textContent).toContain('None yet. Use Add parameter');

    // Opening another topic closes the first; clicking the button opens it again
    act(() => document.querySelector<HTMLButtonElement>('#spx-tab-document')!.click());
    expect(document.querySelector('section[aria-label="Design parameters"]')).toBeNull();
    act(() => tool('Design parameters').click());

    // Add parameter focuses and selects its name box; blank value has empty-border class
    const addBtn = [...document.querySelectorAll<HTMLButtonElement>('section[aria-label="Design parameters"] .spx-blk-tools button')].find((b) => b.textContent === 'Add parameter')!;
    act(() => addBtn.click());
    const id = spec().params![0].id;
    expect(spec().params).toEqual([{ id, name: 'New parameter', value: '' }]);
    expect(document.activeElement).toBe(inputOf(`Parameter ${id} name`));
    expect(inputOf(`Parameter ${id} value`).classList.contains('spx-par-empty')).toBe(true);
    expect(inputOf(`Parameter ${id} value`).placeholder).toBe('Not set');

    // Choosing a suggestion fills the unit when blank
    commit(`Parameter ${id} name`, 'Maximum outdoor temperature');
    expect(spec().params).toEqual([{ id, name: 'Maximum outdoor temperature', value: '', unit: '°C' }]);
    expect(inputOf(`Parameter ${id} unit`).value).toBe('°C');

    // Refused names (blank and duplicate) are not saved, show status message, and restore the old name in the box
    act(() => addBtn.click());
    const id2 = spec().params![1].id;
    status.length = 0;
    commit(`Parameter ${id2} name`, '   ');
    expect(status[status.length - 1]).toBe('Give the parameter a name.');
    expect(inputOf(`Parameter ${id2} name`).value).toBe('New parameter');
    commit(`Parameter ${id2} name`, '  MAXIMUM OUTDOOR TEMPERATURE ');
    expect(status[status.length - 1]).toBe('There is already a parameter of that name.');
    expect(inputOf(`Parameter ${id2} name`).value).toBe('New parameter');
    // Remove the unused one without status message
    status.length = 0;
    act(() => document.querySelector<HTMLButtonElement>('button[aria-label="Remove parameter New parameter"]')!.click());
    expect(status).toEqual([]);

    // Set the value
    commit(`Parameter ${id} value`, '50');
    expect(inputOf(`Parameter ${id} value`).classList.contains('spx-par-empty')).toBe(false);

    // Insert it into both clauses through Insert field on the Insert tab
    tabTo('Insert');
    act(() => lines()[1].click());
    const sel = document.querySelector<HTMLSelectElement>('select[aria-label="Insert field"]')!;
    const parGroup = [...sel.querySelectorAll('optgroup')].find((g) => g.label === 'Design parameters')!;
    expect(parGroup.textContent).toContain('Maximum outdoor temperature — 50 °C');
    act(() => { sel.value = `param.${id}`; sel.dispatchEvent(new Event('change', { bubbles: true })); });
    act(() => lines()[0].click());
    const sel2 = document.querySelector<HTMLSelectElement>('select[aria-label="Insert field"]')!;
    act(() => { sel2.value = `param.${id}`; sel2.dispatchEvent(new Event('change', { bubbles: true })); });
    act(() => lines()[1].click());
    expect(paper()).toContain('50 °C');
    const sideCard = document.querySelector<HTMLElement>('section[aria-label="Project fields in this section"]')!;
    expect(sideCard.textContent).toContain('Maximum outdoor temperature');
    expect(sideCard.textContent).toContain('50 °C');
    expect(sideCard.textContent).toContain('Set it in the project, or in Design parameters on the Specification tab, and it fills in here.');

    // Changing the value updates every clause on the page
    tabTo('Specification');
    commit(`Parameter ${id} value`, '55');
    tabTo('Home');
    expect(paper()).toContain('55 °C');
    expect(paper()).not.toContain('50 °C');

    // Removing a parameter used in 2 clauses emits the status message and prints DATA REQUIRED: design parameter
    tabTo('Specification');
    status.length = 0;
    act(() => document.querySelector<HTMLButtonElement>('button[aria-label="Remove parameter Maximum outdoor temperature"]')!.click());
    expect(status[status.length - 1]).toBe('Parameter removed — 2 clauses used it and now show DATA REQUIRED (undo to bring it back)');
    expect('params' in spec()).toBe(false);
    tabTo('Home');
    // Line 1.1 is not in the editor textarea and renders the removed parameter cleanly
    expect(lines()[0].textContent).toContain('DATA REQUIRED: design parameter');
    expect(lines()[0].textContent).not.toContain(`param.${id}`);
  });
});

describe('Specification page — document styles', () => {
  const selectOf = (label: string) => document.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
  const choose = (label: string, value: string) => act(() => {
    const el = selectOf(label);
    el.value = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const previewSheet = () => [...document.querySelectorAll<HTMLDivElement>('aside[aria-label="Page preview"] .spx-set-sheet')][1]!;

  it('opens the card, updates the document and sample for each select, resets to Standard, and uses one undo step per change', () => {
    const steps: (boolean | undefined)[] = [];
    const renderTracked = (p: Project) => {
      last = p;
      act(() => root.render(<SpecPage project={p} onChange={(x, step) => { steps.push(step); changes++; renderTracked(x); }} onStatus={(m) => status.push(m)} onUndo={undo} />));
    };
    renderTracked(sampleProject);

    // Without a style, the page has no inline style attribute and no spx-sty classes
    const editorPaper = document.querySelector<HTMLDivElement>('.spx-paper')!;
    expect(editorPaper.getAttribute('style')).toBeNull();
    expect(editorPaper.className).toBe('spx-paper');

    tabTo('Specification');
    const btn = tool('Document styles');
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelector('section[aria-label="Document styles"]')).toBeNull();

    // Open topic; switching away hides it; reopen
    act(() => btn.click());
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    const card = document.querySelector<HTMLElement>('section[aria-label="Document styles"]')!;
    expect(card).not.toBeNull();
    expect(previewSheet().textContent).toContain('4 LV switchboards');
    expect(previewSheet().textContent).toContain('4.1.1');
    expect(previewSheet().textContent).toContain('Frequency');
    expect(selectOf('Style').value).toBe('standard');
    expect(selectOf('Style').querySelector<HTMLOptionElement>('option[value="office"]')!.disabled).toBe(true);
    expect(selectOf('Style').querySelector<HTMLOptionElement>('option[value="custom"]')!.disabled).toBe(true);
    const stdBtn = [...card.querySelectorAll<HTMLButtonElement>('.spx-blk-tools button')].find((b) => b.textContent === 'Standard (as today)')!;
    expect(stdBtn.disabled).toBe(true);

    act(() => document.querySelector<HTMLButtonElement>('#spx-tab-document')!.click());
    expect(document.querySelector('section[aria-label="Document styles"]')).toBeNull();
    act(() => tool('Document styles').click());

    // Change each select: each is one undo step (step === true) and updates both doc.setup.style and preview
    const baseText = previewSheet().style.fontSize;
    const baseHead = previewSheet().style.getPropertyValue('--p-head');
    const baseNo = previewSheet().style.getPropertyValue('--p-no');
    steps.length = 0;
    choose('Text size', '11');
    choose('Line spacing', '1.4');
    choose('Section title', 'capitals-line');
    choose('Clause headings', '12');
    choose('Number column', '16');
    choose('Table heading', 'grey');
    expect(steps).toEqual([true, true, true, true, true, true]);
    expect(spec().setup?.style).toEqual({ textPt: 11, line: 1.4, title: 'capitals-line', headPt: 12, noMm: 16, tableHead: 'grey' });
    expect(selectOf('Style').value).toBe('custom');
    expect(previewSheet().querySelector('.spx-set-p-cap')).not.toBeNull();
    expect(previewSheet().querySelector('.spx-set-p-tb.spx-set-p-th-grey')).not.toBeNull();
    expect(previewSheet().style.lineHeight).toBe('1.4');
    expect(parseFloat(previewSheet().style.fontSize)).toBeGreaterThan(parseFloat(baseText));
    expect(parseFloat(previewSheet().style.getPropertyValue('--p-head'))).toBeGreaterThan(parseFloat(baseHead));
    expect(parseFloat(previewSheet().style.getPropertyValue('--p-no'))).toBeGreaterThan(parseFloat(baseNo));

    // Main page on Home follows the style too
    tabTo('Home');
    const styledPaper = document.querySelector<HTMLDivElement>('.spx-paper')!;
    expect(styledPaper.classList.contains('spx-sty-cap')).toBe(true);
    expect(styledPaper.classList.contains('spx-sty-th')).toBe(true);
    expect(styledPaper.style.getPropertyValue('--spx-line')).toBe('1.4');

    // Standard (as today) drops the style and setup
    tabTo('Specification');
    const resetBtn = [...document.querySelectorAll<HTMLButtonElement>('section[aria-label="Document styles"] .spx-blk-tools button')].find((b) => b.textContent === 'Standard (as today)')!;
    expect(resetBtn.disabled).toBe(false);
    act(() => resetBtn.click());
    expect(spec().setup).toBeUndefined();
    expect(selectOf('Style').value).toBe('standard');
    expect(previewSheet().style.lineHeight).toBe('1.5');
    expect(previewSheet().querySelector('.spx-set-p-cap')).toBeNull();
    expect(previewSheet().querySelector('.spx-set-p-tb.spx-set-p-th-grey')).toBeNull();
  });

  it('saves as office style and applies it in another specification', () => {
    render(sampleProject);
    tabTo('Specification');
    act(() => tool('Document styles').click());
    choose('Text size', '11');
    choose('Table heading', 'grey');
    const saveBtn = [...document.querySelectorAll<HTMLButtonElement>('section[aria-label="Document styles"] .spx-blk-tools button')].find((b) => b.textContent === 'Save as my office style')!;
    act(() => saveBtn.click());
    expect(status[status.length - 1]).toBe('Saved as your office style — choose it under Style in any project');
    expect(selectOf('Style').value).toBe('office');

    // Unmount and open another project without a style, then choose My office style
    act(() => root.unmount());
    root = createRoot(host);
    render({ ...sampleProject, id: 'other-project', name: 'Other Tower', spec: undefined });
    tabTo('Specification');
    act(() => tool('Document styles').click());
    expect(selectOf('Style').value).toBe('standard');
    expect(selectOf('Style').querySelector<HTMLOptionElement>('option[value="office"]')!.disabled).toBe(false);
    choose('Style', 'office');
    expect(spec().setup?.style).toEqual({ textPt: 11, tableHead: 'grey' });
    expect(selectOf('Style').value).toBe('office');
  });

  it('lists a document font that is not on this computer with a note, and Default page setup keeps the style', () => {
    const doc = { ...starterSpec(sampleProject), setup: { paper: 'A3' as const, style: { font: 'Cambria', textPt: 11.5 } } };
    render({ ...sampleProject, spec: doc });
    tabTo('Specification');
    act(() => tool('Document styles').click());

    // Cambria is not in fontsHere() (Arial only in jsdom), so it is listed with the note
    const fontOpts = [...selectOf('Font').options].map((o) => o.textContent);
    expect(fontOpts).toEqual(['Arial', 'Cambria (not on this computer)']);
    expect(selectOf('Font').value).toBe('Cambria');
    expect(document.querySelector('section[aria-label="Document styles"]')!.textContent).toContain('The PDF prints in Arial on this computer. The Word file keeps Cambria.');
    // Out-of-list stored value (11.5 pt) is inserted in order
    const sizeOpts = [...selectOf('Text size').options].map((o) => o.value);
    expect(sizeOpts).toEqual(['9', '9.5', '10', '10.5', '11', '11.5', '12']);

    // Default page setup resets paper but keeps style, then becomes disabled
    expect(tool('Default page setup').disabled).toBe(false);
    press('Default page setup');
    expect(spec().setup).toEqual({ style: { font: 'Cambria', textPt: 11.5 } });
    expect(tool('Default page setup').disabled).toBe(true);
  });

  it('toggles Landscape page on a typed or live table from the Insert ribbon, shows its mark, and disables when not a table or document is already landscape', () => {
    render(sampleProject);
    tabTo('Insert');
    // No table selected -> disabled with title
    expect(tool('Landscape page').disabled).toBe(true);
    expect(tool('Landscape page').title).toContain('Pick a table');

    // Add a typed table and toggle Landscape page on
    press('Add table');
    expect(tool('Landscape page').disabled).toBe(false);
    press('Landscape page');
    const tblClause = () => spec().sections[0].clauses.find((x) => x.kind === 'table')!;
    expect(tblClause().landscape).toBe(true);
    expect(tool('Landscape page').getAttribute('aria-pressed')).toBe('true');
    expect(status[status.length - 1]).toBe('Table on a landscape page');
    expect(document.querySelector('.spx-line.sel .spx-live')!.textContent).toBe('Landscape page');

    // Click another clause: mark still shows beside the table caption
    act(() => lines()[0].click());
    expect(document.querySelector('[data-clause="' + tblClause().id + '"] .spx-cap .spx-live')!.textContent).toBe('Landscape page');

    // When whole document is landscape, the button is disabled with reason
    render({ ...last, spec: { ...spec(), setup: { ...spec().setup, landscape: true } } });
    act(() => document.querySelector<HTMLElement>('[data-clause="' + tblClause().id + '"]')!.click());
    tabTo('Insert');
    expect(tool('Landscape page').disabled).toBe(true);
    expect(tool('Landscape page').title).toContain('already landscape');
  });

  it('copying a rich table clause keeps all parts and includes the note row in clipboard text, and Find highlights in the note row', () => {
    const p: Project = {
      ...sampleProject,
      spec: {
        title: 'Spec',
        sections: [{
          id: 'S1', title: 'General', included: true,
          clauses: [{
            id: 'T1', kind: 'table', text: 'Boards', landscape: true,
            table: {
              rows: [['Board', 'Rating'], ['MDB-1', '1600 A']],
              widths: [40, 60], merges: [[0, 0, 1, 2]], cells: { '1,1': { align: 'right', b: true } }, note: 'Copper busbars.'
            }
          }]
        }]
      }
    };
    const clip: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (t: string) => { clip.push(t); return Promise.resolve(); }, readText: () => Promise.resolve(clip[clip.length - 1] ?? '') }
    });
    render(p);
    // Find highlights match in table note row
    press('Find and replace');
    const findIn = document.querySelector<HTMLInputElement>('section.spx-card[aria-label="Find and replace"] input[aria-label="Find"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(findIn, 'copper');
      findIn.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(document.querySelector('tr.spx-tb-note mark.spx-hit')!.textContent).toBe('Copper');

    // Copy and Paste keeps all parts and puts note on the last line of plain text
    act(() => document.querySelector<HTMLElement>('[data-clause="T1"]')!.click());
    press('Copy');
    expect(clip[clip.length - 1]).toBe('Table 1 — Boards\nBoard\tRating\nMDB-1\t1600 A\nCopper busbars.');
    return act(async () => {
      tool('Paste').click();
      await Promise.resolve();
    }).then(() => {
      const cls = spec().sections[0].clauses;
      expect(cls.length).toBe(2);
      expect(cls[1].landscape).toBe(true);
      expect(cls[1].table).toEqual(cls[0].table);
    });
  });
});
