import { useSearchParams } from "react-router-dom";
import HomeDashboard from "./HomeDashboard";
import Launcher from "./Launcher";

/** One Apps page: the clean dashboard to open things, the Launcher's tools to manage them (?manage=1, or ?configure=<id>). */
export default function AppsPage() {
  const [params] = useSearchParams();
  return params.has("manage") || params.has("configure") ? <Launcher /> : <HomeDashboard />;
}
