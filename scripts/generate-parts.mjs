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
// `--check` verifies rather than refuses. A file without the marker is a surface a
// host wrote by hand over the same primitive, so the question `--check` asks is not
// "does this match the generated text" but "does this project the right roles": every
// `data-part` the component renders and every slot the primitive declares has a part
// on the surface, and the surface declares no role outside that set. A part the
// surface deliberately leaves out is listed in HAND_WRITTEN_ALLOW with its reason.
//
// Usage: node scripts/generate-parts.mjs [--check]
// `--check` is what `bun run check:parts` runs: it fails when a generated surface is
// stale or a hand-written one projects the wrong roles, so a component whose parts
// changed cannot leave any framework's surface behind.

import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const primitivesDir = join(root, "packages/core/src/primitives");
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

/**
 * Parts a hand-written surface deliberately leaves out, each with why.
 *
 * A generated file lists every part because the component's description does. A
 * hand-written one may choose a smaller surface — a slot that is only the root under
 * another name, a container the host owns — but the choice has to be written down,
 * because the next person cannot tell a decision from an omission. Keyed
 * `framework:file`, then the part name.
 */
const HAND_WRITTEN_ALLOW = new Map([
  // Sortable composes rows through the strict item API, not the static surface:
  // the handle is a per-item part the item composition owns, and the announcer
  // is the strict root's own live region rather than a placeable part.
  ["react:sortable", new Map([
    ["handle", "per-item part composed through the strict item API, not the static surface"],
    ["announcer", "the strict root's own live region, not a placeable part"],
  ])],
  ["solid:sortable", new Map([
    ["handle", "per-item part composed through the strict item API, not the static surface"],
    ["announcer", "the strict root's own live region, not a placeable part"],
  ])],
  ["vue:sortable", new Map([
    ["handle", "per-item part composed through the strict item API, not the static surface"],
    ["announcer", "the strict root's own live region, not a placeable part"],
  ])],
  ["svelte:sortable", new Map([
    ["handle", "per-item part composed through the strict item API, not the static surface"],
    ["announcer", "the strict root's own live region, not a placeable part"],
  ])],

  // The two parts a component puts on its own root element. The primitive's root
  // slot carries the marker, and the surface projects the root as `parts.Root` — the
  // element a host places as `<CarouselRoot>` / `<ResizableRoot>` — so there is no
  // second element to name and no separate part to export.
  [
    "react:carousel",
    new Map([
      [
        "region",
        "the primitive's root slot carries data-part=region (primitives/carousel.ts); the surface projects it as CarouselRoot, exported again as CarouselRegion",
      ],
    ]),
  ],
  [
    "solid:carousel",
    new Map([
      [
        "region",
        "the primitive's root slot carries data-part=region (primitives/carousel.ts); the surface projects it as CarouselRoot, exported again as CarouselRegion",
      ],
    ]),
  ],
  [
    "react:resizable",
    new Map([
      [
        "resizable",
        "the primitive's root slot carries data-part=resizable (primitives/resizable.ts); the surface projects it as ResizableRoot, exported again as ResizableSurface",
      ],
    ]),
  ],
  [
    "solid:resizable",
    new Map([
      [
        "resizable",
        "the primitive's root slot carries data-part=resizable (primitives/resizable.ts); the surface projects it as ResizableRoot, exported again as ResizableSurface",
      ],
    ]),
  ],
]);

/** The `data-part` names a component renders, in source order, de-duplicated. */
function partNames(source) {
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

// --- Reading a surface and the primitive it projects -----------------------------
//
// The role check below compares two lists read out of source: the roles a
// hand-written surface declares, and the parts its component and primitive describe.
// Both are read with the same small scanner rather than a TypeScript parse: the
// files are the kit's own, written in one style, and a scanner a reader can follow
// beats a dependency the check would have to carry.

/** Skip whitespace and comments; the index of the next code character. */
function skipTrivia(text, at) {
  let i = at;
  for (;;) {
    if (i >= text.length) return i;
    const ch = text[i];
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      i += 1;
      continue;
    }
    if (ch === "/" && text[i + 1] === "/") {
      const end = text.indexOf("\n", i);
      i = end === -1 ? text.length : end + 1;
      continue;
    }
    if (ch === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end === -1 ? text.length : end + 2;
      continue;
    }
    return i;
  }
}

