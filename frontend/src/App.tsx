import { Route, Routes } from "react-router-dom";
import { Shell } from "./components/Shell";
import { OSProvider } from "./core/os";
import Today from "./apps/today/Today";
import Launcher from "./apps/launcher/Launcher";
import { Habits, Finances } from "./apps/today/Habits";
import Inbox from "./apps/gtd/Inbox";
import Tasks from "./apps/gtd/Tasks";
import Review from "./apps/gtd/Review";
import Projects from "./apps/projects/Projects";
import ProjectDetail from "./apps/projects/ProjectDetail";
import Calendar from "./apps/comms/Calendar";
import EmailView from "./apps/comms/Email";
import Knowledge from "./apps/knowledge/Knowledge";
import Research from "./apps/research/Research";
import Zotero from "./apps/research/Zotero";
import Writing from "./apps/writing/Writing";
import Files from "./apps/files/Files";
import { Media, GitHub, Blog } from "./apps/media/Media";
import VoicePage from "./apps/system/Voice";
import EcosystemMap from "./apps/system/EcosystemMap";
import Architecture from "./apps/system/Architecture";
import Infrastructure from "./apps/system/Infrastructure";
import Roadmap from "./apps/system/Roadmap";
import SettingsPage from "./apps/system/Settings";
import NotFound from "./apps/system/NotFound";

export default function App() {
  return (
    <OSProvider>
      <Shell>
        <Routes>
          <Route path="/" element={<Today />} />
          <Route path="/launcher" element={<Launcher />} />
          <Route path="/habits" element={<Habits />} />
          <Route path="/finances" element={<Finances />} />
          <Route path="/inbox" element={<Inbox />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/review" element={<Review />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:id" element={<ProjectDetail />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/email" element={<EmailView />} />
          <Route path="/knowledge" element={<Knowledge />} />
          <Route path="/research" element={<Research />} />
          <Route path="/zotero" element={<Zotero />} />
          <Route path="/writing" element={<Writing />} />
          <Route path="/writing/:id" element={<Writing />} />
          <Route path="/files" element={<Files />} />
          <Route path="/media" element={<Media />} />
          <Route path="/github" element={<GitHub />} />
          <Route path="/blog" element={<Blog />} />
          <Route path="/voice" element={<VoicePage />} />
          <Route path="/map" element={<EcosystemMap />} />
          <Route path="/architecture" element={<Architecture />} />
          <Route path="/infra" element={<Infrastructure />} />
          <Route path="/roadmap" element={<Roadmap />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Shell>
    </OSProvider>
  );
}
