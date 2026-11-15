import { useMemo } from "react";
import { packages } from "../lib/reference";
import type { ModuleRow, PackageRow } from "../lib/reference";
import { jumpTo } from "./Tokens";

/**
 * The Core reference page: the workspace's packages, and the modules each one
 * exports.
 *
 * Ported from the reference docs' lib/core-exports.ts + components/
 * core-reference.tsx. That module read a package's entry file with the
 * TypeScript compiler and its package.json with fs, so the page listed what
 * shipped rather than a hand-kept list. This one does the same read through
 * Vite's build-time ?raw glob (lib/reference.ts): the manifests and the entry
 * files are inlined at build time, so a new subpath or export appears here with
 * no second edit, and a removed one disappears.
 */
export function CoreReferencePage() {
  const all = useMemo(() => packages(), []);
  const core = useMemo(() => all.find((row) => row.name === "@ui-kit/core"), [all]);
  const others = useMemo(() => all.filter((row) => row.name !== "@ui-kit/core"), [all]);
  const exports = useMemo(
    () => all.reduce((total, row) => total + row.entry.values.length + row.entry.types.length, 0),
    [all],
  );

  return (
    <article>
      <header className="hero">
        <p className="eyebrow">Reference</p>
        <h1>
          Core reference
          <span className="tag">@ui-kit/*</span>
        </h1>
        <p className="lead">
          The packages in the workspace and the modules each one publishes, read from the manifests
          and the entry files at build time. A subpath is one import specifier: the barrel when you
          want the whole package, or the component's own module when you want one wrapper and its
          props type.
        </p>
        <dl className="meta">
          <div>
            <dt>Packages</dt>
            <dd>{all.length}</dd>
          </div>
          <div>
            <dt>Core modules</dt>
            <dd>{core === undefined ? 0 : core.modules.length + 1}</dd>
          </div>
          <div>
            <dt>Exports</dt>
            <dd>{exports}</dd>
          </div>
          <div>
            <dt>Source</dt>
            <dd>
              <code>packages/*/package.json</code>
            </dd>
          </div>
        </dl>
      </header>

      <nav className="toc" aria-label="Packages">
        <p className="section-label">Packages</p>
        <ul>
          {all.map((row) => (
            <li key={row.name}>
              <button type="button" onClick={() => jumpTo("package-" + row.name.replace("@ui-kit/", ""))}>
                {row.name.replace("@ui-kit/", "")}{" "}
                <span className="count">{row.modules.length + 1}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {core === undefined ? null : (
        <section className="block" id="package-core">
          <h3>@ui-kit/core</h3>
          <p className="hint">
            The kernel, the platform layer, the engines and every component. Each subpath is a
            module; the entry lists what the barrel re-exports from it. A module the barrel does not
            re-export is still importable by its subpath.
          </p>
          <ModuleTable modules={[core.entry, ...core.modules]} />
        </section>
      )}

      {others.map((row) => (
        <section className="block" id={"package-" + row.name.replace("@ui-kit/", "")} key={row.name}>
          <h3>{row.name}</h3>
          <p className="hint">{row.description === "" ? "No description in its manifest." : row.description}</p>
          <dl className="meta">
            <div>
              <dt>Modules</dt>
              <dd>{row.modules.length + 1}</dd>
            </div>
            <div>
              <dt>Entry exports</dt>
              <dd>{row.entry.values.length + row.entry.types.length}</dd>
            </div>
            <div>
              <dt>Entry file</dt>
              <dd>
                <code>{row.entry.file}</code>
              </dd>
            </div>
          </dl>
          <Names row={row.entry} />
          <details className="subpaths">
            <summary>Subpaths ({row.modules.length})</summary>
            <ul className="chips">
              {row.modules.map((module) => (
                <li key={module.specifier}>
                  <code>{module.specifier}</code>
                </li>
              ))}
            </ul>
          </details>
        </section>
      ))}
    </article>
  );
}

/** The entry's own values and types, as chips. */
function Names({ row }: { row: ModuleRow }) {
  if (row.values.length === 0 && row.types.length === 0) {
    return null;
  }
  return (
    <ul className="chips wide">
      {row.values.map((name) => (
        <li key={"value-" + name}>
          <code>{name}</code>
        </li>
      ))}
      {row.types.map((name) => (
        <li key={"type-" + name}>
          <code className="type">type {name}</code>
        </li>
      ))}
    </ul>
  );
}

/** One package's modules: specifier, file, and the names the barrel takes from it. */
function ModuleTable({ modules }: { modules: readonly ModuleRow[] }) {
  return (
    <table>
      <thead>
        <tr>
          <th>Module</th>
          <th>File</th>
          <th>Exports</th>
        </tr>
      </thead>
      <tbody>
        {modules.map((module) =>
          module.subpath === "." ? (
            // The package's own entry re-exports everything, so its names are
            // listed behind a disclosure rather than one row that pushes every
            // module below it off the page.
            <tr key={module.specifier}>
              <td>
                <code>{module.specifier}</code>
              </td>
              <td>
                <code className="muted">{module.file.replace("./src/", "")}</code>
              </td>
              <td>
                <details className="subpaths">
                  <summary>
                    {module.values.length} values, {module.types.length} types
                  </summary>
                  <Names row={module} />
                </details>
              </td>
            </tr>
          ) : (
            <tr key={module.specifier}>
              <td>
                <code>{module.specifier}</code>
              </td>
              <td>
                <code className="muted">{module.file.replace("./src/", "")}</code>
              </td>
              <td>
                {module.values.length === 0 && module.types.length === 0 ? (
                  <span className="hint">
                    {module.inBarrel ? "nothing re-exported" : "not re-exported from the barrel"}
                  </span>
                ) : (
                  <Names row={module} />
                )}
              </td>
            </tr>
          ),
        )}
      </tbody>
    </table>
  );
}

/** One package by name, for a caller that has only its specifier. */
export function packageInfo(name: string): PackageRow | undefined {
  return packages().find((row) => row.name === name);
}
