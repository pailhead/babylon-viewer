import { StrictMode } from "react";
import ReactDOM from "react-dom/client";
import * as Tooltip from "@radix-ui/react-tooltip";
import { App } from "./App";

// StrictMode double-invokes effects in dev (mount → cleanup → mount), so
// ViewportCanvas briefly creates two Babylon engines. EnvironmentController's
// load is now cancelable: the disposed engine's in-flight .env load is dropped
// instead of uploading into a torn-down context, so the surviving engine renders
// cleanly. Keeping StrictMode on guards against future cleanup regressions.
ReactDOM.createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Tooltip.Provider delayDuration={400} skipDelayDuration={300}>
      <App />
    </Tooltip.Provider>
  </StrictMode>
);
