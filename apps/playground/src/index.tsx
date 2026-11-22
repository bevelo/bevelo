import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { FRAMEWORKS, type Framework } from "./fixtures/types";

// The page at / with no fixture: every fixture, with one link per framework that
// has it, so a person can browse what the specs and the screenshots run against.
// A framework with no fixture for a component shows a dash rather than a link
// that would land on an error page - the harness reports what is missing.

/** `./fixtures/button/react.tsx` -> `{ fixture: "button", framework: "react" }`. */
function parseEntry(path: string): { fixture: string; framework: Framework } | null {
  const match = path.match(/^\.\/fixtures\/([^/]+)\/([a-z]+)\.tsx?$/u);
  if (match === null) {
    return null;
  }
  const [, fixture, framework] = match;
  if (fixture === undefined || framework === undefined) {
    return null;
  }
  return (FRAMEWORKS as readonly string[]).includes(framework)
    ? { fixture, framework: framework as Framework }
    : null;
}

/** One row per fixture, and the frameworks that have one, sorted by fixture. */
export function fixtureTable(
  paths: readonly string[],
): { fixture: string; frameworks: Set<Framework> }[] {
  const rows = new Map<string, Set<Framework>>();
  for (const path of paths) {
    const entry = parseEntry(path);
    if (entry === null) {
      continue;
    }
    const frameworks = rows.get(entry.fixture) ?? new Set<Framework>();
    frameworks.add(entry.framework);
    rows.set(entry.fixture, frameworks);
  }
  return [...rows]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([fixture, frameworks]) => ({ fixture, frameworks }));
}

/** The URL of one fixture: query params, so the built app needs no routes. */
export function fixtureHref(fixture: string, framework: Framework): string {
  return `/?fixture=${encodeURIComponent(fixture)}&framework=${framework}`;
}

function Index({ rows }: { rows: { fixture: string; frameworks: Set<Framework> }[] }) {
  const counts = FRAMEWORKS.map(
    (framework) => `${rows.filter((row) => row.frameworks.has(framework)).length} ${framework}`,
  ).join(", ");
  return (
    <main className="index">
      <h1>Playground</h1>
      <p className="index-summary" data-fixture-count={rows.length}>
        {rows.length} fixtures, {counts}. Each one mounts the example from{" "}
        <code>examples/components</code>; a dash is a framework that has no example for that
        component yet.
      </p>
      <p className="index-experiments-row">
        <a className="index-experiments" href="/?experiments" data-experiments-link="">
          Open the experiments gallery →
        </a>
      </p>
      <p className="index-summary">
        Engine demos — boards, drags, layout morphs, spring labs — from{" "}
        <code>examples/experiments</code>.
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">Fixture</th>
            {FRAMEWORKS.map((framework) => (
              <th scope="col" key={framework}>
                {framework}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr data-fixture={row.fixture} key={row.fixture}>
              <th scope="row">{row.fixture}</th>
              {FRAMEWORKS.map((framework) =>
                row.frameworks.has(framework) ? (
                  <td data-framework={framework} key={framework}>
                    <a
                      href={fixtureHref(row.fixture, framework)}
                      data-fixture={row.fixture}
                      data-framework={framework}
                    >
                      {framework}
                    </a>
                  </td>
                ) : (
                  <td data-framework={framework} data-missing="" key={framework}>
                    <span
                      className="index-missing"
                      title={`no ${framework} example for ${row.fixture}`}
                    >
                      —
                    </span>
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}

/** Render the index of every fixture the page's glob found. */
export function renderIndex(root: HTMLElement, paths: readonly string[]): void {
  document.documentElement.dataset.view = "index";
  createRoot(root).render(
    <StrictMode>
      <Index rows={fixtureTable(paths)} />
    </StrictMode>,
  );
}
