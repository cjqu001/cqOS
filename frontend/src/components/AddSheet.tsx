import { Icon } from "./Icon";
import { FoundChips, useComposer } from "./TaskComposer";
import { useOS } from "../core/os";
import { planLabel, taskFromText } from "../core/quickAdd";
import { store } from "../core/store";
import type { Task } from "../core/types";

const HINTS = ["today", "tomorrow", "next week", "every week", "!"];

/** The phone's + button: one box for anything, from any page. Sits at the top so the keyboard never covers it. */
export function AddSheet({ onClose }: { onClose: () => void }) {
  const os = useOS();
  const c = useComposer();
  const lines = c.text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const save = (tasks: (Task | null)[], another = false) => {
    const made = tasks.filter((t): t is Task => !!t);
    if (!made.length) return;
    store.set("tasks", (ts) => [...made, ...ts]);
    const plan = made.length === 1 ? planLabel(made[0]) : "";
    os.toast(made.length > 1 ? `Added ${made.length} tasks` : `Added${plan ? ` for ${plan}` : " to My tasks"}`);
    c.reset();
    if (!another) onClose();
  };
  return (
    <div className="overlay sheet-top" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="dialog add-sheet" role="dialog" aria-modal="true" aria-label="Add a task" onSubmit={(e) => { e.preventDefault(); save([c.task()]); }}
        onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
        <textarea autoFocus rows={2} className="add-sheet-text" value={c.text} enterKeyHint="done" aria-label="New task"
          placeholder="Anything. “Call the lab tomorrow 3pm”" onChange={(e) => c.setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); save([c.task()]); } }} />
        <FoundChips found={c.found} onTakeBack={c.takeBack} />
        <div className="add-sheet-hints" role="group" aria-label="Add to the text">
          {HINTS.map((h) => <button key={h} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { const [first, ...rest] = c.text.split("\n"); c.setText([`${first.trimEnd()} ${h}`.trimStart(), ...rest].join("\n")); }}>{h === "!" ? "★ star" : h}</button>)}
        </div>
        <div className="add-sheet-foot">
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="X" size={18} /></button>
          <span className="spacer" />
          {lines.length > 1
            ? <button type="button" className="btn" onClick={() => save(lines.map((l) => taskFromText(l, { projects: store.get("projects") })))}>{lines.length} tasks</button>
            : <button type="button" className="btn" disabled={!lines.length} onClick={() => save([c.task()], true)}>Add another</button>}
          <button type="submit" className="btn btn-primary" disabled={!lines.length}>{lines.length > 1 ? "One task" : "Add"}</button>
        </div>
      </form>
    </div>
  );
}
