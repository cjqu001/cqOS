import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Icon } from "./Icon";
import { useCollection } from "../core/store";
import { LIFECYCLE_LABELS, type Lifecycle, type Source } from "../core/types";
import { daysUntil, relativeLabel } from "../core/dates";

export function Panel(props: {
  title: ReactNode;
  icon?: string;
  prio?: number;
  actions?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  flush?: boolean;
  className?: string;
  style?: React.CSSProperties;
  id?: string;
  to?: string;
}) {
  const head = (
    <h2>
      {props.prio ? <span className="prio-tag" aria-label={`Priority ${props.prio}`}>{props.prio}</span> : props.icon ? <Icon name={props.icon} size={15} className="muted" /> : null}
      {props.title}
    </h2>
  );
  return (
    <section className={`panel ${props.className ?? ""}`} style={props.style} aria-labelledby={props.id} id={props.id}>
      <div className="panel-head">
        {props.to ? <Link to={props.to} style={{ color: "inherit" }}>{head}</Link> : head}
        {props.actions && <div className="panel-actions">{props.actions}</div>}
      </div>
      <div className={`panel-body ${props.flush ? "flush" : ""}`}>{props.children}</div>
      {props.footer && <div className="panel-foot"><span>{props.footer}</span></div>}
    </section>
  );
}

export function PageHead({ title, sub, icon, actions, children }: { title: string; sub?: ReactNode; icon?: string; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <h1 className="row">{icon && <Icon name={icon} size={20} className="muted" />}{title}</h1>
        {sub && <p className="sub">{sub}</p>}
      </div>
      {children}
      {actions && <div className="actions">{actions}</div>}
    </header>
  );
}

export function MockBanner({ children }: { children?: ReactNode }) {
  return (
    <div className="mock-banner" role="note">
      <Icon name="Info" size={14} />
      <span>{children ?? "Mock integration — showing synthetic demonstration data, not a live connection."}</span>
    </div>
  );
}

export function SourceBadge({ source }: { source: Source }) {
  if (source === "live") return <span className="badge green">Live</span>;
  if (source === "mock") return <span className="badge amber" title="Synthetic demonstration data">Mock</span>;
  return null;
}

export function LifecycleBadge({ lc }: { lc: Lifecycle }) {
  return (
    <span className="badge outline" title={LIFECYCLE_LABELS[lc]}>
      <i className={`lc-dot lc-${lc}`} />
      {LIFECYCLE_LABELS[lc]}
    </span>
  );
}

export function LifecycleLegend() {
  return (
    <div className="row wrap small" style={{ gap: 12 }}>
      {(Object.keys(LIFECYCLE_LABELS) as Lifecycle[]).map((lc) => (
        <span key={lc} className="row" style={{ gap: 5 }}><i className={`lc-dot lc-${lc}`} />{LIFECYCLE_LABELS[lc]}</span>
      ))}
    </div>
  );
}

export function DueBadge({ due }: { due?: string }) {
  if (!due) return null;
  const n = daysUntil(due);
  const cls = n < 0 ? "red" : n <= 1 ? "amber" : n <= 7 ? "blue" : "";
  return <span className={`badge ${cls}`} title={`Hard deadline ${due}`}><Icon name="Flag" size={10} />{relativeLabel(due)}</span>;
}

export function Bar({ value, color }: { value: number; color?: string }) {
  return <div className="bar" role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: color }} /></div>;
}

export function Ring({ value, size = 40, stroke = 4, color = "var(--accent)", label }: { value: number; size?: number; stroke?: number; color?: string; label?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} className="ring" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--bg-sunken)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, value))} strokeLinecap="round" />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", fontSize: size > 50 ? 13 : 10.5, fontWeight: 700 }} className="num">{label}</div>
    </div>
  );
}

export function Avatars({ ids, max = 4 }: { ids: string[]; max?: number }) {
  const [people] = useCollection("collaborators");
  const list = ids.map((id) => people.find((p) => p.id === id)).filter(Boolean).slice(0, max);
  if (!list.length) return null;
  return (
    <span className="avatars">
      {list.map((p) => <span key={p!.id} className="avatar" style={{ background: p!.color }} title={`${p!.name} — ${p!.role}`}>{p!.initials}</span>)}
      {ids.length > max && <span className="avatar" style={{ background: "var(--slate)" }}>+{ids.length - max}</span>}
    </span>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Kbd({ k }: { k: string }) {
  return <>{k.split(" ").map((x, i) => <kbd key={i} style={{ marginLeft: i ? 2 : 0 }}>{x}</kbd>)}</>;
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode; count?: number }[] }) {
  return (
    <div className="tabs" role="tablist">
      {items.map((it) => (
        <button key={it.id} role="tab" aria-selected={value === it.id} className="tab" onClick={() => onChange(it.id)}>
          {it.label}{it.count !== undefined && <span className="badge">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Seg<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode; icon?: string }[]; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {items.map((it) => (
        <button key={it.id} aria-pressed={value === it.id} onClick={() => onChange(it.id)}>
          {it.icon && <Icon name={it.icon} size={13} />}{it.label}
        </button>
      ))}
    </div>
  );
}
