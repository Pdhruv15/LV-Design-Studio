/** A text box that saves when left (or on Enter), so one change is one undo step. */
export function Entry({ id, label, value, placeholder, onSave, type, list, className }: {
  id?: string; label: string; value: string; placeholder?: string; onSave: (v: string) => boolean | void; type?: 'number'; list?: string; className?: string;
}) {
  return <input id={id} key={value} type={type ?? 'text'} aria-label={label} defaultValue={value} placeholder={placeholder} list={list} className={className} {...(type === 'number' ? { min: 5, max: 60, step: 1 } : {})}
    onBlur={(e) => { if (e.currentTarget.value !== value && onSave(e.currentTarget.value) === false) e.currentTarget.value = value; }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
}
