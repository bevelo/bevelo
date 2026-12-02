#!/usr/bin/env node
// The accessibility gate: mounts every example, then checks the document it
// produced against the invariants that do not depend on knowing the component.
//
// Why this exists. The kit ships 85 components whose ARIA is written by hand,
// and component tests assert what each author remembered to assert. A defect that
// no test names — an `aria-controls` pointing at a panel that is not mounted, a
// control with no accessible name — survived 2,600 tests. This gate asks the
// questions once, of every example, using @bevelo/testing's own checker:
//
//   checkAria        duplicate ids, references that do not resolve, focusable
//                    content inside something aria-hidden
//   accessibleName   a control that requires a name and has none
//   the ARIA default that a widget's descendants are presentational, so a
//                    focusable control cannot live inside role=img / role=slider
//
// It reads the live DOM (not the prerendered JSON) because portalled parts —
// dialog panels, tooltips, menu panels — belong to the example but live under
// the layer root, outside the example's container.
//
// Run as part of `pnpm verify`: `pnpm check:a11y`.

// Imported through the harness so the workspace's TypeScript module hook is
// installed first (the harness owns it) and so this script needs no dependency
// on the packages' published entry points.
import { loadExamples, withExample } from "../examples/scripts/harness.mjs";

const { accessibleName, accessibleRole, checkAria } = await import(
  "../packages/testing/src/index.ts"
);

/** Roles whose name is required for the control to be usable. */
const NAMED_ROLES = new Set([
  "alertdialog",
  "button",
  "checkbox",
  "combobox",
  "dialog",
  "img",
  "link",
  "listbox",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "radio",
  "region",
  "searchbox",
  "slider",
  "spinbutton",
  "switch",
  "tab",
  "textbox",
  "treeitem",
]);

/** Roles whose children ARIA makes presentational: nothing focusable may live
 * inside one. `slider` and `img` are the two a component is tempted by. */
const PRESENTATIONAL_CHILDREN_ROLES = new Set(["img", "meter", "progressbar", "scrollbar", "slider"]);

const CONTENTS_ROLES = new Set(["button", "checkbox", "link", "menuitem", "option", "radio", "switch", "tab", "treeitem"]);

/** Whether an element is exposed to assistive technology at all. */
function isExposed(element) {
  let current = element;
  while (current !== null && current instanceof current.ownerDocument.defaultView.Element) {
    if (current.hasAttribute("hidden") || current.hasAttribute("inert")) {
      return false;
    }
    if (current.getAttribute("aria-hidden") === "true") {
      return false;
    }
    current = current.parentElement;
  }
  return true;
}

function isFocusable(element) {
  if (element.hasAttribute("tabindex")) {
    return Number(element.getAttribute("tabindex")) >= 0;
  }
  return ["a", "button", "input", "select", "textarea"].includes(element.tagName.toLowerCase());
}

/** Every exposed control that requires a name, and the name it computes. */
function namelessControls(document) {
  const problems = [];
  for (const element of document.querySelectorAll(
    'button, a[href], input:not([type="hidden"]), select, textarea, [role]',
  )) {
    const role = accessibleRole(element);
    if (role === undefined || !NAMED_ROLES.has(role)) {
      continue;
    }
    if (!isExposed(element)) {
      continue;
    }
    const name = accessibleName(element);
    if (name !== "") {
      continue;
    }
    // A control whose name comes from its contents is only nameless because it
    // is empty, which is a rendering problem this gate cannot see; report it
    // anyway, because an empty labelled-by target is a real defect.
    const fromContents = element.getAttribute("aria-label") === null &&
      element.getAttribute("aria-labelledby") === null &&
      CONTENTS_ROLES.has(role) &&
      !/^(input|textarea|select)$/iu.test(element.tagName);
    problems.push({
      code: "nameless-control",
      message: `role=${role} <${element.tagName.toLowerCase()}> has no accessible name${fromContents ? " (it has no contents)" : ""}`,
    });
  }
  return problems;
}

/** Focusable controls nested inside a role whose children are presentational. */
function nestedInteractive(document) {
  const problems = [];
  for (const host of document.querySelectorAll("[role]")) {
    const role = accessibleRole(host);
    if (role === undefined || !PRESENTATIONAL_CHILDREN_ROLES.has(role)) {
      continue;
    }
    if (!isExposed(host)) {
      continue;
    }
    for (const child of host.querySelectorAll("*")) {
      if (!isFocusable(child)) {
        continue;
      }
      const childRole = accessibleRole(child);
      problems.push({
        code: "nested-interactive",
        message: `<${child.tagName.toLowerCase()} role=${childRole ?? "-"}> is focusable inside role=${role}, whose children are presentational`,
      });
    }
  }
  return problems;
}

const examples = await loadExamples();
if (examples.length === 0) {
  // A gate that checks nothing must not report success: an empty registry means
  // the examples package did not load, not that the kit is accessible.
  console.log("a11y: no examples found — the registry did not load");
  process.exit(1);
}
const failures = [];
let checked = 0;

for (const { component, example } of examples) {
  const problems = await withExample(example, (_container, document) => {
    const found = [];
    try {
      checkAria(document.body);
    } catch (error) {
      const report = error?.report;
      if (report === undefined) {
        throw error;
      }
      for (const problem of report.problems) {
        found.push({ code: problem.code, message: problem.message });
      }
    }
    found.push(...namelessControls(document));
    found.push(...nestedInteractive(document));
    return found;
  });
  checked += 1;
  if (problems.length > 0) {
    failures.push({ id: example.id, component, problems });
  }
}

if (failures.length === 0) {
  console.log(`a11y: ${checked} examples, no problems`);
} else {
  const total = failures.reduce((sum, failure) => sum + failure.problems.length, 0);
  console.log(`a11y: ${failures.length}/${checked} examples have problems (${total} findings)\n`);
  for (const failure of failures) {
    console.log(`${failure.id}  [${failure.component}]`);
    const seen = new Set();
    for (const problem of failure.problems) {
      const key = problem.code + problem.message;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      console.log(`  - ${problem.code}: ${problem.message}`);
    }
    console.log();
  }
  process.exitCode = 1;
}
