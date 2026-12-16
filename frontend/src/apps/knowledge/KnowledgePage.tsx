import { useLocation } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { apiBase } from "../../core/backend";
import { linkedApp } from "../../core/navLayout";
import { useCollection, useSettings } from "../../core/store";
import Knowledge from "./Knowledge";

/** Knowledge Base: the user's own reference site (its own nav, calculators included) shown inside CQ OS when the page is linked to an embeddable app, else the notes page. */
export default function KnowledgePage() {
  const [settings] = useSettings();
  const [apps] = useCollection("apps");
  const { pathname } = useLocation();
  const app = linkedApp("/knowledge", settings.pageLinks, apps);
  if (!app?.embed) return <Knowledge />;
  // /knowledge/<file> shows that page of the site, e.g. /knowledge/calculators.html.
  const sub = pathname.replace(/^\/knowledge\/?/, "");
  const src = `${apiBase()}/api/embed/${encodeURIComponent(app.id)}/${sub}`;
  return (
    <div className="page kb-embed">
      <div className="row" style={{ justifyContent: "flex-end", marginBottom: 8 }}>
        <a className="btn btn-sm" href={new URL(sub, app.url.endsWith("/") ? app.url : `${app.url}/`).href} target="_blank" rel="noreferrer">
          <Icon name="ExternalLink" size={13} />Open {app.name}
        </a>
      </div>
      <iframe key={src} src={src} title={app.name} className="kb-frame" />
    </div>
  );
}
