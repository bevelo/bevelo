// The playground is a fixture harness, not a gallery: one page per example per
// framework, addressed by query string so a static build needs no routing.
//
//   /                              the index: every fixture, every framework with one
//   /?fixture=button&framework=vue mounts src/fixtures/button/vue.ts
//   /?fixture=button&framework=vue&ssr  the same fixture over server-rendered HTML
//
// The fixture modules are generated (scripts/generate-fixtures.mjs) from the
// example trees under examples/components, so the harness shows the examples the
// docs show, in the framework the reader wants, with no second copy of them.
//
// A page that cannot show the fixture says so: a framework with no example sets
// data-missing-fixture and lists the frameworks that do have one, and a mount
// that throws shows the error, because a blank page is the one answer that is
// never true.

// The kit's tokens and base layer, the examples' layout classes, then the
// reference kit's example style layer (tokens, base and per-component rules,
// scoped to [data-example] - the stage is the scope), then this app's chrome.
import "@ui-kit/styles/index.css";
import "@ui-kit/examples/styles.css";
import "@ui-kit/examples/styles/index.css";
import "./index.css";
import "./experiments.css";
import "@ui-kit/examples/experiments.css";
import { renderExperiments } from "./experiments";

import { renderIndex } from "./index";
import { FRAMEWORKS, type Framework, type FixtureModule } from "./fixtures/types";

/** Every generated fixture module, by path. Loaded one at a time. */
// @ts-expect-error -- Vite's import.meta.glob; vite/client types are not installed in this app.
const fixtures = import.meta.glob("./fixtures/*/*.{ts,tsx}") as Record<
  string,
  () => Promise<FixtureModule>
>;

const page = document.getElementById("root");
if (page === null) {
  throw new Error("the page has no #root element");
}
// The checked element, for the functions below: a closure does not keep the
// narrowing on the looked-up value.
const root: HTMLElement = page;

const params = new URLSearchParams(location.search);
const fixture = params.get("fixture");
const framework = params.get("framework") ?? "react";

/** The module path a fixture and framework name, when the generator wrote one. */
function entryFor(name: string, candidate: string): string | undefined {
  return Object.keys(fixtures).find((path) => path.startsWith(`./fixtures/${name}/${candidate}.`));
}

/** The frameworks that do have a fixture for this component. */
function frameworksFor(name: string): Framework[] {
  return FRAMEWORKS.filter((candidate) => entryFor(name, candidate) !== undefined);
}

/** Say what is missing, in the page and in the DOM, instead of rendering nothing. */
function reportMissing(title: string, detail: string): void {
  document.body.dataset.missingFixture = "";
  const page = document.createElement("main");
  page.className = "fixture-missing";
  const heading = document.createElement("h1");
  heading.textContent = title;
  const body = document.createElement("p");
  body.textContent = detail;
  page.append(heading, body);
  root.append(page);
}

/** Mount one fixture into a stage the examples' style layer dresses. */
async function mountFixture(path: string, name: string, chosen: Framework): Promise<void> {
  document.documentElement.dataset.view = "fixture";
  document.documentElement.dataset.fixture = name;
  document.documentElement.dataset.framework = chosen;

  const load = fixtures[path];
  if (load === undefined) {
    throw new Error(`no fixture module at ${path}`);
  }
  const module = await load();
  const stage = document.createElement("div");
  stage.className = "fixture";
  // The examples' style layer is scoped to [data-example], and reads an example
  // id there: <component>-<variant> is the id the registry gives the same demo.
  stage.dataset.example = `${module.example.component}-${module.example.variant}`;
  stage.dataset.fixture = name;
  stage.dataset.framework = chosen;
  const content = document.createElement("div");
  content.dataset.exampleContent = "";
  stage.append(content);
  root.append(stage);

  try {
    if (params.has("ssr")) {
      const search = new URLSearchParams({ fixture: name, framework: chosen, url: location.href });
      const response = await fetch(`/__ssr?${search}`);
      const html = await response.text();
      if (!response.ok) {
        throw new Error(`server rendering ${name} in ${chosen} failed:\n${html}`);
      }
      if (module.hydrate === undefined) {
        throw new Error(`${name} in ${chosen} has no hydrate(); it cannot take over server-rendered HTML`);
      }
      content.innerHTML = html;
      await module.hydrate(content);
      document.body.dataset.ssr = "";
    } else {
      await module.mount(content);
    }
    document.body.dataset.mounted = "";
  } catch (error) {
    // The harness's own failure, shown rather than swallowed: the specs assert
    // on this attribute, and a person sees the message the component threw.
    document.body.dataset.fixtureError = "";
    const box = document.createElement("pre");
    box.className = "fixture-error";
    box.textContent = error instanceof Error ? (error.stack ?? error.message) : String(error);
    stage.append(box);
    console.error(error);
  }
}

// ?experiments mounts the engine gallery. It comes first so a URL carrying both
// parameters lands on the gallery rather than on a fixture page that ignores it.
if (params.has("experiments")) {
  await renderExperiments(root, params.get("experiment"));
} else if (fixture === null) {
  renderIndex(root, Object.keys(fixtures));
} else {
  const available = frameworksFor(fixture);
  const path = entryFor(fixture, framework);
  if (path === undefined) {
    const known = available.length > 0;
    reportMissing(
      known ? `No ${framework} fixture for ${fixture}` : `No fixture named ${fixture}`,
      known
        ? `${fixture} has ${available.join(", ")}. Add the example under examples/components/${fixture}/${framework}/ and regenerate (pnpm --filter @ui-kit/playground fixtures).`
        : `The fixture list is generated from examples/components; this page has no entry for that name.`,
    );
  } else {
    await mountFixture(path, fixture, framework as Framework);
  }
}
