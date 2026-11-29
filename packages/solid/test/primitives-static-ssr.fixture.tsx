// The server-render fixture for primitives-static-markup.test.tsx.
//
// It is loaded through a Vite server that compiles JSX with `generate: "ssr"`
// (the suite's own transform is the DOM one, because the rest of the suite
// renders into jsdom), so this file must not be collected as a test — the
// package's test glob is `test/**/*.test.tsx`.
//
// The wrappers are the real ones under ../src: this file only builds the trees
// and asks Solid's server renderer for the markup.

import { renderToString } from "solid-js/web";
import { Kbd } from "../src/kbd";
import { Label } from "../src/label";
import { Meter } from "../src/meter";
import { Progress } from "../src/progress";
import { Separator } from "../src/separator";
import { Skeleton } from "../src/skeleton";

export function renderKbd(): string {
  return renderToString(() => <Kbd keys={["Ctrl", "K"]} label="Control K" />);
}

export function renderKbdSingle(): string {
  return renderToString(() => <Kbd label="Esc" />);
}

export function renderLabel(): string {
  return renderToString(() => <Label label="Email" for="email" required />);
}

export function renderSeparator(): string {
  return renderToString(() => <Separator decorative label="ignored" />);
}

export function renderSkeleton(): string {
  return renderToString(() => <Skeleton lines={3} width="80%" />);
}

export function renderMeter(): string {
  return renderToString(() => <Meter value={75} low={20} high={80} showLabel />);
}

export function renderProgress(): string {
  return renderToString(() => <Progress value={40} showValue />);
}
