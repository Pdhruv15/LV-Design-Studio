// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CommandPalette, { filterCommands, type Command } from './CommandPalette';

const c = (label: string, group: string, hint?: string): Command => ({ id: `${group}:${label}`, label, group, hint, run: () => {} });
const all = [
  c('Run calculations', 'Commands', 'network studies'),
  c('MDB-1', 'Boards', 'Main distribution board'),
  c('SMDB-GF', 'Boards', 'Ground floor SMDB'),
  c('E-SLD-001', 'Drawing sheets', 'SLD — MDB-1'),
  c('Cable schedule', 'Pages')
];
const labels = (q: string) => filterCommands(all, q).map((x) => x.label);

describe('command palette search', () => {
  it('lists everything for an empty query', () => expect(labels('')).toHaveLength(all.length));
  it('matches the label, the hint or the group, every word', () => {
    expect(labels('ground')).toEqual(['SMDB-GF']);
    expect(labels('cable sched')).toEqual(['Cable schedule']);
    expect(labels('network')).toEqual(['Run calculations']);
    expect(labels('mdb ground')).toEqual(['SMDB-GF']);
    expect(labels('zzz')).toEqual([]);
  });
  it('ranks label prefixes, then label matches, before hint-only matches', () => {
    expect(labels('mdb')).toEqual(['MDB-1', 'SMDB-GF', 'E-SLD-001']);
  });
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('command palette assistant row', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = () => {};
    }
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const setQuery = (value: string) => {
    const input = document.querySelector('input.cmdk-input') as HTMLInputElement;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  it('shows the Ask row only when text is typed and calls onAsk on click', () => {
    const onClose = vi.fn();
    const onAsk = vi.fn();
    act(() => {
      root.render(createElement(CommandPalette, { commands: all, onClose, onAsk }));
    });

    expect(document.body.textContent).not.toContain('Ask the assistant');

    setQuery('what is failing?');
    expect(document.body.textContent).toContain('Assistant');
    expect(document.body.textContent).toContain('Ask the assistant: “what is failing?”');

    const askBtn = [...document.querySelectorAll('button.cmdk-item')].find((b) =>
      b.textContent?.includes('Ask the assistant: “what is failing?”'),
    ) as HTMLButtonElement | undefined;
    expect(askBtn).toBeDefined();

    act(() => askBtn!.click());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onAsk).toHaveBeenCalledWith('what is failing?');
  });

  it('omits the Ask row when onAsk is not provided', () => {
    act(() => {
      root.render(createElement(CommandPalette, { commands: all, onClose: vi.fn() }));
    });
    setQuery('what is failing?');
    expect(document.body.textContent).not.toContain('Ask the assistant');
  });
});
