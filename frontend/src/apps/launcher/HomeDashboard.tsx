import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Empty } from "../../components/ui";
import { checkAppHealth, useBackend } from "../../core/backend";
import { useCollection, useSettings } from "../../core/store";
import { deviceUrl, opensInNewTab } from "../../core/navLayout";
import { dashboardSections, hostLabel, isWebUrl } from "./dashboard";

type Health = "up" | "down" | "unknown";

/** The App Launcher: every service in the app registry as one compact tile, grouped, with live status. Edit opens the management view. */
export default function HomeDashboard() {
  const [apps] = useCollection("apps");
  const [categories] = useCollection("categories");
  const backend = useBackend();
  const [settings] = useSettings();
  const newTab = (a: { openIn: "same" | "new" }) => opensInNewTab(a, settings.honorSameTab);
  const [query, setQuery] = useState("");
  const [health, setHealth] = useState<Record<string, Health>>({});
  const sections = dashboardSections(apps, categories, query);

  useEffect(() => {
    if (!backend.ok) return;
    apps.filter((a) => a.healthCheck && isWebUrl(a.url)).forEach((a) => {
      void checkAppHealth(a.url).then((s) => setHealth((h) => ({ ...h, [a.id]: s })));
    });
  }, [backend.ok, apps]);

  const first = sections[0]?.apps[0];

  return (
    <div className="page hdash">
      <header className="hdash-head">
        <h1>App Launcher</h1>
        <input className="hdash-search" type="search" placeholder="Filter…" aria-label="Filter services" value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && first) window.open(deviceUrl(first.url), newTab(first) ? "_blank" : "_self", "noopener");
            if (e.key === "Escape") setQuery("");
          }} />
        <Link to="/launcher?manage=1" className="hdash-edit" title="Add, edit, reorder or import apps"><Icon name="Pencil" size={13} />Edit</Link>
      </header>

      {sections.length
        ? sections.map((s) => (
          <section key={s.id} className="hdash-section" aria-label={s.name}>
            <h2>{s.name}</h2>
            <div className="hdash-grid">
              {s.apps.map((a) => {
                const h = health[a.id];
                return (
                  <a key={a.id} className="hdash-tile" href={deviceUrl(a.url)} title={a.description || a.name}
                    {...(newTab(a) ? { target: "_blank", rel: "noreferrer" } : {})}>
                    <span className="hdash-icon"><Icon name={a.icon} size={18} /></span>
                    <span className="hdash-text">
                      <span className="hdash-name">{a.name}</span>
                      <span className="hdash-host">{hostLabel(a.url)}</span>
                    </span>
                    {a.healthCheck && h && h !== "unknown" && <i className={`hdash-dot ${h}`} aria-label={h === "up" ? "Up" : "Down"} title={h === "up" ? "Up" : "Not responding"} />}
                  </a>
                );
              })}
            </div>
          </section>
        ))
        : <Empty>{query ? `Nothing matches “${query}”.` : "No apps with a link yet. Add them with Edit."}</Empty>}
    </div>
  );
}