/** The index just past the string literal that starts at `at`. */
function skipString(text, at) {
  const quote = text[at];
  let i = at + 1;
  while (i < text.length) {
    if (text[i] === "\\") {
      i += 2;
      continue;
    }
    if (text[i] === quote) return i + 1;
    i += 1;
  }
  return text.length;
}

/** The index just past the template literal that starts at `at`. */
function skipTemplate(text, at) {
  let i = at + 1;
  while (i < text.length) {
    if (text[i] === "\\") {
      i += 2;
      continue;
    }
    if (text[i] === "`") return i + 1;
    if (text[i] === "$" && text[i + 1] === "{") {
      i = skipExpression(text, i + 2, ["}"]);
      if (text[i] === "}") i += 1;
      continue;
    }
    i += 1;
  }
  return text.length;
}

/**
 * The index of the first character at bracket depth 0 that is one of `stops`, or the
 * closing bracket that ends the enclosing expression. Strings, template literals and
 * comments are stepped over whole, so a comma inside one never stops the scan.
 */
function skipExpression(text, at, stops) {
  let i = at;
  let depth = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '"' || ch === "'") {
      i = skipString(text, i);
      continue;
    }
    if (ch === "`") {
      i = skipTemplate(text, i);
      continue;
    }
    if (ch === "/" && (text[i + 1] === "/" || text[i + 1] === "*")) {
      i = skipTrivia(text, i);
      continue;
    }
    if (ch === "(" || ch === "[" || ch === "{") {
      depth += 1;
      i += 1;
      continue;
    }
    if (ch === ")" || ch === "]" || ch === "}") {
      if (depth === 0) return i;
      depth -= 1;
      i += 1;
      continue;
    }
    if (depth === 0 && stops.includes(ch)) return i;
    i += 1;
  }
  return text.length;
}

/** The top-level arguments of the call whose `(` is at `open`. */
function callArguments(text, open) {
  const args = [];
  let i = open + 1;
  for (;;) {
    i = skipTrivia(text, i);
    if (i >= text.length || text[i] === ")") break;
    const start = i;
    const end = skipExpression(text, i, [","]);
    args.push({ start, end });
    if (text[end] === ",") {
      i = end + 1;
      continue;
    }
    break;
  }
  return args;
}

/** The value of the string literal that starts at `at`, or undefined. */
function stringLiteral(text, at) {
  const start = skipTrivia(text, at);
  if (text[start] !== '"' && text[start] !== "'") return undefined;
  return text.slice(start + 1, skipString(text, start) - 1);
}

/**
 * The keys of the object literal that starts at `start` (text[start] === "{").
 *
 * A key is a quoted name, a plain identifier, or a shorthand property. Computed
 * keys and spreads are skipped: they cannot name a role.
 */
function objectKeys(text, start) {
  const keys = [];
  let i = skipTrivia(text, start + 1);
  for (;;) {
    i = skipTrivia(text, i);
    if (i >= text.length || text[i] === "}") break;
    if (text[i] === ",") {
      i += 1;
      continue;
    }
    if (text.startsWith("...", i)) {
      i = skipExpression(text, i + 3, [","]);
      continue;
    }
    let key;
    if (text[i] === '"' || text[i] === "'") {
      key = stringLiteral(text, i);
      i = skipString(text, i);
    } else if (text[i] === "[") {
      key = undefined;
      i = skipExpression(text, i + 1, ["]"]);
      if (text[i] === "]") i += 1;
    } else {
      let end = i;
      let name = "";
      while (end < text.length && /[\w$]/u.test(text[end])) {
        name += text[end];
        end += 1;
      }
      key = name === "" ? undefined : name;
      i = end;
    }
    i = skipTrivia(text, i);
    if (text[i] === ":") {
      if (key !== undefined) keys.push(key);
      i = skipExpression(text, i + 1, [","]);
      continue;
    }
    // A shorthand property is a role too — `createParts(primitive, { title })` — but
    // a method (`part(...) {}`) is not, so the key only counts when what follows is a
    // comma or the object's own closing brace.
    if (key !== undefined) keys.push(key);
    if (i < text.length && text[i] !== "}" && text[i] !== ",") {
      i = skipExpression(text, i, [","]);
    }
  }
  return keys;
}

/**
 * The roles a file-local helper forwards to `usePart`.
 *
 * `labelledPart(name, partName, props)` is the shape: the helper takes the part name
 * as a parameter and hands it to `usePart(handle, partName, ...)`, and each caller
 * passes the literal. The literal is at the call, not at the hook, so the role is read
 * from the callers — at the argument position of the parameter the hook receives.
 */
