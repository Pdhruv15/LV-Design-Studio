// @vitest-environment jsdom
import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CadCommandLine from './CadCommandLine';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('MCP on the command line', () => {
  let root: Root, host: HTMLDivElement, said: string[], ran: string[], toggled: number, tell: (s: { on: boolean; clients: number }) => void;
  const copyConfig = vi.fn<(write: boolean) => Promise<void>>();
  beforeEach(() => {
    host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
    said = []; ran = []; toggled = 0; copyConfig.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; delete (window as { lvds?: unknown }).lvds; });
  const desktop = () => { (window as { lvds?: unknown }).lvds = { liveLink: { status: () => Promise.resolve({ on: true, clients: 0 }), onStatus: (cb: typeof tell) => { tell = cb; return () => undefined; }, copyConfig } }; };
  const show = (on: boolean) => act(async () => root.render(<CadCommandLine history={['Command:']} cmd="" setCmd={() => undefined} inputRef={createRef<HTMLInputElement>()} typed={[]} space="command" log={null} onLog={() => undefined} onRun={(t) => ran.push(t)} mcp={{ on, onToggle: () => { toggled += 1; } }} onSay={(l) => said.push(l)} />));
  const mcp = () => host.querySelector<HTMLButtonElement>('button[aria-pressed]')!;
  const copy = () => host.querySelector<HTMLButtonElement>('[aria-label="Copy MCP connection details"]')!;
  const click = (el: HTMLElement) => act(async () => el.click());
  const item = (text: string) => [...host.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find((b) => b.textContent!.startsWith(text))!;

  it('shows the switch and the connected programs, and a click turns it over without running a command', async () => {
    desktop();
    await show(false);
    expect(mcp().getAttribute('aria-pressed')).toBe('false');
    await click(mcp());
    expect([toggled, ran]).toEqual([1, []]);
    await show(true);
    expect(mcp().getAttribute('aria-pressed')).toBe('true');
    act(() => tell({ on: true, clients: 2 }));
    expect(mcp().textContent).toBe('MCP 2');
    expect(mcp().title).toContain('2 AI programs connected');
  });

  it('copies read only or read and change, and says so in the history', async () => {
    desktop();
    await show(false);
    await click(copy());
    await click(item('Copy: read only'));
    expect(copyConfig).toHaveBeenLastCalledWith(false);
    expect(said[0]).toMatch(/copied \(read only\).*MCP is off/);
    expect(host.querySelector('[role="menu"]')).toBeNull();
    await show(true);
    await click(copy());
    await click(item('Copy: read and change'));
    expect(copyConfig).toHaveBeenLastCalledWith(true);
    expect(said[1]).not.toContain('MCP is off');
    expect(ran).toEqual([]);
  });

  it('says why nothing was copied; Esc and a press elsewhere close the list', async () => {
    desktop();
    copyConfig.mockRejectedValue(new Error("Error invoking remote method 'live:copyConfig': Error: not in this copy."));
    await show(true);
    await click(copy());
    await click(item('Copy: read only'));
    expect(said).toEqual(['MCP  Not copied: not in this copy.']);
    await click(copy());
    act(() => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(host.querySelector('[role="menu"]')).toBeNull();
    await click(copy());
    act(() => { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
    expect(host.querySelector('[role="menu"]')).toBeNull();
  });

  it('is greyed out in the web app', async () => {
    await show(true);
    expect([mcp().disabled, copy().disabled, mcp().getAttribute('aria-pressed')]).toEqual([true, true, 'false']);
  });
});
