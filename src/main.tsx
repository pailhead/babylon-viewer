import ReactDOM from "react-dom/client";
import { App } from "./App";

// No <React.StrictMode>: in dev it double-invokes effects (mount → cleanup →
// mount), which makes ViewportCanvas spin up two Babylon Engines on one canvas.
// Two engines sharing a single WebGL2 context corrupt each other's GL state —
// the .env cube upload aborts mid-flight, giving a garbage skybox and unlit
// model. A raw-WebGL canvas can't tolerate the double-mount, so we opt out here.
ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
