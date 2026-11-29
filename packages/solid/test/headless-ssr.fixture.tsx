// The server-render fixture for headless-primitive.test.tsx.
//
// It is loaded through a Vite server that compiles JSX with `generate: "ssr"`
// (the test suite's own transform is the DOM one, because the rest of the suite
// renders into jsdom), so this file must not be collected as a test — the
// package's test glob is `test/**/*.test.tsx`.
//
// The adapter itself is the real one under ../src/headless: this file only
// builds the tree and asks Solid's server renderer for the markup.

import { renderToString } from "solid-js/web";
import { buttonPrimitive, switchPrimitive } from "@ui-kit/core";
import { createParts } from "../src/headless";

const Button = createParts(buttonPrimitive, { root: "button" });
const Switch = createParts(switchPrimitive, { root: "button", thumb: "span" });

export function renderButton(): string {
  return renderToString(() => <Button.Root onClick={() => undefined}>Save</Button.Root>);
}

export function renderSwitch(): string {
  return renderToString(() => (
    <Switch.Root defaultChecked>
      <Switch.Thumb />
    </Switch.Root>
  ));
}

export function renderPortalledSwitch(): string {
  return renderToString(() => (
    <Switch.Root defaultChecked>
      <Switch.Thumb portal />
    </Switch.Root>
  ));
}
