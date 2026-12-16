import { Navigate, Route, Routes } from "react-router-dom";
import { Shell } from "./components/Shell";
import { OSProvider } from "./core/os";
import Today from "./apps/today/Today";
import AppsPage from "./apps/launcher/AppsPage";
import { Habits, Finances } from "./apps/today/Habits";
import Inbox from "./apps/gtd/Inbox";
import Tasks from "./apps/gtd/Tasks";
import Review from "./apps/gtd/Review";
import Projects from "./apps/projects/Projects";
import ProjectDetail from "./apps/projects/ProjectDetail";
import Calendar from "./apps/comms/Calendar";
import EmailView from "./apps/comms/Email";
import KnowledgePage from "./apps/knowledge/KnowledgePage";
import Research from "./apps/research/Research";
import Zotero from "./apps/research/Zotero";
import Writing from "./apps/writing/Writing";
import Files from "./apps/files/Files";
import ReadingList from "./apps/reading/ReadingList";
import Books from "./apps/books/Books";
import { Media, GitHub } from "./apps/media/Media";
import VoicePage from "./apps/system/Voice";
import EcosystemMap from "./apps/system/EcosystemMap";
import Architecture from "./apps/system/Architecture";
import Infrastructure from "./apps/system/Infrastructure";
import SettingsPage from "./apps/system/Settings";
import NotFound from "./apps/system/NotFound";

export default function App() {
  return (
    <OSProvider>
      <Shell>
        <Routes>
          <Route path="/" element={<Navigate to="/launcher" replace />} />
          <Route path="/today" element={<Today />} />
          <Route path="/launcher" element={<AppsPage />} />
          <Route path="/home" element={<Navigate to="/launcher" replace />} />
          <Route path="/habits" element={<Habits />} />
          <Route path="/finances" element={<Finances />} />
          <Route path="/inbox" element={<Inbox />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/review" element={<Review />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:id" element={<ProjectDetail />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/block-schedule" element={<Navigate to="/calendar" replace />} />
          <Route path="/email" element={<EmailView />} />
          <Route path="/knowledge" element={<KnowledgePage />} />
          <Route path="/knowledge/*" element={<KnowledgePage />} />
          <Route path="/research" element={<Research />} />
          <Route path="/zotero" element={<Zotero />} />
          <Route path="/writing" element={<Writing />} />
          <Route path="/writing/:id" element={<Writing />} />
          <Route path="/reading" element={<ReadingList />} />
          <Route path="/books" element={<Books />} />
          <Route path="/files" element={<Files />} />
          <Route path="/media" element={<Media />} />
          <Route path="/github" element={<GitHub />} />
          {/* Blog and System Map pages were removed; the blog is a link on the App Launcher. */}
          <Route path="/blog" element={<Navigate to="/launcher" replace />} />
          <Route path="/voice" element={<VoicePage />} />
          <Route path="/system" element={<Navigate to="/launcher" replace />} />
          <Route path="/map" element={<EcosystemMap />} />
          <Route path="/architecture" element={<Architecture />} />
          <Route path="/infra" element={<Infrastructure />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Shell>
    </OSProvider>
  );
}
