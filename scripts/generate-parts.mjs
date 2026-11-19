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
  "alert": { component: "alert", title: "Alert" },
  "autocomplete": { component: "autocomplete", title: "Autocomplete" },
  "breadcrumb": { component: "breadcrumb", title: "Breadcrumb" },
  "calendar": { component: "calendar", title: "Calendar" },
  "card": { component: "card", title: "Card" },
  "carousel": { component: "carousel", title: "Carousel" },
  "checkbox": { component: "checkbox", title: "Checkbox" },
  "date-picker": { component: "datePicker", title: "DatePicker" },
  "empty-state": { component: "emptyState", title: "EmptyState" },
  "error-state": { component: "errorState", title: "ErrorState" },
  "image-cropper": { component: "imageCropper", title: "ImageCropper" },
  "image": { component: "image", title: "Image" },
  "input-group": { component: "inputGroup", title: "InputGroup" },
  "input": { component: "input", title: "Input" },
  "item": { component: "item", title: "Item" },
  "kbd": { component: "kbd", title: "Kbd" },
  "listbox": { component: "listbox", title: "Listbox" },
  "loader": { component: "loader", title: "Loader" },
  "meter": { component: "meter", title: "Meter" },
  "native-select": { component: "nativeSelect", title: "NativeSelect" },
  "number-input": { component: "numberInput", title: "NumberInput" },
  "otp-input": { component: "otpInput", title: "OtpInput" },
  "pagination": { component: "pagination", title: "Pagination" },
  "password-input": { component: "passwordInput", title: "PasswordInput" },
  "progress": { component: "progress", title: "Progress" },
  "rating": { component: "rating", title: "Rating" },
  "scroll-area": { component: "scrollArea", title: "ScrollArea" },
  "skeleton": { component: "skeleton", title: "Skeleton" },
  "sortable": { component: "sortable", title: "Sortable" },
  "spinner": { component: "spinner", title: "Spinner" },
  "steps": { component: "steps", title: "Steps" },
  "switch": { component: "switchControl", title: "Switch" },
  "aspect-ratio": { component: "aspectRatioBox", title: "AspectRatio" },
  "alert-dialog": { component: "alertDialog", title: "AlertDialog" },
  "context-menu": { component: "contextMenu", title: "ContextMenu" },
  "drawer": { component: "drawer", title: "Drawer" },
  "mention-menu": { component: "mentionMenu", title: "MentionMenu" },
  "navigation-menu": { component: "navigationMenu", title: "NavigationMenu" },
  "sheet": { component: "sheet", title: "Sheet" },
  "toast": { component: "toast", title: "Toast" },
  "accordion": { component: "accordion", title: "Accordion" },
  "checkbox-group": { component: "checkboxGroup", title: "CheckboxGroup" },
  "collapsible": { component: "collapsible", title: "Collapsible" },
  "date-input": { component: "dateInput", title: "DateInput" },
  "direction": { component: "direction", title: "Direction" },
  "file-input": { component: "fileInput", title: "FileInput" },
  "menubar": { component: "menubar", title: "Menubar" },
  "radio": { component: "radio", title: "Radio" },
  "resizable": { component: "resizable", title: "Resizable" },
  "segmented-control": { component: "segmentedControl", title: "SegmentedControl" },
  "separator": { component: "separator", title: "Separator" },
  "sidebar": { component: "sidebar", title: "Sidebar" },
  "time-input": { component: "timeInput", title: "TimeInput" },
  "toggle-group": { component: "toggleGroup", title: "ToggleGroup" },
  "toggle": { component: "toggle", title: "Toggle" },
  "token-input": { component: "tokenInput", title: "TokenInput" },
  "table": { component: "table", title: "Table" },
  "tree-grid": { component: "treeGrid", title: "TreeGrid" },
  "select": { component: "select", title: "Select" },
  "combobox": { component: "combobox", title: "Combobox" },
  "command": { component: "command", title: "Command" },
  "dialog": { component: "dialog", title: "Dialog" },
  "menu": { component: "menu", title: "Menu" },
  "textarea": { component: "textarea", title: "Textarea" },
  "timeline": { component: "timeline", title: "Timeline" },
  "toolbar": { component: "toolbar", title: "Toolbar" },
  "tree": { component: "tree", title: "Tree" },
  "virtual-list": { component: "virtualList", title: "VirtualList" },
  "waterfall-chart": { component: "waterfallChart", title: "WaterfallChart" },
  "waterfall": { component: "waterfall", title: "Waterfall" },
};

/** The `data-part` names a component renders, in source order, de-duplicated. */
function partNames(component) {
  const source = readFileSync(join(components, component + ".ts"), "utf8");
  const names = [];
  for (const match of source.matchAll(/"data-part":\s*"([^"]+)"/gu)) {
    const name = match[1];
    // "root" is the element the composition root publishes; a part with that
    // name would export `XRoot` twice. It is skipped by name, not by role: the
    // element a component marks "root" is reachable through the composition root
    // itself, which is what `presentIn` hands the parts.
    if (name === "root") {
      continue;
    }
    if (!names.includes(name)) {
      names.push(name);
    }
  }
  return names;
}

