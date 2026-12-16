import React from "react";
import ReactDOM from "react-dom/client";
import { HashRouter } from "react-router-dom";
import App from "./App";
import { startSync } from "./core/backend";
import "./styles/global.css";
import "./styles/tasks.css";
import "./styles/mobile.css";

startSync();

// Keeps the app itself on the device, so it opens while the computer is asleep or out of reach.
// Browsers allow this only over HTTPS (or localhost); skipped in development and the public demo.
if (import.meta.env.PROD && !__CQ_DEMO__ && "serviceWorker" in navigator) void navigator.serviceWorker.register("./sw.js").catch(() => undefined);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {/* HashRouter: works on GitHub Pages, file://, NAS sub-paths — no server rewrites needed */}
    <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <App />
    </HashRouter>
  </React.StrictMode>,
);
