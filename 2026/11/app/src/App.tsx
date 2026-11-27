import Dashboard from "./Dashboard";

export default function App() {
  const isPoster =
    window.location.pathname === "/poster" || window.location.pathname.endsWith("/poster/");
  // <main>, not <div>: axe's `region` rule requires every piece of page content to sit inside a
  // landmark, and the tour audit caught six nodes (the chip bar, the scope line, the panel
  // notes) outside one. A <section> only becomes a landmark when it carries an accessible name,
  // so the panels do not qualify and the wrapper has to.
  return (
    <main class={isPoster ? "poster" : "live"}>
      <Dashboard poster={isPoster} />
    </main>
  );
}
