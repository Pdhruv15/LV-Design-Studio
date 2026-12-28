// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { insertInSlot, partsText, slotFieldLabel, slotParts, SpecSlot } from './SpecSlot';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FIELDS = [
  { key: 'project.name', label: 'Project name' },
  { key: 'doc.title', label: 'Document title' },
  { key: 'doc.number', label: 'Document number' }
];

describe('SpecSlot pure helpers', () => {
  it('round-trips empty strings, plain text, spaces, adjacent fields, and broken braces', () => {
    const cases = [
      '',
      '  plain text  ',
      'Page {{page}} of {{pages}}',
      '{{project.name}}{{doc.title}}',
      '  {{project.name}}  —  {{doc.number}}  ',
      'Broken {{open only',
      'Empty {{}} and spaces {{ bad }} and }odd{',
      '{{project.name}} and {{broken'
    ];
    for (const s of cases) {
      const parts = slotParts(s);
      expect('text' in parts[0]).toBe(true);
      expect('text' in parts[parts.length - 1]).toBe(true);
      for (let i = 1; i < parts.length; i++) {
        expect('text' in parts[i]).toBe(!('text' in parts[i - 1]));
      }
      expect(partsText(parts)).toBe(s);
    }

    expect(slotParts('')).toEqual([{ text: '' }]);
    expect(slotParts('{{project.name}}{{doc.title}}')).toEqual([
      { text: '' }, { field: 'project.name' }, { text: '' }, { field: 'doc.title' }, { text: '' }
    ]);
    expect(slotParts('Page {{page}} of {{pages}}')).toEqual([
      { text: 'Page ' }, { field: 'page' }, { text: ' of ' }, { field: 'pages' }, { text: '' }
    ]);
    expect(slotParts('Hello {{broken')).toEqual([{ text: 'Hello {{broken' }]);
  });

  it('names page, pages, known specFields, and falls back to the key for unknown fields', () => {
    expect(slotFieldLabel('page', FIELDS)).toBe('Page number');
    expect(slotFieldLabel('pages', FIELDS)).toBe('Number of pages');
    expect(slotFieldLabel('project.name', FIELDS)).toBe('Project name');
    expect(slotFieldLabel('custom.unknown', FIELDS)).toBe('custom.unknown');
  });

  it('inserts field tokens at a remembered offset or at the end when null', () => {
    expect(insertInSlot('Page  of {{pages}}', 'page', 5)).toEqual({ text: 'Page {{page}} of {{pages}}', offset: 13 });
    expect(insertInSlot('Prefix ', 'doc.title', null)).toEqual({ text: 'Prefix {{doc.title}}', offset: 20 });
    expect(insertInSlot('abc', 'page', 99)).toEqual({ text: 'abc{{page}}', offset: 11 });
  });
});

