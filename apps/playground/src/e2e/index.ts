// The e2e scenarios: one page per scenario per framework, `/?e2e=<scenario>&framework=<name>`.
//
// A scenario is a directory here with one module per framework that has it
// (react.tsx, vue.ts, solid.tsx, svelte.ts, web.ts), each exporting mount(root). The
// examples' fixtures (`?fixture=`) show what the docs show; these are the minimal,
// deterministic pages the browser specs in e2e/ drive with real pointer and keyboard
// input, so every adapter renders the same DOM contract (see shared.ts).
//
// The Svelte modules import packages/svelte/src by path: with @bevelo/svelte among this
// app's dependencies, the preview's SSR server loads @bevelo/core outside Vite and the
// React hydration fixture fails.

import "./e2e.css";

export const E2E_FRAMEWORKS = ["react", "vue", "solid", "svelte", "web"] as const;

interface ScenarioModule {
  mount(root: HTMLElement): void | Promise<void>;
}

// @ts-expect-error -- Vite's import.meta.glob; vite/client types are not installed in this app.
const modules = import.meta.glob("./*/{react,vue,solid,svelte,web}.{ts,tsx}") as Record<string, () => Promise<ScenarioModule>>;

/** scenario -> the frameworks it has a module for. */
export function scenarios(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const path of Object.keys(modules)) {
    const [, scenario, file] = path.split("/");
    if (scenario === undefined || file === undefined) continue;
    out.set(scenario, [...(out.get(scenario) ?? []), file.slice(0, file.lastIndexOf("."))]);
  }
  return out;
}

export async function renderE2E(root: HTMLElement, scenario: string, framework: string): Promise<void> {
  document.documentElement.dataset.view = "e2e";
  const path = Object.keys(modules).find((candidate) => candidate.startsWith(`./${scenario}/${framework}.`));
  const load = path === undefined ? undefined : modules[path];
  if (load === undefined) {
    const has = scenarios().get(scenario);
    throw new Error(
      has === undefined ? `No e2e scenario named ${scenario}` : `No ${framework} module for e2e scenario ${scenario}; it has ${has.join(", ")}`,
    );
  }
  const stage = document.createElement("main");
  stage.className = "e2e";
  stage.dataset.e2e = scenario;
  stage.dataset.framework = framework;
  root.append(stage);
  await (await load()).mount(stage);
}
