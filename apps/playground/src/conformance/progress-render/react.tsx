// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
  ProgressValue,
} from "@bevelo/react/progress";
import * as React from "react";
import { createRoot } from "react-dom/client";
import "../progress/styles.css";

// Parts rendered as other elements, and with functions of their state.
function Fixture() {
  const [value, setValue] = React.useState(40);
  return (
    <div className="fixture">
      <button>Before</button>
      <Progress
        value={value}
        aria-label="Export"
        render={<section />}
        className={(state) => `gauge is-${state.status}`}
      >
        <ProgressValue>{(state) => `${state.percent}% done`}</ProgressValue>
        <ProgressTrack className="gauge-track">
          <ProgressIndicator className="gauge-indicator" />
        </ProgressTrack>
      </Progress>
      <button onClick={() => setValue(100)}>Finish</button>
      <button>After</button>
      <output role="status" aria-label="Last action" />
    </div>
  );
}

function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>,
  );
}

export { mount };