describe('SpecSlot component', () => {
  let root: Root, host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
  });

  it('renders chips and text inputs with expected labels, placeholder, and logo note', () => {
    const onSave = vi.fn(), onCursor = vi.fn();
    act(() => root.render(
      <SpecSlot inputId="h-left" label="Header left" value="" fields={FIELDS} active logoHere onSave={onSave} onCursor={onCursor} />
    ));
    const emptyInput = host.querySelector<HTMLInputElement>('input[aria-label="Header left"]')!;
    expect(emptyInput.id).toBe('h-left');
    expect(emptyInput.placeholder).toBe('Empty');
    expect(host.querySelector('.spx-set-slot')!.classList.contains('spx-set-slot-target')).toBe(true);
    expect(host.textContent).toContain('Logo prints here');

    act(() => root.render(
      <SpecSlot inputId="f-right" label="Footer right" value="Page {{page}} of {{pages}}" fields={FIELDS} active={false} logoHere={false} onSave={onSave} onCursor={onCursor} />
    ));
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Footer right, text 1"]')!.value).toBe('Page ');
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Footer right, text 2"]')!.value).toBe(' of ');
    const last = host.querySelector<HTMLInputElement>('input[aria-label="Footer right"]')!;
    expect(last.value).toBe('');
    expect(last.placeholder).toBe('');
    expect(host.querySelector('button[aria-label="Remove Page number from Footer right"]')).not.toBeNull();
    expect(host.querySelector('button[aria-label="Remove Number of pages from Footer right"]')).not.toBeNull();
  });

  it('saves text on blur and Enter only when changed, and turns typed {{key}} into a chip', () => {
    let val = '';
    const onSave = vi.fn((next: string) => { val = next; draw(); });
    const onCursor = vi.fn();
    const draw = () => act(() => root.render(
      <SpecSlot inputId="h-mid" label="Header centre" value={val} fields={FIELDS} active={false} logoHere={false} onSave={onSave} onCursor={onCursor} />
    ));
    draw();

    const input = () => host.querySelector<HTMLInputElement>('input[aria-label="Header centre"]')!;
    // Unchanged blur does not save
    act(() => { input().dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
    expect(onSave).not.toHaveBeenCalled();

    // Typing a field token and pressing Enter saves and renders a chip
    act(() => {
      const el = input();
      el.focus();
      el.value = 'Ref {{doc.title}}';
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(val).toBe('Ref {{doc.title}}');
    expect(host.querySelector('button[aria-label="Remove Document title from Header centre"]')).not.toBeNull();
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Header centre, text 1"]')!.value).toBe('Ref ');
  });

  it('removes a chip via its button and via Backspace at the start of the following text part', () => {
    let val = 'Page {{page}} of {{pages}}';
    const onSave = vi.fn((next: string) => { val = next; draw(); });
    const onCursor = vi.fn();
    const draw = () => act(() => root.render(
      <SpecSlot inputId="f-right" label="Footer right" value={val} fields={FIELDS} active={false} logoHere={false} onSave={onSave} onCursor={onCursor} />
    ));
    draw();

    // Remove second chip via × button
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Remove Number of pages from Footer right"]')!.click());
    expect(val).toBe('Page {{page}} of ');

    // Backspace when cursor is not at position 0 does not remove chip
    const tail = host.querySelector<HTMLInputElement>('input[aria-label="Footer right"]')!;
    act(() => {
      tail.focus();
      tail.setSelectionRange(2, 2);
      tail.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
    });
    expect(val).toBe('Page {{page}} of ');

    // Backspace at position 0 removes the chip before it and merges the text parts
    act(() => {
      tail.setSelectionRange(0, 0);
      tail.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
    });
    expect(val).toBe('Page  of ');
    const merged = host.querySelector<HTMLInputElement>('input[aria-label="Footer right"]')!;
    expect(document.activeElement).toBe(merged);
    expect(merged.selectionStart).toBe(5);
  });

  it('keeps the other inputs in place when one is saved, so moving between two parts keeps the cursor', () => {
    let val = 'Page {{page}} of {{pages}}';
    const onSave = vi.fn((next: string) => { val = next; draw(); });
    const draw = () => act(() => root.render(
      <SpecSlot inputId="f-right" label="Footer right" value={val} fields={FIELDS} active={false} logoHere={false} onSave={onSave} onCursor={() => {}} />
    ));
    draw();
    const first = host.querySelector<HTMLInputElement>('input[aria-label="Footer right, text 1"]')!;
    const second = host.querySelector<HTMLInputElement>('input[aria-label="Footer right, text 2"]')!;
    act(() => { first.focus(); first.value = 'Sheet '; second.focus(); });
    expect(val).toBe('Sheet {{page}} of {{pages}}');
    expect(document.activeElement).toBe(second);
    expect(second.isConnected).toBe(true);
    // A value changed from outside (undo) shows in the same inputs
    val = 'Page {{page}} / {{pages}}'; draw();
    expect([first.value, second.value]).toEqual(['Page ', ' / ']);
  });

  it('never puts a field inside another one when the remembered place no longer fits', () => {
    expect(insertInSlot('{{doc.title}} x', 'page', 5).text).toBe('{{doc.title}}{{page}} x');
    expect(insertInSlot('ab', 'page', 99).text).toBe('ab{{page}}');
  });
});
