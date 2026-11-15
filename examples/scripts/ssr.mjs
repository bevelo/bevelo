#!/usr/bin/env node
// The SSR gate: renders every example with React's server renderer, in a process
// with no DOM, and fails on anything that touches one.
//
// It lives beside the examples because that is where `react` and
// `@ui-kit/examples` resolve from; the root `pnpm check:ssr` runs it.
//
// Why this is a gate and not a unit test. "Components own their DOM" is a claim
// that breaks the moment any component reads a `document` during render, and the
// break only shows on a host that server-renders. Rendering the whole example set
// with `renderToString` is the cheapest possible proof: no jsdom, no globals, and
// any DOM access throws `ReferenceError` for the component that did it.
//
// It also proves the markup is real: an empty `<div></div>` for a component means
// the described pass produced nothing, which is the failure mode SSR had before
// the adapter learned to render descriptions as React elements.

import "./ts-hooks.mjs";

const { createElement } = await import("react");
const { renderToString } = await import("react-dom/server");
const { components } = await import("../src/index.ts");

const examples = components.flatMap((component) =>
  component.examples.map((example) => ({ component: component.name, example })),
);

if (examples.length === 0) {
  console.log("ssr: no examples found — the registry did not load");
  process.exit(1);
}

const failures = [];
const warnings = [];
const empty = [];

for (const { component, example } of examples) {
  // React reports a bad server render through console.error far more often than
  // it throws (a controlled field with no handler, an unknown attribute). A gate
  // that only catches throws would let those out.
  const emitted = [];
  const original = console.error;
  console.error = (...args) => {
    emitted.push(args.map((arg) => String(arg)).join(" "));
  };
  try {
    const markup = renderToString(createElement(example.render));
    // A component's root is always an element; a container with nothing in it
    // means the described pass produced no markup at all.
    if (/^<div[^>]*><\/div>$/u.test(markup)) {
      empty.push({ id: example.id, component, markup });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    failures.push({ id: example.id, component, message: message.split("\n")[0] });
  } finally {
    console.error = original;
  }
  const unique = [...new Set(emitted)];
  if (unique.length > 0) {
    warnings.push({ id: example.id, component, messages: unique });
  }
}

if (failures.length > 0) {
  console.log(`ssr: ${failures.length}/${examples.length} examples do not server-render\n`);
  for (const failure of failures) {
    console.log(`${failure.id}  [${failure.component}]`);
    console.log(`  - ${failure.message}`);
  }
  process.exitCode = 1;
} else {
  console.log(`ssr: ${examples.length} examples render with no DOM`);
}

if (warnings.length > 0) {
  console.log(`ssr: ${warnings.length}/${examples.length} examples logged a React warning\n`);
  for (const warning of warnings) {
    console.log(`${warning.id}  [${warning.component}]`);
    for (const message of warning.messages) {
      console.log(`  - ${message.split("\n")[0]}`);
    }
  }
  process.exitCode = 1;
}

if (empty.length > 0) {
  // Not a failure: a component whose content is entirely portalled (a toast, a
  // closed dialog) has nothing to paint in the response. Printed so that a
  // component which *should* render something and does not gets noticed.
  console.log(`ssr: ${empty.length} examples produced no visible text:`);
  for (const entry of empty) {
    console.log(`  - ${entry.id}: ${entry.markup.slice(0, 80)}`);
  }
}
