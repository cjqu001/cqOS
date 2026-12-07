import { useState, type DragEvent, type KeyboardEvent } from "react";
import { TaskRow } from "./TaskRow";
import { store } from "../core/store";
import type { Task } from "../core/types";
import { moveTaskRelative } from "../apps/projects/util";

/**
 * A task list you can reorder by dragging rows (like Google Tasks), or from the
 * keyboard with Alt+↑ / Alt+↓ while a row has focus. The order is saved in the
 * tasks collection itself, so it sticks everywhere the tasks are listed.
 */
export function ReorderableTaskList({ tasks, showProject = false, compact = false }: { tasks: Task[]; showProject?: boolean; compact?: boolean }) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<{ id: string; after: boolean } | null>(null);

  const move = (id: string, targetId: string, after: boolean) => store.set("tasks", (ts) => moveTaskRelative(ts, id, targetId, after));
  const end = () => { setDragId(null); setOver(null); };

  const rowProps = (t: Task, i: number) => ({
    draggable: true,
    className: [dragId === t.id ? "dragging" : "", over?.id === t.id && dragId !== t.id ? (over.after ? "drop-after" : "drop-before") : ""].join(" "),
    onDragStart: (e: DragEvent<HTMLLIElement>) => {
      e.stopPropagation(); // a task drag must not also drag the card it sits in
      setDragId(t.id);
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", t.title);
    },
    onDragOver: (e: DragEvent<HTMLLIElement>) => {
      if (!dragId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      const r = e.currentTarget.getBoundingClientRect();
      const after = e.clientY > r.top + r.height / 2;
      if (over?.id !== t.id || over.after !== after) setOver({ id: t.id, after });
    },
    onDrop: (e: DragEvent<HTMLLIElement>) => {
      e.preventDefault();
      e.stopPropagation();
      if (dragId && over) move(dragId, over.id, over.after);
      end();
    },
    onDragEnd: end,
    onKeyDown: (e: KeyboardEvent<HTMLLIElement>) => {
      if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
      const target = tasks[e.key === "ArrowUp" ? i - 1 : i + 1];
      if (!target) return;
      e.preventDefault();
      move(t.id, target.id, e.key === "ArrowDown");
      const row = e.currentTarget;
      requestAnimationFrame(() => (row.querySelector(".task-title") as HTMLElement | null)?.focus());
    },
  });

  return (
    <ul className="list reorderable" onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}>
      {tasks.map((t, i) => <TaskRow key={t.id} task={t} showProject={showProject} compact={compact} grip rowProps={rowProps(t, i)} />)}
    </ul>
  );
}
