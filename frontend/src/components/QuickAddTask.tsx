import { useRef, useState } from "react";
import { Icon } from "./Icon";
import { ContextChips } from "./ContextChips";
import { completeContext, contextSuggestions, parseContext } from "../core/contexts";

/**
 * Add-a-task box. While you type, context suggestions appear underneath
 * (click one, or type "@cal…" and pick from the list). No context is set
 * unless you choose one. Focus stays in the box for the next task.
 */
export function QuickAddTask({ onAdd, placeholder = "Add a next action and press Enter", className = "add-task-row", contexts = true }: {
  onAdd: (title: string, context?: string) => void; placeholder?: string; className?: string;
  /** Offer context suggestions while typing (off on the compact project cards). */
  contexts?: boolean;
}) {
  const [text, setText] = useState("");
  const [context, setContext] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const typing = contexts ? contextSuggestions(text) : [];

  const submit = () => {
    const parsed = parseContext(text);
    if (!parsed.title) return;
    onAdd(parsed.title, parsed.context ?? (context || undefined));
    setText("");
    setContext("");
    input.current?.focus();
  };
  const pickTyped = (c: string) => { setText(completeContext(text, c)); input.current?.focus(); };

  return (
    <form className={`quick-add ${className}`} onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div className="row" style={{ gap: 8 }}>
        <Icon name="Plus" size={14} className="muted" />
        <input ref={input} className="input grow" placeholder={placeholder} aria-label={placeholder} value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Tab" && typing.length) { e.preventDefault(); pickTyped(typing[0]); } }} />
        {text.trim() && <button className="btn btn-sm" type="submit">Add</button>}
      </div>
      {typing.length > 0
        ? <ContextChips label="Context:" options={typing} value="" onChange={(c) => c && pickTyped(c)} />
        : contexts && text.trim() && !parseContext(text).context && <ContextChips value={context} onChange={setContext} />}
    </form>
  );
}
