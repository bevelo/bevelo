#!/usr/bin/env node
// Generate the composition surface for a component: `XRoot` plus one part
// component per `data-part` the component renders.
//
// Why generate. The React wrapper for a plain component is three lines because
// the adapter does everything. A *composable* wrapper needs one exported component
// per part, and hand-writing eleven of them for a carousel is eleven chances to
// mistype a name that the core already spells. The parts are a fact about the
// component — its `data-part` attributes — so they are read from the source.
//
// What this writes, for a component with parts track/bar/value/label:
//
//   export const { track: ProgressTrack, bar: ProgressBar, ... } = createParts({...})
//   export const ProgressRoot = ...presentIn(handle)...
//
// It writes a whole file, so it refuses to touch one that has been hand-written
// (the marker is `@generated`): the composition surface follows the component, and
// a component that needs a different shape gets its file removed from the list
// below rather than edited.
//
// Usage: node scripts/generate-parts.mjs [--check]
// `--check` is what `pnpm check:parts` runs: it fails when a generated surface is
// stale, so a component whose parts changed cannot leave the React surface behind.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const components = join(root, "packages/core/src/components");
const react = join(root, "packages/react/src");

/**
 * Components whose composition surface is generated.
 *
 * A component is listed once its parts are stable and it has no content slot on
 * the root: a root slot is what `presentIn` cannot stand in for, because the
 * host's JSX would need the element the instance created.
 */
const TARGETS = {
  "autocomplete": { component: "autocomplete", title: "Autocomplete" },
  "breadcrumb": { component: "breadcrumb", title: "Breadcrumb" },
  "calendar": { component: "calendar", title: "Calendar" },
  "carousel": { component: "carousel", title: "Carousel" },
  "image-cropper": { component: "imageCropper", title: "ImageCropper" },
  "image": { component: "image", title: "Image" },
  "listbox": { component: "listbox", title: "Listbox" },
  "loader": { component: "loader", title: "Loader" },
  "meter": { component: "meter", title: "Meter" },
  "number-input": { component: "numberInput", title: "NumberInput" },
  "otp-input": { component: "otpInput", title: "OtpInput" },
  "pagination": { component: "pagination", title: "Pagination" },
  "password-input": { component: "passwordInput", title: "PasswordInput" },
  "progress": { component: "progress", title: "Progress" },
  "rating": { component: "rating", title: "Rating" },
  "scroll-area": { component: "scrollArea", title: "ScrollArea" },
  "skeleton": { component: "skeleton", title: "Skeleton" },
  "steps": { component: "steps", title: "Steps" },
  "timeline": { component: "timeline", title: "Timeline" },
  "toolbar": { component: "toolbar", title: "Toolbar" },
  "tree": { component: "tree", title: "Tree" },
  "waterfall-chart": { component: "waterfallChart", title: "WaterfallChart" },
  "waterfall": { component: "waterfall", title: "Waterfall" },
};

/** The `data-part` names a component renders, in source order, de-duplicated. */
function partNames(component) {
  const source = readFileSync(join(components, component + ".ts"), "utf8");
  const names = [];
  for (const match of source.matchAll(/"data-part":\s*"([^"]+)"/gu)) {
    const name = match[1];
    // Two names a part cannot take. "root" is the element the composition root
    // already renders — exporting `XRoot` twice is a redeclaration. A part named
    // after its own component ("skeleton" in skeleton) would produce
    // `SkeletonSkeleton`, which is the component's own element and already
    // reachable as the whole component.
    if (name === "root" || name === component) {
      continue;
    }
    if (!names.includes(name)) {
      names.push(name);
    }
  }
  return names;
}

/** `track` -> `Track`, `area-canvas` -> `AreaCanvas`. */
function pascal(name) {
  return name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

function fileFor({ component, title }, file) {
  // The component file is kebab-case; the core export is camelCase.
  const parts = partNames(file);
  if (parts.length === 0) {
    return undefined;
  }
  // A part name is a component's own string: "caps-lock" is a valid attribute
  // value and not a valid identifier, so it is quoted.
  const key = (name) => (/^[A-Za-z_$][\w$]*$/u.test(name) ? name : JSON.stringify(name));
  const destructured = parts
    .map((name) => "  " + key(name) + ": " + title + pascal(name) + ",")
    .join("\n");
  const renderers = parts
    .map((name) => "  " + key(name) + ": (props, { tag }) => createElement(tag, props, props.children as ReactNode),")
    .join("\n");
  const docs = parts
    .map((name) => "/** The `" + name + "` part. */")
    .join("\n");

  return `// @generated by scripts/generate-parts.mjs — edit the component or the generator, not this file.
//
// The composition surface for \`${title}\`: a root that publishes the instance and one
// component per \`data-part\` the component renders. A host that wants the kit's whole
// element uses \`${title}\` from its wrapper; this file is for the host that places the
// pieces itself.
//
// Every part is the tag the component chose, read from the description, so this file
// never hard-codes markup the component owns.
//
// @experimental — the composition surface follows the component; it becomes @stable
// when the component does.

import { ${component} } from "@ui-kit/core";
import { createElement } from "react";
import type { ReactNode } from "react";
import { createParts, presentIn, usePrimitive } from "./primitive";

/** Props for the composition root: the whole component's props, plus children. */
export interface ${title}RootProps {
  readonly [prop: string]: unknown;
  readonly children?: ReactNode;
}

/**
 * The composition root: it creates the instance, publishes it to the parts below,
 * and renders nothing of its own.
 */
export const ${title}Root = Object.assign(
  function ${title}Root(props: ${title}RootProps): ReactNode {
    const { children, ...options } = props;
    const handle = usePrimitive(${component}, options as never);
    const Provider = presentIn(handle);
    return createElement(Provider, null, children);
  },
  { displayName: "${title}Root" },
);

const parts = createParts({
${renderers}
});

export const {
${destructured}
} = parts;

${docs}
`;
}

const check = process.argv.includes("--check");
let written = 0;
let stale = 0;

for (const [file, target] of Object.entries(TARGETS)) {
  const source = fileFor(target, file);
  if (source === undefined) {
    console.error("parts: " + file + " renders no data-part; remove it from TARGETS");
    process.exitCode = 1;
    continue;
  }
  const path = join(react, file + "-parts.tsx");
  const current = existsSync(path) ? readFileSync(path, "utf8") : undefined;
  if (current === source) {
    continue;
  }
  if (current !== undefined && !current.startsWith("// @generated")) {
    console.error("parts: " + path + " is not generated; refusing to overwrite");
    process.exitCode = 1;
    continue;
  }
  stale += 1;
  if (check) {
    console.error("parts: " + file + "-parts.tsx is stale");
    continue;
  }
  writeFileSync(path, source);
  written += 1;
}

if (check) {
  if (stale === 0) {
    console.log("parts: " + String(Object.keys(TARGETS).length) + " generated surfaces are current");
  } else {
    process.exitCode = 1;
  }
} else {
  console.log("parts: wrote " + String(written) + " file(s), " + String(Object.keys(TARGETS).length) + " targets");
}
