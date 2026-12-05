// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from "@bevelo/react/progress";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { progressFixture } from "../../../../../e2e/conformance/fixtures/progress";
import "./styles.css";

const { upload, loading, files, disk } = progressFixture;

function Bar({
  label,
  ...props
}: React.ComponentProps<typeof Progress> & { label: string }) {
  return (
    <Progress className="gauge" {...props}>
      <ProgressLabel>{label}</ProgressLabel>
      <ProgressValue className="gauge-value" />
      <ProgressTrack className="gauge-track">
        <ProgressIndicator className="gauge-indicator" />
      </ProgressTrack>
    </Progress>
  );
}

function Fixture() {
  const [value, setValue] = React.useState(upload.value);
  return (
    <div className="fixture">
      <button>Before</button>
      <Bar label={upload.label} value={value} />
      <Bar label={loading.label} value={null} />
      <Bar
        label={files.label}
        value={files.value}
        max={files.max}
        getValueLabel={(current) => files.valueLabel(current)}
      />
      <Bar
        label={disk.label}
        value={disk.value}
        max={disk.max}
        format={disk.format}
      />
      <button
        onClick={() =>
          setValue((current) => Math.min(100, current + upload.step))
        }
      >
        Advance
      </button>
      <button onClick={() => setValue(upload.value)}>Restart</button>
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
