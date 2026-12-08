import dashboardHtml from "./journal/dashboard.html?raw";

/**
 * Trading Journal shell.
 *
 * The dashboard is a fully self-contained single-file app
 * (inline CSS + JS) imported from arijithalder01/trading-dashboard.
 * It lives in src/journal/dashboard.html and is rendered in a
 * seamless full-viewport iframe so its scripts, styles and
 * localStorage persistence run exactly as originally authored.
 *
 * To change the dashboard itself, edit src/journal/dashboard.html.
 */
export default function App() {
  return (
    <iframe
      title="Trading Dashboard"
      srcDoc={dashboardHtml}
      className="fixed inset-0 h-full w-full border-0"
      style={{ background: "#0a0a0a" }}
    />
  );
}