/**
 * The exported name for a part.
 *
 * A part named after its own component ("rating" in rating, "skeleton" in
 * skeleton) is the element the component renders around everything else — its
 * surface. Naming it `RatingRating` says nothing; `RatingSurface` says what it is
 * and cannot collide with the composition root.
 */
/**
 * Names a part must not take because the package already publishes them.
 *
 * `RadioGroup` is the alias a React host reaches for when it means the whole
 * component, so a part called `group` cannot have it. A part that would collide
 * keeps its own meaning in the name: `RadioGroupPart` says which part it is.
 */
const RESERVED = new Set(["RadioGroup", "RadioGroupProps"]);

function partExport(title, name) {
  if (name === title.toLowerCase() || name === title.replace(/[A-Z]/gu, (c) => "-" + c.toLowerCase()).replace(/^-/u, "")) {
    return title + "Surface";
  }
  const candidate = title + pascal(name);
  return RESERVED.has(candidate) ? candidate + "Part" : candidate;
}

/** `track` -> `Track`, `area-canvas` -> `AreaCanvas`. */
function pascal(name) {
  return name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

function fileForReact({ component, title }, file) {
  // The component file is kebab-case; the core export is camelCase.
  const source = readFileSync(join(components, file + ".ts"), "utf8");
  // A portalled *root* is moved into the platform's layer root by the renderer, so
  // the composition root must not render it — `usePart("root")` would put a second
  // copy in React's tree and a dialog would appear twice.
  //
  // The test is deliberately narrow. Most components that portal something portal a
  // *panel*, not their root: a select portals its listbox and a menu its panel, while
  // the element a user focuses stays in place. Treating any portal as a portalled
  // root made `select` render nothing at all.
  const portalled =
    /\bsetupDialog\s*\(/u.test(source) ||
    /\bmenu\s*\(/u.test(source) ||
    // A root description: an object literal that carries `portal: true` at the same
    // level as its own `tag`, and is returned from the view rather than nested in a
    // children array. Anchoring on the cast the families use keeps a panel portal
    // from matching.
    /tag:\s*"(?:div)"[\s\S]{0,120}?portal:\s*true[\s\S]{0,80}?e\.stopPropagation|rootDescription[\s\S]{0,200}?portal:\s*true/u.test(source);
  const parts = partNames(file);
  if (parts.length === 0) {
    return undefined;
  }
  // A part name is a component's own string: "caps-lock" is a valid attribute
  // value and not a valid identifier, so it is quoted.
  const key = (name) => (/^[A-Za-z_$][\w$]*$/u.test(name) ? name : JSON.stringify(name));
  const destructured = parts
    .map((name) => "  " + key(name) + ": " + partExport(title, name) + ",")
    .join("\n");
  const renderers = parts
    .map((name) => "  " + key(name) + ": (props, { tag }) => createElement(tag, props, props.children as ReactNode),")
    .join("\n");
  const docs = parts
    .map((name) => "/** The `" + name + "` part. */")
    .join("\n");

  // What the composition root renders. A portalled root is moved into the layer
  // root by the renderer, so a second copy in React's tree would be a second
  // dialog; the host's parts still work, because they resolve through the layer
  // root. Every other root is rendered here, which is what gives the host the
  // component's own attributes (`role=listbox`, `role=tree`, and the listeners
  // that make a composed rating still report the star a user pressed).
  const rootBody = portalled
    ? "    return createElement(Provider, null, children);"
    : '    return createElement(Provider, null, usePart("root", handle, { children } as never));';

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
import { createParts, presentIn, usePart, usePrimitive } from "./primitive";

/** Props for the composition root: the whole component's props, plus children. */
export interface ${title}RootProps {
  readonly [prop: string]: unknown;
  readonly children?: ReactNode;
}

/**
 * The composition root: it creates the instance and renders the element the
 * component describes as its root, with the host's children inside it.
 *
 * Rendering the root is what makes a composition surface usable: the root carries
 * the attributes the whole surface needs — a listbox's role, a tree's label, a
 * toolbar's orientation — and a host that wrote only parts would get them
 * nowhere. It also keeps the instance's own listeners: a root part is clicked,
 * focused and keyed like any other, which is why a composed rating still reports
 * the star a user pressed.
 *
 * The parts below read the instance from presentIn, so a part is placed by the
 * host but driven by the same machine.
 */
export const ${title}Root = Object.assign(
  function ${title}Root(props: ${title}RootProps): ReactNode {
    const { children, ...options } = props;
    const handle = usePrimitive(${component}, options as never);
    const Provider = presentIn(handle);
${rootBody}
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

/** Facts about a target that every framework emitter shares. */
function factsFor(file) {
  const source = readFileSync(join(components, file + ".ts"), "utf8");
  const portalled =
    /\bsetupDialog\s*\(/u.test(source) ||
    /\bmenu\s*\(/u.test(source) ||
    /tag:\s*"(?:div)"[\s\S]{0,120}?portal:\s*true[\s\S]{0,80}?e\.stopPropagation|rootDescription[\s\S]{0,200}?portal:\s*true/u.test(source);
  return { source, portalled, parts: partNames(file) };
}

/**
 * The Solid surface: the same contract through `bindPartProjection`. One
 * context per component, a root that creates the instance and provides it,
 * and one part component per `data-part`.
 */
function fileForSolid({ component, title }, file, facts) {
  if (facts.parts.length === 0) {
    return undefined;
  }
  const context = title + "Context";
  const portalled = facts.portalled ? ", { portalled: true }" : "";
  const parts = facts.parts
    .map((name) => {
      const exported = partExport(title, name);
      const arg = /^[A-Za-z_$][\w$]*$/u.test(name) ? JSON.stringify(name) : JSON.stringify(name);
      return (
        "/** The `" + name + "` part. */\n" +
        "export const " + exported + " = createSolidPart(" + context + ", " + arg + ");"
      );
    })
    .join("\n\n");

  return `// @generated by scripts/generate-parts.mjs — edit the component or the generator, not this file.
//
// The composition surface for \`${title}\` on Solid: \`${title}Root\` creates the
// instance and provides it; each part borrows the component's own attributes and
// listeners onto the host's element through \`bindPartProjection\`.
//
// @experimental — the composition surface follows the component; it becomes @stable
// when the component does.

import { createContext } from "solid-js";
import { ${component} } from "@ui-kit/core";
import type { PartsContextValue } from "./parts";
import { createSolidPart, createSolidPartsRoot } from "./parts";

const ${context} = createContext<PartsContextValue | undefined>();

/**
 * The composition root: it creates the instance and renders the element the
 * component describes as its root, with the host's children inside it. The
 * host's \`children\` are markup, never the component's own \`children\` prop —
 * the same contract the React surface keeps.
 */
export const ${title}Root = createSolidPartsRoot(${component}, ${context}${portalled});

${parts}
`;
}


/**
 * The Vue surface: `createVuePartsRoot`/`createVuePart` are already generic —
 * the factory is the injection key — so a generated file is only the named
 * aliases a host imports.
 */
function fileForVue({ component, title }, file, facts) {
  if (facts.parts.length === 0) {
    return undefined;
  }
  const portalled = facts.portalled ? ", { portalled: true }" : "";
  const parts = facts.parts
    .map((name) => {
      const exported = partExport(title, name);
      return (
        "/** The `" + name + "` part. */\n" +
        "export const " + exported + " = createVuePart(" + component + ", " + JSON.stringify(name) + ");"
      );
    })
    .join("\n\n");

  return `// @generated by scripts/generate-parts.mjs — edit the component or the generator, not this file.
//
// The composition surface for \`${title}\` on Vue: \`${title}Root\` creates the
// instance and provides it; each part borrows the component's own attributes and
// listeners onto the host's element through \`bindPartProjection\`.
//
// @experimental — the composition surface follows the component; it becomes @stable
// when the component does.

import { ${component} } from "@ui-kit/core";
import { createVuePart, createVuePartsRoot } from "./parts";

/**
 * The composition root: it creates the instance and renders the element the
 * component describes as its root, with the host's slot children inside it.
 */
export const ${title}Root = createVuePartsRoot(${component}${portalled});

${parts}
`;
}

const FRAMEWORKS = [
  { name: "react", dir: react, emit: fileForReact, ext: "-parts.tsx" },
  { name: "solid", dir: join(root, "packages/solid/src"), emit: fileForSolid, ext: "-parts.tsx" },
  { name: "vue", dir: join(root, "packages/vue/src"), emit: fileForVue, ext: "-parts.ts" },
];

const check = process.argv.includes("--check");
let written = 0;
let stale = 0;

for (const { name: framework, dir, emit, ext } of FRAMEWORKS) {
  for (const [file, target] of Object.entries(TARGETS)) {
    const facts = factsFor(file);
    if (facts.parts.length === 0) {
      console.error("parts: " + file + " renders no data-part; remove it from TARGETS");
      process.exitCode = 1;
      continue;
    }
    const source = emit(target, file, facts);
    if (source === undefined) {
      continue;
    }
    const path = join(dir, file + ext);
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
      console.error("parts[" + framework + "]: " + file + ext + " is stale");
      continue;
    }
    writeFileSync(path, source);
    written += 1;
  }
}

if (check) {
  if (stale === 0) {
    console.log("parts: generated surfaces are current");
  } else {
    process.exitCode = 1;
  }
} else {
  console.log("parts: wrote " + String(written) + " file(s)");
}
