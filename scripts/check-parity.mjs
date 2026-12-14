#!/usr/bin/env node
// The parity gate: every component the kit ships must be reachable from every
// surface that claims to cover it.
//
// Why this exists. The a11y and SSR gates read the *examples*, not the
// components — that is the only way to mount real markup — so a component with
// no example is a component neither gate ever looks at, and `pnpm verify` would
// stay green while it went unchecked.
//
// This gate makes the primitive directory the definition of "covered". For every primitive in
// `packages/core/src/primitives` it asserts the surfaces agree:
//
//   core        packages/core/src/primitives/<name>.ts        (the definition)
//   react       packages/react/src/<name>.tsx                 (the host wrapper)
//   example     examples/src/components/<name>.tsx            (the gates' input)
//
// A component may opt out of the React wrapper or the example — an internal
// engine has no host surface — but only by being listed in `INTERNAL` below with
// the reason. An opt-out is a decision someone wrote down; a missing file is an
// oversight, and this gate exists to tell the two apart.
//
// Run as part of `pnpm verify`: `pnpm check:parity`.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");

/**
 * Components that legitimately have no example, each with why.
 *
 * An entry here means "this cannot be shown as a standalone demo", not "nobody
 * wrote one yet". `attached-tabs` needs host markup that already exists;
 * `sortable-engine` is the machine `sortable` is built on, so `sortable`'s own
 * demo is the one that exercises it; `direction` is a provider whose only
 * visible effect is on its descendants.
 */
const INTERNAL = new Map([
  ["attached-tabs", "a behaviour for markup the host already wrote; there is no element to demo"],
  ["carousel-scroll", "the primitive React's `Carousel` is built on; `carousel`'s demo mounts it"],
  ["rating-radios", "the primitive React's `Rating` is built on; `rating`'s demo mounts it"],
  ["image-cropper-box", "the crop-rectangle primitive React's `ImageCropper` is built on; `image-cropper`'s demo mounts it"],
  ["otp-field", "the primitive React's `OTPInput` is built on; `otp-input`'s demo mounts it"],
  ["toast-region", "the primitive React's `ToastRegion` is built on; the React toast examples mount it"],
  ["scroll-area-view", "the primitive React's `ScrollArea` is built on; `scroll-area`'s demo mounts it"],
  ["file-field", "the primitive React's composed `FileInput` is built on; `file-input`'s demo mounts it"],
  ["password-field", "the primitive React's composed `PasswordInput` is built on; `password-input`'s demo mounts it"],
  ["sortable-engine", "the interaction machine under `sortable`; `sortable`'s demo mounts it"],
  ["sortable-strict", "the composition `Sortable` is built from; `sortable`'s demo mounts it"],
  ["sortable-board-strict", "the multi-container composition exported beside `Sortable`; the board demo mounts it"],
]);

/**
 * Components with no React wrapper, each with why.
 *
 * `attached-tabs` attaches to markup a host wrote in any framework, so a React
 * wrapper would be a second contract over the same function.
 */
const NO_WRAPPER = new Map([
  ["attached-tabs", "an attaching behaviour: the host calls attach() itself, in any framework"],
]);

/** The React wrappers whose names differ from the core component's. */
const WRAPPER_ALIASES = new Map([
  ["carousel-scroll", "carousel"],
  ["rating-radios", "rating"],
  ["image-cropper-box", "image-cropper"],
  ["otp-field", "otp-input"],
  ["scroll-area-view", "scroll-area"],
  ["file-field", "file-input"],
  ["password-field", "password-input"],
  ["switch-control", "switch"],
  ["toast-region", "toast"],
  ["sortable-strict", "sortable-root"],
  ["sortable-board-strict", "sortable-board"],
]);

/** The core definitions: every primitive the primitives directory declares. */
function coreComponents() {
  const dir = join(root, "packages/core/src/primitives");
  const names = new Set();
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".ts") || file.endsWith(".test.ts")) continue;
    const source = readFileSync(join(dir, file), "utf8");
    for (const match of source.matchAll(/export const ([a-z][A-Za-z0-9]*)Primitive\s*=\s*(?:\/\*\s*@__PURE__\s*\*\/\s*)?definePrimitive/gu)) {
      // camelCase factory name to the component's kebab-case: alertDialog → alert-dialog.
      names.add(match[1].replace(/([a-z0-9])([A-Z])/gu, "$1-$2").toLowerCase());
    }
  }
  return [...names].sort();
}

/** The React wrapper file for a component, honouring the two naming rules. */
function wrapperPath(name) {
  const aliased = WRAPPER_ALIASES.get(name) ?? name;
  return "packages/react/src/" + aliased + ".tsx";
}

const components = coreComponents();
const problems = [];
let checked = 0;
let internal = 0;

for (const name of components) {
  const wrapper = wrapperPath(name);
  const example = "examples/src/components/" + name + ".tsx";
  const declared = INTERNAL.get(name);
  const noWrapper = NO_WRAPPER.get(name);
  const hasWrapper = existsSync(join(root, wrapper));
  const hasExample = existsSync(join(root, example));

  if (!hasWrapper && noWrapper === undefined) {
    problems.push({
      code: "no-react-wrapper",
      message:
        name +
        ": packages/core has it but " + wrapper + " does not. " +
        "Add the wrapper, or list it in NO_WRAPPER with the reason.",
    });
  }

  if (hasWrapper && noWrapper !== undefined) {
    problems.push({
      code: "stale-no-wrapper",
      message: name + ": listed in NO_WRAPPER but " + wrapper + " exists — remove the entry",
    });
  }

  if (!hasExample && declared === undefined) {
    problems.push({
      code: "no-example",
      message:
        name +
        ": nothing mounts it, so check:a11y and check:ssr never see it. " +
        "Add examples/src/components/" + name + ".tsx, or list it in INTERNAL with the reason.",
    });
  }

  if (declared !== undefined && hasExample) {
    problems.push({
      code: "stale-internal",
      message: name + ": listed in INTERNAL but " + example + " exists — remove the entry",
    });
  }

  if (declared !== undefined) {
    internal += 1;
  }
  checked += 1;
}

if (checked === 0) {
  console.log("parity: no components found — the component directory did not load");
  process.exit(1);
}

if (problems.length > 0) {
  console.log(
    "parity: " + String(problems.length) + " problem(s) across " + String(checked) + " components\n",
  );
  for (const problem of problems) {
    console.log("  - [" + problem.code + "] " + problem.message);
  }
  process.exit(1);
}

console.log(
  "parity: " + String(checked) + " components, each with a wrapper and a mount point" +
    " (" + String(internal) + " declared internal)",
);
