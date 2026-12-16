import { useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { Panel } from "../../components/ui";
import { isoDate, uid } from "../../core/dates";
import { store } from "../../core/store";
import { applyImport, exportProjects, parseProjectImport, type ImportResult } from "./util";

/** Downloads every project (archived too) with its tasks and groups as one JSON backup. Returns how many. */
export function downloadProjects(): number {
  const projects = store.get("projects");
  const data = exportProjects(projects, store.get("tasks"), store.get("projectGroups"));
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `cq-os-projects-${isoDate()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return projects.length;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Project backup panel, opened by the "Export projects" and "Import projects" commands
 * (/projects?backup=export or ?backup=import). Export downloads at once; import asks for a
 * CQ OS or Project Manager JSON file, then Merge or Replace all.
 */
export function ProjectBackup({ mode, onClose }: { mode: "export" | "import"; onClose: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<ImportResult | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const exported = useRef(false);

  const runExport = () => setNotice({ ok: true, text: `Downloaded ${plural(downloadProjects(), "project")} with their tasks.` });
  useEffect(() => {
    if (mode !== "export" || exported.current) return;
    exported.current = true;
    runExport();
  }, [mode]);

  const pickFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      setPending(parseProjectImport(JSON.parse(await f.text())));
      setConfirmReplace(false);
      setNotice(null);
    } catch (e) {
      setPending(null);
      setNotice({ ok: false, text: `Couldn't import ${f.name}: ${e instanceof SyntaxError ? "it isn't valid JSON." : (e as Error).message}` });
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const runImport = (how: "merge" | "replace") => {
    if (!pending) return;
    const r = applyImport(store.get("projects"), store.get("tasks"), pending, how, store.get("projectGroups"), () => uid("g"));
    store.set("projectGroups", () => r.groups);
    store.set("tasks", () => r.tasks);
    store.set("projects", () => r.projects);
    setNotice({ ok: true, text: `Imported ${plural(pending.projects.length, "project")} and ${plural(pending.tasks.length, "task")} (${how === "merge" ? "merged" : "replaced all"}).` });
    setPending(null);
    setConfirmReplace(false);
  };
  const current = store.get("projects");

  return (
    <Panel title="Back up projects" icon="Download" className="import-panel"
      actions={<button className="icon-btn sm" onClick={onClose} aria-label="Close backup"><Icon name="X" size={14} /></button>}>
      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => pickFile(e.target.files?.[0])} aria-label="Import file" />
      {notice && <p className={`small backup-notice${notice.ok ? "" : " error"}`} role="status" style={{ marginTop: 0 }}>{notice.text}</p>}
      {pending
        ? <>
            <p className="small" style={{ marginTop: 0 }}>
              Found <b>{pending.projects.length}</b> project{pending.projects.length === 1 ? "" : "s"} with <b>{pending.tasks.length}</b> task{pending.tasks.length === 1 ? "" : "s"}
              {" "}in a {pending.format} backup ({pending.projects.filter((p) => current.some((x) => x.id === p.id)).length} already here).
            </p>
            <ul className="tiny muted" style={{ margin: "0 0 10px", paddingLeft: 18 }}>
              <li><b>Merge</b> adds new projects and updates ones that are already here. Nothing else changes.</li>
              <li><b>Replace all</b> makes this file your whole project list. Projects not in it are removed and their tasks go to Trash.</li>
            </ul>
            {confirmReplace
              ? <div className="confirm-strip">
                  <span className="grow">Replace all {current.length} current projects? Export them first if you might want them back.</span>
                  <button className="btn" onClick={() => setConfirmReplace(false)} autoFocus>Back</button>
                  <button className="btn btn-danger" onClick={() => runImport("replace")}>Replace all</button>
                </div>
              : <div className="row">
                  <button className="btn btn-primary" onClick={() => runImport("merge")}>Merge</button>
                  <button className="btn btn-danger" onClick={() => setConfirmReplace(true)}>Replace all…</button>
                  <button className="btn btn-ghost" onClick={() => setPending(null)}>Cancel</button>
                </div>}
          </>
        : <div className="row">
            <button className={`btn${mode === "import" ? " btn-primary" : ""}`} onClick={() => fileRef.current?.click()} title="A CQ OS or Project Manager JSON backup">
              <Icon name="Upload" size={14} />Choose a file to import…
            </button>
            <button className="btn" onClick={runExport}><Icon name="Download" size={14} />Download all projects</button>
          </div>}
    </Panel>
  );
}
