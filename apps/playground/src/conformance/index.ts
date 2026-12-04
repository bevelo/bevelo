// The conformance fixtures: one page per component per framework,
// `/?conformance=<name>&framework=<name>&<options>`.
//
// A fixture is a directory here with one module per framework that has it, each
// exporting mount(root). It reads its options from the URL through the option
// parser in e2e/conformance/fixtures/<name>.ts, and reports what the component
// did in "Last action" and "Submitted" status lines, which the specs in
// e2e/conformance/specs read. Each page renders a "Before" button first, the
// specs' sign that the fixture mounted.

import "./styles.css";

interface FixtureModule {
  mount(root: HTMLElement): void | Promise<void>;
}

// @ts-expect-error -- Vite's import.meta.glob; vite/client types are not installed in this app.
const modules = import.meta.glob("./*/{react,vue,solid,svelte,web}.{ts,tsx}") as Record<string, () => Promise<FixtureModule>>;

/**
 * The options every fixture shares, which act on the page rather than the
 * component: ?dir=rtl, ?layout=<name>, ?animate[=<name>] (motion on popups)
 * and ?container=<id> (an element a popup renders into).
 */
function applyPageOptions(params: URLSearchParams): void {
  if (params.get("dir") === "rtl") {
    document.documentElement.dir = "rtl";
  }
  const layout = params.get("layout");
  if (layout) {
    document.body.dataset.layout = layout;
  }
  const animate = params.get("animate");
  if (animate !== null) {
    document.body.dataset.animate = animate;
  }
  const container = params.get("container");
  if (container && !document.getElementById(container)) {
    const element = document.createElement("div");
    element.id = container;
    document.body.append(element);
  }
}

/** Mounts a fixture, or marks the page as missing one so a spec skips. */
export async function renderConformance(root: HTMLElement, name: string, framework: string): Promise<void> {
  document.documentElement.dataset.view = "conformance";
  const path = Object.keys(modules).find((candidate) => candidate.startsWith(`./${name}/${framework}.`));
  const load = path === undefined ? undefined : modules[path];
  if (load === undefined) {
    document.body.dataset.missingFixture = "";
    root.textContent = `No ${name} conformance fixture for ${framework}.`;
    return;
  }
  const params = new URLSearchParams(location.search);
  applyPageOptions(params);
  // ?sr puts a virtual screen reader on the page as `window.virtual`, which
  // the .sr specs start and read.
  if (params.has("sr")) {
    const { virtual } = await import("@guidepup/virtual-screen-reader");
    Object.assign(window, { virtual });
  }
  await (await load()).mount(root);
}
