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

// The kit's tokens, the examples' layout classes, then the examples' style
// layer (tokens, base and per-component rules, scoped to
// [data-example] - the stage is the scope), then this app's chrome.
import "@bevelo/styles/tokens.css";
// Before a fixture module runs, so its namespace copy of React carries the
// export a 19.2-era fixture expects.
import { installReactActivity } from "./react-activity";
import { renderExperiments } from "./experiments";
import { renderBehaviorProbes } from "./behavior-probes";
import { renderHeadless } from "./headless";

import { renderIndex } from "./index";
import { FRAMEWORKS, type Framework, type FixtureModule } from "./fixtures/types";
import { PORTED_FIXTURES } from "./fixtures/ported";

installReactActivity();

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
const ported = fixture !== null && PORTED_FIXTURES.has(fixture);
const framework = params.get("framework") ?? "react";

await Promise.all([
  ...(ported
    ? [import("../tests/fixtures/styles.css")]
    : [
        import("@bevelo/examples/styles.css"),
        import("@bevelo/examples/styles/index.css"),
        import("@bevelo/examples/experiments.css"),
      ]),
  import("./index.css"),
]);

// `?agent` publishes the agent surface on `window.bevelo` so an outside driver (a test
// harness or a model) can read and operate the page through `snapshot`, `query` and `act`.
if (params.has("agent")) {
  const { snapshot, query, act, agentTools } = await import("@bevelo/core/agent");
  (window as unknown as { bevelo: unknown }).bevelo = { snapshot, query, act, agentTools };
}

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

if (params.has("conformance")) {
  const { renderConformance } = await import("./conformance");
  try {
    await renderConformance(root, params.get("conformance") ?? "", framework);
    document.body.dataset.mounted = "";
  } catch (error) {
    document.body.dataset.fixtureError = "";
    const box = document.createElement("pre");
    box.className = "fixture-error";
    box.textContent = error instanceof Error ? (error.stack ?? error.message) : String(error);
    root.append(box);
    console.error(error);
  }
} else if (params.has("e2e")) {
  const { renderE2E } = await import("./e2e");
  try {
    await renderE2E(root, params.get("e2e") ?? "", framework);
    document.body.dataset.mounted = "";
  } catch (error) {
    document.body.dataset.fixtureError = "";
    const box = document.createElement("pre");
    box.className = "fixture-error";
    box.textContent = error instanceof Error ? (error.stack ?? error.message) : String(error);
    root.append(box);
    console.error(error);
  }
} else if (params.has("experiments")) {
  await renderExperiments(root, params.get("experiment"));
} else if (params.has("behavior-probes")) {
  renderBehaviorProbes(root);
} else if (params.has("headless")) {
  renderHeadless(root);
} else if (params.has("list")) {
  // @ts-expect-error -- Vite's import.meta.glob keeps the Solid module out of this React program.
  const solidList = import.meta.glob("./board/list-solid.tsx") as Record<string, () => Promise<{ mountSolidList(root: HTMLElement): void }>>;
  const loadSolidList = solidList["./board/list-solid.tsx"];
  if (loadSolidList === undefined) throw new Error("the Solid list module is missing");
  const [{ mountReactList }, { mountSolidList }] = await Promise.all([import("./board/list-react"), loadSolidList()]);
  const wrap = document.createElement("div");
  wrap.className = "board";
  const react = document.createElement("div");
  const solid = document.createElement("div");
  wrap.append(react, solid);
  root.append(wrap);
  mountReactList(react);
  mountSolidList(solid);
} else if (params.get("board") === "vanilla") {
  const { mountVanillaBoard } = await import("./board/vanilla");
  mountVanillaBoard(root);
} else if (params.get("board") === "virtual") {
  const { mountVirtualBoard } = await import("./board/virtual-react");
  mountVirtualBoard(root);
} else if (params.has("board")) {
  // @ts-expect-error -- Vite's import.meta.glob keeps the Solid module out of this React program.
  const solidBoard = import.meta.glob("./board/solid.tsx") as Record<string, () => Promise<{ mountSolidBoard(root: HTMLElement): void }>>;
  const loadSolid = solidBoard["./board/solid.tsx"];
  if (loadSolid === undefined) throw new Error("the Solid board module is missing");
  const [{ mountReactBoard }, { mountSolidBoard }] = await Promise.all([import("./board/react"), loadSolid()]);
  const feelBar = document.createElement("nav");
  feelBar.className = "board-feel";
  feelBar.setAttribute("aria-label", "Motion feel");
  const current = params.get("motion") ?? "off";
  for (const feel of ["off", "gentle", "playful", "snappy"]) {
    const link = document.createElement("a");
    const next = new URLSearchParams(params);
    if (feel === "off") next.delete("motion");
    else next.set("motion", feel);
    link.href = "?" + next.toString().replace("board=&", "board&").replace(/board=$/, "board");
    link.textContent = feel;
    if (feel === current) link.setAttribute("aria-current", "page");
    feelBar.append(link);
  }
  root.append(feelBar);
  const react = document.createElement("section");
  const solid = document.createElement("section");
  root.append(react, solid);
  const only = params.get("only");
  if (only !== "solid") mountReactBoard(react);
  if (only !== "react") mountSolidBoard(solid);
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
        ? `${fixture} has ${available.join(", ")}. Add the example under examples/components/${fixture}/${framework}/ and regenerate (pnpm --filter @bevelo/playground fixtures).`
        : `The fixture list is generated from examples/components; this page has no entry for that name.`,
    );
  } else {
    await mountFixture(path, fixture, framework as Framework);
  }
}
