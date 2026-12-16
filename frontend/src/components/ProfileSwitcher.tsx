import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "./Icon";
import { store, useCollection, useSettings } from "../core/store";
import { OWNER_ID, newProfileId, switchProfile, type Profile } from "../core/profiles";

/** "CQ" -> "CQ", "Tiffany Quinones" -> "TQ", "Tiffany" -> "T". */
export function initials(p?: Pick<Profile, "name">): string {
  const words = (p?.name ?? "?").trim().split(/\s+/);
  if (words.length === 1 && words[0].length <= 3) return words[0].toUpperCase();
  return words.map((w) => w[0]).join("").slice(0, 2).toUpperCase();
}

/** Top-bar avatar: shows whose CQ OS this is and switches person (no login; reloads the page). */
export function ProfileSwitcher() {
  const [profiles] = useCollection("profiles");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const me = profiles.find((p) => p.id === store.profile) ?? { id: store.profile, name: store.profile };
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div className="profile-switch" ref={ref}>
      <button className="profile-avatar" style={{ background: me.color ?? "var(--accent)" }} aria-haspopup="menu" aria-expanded={open}
        onClick={() => setOpen((v) => !v)} title={`${me.name}'s CQ OS · switch person`} aria-label={`Profile: ${me.name}. Switch person`}>
        {initials(me)}
      </button>
      {open && (
        <div className="card-menu profile-menu" role="menu">
          <div className="tiny muted profile-menu-head">Whose CQ OS?</div>
          {profiles.map((p) => (
            <button key={p.id} role="menuitemradio" aria-checked={p.id === me.id} onClick={() => (p.id === me.id ? setOpen(false) : switchProfile(p.id))}>
              <span className="profile-dot" style={{ background: p.color ?? "var(--accent)" }}>{initials(p)}</span>
              <span className="grow">{p.name}</span>
              {p.id === me.id && <Icon name="Check" size={14} />}
            </button>
          ))}
          <div className="card-menu-sep" />
          <Link role="menuitem" to="/settings?tab=general#profiles" onClick={() => setOpen(false)}><Icon name="Users" size={14} />Manage profiles…</Link>
        </div>
      )}
    </div>
  );
}

const COLORS = ["#0f766e", "#be185d", "#7c3aed", "#c2410c", "#1d4ed8", "#15803d"];

/** Settings → General: people, and which Chrome profiles feed this person's Reading List. */
export function ProfilesSettings() {
  const [profiles, setProfiles] = useCollection("profiles");
  const [settings, setSettings] = useSettings();
  const [meta] = useCollection("readingMeta");
  const [name, setName] = useState("");
  const me = store.profile;
  const add = () => {
    const n = name.trim();
    if (!n) return;
    const id = newProfileId(n, profiles.map((p) => p.id));
    setProfiles((ps) => [...ps, { id, name: n, habitProfile: id, color: COLORS[ps.length % COLORS.length] }]);
    setName("");
  };
  const rename = (id: string, n: string) => setProfiles((ps) => ps.map((p) => (p.id === id ? { ...p, name: n } : p)));
  const chromeProfiles = meta.profiles?.map((p) => p.name) ?? [];
  const chosen = settings.readingChromeProfiles ?? (me === OWNER_ID ? chromeProfiles : []);
  const toggleChrome = (n: string) => setSettings({ readingChromeProfiles: chosen.includes(n) ? chosen.filter((x) => x !== n) : [...chosen, n] });
  return (
    <section className="panel" id="profiles" style={{ padding: 14 }}>
      <h3 style={{ margin: "0 0 4px" }}>Profiles</h3>
      <p className="tiny muted" style={{ margin: "0 0 10px" }}>
        Each person has their own tasks, projects, habits, books, reading list, settings and sidebar. The App Launcher's apps are shared.
        No password: switch with the avatar at the top right. This browser remembers who was last using it.
      </p>
      <ul className="profile-list">
        {profiles.map((p) => (
          <li key={p.id} className="row">
            <span className="profile-dot" style={{ background: p.color ?? "var(--accent)" }}>{initials(p)}</span>
            <input className="input" style={{ maxWidth: 220 }} value={p.name} onChange={(e) => rename(p.id, e.target.value)} aria-label={`Name of profile ${p.id}`} />
            <span className="tiny muted grow">Habit Tracker profile: {p.habitProfile ?? p.id}</span>
            {p.id === me ? <span className="badge green">You're here</span> : <button className="btn btn-sm" onClick={() => switchProfile(p.id)}>Switch to {p.name}</button>}
          </li>
        ))}
      </ul>
      <div className="row" style={{ marginTop: 8 }}>
        <input className="input" style={{ maxWidth: 220 }} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" aria-label="New profile name"
          onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
        <button className="btn" disabled={!name.trim()} onClick={add}><Icon name="Plus" size={14} />Add person</button>
      </div>
      <h4 style={{ margin: "14px 0 4px" }}>Reading List sources for {profiles.find((p) => p.id === me)?.name ?? me}</h4>
      <p className="tiny muted" style={{ margin: "0 0 6px" }}>Only links saved in these Chrome profiles are imported into this person's Reading List, so two people's links don't mix.</p>
      {chromeProfiles.length
        ? <div className="row wrap" style={{ gap: 14 }}>{chromeProfiles.map((n) => (
            <label key={n} className="check"><input type="checkbox" checked={chosen.includes(n)} onChange={() => toggleChrome(n)} />{n}</label>
          ))}</div>
        : <p className="tiny muted" style={{ margin: 0 }}>No Chrome profiles seen yet. Open the Reading List and press <i>Import from Chrome</i> once.</p>}
    </section>
  );
}
