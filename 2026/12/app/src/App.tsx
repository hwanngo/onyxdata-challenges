import Dashboard from "./Dashboard";

export default function App() {
  const poster = /\/poster\/?$/.test(window.location.pathname);
  return <div class={poster ? "poster" : "live"}><Dashboard poster={poster} /></div>;
}
