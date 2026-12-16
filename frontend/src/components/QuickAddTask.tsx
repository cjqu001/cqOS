import { useRef, useState } from "react";
import { Icon } from "./Icon";
import { ContextChips } from "./ContextChips";
import { FoundChips, useComposer } from "./TaskComposer";
import { completeContext, contextSuggestions, parseContext } from "../core/contexts";
import { usePhone } from "../core/usePhone";
import type { Task } from "../core/types";

/**
 * Add-a-task box. While you type, context suggestions appear underneath
 * (click one, or type "@cal…" and pick from the list). No context is set
 * unless you choose one. Dates, times and repeats are understood as on the Tasks
 * page (core/quickAdd.ts). Focus stays in the box for the next task.
 */
export function QuickAddTask({ onAdd, placeholder = "Add a next action and press Enter", className = "add-task-row", contexts = true, autoFocus = false }: {
  onAdd: (task: Task) => void; placeholder?: string; className?: string;
  /** Offer context suggestions while typing (off on the compact project cards). */
  contexts?: boolean;
  /** Put the cursor in the box when it first appears (e.g. on opening a project). */
  autoFocus?: boolean;
}) {
  const c = useComposer();
  const { text, setText } = c;
  const phone = usePhone();
  const [context, setContext] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const typing = contexts ? contextSuggestions(text) : [];

  const submit = () => {
    const t = c.task();
    if (!t) return;
    onAdd(context && !t.context ? { ...t, context } : t);
    c.reset();
    setContext("");
    input.current?.focus();
  };
  const pickTyped = (ctx: string) => { setText(completeContext(text, ctx)); input.current?.focus(); };

  return (
    <form className={`quick-add ${className}`} onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div className="row" style={{ gap: 8 }}>
        <Icon name="Plus" size={14} className="muted" />
        <input ref={input} className="input grow" autoFocus={autoFocus && !phone} placeholder={placeholder} aria-label={placeholder} value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Tab" && typing.length) { e.preventDefault(); pickTyped(typing[0]); } }} />
        {text.trim() && <button className="btn btn-sm" type="submit">Add</button>}
      </div>
      <FoundChips found={c.found} onTakeBack={c.takeBack} />
      {typing.length > 0
        ? <ContextChips label="Context:" options={typing} value="" onChange={(x) => x && pickTyped(x)} />
        : contexts && text.trim() && !parseContext(text).context && <ContextChips value={context} onChange={setContext} />}
    </form>
  );
}