function forwardedRoles(source) {
  const roles = [];
  for (const match of source.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)[^{;]*\{/gu)) {
    const name = match[1];
    const params = match[2]
      .split(",")
      .map((entry) => entry.trim().split(":")[0].trim())
      .filter((entry) => /^[A-Za-z_$][\w$]*$/u.test(entry));
    const bodyStart = match.index + match[0].length - 1;
    const body = source.slice(bodyStart, skipExpression(source, bodyStart + 1, []));
    let position = -1;
    for (const call of body.matchAll(/usePart\s*(?:<[^>]*>)?\s*\(/gu)) {
      const open = call.index + call[0].length - 1;
      const argument = callArguments(body, open)[1];
      if (argument === undefined) continue;
      const identifier = body.slice(argument.start, argument.end).trim();
      const found = params.indexOf(identifier);
      if (found !== -1) {
        position = found;
        break;
      }
    }
    if (position === -1) continue;
    const declaredAt = match.index + source.slice(match.index).indexOf(name);
    for (const call of source.matchAll(new RegExp("\\b" + name + "\\s*\\(", "gu"))) {
      if (call.index === declaredAt) continue;
      const open = call.index + call[0].length - 1;
      const argument = callArguments(source, open)[position];
      if (argument === undefined) continue;
      const role = stringLiteral(source, argument.start);
      if (role !== undefined) roles.push(role);
    }
  }
  return roles;
}

/** The roles a composition surface declares: createParts keys and usePart names. */
function surfaceRoles(source, title) {
  const roles = [];
  if (title !== undefined) {
    // A composition export is named `<Title><Part>`; the part is what the
    // export's name adds after the title. This reads delegation surfaces whose
    // parts are aliases of another module's components.
    for (const match of source.matchAll(/export\s+(?:const|function)\s+([A-Z][\w$]*)/gu)) {
      const name = match[1];
      if (!name.startsWith(title) || name.length === title.length) continue;
      const rest = name.slice(title.length);
      // `ColumnHeader` spells the `column-header` part: the role is the
      // remainder in the part's own kebab-case.
      // `XxxSurface` is the kit's alias convention: the root element exported
      // under the component's own name, not a role of its own.
      if (/^[A-Z]/u.test(rest) && rest !== "Surface") {
        roles.push(rest.replace(/([a-z0-9])([A-Z])/gu, "$1-$2").toLowerCase());
      }
    }
  }
  for (const match of source.matchAll(/createParts\s*\(/gu)) {
    const open = match.index + match[0].length - 1;
    const tags = callArguments(source, open)[1];
    if (tags !== undefined && source[tags.start] === "{") {
      roles.push(...objectKeys(source, tags.start));
    }
  }
  for (const match of source.matchAll(/usePart\s*(?:<[^>]*>)?\s*\(/gu)) {
    const open = match.index + match[0].length - 1;
    const argument = callArguments(source, open)[1];
    if (argument === undefined) continue;
    const name = stringLiteral(source, argument.start);
    if (name !== undefined) roles.push(name);
  }
  // The Vue surface's part constructor: `createVuePart(primitive, "name")` —
  // the role is the second argument.
  for (const match of source.matchAll(/createVuePart\s*\(/gu)) {
    const open = match.index + match[0].length - 1;
    const argument = callArguments(source, open)[1];
    if (argument === undefined) continue;
    const name = stringLiteral(source, argument.start);
    if (name !== undefined) roles.push(name);
  }
  roles.push(...forwardedRoles(source));
  return [...new Set(roles)];
}

/** Every `<name>Primitive` a module exports, in the file that declares it. */
function primitiveIndex() {
  const index = new Map();
  const dir = join(root, "packages/core/src/primitives");
  for (const entry of readdirSync(dir)) {
    if (!entry.endsWith(".ts")) continue;
    const file = join(dir, entry);
    for (const match of readFileSync(file, "utf8").matchAll(/export const ([A-Za-z0-9_]+Primitive)\b/gu)) {
      index.set(match[1], file);
    }
  }
  return index;
}

/**
 * The slots a primitive declares: the keys of its `slots` value.
 *
 * `slots` is either an arrow returning an object literal (`=> ({ ... })`) or a body
 * that builds one and returns it; both are read. A family that adds slots after the
 * base literal — `if (config.alert) { slots["cancel"] = {...} }` — declares them by
 * assignment, which is read too.
 */
function primitiveSlots(source) {
  const at = source.search(/^  slots:/mu);
  if (at === -1) return [];
  let i = at + "  slots:".length;
  i = skipTrivia(source, i);
  // The parameter list, if the property is a function.
  const arrow = source.indexOf("=>", i);
  if (arrow === -1) return [];
  i = skipTrivia(source, arrow + 2);
  // `=> ({ ... })`: the literal is what the arrow returns.
  if (source[i] === "(") {
    const inner = skipTrivia(source, i + 1);
    if (source[inner] === "{") return objectKeys(source, inner);
    i = skipTrivia(source, skipExpression(source, i + 1, [")"]) + 1);
  }
  if (source[i] !== "{") return [];
  // A function body: the literal it returns, plus the slots it assigns after it.
  const bodyStart = i;
  let literal = -1;
  let depth = 0;
  let j = i;
  while (j < source.length) {
    const ch = source[j];
    if (ch === '"' || ch === "'") {
      j = skipString(source, j);
      continue;
    }
    if (ch === "`") {
      j = skipTemplate(source, j);
      continue;
    }
    if (ch === "/" && (source[j + 1] === "/" || source[j + 1] === "*")) {
      j = skipTrivia(source, j);
      continue;
    }
    if (ch === "{") {
      depth += 1;
      j += 1;
      continue;
    }
    if (ch === "}") {
      depth -= 1;
      j += 1;
      if (depth === 0) break;
      continue;
    }
    if (depth === 1 && literal === -1) {
      if (source.startsWith("return ", j)) {
        const at = skipTrivia(source, j + "return ".length);
        if (source[at] === "{") literal = at;
      } else if (/^const\s+slots\b/u.test(source.slice(j, j + 16))) {
        let k = j;
        while (k < source.length && source[k] !== "{") {
          if (source[k] === "=" && source[k + 1] !== ">") {
            const at = skipTrivia(source, k + 1);
            if (source[at] === "{") {
              literal = at;
              break;
            }
          }
          k += 1;
        }
      }
    }
    j += 1;
  }
  const names = literal === -1 ? [] : objectKeys(source, literal);
  const body = source.slice(bodyStart, j);
  for (const match of body.matchAll(/\bslots\s*\[\s*"([^"]+)"\s*\]\s*=/gu)) {
    names.push(match[1]);
  }
  return [...new Set(names)];
}

/** The primitive a surface projects, resolved from the surface's own import. */
function primitiveOf(source, filePath, index) {
  for (const match of source.matchAll(/^import\s+([^;]*?)\s+from\s+"([^"]+)";/gmu)) {
    if (/^type\b/u.test(match[1])) continue;
    const braces = match[1].match(/\{([^}]*)\}/u);
    if (braces === null) continue;
    for (const entry of braces[1].split(",")) {
      const name = entry.trim().replace(/^type\s+/u, "");
      if (!name.endsWith("Primitive")) continue;
      const specifier = match[2];
      if (specifier.startsWith(".")) {
        const base = resolve(dirname(filePath), specifier);
        for (const candidate of [base, base + ".ts", base + ".tsx", join(base, "index.ts")]) {
          if (existsSync(candidate)) return { name, file: candidate };
        }
      }
      const known = index.get(name);
      if (known !== undefined) return { name, file: known };
    }
  }
  return undefined;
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

/** Tags the view source does not spell beside the `data-part` it marks. */
const TAG_OVERRIDES = new Map([
  ["indicator", "span"],
  ["previous", "button"],
  ["next", "button"],
  ["first", "button"],
  ["last", "button"],
]);

/** The tag a component gives each `data-part`, read from its view description. */
function partTags(source) {
  const tags = new Map(TAG_OVERRIDES);
  for (const match of source.matchAll(/"data-part":\s*"([^"]+)"/gu)) {
    const before = source.slice(0, match.index);
    const tag = [...before.matchAll(/\btag:\s*"([^"]+)"/gu)].pop();
    if (tag !== undefined) tags.set(match[1], tag[1]);
  }
  return tags;
}

/** A primitive whose name or file does not follow the component's. */
const PRIMITIVE_OVERRIDES = new Map([
  ["alert-dialog", { factory: "alertDialogPrimitive", file: "dialog" }],
  ["sortable", { factory: "sortableStrictPrimitive", file: "sortable-strict" }],
]);

/**
 * Static part lists for primitives whose `data-part` is a variable. Pagination
 * marks every navigation control with the direction it repeats over, so the
 * strings never appear in source for the scanner; the four directions are the
 * static surface the composition exposes (the per-page links are dynamic and
 * do not belong to it).
 */
const PART_OVERRIDES = new Map([
  ["pagination", ["first", "previous", "next", "last"]],
]);

/** The headless factory and subpath a target's composition surface projects. */
function primitiveFor(file) {
  const override = PRIMITIVE_OVERRIDES.get(file);
  if (override !== undefined) return override;
  const name = file
    .split("-")
    .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join("");
  const factory = name + "Primitive";
  if (!primitives.has(factory)) return undefined;
  return { factory, file };
}

function fileForReact({ title }, file, facts) {
  if (facts.parts.length === 0 || facts.primitive === undefined) {
    return undefined;
  }
  // A part name is a component's own string: "caps-lock" is a valid attribute
  // value and not a valid identifier, so it is quoted.
  const key = (name) => (/^[A-Za-z_$][\w$]*$/u.test(name) ? name : JSON.stringify(name));
  const tag = (name) => JSON.stringify(facts.tags.get(name) ?? "div");
  const rootTag = facts.tags.get("root") ?? "div";
  const rootDefinition = facts.portalled
    ? `{ tag: ${JSON.stringify(rootTag)}, portal: true }`
    : JSON.stringify(rootTag);
  const entries = facts.parts
    .map((name) => "  " + key(name) + ": " + tag(name) + ",")
    .join("\n");
  const destructured = facts.parts
    .map((name) => "  " + pascal(name) + ": " + partExport(title, name) + ",")
    .join("\n");
  const docs = facts.parts
    .map((name) => "/** The `" + name + "` part. */")
    .join("\n");

  return `// @generated by scripts/generate-parts.mjs — edit the component or the generator, not this file.
//
// The composition surface for \`${title}\`: a root that publishes the primitive's
// instance and one component per \`data-part\` the component renders. A host that
// wants the kit's whole element uses \`${title}\` from its wrapper; this file is for
// the host that places the pieces itself.
//
// The tags are the primitive's own; a host may replace any of them through the
// part's \`tag\` prop, which is the same escape hatch the whole component has.
//
// @experimental — the composition surface follows the component; it becomes @stable
// when the component does.

import { ${facts.primitive.factory} } from "@ui-kit/core/primitives/${facts.primitive.file}";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type ${title}RootProps = HeadlessRootPropsOf<typeof ${facts.primitive.factory}>;

const parts = createParts(${facts.primitive.factory}, {
  root: ${rootDefinition},
${entries}
});

export const ${title}Root = parts.Root;

export const {
${destructured}
} = parts;

${docs}
`;
}

function rootSlotPortalled(source) {
  const match = source.match(/\broot:\s*\{/u);
  if (match === null || match.index === undefined) return false;
  const open = source.indexOf("{", match.index);
  const close = skipExpression(source, open + 1, []);
  return /\bportal:\s*true\b/u.test(source.slice(open, close));
}

/** Facts about a target that every framework emitter shares. */
function factsFor(file) {
  const primitive = primitiveFor(file);
  if (primitive === undefined) return { source: "", portalled: false, parts: [], tags: new Map(), primitive: undefined };
  const source = readFileSync(join(primitivesDir, primitive.file + ".ts"), "utf8");
  const portalled =
    /\bsetupDialog\s*\(/u.test(source) ||
    rootSlotPortalled(source) ||
    /portalled|createLayer|layerRoot/u.test(source) && /dialog|sheet|menu|popover|tooltip/u.test(file);
  return {
    source,
    portalled,
    parts: (PART_OVERRIDES.get(file) ?? partNames(source)).filter((name) => !(PART_EXCLUSIONS.get(file) ?? new Set()).has(name)),
    tags: partTags(source),
    primitive,
  };
}

/**
 * The Solid surface: the same contract through `bindPartProjection`. One
 * context per component, a root that creates the instance and provides it,
 * and one part component per `data-part`.
 */
function fileForSolid({ title }, file, facts) {
  if (facts.parts.length === 0 || facts.primitive === undefined) {
    return undefined;
  }
  const key = (name) => (/^[A-Za-z_$][\w$]*$/u.test(name) ? name : JSON.stringify(name));
  const tag = (name) => JSON.stringify(facts.tags.get(name) ?? "div");
  const rootTag = facts.tags.get("root") ?? "div";
  const rootDefinition = facts.portalled
    ? `{ tag: ${JSON.stringify(rootTag)}, portal: true }`
    : JSON.stringify(rootTag);
  const entries = facts.parts
    .map((name) => "  " + key(name) + ": " + tag(name) + ",")
    .join("\n");
  const destructured = facts.parts
    .map((name) => "  " + pascal(name) + ": " + partExport(title, name) + ",")
    .join("\n");
  const docs = facts.parts
    .map((name) => "/** The `" + name + "` part. */")
    .join("\n");

  return `// @generated by scripts/generate-parts.mjs — edit the component or the generator, not this file.
//
// The composition surface for \`${title}\` on Solid, on the headless primitive.
// \`${title}Root\` creates the instance and publishes it; every part reads it from
// context. The tags are the primitive's own; a host may replace one through the
// part's \`tag\` prop.
//
// @experimental — the composition surface follows the component; it becomes @stable
// when the component does.

import { ${facts.primitive.factory} } from "@ui-kit/core/primitives/${facts.primitive.file}";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

const parts = createParts(${facts.primitive.factory}, {
  root: ${rootDefinition},
${entries}
});

/** Props for the composition root: the component's props, plus children. */
export type ${title}RootProps = HeadlessRootPropsOf<typeof ${facts.primitive.factory}>;

export const ${title}Root = parts.Root;

export const {
${destructured}
} = parts;

${docs}
`;
}


/**
 * The Vue surface: `createVuePartsRoot`/`createVuePart` are already generic —
 * the factory is the injection key — so a generated file is only the named
 * aliases a host imports.
 */
function fileForVue({ title }, file, facts) {
  if (facts.parts.length === 0 || facts.primitive === undefined) {
    return undefined;
  }
  const portal = facts.portalled ? ", { portal: true }" : "";
  const parts = facts.parts
    .map((name) => {
      const exported = partExport(title, name);
      return (
        "/** The `" + name + "` part. */\n" +
        "export const " + exported + " = createVuePart(" + facts.primitive.factory + ", " + JSON.stringify(name) + ");"
      );
    })
    .join("\n\n");

  return `// @generated by scripts/generate-parts.mjs — edit the component or the generator, not this file.
//
// The composition surface for \`${title}\` on Vue: \`${title}Root\` creates the
// primitive instance and provides it; each part renders the primitive's own
// attributes and listeners on the host's element through \`renderPart\`.
//
// @experimental — the composition surface follows the primitive; it becomes @stable
// when the primitive does.

import { ${facts.primitive.factory} } from "@ui-kit/core/primitives/${facts.primitive.file}";
import { createVuePart, createVuePartsRoot } from "./parts";

/**
 * The composition root: it creates the instance and renders the root part's
 * element with the host's attrs and slot children inside it.
 */
export const ${title}Root = createVuePartsRoot(${facts.primitive.factory}${portal});

${parts}
`;
}

const FRAMEWORKS = [
  { name: "react", dir: react, emit: fileForReact, ext: "-parts.tsx" },
  { name: "solid", dir: join(root, "packages/solid/src"), emit: fileForSolid, ext: "-parts.tsx" },
  { name: "vue", dir: join(root, "packages/vue/src"), emit: fileForVue, ext: "-parts.ts" },
];

/**
 * Parts a family-shared primitive file declares that one member never renders.
 * The dialog family's slots are built in one factory and the alert-only slots
 * join them under `config.alert`, so whole-file mining cannot tell the members
 * apart; the exclusion is the record of which slots belong to the alert variant.
 */
/**
 * Roles a surface adds beyond the primitive's parts, each with why. A virtual
 * list's rows are the windowing half of composition: the primitive decides
 * which rows exist, the surface's `Rows` renders them — a collection construct,
 * not a part the primitive marks.
 */
const EXTRA_ROLES_ALLOW = new Map([
  ["react:virtual-list", new Map([["rows", "the windowing collection: rows exist by the primitive's math, the surface renders them"]])],
  ["solid:virtual-list", new Map([["rows", "the windowing collection: rows exist by the primitive's math, the surface renders them"]])],
  ["vue:virtual-list", new Map([["rows", "the windowing collection: rows exist by the primitive's math, the surface renders them"]])],
  ["svelte:virtual-list", new Map([["rows", "the windowing collection: rows exist by the primitive's math, the surface renders them"]])],
]);

const PART_EXCLUSIONS = new Map([
  ["dialog", new Set(["actions", "cancel", "confirm"])],
  ["sheet", new Set(["actions", "cancel", "confirm"])],
  ["drawer", new Set(["actions", "cancel", "confirm"])],
]);

/**
 * What `--check` asks of a hand-written surface: does it project the right roles?
 *
 * The list it is measured against is the component's `data-part` names — the same
 * list the generator emits from — minus `root`, which the composition root is. Two
 * directions:
 *
 * - a role the surface declares that the component does not render is an error: it
 *   names an element no host can place. A slot of the primitive the surface imports
 *   counts as rendered even when it is not a `data-part` — a tree row is
 *   `role=treeitem` and a toast item is `role=status` — so the check reads the
 *   primitive's slots as the second half of "what this surface may project".
 * - a part the component renders that the surface omits is an error too. A surface
 *   may choose to leave one out, but the choice is recorded in HAND_WRITTEN_ALLOW
 *   with its reason.
 */
function verifyHandWritten(framework, file, target, path, source, index) {
  const problems = [];
  let primitive = primitiveOf(source, path, index);
  if (primitive === undefined) {
    // A delegation surface re-exports another module's parts and imports no
    // primitive of its own; the target mapping is the generator's truth for it.
    const mapped = primitiveFor(file);
    if (mapped !== undefined) {
      const candidate = join(root, "packages/core/src/primitives", mapped.file + ".ts");
      if (existsSync(candidate)) primitive = { name: mapped.factory, file: candidate };
    }
  }
  if (primitive === undefined) {
    problems.push(
      path + ": cannot find the primitive it imports, so its roles cannot be checked",
    );
    return problems;
  }
  const primitiveSource = readFileSync(primitive.file, "utf8");
  const slots = new Set(primitiveSlots(primitiveSource));
  const described = new Set(PART_OVERRIDES.get(file) ?? partNames(primitiveSource));
  described.delete("root");
  for (const excluded of PART_EXCLUSIONS.get(file) ?? []) {
    described.delete(excluded);
  }
  const declared = new Set(surfaceRoles(source, target?.title));
  declared.delete("root");

  const extraAllowed = EXTRA_ROLES_ALLOW.get(framework + ":" + file) ?? new Map();
  for (const role of declared) {
    if (described.has(role) || slots.has(role) || extraAllowed.has(role)) continue;
    problems.push(
      path +
        ': role "' +
        role +
        "\" is not a part of `" +
        file +
        "` — not a data-part, and not a " +
        primitive.name +
        " slot",
    );
  }
  const allowed = HAND_WRITTEN_ALLOW.get(framework + ":" + file) ?? new Map();
  for (const part of described) {
    if (declared.has(part) || allowed.has(part)) continue;
    problems.push(
      path +
        ': the "' +
        part +
        "\" part is not on this surface — add it, or record why not in HAND_WRITTEN_ALLOW",
    );
  }
  return problems;
}

const check = process.argv.includes("--check");
const primitives = primitiveIndex();
let written = 0;
let stale = 0;
let verified = 0;
let problems = 0;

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
      if (!check) {
        console.error("parts: " + path + " is not generated; refusing to overwrite");
        process.exitCode = 1;
        continue;
      }
      // `--check` verifies a hand-written surface: the file answers a different
      // question than "was I generated from this description", and refusing it would
      // only mean the gate can never pass while a hand-written surface exists.
      verified += 1;
      const found = verifyHandWritten(framework, file, target, path, current, primitives);
      problems += found.length;
      for (const problem of found) {
        console.error("parts[" + framework + "]: " + problem);
      }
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
  if (stale === 0 && problems === 0) {
    console.log(
      "parts: generated surfaces are current; " +
        String(verified) +
        " hand-written surface(s) verified",
    );
  } else {
    if (stale > 0) {
      console.error("parts: " + String(stale) + " generated surface(s) are stale");
    }
    if (problems > 0) {
      console.error("parts: " + String(problems) + " problem(s) on hand-written surfaces");
    }
    process.exitCode = 1;
  }
} else {
  console.log("parts: wrote " + String(written) + " file(s)");
}
