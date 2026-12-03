import { CONTEXTS } from "../core/contexts";

/** A row of context suggestions; click one to choose it, click it again to clear it. */
export function ContextChips({ value, onChange, label = "Where?", options = CONTEXTS }: {
  value: string; onChange: (v: string) => void; label?: string; options?: string[];
}) {
  const list = value && !options.includes(value) ? [...options, value] : options;
  return (
    <div className="context-chips" role="group" aria-label="Context">
      {label && <span className="tiny muted">{label}</span>}
      {list.map((c) => (
        <button key={c} type="button" className={`chip${value === c ? " on" : ""}`} aria-pressed={value === c}
          onMouseDown={(e) => e.preventDefault()} onClick={() => onChange(value === c ? "" : c)}>
          {c}
        </button>
      ))}
    </div>
  );
}
