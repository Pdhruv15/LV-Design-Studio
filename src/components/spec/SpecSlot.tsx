import { useLayoutEffect, useMemo, useRef } from 'react';
import type { SpecField } from '../../model/specDoc';

export type SlotPart = { text: string } | { field: string };

const SLOT_FIELD = /\{\{([a-zA-Z0-9_.-]+)\}\}/g;

/** Splits a header or footer string into alternating text and field parts, always starting and ending with a text part. */
export function slotParts(text: string): SlotPart[] {
  const out: SlotPart[] = [];
  let at = 0;
  for (const m of text.matchAll(SLOT_FIELD)) {
    out.push({ text: text.slice(at, m.index) }, { field: m[1] });
    at = m.index! + m[0].length;
  }
  out.push({ text: text.slice(at) });
  return out;
}

/** Joins slot parts back into the exact stored string, preserving spaces. */
export const partsText = (parts: readonly SlotPart[]): string =>
  parts.map((p) => ('text' in p ? p.text : `{{${p.field}}}`)).join('');

/** Display name of a field chip inside a header or footer slot. */
export function slotFieldLabel(key: string, fields: readonly Pick<SpecField, 'key' | 'label'>[]): string {
  if (key === 'page') return 'Page number';
  if (key === 'pages') return 'Number of pages';
  return fields.find((f) => f.key === key)?.label ?? key;
}

/** Inserts a field token at a character offset in the stored slot string and returns the new text and caret offset.
 *  An offset that now falls inside another field (the text changed since, by an undo say) moves to that field's end. */
export function insertInSlot(text: string, key: string, offset: number | null): { text: string; offset: number } {
  let at = offset === null ? text.length : Math.max(0, Math.min(offset, text.length));
  for (const m of text.matchAll(SLOT_FIELD)) if (at > m.index! && at < m.index! + m[0].length) at = m.index! + m[0].length;
  const tok = `{{${key}}}`;
  return { text: `${text.slice(0, at)}${tok}${text.slice(at)}`, offset: at + tok.length };
}

function offsetBefore(parts: readonly SlotPart[], partIdx: number): number {
  let n = 0;
  for (let i = 0; i < partIdx; i++) {
    const p = parts[i];
    n += 'text' in p ? p.text.length : p.field.length + 4;
  }
  return n;
}

/** Text between chips is as wide as its text; the last one also takes the rest of the box. */
function fitInput(el: HTMLInputElement, last: boolean) {
  const len = el.value.length;
  el.style.width = last ? '' : len ? `${len + 0.4}ch` : '6px';
  el.style.minWidth = last && len ? `${len + 0.5}ch` : '';
}

export interface SpecSlotProps {
  inputId: string;
  label: string;
  value: string;
  fields: readonly Pick<SpecField, 'key' | 'label'>[];
  active: boolean;
  logoHere: boolean;
  onSave: (next: string) => void;
  onCursor: (offset: number) => void;
}

/** One header or footer box: fields appear as removable chips and the text between them as plain inputs. */
export function SpecSlot({ inputId, label, value, fields, active, logoHere, onSave, onCursor }: SpecSlotProps) {
  const parts = useMemo(() => slotParts(value), [value]);
  const boxRef = useRef<HTMLDivElement>(null);
  const focusAfter = useRef<{ partIdx: number; caret: number } | null>(null);

  // The inputs stay in place when the slot changes, so a click from one part to the next keeps its focus.
  useLayoutEffect(() => {
    boxRef.current?.querySelectorAll<HTMLInputElement>('input[data-part]').forEach((el) => {
      const i = Number(el.dataset.part);
      const text = (parts[i] as { text: string }).text;
      if (el.value !== text) el.value = text;
      fitInput(el, i === parts.length - 1);
    });
    const want = focusAfter.current;
    if (!want) return;
    focusAfter.current = null;
    const input = boxRef.current?.querySelector<HTMLInputElement>(`input[data-part="${want.partIdx}"]`);
    if (input) {
      input.focus();
      const at = Math.min(want.caret, input.value.length);
      input.setSelectionRange?.(at, at);
    }
  }, [parts]);

  const reportCursor = (partIdx: number, el: HTMLInputElement) => {
    const caret = el.selectionStart ?? el.value.length;
    onCursor(offsetBefore(parts, partIdx) + caret);
  };

  const removeChip = (chipIdx: number) => {
    const next = [...parts.slice(0, chipIdx), ...parts.slice(chipIdx + 1)];
    onCursor(offsetBefore(parts, chipIdx));
    onSave(partsText(next));
  };

  return (
    <>
      <div
        ref={boxRef}
        className={`spx-set-slot${active ? ' spx-set-slot-target' : ''}`}
        onMouseDown={(e) => {
          if (e.target !== e.currentTarget) return;
          e.preventDefault();
          const last = boxRef.current?.querySelector<HTMLInputElement>(`input[data-part="${parts.length - 1}"]`);
          last?.focus();
        }}
      >
        {parts.map((part, i) => {
          if ('field' in part) {
            const name = slotFieldLabel(part.field, fields);
            return (
              <span key={`${i}:${part.field}`} className="spx-set-chip" title={`Field: ${name}`}>
                {name}
                <button
                  type="button"
                  className="spx-set-chip-x"
                  aria-label={`Remove ${name} from ${label}`}
                  onClick={() => removeChip(i)}
                >
                  &times;
                </button>
              </span>
            );
          }
          const isLast = i === parts.length - 1;
          const partLabel = isLast ? label : `${label}, text ${i / 2 + 1}`;
          return (
            <input
              key={i}
              id={isLast ? inputId : undefined}
              data-part={i}
              type="text"
              className={isLast ? 'spx-set-slot-in' : 'spx-set-slot-in spx-set-slot-mid'}
              aria-label={partLabel}
              placeholder={isLast && value === '' ? 'Empty' : undefined}
              defaultValue={part.text}
              onFocus={(e) => reportCursor(i, e.currentTarget)}
              onClick={(e) => reportCursor(i, e.currentTarget)}
              onSelect={(e) => reportCursor(i, e.currentTarget)}
              onKeyUp={(e) => reportCursor(i, e.currentTarget)}
              onChange={(e) => {
                fitInput(e.currentTarget, isLast);
                reportCursor(i, e.currentTarget);
              }}
              onBlur={(e) => {
                const cur = e.currentTarget.value;
                reportCursor(i, e.currentTarget);
                if (cur !== part.text) {
                  const next = parts.map((x, idx) => (idx === i ? { text: cur } : x));
                  onSave(partsText(next));
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.currentTarget.blur(); return; }
                if (e.key === 'Backspace' && i >= 2 && e.currentTarget.selectionStart === 0 && e.currentTarget.selectionEnd === 0) {
                  e.preventDefault();
                  const cur = e.currentTarget.value;
                  const prevText = (parts[i - 2] as { text: string }).text;
                  const next = [...parts.slice(0, i - 2), { text: prevText + cur }, ...parts.slice(i + 1)];
                  const at = prevText.length;
                  focusAfter.current = { partIdx: i - 2, caret: at };
                  onCursor(offsetBefore(parts, i - 2) + at);
                  onSave(partsText(next));
                }
              }}
            />
          );
        })}
      </div>
      {logoHere && <span className="spx-set-slot-note">Logo prints here</span>}
    </>
  );
}
