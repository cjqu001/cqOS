import { Link } from "react-router-dom";
import { Empty } from "../../components/ui";

export default function NotFound() {
  return <div className="page"><Empty>That page doesn’t exist. <Link to="/launcher">Go to the App Launcher</Link> or press <kbd>Ctrl</kbd> <kbd>K</kbd>.</Empty></div>;
}
